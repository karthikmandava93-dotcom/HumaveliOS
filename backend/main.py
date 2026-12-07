from datetime import date, datetime, timedelta
from typing import Any, Optional
import base64
import hashlib
import os
import secrets

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr
from sqlalchemy.orm import Session

from database import Base, SessionLocal, engine, get_db
from migrate import upgrade as run_phase1_migration
from migrate_1b import upgrade as run_phase1b_migration
from models import (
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
    CorrectionRequest,
    EmployeeChangeEvent,
    FieldPolicy,
    Notification,
    Permission,
    Role,
    UserEmployeeLink,
    UserSession,
)
from rbac_engine import (
    PORTAL_HOME_MAP,
    PORTAL_ROLE_MAP,
    ROLE_PERMISSION_GRANTS,
    authorize,
    ensure_rbac_seeds,
    get_direct_report_employee_ids,
    get_principal_from_request,
    record_employee_visible_change,
    require_permission,
    shape_employee_for_role,
    user_has_permission,
    verify_totp_code,
)
from security import (
    AUTH_COOKIE_NAME,
    AUTH_TOKEN_TTL_SECONDS,
    SECURITY_HEADERS,
    auth_rate_limiter,
    create_user_session,
    extract_request_token,
    get_client_ip,
    get_user_agent,
    hash_password,
    parse_audit_json,
    revoke_all_user_sessions,
    revoke_session_by_token,
    serialize_audit_json,
    validate_password_policy,
    verify_password,
    verify_session_token,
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
# AUTHENTICATION & AUTHORIZATION MIDDLEWARE (PHASE 1 HARDENED)
# ============================================================

AUTH_PUBLIC_PATHS = {
    "/auth/forgot-password",
    "/auth/reset-password",
    "/auth/forgot-username",
    "/",
    "/health",
    "/auth/login",
    "/docs",
    "/openapi.json",
    "/redoc",
}


class LoginRequest(BaseModel):
    email: Optional[str] = None
    identifier: Optional[str] = None
    employee_id: Optional[str] = None
    portal: Optional[str] = None
    mfa_code: Optional[str] = None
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
    employee_code: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class UserEmployeeLinkRequest(BaseModel):
    employee_id: Optional[int] = None


class AuditLogResponse(BaseModel):
    id: int
    actor_user_id: Optional[int] = None
    actor_email: str
    actor_role: Optional[str] = None
    action: str
    module: str
    target_type: Optional[str] = None
    target_id: Optional[str] = None
    details: Optional[str] = None
    before: Any = None
    after: Any = None
    ip_address: Optional[str] = None
    user_agent: Optional[str] = None
    result: str = "allowed"
    created_at: datetime


def ensure_admin_user() -> None:
    admin_email = os.getenv("PEOPLEOS_ADMIN_EMAIL", "").strip().lower()
    admin_password = os.getenv("PEOPLEOS_ADMIN_PASSWORD", "")
    if not admin_email or not admin_password:
        return

    with SessionLocal() as db:
        user = db.query(User).filter(User.email == admin_email, User.deleted_at.is_(None)).first()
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


def _attach_security_headers(response: Response) -> Response:
    for header_name, header_val in SECURITY_HEADERS.items():
        response.headers.setdefault(header_name, header_val)
    return response


@app.middleware("http")
async def authentication_middleware(request: Request, call_next):
    path = request.url.path
    if request.method == "OPTIONS" or path in AUTH_PUBLIC_PATHS or path.startswith("/docs/") or path.startswith("/redoc/"):
        resp = await call_next(request)
        return _attach_security_headers(resp)

    token = extract_request_token(request)
    if not token:
        return _attach_security_headers(
            JSONResponse(status_code=401, content={"detail": "Authentication required"})
        )

    with SessionLocal() as db:
        verified = verify_session_token(db, token)
        if not verified:
            return _attach_security_headers(
                JSONResponse(status_code=401, content={"detail": "Invalid or expired authentication session"})
            )
        user, session = verified
        role = user.role
        request.state.user = {
            "sub": str(user.id),
            "email": user.email,
            "role": role,
            "session_id": session.session_id,
        }

        allowed = True
        if path.startswith("/audit-logs"):
            allowed = role == "admin" and request.method == "GET"
        elif path.startswith("/users"):
            allowed = role in {"admin", "hr"}
        elif path.startswith("/candidates") or path.startswith("/recruitment"):
            allowed = role == "hr"
        elif path.startswith("/goals"):
            if request.method in {"GET", "PUT", "PATCH"}:
                allowed = role in {"admin", "hr", "manager", "employee"}
            else:
                allowed = role in {"admin", "hr", "manager"}
        elif path == "/onboarding/summary":
            allowed = role in {"admin", "hr", "manager"}
        elif path.startswith("/onboarding"):
            if request.method in {"GET", "PATCH"}:
                allowed = role in {"admin", "hr", "manager", "employee"}
            else:
                allowed = role in {"admin", "hr", "manager"}
        elif path.startswith("/people-friction"):
            allowed = role in {"admin", "hr"}
        elif path.startswith("/analytics"):
            allowed = role in {"admin", "hr", "manager"}
        elif path == "/employees/me":
            allowed = True
        elif "/lifecycle" in path or path.startswith("/lifecycle"):
            if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
                allowed = role in {"admin", "hr"}
            else:
                allowed = role in {"admin", "hr", "manager"}
        elif path.startswith("/employees"):
            if request.method in {"POST", "PUT", "PATCH", "DELETE"}:
                allowed = role == "hr"
            else:
                allowed = role in {"hr", "manager"}

        if not allowed:
            log_audit(
                db,
                request,
                "AUTHZ_DENIED",
                "Authorization",
                target_type="Endpoint",
                target_id=f"{request.method} {path}",
                details=f"Role '{role}' denied access to {request.method} {path}",
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=role,
                result="denied",
            )
            return _attach_security_headers(
                JSONResponse(status_code=403, content={"detail": "Your role does not have access to this resource"})
            )

    resp = await call_next(request)
    return _attach_security_headers(resp)


# ============================================================
# CORS
# ============================================================
# Allows local development, custom domain, and Vercel deployments.

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://www.humavelios.cv",
        "https://humavelios.cv",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================
# DATABASE TABLE INITIALIZATION
# ============================================================
# Creates missing tables without deleting existing data.

Base.metadata.create_all(bind=engine)
run_phase1_migration()
run_phase1b_migration()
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
    created_at: datetime
    updated_at: datetime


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


class PerformanceGoalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    employee_id: int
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
# AUTH LOGIN, SESSION COOKIES, LOGOUT & NON-ENUMERATING RECOVERY
# ============================================================


def _is_secure_cookie_env(request: Request) -> bool:
    if os.getenv("COOKIE_SECURE", "").strip().lower() in {"1", "true", "yes"}:
        return True
    proto = request.headers.get("x-forwarded-proto", request.url.scheme)
    host = (request.headers.get("host") or "").lower()
    return proto == "https" and not host.startswith("localhost") and not host.startswith("127.0.0.1")


def _resolve_login_user(db: Session, identifier: str) -> Optional[User]:
    clean = identifier.strip()
    if not clean:
        return None
    user = (
        db.query(User)
        .filter(User.email.ilike(clean), User.deleted_at.is_(None))
        .first()
    )
    if user:
        return user
    emp = (
        db.query(Employee)
        .filter(Employee.employee_id.ilike(clean), Employee.deleted_at.is_(None))
        .first()
    )
    if not emp:
        return None
    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.employee_id == emp.id).first()
    if link:
        linked_user = db.query(User).filter(User.id == link.user_id, User.deleted_at.is_(None)).first()
        if linked_user:
            return linked_user
    return (
        db.query(User)
        .filter(User.email.ilike(emp.email), User.deleted_at.is_(None))
        .first()
    )


