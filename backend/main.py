from datetime import date, datetime
from typing import Optional
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import secrets
import time
import uuid

from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator
from sqlalchemy import or_, text
from sqlalchemy.orm import Session

from database import Base, SessionLocal, engine, get_db
from models import (
    DemoRequest,
    PasswordResetToken,
    PeopleFrictionAction,
    AuditLog,
    Candidate,
    Employee,
    EmployeeLifecycle,
    OnboardingPlan,
    OnboardingTask,
    PerformanceGoal,
    User,
    UserEmployeeLink,
    UserProfile,
)


# ============================================================
# FASTAPI APP
# ============================================================

app = FastAPI(
    title="HumaveliOS API",
    description="People Analytics and HR Operations Platform",
    version="1.0.0",
)


# ============================================================
# AUTHENTICATION
# ============================================================

PEOPLEOS_ENV = os.getenv("PEOPLEOS_ENV", "development").strip().lower()
AUTH_TOKEN_TTL_SECONDS = int(os.getenv("PEOPLEOS_SESSION_TTL_SECONDS", "28800"))
_configured_jwt_secret = os.getenv("PEOPLEOS_JWT_SECRET", "").strip()
if PEOPLEOS_ENV == "production" and not _configured_jwt_secret:
    raise RuntimeError("PEOPLEOS_JWT_SECRET must be set when PEOPLEOS_ENV=production")
AUTH_SECRET = _configured_jwt_secret or secrets.token_urlsafe(32)
AUTH_PUBLIC_PATHS = {
    "/auth/forgot-password",
    "/auth/reset-password",
    "/auth/forgot-username",
    "/demo-requests",
    "/",
    "/health",
    "/health/ready",
    "/auth/login",
    "/docs",
    "/openapi.json",
    "/redoc",
}
PBKDF2_ITERATIONS = 310_000
MAX_AVATAR_BYTES = 5 * 1024 * 1024
ALLOWED_AVATAR_MIMES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
UPLOAD_DIR = Path(
    os.getenv("UPLOAD_DIR", str(Path(__file__).resolve().parent / "uploads" / "avatars"))
)
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class LoginResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    expires_in: int
    user: dict


USER_ROLES = {"admin", "hr", "manager", "employee"}


class UserCreateRequest(BaseModel):
    email: EmailStr
    password: str
    role: str = "employee"
    employee_id: Optional[int] = None


class UserUpdateRequest(BaseModel):
    role: Optional[str] = None
    password: Optional[str] = None
    is_active: Optional[bool] = None


class UserResponse(BaseModel):
    id: int
    email: EmailStr
    role: str
    is_active: bool
    employee_id: Optional[int] = None
    employee_name: Optional[str] = None
    full_name: Optional[str] = None
    designation: Optional[str] = None
    photo_url: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class UserProfileUpdate(BaseModel):
    full_name: Optional[str] = None
    designation: Optional[str] = None
    department: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    bio: Optional[str] = None
    skills: Optional[str] = None


class UserProfileResponse(BaseModel):
    user_id: int
    email: EmailStr
    role: str
    is_active: bool
    full_name: str
    designation: Optional[str] = None
    department: Optional[str] = None
    employee_pk: Optional[int] = None
    employee_id: Optional[str] = None
    manager: Optional[str] = None
    date_of_joining: Optional[date] = None
    employment_type: Optional[str] = None
    status: Optional[str] = None
    phone: Optional[str] = None
    location: Optional[str] = None
    bio: Optional[str] = None
    skills: Optional[str] = None
    photo_url: Optional[str] = None
    photo_updated_at: Optional[datetime] = None
    updated_at: Optional[datetime] = None
    editable_fields: list[str] = []


class UserEmployeeLinkRequest(BaseModel):
    employee_id: Optional[int] = None


class AuditLogResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    actor_user_id: Optional[int] = None
    actor_email: str
    actor_photo_url: Optional[str] = None
    action: str
    module: str
    target_type: Optional[str] = None
    target_id: Optional[str] = None
    details: Optional[str] = None
    created_at: datetime



def hash_password(password: str, salt: bytes) -> str:
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
        dklen=32,
    )
    return base64.urlsafe_b64encode(derived).decode("ascii")


def verify_password(password: str, stored_hash: str, stored_salt: str) -> bool:
    try:
        salt = base64.urlsafe_b64decode(stored_salt.encode("ascii"))
    except Exception:
        return False
    candidate = hash_password(password, salt)
    return hmac.compare_digest(candidate, stored_hash)


def encode_token(user: User) -> str:
    payload = {
        "sub": str(user.id),
        "email": user.email,
        "role": user.role,
        "exp": int(time.time()) + AUTH_TOKEN_TTL_SECONDS,
    }
    payload_part = base64.urlsafe_b64encode(
        json.dumps(payload, separators=(",", ":")).encode("utf-8")
    ).decode("ascii").rstrip("=")
    signature = hmac.new(
        AUTH_SECRET.encode("utf-8"),
        payload_part.encode("ascii"),
        hashlib.sha256,
    ).digest()
    signature_part = base64.urlsafe_b64encode(signature).decode("ascii").rstrip("=")
    return f"{payload_part}.{signature_part}"