@app.post("/auth/login", response_model=LoginResponse)
def login(login_data: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    client_ip = get_client_ip(request)
    identifier = (login_data.identifier or login_data.email or login_data.employee_id or "").strip()
    if not identifier or not login_data.password:
        raise HTTPException(status_code=400, detail="Identifier and password are required")

    try:
        auth_rate_limiter.check_ip_rate(client_ip, "login")
        auth_rate_limiter.check_login_lockout(client_ip, identifier)
    except HTTPException as exc:
        log_audit(
            db,
            request,
            "LOGIN_RATE_LIMITED",
            "Authentication",
            target_type="User",
            target_id=identifier.lower(),
            details="Authentication rate limit or lockout triggered",
            actor_user_id=None,
            actor_email=identifier.lower(),
            actor_role="anonymous",
            result="denied",
        )
        raise exc

    ensure_rbac_seeds(db)
    user = _resolve_login_user(db, identifier)
    requested_portal = (login_data.portal or "workspace").strip().lower()
    allowed_roles_for_portal = PORTAL_ROLE_MAP.get(requested_portal)

    password_valid = bool(
        user
        and user.is_active
        and verify_password(login_data.password, user.password_hash, user.password_salt)
    )
    portal_ok = bool(user and (allowed_roles_for_portal is None or user.role in allowed_roles_for_portal))

    if not password_valid or not portal_ok:
        auth_rate_limiter.record_login_failure(client_ip, identifier)
        log_audit(
            db,
            request,
            "LOGIN_FAILED",
            "Authentication",
            target_type="User",
            target_id=str(user.id) if user else identifier.lower(),
            details=(
                "Portal-role mismatch"
                if (password_valid and not portal_ok)
                else "Invalid credentials or inactive account"
            ),
            actor_user_id=user.id if user else None,
            actor_email=user.email if user else identifier.lower(),
            actor_role=user.role if user else "anonymous",
            result="denied",
        )
        raise HTTPException(status_code=401, detail="Invalid credentials")

    # Mandatory MFA verification for HR and Admin accounts (Section 17.6)
    totp_secret = os.getenv("PEOPLEOS_MFA_TOTP_SECRET", "").strip()
    if user.role in {"hr", "admin"} and totp_secret:
        if not verify_totp_code(totp_secret, login_data.mfa_code or ""):
            auth_rate_limiter.record_login_failure(client_ip, identifier)
            log_audit(
                db,
                request,
                "MFA_CHALLENGE_FAILED",
                "Authentication",
                target_type="User",
                target_id=user.id,
                details=f"MFA code required or invalid for {user.role} account",
                actor_user_id=user.id,
                actor_email=user.email,
                actor_role=user.role,
                result="denied",
            )
            raise HTTPException(status_code=401, detail="Invalid credentials")

    auth_rate_limiter.clear_login_failures(client_ip, identifier)
    raw_token, _session, ttl = create_user_session(db, user, request)

    response.set_cookie(
        key=AUTH_COOKIE_NAME,
        value=raw_token,
        max_age=ttl,
        httponly=True,
        secure=_is_secure_cookie_env(request),
        samesite="lax",
        path="/",
    )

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
        actor_role=user.role,
        result="allowed",
    )

    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    emp = (
        db.query(Employee).filter(Employee.id == link.employee_id, Employee.deleted_at.is_(None)).first()
        if link
        else None
    )

    return LoginResponse(
        access_token=raw_token,
        expires_in=ttl,
        user={
            "id": user.id,
            "email": user.email,
            "role": user.role,
            "portal_home": PORTAL_HOME_MAP.get(user.role, "/portal/employee"),
            "mfa_required_for_role": user.role in {"hr", "admin"},
            "name": emp.full_name if emp else user.email.split("@")[0],
            "employee_id": emp.id if emp else None,
            "employee_code": emp.employee_id if emp else None,
        },
    )