def decode_token(token: str) -> dict:
    parts = token.split(".")
    if len(parts) != 2:
        raise ValueError("Invalid authentication token")

    payload_part, signature_part = parts
    expected_signature = hmac.new(
        AUTH_SECRET.encode("utf-8"),
        payload_part.encode("ascii"),
        hashlib.sha256,
    ).digest()
    expected_part = base64.urlsafe_b64encode(expected_signature).decode("ascii").rstrip("=")
    if not hmac.compare_digest(signature_part, expected_part):
        raise ValueError("Invalid authentication token")

    padded = payload_part + "=" * (-len(payload_part) % 4)
    payload = json.loads(base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8"))
    if int(payload.get("exp", 0)) <= int(time.time()):
        raise ValueError("Authentication token expired")
    return payload


def ensure_admin_user() -> None:
    admin_email = os.getenv("PEOPLEOS_ADMIN_EMAIL", "").strip().lower()
    admin_password = os.getenv("PEOPLEOS_ADMIN_PASSWORD", "")
    if not admin_email or not admin_password:
        return

    with SessionLocal() as db:
        user = db.query(User).filter(User.email == admin_email).first()
        if user:
            return
        salt = secrets.token_bytes(16)
        user = User(
            email=admin_email,
            password_salt=base64.urlsafe_b64encode(salt).decode("ascii"),
            password_hash=hash_password(admin_password, salt),
            role="admin",
            is_active=True,
        )
        db.add(user)
        db.commit()


# Protect API routes by default. Authentication endpoints and API docs remain public.
@app.middleware("http")
async def authentication_middleware(request, call_next):
    path = request.url.path
    if request.method == "OPTIONS" or path in AUTH_PUBLIC_PATHS or path.startswith("/docs/") or path.startswith("/redoc/") or (path.startswith("/profile/photos/") and request.method == "GET"):
        return await call_next(request)

    authorization = request.headers.get("Authorization", "")
    if not authorization.lower().startswith("bearer "):
        return JSONResponse(status_code=401, content={"detail": "Authentication required"})

    token = authorization.split(" ", 1)[1].strip()
    try:
        payload = decode_token(token)
        user_id = int(payload.get("sub"))
    except Exception:
        return JSONResponse(status_code=401, content={"detail": "Invalid or expired authentication token"})

    with SessionLocal() as db:
        user = db.query(User).filter(User.id == user_id).first()
        if not user or not user.is_active:
            return JSONResponse(status_code=401, content={"detail": "User account is inactive"})

        role = user.role
        request.state.user = {"sub": str(user.id), "email": user.email, "role": role}

        allowed = True

    if path.startswith("/audit-logs"):
        allowed = role == "admin"

    elif path.startswith("/users"):
        allowed = role == "admin"

    elif path.startswith("/candidates") or path.startswith("/recruitment"):
        allowed = role in {"admin", "hr"}

    elif path.startswith("/goals"):
        if path.endswith("/status") and request.method == "PATCH":
            allowed = role in {"admin", "hr"}
        elif path.endswith("/history") and request.method == "GET":
            allowed = role in {"admin", "hr"}
        elif request.method == "GET":
            allowed = role in {"admin", "hr", "manager", "employee"}
        else:
            allowed = role in {"admin", "hr", "manager"}

    elif path.startswith("/onboarding"):
        if request.method == "GET":
            allowed = role in {"admin", "hr", "manager", "employee"}
        elif request.method in {"PATCH"}:
            allowed = role in {"admin", "hr", "manager", "employee"}
        else:
            allowed = role in {"admin", "hr", "manager"}

    elif path.startswith("/people-friction"):
        allowed = role in {"admin", "hr", "manager"}

    elif path.startswith("/manager"):
        allowed = role in {"admin", "hr", "manager"}

    elif path.startswith("/analytics"):
        allowed = role in {"admin", "hr"}

    elif path == "/employees/me":
        allowed = True

    elif path.startswith("/profile/me"):
        allowed = True

    elif path.startswith("/profile/"):
        if request.method in {"PUT", "PATCH", "POST", "DELETE"}:
            allowed = role in {"admin", "hr"}
        else:
            allowed = role in {"admin", "hr", "manager", "employee"}

    elif "/lifecycle" in path or path.startswith("/lifecycle"):
        if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            allowed = role in {"admin", "hr"}
        else:
            allowed = role in {"admin", "hr", "manager"}

    elif path.startswith("/employees"):
        if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
            allowed = role in {"admin", "hr"}
        else:
            allowed = role in {"admin", "hr", "manager"}

    if not allowed:
        return JSONResponse(status_code=403, content={"detail": "Your role does not have access to this resource"})

    return await call_next(request)


# ============================================================
# CORS
# ============================================================
# Allows local development, custom domain, and Vercel deployments.

_default_origins = [
    "https://www.humavelios.cv",
    "https://humavelios.cv",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]
_extra_origins = [
    origin.strip().rstrip("/")
    for origin in os.getenv("ALLOWED_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(dict.fromkeys(_default_origins + _extra_origins)),
    allow_origin_regex=r"https://.*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================
# DATABASE TABLE INITIALIZATION
# ============================================================
# Creates missing tables without deleting existing data.
# Set RUN_DB_INIT_ON_STARTUP=false in multi-worker production and run init_db.py before boot.

if os.getenv("RUN_DB_INIT_ON_STARTUP", "true").strip().lower() in ("1", "true", "yes"):
    Base.metadata.create_all(bind=engine)
    ensure_admin_user()


# ============================================================
# PYDANTIC SCHEMAS
# ============================================================

class EmployeeCreate(BaseModel):
    employee_id: str
    full_name: str
    email: EmailStr
    department: str
    designation: str
    employment_type: str
    date_of_joining: date
    status: str = "Active"
    location: Optional[str] = None
    manager: Optional[str] = None
    performance_score: Optional[float] = None
    skills: Optional[str] = None
    is_active: bool = True


class EmployeeResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: str
    full_name: str
    email: EmailStr
    department: str
    designation: str
    employment_type: str
    date_of_joining: date
    status: str
    location: Optional[str] = None
    manager: Optional[str] = None
    performance_score: Optional[float] = None
    skills: Optional[str] = None
    is_active: bool
    photo_url: Optional[str] = None
    bio: Optional[str] = None
    phone: Optional[str] = None
    user_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime

    @field_validator("date_of_joining", mode="before")
    @classmethod
    def _normalize_date_of_joining(cls, value):
        return value.date() if isinstance(value, datetime) else value


RECRUITMENT_STAGES = [
    "Applied",
    "Screening",
    "Interview",
    "Offer",
    "Hired",
    "Rejected",
    "Withdrawn",
]


class CandidateCreate(BaseModel):
    candidate_id: str
    full_name: str
    email: EmailStr
    role: str
    department: str
    source: str = "Direct"
    stage: str = "Applied"
    applied_date: date
    interview_date: Optional[date] = None
    offer_date: Optional[date] = None
    hired_date: Optional[date] = None
    recruiter: Optional[str] = None
    notes: Optional[str] = None


class CandidateResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    candidate_id: str
    full_name: str
    email: EmailStr
    role: str
    department: str
    source: str
    stage: str
    applied_date: date
    interview_date: Optional[date] = None
    offer_date: Optional[date] = None
    hired_date: Optional[date] = None
    recruiter: Optional[str] = None
    notes: Optional[str] = None
    created_at: datetime
    updated_at: datetime

    @field_validator("applied_date", "interview_date", "offer_date", "hired_date", mode="before")
    @classmethod
    def _normalize_candidate_dates(cls, value):
        return value.date() if isinstance(value, datetime) else value


class CandidateImportResponse(BaseModel):
    imported: int
    failed: int
    errors: list[str] = []
    candidates: list[CandidateResponse] = []


class EmployeeLifecycleUpdate(BaseModel):
    lifecycle_status: str
    exit_date: Optional[date] = None
    exit_reason: Optional[str] = None
    exit_notes: Optional[str] = None


class EmployeeLifecycleResponse(BaseModel):
    employee_id: int
    employee_name: str
    lifecycle_status: str
    exit_date: Optional[date] = None
    exit_reason: Optional[str] = None
    exit_notes: Optional[str] = None
    has_lifecycle_record: bool
    updated_at: Optional[datetime] = None


# ============================================================
# PERFORMANCE MANAGEMENT & GOALS
# ============================================================

GOAL_STATUSES = [
    "Not Started",
    "In Progress",
    "Under Review",
    "Completed",
    "On Hold",
]

GOAL_PRIORITIES = [
    "Low",
    "Medium",
    "High",
]


class PerformanceGoalCreate(BaseModel):
    employee_id: int
    title: str
    description: Optional[str] = None
    category: str = "General"
    cycle: str = "2026"
    due_date: Optional[date] = None
    progress: int = 0
    status: str = "Not Started"
    priority: str = "Medium"


class PerformanceGoalUpdate(BaseModel):
    employee_id: Optional[int] = None
    title: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    cycle: Optional[str] = None
    due_date: Optional[date] = None
    progress: Optional[int] = None
    status: Optional[str] = None
    priority: Optional[str] = None


class GoalStatusUpdate(BaseModel):
    status: str


class PerformanceGoalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: int
    employee_name: Optional[str] = None
    employee_code: Optional[str] = None
    employee_photo_url: Optional[str] = None
    title: str
    description: Optional[str] = None
    category: str
    cycle: str
    due_date: Optional[datetime] = None
    progress: int
    status: str
    priority: str
    created_by_user_id: Optional[int] = None
    created_at: datetime
    updated_at: datetime


# ============================================================
# ONBOARDING CONSTANTS & SCHEMAS
# ============================================================

ONBOARDING_STATUSES = [
    "Not Started",
    "In Progress",
    "Completed",
    "On Track",
    "Needs Attention",
]

ONBOARDING_PHASES = [
    "day_30",
    "day_60",
    "day_90",
]

ONBOARDING_CATEGORIES = [
    "Setup",
    "Culture",
    "Technical",
    "Milestone",
    "Compliance",
    "Mentorship",
]


class OnboardingTaskResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    plan_id: int
    phase: str
    title: str
    description: Optional[str] = None
    category: str
    due_day: int
    is_completed: bool
    completed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class OnboardingPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: int
    role_title: str
    department: str
    experience_level: str
    mentor_name: Optional[str] = None
    focus_areas: Optional[str] = None
    ai_summary: Optional[str] = None
    target_date_30: Optional[datetime] = None
    target_date_60: Optional[datetime] = None
    target_date_90: Optional[datetime] = None
    status: str
    progress: int
    created_at: datetime
    updated_at: datetime
    tasks: list[OnboardingTaskResponse] = []
    employee_name: Optional[str] = None
    employee_email: Optional[str] = None
    employee_photo_url: Optional[str] = None


class OnboardingGenerateRequest(BaseModel):
    employee_id: int
    experience_level: str = "Mid-Level"
    mentor_name: Optional[str] = None
    focus_areas: Optional[str] = None
    custom_notes: Optional[str] = None


class OnboardingTaskCreateRequest(BaseModel):
    phase: str
    title: str
    description: Optional[str] = None
    category: str = "Technical"
    due_day: int = 30


class OnboardingTaskUpdateRequest(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    category: Optional[str] = None
    due_day: Optional[int] = None
    is_completed: Optional[bool] = None


LIFECYCLE_STATUSES = [
    "Onboarding",
    "Active",
    "On Leave",
    "Offboarding",
    "Exited",
]


EXIT_REASONS = [
    "Resignation",
    "Termination",
    "Layoff",
    "Retirement",
    "Contract End",
    "Relocation",
    "Other",
]


# ============================================================
# DATA QUALITY HELPERS
# ============================================================

PLACEHOLDER_TEXTS = {
    "string",
    "null",
    "none",
    "n/a",
    "na",
    "-",
    "—",
}


def clean_dimension(value: Optional[str]) -> Optional[str]:
    """Return meaningful text for analytics, ignoring demo/placeholder values."""
    if value is None:
        return None

    cleaned = value.strip()
    if not cleaned or cleaned.lower() in PLACEHOLDER_TEXTS:
        return None

    return cleaned


# ============================================================
# AUTH LOGIN
# ============================================================

@app.post("/auth/login", response_model=LoginResponse)
def login(login_data: LoginRequest, request: Request, db: Session = Depends(get_db)):
    email = str(login_data.email).strip().lower()
    user = db.query(User).filter(User.email == email).first()

    if not user or not user.is_active or not verify_password(login_data.password, user.password_hash, user.password_salt):
        log_audit(
            db,
            request,
            "LOGIN_FAILED",
            "Authentication",
            target_type="User",
            details="Invalid credentials or inactive account",
            actor_user_id=None,
            actor_email=email,
        )
        raise HTTPException(status_code=401, detail="Invalid email or password")

    token = encode_token(user)
    profile_summary = build_profile_payload(user, db)
    log_audit(
        db,
        request,
        "LOGIN_SUCCESS",
        "Authentication",
        target_type="User",
        target_id=user.id,
        details="Successful login",
        actor_user_id=user.id,
        actor_email=user.email,
    )
    return LoginResponse(
        access_token=token,
        expires_in=AUTH_TOKEN_TTL_SECONDS,
        user={
            "id": user.id,
            "email": user.email,
            "role": user.role,
            "full_name": profile_summary["full_name"],
            "designation": profile_summary["designation"],
            "photo_url": profile_summary["photo_url"],
        },
    )


@app.get("/auth/me")
def auth_me(request: Request, db: Session = Depends(get_db)):
    user_id = int(request.state.user["sub"])
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        return request.state.user
    profile_summary = build_profile_payload(user, db)
    return {
        **request.state.user,
        "id": user.id,
        "full_name": profile_summary["full_name"],
        "designation": profile_summary["designation"],
        "department": profile_summary["department"],
        "photo_url": profile_summary["photo_url"],
        "employee_pk": profile_summary["employee_pk"],
        "employee_id": profile_summary["employee_id"],
    }


@app.post("/auth/logout")
def logout(request: Request, db: Session = Depends(get_db)):
    log_audit(
        db,
        request,
        "LOGOUT",
        "Authentication",
        target_type="User",
        target_id=request.state.user.get("sub"),
        details="User logged out",
    )
    return {"message": "Logged out successfully"}



class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class ForgotUsernameRequest(BaseModel):
    identifier: str


import os
import smtplib
from email.message import EmailMessage

def _send_reset_email(to_email: str, raw_token: str, expires_minutes: int = 30) -> bool:
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "587").strip() or "587")
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_pass = os.getenv("SMTP_PASS", "").strip()
    smtp_from = os.getenv("SMTP_FROM", smtp_user).strip()
    if not smtp_user or not smtp_pass:
        return False

    msg = EmailMessage()
    msg["Subject"] = "HumaveliOS Password Reset Token"
    msg["From"] = smtp_from
    msg["To"] = to_email
    msg.set_content(
        f"Hello,\n\n"
        f"A password reset was requested for your HumaveliOS account.\n"
        f"Your single-use reset token (valid for {expires_minutes} minutes) is:\n\n"
        f"{raw_token}\n\n"
        f"If you did not request this, you can safely ignore this email.\n"
    )
    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        server.login(smtp_user, smtp_pass)
        server.send_message(msg)
    return True

def _hash_reset_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


@app.post("/auth/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm, User.is_active == True).first()
    reset_token_plain = None
    if user:
        raw_tok = secrets.token_urlsafe(24)
        rec = PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_reset_token(raw_tok),
            expires_at=datetime.utcnow() + timedelta(minutes=30),
        )
        db.add(rec)
        log_audit(
            db,
            request,
            "PASSWORD_RESET_REQUESTED",
            "Authentication",
            target_type="User",
            target_id=str(user.id),
            details="Password reset requested",
            actor_user_id=user.id,
            actor_email=user.email,
        )
        db.commit()
        email_sent = False
        try:
            email_sent = _send_reset_email(user.email, raw_tok, expires_minutes=30)
        except Exception as smtp_err:
            print(f"[SMTP_RESET_ERROR] {type(smtp_err).__name__}: {smtp_err}", flush=True)
        if os.getenv("EXPOSE_RESET_TOKEN", "").strip().lower() in ("1", "true", "yes"):
            reset_token_plain = raw_tok
    msg_text = (
        "Password reset token has been sent to your email."
        if ("email_sent" in locals() and email_sent)
        else "Automated email reset is currently unavailable. Please contact your HumaveliOS administrator to reset your password."
    )
    resp = {
        "message": msg_text,
        "expires_in_minutes": 30,
    }
    if reset_token_plain:
        resp["reset_token"] = reset_token_plain
    return resp


@app.post("/auth/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    if len(payload.new_password or "") < 8:
        raise HTTPException(status_code=400, detail="New password must be at least 8 characters long")
    tok_hash = _hash_reset_token((payload.token or "").strip())
    now_dt = datetime.utcnow()
    token_row = (
        db.query(PasswordResetToken)
        .filter(
            PasswordResetToken.token_hash == tok_hash,
            PasswordResetToken.used_at.is_(None),
            PasswordResetToken.expires_at > now_dt,
        )
        .first()
    )
    if not token_row:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token")
    user = db.query(User).filter(User.id == token_row.user_id, User.is_active == True).first()
    if not user:
        raise HTTPException(status_code=400, detail="Account is inactive or not found")
    salt_bytes = secrets.token_bytes(16)
    user.password_salt = base64.urlsafe_b64encode(salt_bytes).decode("ascii")
    user.password_hash = hash_password(payload.new_password, salt_bytes)
    token_row.used_at = now_dt
    log_audit(
        db,
        request,
        "PASSWORD_RESET_COMPLETED",
        "Authentication",
        target_type="User",
        target_id=str(user.id),
        details="Password reset completed via token",
        actor_user_id=user.id,
        actor_email=user.email,
    )
    db.commit()
    return {"message": "Password has been reset successfully. You can now sign in with your new password."}


@app.post("/auth/forgot-username")
def forgot_username(payload: ForgotUsernameRequest, db: Session = Depends(get_db)):
    ident = (payload.identifier or "").strip()
    if not ident:
        raise HTTPException(status_code=400, detail="Please provide your employee ID or registered email")
    matched_email = None
    emp = (
        db.query(Employee)
        .filter((Employee.employee_id.ilike(ident)) | (Employee.email.ilike(ident)))
        .first()
    )
    if emp and emp.email:
        u = db.query(User).filter(User.email.ilike(emp.email), User.is_active == True).first()
        if u:
            matched_email = u.email
    if not matched_email:
        u = db.query(User).filter(User.email.ilike(ident), User.is_active == True).first()
        if u:
            matched_email = u.email
    return {
        "message": "If a matching active account exists, its sign-in username (email) is shown below.",
        "username": matched_email,
    }

@app.get("/audit-logs", response_model=list[AuditLogResponse])
def get_audit_logs(
    request: Request,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    action: Optional[str] = Query(default=None),
    module: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    ensure_admin_request(request)

    query = db.query(AuditLog)

    if action and action != "All":
        query = query.filter(AuditLog.action == action)

    if module and module != "All":
        query = query.filter(AuditLog.module == module)

    if search:
        pattern = f"%{search}%"
        query = query.filter(
            (AuditLog.actor_email.ilike(pattern))
            | (AuditLog.target_type.ilike(pattern))
            | (AuditLog.target_id.ilike(pattern))
            | (AuditLog.details.ilike(pattern))
        )

    logs = (
        query
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    actor_ids = {l.actor_user_id for l in logs if l.actor_user_id}
    actor_emails = {l.actor_email.strip().lower() for l in logs if l.actor_email}
    photo_by_uid: dict[int, Optional[str]] = {}
    photo_by_email: dict[str, Optional[str]] = {}
    user_conditions = []
    if actor_ids:
        user_conditions.append(User.id.in_(actor_ids))
    if actor_emails:
        user_conditions.append(User.email.in_(actor_emails))
    if user_conditions:
        users = db.query(User).filter(or_(*user_conditions)).all()
        uids = [u.id for u in users]
        prof_map = (
            {p.user_id: p for p in db.query(UserProfile).filter(UserProfile.user_id.in_(uids)).all()}
            if uids
            else {}
        )
        for u in users:
            prof = prof_map.get(u.id)
            url = build_photo_url(prof.photo_key, prof.photo_updated_at) if prof else None
            photo_by_uid[u.id] = url
            photo_by_email[u.email.strip().lower()] = url

    enriched: list[AuditLogResponse] = []
    for l in logs:
        item = AuditLogResponse.model_validate(l)
        item.actor_photo_url = (
            photo_by_uid.get(l.actor_user_id)
            if l.actor_user_id and l.actor_user_id in photo_by_uid
            else photo_by_email.get((l.actor_email or "").strip().lower())
        )
        enriched.append(item)
    return enriched


# ============================================================
# USER & ROLE MANAGEMENT
# ============================================================


def ensure_admin_request(request: Request) -> None:
    if getattr(request.state, "user", {}).get("role") != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required")


def sign_photo_key(photo_key: str) -> str:
    return hmac.new(
        AUTH_SECRET.encode("utf-8"),
        f"photo:{photo_key}".encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:32]


def verify_photo_signature(photo_key: str, sig: str) -> bool:
    if not photo_key or not sig:
        return False
    expected = sign_photo_key(photo_key)
    return hmac.compare_digest(expected, sig)


def build_photo_url(photo_key: Optional[str], updated_at: Optional[datetime] = None) -> Optional[str]:
    if not photo_key:
        return None
    sig = sign_photo_key(photo_key)
    version = int(updated_at.timestamp()) if updated_at else 1
    return f"/profile/photos/{photo_key}?sig={sig}&v={version}"


def detect_image_extension(data: bytes, content_type: Optional[str]) -> str:
    if len(data) > MAX_AVATAR_BYTES:
        raise HTTPException(
            status_code=400,
            detail="Profile photo exceeds the 5 MB maximum upload size",
        )
    if len(data) < 12:
        raise HTTPException(status_code=400, detail="Uploaded file is empty or invalid")

    mime = (content_type or "").split(";")[0].strip().lower()
    if mime and mime not in ALLOWED_AVATAR_MIMES:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format. Please upload a JPG, PNG, or WEBP image.",
        )

    if data[:3] == b"\xff\xd8\xff":
        return ".jpg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return ".png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp"

    raise HTTPException(
        status_code=400,
        detail="Invalid image file content. Supported formats: JPG, PNG, WEBP.",
    )


def delete_photo_file(photo_key: Optional[str]) -> None:
    if not photo_key:
        return
    safe_name = Path(photo_key).name
    if safe_name != photo_key:
        return
    target = UPLOAD_DIR / safe_name
    try:
        if target.is_file():
            target.unlink()
    except OSError:
        pass


def get_employee_for_user(user: User, db: Session) -> Optional[Employee]:
    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    if link:
        emp = db.query(Employee).filter(Employee.id == link.employee_id).first()
        if emp:
            return emp
    if user.email:
        return db.query(Employee).filter(Employee.email == user.email.strip().lower()).first()
    return None


def get_editable_fields_for_role(role: str) -> list[str]:
    if role in {"admin", "hr"}:
        return ["full_name", "designation", "department", "phone", "location", "bio", "skills", "photo"]
    if role == "manager":
        return ["full_name", "phone", "location", "bio", "skills", "photo"]
    return ["phone", "location", "bio", "skills", "photo"]


def default_role_designation(role: str) -> str:
    return {
        "admin": "System Administrator",
        "hr": "HR Operations Lead",
        "manager": "People Manager",
        "employee": "Team Member",
    }.get(role, "Team Member")


def default_role_department(role: str) -> Optional[str]:
    return {
        "admin": "Administration",
        "hr": "People Operations",
    }.get(role)


def fallback_name_from_email(email: str) -> str:
    local = (email or "").split("@", 1)[0]
    words = [w for w in local.replace(".", " ").replace("_", " ").replace("-", " ").split() if w]
    return " ".join(w.capitalize() for w in words) or email


def build_profile_payload(user: User, db: Session) -> dict:
    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    emp = get_employee_for_user(user, db)

    full_name = (
        (emp.full_name if emp and emp.full_name else None)
        or (profile.full_name if profile and profile.full_name else None)
        or fallback_name_from_email(user.email)
    )
    designation = (
        (emp.designation if emp and emp.designation else None)
        or (profile.designation if profile and profile.designation else None)
        or default_role_designation(user.role)
    )
    department = (
        (emp.department if emp and emp.department else None)
        or (profile.department if profile and profile.department else None)
        or default_role_department(user.role)
    )
    location = (profile.location if profile and profile.location is not None else None) or (emp.location if emp else None)
    skills = (profile.skills if profile and profile.skills is not None else None) or (emp.skills if emp else None)
    photo_url = build_photo_url(profile.photo_key if profile else None, profile.photo_updated_at if profile else None)

    return {
        "user_id": user.id,
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active,
        "full_name": full_name,
        "designation": designation,
        "department": department,
        "employee_pk": emp.id if emp else None,
        "employee_id": emp.employee_id if emp else None,
        "manager": emp.manager if emp else None,
        "date_of_joining": (
            emp.date_of_joining.date() if emp and isinstance(emp.date_of_joining, datetime) else (emp.date_of_joining if emp else None)
        ),
        "employment_type": emp.employment_type if emp else None,
        "status": emp.status if emp else ("Active" if user.is_active else "Inactive"),
        "phone": profile.phone if profile else None,
        "location": location,
        "bio": profile.bio if profile else None,
        "skills": skills,
        "photo_url": photo_url,
        "photo_updated_at": profile.photo_updated_at if profile else None,
        "updated_at": (profile.updated_at if profile else None) or user.updated_at,
        "editable_fields": get_editable_fields_for_role(user.role),
    }


def _employee_profile_lookup(employees: list[Employee], db: Session) -> dict[int, tuple[Optional[User], Optional[UserProfile]]]:
    if not employees:
        return {}
    emp_ids = [e.id for e in employees]
    emails = [e.email.strip().lower() for e in employees if e.email]
    links = db.query(UserEmployeeLink).filter(UserEmployeeLink.employee_id.in_(emp_ids)).all()
    emp_to_user_id: dict[int, int] = {lk.employee_id: lk.user_id for lk in links}

    users_by_id: dict[int, User] = {}
    users_by_email: dict[str, User] = {}
    user_query_ids = list(emp_to_user_id.values())
    user_conditions = []
    if user_query_ids:
        user_conditions.append(User.id.in_(user_query_ids))
    if emails:
        user_conditions.append(User.email.in_(emails))
    if user_conditions:
        users = db.query(User).filter(or_(*user_conditions)).all()
        for u in users:
            users_by_id[u.id] = u
            users_by_email[u.email.strip().lower()] = u

    resolved_users: dict[int, User] = {}
    for emp in employees:
        uid = emp_to_user_id.get(emp.id)
        u = users_by_id.get(uid) if uid else users_by_email.get((emp.email or "").strip().lower())
        if u:
            resolved_users[emp.id] = u

    all_uids = [u.id for u in resolved_users.values()]
    profiles_by_uid: dict[int, UserProfile] = {}
    if all_uids:
        for prof in db.query(UserProfile).filter(UserProfile.user_id.in_(all_uids)).all():
            profiles_by_uid[prof.user_id] = prof

    result: dict[int, tuple[Optional[User], Optional[UserProfile]]] = {}
    for emp in employees:
        u = resolved_users.get(emp.id)
        prof = profiles_by_uid.get(u.id) if u else None
        result[emp.id] = (u, prof)
    return result


def serialize_employees(employees: list[Employee], db: Session) -> list[EmployeeResponse]:
    if not employees:
        return []
    lookup = _employee_profile_lookup(employees, db)
    results: list[EmployeeResponse] = []
    for emp in employees:
        u, prof = lookup.get(emp.id, (None, None))
        item = EmployeeResponse.model_validate(emp)
        item.user_id = u.id if u else None
        if prof:
            item.photo_url = build_photo_url(prof.photo_key, prof.photo_updated_at)
            item.bio = prof.bio
            item.phone = prof.phone
        results.append(item)
    return results


def serialize_employee(employee: Employee, db: Session) -> EmployeeResponse:
    return serialize_employees([employee], db)[0]


def build_user_response(user: User, db: Session) -> dict:
    summary = build_profile_payload(user, db)
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active,
        "employee_id": summary["employee_pk"],
        "employee_name": summary["full_name"] if summary["employee_pk"] else None,
        "full_name": summary["full_name"],
        "designation": summary["designation"],
        "photo_url": summary["photo_url"],
        "created_at": user.created_at,
        "updated_at": user.updated_at,
    }


def ensure_employee_link_available(employee_id: int, db: Session, *, exclude_user_id: int | None = None) -> Employee:
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee profile not found")
    query = db.query(UserEmployeeLink).filter(UserEmployeeLink.employee_id == employee_id)
    if exclude_user_id is not None:
        query = query.filter(UserEmployeeLink.user_id != exclude_user_id)
    if query.first():
        raise HTTPException(status_code=409, detail="This employee profile is already linked to another user")
    return employee


def log_audit(
    db: Session,
    request: Request | None,
    action: str,
    module: str,
    *,
    target_type: str | None = None,
    target_id: str | int | None = None,
    details: str | None = None,
    actor_user_id: int | None = None,
    actor_email: str | None = None,
) -> None:
    """Record a non-sensitive activity entry without blocking the main action."""
    state_user = getattr(getattr(request, "state", None), "user", {}) if request else {}
    if actor_user_id is None and state_user.get("sub"):
        try:
            actor_user_id = int(state_user["sub"])
        except (TypeError, ValueError):
            actor_user_id = None

    if actor_email is None:
        actor_email = state_user.get("email") or "unknown"

    try:
        db.add(
            AuditLog(
                actor_user_id=actor_user_id,
                actor_email=actor_email,
                action=action,
                module=module,
                target_type=target_type,
                target_id=str(target_id) if target_id is not None else None,
                details=details,
            )
        )
        db.commit()
    except Exception:
        db.rollback()
def get_linked_employee_id(request: Request, db: Session) -> Optional[int]:
    """Resolve the employee profile linked to the current user."""
    user_id = int(request.state.user["sub"])

    link = (
        db.query(UserEmployeeLink)
        .filter(UserEmployeeLink.user_id == user_id)
        .first()
    )

    if link:
        return link.employee_id

    email = str(request.state.user.get("email", "")).strip().lower()

    employee = (
        db.query(Employee)
        .filter(Employee.email == email)
        .first()
    )

    return employee.id if employee else None


def get_manager_scope(request: Request, db: Session) -> dict:
    """Resolve the current manager's own employee record and direct report IDs."""
    state_user = getattr(getattr(request, "state", None), "user", {}) or {}
    user_email = str(state_user.get("email", "")).strip().lower()
    own_id = get_linked_employee_id(request, db)
    own_emp = db.query(Employee).filter(Employee.id == own_id).first() if own_id else None

    match_keys = {k for k in [user_email] if k}
    if own_emp:
        if own_emp.full_name and own_emp.full_name.strip():
            match_keys.add(own_emp.full_name.strip().lower())
        if own_emp.email and own_emp.email.strip():
            match_keys.add(own_emp.email.strip().lower())
        if own_emp.employee_id and own_emp.employee_id.strip():
            match_keys.add(own_emp.employee_id.strip().lower())

    direct_reports = []
    if match_keys:
        for emp in db.query(Employee).all():
            if own_emp and emp.id == own_emp.id:
                continue
            mgr_val = (emp.manager or "").strip().lower()
            if mgr_val and mgr_val in match_keys:
                direct_reports.append(emp)

    direct_report_ids = {emp.id for emp in direct_reports}
    allowed_ids = set(direct_report_ids)
    if own_emp:
        allowed_ids.add(own_emp.id)

    return {
        "own_employee": own_emp,
        "own_employee_id": own_emp.id if own_emp else None,
        "direct_reports": direct_reports,
        "direct_report_ids": direct_report_ids,
        "allowed_employee_ids": allowed_ids,
    }


def ensure_manager_employee_access(
    request: Request,
    employee_id: int,
    db: Session,
    *,
    allow_self: bool = True,
) -> None:
    """Enforce that managers can only access direct reports (and optionally themselves)."""
    role = getattr(getattr(request, "state", None), "user", {}).get("role")
    if role != "manager":
        return
    scope = get_manager_scope(request, db)
    allowed = scope["allowed_employee_ids"] if allow_self else scope["direct_report_ids"]
    if employee_id not in allowed:
        raise HTTPException(
            status_code=403,
            detail="Managers can only access their own record and direct reports",
        )

@app.get("/users", response_model=list[UserResponse])
def list_users(request: Request, db: Session = Depends(get_db)):
    ensure_admin_request(request)
    users = db.query(User).order_by(User.created_at.asc()).all()
    return [build_user_response(user, db) for user in users]


@app.delete("/users/{user_id}")
def delete_user(user_id: int, request: Request, db: Session = Depends(get_db)):
    ensure_admin_request(request)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    current_admin_id = int(request.state.user["sub"])
    if user.id == current_admin_id:
        raise HTTPException(status_code=400, detail="You cannot delete the administrator account you are currently using")

    if user.role == "admin" and user.is_active:
        active_admins = db.query(User).filter(
            User.role == "admin",
            User.is_active == True,
            User.id != user.id,
        ).count()
        if active_admins == 0:
            raise HTTPException(status_code=400, detail="At least one active administrator must remain")

    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    if link:
        db.delete(link)

    deleted_email = user.email
    deleted_role = user.role
    db.delete(user)
    db.commit()
    log_audit(
        db,
        request,
        "USER_DELETED",
        "Users & Roles",
        target_type="User",
        target_id=user_id,
        details=f"Deleted user {deleted_email} ({deleted_role})",
    )
    return {"message": "User deleted successfully", "email": deleted_email}


@app.post("/users", response_model=UserResponse, status_code=201)
def create_user(user_data: UserCreateRequest, request: Request, db: Session = Depends(get_db)):
    ensure_admin_request(request)
    email = str(user_data.email).strip().lower()
    role = user_data.role.strip().lower()
    password = user_data.password
    if role not in USER_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Choose one of: {', '.join(sorted(USER_ROLES))}")
    if len(password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters long")
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="A user with this email already exists")

    employee = None
    if user_data.employee_id is not None:
        if role != "employee":
            raise HTTPException(status_code=400, detail="Employee profile linking is available only for Employee accounts")
        employee = ensure_employee_link_available(user_data.employee_id, db)

    salt = secrets.token_bytes(16)
    user = User(
        email=email,
        password_salt=base64.urlsafe_b64encode(salt).decode("ascii"),
        password_hash=hash_password(password, salt),
        role=role,
        is_active=True,
    )
    db.add(user)
    db.flush()
    if employee is not None:
        db.add(UserEmployeeLink(user_id=user.id, employee_id=employee.id))
    db.commit()
    db.refresh(user)
    log_audit(
        db,
        request,
        "USER_CREATED",
        "Users & Roles",
        target_type="User",
        target_id=user.id,
        details=f"Created user {user.email} with role {user.role}",
    )
    return build_user_response(user, db)


@app.put("/users/{user_id}", response_model=UserResponse)
def update_user(user_id: int, user_data: UserUpdateRequest, request: Request, db: Session = Depends(get_db)):
    ensure_admin_request(request)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    current_admin_id = int(request.state.user["sub"])
    old_role = user.role
    old_active = user.is_active
    changes = []

    if user.id == current_admin_id and user_data.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own administrator account")

    if user_data.role is not None:
        if user.id == current_admin_id and user_data.role.strip().lower() != "admin":
            raise HTTPException(status_code=400, detail="You cannot change your own administrator role")
        role = user_data.role.strip().lower()
        if role not in USER_ROLES:
            raise HTTPException(status_code=400, detail=f"Invalid role. Choose one of: {', '.join(sorted(USER_ROLES))}")
        if user.role == "admin" and role != "admin" and user.is_active:
            active_admins = db.query(User).filter(User.role == "admin", User.is_active == True, User.id != user.id).count()
            if active_admins == 0:
                raise HTTPException(status_code=400, detail="At least one active administrator must remain")
        user.role = role
        changes.append(f"role: {old_role} -> {role}")
        if role != "employee":
            existing_link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
            if existing_link:
                db.delete(existing_link)

    if user_data.password is not None:
        if len(user_data.password) < 8:
            raise HTTPException(status_code=400, detail="Password must be at least 8 characters long")
        salt = secrets.token_bytes(16)
        user.password_salt = base64.urlsafe_b64encode(salt).decode("ascii")
        user.password_hash = hash_password(user_data.password, salt)
        changes.append("password changed")

    if user_data.is_active is not None:
        if user.role == "admin" and user.is_active and user_data.is_active is False:
            active_admins = db.query(User).filter(User.role == "admin", User.is_active == True, User.id != user.id).count()
            if active_admins == 0:
                raise HTTPException(status_code=400, detail="At least one active administrator must remain")
        user.is_active = user_data.is_active
        if old_active != user_data.is_active:
            changes.append(f"status: {'active' if old_active else 'inactive'} -> {'active' if user_data.is_active else 'inactive'}")

    db.commit()
    db.refresh(user)
    log_audit(
        db,
        request,
        "USER_UPDATED",
        "Users & Roles",
        target_type="User",
        target_id=user.id,
        details="; ".join(changes) if changes else "User update request completed",
    )
    return build_user_response(user, db)


@app.put("/users/{user_id}/employee", response_model=UserResponse)
def link_employee_to_user(
    user_id: int,
    link_data: UserEmployeeLinkRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    ensure_admin_request(request)
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.role != "employee":
        raise HTTPException(status_code=400, detail="Only Employee accounts can be linked to an employee profile")

    existing = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    if link_data.employee_id is None:
        if existing:
            linked_employee_id = existing.employee_id
            db.delete(existing)
            db.commit()
            log_audit(
                db,
                request,
                "USER_EMPLOYEE_UNLINKED",
                "Users & Roles",
                target_type="User",
                target_id=user.id,
                details=f"Unlinked employee profile {linked_employee_id}",
            )
        return build_user_response(user, db)

    employee = ensure_employee_link_available(link_data.employee_id, db, exclude_user_id=user.id)
    if existing:
        existing.employee_id = employee.id
    else:
        db.add(UserEmployeeLink(user_id=user.id, employee_id=employee.id))
    db.commit()
    db.refresh(user)
    log_audit(
        db,
        request,
        "USER_EMPLOYEE_LINKED",
        "Users & Roles",
        target_type="User",
        target_id=user.id,
        details=f"Linked employee profile {employee.id}",
    )
    return build_user_response(user, db)


@app.get("/employees/me", response_model=EmployeeResponse)
def get_my_employee_profile(request: Request, db: Session = Depends(get_db)):
    user_id = int(request.state.user["sub"])
    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user_id).first()
    if link:
        employee = db.query(Employee).filter(Employee.id == link.employee_id).first()
        if employee:
            return serialize_employee(employee, db)

    email = str(request.state.user.get("email", "")).strip().lower()
    employee = db.query(Employee).filter(Employee.email == email).first()
    if not employee:
        raise HTTPException(status_code=404, detail="No employee profile is linked to this account")
    return serialize_employee(employee, db)


# ============================================================
# GLOBAL USER PROFILE & PHOTO MANAGEMENT API
# ============================================================

@app.get("/profile/photos/{photo_key}")
def get_profile_photo(
    photo_key: str,
    request: Request,
    sig: Optional[str] = Query(default=None),
):
    safe_name = Path(photo_key).name
    if safe_name != photo_key or not safe_name:
        raise HTTPException(status_code=400, detail="Invalid photo key")

    authorized = False
    if sig and verify_photo_signature(safe_name, sig):
        authorized = True
    else:
        auth_header = request.headers.get("Authorization", "")
        if auth_header.lower().startswith("bearer "):
            token = auth_header.split(" ", 1)[1].strip()
            try:
                decode_token(token)
                authorized = True
            except Exception:
                authorized = False

    if not authorized:
        raise HTTPException(status_code=401, detail="Authentication required to access profile photo")

    target = UPLOAD_DIR / safe_name
    if not target.is_file():
        raise HTTPException(status_code=404, detail="Profile photo not found")

    ext = target.suffix.lower()
    media_type = (
        "image/png" if ext == ".png"
        else "image/webp" if ext == ".webp"
        else "image/jpeg"
    )
    return FileResponse(
        path=str(target),
        media_type=media_type,
        headers={"Cache-Control": "private, max-age=86400"},
    )


@app.get("/profile/me", response_model=UserProfileResponse)
def get_my_profile(request: Request, db: Session = Depends(get_db)):
    user_id = int(request.state.user["sub"])
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    return build_profile_payload(user, db)


@app.put("/profile/me", response_model=UserProfileResponse)
def update_my_profile(
    payload: UserProfileUpdate,
    request: Request,
    db: Session = Depends(get_db),
):
    user_id = int(request.state.user["sub"])
    role = request.state.user.get("role", "employee")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    updates = payload.model_dump(exclude_unset=True)
    allowed_fields = set(get_editable_fields_for_role(role)) - {"photo"}
    disallowed = set(updates.keys()) - allowed_fields
    if disallowed:
        raise HTTPException(
            status_code=403,
            detail=f"You do not have permission to edit restricted profile field(s): {', '.join(sorted(disallowed))}",
        )

    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    if not profile:
        profile = UserProfile(user_id=user.id)
        db.add(profile)
        db.flush()

    emp = get_employee_for_user(user, db)

    if "full_name" in updates:
        clean_name = (updates["full_name"] or "").strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Full name cannot be empty")
        profile.full_name = clean_name
        if emp and role in {"admin", "hr"}:
            emp.full_name = clean_name

    if "designation" in updates:
        clean_desig = (updates["designation"] or "").strip()
        profile.designation = clean_desig or None
        if emp and role in {"admin", "hr"} and clean_desig:
            emp.designation = clean_desig

    if "department" in updates:
        clean_dept = (updates["department"] or "").strip()
        profile.department = clean_dept or None
        if emp and role in {"admin", "hr"} and clean_dept:
            emp.department = clean_dept

    if "phone" in updates:
        profile.phone = (updates["phone"] or "").strip() or None

    if "location" in updates:
        clean_loc = (updates["location"] or "").strip() or None
        profile.location = clean_loc
        if emp:
            emp.location = clean_loc

    if "bio" in updates:
        profile.bio = (updates["bio"] or "").strip() or None

    if "skills" in updates:
        clean_skills = (updates["skills"] or "").strip() or None
        profile.skills = clean_skills
        if emp:
            emp.skills = clean_skills

    db.commit()
    db.refresh(profile)
    log_audit(
        db,
        request,
        "PROFILE_UPDATED",
        "User Profile",
        target_type="UserProfile",
        target_id=user.id,
        details=f"Updated profile fields: {', '.join(sorted(updates.keys())) or 'none'}",
    )
    return build_profile_payload(user, db)


@app.post("/profile/me/photo", response_model=UserProfileResponse)
async def upload_my_profile_photo(
    request: Request,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
):
    user_id = int(request.state.user["sub"])
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    raw_bytes = await file.read(MAX_AVATAR_BYTES + 1)
    ext = detect_image_extension(raw_bytes, file.content_type)

    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    new_key = f"user_{user.id}_{uuid.uuid4().hex}{ext}"
    dest = UPLOAD_DIR / new_key
    dest.write_bytes(raw_bytes)

    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    old_key = profile.photo_key if profile else None
    if not profile:
        profile = UserProfile(user_id=user.id)
        db.add(profile)

    now = datetime.utcnow()
    profile.photo_key = new_key
    profile.photo_updated_at = now
    db.commit()
    db.refresh(profile)

    if old_key and old_key != new_key:
        delete_photo_file(old_key)

    log_audit(
        db,
        request,
        "PROFILE_PHOTO_UPDATED",
        "User Profile",
        target_type="UserProfile",
        target_id=user.id,
        details=f"Uploaded profile photograph ({ext})",
    )
    return build_profile_payload(user, db)


@app.delete("/profile/me/photo", response_model=UserProfileResponse)
def delete_my_profile_photo(request: Request, db: Session = Depends(get_db)):
    user_id = int(request.state.user["sub"])
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    profile = db.query(UserProfile).filter(UserProfile.user_id == user.id).first()
    if profile and profile.photo_key:
        old_key = profile.photo_key
        profile.photo_key = None
        profile.photo_updated_at = datetime.utcnow()
        db.commit()
        delete_photo_file(old_key)
        log_audit(
            db,
            request,
            "PROFILE_PHOTO_REMOVED",
            "User Profile",
            target_type="UserProfile",
            target_id=user.id,
            details="Removed profile photograph",
        )

    return build_profile_payload(user, db)


@app.get("/profile/users/{target_user_id}", response_model=UserProfileResponse)
def get_user_profile_by_id(
    target_user_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")
    current_uid = int(request.state.user["sub"])
    target_user = db.query(User).filter(User.id == target_user_id).first()
    if not target_user:
        raise HTTPException(status_code=404, detail="User profile not found")

    if role == "employee" and target_user.id != current_uid:
        raise HTTPException(status_code=403, detail="Employees can only view their own profile")
    if role == "manager" and target_user.id != current_uid:
        target_emp = get_employee_for_user(target_user, db)
        if not target_emp:
            raise HTTPException(status_code=403, detail="Managers can only view direct reports")
        ensure_manager_employee_access(request, target_emp.id, db, allow_self=True)

    payload = build_profile_payload(target_user, db)
    if target_user.id != current_uid:
        payload["editable_fields"] = []
    return payload


@app.get("/profile/employees/{employee_pk}", response_model=UserProfileResponse)
def get_employee_profile_view(
    employee_pk: int,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")
    emp = db.query(Employee).filter(Employee.id == employee_pk).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    if role == "employee":
        linked_id = get_linked_employee_id(request, db)
        if linked_id != emp.id:
            raise HTTPException(status_code=403, detail="Employees can only view their own profile")
    elif role == "manager":
        ensure_manager_employee_access(request, emp.id, db, allow_self=True)

    lookup = _employee_profile_lookup([emp], db)
    u, prof = lookup.get(emp.id, (None, None))
    if u:
        payload = build_profile_payload(u, db)
        if role not in {"admin", "hr"} and int(request.state.user["sub"]) != u.id:
            payload["editable_fields"] = []
        return payload

    return {
        "user_id": 0,
        "email": emp.email,
        "role": "employee",
        "is_active": emp.is_active,
        "full_name": emp.full_name,
        "designation": emp.designation,
        "department": emp.department,
        "employee_pk": emp.id,
        "employee_id": emp.employee_id,
        "manager": emp.manager,
        "date_of_joining": (
            emp.date_of_joining.date() if isinstance(emp.date_of_joining, datetime) else emp.date_of_joining
        ),
        "employment_type": emp.employment_type,
        "status": emp.status,
        "phone": prof.phone if prof else None,
        "location": emp.location,
        "bio": prof.bio if prof else None,
        "skills": emp.skills,
        "photo_url": build_photo_url(prof.photo_key, prof.photo_updated_at) if prof else None,
        "photo_updated_at": prof.photo_updated_at if prof else None,
        "updated_at": emp.updated_at,
        "editable_fields": ["full_name", "designation", "department", "phone", "location", "bio", "skills"] if role in {"admin", "hr"} else [],
    }


@app.put("/profile/employees/{employee_pk}", response_model=UserProfileResponse)
def update_employee_profile_by_hr(
    employee_pk: int,
    payload: UserProfileUpdate,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")
    if role not in {"admin", "hr"}:
        raise HTTPException(status_code=403, detail="Only HR and administrators can update employee profiles")

    emp = db.query(Employee).filter(Employee.id == employee_pk).first()
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    updates = payload.model_dump(exclude_unset=True)
    if "full_name" in updates:
        clean_name = (updates["full_name"] or "").strip()
        if not clean_name:
            raise HTTPException(status_code=400, detail="Full name cannot be empty")
        emp.full_name = clean_name
    if "designation" in updates and (updates["designation"] or "").strip():
        emp.designation = updates["designation"].strip()
    if "department" in updates and (updates["department"] or "").strip():
        emp.department = updates["department"].strip()
    if "location" in updates:
        emp.location = (updates["location"] or "").strip() or None
    if "skills" in updates:
        emp.skills = (updates["skills"] or "").strip() or None

    lookup = _employee_profile_lookup([emp], db)
    u, prof = lookup.get(emp.id, (None, None))
    if u:
        if not prof:
            prof = UserProfile(user_id=u.id)
            db.add(prof)
            db.flush()
        if "full_name" in updates:
            prof.full_name = emp.full_name
        if "designation" in updates:
            prof.designation = emp.designation
        if "department" in updates:
            prof.department = emp.department
        if "phone" in updates:
            prof.phone = (updates["phone"] or "").strip() or None
        if "location" in updates:
            prof.location = emp.location
        if "bio" in updates:
            prof.bio = (updates["bio"] or "").strip() or None
        if "skills" in updates:
            prof.skills = emp.skills

    db.commit()
    db.refresh(emp)
    log_audit(
        db,
        request,
        "EMPLOYEE_PROFILE_UPDATED",
        "Employees",
        target_type="Employee",
        target_id=emp.id,
        details=f"Updated profile for {emp.full_name} ({emp.employee_id})",
    )
    return get_employee_profile_view(employee_pk, request, db)


# ============================================================
# PERFORMANCE MANAGEMENT & GOALS API
# ============================================================

def validate_goal_values(
    *,
    progress: int,
    status: str,
    priority: str,
) -> None:
    if progress < 0 or progress > 100:
        raise HTTPException(
            status_code=400,
            detail="Goal progress must be between 0 and 100",
        )

    if status not in GOAL_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid goal status. Choose one of: {', '.join(GOAL_STATUSES)}",
        )

    if priority not in GOAL_PRIORITIES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid goal priority. Choose one of: {', '.join(GOAL_PRIORITIES)}",
        )

    if status == "Completed" and progress != 100:
        raise HTTPException(
            status_code=400,
            detail="A completed goal must have 100% progress",
        )


def serialize_goals(goals: list[PerformanceGoal], db: Session) -> list[PerformanceGoalResponse]:
    if not goals:
        return []
    emp_ids = {g.employee_id for g in goals}
    emp_rows = db.query(Employee).filter(Employee.id.in_(emp_ids)).all()
    emp_map = {emp.id: emp for emp in emp_rows}
    prof_lookup = _employee_profile_lookup(emp_rows, db)
    results: list[PerformanceGoalResponse] = []
    for goal in goals:
        emp = emp_map.get(goal.employee_id)
        item = PerformanceGoalResponse.model_validate(goal)
        if emp:
            item.employee_name = emp.full_name
            item.employee_code = emp.employee_id
            _, prof = prof_lookup.get(emp.id, (None, None))
            if prof:
                item.employee_photo_url = build_photo_url(prof.photo_key, prof.photo_updated_at)
        results.append(item)
    return results


def serialize_goal(goal: PerformanceGoal, db: Session) -> PerformanceGoalResponse:
    return serialize_goals([goal], db)[0]


def get_goal_or_404(goal_id: int, db: Session) -> PerformanceGoal:
    goal = (
        db.query(PerformanceGoal)
        .filter(PerformanceGoal.id == goal_id)
        .first()
    )

    if not goal:
        raise HTTPException(
            status_code=404,
            detail="Performance goal not found",
        )

    return goal


@app.get(
    "/goals",
    response_model=list[PerformanceGoalResponse],
)
def get_goals(
    request: Request,
    employee_id: Optional[int] = Query(default=None),
    cycle: Optional[str] = Query(default=None),
    status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")

    query = (
        db.query(PerformanceGoal)
        .order_by(
            PerformanceGoal.created_at.desc(),
            PerformanceGoal.id.desc(),
        )
    )

    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)

        if linked_employee_id is None:
            raise HTTPException(
                status_code=404,
                detail="No employee profile is linked to this account",
            )

        query = query.filter(
            PerformanceGoal.employee_id == linked_employee_id
        )
    elif role == "manager":
        scope = get_manager_scope(request, db)
        allowed_ids = scope["allowed_employee_ids"]
        if employee_id is not None:
            if employee_id not in allowed_ids:
                raise HTTPException(
                    status_code=403,
                    detail="Managers can only view goals for themselves or direct reports",
                )
            query = query.filter(PerformanceGoal.employee_id == employee_id)
        elif not allowed_ids:
            return []
        else:
            query = query.filter(PerformanceGoal.employee_id.in_(allowed_ids))
    elif employee_id is not None:
        query = query.filter(
            PerformanceGoal.employee_id == employee_id
        )

    if cycle:
        query = query.filter(
            PerformanceGoal.cycle == cycle
        )

    if status and status != "All":
        query = query.filter(
            PerformanceGoal.status == status
        )

    return serialize_goals(query.all(), db)


@app.get("/goals/summary")
def get_goals_summary(
    request: Request,
    employee_id: Optional[int] = Query(default=None),
    cycle: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")

    query = db.query(PerformanceGoal)

    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)

        if linked_employee_id is None:
            raise HTTPException(
                status_code=404,
                detail="No employee profile is linked to this account",
            )

        query = query.filter(
            PerformanceGoal.employee_id == linked_employee_id
        )
    elif role == "manager":
        scope = get_manager_scope(request, db)
        allowed_ids = scope["allowed_employee_ids"]
        if employee_id is not None:
            if employee_id not in allowed_ids:
                raise HTTPException(
                    status_code=403,
                    detail="Managers can only view goal summaries for themselves or direct reports",
                )
            query = query.filter(PerformanceGoal.employee_id == employee_id)
        elif not allowed_ids:
            return {
                "total_goals": 0,
                "completed_goals": 0,
                "in_progress_goals": 0,
                "under_review_goals": 0,
                "not_started_goals": 0,
                "on_hold_goals": 0,
                "average_progress": 0,
            }
        else:
            query = query.filter(PerformanceGoal.employee_id.in_(allowed_ids))
    elif employee_id is not None:
        query = query.filter(
            PerformanceGoal.employee_id == employee_id
        )

    if cycle:
        query = query.filter(
            PerformanceGoal.cycle == cycle
        )

    goals = query.all()

    total = len(goals)
    completed = sum(
        1 for goal in goals
        if goal.status == "Completed"
    )
    in_progress = sum(
        1 for goal in goals
        if goal.status == "In Progress"
    )
    under_review = sum(
        1 for goal in goals
        if goal.status == "Under Review"
    )
    not_started = sum(
        1 for goal in goals
        if goal.status == "Not Started"
    )
    on_hold = sum(
        1 for goal in goals
        if goal.status == "On Hold"
    )

    average_progress = (
        round(
            sum(goal.progress for goal in goals) / total,
            1,
        )
        if total
        else 0
    )

    return {
        "total_goals": total,
        "completed_goals": completed,
        "in_progress_goals": in_progress,
        "under_review_goals": under_review,
        "not_started_goals": not_started,
        "on_hold_goals": on_hold,
        "average_progress": average_progress,
    }


@app.get(
    "/goals/{goal_id}",
    response_model=PerformanceGoalResponse,
)
def get_goal_by_id(
    goal_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")
    goal = get_goal_or_404(goal_id, db)

    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)
        if linked_employee_id is None:
            raise HTTPException(
                status_code=404,
                detail="No employee profile is linked to this account",
            )
        if goal.employee_id != linked_employee_id:
            raise HTTPException(
                status_code=403,
                detail="Employees can only view their own assigned goals",
            )
    elif role == "manager":
        ensure_manager_employee_access(request, goal.employee_id, db, allow_self=True)
    elif role not in {"admin", "hr"}:
        raise HTTPException(
            status_code=403,
            detail="You do not have permission to view goals",
        )

    return serialize_goal(goal, db)


@app.post(
    "/goals",
    response_model=PerformanceGoalResponse,
    status_code=201,
)
def create_goal(
    goal_data: PerformanceGoalCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")

    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(
            status_code=403,
            detail="Only administrators, HR and managers can create goals",
        )

    employee = (
        db.query(Employee)
        .filter(Employee.id == goal_data.employee_id)
        .first()
    )

    if not employee:
        raise HTTPException(
            status_code=404,
            detail="Employee profile not found",
        )

    ensure_manager_employee_access(request, employee.id, db, allow_self=True)

    title = goal_data.title.strip()
    category = goal_data.category.strip()
    cycle = goal_data.cycle.strip()

    if not title:
        raise HTTPException(
            status_code=400,
            detail="Goal title is required",
        )

    if not category:
        raise HTTPException(
            status_code=400,
            detail="Goal category is required",
        )

    if not cycle:
        raise HTTPException(
            status_code=400,
            detail="Goal cycle is required",
        )

    validate_goal_values(
        progress=goal_data.progress,
        status=goal_data.status,
        priority=goal_data.priority,
    )

    due_datetime = (
        datetime.combine(
            goal_data.due_date,
            datetime.min.time(),
        )
        if goal_data.due_date
        else None
    )

    goal = PerformanceGoal(
        employee_id=employee.id,
        title=title,
        description=goal_data.description,
        category=category,
        cycle=cycle,
        due_date=due_datetime,
        progress=goal_data.progress,
        status=goal_data.status,
        priority=goal_data.priority,
        created_by_user_id=int(request.state.user["sub"]),
    )

    db.add(goal)
    db.commit()
    db.refresh(goal)

    log_audit(
        db,
        request,
        "GOAL_CREATED",
        "Performance & Goals",
        target_type="PerformanceGoal",
        target_id=goal.id,
        details=(
            f"Created goal '{goal.title}' for employee "
            f"{employee.id}"
        ),
    )

    return serialize_goal(goal, db)


@app.put(
    "/goals/{goal_id}",
    response_model=PerformanceGoalResponse,
)
def update_goal(
    goal_id: int,
    goal_data: PerformanceGoalUpdate,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(
            status_code=403,
            detail="Only administrators, HR and managers can update goals",
        )

    goal = get_goal_or_404(goal_id, db)
    ensure_manager_employee_access(request, goal.employee_id, db, allow_self=True)

    employee_id_for_access = goal.employee_id
    previous_status = goal.status

    updates = goal_data.model_dump(
        exclude_unset=True
    )

    if "employee_id" in updates:
        ensure_manager_employee_access(request, updates["employee_id"], db, allow_self=True)
        new_employee = (
            db.query(Employee)
            .filter(Employee.id == updates["employee_id"])
            .first()
        )

        if not new_employee:
            raise HTTPException(
                status_code=404,
                detail="Employee profile not found",
            )

        goal.employee_id = new_employee.id
        employee_id_for_access = new_employee.id

    if "title" in updates:
        title = (
            updates["title"].strip()
            if updates["title"] is not None
            else ""
        )

        if not title:
            raise HTTPException(
                status_code=400,
                detail="Goal title cannot be empty",
            )

        goal.title = title

    if "description" in updates:
        goal.description = updates["description"]

    if "category" in updates:
        category = (
            updates["category"].strip()
            if updates["category"] is not None
            else ""
        )

        if not category:
            raise HTTPException(
                status_code=400,
                detail="Goal category cannot be empty",
            )

        goal.category = category

    if "cycle" in updates:
        cycle = (
            updates["cycle"].strip()
            if updates["cycle"] is not None
            else ""
        )

        if not cycle:
            raise HTTPException(
                status_code=400,
                detail="Goal cycle cannot be empty",
            )

        goal.cycle = cycle

    if "due_date" in updates:
        goal.due_date = (
            datetime.combine(
                updates["due_date"],
                datetime.min.time(),
            )
            if updates["due_date"]
            else None
        )

    if "progress" in updates:
        goal.progress = updates["progress"]

    if "status" in updates:
        goal.status = updates["status"]

    if "priority" in updates:
        goal.priority = updates["priority"]

    validate_goal_values(
        progress=goal.progress,
        status=goal.status,
        priority=goal.priority,
    )

    db.commit()
    db.refresh(goal)

    log_audit(
        db,
        request,
        "GOAL_UPDATED",
        "Performance & Goals",
        target_type="PerformanceGoal",
        target_id=goal.id,
        details=(
            f"Updated goal '{goal.title}' for employee {employee_id_for_access}"
            + (
                f" (status: {previous_status} -> {goal.status})"
                if previous_status != goal.status
                else ""
            )
        ),
    )

    return serialize_goal(goal, db)


@app.patch(
    "/goals/{goal_id}/status",
    response_model=PerformanceGoalResponse,
)
def update_goal_status(
    goal_id: int,
    status_data: GoalStatusUpdate,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")
    if role not in {"admin", "hr"}:
        raise HTTPException(
            status_code=403,
            detail="Only HR and administrators can update goal status",
        )

    goal = get_goal_or_404(goal_id, db)
    next_status = status_data.status.strip()
    if next_status not in GOAL_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid goal status. Choose one of: {', '.join(GOAL_STATUSES)}",
        )

    previous_status = goal.status
    goal.status = next_status
    if next_status == "Completed" and goal.progress != 100:
        goal.progress = 100

    validate_goal_values(
        progress=goal.progress,
        status=goal.status,
        priority=goal.priority,
    )

    db.commit()
    db.refresh(goal)

    log_audit(
        db,
        request,
        "GOAL_STATUS_UPDATED",
        "Performance & Goals",
        target_type="PerformanceGoal",
        target_id=goal.id,
        details=json.dumps(
            {
                "previous_status": previous_status,
                "new_status": goal.status,
                "employee_id": goal.employee_id,
                "updated_by": request.state.user.get("email"),
                "updated_at": goal.updated_at.isoformat() if goal.updated_at else datetime.utcnow().isoformat(),
            }
        ),
    )

    return serialize_goal(goal, db)


@app.get(
    "/goals/{goal_id}/history",
    response_model=list[AuditLogResponse],
)
def get_goal_status_history(
    goal_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")
    if role not in {"admin", "hr"}:
        raise HTTPException(
            status_code=403,
            detail="Only HR and administrators can view goal status history",
        )

    get_goal_or_404(goal_id, db)
    return (
        db.query(AuditLog)
        .filter(
            AuditLog.target_type == "PerformanceGoal",
            AuditLog.target_id == str(goal_id),
        )
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .all()
    )


@app.delete("/goals/{goal_id}")
def delete_goal(
    goal_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    role = request.state.user.get("role")

    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(
            status_code=403,
            detail="Only administrators, HR and managers can delete goals",
        )

    goal = get_goal_or_404(goal_id, db)
    ensure_manager_employee_access(request, goal.employee_id, db, allow_self=True)

    deleted_title = goal.title
    deleted_employee_id = goal.employee_id

    db.delete(goal)
    db.commit()

    log_audit(
        db,
        request,
        "GOAL_DELETED",
        "Performance & Goals",
        target_type="PerformanceGoal",
        target_id=goal_id,
        details=(
            f"Deleted goal '{deleted_title}' "
            f"for employee {deleted_employee_id}"
        ),
    )

    return {
        "message": "Performance goal deleted successfully",
        "goal_id": goal_id,
    }


# ============================================================
# AI-GENERATED HYPER-PERSONALIZED ONBOARDING
# ============================================================

def calculate_plan_progress(plan: OnboardingPlan, db: Session) -> int:
    """Calculate and update the completion progress for an onboarding plan."""
    tasks = db.query(OnboardingTask).filter(OnboardingTask.plan_id == plan.id).all()
    if not tasks:
        plan.progress = 0
        plan.status = "Not Started"
        db.commit()
        return 0

    completed_count = sum(1 for t in tasks if t.is_completed)
    progress_pct = int(round((completed_count / len(tasks)) * 100))
    plan.progress = progress_pct

    if progress_pct == 100:
        plan.status = "Completed"
    elif progress_pct > 0:
        plan.status = "In Progress"
    else:
        plan.status = "Not Started"

    db.commit()
    return progress_pct


def build_ai_onboarding_plan_tasks(
    employee: Employee,
    experience_level: str,
    mentor_name: Optional[str],
    focus_areas: Optional[str],
    custom_notes: Optional[str],
) -> tuple[str, list[dict]]:
    """
    Intelligent AI generator that produces a tailored 30-60-90 day onboarding
    roadmap based on role, department, seniority level, skills, and focus areas.
    """
    name = employee.full_name
    dept = (employee.department or "General").strip().lower()
    designation = employee.designation or "Team Member"
    skills_raw = employee.skills or ""
    skills_list = [s.strip() for s in skills_raw.split(",") if s.strip() and s.strip().lower() != "none"]
    focus = focus_areas.strip() if focus_areas else ""
    mentor = mentor_name.strip() if mentor_name else (employee.manager or "Assigned Peer Mentor")
    is_senior = experience_level in {"Senior", "Lead / Executive"}

    # Construct AI Rationale Narrative
    skills_str = f" with recognized proficiency in {', '.join(skills_list[:3])}" if skills_list else ""
    focus_str = f" Key focus tailored to '{focus}'." if focus else ""
    notes_str = f" Incorporating leadership notes: '{custom_notes}'." if custom_notes else ""
    seniority_note = (
        "Foundational training has been accelerated to emphasize high-autonomy architecture, strategy, and cross-functional leadership."
        if is_senior
        else "Structured with guided onboarding, mentorship checkpoints, and step-by-step milestone delivery."
    )

    ai_summary = (
        f"Hyper-personalized 90-day onboarding journey curated for {name} ({designation}, {employee.department}){skills_str}. "
        f"{seniority_note}{focus_str}{notes_str} Primary mentor assigned: {mentor}."
    )

    tasks: list[dict] = []

    # -------------------------------------------------------------
    # PHASE 1: DAY 1 - 30 (Foundation & Immersion)
    # -------------------------------------------------------------
    if "eng" in dept or "tech" in dept or "software" in dept or "dev" in dept or "product" in dept or "data" in dept:
        skill_focus_item = f"Review {skills_list[0]} & core codebase standards" if skills_list else "Codebase architecture deep dive"
        tasks.extend([
            {
                "phase": "day_30",
                "title": "Hardware & Cloud Dev Environment Setup",
                "description": f"Provision IDE, VPN, SSH keys, repository access, and verify local build & test pipelines. Sync with {mentor}.",
                "category": "Setup",
                "due_day": 3,
            },
            {
                "phase": "day_30",
                "title": "Mandatory Security & SOC2 Compliance Onboarding",
                "description": "Complete compliance training, password manager setup, MFA authentication, and security policy sign-offs.",
                "category": "Compliance",
                "due_day": 7,
            },
            {
                "phase": "day_30",
                "title": f"System Architecture & {skill_focus_item}",
                "description": f"Walkthrough system topology, API contracts, microservices, and database models with {mentor}.",
                "category": "Technical",
                "due_day": 14,
            },
            {
                "phase": "day_30",
                "title": "Ship First Starter PR / Bug Fix to Production",
                "description": "Pick a 'Good First Issue' from the backlog, submit PR through CI/CD, pass code review, and deploy safely.",
                "category": "Milestone",
                "due_day": 21,
            },
            {
                "phase": "day_30",
                "title": f"1-on-1 Coffee Chats with Product & Engineering Leads",
                "description": "Schedule introductory syncs with key squad members, product managers, and QA leads.",
                "category": "Culture",
                "due_day": 25,
            },
            {
                "phase": "day_30",
                "title": "Day 30 Immersion Calibration Review",
                "description": f"Formal 30-day review with {mentor} and manager to review velocity, unblock obstacles, and align on Day 60 targets.",
                "category": "Mentorship",
                "due_day": 30,
            },
        ])
    elif "hr" in dept or "people" in dept or "talent" in dept or "recruit" in dept:
        tasks.extend([
            {
                "phase": "day_30",
                "title": "HRIS & ATS System Access & Tooling Provisioning",
                "description": f"Setup accounts on HumaveliOS, ATS, Slack, and internal documentation wikis with {mentor}.",
                "category": "Setup",
                "due_day": 3,
            },
            {
                "phase": "day_30",
                "title": "Company Policies, Handbook & Compliance Mastery",
                "description": "Review labor compliance standards, employee handbook, benefits policies, and data privacy protocols.",
                "category": "Compliance",
                "due_day": 7,
            },
            {
                "phase": "day_30",
                "title": "Shadow 5 Candidate Screening & Onboarding Sessions",
                "description": f"Observe active recruitment calls and new hire orientations with {mentor} to understand brand voice.",
                "category": "Technical",
                "due_day": 14,
            },
            {
                "phase": "day_30",
                "title": "Facilitate First Independent Candidate / Employee Sync",
                "description": "Conduct your first candidate phone screen or new hire welcome session end-to-end.",
                "category": "Milestone",
                "due_day": 21,
            },
            {
                "phase": "day_30",
                "title": "Cross-department Stakeholder Introductions",
                "description": "Meet department leads (Engineering, Sales, Operations) to map out hiring & people support priorities.",
                "category": "Culture",
                "due_day": 25,
            },
            {
                "phase": "day_30",
                "title": "Day 30 HR Operations Review",
                "description": f"Review initial candidate feedback and onboarding velocity with {mentor}.",
                "category": "Mentorship",
                "due_day": 30,
            },
        ])
    elif "sales" in dept or "market" in dept or "growth" in dept or "rev" in dept:
        tasks.extend([
            {
                "phase": "day_30",
                "title": "CRM Tooling, Pipeline Setup & Lead Routing",
                "description": f"Setup CRM credentials, prospecting extensions, email templates, and calendar links with {mentor}.",
                "category": "Setup",
                "due_day": 3,
            },
            {
                "phase": "day_30",
                "title": "Product Value Proposition & Pitch Deck Certification",
                "description": "Master company product tiers, pricing matrices, buyer personas, and competitive differentiators.",
                "category": "Technical",
                "due_day": 10,
            },
            {
                "phase": "day_30",
                "title": "Shadow 8 Live Customer / Client Pitch Calls",
                "description": f"Take detailed notes on common objection handling and value discovery techniques alongside {mentor}.",
                "category": "Culture",
                "due_day": 18,
            },
            {
                "phase": "day_30",
                "title": "Deliver Mock Pitch Certification to Sales Leadership",
                "description": "Deliver a simulated 20-minute client demo and receive scoring & feedback from senior leadership.",
                "category": "Milestone",
                "due_day": 24,
            },
            {
                "phase": "day_30",
                "title": "Day 30 Sales Ramp-Up Calibration",
                "description": f"Assess lead quota readiness and territory mapping with {mentor}.",
                "category": "Mentorship",
                "due_day": 30,
            },
        ])
    else:
        tasks.extend([
            {
                "phase": "day_30",
                "title": "Workstation & Productivity Stack Configuration",
                "description": f"Configure enterprise email, documentation access, and communication channels with {mentor}.",
                "category": "Setup",
                "due_day": 3,
            },
            {
                "phase": "day_30",
                "title": "Company Mission, Values & Operational Protocols",
                "description": "Complete company values walkthrough, compliance training, and operational SOP readings.",
                "category": "Compliance",
                "due_day": 7,
            },
            {
                "phase": "day_30",
                "title": "Departmental Workflows & Tooling Deep Dive",
                "description": f"Shadow current projects and understand reporting pipelines with {mentor}.",
                "category": "Technical",
                "due_day": 14,
            },
            {
                "phase": "day_30",
                "title": "Deliver First Standard Operating Deliverable",
                "description": "Complete an assigned project deliverable according to team quality benchmarks.",
                "category": "Milestone",
                "due_day": 22,
            },
            {
                "phase": "day_30",
                "title": "Day 30 Milestone & Integration Sync",
                "description": f"Review team integration, deliverables, and expectations for Month 2 with {mentor}.",
                "category": "Mentorship",
                "due_day": 30,
            },
        ])

    # -------------------------------------------------------------
    # PHASE 2: DAY 31 - 60 (Autonomy & Deep Integration)
    # -------------------------------------------------------------
    if "eng" in dept or "tech" in dept or "dev" in dept or "product" in dept:
        tasks.extend([
            {
                "phase": "day_60",
                "title": f"Own Feature Milestone: {'Integration of ' + focus if focus else 'Core Service Feature'}",
                "description": "Lead design and implementation of a substantial feature module from specification to staging deployment.",
                "category": "Technical",
                "due_day": 42,
            },
            {
                "phase": "day_60",
                "title": "Active Participation in Peer PR Reviews & Architecture RFCs",
                "description": "Provide constructive code reviews across at least 5 team PRs and participate in sprint RFC discussions.",
                "category": "Technical",
                "due_day": 48,
            },
            {
                "phase": "day_60",
                "title": "Observability, Telemetry & Monitoring Audit",
                "description": "Build Grafana/Datadog dashboards, error logs, and alerts for your owned service components.",
                "category": "Milestone",
                "due_day": 54,
            },
            {
                "phase": "day_60",
                "title": "Cross-Functional Sync with UX, QA & Product Leads",
                "description": "Collaborate on acceptance criteria, edge case handling, and user test scenarios.",
                "category": "Culture",
                "due_day": 58,
            },
            {
                "phase": "day_60",
                "title": "Day 60 Mid-Point Performance & Autonomy Review",
                "description": f"Evaluate technical autonomy, velocity, and alignment with {mentor} and manager.",
                "category": "Mentorship",
                "due_day": 60,
            },
        ])
    else:
        tasks.extend([
            {
                "phase": "day_60",
                "title": f"Lead Autonomous Project: {focus if focus else 'Quarterly Domain Initiative'}",
                "description": "Execute assigned project workflow independently from planning to delivery.",
                "category": "Technical",
                "due_day": 45,
            },
            {
                "phase": "day_60",
                "title": "Cross-Department Collaboration & Process Optimization",
                "description": "Identify at least one operational bottleneck and propose a documented streamline solution.",
                "category": "Milestone",
                "due_day": 52,
            },
            {
                "phase": "day_60",
                "title": "Participate in Departmental Strategy & Retro Sessions",
                "description": "Contribute feedback and insights during team sprint retrospectives and planning calls.",
                "category": "Culture",
                "due_day": 56,
            },
            {
                "phase": "day_60",
                "title": "Day 60 Progress Review & KPI Check",
                "description": f"Assess autonomy and key results with {mentor}.",
                "category": "Mentorship",
                "due_day": 60,
            },
        ])

    # -------------------------------------------------------------
    # PHASE 3: DAY 61 - 90 (Impact, Leadership & Innovation)
    # -------------------------------------------------------------
    if is_senior:
        tasks.extend([
            {
                "phase": "day_90",
                "title": "Drive Strategic High-Impact Initiative & Architecture Review",
                "description": f"Architect and drive a high-leverage initiative focused on {focus or 'scalability and operational excellence'}.",
                "category": "Milestone",
                "due_day": 75,
            },
            {
                "phase": "day_90",
                "title": "Host Internal Knowledge-Share / Tech Talk Session",
                "description": "Deliver a 30-minute tech talk, case study, or best practices workshop for the broader organization.",
                "category": "Culture",
                "due_day": 82,
            },
            {
                "phase": "day_90",
                "title": "Buddy / Mentor a Newer Team Member or Intern",
                "description": "Provide guidance and support to incoming hires, sharing onboarding insights.",
                "category": "Mentorship",
                "due_day": 86,
            },
            {
                "phase": "day_90",
                "title": "Day 90 Full Onboarding Graduation & Long-Term OKR Roadmapping",
                "description": f"Finalize onboarding roadmap graduation with {mentor} and set 6-month performance objectives.",
                "category": "Milestone",
                "due_day": 90,
            },
        ])
    else:
        tasks.extend([
            {
                "phase": "day_90",
                "title": "Deliver High-Impact Quarterly Milestone Deliverable",
                "description": f"Successfully ship your assigned quarter project with full documentation and quality benchmarks.",
                "category": "Milestone",
                "due_day": 75,
            },
            {
                "phase": "day_90",
                "title": "Contribute to Team Knowledge Base & Documentation",
                "description": "Update team wikis, SOPs, and onboarding guides with insights learned during your first 90 days.",
                "category": "Culture",
                "due_day": 82,
            },
            {
                "phase": "day_90",
                "title": "Day 90 Comprehensive Review & Future Growth Roadmap",
                "description": f"Complete 90-day onboarding graduation review with {mentor} and establish goals for the upcoming cycle.",
                "category": "Mentorship",
                "due_day": 90,
            },
        ])

    return ai_summary, tasks


@app.get(
    "/onboarding",
    response_model=list[OnboardingPlanResponse],
)
def get_onboarding_plans(
    request: Request,
    employee_id: Optional[int] = Query(default=None),
    status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    """Retrieve onboarding plans. Employees can only view their own plan."""
    role = request.state.user.get("role")

    query = db.query(OnboardingPlan).order_by(OnboardingPlan.created_at.desc())

    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)
        if linked_employee_id is None:
            return []
        query = query.filter(OnboardingPlan.employee_id == linked_employee_id)
    elif role == "manager":
        scope = get_manager_scope(request, db)
        allowed_ids = scope["allowed_employee_ids"]
        if employee_id is not None:
            if employee_id not in allowed_ids:
                raise HTTPException(status_code=403, detail="Managers can only access onboarding plans for their team")
            query = query.filter(OnboardingPlan.employee_id == employee_id)
        elif not allowed_ids:
            return []
        else:
            query = query.filter(OnboardingPlan.employee_id.in_(allowed_ids))
    elif employee_id is not None:
        query = query.filter(OnboardingPlan.employee_id == employee_id)

    if status and status != "All":
        query = query.filter(OnboardingPlan.status == status)

    plans = query.all()
    results = []
    plan_emps = [db.query(Employee).filter(Employee.id == p.employee_id).first() for p in plans]
    valid_emps = [e for e in plan_emps if e is not None]
    prof_lookup = _employee_profile_lookup(valid_emps, db)
    emp_by_id = {e.id: e for e in valid_emps}

    for plan in plans:
        tasks = (
            db.query(OnboardingTask)
            .filter(OnboardingTask.plan_id == plan.id)
            .order_by(OnboardingTask.due_day.asc(), OnboardingTask.id.asc())
            .all()
        )
        emp = emp_by_id.get(plan.employee_id)
        _, prof = prof_lookup.get(plan.employee_id, (None, None))

        plan_dict = {
            "id": plan.id,
            "employee_id": plan.employee_id,
            "role_title": plan.role_title,
            "department": plan.department,
            "experience_level": plan.experience_level,
            "mentor_name": plan.mentor_name,
            "focus_areas": plan.focus_areas,
            "ai_summary": plan.ai_summary,
            "target_date_30": plan.target_date_30,
            "target_date_60": plan.target_date_60,
            "target_date_90": plan.target_date_90,
            "status": plan.status,
            "progress": plan.progress,
            "created_at": plan.created_at,
            "updated_at": plan.updated_at,
            "tasks": tasks,
            "employee_name": emp.full_name if emp else f"Employee #{plan.employee_id}",
            "employee_email": emp.email if emp else "",
            "employee_photo_url": build_photo_url(prof.photo_key, prof.photo_updated_at) if prof else None,
        }
        results.append(plan_dict)

    return results


@app.get("/onboarding/summary")
def get_onboarding_summary(
    request: Request,
    db: Session = Depends(get_db),
):
    """Analytics and summary metrics for hyper-personalized onboarding."""
    role = request.state.user.get("role")
    plan_query = db.query(OnboardingPlan)
    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)
        if linked_employee_id is None:
            plans = []
        else:
            plans = plan_query.filter(OnboardingPlan.employee_id == linked_employee_id).all()
    elif role == "manager":
        scope = get_manager_scope(request, db)
        allowed_ids = scope["allowed_employee_ids"]
        plans = plan_query.filter(OnboardingPlan.employee_id.in_(allowed_ids)).all() if allowed_ids else []
    else:
        plans = plan_query.all()
    total_plans = len(plans)

    if total_plans == 0:
        return {
            "total_plans": 0,
            "active_plans": 0,
            "completed_plans": 0,
            "average_progress": 0,
            "on_track_count": 0,
            "needs_attention_count": 0,
            "total_tasks_completed": 0,
            "total_tasks_count": 0,
            "recent_onboardings": [],
        }

    completed_plans = sum(1 for p in plans if p.progress == 100 or p.status == "Completed")
    active_plans = total_plans - completed_plans
    avg_progress = int(round(sum(p.progress for p in plans) / total_plans))

    plan_ids = [p.id for p in plans]
    all_tasks = db.query(OnboardingTask).filter(OnboardingTask.plan_id.in_(plan_ids)).all() if plan_ids else []
    completed_tasks = sum(1 for t in all_tasks if t.is_completed)

    return {
        "total_plans": total_plans,
        "active_plans": active_plans,
        "completed_plans": completed_plans,
        "average_progress": avg_progress,
        "on_track_count": sum(1 for p in plans if p.progress >= 50 or p.status == "Completed"),
        "needs_attention_count": sum(1 for p in plans if p.progress < 30 and p.status != "Completed"),
        "total_tasks_completed": completed_tasks,
        "total_tasks_count": len(all_tasks),
    }


@app.get(
    "/onboarding/{employee_id}",
    response_model=OnboardingPlanResponse,
)
def get_employee_onboarding_plan(
    employee_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    """Get the full onboarding plan and tasks for a specific employee."""
    role = request.state.user.get("role")
    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)
        if linked_employee_id != employee_id:
            raise HTTPException(status_code=403, detail="You can only access your own onboarding roadmap")
    elif role == "manager":
        ensure_manager_employee_access(request, employee_id, db, allow_self=True)

    plan = db.query(OnboardingPlan).filter(OnboardingPlan.employee_id == employee_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="No onboarding plan found for this employee")
    ensure_manager_employee_access(request, plan.employee_id, db, allow_self=True)

    tasks = (
        db.query(OnboardingTask)
        .filter(OnboardingTask.plan_id == plan.id)
        .order_by(OnboardingTask.due_day.asc(), OnboardingTask.id.asc())
        .all()
    )
    emp = db.query(Employee).filter(Employee.id == employee_id).first()

    return {
        "id": plan.id,
        "employee_id": plan.employee_id,
        "role_title": plan.role_title,
        "department": plan.department,
        "experience_level": plan.experience_level,
        "mentor_name": plan.mentor_name,
        "focus_areas": plan.focus_areas,
        "ai_summary": plan.ai_summary,
        "target_date_30": plan.target_date_30,
        "target_date_60": plan.target_date_60,
        "target_date_90": plan.target_date_90,
        "status": plan.status,
        "progress": plan.progress,
        "created_at": plan.created_at,
        "updated_at": plan.updated_at,
        "tasks": tasks,
        "employee_name": emp.full_name if emp else f"Employee #{employee_id}",
        "employee_email": emp.email if emp else "",
    }


@app.post(
    "/onboarding/generate",
    response_model=OnboardingPlanResponse,
)
def generate_ai_onboarding_plan(
    payload: OnboardingGenerateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Generate or regenerate an AI-customized 30-60-90 day onboarding roadmap."""
    role = request.state.user.get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Only admins, HR, and managers can generate onboarding plans")

    employee = db.query(Employee).filter(Employee.id == payload.employee_id).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
    ensure_manager_employee_access(request, employee.id, db, allow_self=True)

    # Target milestone dates based on employee joining date or current date
    base_date = employee.date_of_joining or datetime.utcnow()
    # Ensure base_date is datetime
    if isinstance(base_date, date) and not isinstance(base_date, datetime):
        base_date = datetime.combine(base_date, datetime.min.time())

    from datetime import timedelta
    target_30 = base_date + timedelta(days=30)
    target_60 = base_date + timedelta(days=60)
    target_90 = base_date + timedelta(days=90)

    ai_summary, generated_tasks = build_ai_onboarding_plan_tasks(
        employee=employee,
        experience_level=payload.experience_level,
        mentor_name=payload.mentor_name,
        focus_areas=payload.focus_areas,
        custom_notes=payload.custom_notes,
    )

    # Check if plan already exists; update it or create new
    existing_plan = db.query(OnboardingPlan).filter(OnboardingPlan.employee_id == employee.id).first()

    if existing_plan:
        existing_plan.role_title = employee.designation
        existing_plan.department = employee.department
        existing_plan.experience_level = payload.experience_level
        existing_plan.mentor_name = payload.mentor_name or employee.manager
        existing_plan.focus_areas = payload.focus_areas
        existing_plan.ai_summary = ai_summary
        existing_plan.target_date_30 = target_30
        existing_plan.target_date_60 = target_60
        existing_plan.target_date_90 = target_90
        existing_plan.status = "In Progress"
        existing_plan.progress = 0
        plan = existing_plan

        # Clear previous tasks for fresh AI generation
        db.query(OnboardingTask).filter(OnboardingTask.plan_id == plan.id).delete()
    else:
        plan = OnboardingPlan(
            employee_id=employee.id,
            role_title=employee.designation,
            department=employee.department,
            experience_level=payload.experience_level,
            mentor_name=payload.mentor_name or employee.manager,
            focus_areas=payload.focus_areas,
            ai_summary=ai_summary,
            target_date_30=target_30,
            target_date_60=target_60,
            target_date_90=target_90,
            status="In Progress",
            progress=0,
        )
        db.add(plan)
        db.flush()

    # Insert generated tasks
    created_tasks = []
    for t in generated_tasks:
        task_obj = OnboardingTask(
            plan_id=plan.id,
            phase=t["phase"],
            title=t["title"],
            description=t.get("description"),
            category=t.get("category", "Technical"),
            due_day=t.get("due_day", 30),
            is_completed=False,
        )
        db.add(task_obj)
        created_tasks.append(task_obj)

    db.commit()
    db.refresh(plan)

    log_audit(
        db,
        request,
        "AI_ONBOARDING_PLAN_GENERATED",
        "Onboarding",
        target_type="OnboardingPlan",
        target_id=plan.id,
        details=f"Generated AI personalized onboarding plan for {employee.full_name} ({employee.designation})",
    )

    tasks = (
        db.query(OnboardingTask)
        .filter(OnboardingTask.plan_id == plan.id)
        .order_by(OnboardingTask.due_day.asc(), OnboardingTask.id.asc())
        .all()
    )

    return {
        "id": plan.id,
        "employee_id": plan.employee_id,
        "role_title": plan.role_title,
        "department": plan.department,
        "experience_level": plan.experience_level,
        "mentor_name": plan.mentor_name,
        "focus_areas": plan.focus_areas,
        "ai_summary": plan.ai_summary,
        "target_date_30": plan.target_date_30,
        "target_date_60": plan.target_date_60,
        "target_date_90": plan.target_date_90,
        "status": plan.status,
        "progress": plan.progress,
        "created_at": plan.created_at,
        "updated_at": plan.updated_at,
        "tasks": tasks,
        "employee_name": employee.full_name,
        "employee_email": employee.email,
    }


@app.post(
    "/onboarding/{employee_id}/tasks",
    response_model=OnboardingTaskResponse,
)
def add_onboarding_task(
    employee_id: int,
    payload: OnboardingTaskCreateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Add a custom task to an onboarding plan."""
    role = request.state.user.get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Only admins, HR, and managers can add onboarding tasks")

    plan = db.query(OnboardingPlan).filter(OnboardingPlan.employee_id == employee_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="No onboarding plan found for this employee")
    ensure_manager_employee_access(request, plan.employee_id, db, allow_self=True)

    task = OnboardingTask(
        plan_id=plan.id,
        phase=payload.phase,
        title=payload.title,
        description=payload.description,
        category=payload.category,
        due_day=payload.due_day,
        is_completed=False,
    )
    db.add(task)
    db.commit()
    db.refresh(task)

    calculate_plan_progress(plan, db)

    log_audit(
        db,
        request,
        "ONBOARDING_TASK_ADDED",
        "Onboarding",
        target_type="OnboardingTask",
        target_id=task.id,
        details=f"Added task '{task.title}' to {payload.phase} for employee #{employee_id}",
    )

    return task


@app.patch(
    "/onboarding/tasks/{task_id}",
    response_model=OnboardingTaskResponse,
)
def update_onboarding_task(
    task_id: int,
    payload: OnboardingTaskUpdateRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    """Update task completion or details. Employees can check off their own tasks."""
    task = db.query(OnboardingTask).filter(OnboardingTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    plan = db.query(OnboardingPlan).filter(OnboardingPlan.id == task.plan_id).first()
    role = request.state.user.get("role")

    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)
        if not plan or plan.employee_id != linked_employee_id:
            raise HTTPException(status_code=403, detail="You can only update tasks in your own onboarding plan")
    elif role == "manager":
        if not plan:
            raise HTTPException(status_code=404, detail="Onboarding plan not found")
        ensure_manager_employee_access(request, plan.employee_id, db, allow_self=True)

    if payload.is_completed is not None:
        task.is_completed = payload.is_completed
        task.completed_at = datetime.utcnow() if payload.is_completed else None

    if role in {"admin", "hr", "manager"}:
        if payload.title is not None:
            task.title = payload.title
        if payload.description is not None:
            task.description = payload.description
        if payload.category is not None:
            task.category = payload.category
        if payload.due_day is not None:
            task.due_day = payload.due_day

    db.commit()
    db.refresh(task)

    if plan:
        calculate_plan_progress(plan, db)

    log_audit(
        db,
        request,
        "ONBOARDING_TASK_UPDATED",
        "Onboarding",
        target_type="OnboardingTask",
        target_id=task.id,
        details=f"Updated task #{task.id} (Completed: {task.is_completed})",
    )

    return task


@app.delete("/onboarding/tasks/{task_id}")
def delete_onboarding_task(
    task_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    """Delete a task from an onboarding plan."""
    role = request.state.user.get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Only admins, HR, and managers can delete onboarding tasks")

    task = db.query(OnboardingTask).filter(OnboardingTask.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    plan = db.query(OnboardingPlan).filter(OnboardingPlan.id == task.plan_id).first()
    if plan and role == "manager":
        ensure_manager_employee_access(request, plan.employee_id, db, allow_self=True)
    db.delete(task)
    db.commit()

    if plan:
        calculate_plan_progress(plan, db)

    return {"message": "Task deleted successfully", "task_id": task_id}


@app.delete("/onboarding/{plan_id}")
def delete_onboarding_plan(
    plan_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    """Delete an onboarding plan and all associated tasks."""
    role = request.state.user.get("role")
    if role not in {"admin", "hr"}:
        raise HTTPException(status_code=403, detail="Only admins and HR can delete onboarding plans")

    plan = db.query(OnboardingPlan).filter(OnboardingPlan.id == plan_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="Onboarding plan not found")

    db.delete(plan)
    db.commit()

    log_audit(
        db,
        request,
        "ONBOARDING_PLAN_DELETED",
        "Onboarding",
        target_type="OnboardingPlan",
        target_id=plan_id,
        details=f"Deleted onboarding plan #{plan_id}",
    )

    return {"message": "Onboarding plan deleted successfully", "plan_id": plan_id}

from datetime import timedelta

@app.get("/people-friction")
def get_people_friction(
    request: Request,
    recruitment_stale_days: int = Query(default=14, ge=1, le=180),
    goal_stale_days: int = Query(default=30, ge=1, le=365),
    db: Session = Depends(get_db),
):
    role = getattr(request.state, "user", {}).get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Administrator, HR, or Manager access required")

    manager_allowed_ids: set[int] | None = None
    if role == "manager":
        manager_allowed_ids = get_manager_scope(request, db)["direct_report_ids"]

    now = datetime.utcnow()
    today = date.today()
    findings: list[dict] = []

    def to_date(val):
        if val is None:
            return None
        if isinstance(val, datetime):
            return val.date()
        if isinstance(val, date):
            return val
        return None

    def to_dt(val):
        if val is None:
            return None
        if isinstance(val, datetime):
            return val
        if isinstance(val, date):
            return datetime.combine(val, datetime.min.time())
        return None

    all_employees = db.query(Employee).all()
    if manager_allowed_ids is not None:
        employees = {e.id: e for e in all_employees if e.id in manager_allowed_ids}
    else:
        employees = {e.id: e for e in all_employees}

    # 1. Onboarding delays (incomplete tasks past valid calculated deadline)
    plans = db.query(OnboardingPlan).all()
    plans_by_id = {
        p.id: p
        for p in plans
        if manager_allowed_ids is None or p.employee_id in manager_allowed_ids
    }
    for task in db.query(OnboardingTask).filter(OnboardingTask.is_completed == False).all():
        plan = plans_by_id.get(task.plan_id)
        if not plan:
            continue
        emp = employees.get(plan.employee_id)
        if emp and emp.is_active is False:
            continue

        join_dt = to_dt(emp.date_of_joining) if emp else None
        phase_target = None
        if task.phase == "day_30" and plan.target_date_30:
            phase_target = to_dt(plan.target_date_30)
        elif task.phase == "day_60" and plan.target_date_60:
            phase_target = to_dt(plan.target_date_60)
        elif task.phase == "day_90" and plan.target_date_90:
            phase_target = to_dt(plan.target_date_90)

        if phase_target is not None:
            due_dt = phase_target
        elif join_dt is not None and isinstance(task.due_day, int) and task.due_day >= 0:
            due_dt = join_dt + timedelta(days=task.due_day)
        else:
            continue

        due_d = due_dt.date()
        if due_d >= today:
            continue

        overdue_days = (today - due_d).days
        if overdue_days <= 0:
            continue

        severity = "Critical" if overdue_days >= 14 else ("High" if overdue_days >= 5 else "Needs Review")
        emp_name = emp.full_name if emp else f"Employee #{plan.employee_id}"
        dept = clean_dimension(plan.department) or (clean_dimension(emp.department) if emp else None)

        findings.append({
            "id": f"onboarding_task:{task.id}",
            "category": "onboarding_delay",
            "severity": severity,
            "title": f"Overdue onboarding task: {task.title}",
            "description": f"Onboarding task '{task.title}' ({task.phase}) for {emp_name} is {overdue_days} day(s) past its due date ({due_d.isoformat()}).",
            "evidence": f"Task is incomplete (is_completed=False), calculated due date {due_d.isoformat()} is {overdue_days} day(s) before {today.isoformat()}.",
            "recommended_action": f"Follow up with {emp_name}, assigned mentor ({plan.mentor_name or 'unassigned'}), or manager to unblock and complete '{task.title}'.",
            "source_record_type": "OnboardingTask",
            "source_record_id": task.id,
            "subject_name": emp_name,
            "department": dept,
            "relevant_dates": {"due_date": due_d.isoformat()},
            "elapsed_days": overdue_days,
            "rule": "incomplete_task_past_due_date",
        })

    # 2. Recruitment bottlenecks (active candidates un-updated past threshold; exclude Hired/Rejected/Withdrawn)
    if role in {"admin", "hr"}:
        excluded_stages = {"Hired", "Rejected", "Withdrawn"}
        for cand in db.query(Candidate).all():
            stage = (cand.stage or "").strip()
            if stage in excluded_stages:
                continue
            last_dt = to_dt(cand.updated_at) or to_dt(cand.created_at) or to_dt(cand.applied_date)
            if last_dt is None or last_dt > now:
                continue
            stale_days = (now - last_dt).days
            if stale_days < recruitment_stale_days:
                continue

            severity = "Critical" if stale_days >= recruitment_stale_days * 2 else ("High" if stale_days >= recruitment_stale_days + 7 else "Needs Review")
            dept = clean_dimension(cand.department)
            findings.append({
                "id": f"candidate_stage:{cand.id}",
                "category": "recruitment_bottleneck",
                "severity": severity,
                "title": f"Stalled candidate in {stage}: {cand.full_name}",
                "description": f"Candidate {cand.full_name} ({cand.role}) has remained in stage '{stage}' for {stale_days} day(s) without updates.",
                "evidence": f"Stage is '{stage}' (active pipeline) with last recorded update at {last_dt.date().isoformat()} ({stale_days} day(s) elapsed vs {recruitment_stale_days}-day threshold).",
                "recommended_action": f"Check pipeline status with recruiter ({cand.recruiter or 'unassigned'}) or hiring manager to advance or close out {cand.full_name}'s application.",
                "source_record_type": "Candidate",
                "source_record_id": cand.id,
                "subject_name": cand.full_name,
                "department": dept,
                "relevant_dates": {
                    "applied_date": to_date(cand.applied_date).isoformat() if to_date(cand.applied_date) else None,
                    "last_updated_at": last_dt.date().isoformat(),
                },
                "elapsed_days": stale_days,
                "rule": f"active_candidate_stale_days>={recruitment_stale_days}",
            })

    # 3. Performance follow-ups (incomplete goals not updated past threshold; exclude Completed/On Hold)
    excluded_goal_statuses = {"Completed", "On Hold"}
    for goal in db.query(PerformanceGoal).all():
        if manager_allowed_ids is not None and goal.employee_id not in manager_allowed_ids:
            continue
        g_status = (goal.status or "").strip()
        if g_status in excluded_goal_statuses or goal.progress >= 100:
            continue
        last_dt = to_dt(goal.updated_at) or to_dt(goal.created_at)
        if last_dt is None or last_dt > now:
            continue
        stale_days = (now - last_dt).days
        due_d = to_date(goal.due_date)
        is_overdue = due_d is not None and due_d < today
        if stale_days < goal_stale_days and not is_overdue:
            continue

        emp = employees.get(goal.employee_id)
        emp_name = emp.full_name if emp else f"Employee #{goal.employee_id}"
        dept = clean_dimension(emp.department) if emp else None
        severity = "Critical" if (stale_days >= goal_stale_days * 2 or (is_overdue and (today - due_d).days >= 14)) else ("High" if (stale_days >= goal_stale_days + 15 or is_overdue) else "Needs Review")

        findings.append({
            "id": f"performance_goal:{goal.id}",
            "category": "performance_followup",
            "severity": severity,
            "title": f"Goal follow-up needed: {goal.title}",
            "description": (
                f"Goal '{goal.title}' ({goal.progress}% complete, status '{g_status}') for {emp_name} is overdue by {(today - due_d).days} day(s) (due {due_d.isoformat()})."
                if (is_overdue and due_d and stale_days < goal_stale_days)
                else f"Goal '{goal.title}' ({goal.progress}% complete, status '{g_status}') for {emp_name} has not been updated for {stale_days} day(s)."
            ),
            "evidence": f"Status is '{g_status}' with {goal.progress}% progress; last updated {last_dt.date().isoformat()} ({stale_days} day(s) elapsed vs {goal_stale_days}-day threshold)" + (f"; due {due_d.isoformat()}" if due_d else "") + ".",
            "recommended_action": f"Schedule a check-in with {emp_name} and manager ({emp.manager if emp and emp.manager else 'assigned manager'}) to update progress or adjust goal scope.",
            "source_record_type": "PerformanceGoal",
            "source_record_id": goal.id,
            "subject_name": emp_name,
            "department": dept,
            "relevant_dates": {
                "last_updated_at": last_dt.date().isoformat(),
                "due_date": due_d.isoformat() if due_d else None,
            },
            "elapsed_days": stale_days,
            "rule": f"incomplete_goal_stale_days>={goal_stale_days}_or_overdue",
        })

    finding_ids = [f["id"] for f in findings]
    action_map: dict[str, PeopleFrictionAction] = {}
    if finding_ids:
        stored_actions = (
            db.query(PeopleFrictionAction)
            .filter(PeopleFrictionAction.finding_id.in_(finding_ids))
            .all()
        )
        action_map = {row.finding_id: row for row in stored_actions}

    for f in findings:
        act = action_map.get(f["id"])
        act_status = act.status if act else "open"
        act_due = act.due_date if act else None
        f["action"] = {
            "status": act_status,
            "owner": act.owner if act else None,
            "due_date": act_due,
            "notes": act.notes if act else None,
            "updated_by": act.updated_by if act else None,
            "updated_at": (act.updated_at.isoformat() + "Z") if (act and act.updated_at) else None,
            "is_overdue": _is_action_overdue(act_status, act_due, today),
        }

    available_owners: list[dict] = []
    seen_owners: set[str] = set()
    for emp in employees.values():
        full_name = (getattr(emp, "full_name", None) or "").strip()
        email = (getattr(emp, "email", None) or "").strip()
        dept = clean_dimension(getattr(emp, "department", None))
        if not full_name and not email:
            continue
        value = f"{full_name} ({email})" if (full_name and email) else (full_name or email)
        key = value.lower()
        if key in seen_owners:
            continue
        seen_owners.add(key)
        available_owners.append({
            "value": value,
            "name": full_name or email,
            "email": email or None,
            "department": dept,
        })

    current_user = getattr(request.state, "user", {}) or {}
    actor_email = (current_user.get("email") or current_user.get("username") or "").strip()
    if actor_email and all((o["email"] or "").lower() != actor_email.lower() for o in available_owners):
        available_owners.append({
            "value": actor_email,
            "name": actor_email,
            "email": actor_email,
            "department": "Current User",
        })

    available_owners.sort(key=lambda o: o["name"].lower())

    severity_rank = {"Critical": 0, "High": 1, "Needs Review": 2}
    findings.sort(key=lambda item: (severity_rank.get(item["severity"], 9), -item["elapsed_days"], item["id"]))

    summary = {
        "total_findings": len(findings),
        "critical_findings": sum(1 for f in findings if f["severity"] == "Critical"),
        "high_priority": sum(1 for f in findings if f["severity"] == "High"),
        "needs_review": sum(1 for f in findings if f["severity"] == "Needs Review"),
        "overdue_actions": sum(1 for f in findings if f["action"]["is_overdue"]),
        "by_category": {
            "onboarding_delay": sum(1 for f in findings if f["category"] == "onboarding_delay"),
            "recruitment_bottleneck": sum(1 for f in findings if f["category"] == "recruitment_bottleneck"),
            "performance_followup": sum(1 for f in findings if f["category"] == "performance_followup"),
        },
        "by_status": {
            "open": sum(1 for f in findings if f["action"]["status"] == "open"),
            "in_progress": sum(1 for f in findings if f["action"]["status"] == "in_progress"),
            "resolved": sum(1 for f in findings if f["action"]["status"] == "resolved"),
        },
    }

    return {
        "generated_at": now.isoformat() + "Z",
        "thresholds": {
            "recruitment_stale_days": recruitment_stale_days,
            "goal_stale_days": goal_stale_days,
        },
        "summary": summary,
        "available_owners": available_owners,
        "findings": findings,
    }


VALID_FRICTION_STATUSES = {"open", "in_progress", "resolved"}


class FrictionActionUpsert(BaseModel):
    status: str = "open"
    owner: str | None = None
    due_date: str | None = None
    notes: str | None = None


def _is_action_overdue(status: str | None, due_date_str: str | None, ref_today: date | None = None) -> bool:
    if (status or "open") == "resolved" or not due_date_str:
        return False
    try:
        return date.fromisoformat(due_date_str) < (ref_today or date.today())
    except ValueError:
        return False


def _serialize_friction_action(row: PeopleFrictionAction) -> dict:
    return {
        "finding_id": row.finding_id,
        "status": row.status,
        "owner": row.owner,
        "due_date": row.due_date,
        "notes": row.notes,
        "updated_by": row.updated_by,
        "updated_at": (row.updated_at.isoformat() + "Z") if row.updated_at else None,
        "is_overdue": _is_action_overdue(row.status, row.due_date),
    }


def _manager_owns_friction_finding(finding_id: str, direct_report_ids: set[int], db: Session) -> bool:
    if ":" not in finding_id:
        return False
    kind, raw_id = finding_id.split(":", 1)
    try:
        rec_id = int(raw_id)
    except ValueError:
        return False
    if kind == "onboarding_task":
        task = db.query(OnboardingTask).filter(OnboardingTask.id == rec_id).first()
        if not task:
            return False
        plan = db.query(OnboardingPlan).filter(OnboardingPlan.id == task.plan_id).first()
        return bool(plan and plan.employee_id in direct_report_ids)
    if kind == "performance_goal":
        goal = db.query(PerformanceGoal).filter(PerformanceGoal.id == rec_id).first()
        return bool(goal and goal.employee_id in direct_report_ids)
    return False


@app.get("/people-friction/actions")
def list_people_friction_actions(
    request: Request,
    db: Session = Depends(get_db),
):
    role = getattr(request.state, "user", {}).get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Administrator, HR, or Manager access required")

    rows = db.query(PeopleFrictionAction).order_by(PeopleFrictionAction.updated_at.desc()).all()
    if role == "manager":
        direct_ids = get_manager_scope(request, db)["direct_report_ids"]
        rows = [r for r in rows if _manager_owns_friction_finding(r.finding_id, direct_ids, db)]
    return {"actions": [_serialize_friction_action(r) for r in rows]}


@app.put("/people-friction/actions/{finding_id}")
def upsert_people_friction_action(
    finding_id: str,
    payload: FrictionActionUpsert,
    request: Request,
    db: Session = Depends(get_db),
):
    user = getattr(request.state, "user", {}) or {}
    role = user.get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Administrator, HR, or Manager access required")

    clean_finding_id = finding_id.strip()
    if not clean_finding_id or len(clean_finding_id) > 120:
        raise HTTPException(status_code=400, detail="Invalid finding_id")

    if role == "manager":
        direct_ids = get_manager_scope(request, db)["direct_report_ids"]
        if not _manager_owns_friction_finding(clean_finding_id, direct_ids, db):
            raise HTTPException(
                status_code=403,
                detail="Managers can only update friction actions for their direct reports",
            )

    normalized_status = (payload.status or "open").strip().lower()
    if normalized_status not in VALID_FRICTION_STATUSES:
        raise HTTPException(
            status_code=400,
            detail="Invalid status. Allowed values: open, in_progress, resolved",
        )

    clean_due_date: str | None = None
    if payload.due_date and payload.due_date.strip():
        try:
            clean_due_date = date.fromisoformat(payload.due_date.strip()).isoformat()
        except ValueError:
            raise HTTPException(status_code=400, detail="Invalid due_date format. Use YYYY-MM-DD")

    clean_owner = payload.owner.strip() if payload.owner and payload.owner.strip() else None
    clean_notes = payload.notes.strip() if payload.notes and payload.notes.strip() else None
    actor = user.get("email") or user.get("username") or user.get("sub") or role

    row = (
        db.query(PeopleFrictionAction)
        .filter(PeopleFrictionAction.finding_id == clean_finding_id)
        .first()
    )
    now_dt = datetime.utcnow()

    if row is None:
        row = PeopleFrictionAction(
            finding_id=clean_finding_id,
            status=normalized_status,
            owner=clean_owner,
            due_date=clean_due_date,
            notes=clean_notes,
            updated_by=actor,
            created_at=now_dt,
            updated_at=now_dt,
        )
        db.add(row)
    else:
        row.status = normalized_status
        row.owner = clean_owner
        row.due_date = clean_due_date
        row.notes = clean_notes
        row.updated_by = actor
        row.updated_at = now_dt

    db.commit()
    db.refresh(row)
    return _serialize_friction_action(row)


# ============================================================
# ROOT
# ============================================================

@app.get("/")
def root():
    return {
        "message": "HumaveliOS API is running",
        "status": "healthy",
        "version": "1.0.0",
        "docs": "/docs",
    }


# ============================================================
# HEALTH
# ============================================================

@app.get("/health")
def health():
    return {
        "status": "healthy",
        "service": "HumaveliOS",
    }


@app.get("/health/ready")
def health_ready(db: Session = Depends(get_db)):
    try:
        db.execute(text("SELECT 1"))
        return {
            "status": "ready",
            "service": "HumaveliOS",
            "database": "connected",
        }
    except Exception:
        return JSONResponse(
            status_code=503,
            content={
                "status": "unavailable",
                "service": "HumaveliOS",
                "database": "error",
            },
        )


# ============================================================
# PUBLIC DEMO REQUESTS
# ============================================================

class DemoRequestCreate(BaseModel):
    full_name: str
    work_email: EmailStr
    company_name: str
    company_size: str
    role: str
    message: Optional[str] = None
    honeypot: Optional[str] = None


def _send_demo_notification_email(record: DemoRequest) -> bool:
    smtp_host = os.getenv("SMTP_HOST", "smtp.gmail.com").strip()
    smtp_port = int(os.getenv("SMTP_PORT", "587").strip() or "587")
    smtp_user = os.getenv("SMTP_USER", "").strip()
    smtp_pass = os.getenv("SMTP_PASS", "").strip()
    smtp_from = os.getenv("SMTP_FROM", smtp_user).strip()
    notify_to = os.getenv("DEMO_NOTIFY_EMAIL", smtp_from).strip()
    if not smtp_user or not smtp_pass or not notify_to:
        return False

    msg = EmailMessage()
    msg["Subject"] = f"HumaveliOS Demo Request #{record.id} ({record.company_size})"
    msg["From"] = smtp_from
    msg["To"] = notify_to
    msg.set_content(
        f"New HumaveliOS demo request #{record.id}\n\n"
        f"Name: {record.full_name}\n"
        f"Work Email: {record.work_email}\n"
        f"Company: {record.company_name}\n"
        f"Company Size: {record.company_size}\n"
        f"Role: {record.role}\n"
        f"Message: {record.message or '—'}\n"
    )
    with smtplib.SMTP(smtp_host, smtp_port, timeout=15) as server:
        server.starttls()
        server.login(smtp_user, smtp_pass)
        server.send_message(msg)
    return True


@app.post("/demo-requests", status_code=201)
def create_demo_request(payload: DemoRequestCreate, db: Session = Depends(get_db)):
    if payload.honeypot and payload.honeypot.strip():
        raise HTTPException(status_code=400, detail="Invalid submission")

    full_name = payload.full_name.strip()
    company_name = payload.company_name.strip()
    company_size = payload.company_size.strip()
    role_title = payload.role.strip()
    message_text = payload.message.strip() if payload.message else None

    if len(full_name) < 2 or len(full_name) > 150:
        raise HTTPException(status_code=400, detail="Full name must be between 2 and 150 characters")
    if len(company_name) < 2 or len(company_name) > 150:
        raise HTTPException(status_code=400, detail="Company name must be between 2 and 150 characters")
    if not company_size or not role_title:
        raise HTTPException(status_code=400, detail="Company size and role are required")

    record = DemoRequest(
        full_name=full_name,
        work_email=str(payload.work_email).strip().lower(),
        company_name=company_name,
        company_size=company_size,
        role=role_title,
        message=message_text,
        email_sent=False,
    )
    db.add(record)
    db.commit()
    db.refresh(record)

    email_sent = False
    try:
        email_sent = _send_demo_notification_email(record)
        if email_sent:
            record.email_sent = True
            db.commit()
    except Exception as smtp_err:
        # Never log personal details from the demo request
        print(f"[DEMO_SMTP_ERROR] request_id={record.id} error={type(smtp_err).__name__}", flush=True)

    return {
        "request_id": record.id,
        "status": "received",
        "email_sent": email_sent,
        "message": "Thank you. Your demo request has been recorded and our team will follow up shortly.",
    }


# ============================================================
# MANAGER WORKSPACE
# ============================================================

@app.get("/manager/workspace")
def get_manager_workspace(
    request: Request,
    db: Session = Depends(get_db),
):
    """Return manager's own profile, direct reports, team goals, onboarding, and team friction signals."""
    role = getattr(getattr(request, "state", None), "user", {}).get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Manager access required")

    scope = get_manager_scope(request, db)
    own_emp = scope["own_employee"]
    direct_reports = scope["direct_reports"]
    direct_ids = scope["direct_report_ids"]

    goals_summary = get_goals_summary(request=request, employee_id=None, cycle=None, db=db)
    onboarding_summary = get_onboarding_summary(request=request, db=db)
    onboarding_plans = get_onboarding_plans(request=request, employee_id=None, status=None, db=db)

    friction_payload = get_people_friction(
        request=request,
        recruitment_stale_days=14,
        goal_stale_days=30,
        db=db,
    )
    if role != "manager":
        # Admin/HR viewing /manager/workspace still get the scoped summary if they have direct reports
        pass

    team_list = [
        item.model_dump()
        for item in serialize_employees(sorted(direct_reports, key=lambda e: e.full_name.lower()), db)
    ]

    return {
        "manager_profile": serialize_employee(own_emp, db).model_dump() if own_emp else None,
        "team_count": len(direct_ids),
        "team_members": team_list,
        "team_goals_summary": goals_summary,
        "team_onboarding_summary": onboarding_summary,
        "team_onboarding_plans": onboarding_plans,
        "team_friction": friction_payload,
    }


# ============================================================
# GET ALL EMPLOYEES
# ============================================================

@app.get(
    "/employees",
    response_model=list[EmployeeResponse],
)
def get_employees(
    request: Request,
    skip: int = Query(
        default=0,
        ge=0,
        description="Number of employees to skip",
    ),
    limit: int = Query(
        default=10,
        ge=1,
        le=100,
        description="Maximum number of employees to return",
    ),
    db: Session = Depends(get_db),
):
    query = db.query(Employee)
    role = getattr(getattr(request, "state", None), "user", {}).get("role")
    if role == "manager":
        direct_ids = get_manager_scope(request, db)["direct_report_ids"]
        if not direct_ids:
            return []
        query = query.filter(Employee.id.in_(direct_ids))

    employees = (
        query
        .order_by(Employee.id)
        .offset(skip)
        .limit(limit)
        .all()
    )

    return serialize_employees(employees, db)


# ============================================================
# SEARCH / FILTER EMPLOYEES
# ============================================================

@app.get(
    "/employees/search",
    response_model=list[EmployeeResponse],
)
def search_employees(
    request: Request,
    search: Optional[str] = Query(
        default=None,
        description=(
            "Search employee ID, name, email, "
            "designation or skills"
        ),
    ),
    department: Optional[str] = Query(
        default=None,
        description="Filter by department",
    ),
    status: Optional[str] = Query(
        default=None,
        description="Filter by status",
    ),
    location: Optional[str] = Query(
        default=None,
        description="Filter by location",
    ),
    employment_type: Optional[str] = Query(
        default=None,
        description="Filter by employment type",
    ),
    is_active: Optional[bool] = Query(
        default=None,
        description="Filter by active state",
    ),
    db: Session = Depends(get_db),
):
    query = db.query(Employee)
    role = getattr(getattr(request, "state", None), "user", {}).get("role")
    if role == "manager":
        direct_ids = get_manager_scope(request, db)["direct_report_ids"]
        if not direct_ids:
            return []
        query = query.filter(Employee.id.in_(direct_ids))

    if search:
        search_pattern = f"%{search}%"

        query = query.filter(
            (Employee.employee_id.ilike(search_pattern))
            | (Employee.full_name.ilike(search_pattern))
            | (Employee.email.ilike(search_pattern))
            | (Employee.designation.ilike(search_pattern))
            | (Employee.skills.ilike(search_pattern))
        )

    if department:
        query = query.filter(
            Employee.department.ilike(
                f"%{department}%"
            )
        )

    if status:
        query = query.filter(
            Employee.status.ilike(
                f"%{status}%"
            )
        )

    if location:
        query = query.filter(
            Employee.location.ilike(
                f"%{location}%"
            )
        )

    if employment_type:
        query = query.filter(
            Employee.employment_type.ilike(
                f"%{employment_type}%"
            )
        )

    if is_active is not None:
        query = query.filter(
            Employee.is_active == is_active
        )

    return serialize_employees(
        query
        .order_by(Employee.id)
        .all(),
        db,
    )


# ============================================================
# EMPLOYEE COUNT
# ============================================================

@app.get("/employees/count")
def get_employee_count(
    request: Request,
    db: Session = Depends(get_db),
):
    query = db.query(Employee)
    role = getattr(getattr(request, "state", None), "user", {}).get("role")
    if role == "manager":
        direct_ids = get_manager_scope(request, db)["direct_report_ids"]
        if not direct_ids:
            return {"total_employees": 0}
        query = query.filter(Employee.id.in_(direct_ids))

    total_employees = query.count()

    return {
        "total_employees": total_employees,
    }


# ============================================================
# GET EMPLOYEE BY DATABASE ID
# ============================================================

@app.get(
    "/employees/{employee_id}",
    response_model=EmployeeResponse,
)
def get_employee(
    employee_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    ensure_manager_employee_access(request, employee_id, db, allow_self=True)
    employee = (
        db.query(Employee)
        .filter(
            Employee.id == employee_id
        )
        .first()
    )

    if not employee:
        raise HTTPException(
            status_code=404,
            detail="Employee not found",
        )

    return serialize_employee(employee, db)


# ============================================================
# CREATE EMPLOYEE
# ============================================================

@app.post(
    "/employees",
    response_model=EmployeeResponse,
    status_code=201,
)
def create_employee(
    employee_data: EmployeeCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    employee_id = (
        employee_data.employee_id.strip()
    )

    email = (
        str(employee_data.email)
        .strip()
        .lower()
    )

    if not employee_id:
        raise HTTPException(
            status_code=400,
            detail="Employee ID is required",
        )

    if not employee_data.full_name.strip():
        raise HTTPException(
            status_code=400,
            detail="Full name is required",
        )

    if not employee_data.department.strip():
        raise HTTPException(
            status_code=400,
            detail="Department is required",
        )

    if not employee_data.designation.strip():
        raise HTTPException(
            status_code=400,
            detail="Designation is required",
        )

    if (
        employee_data.performance_score
        is not None
    ):
        if not (
            0
            <= employee_data.performance_score
            <= 100
        ):
            raise HTTPException(
                status_code=400,
                detail=(
                    "Performance score must be "
                    "between 0 and 100"
                ),
            )

    existing_employee = (
        db.query(Employee)
        .filter(
            Employee.employee_id
            == employee_id
        )
        .first()
    )

    if existing_employee:
        raise HTTPException(
            status_code=400,
            detail="Employee ID already exists",
        )

    existing_email = (
        db.query(Employee)
        .filter(
            Employee.email == email
        )
        .first()
    )

    if existing_email:
        raise HTTPException(
            status_code=400,
            detail="Email already exists",
        )

    employee = Employee(
        employee_id=employee_id,
        full_name=(
            employee_data.full_name.strip()
        ),
        email=email,
        department=(
            employee_data.department.strip()
        ),
        designation=(
            employee_data.designation.strip()
        ),
        employment_type=(
            employee_data.employment_type.strip()
        ),
        date_of_joining=(
            employee_data.date_of_joining
        ),
        status=(
            employee_data.status.strip()
            or "Active"
        ),
        location=(
            employee_data.location.strip()
            if employee_data.location
            else None
        ),
        manager=(
            employee_data.manager.strip()
            if employee_data.manager
            else None
        ),
        performance_score=(
            employee_data.performance_score
        ),
        skills=(
            employee_data.skills.strip()
            if employee_data.skills
            else None
        ),
        is_active=(
            employee_data.is_active
        ),
    )

    db.add(employee)
    db.commit()
    db.refresh(employee)
    log_audit(
        db,
        request,
        "EMPLOYEE_CREATED",
        "Employees",
        target_type="Employee",
        target_id=employee.id,
        details=f"Created employee {employee.full_name} ({employee.employee_id})",
        actor_user_id=None,
        actor_email="system",
    )

    return serialize_employee(employee, db)


# ============================================================
# UPDATE EMPLOYEE
# ============================================================

@app.put(
    "/employees/{employee_id}",
    response_model=EmployeeResponse,
)
def update_employee(
    employee_id: int,
    employee_data: EmployeeCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    employee = (
        db.query(Employee)
        .filter(
            Employee.id == employee_id
        )
        .first()
    )

    if not employee:
        raise HTTPException(
            status_code=404,
            detail="Employee not found",
        )

    new_employee_id = (
        employee_data.employee_id.strip()
    )

    new_email = (
        str(employee_data.email)
        .strip()
        .lower()
    )

    if (
        employee_data.performance_score
        is not None
    ):
        if not (
            0
            <= employee_data.performance_score
            <= 100
        ):
            raise HTTPException(
                status_code=400,
                detail=(
                    "Performance score must be "
                    "between 0 and 100"
                ),
            )

    duplicate_employee = (
        db.query(Employee)
        .filter(
            Employee.employee_id
            == new_employee_id,
            Employee.id != employee_id,
        )
        .first()
    )

    if duplicate_employee:
        raise HTTPException(
            status_code=400,
            detail="Employee ID already exists",
        )

    duplicate_email = (
        db.query(Employee)
        .filter(
            Employee.email == new_email,
            Employee.id != employee_id,
        )
        .first()
    )

    if duplicate_email:
        raise HTTPException(
            status_code=400,
            detail="Email already exists",
        )

    employee.employee_id = (
        new_employee_id
    )

    employee.full_name = (
        employee_data.full_name.strip()
    )

    employee.email = new_email

    employee.department = (
        employee_data.department.strip()
    )

    employee.designation = (
        employee_data.designation.strip()
    )

    employee.employment_type = (
        employee_data.employment_type.strip()
    )

    employee.date_of_joining = (
        employee_data.date_of_joining
    )

    employee.status = (
        employee_data.status.strip()
        or "Active"
    )

    employee.location = (
        employee_data.location.strip()
        if employee_data.location
        else None
    )

    employee.manager = (
        employee_data.manager.strip()
        if employee_data.manager
        else None
    )

    employee.performance_score = (
        employee_data.performance_score
    )

    employee.skills = (
        employee_data.skills.strip()
        if employee_data.skills
        else None
    )

    employee.is_active = (
        employee_data.is_active
    )

    db.commit()
    db.refresh(employee)
    log_audit(
        db,
        request,
        "EMPLOYEE_UPDATED",
        "Employees",
        target_type="Employee",
        target_id=employee.id,
        details=f"Updated employee {employee.full_name} ({employee.employee_id})",
    )

    return serialize_employee(employee, db)


# ============================================================
# DELETE EMPLOYEE
# ============================================================

@app.delete(
    "/employees/{employee_id}"
)
def delete_employee(
    employee_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    employee = (
        db.query(Employee)
        .filter(
            Employee.id == employee_id
        )
        .first()
    )

    if not employee:
        raise HTTPException(
            status_code=404,
            detail="Employee not found",
        )

    deleted_name = employee.full_name
    deleted_employee_code = employee.employee_id
    db.delete(employee)
    db.commit()
    log_audit(
        db,
        request,
        "EMPLOYEE_DELETED",
        "Employees",
        target_type="Employee",
        target_id=employee_id,
        details=f"Deleted employee {deleted_name} ({deleted_employee_code})",
    )

    return {
        "message": (
            "Employee deleted successfully"
        ),
        "employee_id": employee_id,
    }


# ============================================================
# EMPLOYEE LIFECYCLE
# ============================================================

@app.get("/employees/{employee_id}/lifecycle", response_model=EmployeeLifecycleResponse)
def get_employee_lifecycle(
    employee_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    ensure_manager_employee_access(request, employee_id, db, allow_self=True)
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")

    record = (
        db.query(EmployeeLifecycle)
        .filter(EmployeeLifecycle.employee_id == employee_id)
        .first()
    )

    if record:
        return EmployeeLifecycleResponse(
            employee_id=employee.id,
            employee_name=employee.full_name,
            lifecycle_status=record.lifecycle_status,
            exit_date=record.exit_date.date() if isinstance(record.exit_date, datetime) else record.exit_date,
            exit_reason=record.exit_reason,
            exit_notes=record.exit_notes,
            has_lifecycle_record=True,
            updated_at=record.updated_at,
        )

    inferred_status = "Active" if employee.is_active else "Exited"
    return EmployeeLifecycleResponse(
        employee_id=employee.id,
        employee_name=employee.full_name,
        lifecycle_status=inferred_status,
        has_lifecycle_record=False,
        updated_at=employee.updated_at,
    )


@app.put("/employees/{employee_id}/lifecycle", response_model=EmployeeLifecycleResponse)
def update_employee_lifecycle(
    employee_id: int,
    lifecycle_data: EmployeeLifecycleUpdate,
    request: Request,
    db: Session = Depends(get_db),
):
    employee = db.query(Employee).filter(Employee.id == employee_id).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")

    status = lifecycle_data.lifecycle_status.strip()
    if status not in LIFECYCLE_STATUSES:
        raise HTTPException(
            status_code=400,
            detail=f"Lifecycle status must be one of: {', '.join(LIFECYCLE_STATUSES)}",
        )

    reason = lifecycle_data.exit_reason.strip() if lifecycle_data.exit_reason else None
    notes = lifecycle_data.exit_notes.strip() if lifecycle_data.exit_notes else None
    exit_date = lifecycle_data.exit_date

    if status == "Exited":
        if exit_date is None:
            raise HTTPException(status_code=400, detail="Exit date is required when lifecycle status is Exited")
        if exit_date < employee.date_of_joining.date() if isinstance(employee.date_of_joining, datetime) else exit_date < employee.date_of_joining:
            raise HTTPException(status_code=400, detail="Exit date cannot be before the date of joining")
        if exit_date > date.today():
            raise HTTPException(status_code=400, detail="Exit date cannot be in the future")
    else:
        exit_date = None
        reason = None
        notes = None

    record = (
        db.query(EmployeeLifecycle)
        .filter(EmployeeLifecycle.employee_id == employee_id)
        .first()
    )

    if not record:
        record = EmployeeLifecycle(employee_id=employee.id)
        db.add(record)

    record.lifecycle_status = status
    record.exit_date = datetime.combine(exit_date, datetime.min.time()) if exit_date else None
    record.exit_reason = reason
    record.exit_notes = notes

    if status == "Exited":
        employee.is_active = False
        employee.status = "Inactive"
    else:
        employee.is_active = True
        employee.status = "Active"

    db.commit()
    db.refresh(record)
    log_audit(
        db,
        request,
        "LIFECYCLE_UPDATED",
        "Employee Lifecycle",
        target_type="Employee",
        target_id=employee.id,
        details=f"Lifecycle status set to {record.lifecycle_status}",
    )

    return EmployeeLifecycleResponse(
        employee_id=employee.id,
        employee_name=employee.full_name,
        lifecycle_status=record.lifecycle_status,
        exit_date=exit_date,
        exit_reason=record.exit_reason,
        exit_notes=record.exit_notes,
        has_lifecycle_record=True,
        updated_at=record.updated_at,
    )


@app.get("/lifecycle/summary")
def lifecycle_summary(db: Session = Depends(get_db)):
    employees = db.query(Employee).order_by(Employee.id).all()
    records = db.query(EmployeeLifecycle).all()
    record_by_employee = {record.employee_id: record for record in records}
    today = date.today()

    status_breakdown = {status: 0 for status in LIFECYCLE_STATUSES}
    status_breakdown["Unrecorded"] = 0
    exit_reason_breakdown: dict[str, int] = {}
    monthly_exit_counts: dict[date, int] = {}

    month_starts: list[date] = []
    anchor = date(today.year, today.month, 1)
    for offset in range(11, -1, -1):
        year = anchor.year
        month = anchor.month - offset
        while month <= 0:
            year -= 1
            month += 12
        month_starts.append(date(year, month, 1))
        monthly_exit_counts[date(year, month, 1)] = 0

    recorded_exits = 0
    recent_exits_90_days = 0
    unrecorded_inactive = 0
    exit_tenures_months: list[int] = []
    exit_reason_missing_count = 0
    exit_department_breakdown: dict[str, int] = {}
    exit_location_breakdown: dict[str, int] = {}

    for employee in employees:
        record = record_by_employee.get(employee.id)
        if record:
            lifecycle_status = record.lifecycle_status if record.lifecycle_status in LIFECYCLE_STATUSES else "Unrecorded"
            status_breakdown[lifecycle_status] = status_breakdown.get(lifecycle_status, 0) + 1
            if lifecycle_status == "Exited" and record.exit_date:
                recorded_exits += 1
                exit_date = record.exit_date.date() if isinstance(record.exit_date, datetime) else record.exit_date
                days_ago = (today - exit_date).days
                if 0 <= days_ago <= 90:
                    recent_exits_90_days += 1
                joining_date = employee.date_of_joining.date() if isinstance(employee.date_of_joining, datetime) else employee.date_of_joining
                tenure_months = (exit_date.year - joining_date.year) * 12 + (exit_date.month - joining_date.month)
                if exit_date.day < joining_date.day:
                    tenure_months -= 1
                if tenure_months >= 0:
                    exit_tenures_months.append(tenure_months)

                reason = clean_dimension(record.exit_reason)
                if reason:
                    exit_reason_breakdown[reason] = exit_reason_breakdown.get(reason, 0) + 1
                else:
                    exit_reason_missing_count += 1

                department = clean_dimension(employee.department)
                if department:
                    exit_department_breakdown[department] = exit_department_breakdown.get(department, 0) + 1

                location = clean_dimension(employee.location)
                if location:
                    exit_location_breakdown[location] = exit_location_breakdown.get(location, 0) + 1

                for month_start in month_starts:
                    next_month = date(month_start.year + 1, 1, 1) if month_start.month == 12 else date(month_start.year, month_start.month + 1, 1)
                    if month_start <= exit_date < next_month:
                        monthly_exit_counts[month_start] += 1
                        break
        else:
            if employee.is_active:
                status_breakdown["Active"] += 1
            else:
                status_breakdown["Unrecorded"] += 1
                unrecorded_inactive += 1

    recent_joiners_90_days = 0
    for employee in employees:
        joining_date = employee.date_of_joining.date() if isinstance(employee.date_of_joining, datetime) else employee.date_of_joining
        if joining_date and 0 <= (today - joining_date).days <= 90:
            recent_joiners_90_days += 1

    insights: list[dict[str, str]] = []
    if not employees:
        insights.append({
            "type": "info",
            "title": "Add employees to track lifecycle",
            "message": "HumaveliOS needs employee records before lifecycle analytics can be generated.",
        })
    elif recorded_exits == 0:
        insights.append({
            "type": "info",
            "title": "No recorded exits yet",
            "message": "Record exit dates and reasons when employees leave so HumaveliOS can build evidence-based retention analytics.",
        })
    else:
        insights.append({
            "type": "info",
            "title": "Recorded exits",
            "message": f"HumaveliOS has {recorded_exits} employee exit record(s) with a recorded exit date.",
        })

    if recent_joiners_90_days:
        insights.append({
            "type": "info",
            "title": "Recent joiners",
            "message": f"{recent_joiners_90_days} employee(s) joined in the last 90 days based on recorded joining dates.",
        })

    if unrecorded_inactive:
        insights.append({
            "type": "attention",
            "title": "Inactive records need lifecycle data",
            "message": f"{unrecorded_inactive} inactive employee record(s) do not have a lifecycle record. Add exit details where applicable.",
        })

    top_reason = max(exit_reason_breakdown, key=exit_reason_breakdown.get) if exit_reason_breakdown else None
    if top_reason:
        insights.append({
            "type": "info",
            "title": "Most recorded exit reason",
            "message": f"{top_reason} accounts for {exit_reason_breakdown[top_reason]} recorded exit(s).",
        })

    monthly_exits = [
        {"month": month_start.isoformat(), "label": month_start.strftime("%b %Y"), "count": monthly_exit_counts[month_start]}
        for month_start in month_starts
    ]

    average_tenure_at_exit_months = (
        round(sum(exit_tenures_months) / len(exit_tenures_months), 1)
        if exit_tenures_months
        else None
    )
    exit_reason_coverage = (
        round(((recorded_exits - exit_reason_missing_count) / recorded_exits) * 100, 1)
        if recorded_exits
        else 0
    )

    retention_insights: list[dict[str, str]] = []
    if recorded_exits == 0:
        retention_insights.append({
            "type": "info",
            "title": "No exit records yet",
            "message": "HumaveliOS needs recorded exit dates before retention and exit-pattern analytics can be calculated.",
        })
    else:
        retention_insights.append({
            "type": "info",
            "title": "Recorded exit activity",
            "message": f"HumaveliOS has {recorded_exits} recorded employee exit(s).",
        })
        if average_tenure_at_exit_months is not None:
            retention_insights.append({
                "type": "info",
                "title": "Average tenure at exit",
                "message": f"Recorded exits had an average tenure of {average_tenure_at_exit_months} months based on joining and exit dates.",
            })
        if exit_reason_coverage < 100:
            retention_insights.append({
                "type": "attention",
                "title": "Exit reason data is incomplete",
                "message": f"Exit reasons are recorded for {exit_reason_coverage}% of exits. Complete missing reasons for cleaner exit analysis.",
            })
        top_exit_department = max(exit_department_breakdown, key=exit_department_breakdown.get) if exit_department_breakdown else None
        if top_exit_department:
            retention_insights.append({
                "type": "info",
                "title": "Most recorded exits by department",
                "message": f"{top_exit_department} has the most recorded exits ({exit_department_breakdown[top_exit_department]}). This is a count of recorded exits, not an attrition rate.",
            })

    return {
        "total_employees": len(employees),
        "recorded_lifecycle_records": len(records),
        "recorded_exits": recorded_exits,
        "recent_exits_90_days": recent_exits_90_days,
        "recent_joiners_90_days": recent_joiners_90_days,
        "status_breakdown": status_breakdown,
        "exit_reason_breakdown": dict(sorted(exit_reason_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "monthly_exits": monthly_exits,
        "unrecorded_inactive": unrecorded_inactive,
        "average_tenure_at_exit_months": average_tenure_at_exit_months,
        "exit_reason_coverage": exit_reason_coverage,
        "exit_department_breakdown": dict(sorted(exit_department_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "exit_location_breakdown": dict(sorted(exit_location_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "insights": insights,
        "retention_insights": retention_insights,
        "attrition_note": "HumaveliOS does not calculate a historical attrition rate yet because it does not store workforce snapshots or full historical headcount records. The metrics below describe recorded exits and exit patterns only.",
    }


# ============================================================
# RECRUITMENT CANDIDATES
# ============================================================

@app.get("/candidates", response_model=list[CandidateResponse])
def get_candidates(
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    stage: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    query = db.query(Candidate)

    if stage and stage != "All":
        query = query.filter(Candidate.stage.ilike(f"%{stage}%"))

    if search:
        pattern = f"%{search}%"
        query = query.filter(
            (Candidate.candidate_id.ilike(pattern))
            | (Candidate.full_name.ilike(pattern))
            | (Candidate.email.ilike(pattern))
            | (Candidate.role.ilike(pattern))
            | (Candidate.department.ilike(pattern))
            | (Candidate.source.ilike(pattern))
        )

    return query.order_by(Candidate.id.desc()).offset(skip).limit(limit).all()


@app.post("/candidates", response_model=CandidateResponse, status_code=201)
def create_candidate(candidate_data: CandidateCreate, request: Request, db: Session = Depends(get_db)):
    candidate_id = candidate_data.candidate_id.strip()
    email = str(candidate_data.email).strip().lower()

    if not candidate_id or not candidate_data.full_name.strip() or not candidate_data.role.strip() or not candidate_data.department.strip():
        raise HTTPException(status_code=400, detail="Candidate ID, name, role and department are required")

    if candidate_data.stage not in RECRUITMENT_STAGES:
        raise HTTPException(status_code=400, detail=f"Stage must be one of: {', '.join(RECRUITMENT_STAGES)}")

    if candidate_data.hired_date and candidate_data.hired_date < candidate_data.applied_date:
        raise HTTPException(status_code=400, detail="Hired date cannot be before applied date")

    if db.query(Candidate).filter(Candidate.candidate_id == candidate_id).first():
        raise HTTPException(status_code=400, detail="Candidate ID already exists")

    if db.query(Candidate).filter(Candidate.email == email).first():
        raise HTTPException(status_code=400, detail="Candidate email already exists")

    candidate = Candidate(
        candidate_id=candidate_id,
        full_name=candidate_data.full_name.strip(),
        email=email,
        role=candidate_data.role.strip(),
        department=candidate_data.department.strip(),
        source=candidate_data.source.strip() or "Direct",
        stage=candidate_data.stage,
        applied_date=candidate_data.applied_date,
        interview_date=candidate_data.interview_date,
        offer_date=candidate_data.offer_date,
        hired_date=candidate_data.hired_date,
        recruiter=candidate_data.recruiter.strip() if candidate_data.recruiter else None,
        notes=candidate_data.notes.strip() if candidate_data.notes else None,
    )
    db.add(candidate)
    db.commit()
    db.refresh(candidate)
    log_audit(
        db,
        request,
        "CANDIDATE_CREATED",
        "Recruitment",
        target_type="Candidate",
        target_id=candidate.id,
        details=f"Created candidate {candidate.full_name} for {candidate.role}",
    )
    return candidate


@app.post("/candidates/import", response_model=CandidateImportResponse)
def import_candidates(
    candidate_data: list[CandidateCreate],
    request: Request,
    db: Session = Depends(get_db),
):
    """Bulk import validated candidate records while reporting row-level duplicates."""
    if not candidate_data:
        raise HTTPException(status_code=400, detail="At least one candidate is required")

    if len(candidate_data) > 500:
        raise HTTPException(status_code=400, detail="Import is limited to 500 candidates per upload")

    existing_ids = {row[0] for row in db.query(Candidate.candidate_id).filter(
        Candidate.candidate_id.in_([item.candidate_id.strip() for item in candidate_data])
    ).all()}
    existing_emails = {row[0] for row in db.query(Candidate.email).filter(
        Candidate.email.in_([str(item.email).strip().lower() for item in candidate_data])
    ).all()}

    seen_ids: set[str] = set()
    seen_emails: set[str] = set()
    errors: list[str] = []
    imported: list[Candidate] = []

    for row_number, item in enumerate(candidate_data, start=2):
        candidate_id = item.candidate_id.strip()
        email = str(item.email).strip().lower()

        if not candidate_id or not item.full_name.strip() or not item.role.strip() or not item.department.strip():
            errors.append(f"Row {row_number}: required candidate fields are missing")
            continue
        if candidate_id in existing_ids or candidate_id in seen_ids:
            errors.append(f"Row {row_number}: candidate ID '{candidate_id}' already exists")
            continue
        if email in existing_emails or email in seen_emails:
            errors.append(f"Row {row_number}: candidate email '{email}' already exists")
            continue
        if item.stage not in RECRUITMENT_STAGES:
            errors.append(f"Row {row_number}: invalid stage '{item.stage}'")
            continue
        if item.hired_date and item.hired_date < item.applied_date:
            errors.append(f"Row {row_number}: hired date cannot be before applied date")
            continue

        candidate = Candidate(
            candidate_id=candidate_id,
            full_name=item.full_name.strip(),
            email=email,
            role=item.role.strip(),
            department=item.department.strip(),
            source=item.source.strip() or "Direct",
            stage=item.stage,
            applied_date=item.applied_date,
            interview_date=item.interview_date,
            offer_date=item.offer_date,
            hired_date=item.hired_date,
            recruiter=item.recruiter.strip() if item.recruiter else None,
            notes=item.notes.strip() if item.notes else None,
        )
        db.add(candidate)
        imported.append(candidate)
        seen_ids.add(candidate_id)
        seen_emails.add(email)

    if imported:
        db.commit()
        for candidate in imported:
            db.refresh(candidate)
    else:
        db.rollback()

    log_audit(
        db,
        request,
        "CANDIDATES_IMPORTED",
        "Recruitment",
        target_type="Candidate",
        details=f"Imported {len(imported)} candidate(s); {len(errors)} failed",
    )

    return {
        "imported": len(imported),
        "failed": len(errors),
        "errors": errors[:100],
        "candidates": imported,
    }


@app.put("/candidates/{candidate_id}", response_model=CandidateResponse)
def update_candidate(candidate_id: int, candidate_data: CandidateCreate, request: Request, db: Session = Depends(get_db)):
    candidate = db.query(Candidate).filter(Candidate.id == candidate_id).first()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")

    if candidate_data.stage not in RECRUITMENT_STAGES:
        raise HTTPException(status_code=400, detail=f"Stage must be one of: {', '.join(RECRUITMENT_STAGES)}")
    if candidate_data.hired_date and candidate_data.hired_date < candidate_data.applied_date:
        raise HTTPException(status_code=400, detail="Hired date cannot be before applied date")

    new_id = candidate_data.candidate_id.strip()
    new_email = str(candidate_data.email).strip().lower()
    duplicate_id = db.query(Candidate).filter(Candidate.candidate_id == new_id, Candidate.id != candidate_id).first()
    duplicate_email = db.query(Candidate).filter(Candidate.email == new_email, Candidate.id != candidate_id).first()
    if duplicate_id:
        raise HTTPException(status_code=400, detail="Candidate ID already exists")
    if duplicate_email:
        raise HTTPException(status_code=400, detail="Candidate email already exists")

    candidate.candidate_id = new_id
    candidate.full_name = candidate_data.full_name.strip()
    candidate.email = new_email
    candidate.role = candidate_data.role.strip()
    candidate.department = candidate_data.department.strip()
    candidate.source = candidate_data.source.strip() or "Direct"
    candidate.stage = candidate_data.stage
    candidate.applied_date = candidate_data.applied_date
    candidate.interview_date = candidate_data.interview_date
    candidate.offer_date = candidate_data.offer_date
    candidate.hired_date = candidate_data.hired_date
    candidate.recruiter = candidate_data.recruiter.strip() if candidate_data.recruiter else None
    candidate.notes = candidate_data.notes.strip() if candidate_data.notes else None
    db.commit()
    db.refresh(candidate)
    log_audit(
        db,
        request,
        "CANDIDATE_UPDATED",
        "Recruitment",
        target_type="Candidate",
        target_id=candidate.id,
        details=f"Updated candidate {candidate.full_name} stage to {candidate.stage}",
    )
    return candidate


@app.delete("/candidates/{candidate_id}")
def delete_candidate(candidate_id: int, request: Request, db: Session = Depends(get_db)):
    candidate = db.query(Candidate).filter(Candidate.id == candidate_id).first()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")
    deleted_name = candidate.full_name
    deleted_candidate_code = candidate.candidate_id
    db.delete(candidate)
    db.commit()
    log_audit(
        db,
        request,
        "CANDIDATE_DELETED",
        "Recruitment",
        target_type="Candidate",
        target_id=candidate_id,
        details=f"Deleted candidate {deleted_name} ({deleted_candidate_code})",
    )
    return {"message": "Candidate deleted successfully"}


@app.get("/recruitment/summary")
def recruitment_summary(db: Session = Depends(get_db)):
    candidates = db.query(Candidate).order_by(Candidate.id).all()
    total = len(candidates)
    open_pipeline = sum(1 for c in candidates if c.stage in {"Applied", "Screening", "Interview", "Offer"})
    hired = sum(1 for c in candidates if c.stage == "Hired")
    rejected = sum(1 for c in candidates if c.stage == "Rejected")
    withdrawn = sum(1 for c in candidates if c.stage == "Withdrawn")

    stage_breakdown = {stage: 0 for stage in RECRUITMENT_STAGES}
    source_breakdown: dict[str, int] = {}
    department_breakdown: dict[str, int] = {}
    for c in candidates:
        if c.stage in stage_breakdown:
            stage_breakdown[c.stage] += 1
        source = clean_dimension(c.source)
        department = clean_dimension(c.department)
        if source:
            source_breakdown[source] = source_breakdown.get(source, 0) + 1
        if department:
            department_breakdown[department] = department_breakdown.get(department, 0) + 1

    days_to_hire = []
    recent_hires_90 = 0
    today = date.today()
    for c in candidates:
        applied = c.applied_date.date() if isinstance(c.applied_date, datetime) else c.applied_date
        hired_date = c.hired_date.date() if isinstance(c.hired_date, datetime) else c.hired_date
        if c.stage == "Hired" and applied and hired_date and hired_date >= applied:
            days_to_hire.append((hired_date - applied).days)
            if (today - hired_date).days <= 90:
                recent_hires_90 += 1

    avg_time_to_hire = round(sum(days_to_hire) / len(days_to_hire), 1) if days_to_hire else None
    hire_conversion = round((hired / total) * 100, 1) if total else 0

    month_starts = []
    anchor = date(today.year, today.month, 1)
    for offset in range(5, -1, -1):
        year, month = anchor.year, anchor.month - offset
        while month <= 0:
            year -= 1
            month += 12
        month_starts.append(date(year, month, 1))
    application_counts = {m: 0 for m in month_starts}
    for c in candidates:
        applied = c.applied_date.date() if isinstance(c.applied_date, datetime) else c.applied_date
        if not applied:
            continue
        for m in month_starts:
            next_month = date(m.year + 1, 1, 1) if m.month == 12 else date(m.year, m.month + 1, 1)
            if m <= applied < next_month:
                application_counts[m] += 1
                break

    monthly_applications = [{"month": m.isoformat(), "label": m.strftime("%b %Y"), "count": application_counts[m]} for m in month_starts]

    # ------------------------------------------------------------
    # FUNNEL INTELLIGENCE
    # ------------------------------------------------------------
    funnel_stages = ["Applied", "Screening", "Interview", "Offer", "Hired"]
    funnel_candidates = [
        c for c in candidates
        if c.stage in funnel_stages
    ]

    stage_reach = {}
    for index, stage in enumerate(funnel_stages):
        stage_reach[stage] = sum(
            1
            for candidate in funnel_candidates
            if funnel_stages.index(candidate.stage) >= index
        )

    stage_conversion = {}
    largest_drop = None
    for index in range(1, len(funnel_stages)):
        previous_stage = funnel_stages[index - 1]
        current_stage = funnel_stages[index]
        previous_count = stage_reach[previous_stage]
        current_count = stage_reach[current_stage]
        conversion = (
            round((current_count / previous_count) * 100, 1)
            if previous_count
            else None
        )
        stage_conversion[f"{previous_stage} → {current_stage}"] = conversion

        if previous_count:
            drop_count = previous_count - current_count
            drop_rate = round((drop_count / previous_count) * 100, 1)
            candidate_drop = {
                "from_stage": previous_stage,
                "to_stage": current_stage,
                "from_count": previous_count,
                "to_count": current_count,
                "drop_count": drop_count,
                "drop_rate": drop_rate,
            }
            if largest_drop is None or candidate_drop["drop_rate"] > largest_drop["drop_rate"]:
                largest_drop = candidate_drop

    source_effectiveness = {}
    for source, source_total in sorted(source_breakdown.items(), key=lambda x: (-x[1], x[0].lower())):
        source_hires = sum(
            1
            for candidate in candidates
            if clean_dimension(candidate.source) == source and candidate.stage == "Hired"
        )
        source_effectiveness[source] = {
            "candidates": source_total,
            "hires": source_hires,
            "hire_rate": round((source_hires / source_total) * 100, 1) if source_total else 0,
        }

    funnel_insights = []
    if funnel_candidates:
        funnel_insights.append({
            "type": "info",
            "title": "Current funnel reach",
            "message": (
                f"{len(funnel_candidates)} of {total} recorded candidates are currently in the "
                f"Applied-to-Hired funnel snapshot. Rejected and withdrawn records are excluded."
            ),
        })
    if largest_drop and largest_drop["drop_count"] > 0:
        funnel_insights.append({
            "type": "attention",
            "title": "Largest recorded funnel drop",
            "message": (
                f"The largest drop is between {largest_drop['from_stage']} and {largest_drop['to_stage']}: "
                f"{largest_drop['drop_count']} candidate(s), or {largest_drop['drop_rate']}%."
            ),
        })
    if source_effectiveness:
        highest_hire_rate_source = max(
            source_effectiveness.items(),
            key=lambda item: (item[1]["hire_rate"], item[1]["hires"], item[1]["candidates"], item[0].lower()),
        )
        if highest_hire_rate_source[1]["hires"] > 0:
            funnel_insights.append({
                "type": "info",
                "title": "Recorded source hire rate",
                "message": (
                    f"{highest_hire_rate_source[0]} has the highest recorded hire rate at "
                    f"{highest_hire_rate_source[1]['hire_rate']}% ({highest_hire_rate_source[1]['hires']} hire(s))."
                ),
            })

    funnel_intelligence = {
        "eligible_candidate_count": len(funnel_candidates),
        "excluded_dispositions": {
            "Rejected": rejected,
            "Withdrawn": withdrawn,
        },
        "stage_reach": stage_reach,
        "stage_conversion": stage_conversion,
        "largest_drop": largest_drop,
        "source_effectiveness": source_effectiveness,
        "insights": funnel_insights,
    }

    return {
        "total_candidates": total,
        "open_pipeline": open_pipeline,
        "hired_candidates": hired,
        "rejected_candidates": rejected,
        "withdrawn_candidates": withdrawn,
        "hire_conversion_rate": hire_conversion,
        "average_time_to_hire_days": avg_time_to_hire,
        "recent_hires_90_days": recent_hires_90,
        "stage_breakdown": stage_breakdown,
        "source_breakdown": dict(sorted(source_breakdown.items(), key=lambda x: x[1], reverse=True)),
        "department_breakdown": dict(sorted(department_breakdown.items(), key=lambda x: x[1], reverse=True)),
        "monthly_applications": monthly_applications,
        "funnel_intelligence": funnel_intelligence,
    }


# ============================================================
# ANALYTICS SUMMARY
# ============================================================

@app.get("/analytics/summary")
def get_analytics_summary(
    db: Session = Depends(get_db),
):
    """Return workforce KPIs and actionable analytics derived from employee data."""
    employees = db.query(Employee).order_by(Employee.id).all()

    total_employees = len(employees)
    active_employees = sum(1 for employee in employees if employee.is_active)
    inactive_employees = total_employees - active_employees

    status_active = sum(
        1 for employee in employees
        if employee.status and employee.status.strip().lower() == "active"
    )
    status_inactive = sum(
        1 for employee in employees
        if employee.status and employee.status.strip().lower() == "inactive"
    )

    department_breakdown: dict[str, int] = {}
    employment_type_breakdown: dict[str, int] = {}
    location_breakdown: dict[str, int] = {}
    performance_distribution = {
        "90-100": 0,
        "75-89": 0,
        "60-74": 0,
        "Below 60": 0,
    }

    today = date.today()
    tenure_months: list[float] = []
    missing_fields = {
        "email": 0,
        "department": 0,
        "designation": 0,
        "date_of_joining": 0,
        "manager": 0,
        "performance_score": 0,
    }

    for employee in employees:
        department = clean_dimension(employee.department)
        employment_type = clean_dimension(employee.employment_type)
        location = clean_dimension(employee.location)

        if department:
            department_breakdown[department] = department_breakdown.get(department, 0) + 1

        if employment_type:
            employment_type_breakdown[employment_type] = employment_type_breakdown.get(employment_type, 0) + 1

        if location:
            location_breakdown[location] = location_breakdown.get(location, 0) + 1

        if employee.performance_score is not None:
            score = float(employee.performance_score)
            if 0 <= score <= 100:
                if score >= 90:
                    performance_distribution["90-100"] += 1
                elif score >= 75:
                    performance_distribution["75-89"] += 1
                elif score >= 60:
                    performance_distribution["60-74"] += 1
                else:
                    performance_distribution["Below 60"] += 1
            else:
                missing_fields["performance_score"] += 1
        else:
            missing_fields["performance_score"] += 1

        joining_date = (
            employee.date_of_joining.date()
            if isinstance(employee.date_of_joining, datetime)
            else employee.date_of_joining
        )
        if joining_date:
            tenure = max((today - joining_date).days / 30.44, 0)
            tenure_months.append(tenure)

        for field in missing_fields:
            if field == "performance_score":
                continue

            value = getattr(employee, field, None)
            if field in {"department", "designation", "manager"}:
                meaningful = clean_dimension(value)
                if meaningful is None:
                    missing_fields[field] += 1
            elif value is None or (isinstance(value, str) and not value.strip()):
                missing_fields[field] += 1

    average_tenure_months = (
        round(sum(tenure_months) / len(tenure_months), 1)
        if tenure_months else None
    )
    active_rate = round((active_employees / total_employees) * 100, 1) if total_employees else 0

    valid_performance_scores = [
        float(employee.performance_score)
        for employee in employees
        if employee.performance_score is not None
        and 0 <= float(employee.performance_score) <= 100
    ]
    average_performance_score = (
        round(sum(valid_performance_scores) / len(valid_performance_scores), 2)
        if valid_performance_scores else None
    )
    performance_coverage = (
        round((len(valid_performance_scores) / total_employees) * 100, 1)
        if total_employees else 0
    )

    month_starts: list[date] = []
    anchor = date(today.year, today.month, 1)
    for offset in range(11, -1, -1):
        year = anchor.year
        month = anchor.month - offset
        while month <= 0:
            year -= 1
            month += 12
        month_starts.append(date(year, month, 1))

    hiring_counts = {month_start: 0 for month_start in month_starts}
    valid_joining_dates: list[date] = []
    for employee in employees:
        joining_date = (
            employee.date_of_joining.date()
            if isinstance(employee.date_of_joining, datetime)
            else employee.date_of_joining
        )
        if not joining_date:
            continue
        if joining_date <= today:
            valid_joining_dates.append(joining_date)
        for index, month_start in enumerate(month_starts):
            next_month = (
                date(month_start.year + 1, 1, 1)
                if month_start.month == 12
                else date(month_start.year, month_start.month + 1, 1)
            )
            if month_start <= joining_date < next_month:
                hiring_counts[month_start] += 1
                break

    monthly_hiring_trend = [
        {
            "month": month_start.isoformat(),
            "label": month_start.strftime("%b %Y"),
            "count": hiring_counts[month_start],
        }
        for month_start in month_starts
    ]

    tenure_distribution = {
        "< 3 mo": 0,
        "3–6 mo": 0,
        "6–12 mo": 0,
        "1–2 yr": 0,
        "2+ yr": 0,
    }
    for joining_date in valid_joining_dates:
        months = max((today - joining_date).days / 30.44, 0)
        if months < 3:
            tenure_distribution["< 3 mo"] += 1
        elif months < 6:
            tenure_distribution["3–6 mo"] += 1
        elif months < 12:
            tenure_distribution["6–12 mo"] += 1
        elif months < 24:
            tenure_distribution["1–2 yr"] += 1
        else:
            tenure_distribution["2+ yr"] += 1

    recent_joiners_90_days = sum(
        1
        for joining_date in valid_joining_dates
        if (today - joining_date).days <= 90
    )

    top_department = (
        max(department_breakdown, key=department_breakdown.get)
        if department_breakdown
        else None
    )

    invalid_dimension_records = sum(
        missing_fields[field]
        for field in ("department", "designation")
    )

    insights = []
    if total_employees == 0:
        insights.append({
            "type": "info",
            "title": "Add your first employee",
            "message": "HumaveliOS needs workforce data before meaningful analytics can be generated.",
        })
    else:
        if active_rate < 80:
            insights.append({
                "type": "attention",
                "title": "Active workforce rate is low",
                "message": f"{active_rate}% of recorded employees are currently active. Review inactive records for accuracy.",
            })

        if performance_coverage < 80:
            insights.append({
                "type": "attention",
                "title": "Performance data coverage is incomplete",
                "message": (
                    f"{len(valid_performance_scores)} of {total_employees} employees have a valid performance score. "
                    "Complete missing scores before relying on performance analytics for decisions."
                ),
            })

        if top_department:
            share = round((department_breakdown[top_department] / total_employees) * 100, 1)
            insights.append({
                "type": "info",
                "title": "Largest department",
                "message": f"{top_department} represents {share}% of the recorded workforce ({department_breakdown[top_department]} employees).",
            })

        if average_tenure_months is not None:
            insights.append({
                "type": "info",
                "title": "Average tenure",
                "message": f"The average recorded tenure is {average_tenure_months} months based on date of joining.",
            })

        if invalid_dimension_records:
            insights.append({
                "type": "attention",
                "title": "Some employee fields need cleanup",
                "message": "Placeholder or empty department/designation values are excluded from analytics. Update those employee records for cleaner reporting.",
            })

    return {
        "total_employees": total_employees,
        "active_employees": active_employees,
        "inactive_employees": inactive_employees,
        "status_active": status_active,
        "status_inactive": status_inactive,
        "active_rate": active_rate,
        "average_performance_score": average_performance_score,
        "performance_scored_count": len(valid_performance_scores),
        "performance_coverage": performance_coverage,
        "average_tenure_months": average_tenure_months,
        "recent_joiners_90_days": recent_joiners_90_days,
        "monthly_hiring_trend": monthly_hiring_trend,
        "tenure_distribution": tenure_distribution,
        "department_breakdown": dict(sorted(department_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "employment_type_breakdown": dict(sorted(employment_type_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "location_breakdown": dict(sorted(location_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "performance_distribution": performance_distribution,
        "data_quality": missing_fields,
        "insights": insights,
        "recruitment": recruitment_summary(db),
        "lifecycle": lifecycle_summary(db),
    }