@app.get("/auth/me")
def auth_me(request: Request, db: Session = Depends(get_db)):
    user_id = int(request.state.user["sub"])
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_(None)).first()
    if not user:
        raise HTTPException(status_code=401, detail="User not found")
    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    emp = (
        db.query(Employee).filter(Employee.id == link.employee_id, Employee.deleted_at.is_(None)).first()
        if link
        else None
    )
    return {
        "sub": str(user.id),
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "name": emp.full_name if emp else user.email.split("@")[0],
        "employee_id": emp.id if emp else None,
        "employee_code": emp.employee_id if emp else None,
    }


@app.post("/auth/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    token = extract_request_token(request)
    if token:
        revoke_session_by_token(db, token)
    response.delete_cookie(key=AUTH_COOKIE_NAME, path="/", samesite="lax")
    log_audit(
        db,
        request,
        "LOGOUT",
        "Authentication",
        target_type="User",
        target_id=request.state.user.get("sub"),
        details="User logged out and session revoked",
    )
    return {"message": "Logged out successfully"}


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str


class ForgotUsernameRequest(BaseModel):
    identifier: str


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
        "\n".join([
            "Hello,",
            "",
            "A password reset was requested for your HumaveliOS account.",
            f"Your single-use reset token (valid for {expires_minutes} minutes) is:",
            "",
            f"{raw_token}",
            "",
            "If you did not request this, you can safely ignore this email.",
            "",
        ])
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
    auth_rate_limiter.check_ip_rate(get_client_ip(request), "forgot-password")
    email_norm = payload.email.strip().lower()
    user = (
        db.query(User)
        .filter(User.email == email_norm, User.is_active == True, User.deleted_at.is_(None))
        .first()
    )
    reset_token_plain = None
    if user:
        raw_tok = secrets.token_urlsafe(24)
        rec = PasswordResetToken(
            user_id=user.id,
            token_hash=_hash_reset_token(raw_tok),
            expires_at=datetime.utcnow() + timedelta(minutes=30),
        )
        db.add(rec)
        db.commit()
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
            actor_role=user.role,
        )
        try:
            _send_reset_email(user.email, raw_tok, expires_minutes=30)
        except Exception as smtp_err:
            print(f"[SMTP_RESET_ERROR] {type(smtp_err).__name__}: {smtp_err}", flush=True)
        if os.getenv("EXPOSE_RESET_TOKEN", "").strip().lower() in ("1", "true", "yes"):
            reset_token_plain = raw_tok

    resp: dict[str, Any] = {
        "message": "If an active account exists for that email, password reset instructions have been processed.",
        "expires_in_minutes": 30,
    }
    if reset_token_plain:
        resp["reset_token"] = reset_token_plain
    return resp


@app.post("/auth/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    auth_rate_limiter.check_ip_rate(get_client_ip(request), "reset-password")
    validate_password_policy(payload.new_password or "")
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
    user = (
        db.query(User)
        .filter(User.id == token_row.user_id, User.is_active == True, User.deleted_at.is_(None))
        .first()
    )
    if not user:
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token")
    salt_bytes = secrets.token_bytes(16)
    user.password_salt = base64.urlsafe_b64encode(salt_bytes).decode("ascii")
    user.password_hash = hash_password(payload.new_password, salt_bytes)
    token_row.used_at = now_dt
    db.commit()
    revoke_all_user_sessions(db, user.id)
    log_audit(
        db,
        request,
        "PASSWORD_RESET_COMPLETED",
        "Authentication",
        target_type="User",
        target_id=str(user.id),
        details="Password reset completed via token and all active sessions revoked",
        actor_user_id=user.id,
        actor_email=user.email,
        actor_role=user.role,
    )
    return {"message": "Password has been reset successfully. You can now sign in with your new password."}


@app.post("/auth/forgot-username")
def forgot_username(payload: ForgotUsernameRequest, request: Request, db: Session = Depends(get_db)):
    auth_rate_limiter.check_ip_rate(get_client_ip(request), "forgot-username")
    ident = (payload.identifier or "").strip()
    if not ident:
        raise HTTPException(status_code=400, detail="Please provide your employee ID or registered email")

    # Never return or enumerate account usernames in HTTP response (HV-02)
    log_audit(
        db,
        request,
        "USERNAME_RECOVERY_REQUESTED",
        "Authentication",
        target_type="Recovery",
        target_id="redacted",
        details="Generic username recovery request received",
        actor_user_id=None,
        actor_email="anonymous",
        actor_role="anonymous",
    )
    return {
        "message": "If a matching active account exists, account recovery instructions will be delivered via your organization administrator or registered email."
    }


def _serialize_audit_log(row: AuditLog) -> dict[str, Any]:
    return {
        "id": row.id,
        "actor_user_id": row.actor_user_id,
        "actor_email": row.actor_email,
        "actor_role": row.actor_role,
        "action": row.action,
        "module": row.module,
        "target_type": row.target_type,
        "target_id": row.target_id,
        "details": row.details,
        "before": parse_audit_json(row.before_data),
        "after": parse_audit_json(row.after_data),
        "ip_address": row.ip_address,
        "user_agent": row.user_agent,
        "result": row.result or "allowed",
        "created_at": row.created_at,
    }


@app.get("/audit-logs", response_model=list[AuditLogResponse])
def get_audit_logs(
    request: Request,
    skip: int = Query(default=0, ge=0),
    limit: int = Query(default=100, ge=1, le=500),
    action: Optional[str] = Query(default=None),
    module: Optional[str] = Query(default=None),
    result: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
):
    ensure_admin_request(request)

    query = db.query(AuditLog)

    if action and action != "All":
        query = query.filter(AuditLog.action == action)

    if module and module != "All":
        query = query.filter(AuditLog.module == module)

    if result and result != "All":
        query = query.filter(AuditLog.result == result)

    if search:
        pattern = f"%{search}%"
        query = query.filter(
            (AuditLog.actor_email.ilike(pattern))
            | (AuditLog.target_type.ilike(pattern))
            | (AuditLog.target_id.ilike(pattern))
            | (AuditLog.details.ilike(pattern))
            | (AuditLog.action.ilike(pattern))
        )

    rows = (
        query.order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return [_serialize_audit_log(r) for r in rows]


# ============================================================
# USER & ROLE MANAGEMENT
# ============================================================


def ensure_admin_request(request: Request) -> None:
    if getattr(request.state, "user", {}).get("role") != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required")


def build_user_response(user: User, db: Session) -> dict:
    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    employee = None
    if link:
        employee = db.query(Employee).filter(Employee.id == link.employee_id, Employee.deleted_at.is_(None)).first()
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active,
        "employee_id": employee.id if employee else None,
        "employee_name": employee.full_name if employee else None,
        "employee_code": employee.employee_id if employee else None,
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
    before: Any = None,
    after: Any = None,
    result: str = "allowed",
    actor_user_id: int | None = None,
    actor_email: str | None = None,
    actor_role: str | None = None,
) -> None:
    """Append-only server-side audit writer with secret redaction, IP/UA, and before/after diffs."""
    state_user = getattr(getattr(request, "state", None), "user", {}) if request else {}
    if actor_user_id is None and state_user.get("sub"):
        try:
            actor_user_id = int(state_user["sub"])
        except (TypeError, ValueError):
            actor_user_id = None

    if actor_email is None:
        actor_email = state_user.get("email") or "unknown"

    if actor_role is None:
        actor_role = state_user.get("role") or "unknown"

    entry = AuditLog(
        actor_user_id=actor_user_id,
        actor_email=actor_email,
        actor_role=actor_role,
        action=action,
        module=module,
        target_type=target_type,
        target_id=str(target_id) if target_id is not None else None,
        details=details,
        before_data=serialize_audit_json(before),
        after_data=serialize_audit_json(after),
        ip_address=get_client_ip(request),
        user_agent=get_user_agent(request),
        result=result,
    )
    db.add(entry)
    db.commit()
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

@app.get("/users", response_model=list[UserResponse])
def list_users(request: Request, include_deleted: bool = Query(default=False), db: Session = Depends(get_db)):
    ensure_admin_request(request)
    query = db.query(User)
    if not include_deleted:
        query = query.filter(User.deleted_at.is_(None))
    users = query.order_by(User.created_at.asc()).all()
    return [build_user_response(user, db) for user in users]


@app.delete("/users/{user_id}")
def delete_user(user_id: int, request: Request, db: Session = Depends(get_db)):
    ensure_admin_request(request)
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_(None)).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    current_admin_id = int(request.state.user["sub"])
    if user.id == current_admin_id:
        raise HTTPException(status_code=400, detail="You cannot delete the administrator account you are currently using")

    if user.role == "admin" and user.is_active:
        active_admins = db.query(User).filter(
            User.role == "admin",
            User.is_active == True,
            User.deleted_at.is_(None),
            User.id != user.id,
        ).count()
        if active_admins == 0:
            raise HTTPException(status_code=400, detail="At least one active administrator must remain")

    before_snap = {"email": user.email, "role": user.role, "is_active": user.is_active, "deleted_at": None}
    user.is_active = False
    user.deleted_at = datetime.utcnow()
    db.commit()
    revoke_all_user_sessions(db, user.id)
    log_audit(
        db,
        request,
        "USER_DELETED",
        "Users & Roles",
        target_type="User",
        target_id=user_id,
        details=f"Soft-deleted user {user.email} ({user.role}); reversible for 30 days",
        before=before_snap,
        after={"email": user.email, "role": user.role, "is_active": False, "deleted_at": user.deleted_at.isoformat()},
    )
    return {"message": "User archived (reversible for 30 days)", "email": user.email, "user_id": user.id}


@app.post("/users/{user_id}/restore", response_model=UserResponse)
def restore_user(user_id: int, request: Request, db: Session = Depends(get_db)):
    ensure_admin_request(request)
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_not(None)).first()
    if not user:
        raise HTTPException(status_code=404, detail="Archived user not found")
    if (datetime.utcnow() - user.deleted_at).days > 30:
        raise HTTPException(status_code=400, detail="Restore window (30 days) has expired")
    before_snap = {"is_active": user.is_active, "deleted_at": user.deleted_at.isoformat()}
    user.deleted_at = None
    user.is_active = True
    db.commit()
    db.refresh(user)
    log_audit(
        db,
        request,
        "USER_RESTORED",
        "Users & Roles",
        target_type="User",
        target_id=user.id,
        details=f"Restored archived user {user.email}",
        before=before_snap,
        after={"is_active": True, "deleted_at": None},
    )
    return build_user_response(user, db)


@app.post("/users", response_model=UserResponse, status_code=201)
def create_user(user_data: UserCreateRequest, request: Request, db: Session = Depends(get_db)):
    ensure_admin_request(request)
    email = str(user_data.email).strip().lower()
    role = user_data.role.strip().lower()
    password = user_data.password
    if role not in USER_ROLES:
        raise HTTPException(status_code=400, detail=f"Invalid role. Choose one of: {', '.join(sorted(USER_ROLES))}")
    validate_password_policy(password)
    if db.query(User).filter(User.email == email).first():
        raise HTTPException(status_code=409, detail="A user with this email already exists")

    employee = None
    if user_data.employee_id is not None:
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
        before=None,
        after={"email": user.email, "role": user.role, "is_active": True, "employee_id": employee.id if employee else None},
    )
    return build_user_response(user, db)


@app.put("/users/{user_id}", response_model=UserResponse)
def update_user(user_id: int, user_data: UserUpdateRequest, request: Request, db: Session = Depends(get_db)):
    ensure_admin_request(request)
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_(None)).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    current_admin_id = int(request.state.user["sub"])
    old_role = user.role
    old_active = user.is_active
    before_snap = {"role": old_role, "is_active": old_active}
    changes = []
    must_revoke = False

    if user.id == current_admin_id and user_data.is_active is False:
        raise HTTPException(status_code=400, detail="You cannot deactivate your own administrator account")

    if user_data.role is not None:
        if user.id == current_admin_id and user_data.role.strip().lower() != "admin":
            raise HTTPException(status_code=400, detail="You cannot change your own administrator role")
        role = user_data.role.strip().lower()
        if role not in USER_ROLES:
            raise HTTPException(status_code=400, detail=f"Invalid role. Choose one of: {', '.join(sorted(USER_ROLES))}")
        if user.role == "admin" and role != "admin" and user.is_active:
            active_admins = db.query(User).filter(
                User.role == "admin", User.is_active == True, User.deleted_at.is_(None), User.id != user.id
            ).count()
            if active_admins == 0:
                raise HTTPException(status_code=400, detail="At least one active administrator must remain")
        if role != old_role:
            user.role = role
            changes.append(f"role: {old_role} -> {role}")
            must_revoke = True

    if user_data.password is not None:
        validate_password_policy(user_data.password)
        salt = secrets.token_bytes(16)
        user.password_salt = base64.urlsafe_b64encode(salt).decode("ascii")
        user.password_hash = hash_password(user_data.password, salt)
        changes.append("password changed")
        must_revoke = True

    if user_data.is_active is not None:
        if user.role == "admin" and user.is_active and user_data.is_active is False:
            active_admins = db.query(User).filter(
                User.role == "admin", User.is_active == True, User.deleted_at.is_(None), User.id != user.id
            ).count()
            if active_admins == 0:
                raise HTTPException(status_code=400, detail="At least one active administrator must remain")
        user.is_active = user_data.is_active
        if old_active != user_data.is_active:
            changes.append(f"status: {'active' if old_active else 'inactive'} -> {'active' if user_data.is_active else 'inactive'}")
            if not user_data.is_active:
                must_revoke = True

    db.commit()
    db.refresh(user)
    if must_revoke:
        revoke_all_user_sessions(db, user.id)
    log_audit(
        db,
        request,
        "USER_UPDATED",
        "Users & Roles",
        target_type="User",
        target_id=user.id,
        details="; ".join(changes) if changes else "User update request completed",
        before=before_snap,
        after={"role": user.role, "is_active": user.is_active},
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
            return employee

    email = str(request.state.user.get("email", "")).strip().lower()
    employee = db.query(Employee).filter(Employee.email == email).first()
    if not employee:
        raise HTTPException(status_code=404, detail="No employee profile is linked to this account")
    return employee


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

    return query.all()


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
        "not_started_goals": not_started,
        "on_hold_goals": on_hold,
        "average_progress": average_progress,
    }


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

    return goal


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
    goal = get_goal_or_404(goal_id, db)

    employee_id_for_access = goal.employee_id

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
                detail="Employees can only update their own goals",
            )

        supplied_fields = set(
            goal_data.model_dump(exclude_unset=True).keys()
        )

        allowed_employee_fields = {
            "progress",
            "status",
        }

        if not supplied_fields.issubset(
            allowed_employee_fields
        ):
            raise HTTPException(
                status_code=403,
                detail=(
                    "Employees can only update goal "
                    "progress and status"
                ),
            )

    elif role not in {"admin", "hr", "manager"}:
        raise HTTPException(
            status_code=403,
            detail="You do not have permission to update goals",
        )

    updates = goal_data.model_dump(
        exclude_unset=True
    )

    if "employee_id" in updates:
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
            f"Updated goal '{goal.title}' "
            f"for employee {employee_id_for_access}"
        ),
    )

    return goal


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
    elif employee_id is not None:
        query = query.filter(OnboardingPlan.employee_id == employee_id)

    if status and status != "All":
        query = query.filter(OnboardingPlan.status == status)

    plans = query.all()
    results = []

    for plan in plans:
        tasks = (
            db.query(OnboardingTask)
            .filter(OnboardingTask.plan_id == plan.id)
            .order_by(OnboardingTask.due_day.asc(), OnboardingTask.id.asc())
            .all()
        )
        emp = db.query(Employee).filter(Employee.id == plan.employee_id).first()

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
        }
        results.append(plan_dict)

    return results


@app.get("/onboarding/summary")
def get_onboarding_summary(
    request: Request,
    db: Session = Depends(get_db),
):
    """Analytics and summary metrics for hyper-personalized onboarding."""
    plans = db.query(OnboardingPlan).all()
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

    all_tasks = db.query(OnboardingTask).all()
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

    plan = db.query(OnboardingPlan).filter(OnboardingPlan.employee_id == employee_id).first()
    if not plan:
        raise HTTPException(status_code=404, detail="No onboarding plan found for this employee")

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
    db.delete(task)
    db.commit()

    if plan:
        calculate_plan_progress(plan, db)

    log_audit(
        db,
        request,
        "ONBOARDING_TASK_DELETED",
        "Onboarding",
        target_type="OnboardingTask",
        target_id=task_id,
        details=f"Deleted onboarding task #{task_id}",
    )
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


@app.get("/people-friction")
def get_people_friction(
    request: Request,
    recruitment_stale_days: int = Query(default=14, ge=1, le=180),
    goal_stale_days: int = Query(default=30, ge=1, le=365),
    db: Session = Depends(get_db),
):
    role = getattr(request.state, "user", {}).get("role")
    if role not in {"admin", "hr"}:
        raise HTTPException(status_code=403, detail="Administrator or HR access required")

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

    employees = {e.id: e for e in db.query(Employee).all()}

    # 1. Onboarding delays (incomplete tasks past valid calculated deadline)
    plans = db.query(OnboardingPlan).all()
    plans_by_id = {p.id: p for p in plans}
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
            "elapsed_days": max(stale_days, (today - due_d).days) if (is_overdue and due_d) else stale_days,
            "rule": f"active_candidate_stale_days>={recruitment_stale_days}",
        })

    # 3. Performance follow-ups (incomplete goals not updated past threshold; exclude Completed/On Hold)
    excluded_goal_statuses = {"Completed", "On Hold"}
    for goal in db.query(PerformanceGoal).all():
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


@app.get("/people-friction/actions")
def list_people_friction_actions(
    request: Request,
    db: Session = Depends(get_db),
):
    role = getattr(request.state, "user", {}).get("role")
    if role not in {"admin", "hr"}:
        raise HTTPException(status_code=403, detail="Administrator or HR access required")

    rows = db.query(PeopleFrictionAction).order_by(PeopleFrictionAction.updated_at.desc()).all()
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
    if role not in {"admin", "hr"}:
        raise HTTPException(status_code=403, detail="Administrator or HR access required")

    clean_finding_id = finding_id.strip()
    if not clean_finding_id or len(clean_finding_id) > 120:
        raise HTTPException(status_code=400, detail="Invalid finding_id")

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
    log_audit(
        db,
        request,
        "FRICTION_ACTION_UPDATED",
        "Friction Radar",
        target_type="PeopleFrictionAction",
        target_id=row.finding_id,
        details=f"Updated finding {row.finding_id} to status '{row.status}'",
        after={"status": row.status, "owner": row.owner, "due_date": row.due_date},
    )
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


# ============================================================
# GET ALL EMPLOYEES
# ============================================================

@app.get(
    "/employees",
    response_model=list[EmployeeResponse],
)
def get_employees(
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
    employees = (
        db.query(Employee)
        .filter(Employee.deleted_at.is_(None))
        .order_by(Employee.id)
        .offset(skip)
        .limit(limit)
        .all()
    )

    return employees


# ============================================================
# SEARCH / FILTER EMPLOYEES
# ============================================================

@app.get(
    "/employees/search",
    response_model=list[EmployeeResponse],
)
def search_employees(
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
    query = db.query(Employee).filter(Employee.deleted_at.is_(None))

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

    return (
        query
        .order_by(Employee.id)
        .all()
    )


# ============================================================
# EMPLOYEE COUNT
# ============================================================

@app.get("/employees/count")
def get_employee_count(
    db: Session = Depends(get_db),
):
    total_employees = (
        db.query(Employee)
        .filter(Employee.deleted_at.is_(None))
        .count()
    )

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
    db: Session = Depends(get_db),
):
    employee = (
        db.query(Employee)
        .filter(
            Employee.id == employee_id,
            Employee.deleted_at.is_(None),
        )
        .first()
    )

    if not employee:
        raise HTTPException(
            status_code=404,
            detail="Employee not found",
        )

    return employee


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
        before=None,
        after={"employee_id": employee.employee_id, "full_name": employee.full_name, "department": employee.department, "status": employee.status},
    )

    return employee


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
            Employee.id == employee_id,
            Employee.deleted_at.is_(None),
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

    actor_info = getattr(request.state, "user", {}) or {}
    actor_uid = int(actor_info["sub"]) if actor_info.get("sub") else None
    actor_r = actor_info.get("role") or "hr"
    for f_key, old_val, new_val in [
        ("department", employee.department, employee.department),
        ("designation", employee.designation, employee.designation),
        ("employment_type", employee.employment_type, employee.employment_type),
        ("location", employee.location, employee.location),
        ("manager", employee.manager, employee.manager),
        ("status", employee.status, employee.status),
        ("performance_score", employee.performance_score, employee.performance_score),
    ]:
        record_employee_visible_change(
            db,
            employee_id=employee.id,
            changed_by_user_id=actor_uid,
            actor_role=actor_r,
            field_key=f_key,
            old_value=old_val,
            new_value=new_val,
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

    return employee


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
            Employee.id == employee_id,
            Employee.deleted_at.is_(None),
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
    before_snap = {"status": employee.status, "is_active": employee.is_active, "deleted_at": None}
    employee.is_active = False
    employee.deleted_at = datetime.utcnow()
    db.commit()
    log_audit(
        db,
        request,
        "EMPLOYEE_DELETED",
        "Employees",
        target_type="Employee",
        target_id=employee_id,
        details=f"Soft-deleted employee {deleted_name} ({deleted_employee_code}); reversible for 30 days",
        before=before_snap,
        after={"status": employee.status, "is_active": False, "deleted_at": employee.deleted_at.isoformat()},
    )

    return {
        "message": "Employee archived (reversible for 30 days)",
        "employee_id": employee_id,
    }


@app.post("/employees/{employee_id}/restore", response_model=EmployeeResponse)
def restore_employee(
    employee_id: int,
    request: Request,
    db: Session = Depends(get_db),
):
    employee = db.query(Employee).filter(Employee.id == employee_id, Employee.deleted_at.is_not(None)).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Archived employee not found")
    if (datetime.utcnow() - employee.deleted_at).days > 30:
        raise HTTPException(status_code=400, detail="Restore window (30 days) has expired")
    before_snap = {"is_active": employee.is_active, "deleted_at": employee.deleted_at.isoformat()}
    employee.deleted_at = None
    employee.is_active = True
    db.commit()
    db.refresh(employee)
    log_audit(
        db,
        request,
        "EMPLOYEE_RESTORED",
        "Employees",
        target_type="Employee",
        target_id=employee.id,
        details=f"Restored archived employee {employee.full_name} ({employee.employee_id})",
        before=before_snap,
        after={"is_active": True, "deleted_at": None},
    )
    return employee


# ============================================================
# EMPLOYEE LIFECYCLE
# ============================================================

@app.get("/employees/{employee_id}/lifecycle", response_model=EmployeeLifecycleResponse)
def get_employee_lifecycle(
    employee_id: int,
    db: Session = Depends(get_db),
):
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


# ============================================================
# PHASE 1B: STRICT PORTALS, RBAC MATRIX, EMPLOYEE FEED & CORRECTIONS
# ============================================================

class SelfProfilePatch(BaseModel):
    phone: Optional[str] = None
    location: Optional[str] = None


class CorrectionRequestCreate(BaseModel):
    field_key: str
    proposed_value: str
    reason: str


class CorrectionDecisionRequest(BaseModel):
    status: str  # "In review" | "Accepted" | "Rejected"
    decision_note: Optional[str] = None


@app.get("/rbac/matrix")
def get_rbac_matrix(request: Request, db: Session = Depends(get_db)):
    principal = require_permission(request, db, "users.manage.admin", audit_callback=log_audit)
    ensure_rbac_seeds(db)
    roles = db.query(Role).order_by(Role.id.asc()).all()
    perms = db.query(Permission).order_by(Permission.key.asc()).all()
    policies = db.query(FieldPolicy).order_by(FieldPolicy.field_key.asc()).all()
    return {
        "actor_role": principal.role,
        "admin_hr_separated": True,
        "roles": [{"id": r.id, "key": r.key, "label": r.label} for r in roles],
        "permissions": [{"id": p.id, "key": p.key, "description": p.description} for p in perms],
        "grants": {
            r.key: sorted([k for k in ROLE_PERMISSION_GRANTS.get(r.key, set())])
            for r in roles
        },
        "field_policies": [
            {
                "field_key": fp.field_key,
                "employee_visible": fp.employee_visible,
                "employee_editable": fp.employee_editable,
                "requires_approval": fp.requires_approval,
            }
            for fp in policies
        ],
    }


@app.get("/portal/employee/summary")
def employee_portal_summary(request: Request, db: Session = Depends(get_db)):
    principal = require_permission(request, db, "profile.read.own", audit_callback=log_audit)
    if principal.linked_employee_id is None:
        raise HTTPException(status_code=404, detail="No employee profile is linked to this account")

    emp = (
        db.query(Employee)
        .filter(Employee.id == principal.linked_employee_id, Employee.deleted_at.is_(None))
        .first()
    )
    if not emp:
        raise HTTPException(status_code=404, detail="Linked employee record not found")

    my_goals = (
        db.query(PerformanceGoal)
        .filter(PerformanceGoal.employee_id == emp.id, PerformanceGoal.deleted_at.is_(None))
        .order_by(PerformanceGoal.id.desc())
        .all()
    )
    my_plan = db.query(OnboardingPlan).filter(OnboardingPlan.employee_id == emp.id).first()
    my_tasks = (
        db.query(OnboardingTask).filter(OnboardingTask.plan_id == my_plan.id).all()
        if my_plan
        else []
    )
    feed_events = (
        db.query(EmployeeChangeEvent)
        .filter(
            EmployeeChangeEvent.employee_id == emp.id,
            EmployeeChangeEvent.employee_visible == True,
        )
        .order_by(EmployeeChangeEvent.created_at.desc(), EmployeeChangeEvent.id.desc())
        .limit(25)
        .all()
    )
    my_corrections = (
        db.query(CorrectionRequest)
        .filter(CorrectionRequest.employee_id == emp.id)
        .order_by(CorrectionRequest.created_at.desc(), CorrectionRequest.id.desc())
        .all()
    )
    my_notifications = (
        db.query(Notification)
        .filter(Notification.user_id == principal.user_id)
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .limit(25)
        .all()
    )

    return {
        "profile": shape_employee_for_role(emp, "employee", include_sensitive=False),
        "goals": [
            {
                "id": g.id,
                "title": g.title,
                "status": g.status,
                "progress": g.progress,
                "priority": g.priority,
            }
            for g in my_goals
        ],
        "onboarding": {
            "has_plan": my_plan is not None,
            "status": my_plan.status if my_plan else None,
            "progress": my_plan.progress if my_plan else 0,
            "pending_tasks": sum(1 for t in my_tasks if not t.is_completed),
            "total_tasks": len(my_tasks),
        },
        "updates_to_my_record": [
            {
                "id": ev.id,
                "field_key": ev.field_key,
                "old_value": ev.old_value,
                "new_value": ev.new_value,
                "changed_by_role": ev.actor_role_label,
                "created_at": ev.created_at.isoformat() + "Z",
                "acknowledged_at": ev.acknowledged_at.isoformat() + "Z" if ev.acknowledged_at else None,
            }
            for ev in feed_events
        ],
        "correction_requests": [
            {
                "id": cr.id,
                "field_key": cr.field_key,
                "proposed_value": cr.proposed_value,
                "reason": cr.reason,
                "status": cr.status,
                "decision_note": cr.decision_note,
                "created_at": cr.created_at.isoformat() + "Z",
                "decided_at": cr.decided_at.isoformat() + "Z" if cr.decided_at else None,
            }
            for cr in my_corrections
        ],
        "notifications": [
            {
                "id": n.id,
                "type": n.type,
                "title": n.title,
                "message": n.message,
                "read_at": n.read_at.isoformat() + "Z" if n.read_at else None,
                "created_at": n.created_at.isoformat() + "Z",
            }
            for n in my_notifications
        ],
    }


@app.post("/portal/employee/feed/{event_id}/acknowledge")
def acknowledge_record_update(event_id: int, request: Request, db: Session = Depends(get_db)):
    principal = require_permission(request, db, "feed.read.own", audit_callback=log_audit)
    if principal.linked_employee_id is None:
        raise HTTPException(status_code=404, detail="No employee profile is linked to this account")

    ev = (
        db.query(EmployeeChangeEvent)
        .filter(
            EmployeeChangeEvent.id == event_id,
            EmployeeChangeEvent.employee_id == principal.linked_employee_id,
            EmployeeChangeEvent.employee_visible == True,
        )
        .first()
    )
    if not ev:
        raise HTTPException(status_code=404, detail="Record update event not found")

    if ev.acknowledged_at is None:
        ev.acknowledged_at = datetime.utcnow()
        db.commit()
        log_audit(
            db,
            request,
            "RECORD_UPDATE_ACKNOWLEDGED",
            "Employee Portal",
            target_type="EmployeeChangeEvent",
            target_id=ev.id,
            details=f"Acknowledged update on field '{ev.field_key}'",
        )
    return {"id": ev.id, "acknowledged_at": ev.acknowledged_at.isoformat() + "Z"}


@app.post("/portal/employee/correction-requests", status_code=201)
def create_correction_request(payload: CorrectionRequestCreate, request: Request, db: Session = Depends(get_db)):
    principal = require_permission(request, db, "correction.create.own", audit_callback=log_audit)
    if principal.linked_employee_id is None:
        raise HTTPException(status_code=404, detail="No employee profile is linked to this account")

    clean_field = (payload.field_key or "").strip()
    clean_val = (payload.proposed_value or "").strip()
    clean_reason = (payload.reason or "").strip()
    if not clean_field or not clean_val or not clean_reason:
        raise HTTPException(status_code=400, detail="Field, proposed value, and reason are required")

    cr = CorrectionRequest(
        employee_id=principal.linked_employee_id,
        field_key=clean_field,
        proposed_value=clean_val,
        reason=clean_reason,
        status="Open",
        created_at=datetime.utcnow(),
    )
    db.add(cr)
    db.commit()
    db.refresh(cr)
    log_audit(
        db,
        request,
        "CORRECTION_REQUEST_CREATED",
        "Employee Portal",
        target_type="CorrectionRequest",
        target_id=cr.id,
        details=f"Requested correction on '{clean_field}' for employee #{principal.linked_employee_id}",
        after={"field_key": clean_field, "status": "Open"},
    )
    return {
        "id": cr.id,
        "field_key": cr.field_key,
        "proposed_value": cr.proposed_value,
        "reason": cr.reason,
        "status": cr.status,
        "created_at": cr.created_at.isoformat() + "Z",
    }


@app.get("/hr/correction-requests")
def list_hr_correction_requests(request: Request, db: Session = Depends(get_db)):
    require_permission(request, db, "correction.manage.hr", audit_callback=log_audit)
    rows = db.query(CorrectionRequest).order_by(CorrectionRequest.created_at.desc(), CorrectionRequest.id.desc()).all()
    emps = {e.id: e for e in db.query(Employee).all()}
    return [
        {
            "id": r.id,
            "employee_id": r.employee_id,
            "employee_name": emps[r.employee_id].full_name if r.employee_id in emps else f"Employee #{r.employee_id}",
            "employee_code": emps[r.employee_id].employee_id if r.employee_id in emps else "",
            "field_key": r.field_key,
            "proposed_value": r.proposed_value,
            "reason": r.reason,
            "status": r.status,
            "decision_note": r.decision_note,
            "created_at": r.created_at.isoformat() + "Z",
            "decided_at": r.decided_at.isoformat() + "Z" if r.decided_at else None,
        }
        for r in rows
    ]


@app.patch("/hr/correction-requests/{request_id}")
def decide_correction_request(
    request_id: int,
    payload: CorrectionDecisionRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    principal = require_permission(request, db, "correction.manage.hr", audit_callback=log_audit)
    next_status = (payload.status or "").strip()
    if next_status not in {"Open", "In review", "Accepted", "Rejected"}:
        raise HTTPException(status_code=400, detail="Invalid decision status")
    if next_status == "Rejected" and not (payload.decision_note or "").strip():
        raise HTTPException(status_code=400, detail="Decision note is required when rejecting a correction request")

    cr = db.query(CorrectionRequest).filter(CorrectionRequest.id == request_id).first()
    if not cr:
        raise HTTPException(status_code=404, detail="Correction request not found")

    before_status = cr.status
    cr.status = next_status
    cr.decided_by = principal.user_id
    cr.decision_note = (payload.decision_note or "").strip() or None
    cr.decided_at = datetime.utcnow()

    emp = db.query(Employee).filter(Employee.id == cr.employee_id).first()
    if next_status == "Accepted" and emp and hasattr(emp, cr.field_key):
        old_v = getattr(emp, cr.field_key)
        setattr(emp, cr.field_key, cr.proposed_value)
        record_employee_visible_change(
            db,
            employee_id=emp.id,
            changed_by_user_id=principal.user_id,
            actor_role=principal.role,
            field_key=cr.field_key,
            old_value=old_v,
            new_value=cr.proposed_value,
        )

    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.employee_id == cr.employee_id).first()
    if link:
        db.add(
            Notification(
                user_id=link.user_id,
                type="correction_decision",
                title=f"Correction request {next_status.lower()} ({cr.field_key})",
                message=cr.decision_note or f"Your correction request for '{cr.field_key}' is now {next_status}.",
                created_at=datetime.utcnow(),
            )
        )

    db.commit()
    db.refresh(cr)
    log_audit(
        db,
        request,
        "CORRECTION_REQUEST_DECIDED",
        "HR Portal",
        target_type="CorrectionRequest",
        target_id=cr.id,
        details=f"Correction #{cr.id}: {before_status} -> {next_status}",
        before={"status": before_status},
        after={"status": next_status, "decision_note": cr.decision_note},
    )
    return {
        "id": cr.id,
        "status": cr.status,
        "decision_note": cr.decision_note,
        "decided_at": cr.decided_at.isoformat() + "Z" if cr.decided_at else None,
    }


@app.post("/notifications/{notification_id}/read")
def mark_notification_read(notification_id: int, request: Request, db: Session = Depends(get_db)):
    principal = get_principal_from_request(request, db)
    notif = (
        db.query(Notification)
        .filter(Notification.id == notification_id, Notification.user_id == principal.user_id)
        .first()
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Notification not found")
    if notif.read_at is None:
        notif.read_at = datetime.utcnow()
        db.commit()
    return {"id": notif.id, "read_at": notif.read_at.isoformat() + "Z" if notif.read_at else None}


from friction_router import router as phase3_router
app.include_router(phase3_router)
