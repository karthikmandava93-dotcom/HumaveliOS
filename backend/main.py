from datetime import date, datetime, timezone
from typing import Optional, Literal
import base64
import hashlib
import hmac
import json
import logging
import os
import secrets
import time
from threading import Lock

from fastapi import Depends, FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from perf_observability import PerformanceMiddleware, install_sql_monitor, performance_monitor
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr, field_validator, Field
from sqlalchemy import text, or_
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError, TimeoutError as DatabasePoolTimeout
from sqlalchemy.pool import QueuePool
from starlette.concurrency import run_in_threadpool

from security import (AUTH_COOKIE_NAME, SECURITY_HEADERS, secure_auth_cookie, trusted_web_origins, unsafe_browser_origin_allowed, auth_rate_limiter, get_client_ip, create_user_session, verify_session_token, extract_request_token, revoke_session_by_token, validate_password_policy, revoke_all_user_sessions, serialize_audit_json, parse_audit_json)
from rbac_engine import PORTAL_ROLE_MAP, PORTAL_HOME_MAP, verify_totp_code, ensure_rbac_seeds
from database import Base, SessionLocal, engine, get_db
from models import (
    DemoRequest,
    PasswordResetToken,
    PeopleFrictionAction,
    FrictionTaskDependency,
    AuditLog,
    Candidate,
    Employee,
    EmployeeLifecycle,
    OnboardingPlan,
    OnboardingTask,
    PerformanceGoal,
    PerformanceObjective,
    PerformanceKeyResult,
    User,
    UserEmployeeLink,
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

AUTH_TOKEN_TTL_SECONDS = int(os.getenv("PEOPLEOS_SESSION_TTL_SECONDS", "28800"))
AUTH_SECRET = os.getenv("PEOPLEOS_JWT_SECRET") or secrets.token_urlsafe(32)
AUTH_PUBLIC_PATHS = {
    "/auth/forgot-password",
    "/auth/reset-password",
    "/auth/forgot-username",
    "/demo-requests",
    "/",
    "/health",
    "/auth/login",
    "/docs",
    "/openapi.json",
    "/redoc",
}
PBKDF2_ITERATIONS = 310_000


class LoginRequest(BaseModel):
    email: Optional[EmailStr] = None
    identifier: Optional[str] = None
    password: str
    portal: str = 'workspace'
    mfa_code: Optional[str] = None
    session_mode: str = 'bearer'


class LoginResponse(BaseModel):
    access_token: Optional[str] = None
    portal_home: Optional[str] = None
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
    expected_updated_at: Optional[datetime] = None


class UserResponse(BaseModel):
    id: int
    email: EmailStr
    role: str
    is_active: bool
    employee_id: Optional[int] = None
    employee_name: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class UserEmployeeLinkRequest(BaseModel):
    employee_id: Optional[int] = None
    expected_updated_at: Optional[datetime] = None


class AuditLogResponse(BaseModel):
    actor_role: Optional[str] = None
    result: str = "allowed"
    after: Optional[dict] = None
    before: Optional[dict] = None
    id: int
    actor_user_id: Optional[int] = None
    actor_email: str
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
WEB_ORIGINS = trusted_web_origins()


def _authenticated_user_snapshot(token):
    """Keep synchronous database work and its session in the same worker."""
    if not token:
        return None
    with SessionLocal() as db:
        verified = verify_session_token(db, token)
        if not verified:
            return None
        user, _session = verified
        return {"sub": str(user.id), "email": user.email, "role": user.role}


def _audit_authorization_denial(request, path):
    with SessionLocal() as db:
        log_audit(db, request, "AUTHZ_DENIED", "Authorization", target_type="Route", target_id=path, result="denied")


@app.middleware("http")
async def authentication_middleware(request, call_next):
    path = request.url.path
    if not unsafe_browser_origin_allowed(request, WEB_ORIGINS):
        return JSONResponse(status_code=403, content={"detail": "Untrusted request origin"})
    if request.method == "OPTIONS" or path in AUTH_PUBLIC_PATHS or path.startswith("/docs/") or path.startswith("/redoc/"):
        return await call_next(request)

    token = extract_request_token(request)
    snapshot = await run_in_threadpool(_authenticated_user_snapshot, token)
    if not snapshot:
        return JSONResponse(status_code=401, content={"detail": "Authentication required"})
    request.state.user = snapshot
    role = snapshot["role"]
    allowed = True

    if path.startswith("/audit-logs") or path == "/metrics/performance":
        allowed = role == "admin"

    elif path.startswith("/users"):
        allowed = role == "admin"

    elif path.startswith("/candidates"):
        allowed = role == "hr"

    elif path.startswith("/recruitment"):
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

    elif path == "/onboarding/summary":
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
        await run_in_threadpool(_audit_authorization_denial, request, path)
        return JSONResponse(status_code=403, content={"detail": "Your role does not have access to this resource"})

    return await call_next(request)


# ============================================================
# CORS
# ============================================================
# Allows local development, custom domain, and Vercel deployments.

_pool_telemetry_lock = Lock()
_pool_timeout_count = 0
_pool_timeout_last_log = None
_stability_logger = logging.getLogger("humavelios.stability")


def _record_database_pool_timeout():
    """Count capacity failures without recording request or database details."""
    global _pool_timeout_count, _pool_timeout_last_log
    with _pool_telemetry_lock:
        _pool_timeout_count += 1
        now = time.monotonic()
        should_log = _pool_timeout_last_log is None or now - _pool_timeout_last_log >= 60
        if should_log:
            _pool_timeout_last_log = now
        count = _pool_timeout_count
    if should_log:
        _stability_logger.warning("database_pool_timeout total_since_process_start=%d", count)


def _database_pool_snapshot():
    with _pool_telemetry_lock:
        count = _pool_timeout_count
    pool = engine.pool
    snapshot = {
        "timeout_count": count,
        "scope": "current process; since startup for timeout count; point-in-time pool gauges",
        "pool_type": type(pool).__name__,
        "queue_pool_gauges_available": isinstance(pool, QueuePool),
    }
    # Inspect pool counters without checking out a connection or exposing the URL.
    if isinstance(pool, QueuePool):
        snapshot.update({
            "configured_pool_size": pool.size(),
            "checked_out": pool.checkedout(),
            "checked_in": pool.checkedin(),
            "overflow_connections": max(0, pool.overflow()),
        })
    return snapshot


@app.middleware("http")
async def security_headers_middleware(request, call_next):
    try:
        response = await call_next(request)
    except DatabasePoolTimeout:
        _record_database_pool_timeout()
        # Fail closed; never misreport a database capacity problem as invalid credentials.
        response = JSONResponse(
            status_code=503,
            content={"detail": "Service temporarily unavailable. Please try again shortly."},
            headers={"Retry-After": "5", "Cache-Control": "no-store"},
        )
    for key, value in SECURITY_HEADERS.items():
        response.headers[key] = value
    return response


install_sql_monitor(engine)
app.add_middleware(GZipMiddleware, minimum_size=1024)
app.add_middleware(PerformanceMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=WEB_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ============================================================
# DATABASE TABLE INITIALIZATION
# ============================================================
# Creates missing tables without deleting existing data.

import review_models  # register additive review schema before migration
import calibration_models  # register planning-only schema before migration
Base.metadata.create_all(bind=engine)
ensure_admin_user()
with SessionLocal() as db:
    ensure_rbac_seeds(db)

from friction_router import router as friction_router
app.include_router(friction_router)
from portal_router import router as portal_router
app.include_router(portal_router)
from hr_operations_router import router as hr_operations_router
app.include_router(hr_operations_router)
from hr_documents_router import router as hr_documents_router
app.include_router(hr_documents_router)
from hr_work_router import router as hr_work_router
app.include_router(hr_work_router)
from hr_offboarding_router import router as hr_offboarding_router
app.include_router(hr_offboarding_router)
from hr_operations_intelligence import router as hr_operations_intelligence_router
app.include_router(hr_operations_intelligence_router)
from payroll_router import router as payroll_router
app.include_router(payroll_router)
from compensation_router import router as compensation_router
app.include_router(compensation_router)
from payroll_processing_router import router as payroll_processing_router
app.include_router(payroll_processing_router)
from payroll_governance_router import router as payroll_governance_router
app.include_router(payroll_governance_router)
from payroll_payslip_router import router as payroll_payslip_router
app.include_router(payroll_payslip_router)
from payroll_disbursement_router import router as payroll_disbursement_router, release_router as payroll_release_router
app.include_router(payroll_disbursement_router)
app.include_router(payroll_release_router)
from attendance_leave_router import router as attendance_leave_router
app.include_router(attendance_leave_router)
from compliance_router import router as compliance_router
app.include_router(compliance_router)
from pulse_router import router as pulse_router
app.include_router(pulse_router)
from interview_scorecard_router import router as interview_scorecard_router
app.include_router(interview_scorecard_router)
from performance_engine_router import router as performance_engine_router
app.include_router(performance_engine_router)
from payroll_intelligence_router import router as payroll_intelligence_router
app.include_router(payroll_intelligence_router)
from review_engine_router import router as review_engine_router
app.include_router(review_engine_router)
from calibration_router import router as calibration_router, planning as compensation_planning_router
app.include_router(calibration_router)
app.include_router(compensation_planning_router)
from hcm_core_router import router as hcm_core_router
app.include_router(hcm_core_router)
from hcm_org_router import router as hcm_org_router
app.include_router(hcm_org_router)
from hcm_onboarding_router import router as hcm_onboarding_router
from hcm_onboarding_router import managed, managed_scope, visible_managed_filter, managed_metadata, task_guard, explicit_read, account
app.include_router(hcm_onboarding_router)
from hcm_assets_router import router as hcm_assets_router
app.include_router(hcm_assets_router)
from hcm_benefits_router import router as hcm_benefits_router
app.include_router(hcm_benefits_router)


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
    journey: Optional[dict] = None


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

@app.post("/auth/login", response_model=LoginResponse, response_model_exclude_none=True)
def login(login_data: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    email = str(login_data.identifier or login_data.email or "").strip().lower()
    ip = get_client_ip(request)
    auth_rate_limiter.check_ip_rate(ip, "login")
    auth_rate_limiter.check_login_lockout(ip, email)
    # Lock the account before validating credentials and creating a session. Account
    # changes lock the same row, so a concurrent old-password login cannot escape revocation.
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    user = db.query(User).filter(User.email == email, User.deleted_at.is_(None)).with_for_update().first()
    if not user:
        employee = db.query(Employee).filter(Employee.employee_id == email.upper(), Employee.deleted_at.is_(None)).first()
        if employee:
            link = db.query(UserEmployeeLink).filter(UserEmployeeLink.employee_id == employee.id).first()
            if link:
                user = db.query(User).filter(User.id == link.user_id, User.deleted_at.is_(None)).with_for_update().first()
                if user and not db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id, UserEmployeeLink.employee_id == employee.id).first():
                    user = None
    mfa_secret = os.getenv("PEOPLEOS_MFA_TOTP_SECRET")
    portal_allowed = user and user.role in PORTAL_ROLE_MAP.get(login_data.portal, set())
    mfa_allowed = not mfa_secret or not user or user.role != "admin" or verify_totp_code(mfa_secret, login_data.mfa_code or "")

    if not user or not user.is_active or not portal_allowed or not mfa_allowed or not verify_password(login_data.password, user.password_hash, user.password_salt):
        auth_rate_limiter.record_login_failure(ip, email)
        log_audit(
            db,
            request,
            "LOGIN_FAILED",
            "Authentication",
            target_type="User",
            details="Invalid credentials or inactive account",
            actor_user_id=None,
            actor_email=email,
            result="denied",
        )
        raise HTTPException(status_code=401, detail="Invalid credentials")

    try:
        token, session, ttl = create_user_session(db, user, request, commit=False)
        db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
                        action="LOGIN_SUCCESS", module="Authentication", result="allowed",
                        target_type="User", target_id=str(user.id), details="Successful login"))
        db.commit()
    except Exception:
        db.rollback()
        raise
    auth_rate_limiter.clear_login_failures(ip, email)
    response.set_cookie(AUTH_COOKIE_NAME, token, httponly=True, secure=secure_auth_cookie(request), samesite='lax', max_age=ttl)
    return LoginResponse(
        access_token=None if login_data.session_mode == 'cookie' else token,
        expires_in=ttl,
        portal_home=PORTAL_HOME_MAP.get(user.role, '/app'),
        user={"id": user.id, "email": user.email, "role": user.role, "portal_home": PORTAL_HOME_MAP.get(user.role, "/app")},
    )


@app.get("/auth/me")
def auth_me(request: Request):
    return request.state.user


@app.post("/auth/logout")
def logout(request: Request, response: Response, db: Session = Depends(get_db)):
    revoke_session_by_token(db, extract_request_token(request) or '')
    response.delete_cookie(AUTH_COOKIE_NAME)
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


def invalidate_password_reset_tokens(db: Session, user_id: int, now: datetime | None = None) -> None:
    db.query(PasswordResetToken).filter(
        PasswordResetToken.user_id == user_id,
        PasswordResetToken.used_at.is_(None),
    ).update({PasswordResetToken.used_at: now or datetime.utcnow()}, synchronize_session=False)


@app.post("/auth/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, request: Request, db: Session = Depends(get_db)):
    auth_rate_limiter.check_ip_rate(get_client_ip(request), 'forgot-password')
    email_norm = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_norm, User.is_active == True, User.deleted_at.is_(None)).first()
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
        try:
            _send_reset_email(user.email, raw_tok, expires_minutes=30)
        except Exception as smtp_err:
            print(f"[SMTP_RESET_ERROR] {type(smtp_err).__name__}", flush=True)
    return {
        "message": "If an eligible account exists, follow the reset instructions sent to your registered email. If no email arrives, contact your administrator.",
        "expires_in_minutes": 30,
    }


@app.post("/auth/reset-password")
def reset_password(payload: ResetPasswordRequest, request: Request, db: Session = Depends(get_db)):
    auth_rate_limiter.check_ip_rate(get_client_ip(request), 'reset-password')
    validate_password_policy(payload.new_password)
    tok_hash = _hash_reset_token((payload.token or "").strip())
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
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
    user = db.query(User).filter(User.id == token_row.user_id, User.is_active == True, User.deleted_at.is_(None)).with_for_update().first()
    if not user:
        raise HTTPException(status_code=400, detail="Account is inactive or not found")
    # Serialize password changes per user on PostgreSQL, then atomically claim the token.
    claimed = db.query(PasswordResetToken).filter(
        PasswordResetToken.id == token_row.id,
        PasswordResetToken.used_at.is_(None),
        PasswordResetToken.expires_at > datetime.utcnow(),
    ).update({PasswordResetToken.used_at: now_dt}, synchronize_session=False)
    if claimed != 1:
        db.rollback()
        raise HTTPException(status_code=400, detail="Invalid or expired password reset token")
    salt_bytes = secrets.token_bytes(16)
    user.password_salt = base64.urlsafe_b64encode(salt_bytes).decode("ascii")
    user.password_hash = hash_password(payload.new_password, salt_bytes)
    invalidate_password_reset_tokens(db, user.id, now_dt)
    revoke_all_user_sessions(db, user.id, commit=False)
    # Password, token consumption, session revocation and audit share one transaction.
    try:
        db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
                        action="PASSWORD_RESET_COMPLETED", module="Authentication", result="allowed",
                        target_type="User", target_id=str(user.id), details="Password reset completed via token"))
        db.commit()
    except Exception:
        db.rollback()
        raise
    return {"message": "Password has been reset successfully. You can now sign in with your new password."}


@app.post("/auth/forgot-username")
def forgot_username(payload: ForgotUsernameRequest, request: Request, db: Session = Depends(get_db)):
    auth_rate_limiter.check_ip_rate(get_client_ip(request), "forgot-username")
    return {"message": "If a matching active account exists, contact your HR administrator for sign-in assistance."}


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

    rows = (
        query
        .order_by(AuditLog.created_at.desc(), AuditLog.id.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )
    return [dict(id=row.id, actor_user_id=row.actor_user_id, actor_email=row.actor_email, actor_role=row.actor_role, action=row.action, module=row.module, target_type=row.target_type, target_id=row.target_id, details=row.details, created_at=row.created_at, result=row.result, after=parse_audit_json(row.after_data), before=parse_audit_json(row.before_data)) for row in rows]



# ============================================================
# USER & ROLE MANAGEMENT
# ============================================================


def ensure_admin_request(request: Request) -> None:
    if getattr(request.state, "user", {}).get("role") != "admin":
        raise HTTPException(status_code=403, detail="Administrator access required")


def _apply_optional_page(query, skip, limit):
    # Internal callers may receive FastAPI Query defaults rather than integers.
    if isinstance(skip, int) and skip > 0:
        query = query.offset(skip)
    if isinstance(limit, int):
        query = query.limit(limit)
    return query


def _id_batches(ids, size=500):
    values = list(dict.fromkeys(ids))
    for start in range(0, len(values), size):
        yield values[start:start + size]


def _build_users_page(users, db: Session) -> list[dict]:
    # Batch only the links and employees associated with the authorized user page.
    links = {}
    for ids in _id_batches(user.id for user in users):
        for row in db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id.in_(ids)).all():
            links[row.user_id] = row.employee_id
    employees = {}
    for ids in _id_batches(links.values()):
        for row in db.query(Employee.id, Employee.full_name).filter(Employee.id.in_(ids)).all():
            employees[row.id] = row.full_name
    return [
        {
            "id": user.id,
            "email": user.email,
            "role": user.role,
            "is_active": user.is_active,
            "employee_id": links.get(user.id) if links.get(user.id) in employees else None,
            "employee_name": employees.get(links.get(user.id)),
            "created_at": user.created_at,
            "updated_at": user.updated_at,
        }
        for user in users
    ]


def build_user_response(user: User, db: Session) -> dict:
    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    employee = None
    if link:
        employee = db.query(Employee).filter(Employee.id == link.employee_id).first()
    return {
        "id": user.id,
        "email": user.email,
        "role": user.role,
        "is_active": user.is_active,
        "employee_id": employee.id if employee else None,
        "employee_name": employee.full_name if employee else None,
        "created_at": user.created_at,
        "updated_at": user.updated_at,
    }


def ensure_employee_link_available(employee_id: int, db: Session, *, exclude_user_id: int | None = None) -> Employee:
    employee = db.query(Employee).filter(Employee.id == employee_id, Employee.deleted_at.is_(None), Employee.is_active.is_(True)).first()
    if not employee:
        raise HTTPException(status_code=404, detail="Active employee profile not found")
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
    result: str = "allowed",
    before: dict | None = None,
    after: dict | None = None,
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
                actor_role=state_user.get("role"),
                result=result,
                before_data=serialize_audit_json(before),
                after_data=serialize_audit_json(after),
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
def resolve_employee_profile(request: Request, db: Session) -> Optional[Employee]:
    """Explicit links are authoritative; legacy email matches must be unclaimed."""
    user_id = int(request.state.user["sub"])
    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user_id).first()
    if link:
        # Do not fall back to a different employee when an explicit link is stale.
        return db.query(Employee).filter(
            Employee.id == link.employee_id, Employee.deleted_at.is_(None)
        ).first()

    email = str(request.state.user.get("email", "")).strip().lower()
    if not email:
        return None

    # Preserve legacy email-based access only if no other account owns this
    # employee record. Keep historical inactive (not deleted) records accessible
    # as before. Newer modules continue to enforce their own active-link rules.
    return (
        db.query(Employee)
        .outerjoin(UserEmployeeLink, UserEmployeeLink.employee_id == Employee.id)
        .filter(Employee.email == email, Employee.deleted_at.is_(None),
                UserEmployeeLink.id.is_(None))
        .first()
    )


def get_linked_employee_id(request: Request, db: Session) -> Optional[int]:
    employee = resolve_employee_profile(request, db)
    return employee.id if employee else None


def get_manager_scope(request: Request, db: Session) -> dict:
    """Resolve the current manager's own employee record and direct report IDs."""
    state = getattr(request, "state", None)
    state_user = getattr(state, "user", {}) or {}
    # Only reuse a read-only scope within this request and this DB session.
    cacheable = state is not None and getattr(request, "method", None) == "GET"
    key = (state_user.get("sub"), state_user.get("email"), state_user.get("role"))
    cached = getattr(state, "_manager_scope_cache", None) if cacheable else None
    if cached is not None and cached[0] == key and cached[1] is db:
        return cached[2]
    user_email = str(state_user.get("email", "")).strip().lower()
    own_emp = resolve_employee_profile(request, db)

    def aliases(employee):
        return {value.strip().lower() for value in
                (employee.employee_id, employee.email, employee.full_name)
                if value and value.strip()}

    # Match the directory review's exact, unique identity rules. Do not grant
    # access through ambiguous display names or another employee's aliases.
    # Account-email assignments without any employee record remain supported.
    candidates = aliases(own_emp) if own_emp else set()
    if user_email:
        candidates.add(user_email)
    employees = db.query(Employee).filter(Employee.deleted_at.is_(None)).all() if candidates else []
    owners = {alias: set() for alias in candidates}
    for employee in employees:
        for alias in candidates.intersection(aliases(employee)):
            owners[alias].add(employee.id)

    match_keys = {
        alias for alias, ids in owners.items()
        if (own_emp is not None and ids == {own_emp.id})
        or (alias == user_email and not ids)
    }
    direct_reports = [
        employee for employee in employees
        if (own_emp is None or employee.id != own_emp.id)
        and (employee.manager or "").strip().lower() in match_keys
    ]

    direct_report_ids = {emp.id for emp in direct_reports}
    allowed_ids = set(direct_report_ids)
    if own_emp:
        allowed_ids.add(own_emp.id)

    result = {
        "own_employee": own_emp,
        "own_employee_id": own_emp.id if own_emp else None,
        "direct_reports": direct_reports,
        "direct_report_ids": direct_report_ids,
        "allowed_employee_ids": allowed_ids,
    }
    if cacheable:
        state._manager_scope_cache = (key, db, result)
    return result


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
def list_users(
    request: Request,
    db: Session = Depends(get_db),
    skip: int = Query(default=0, ge=0),
    limit: Optional[int] = Query(default=None, ge=1, le=500),
    archived: bool = False,
):
    ensure_admin_request(request)
    query = db.query(User).filter(User.deleted_at.is_not(None) if archived else User.deleted_at.is_(None)).order_by(User.created_at.asc(), User.id.asc())
    users = _apply_optional_page(query, skip, limit).all()
    return _build_users_page(users, db)


@app.get("/users/employee-link-options")
def employee_link_options(request: Request, db: Session = Depends(get_db),
                          search: str = Query("", max_length=100),
                          skip: int = Query(0, ge=0),
                          limit: int = Query(100, ge=1, le=200)):
    """Minimal directory for admin account linking; never return HR profile details."""
    ensure_admin_request(request)
    query = db.query(Employee.id, Employee.full_name, Employee.employee_id).filter(
        Employee.deleted_at.is_(None), Employee.is_active.is_(True))
    if search.strip():
        term = "%" + search.strip() + "%"
        query = query.filter(Employee.full_name.ilike(term) | Employee.employee_id.ilike(term))
    return [dict(id=row.id, full_name=row.full_name, employee_id=row.employee_id)
            for row in query.order_by(Employee.full_name, Employee.id).offset(skip).limit(limit).all()]


def begin_admin_write(request: Request, db: Session):
    """Serialize account mutations and recheck the live administrator session after the lock."""
    ensure_admin_request(request)
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(77110458)"))
    elif dialect == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    else:
        raise HTTPException(503, "Unsupported account write database")
    verified = verify_session_token(db, extract_request_token(request), touch=False)
    if not verified:
        raise HTTPException(401, "Administrator session no longer valid")
    if verified[0].role != "admin":
        raise HTTPException(403, "Administrator access required")


def commit_admin_write(db: Session, request: Request, user: User, action: str, details: str | None = None):
    """Commit identity changes, session invalidation and non-secret audit evidence together."""
    actor = request.state.user
    try:
        db.flush()
        db.add(AuditLog(actor_user_id=int(actor["sub"]), actor_email=actor.get("email") or "unknown",
                        actor_role=actor.get("role"), result="allowed", action=action,
                        module="Users & Roles", target_type="User", target_id=str(user.id), details=details))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Account or employee link conflict; refresh before retrying")
    except Exception:
        db.rollback()
        raise
    db.refresh(user)


def check_account_version(user, expected):
    if expected is not None and user.updated_at != expected:
        raise HTTPException(409, "Account changed; refresh before retrying")


@app.delete("/users/{user_id}")
def delete_user(user_id: int, request: Request, db: Session = Depends(get_db), expected_updated_at: Optional[datetime] = Query(default=None)):
    begin_admin_write(request, db)
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_(None)).with_for_update().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    check_account_version(user, expected_updated_at)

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

    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    if link:
        db.delete(link)

    deleted_email = user.email
    user.deleted_at = datetime.utcnow()
    user.is_active = False
    revoke_all_user_sessions(db, user.id, commit=False)
    invalidate_password_reset_tokens(db, user.id)
    commit_admin_write(db, request, user, "USER_DELETED", "Archived user and invalidated sessions")
    return {"message": "User deleted successfully", "email": deleted_email}


@app.post("/users/{user_id}/restore", response_model=UserResponse)
def restore_user(user_id: int, request: Request, db: Session = Depends(get_db), expected_updated_at: Optional[datetime] = Query(default=None)):
    begin_admin_write(request, db)
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_not(None)).with_for_update().first()
    if not user:
        raise HTTPException(status_code=404, detail="Archived user not found")
    check_account_version(user, expected_updated_at)
    user.deleted_at = None
    user.is_active = True
    revoke_all_user_sessions(db, user.id, commit=False)
    invalidate_password_reset_tokens(db, user.id)
    commit_admin_write(db, request, user, "USER_RESTORED", "Restored user; prior sessions remain revoked")
    return build_user_response(user, db)


@app.post("/users", response_model=UserResponse, status_code=201)
def create_user(user_data: UserCreateRequest, request: Request, db: Session = Depends(get_db)):
    begin_admin_write(request, db)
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
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Account already exists")
    if employee is not None:
        db.add(UserEmployeeLink(user_id=user.id, employee_id=employee.id))
    commit_admin_write(db, request, user, "USER_CREATED", f"Created user with role {user.role}")
    return build_user_response(user, db)


@app.put("/users/{user_id}", response_model=UserResponse)
def update_user(user_id: int, user_data: UserUpdateRequest, request: Request, db: Session = Depends(get_db)):
    begin_admin_write(request, db)
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_(None)).with_for_update().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    check_account_version(user, user_data.expected_updated_at)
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
            active_admins = db.query(User).filter(User.role == "admin", User.is_active == True, User.deleted_at.is_(None), User.id != user.id).count()
            if active_admins == 0:
                raise HTTPException(status_code=400, detail="At least one active administrator must remain")
        user.role = role
        changes.append(f"role: {old_role} -> {role}")
        if role != "employee":
            existing_link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
            if existing_link:
                db.delete(existing_link)

    if user_data.password is not None:
        validate_password_policy(user_data.password)
        salt = secrets.token_bytes(16)
        user.password_salt = base64.urlsafe_b64encode(salt).decode("ascii")
        user.password_hash = hash_password(user_data.password, salt)
        invalidate_password_reset_tokens(db, user.id)
        changes.append("password changed")

    if user_data.is_active is not None:
        if user.role == "admin" and user.is_active and user_data.is_active is False:
            active_admins = db.query(User).filter(User.role == "admin", User.is_active == True, User.deleted_at.is_(None), User.id != user.id).count()
            if active_admins == 0:
                raise HTTPException(status_code=400, detail="At least one active administrator must remain")
        user.is_active = user_data.is_active
        if old_active != user_data.is_active:
            invalidate_password_reset_tokens(db, user.id)
            changes.append(f"status: {'active' if old_active else 'inactive'} -> {'active' if user_data.is_active else 'inactive'}")

    if changes:
        revoke_all_user_sessions(db, user.id, commit=False)
    commit_admin_write(db, request, user, "USER_UPDATED", "; ".join(changes) if changes else "User update request completed")
    return build_user_response(user, db)


@app.put("/users/{user_id}/employee", response_model=UserResponse)
def link_employee_to_user(
    user_id: int,
    link_data: UserEmployeeLinkRequest,
    request: Request,
    db: Session = Depends(get_db),
):
    begin_admin_write(request, db)
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_(None)).with_for_update().first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    check_account_version(user, link_data.expected_updated_at)
    if user.role != "employee":
        raise HTTPException(status_code=400, detail="Only Employee accounts can be linked to an employee profile")

    existing = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    if link_data.employee_id is None:
        if existing:
            linked_employee_id = existing.employee_id
            db.delete(existing)
            revoke_all_user_sessions(db, user.id, commit=False)
            invalidate_password_reset_tokens(db, user.id)
            commit_admin_write(db, request, user, "USER_EMPLOYEE_UNLINKED", f"Unlinked employee profile {linked_employee_id}")
        return build_user_response(user, db)

    employee = ensure_employee_link_available(link_data.employee_id, db, exclude_user_id=user.id)
    if existing and existing.employee_id == employee.id:
        return build_user_response(user, db)
    if existing:
        existing.employee_id = employee.id
    else:
        db.add(UserEmployeeLink(user_id=user.id, employee_id=employee.id))
    revoke_all_user_sessions(db, user.id, commit=False)
    invalidate_password_reset_tokens(db, user.id)
    commit_admin_write(db, request, user, "USER_EMPLOYEE_LINKED", f"Linked employee profile {employee.id}")
    return build_user_response(user, db)


@app.get("/employees/me", response_model=EmployeeResponse)
def get_my_employee_profile(request: Request, db: Session = Depends(get_db)):
    employee = resolve_employee_profile(request, db)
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


def serialize_goals(goals: list[PerformanceGoal], db: Session) -> list[PerformanceGoalResponse]:
    if not goals:
        return []
    emp_map = {}
    for ids in _id_batches(g.employee_id for g in goals):
        for emp in db.query(Employee.id, Employee.full_name, Employee.employee_id).filter(Employee.id.in_(ids)).all():
            emp_map[emp.id] = emp
    results: list[PerformanceGoalResponse] = []
    for goal in goals:
        emp = emp_map.get(goal.employee_id)
        item = PerformanceGoalResponse.model_validate(goal)
        if emp:
            item.employee_name = emp.full_name
            item.employee_code = emp.employee_id
        results.append(item)
    return results


def serialize_goal(goal: PerformanceGoal, db: Session) -> PerformanceGoalResponse:
    return serialize_goals([goal], db)[0]


def get_goal_or_404(goal_id: int, db: Session, *, archived: bool = False, lock: bool = False) -> PerformanceGoal:
    query = db.query(PerformanceGoal).filter(PerformanceGoal.id == goal_id)
    query = query.filter(PerformanceGoal.deleted_at.is_not(None) if archived else PerformanceGoal.deleted_at.is_(None))
    goal = (query.with_for_update() if lock else query).first()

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
    archived: bool = Query(default=False),
    priority: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None, max_length=200),
    db: Session = Depends(get_db),
    skip: int = Query(default=0, ge=0),
    limit: Optional[int] = Query(default=None, ge=1, le=500),
):
    role = request.state.user.get("role")

    if archived and role == 'employee':
        raise HTTPException(status_code=403, detail='Archive access denied')
    query = (
        db.query(PerformanceGoal).filter(PerformanceGoal.deleted_at.is_not(None) if archived else PerformanceGoal.deleted_at.is_(None))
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

    if priority:
        query = query.filter(PerformanceGoal.priority == priority)
    if search:
        query = query.filter(PerformanceGoal.title.ilike('%' + search.strip() + '%'))
    return serialize_goals(_apply_optional_page(query, skip, limit).all(), db)


@app.get("/goals/summary")
def get_goals_summary(
    request: Request,
    employee_id: Optional[int] = Query(default=None),
    cycle: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
    status: Optional[str] = Query(default=None),
    priority: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None, max_length=200),
    archived: bool = Query(default=False),
):
    role = request.state.user.get("role")

    if archived and role == 'employee':
        raise HTTPException(status_code=403, detail='Archive access denied')
    query = db.query(PerformanceGoal).filter(PerformanceGoal.deleted_at.is_not(None) if archived else PerformanceGoal.deleted_at.is_(None))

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
                "overdue_goals": 0,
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

    if status and status != 'All':
        query = query.filter(PerformanceGoal.status == status)
    if priority:
        query = query.filter(PerformanceGoal.priority == priority)
    if search:
        query = query.filter(PerformanceGoal.title.ilike('%' + search.strip() + '%'))
    goals = query.all()

    total = len(goals)
    today = datetime.utcnow().date()
    overdue = sum(1 for goal in goals if goal.due_date and goal.due_date.date() < today and goal.status != 'Completed')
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
        "overdue_goals": overdue,
        "total_goals": total,
        "completed_goals": completed,
        "in_progress_goals": in_progress,
        "under_review_goals": under_review,
        "not_started_goals": not_started,
        "on_hold_goals": on_hold,
        "average_progress": average_progress,
    }



class ObjectiveCreate(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    cycle: str = Field(min_length=1, max_length=100)
    department: Optional[str] = Field(default=None, max_length=100)
    parent_id: Optional[int] = None


class KeyResultCreate(BaseModel):
    objective_id: int
    goal_id: int
    metric: str = Field(min_length=1, max_length=150)
    target: int = Field(gt=0, le=1000000000)
    actual: int = Field(default=0, ge=0, le=1000000000)


class KeyResultProgress(BaseModel):
    actual: int = Field(ge=0, le=1000000000)
    expected_updated_at: datetime


def scoped_active_goals(request: Request, db: Session):
    q = db.query(PerformanceGoal).filter(PerformanceGoal.deleted_at.is_(None))
    role = request.state.user.get("role")
    if role == "employee":
        eid = get_linked_employee_id(request, db)
        if eid is None:
            raise HTTPException(status_code=404, detail="No linked employee")
        return q.filter(PerformanceGoal.employee_id == eid)
    if role == "manager":
        return q.filter(PerformanceGoal.employee_id.in_(get_manager_scope(request, db)["allowed_employee_ids"]))
    if role not in {"admin", "hr"}:
        raise HTTPException(status_code=403, detail="Access denied")
    return q


@app.get("/goals/intelligence")
def goal_intelligence(request: Request, cycle: Optional[str] = None, db: Session = Depends(get_db),
                      employee_id: Optional[int] = None, status: Optional[str] = None,
                      priority: Optional[str] = None, search: Optional[str] = Query(default=None, max_length=200)):
    q = scoped_active_goals(request, db)
    if cycle:
        q = q.filter(PerformanceGoal.cycle == cycle)
    if employee_id is not None:
        if request.state.user.get('role') == 'manager':
            ensure_manager_employee_access(request, employee_id, db, allow_self=True)
        if request.state.user.get('role') != 'employee':
            q = q.filter(PerformanceGoal.employee_id == employee_id)
    if status and status != 'All':
        q = q.filter(PerformanceGoal.status == status)
    if priority:
        q = q.filter(PerformanceGoal.priority == priority)
    if search:
        q = q.filter(PerformanceGoal.title.ilike('%' + search.strip() + '%'))
    rows = q.all()
    departments = {}
    today = datetime.utcnow().date()
    for goal in rows:
        employee = db.get(Employee, goal.employee_id)
        name = employee.department if employee else "Unknown"
        bucket = departments.setdefault(name, {"department": name, "total": 0, "completed": 0, "progress_sum": 0, "overdue": 0, "due_soon": 0})
        bucket["total"] += 1
        bucket["completed"] += int(goal.status == "Completed")
        bucket["progress_sum"] += goal.progress
        if goal.due_date and goal.status != "Completed":
            days = (goal.due_date.date() - today).days
            bucket["overdue"] += int(days < 0)
            bucket["due_soon"] += int(0 <= days <= 7)
    for bucket in departments.values():
        bucket["average_progress"] = round(bucket.pop("progress_sum") / bucket["total"], 1)
        bucket["completion_rate"] = round(100 * bucket["completed"] / bucket["total"], 1)
    return {"departments": list(departments.values()), "scope": "authorized goals", "as_of": str(today)}


@app.get("/goals/alignment")
def goal_alignment(request: Request, cycle: Optional[str] = None, db: Session = Depends(get_db)):
    q = scoped_active_goals(request, db)
    if cycle:
        q = q.filter(PerformanceGoal.cycle == cycle)
    visible = {g.id: g for g in q.all()}
    objectives = db.query(PerformanceObjective).all()
    results = db.query(PerformanceKeyResult).filter(PerformanceKeyResult.goal_id.in_(visible.keys())).all()
    ids = {k.objective_id for k in results}
    by_id = {o.id: o for o in objectives}
    for oid in list(ids):
        parent = by_id.get(oid)
        while parent and parent.parent_id and parent.parent_id not in ids:
            ids.add(parent.parent_id)
            parent = by_id.get(parent.parent_id)
    full = request.state.user.get("role") in {"admin", "hr"}
    return {"objectives": [{"id": o.id, "title": o.title, "cycle": o.cycle, "department": o.department, "parent_id": o.parent_id} for o in objectives if (full or o.id in ids) and (not cycle or o.cycle == cycle)],
            "key_results": [{"id": k.id, "objective_id": k.objective_id, "goal_id": k.goal_id, "goal_title": visible[k.goal_id].title, "metric": k.metric, "target": k.target, "actual": k.actual, "updated_at": k.updated_at} for k in results]}


def record_performance_event(db: Session, request: Request, action: str, module: str, *, target_type: str, target_id: int, details: str | None = None):
    """Persist goal/alignment changes and their audit trail in one transaction."""
    state = getattr(request.state, "user", {}) or {}
    db.add(AuditLog(
        actor_user_id=int(state["sub"]) if state.get("sub") else None,
        actor_email=state.get("email") or "unknown", actor_role=state.get("role"),
        action=action, module=module, target_type=target_type, target_id=str(target_id),
        details=details, result="allowed",
    ))


@app.post("/goals/alignment/objectives", status_code=201)
def create_objective(data: ObjectiveCreate, request: Request, db: Session = Depends(get_db)):
    if request.state.user.get("role") not in {"admin", "hr"}:
        raise HTTPException(status_code=403, detail="Objective administration denied")
    if not data.title.strip() or not data.cycle.strip():
        raise HTTPException(status_code=400, detail="Title and cycle required")
    if data.parent_id is not None:
        parent = db.get(PerformanceObjective, data.parent_id)
        if not parent or parent.cycle != data.cycle.strip() or parent.parent_id is not None or not data.department:
            raise HTTPException(status_code=400, detail="Department objective requires a root objective in the same cycle")
    obj = PerformanceObjective(title=data.title.strip(), cycle=data.cycle.strip(), department=data.department, parent_id=data.parent_id)
    db.add(obj)
    db.flush()
    record_performance_event(db, request, "OBJECTIVE_CREATED", "Performance & Goals", target_type="PerformanceObjective", target_id=obj.id)
    db.commit()
    return {"id": obj.id, "title": obj.title}


@app.post("/goals/alignment/key-results", status_code=201)
def create_key_result(data: KeyResultCreate, request: Request, db: Session = Depends(get_db)):
    if request.state.user.get("role") not in {"admin", "hr"}:
        raise HTTPException(status_code=403, detail="Alignment administration denied")
    goal = get_goal_or_404(data.goal_id, db, lock=True)
    obj = db.get(PerformanceObjective, data.objective_id)
    emp = db.get(Employee, goal.employee_id)
    if not obj or obj.cycle != goal.cycle or (obj.department and (not emp or emp.department != obj.department)):
        raise HTTPException(status_code=400, detail="Objective must match goal cycle and department")
    if not data.metric.strip():
        raise HTTPException(status_code=400, detail="Metric required")
    if db.query(PerformanceKeyResult).filter_by(goal_id=goal.id).first():
        raise HTTPException(status_code=409, detail="Goal already aligned")
    kr = PerformanceKeyResult(**data.model_dump())
    db.add(kr)
    db.flush()
    record_performance_event(db, request, "KEY_RESULT_CREATED", "Performance & Goals", target_type="PerformanceKeyResult", target_id=kr.id)
    db.commit()
    return {"id": kr.id}


@app.patch("/goals/alignment/key-results/{key_id}")
def update_key_result(key_id: int, data: KeyResultProgress, request: Request, db: Session = Depends(get_db)):
    if request.state.user.get("role") not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Key result update denied")
    kr = db.query(PerformanceKeyResult).filter_by(id=key_id).with_for_update().first()
    if not kr:
        raise HTTPException(status_code=404, detail="Key result not found")
    goal = scoped_active_goals(request, db).filter(PerformanceGoal.id == kr.goal_id).first()
    if not goal:
        raise HTTPException(status_code=403, detail="Goal outside scope")
    if kr.updated_at != data.expected_updated_at:
        raise HTTPException(status_code=409, detail="Key result changed; refresh")
    kr.actual = data.actual
    db.flush()
    record_performance_event(db, request, "KEY_RESULT_UPDATED", "Performance & Goals", target_type="PerformanceKeyResult", target_id=kr.id)
    db.commit()
    return {"id": kr.id, "actual": kr.actual, "updated_at": kr.updated_at}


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
    db.flush()

    record_performance_event(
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
    db.commit()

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
    expected_updated_at: Optional[datetime] = Query(default=None),
):
    role = request.state.user.get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(
            status_code=403,
            detail="Only administrators, HR and managers can update goals",
        )

    goal = get_goal_or_404(goal_id, db, lock=True)
    ensure_manager_employee_access(request, goal.employee_id, db, allow_self=True)

    if expected_updated_at is not None and goal.updated_at != expected_updated_at:
        raise HTTPException(status_code=409, detail='Goal changed. Refresh before saving.')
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

    if any(updates.get(k, 0) is None for k in ("progress", "status", "priority") if k in updates):
        raise HTTPException(status_code=400, detail="Progress, status and priority cannot be null")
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

    db.flush()

    record_performance_event(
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
    db.commit()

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
    expected_updated_at: Optional[datetime] = Query(default=None),
):
    role = request.state.user.get("role")
    if role not in {"admin", "hr"}:
        raise HTTPException(
            status_code=403,
            detail="Only HR and administrators can update goal status",
        )

    goal = get_goal_or_404(goal_id, db, lock=True)
    if expected_updated_at is not None and goal.updated_at != expected_updated_at:
        raise HTTPException(status_code=409, detail='Goal changed. Refresh before saving.')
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

    db.flush()

    record_performance_event(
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
    db.commit()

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

    goal = get_goal_or_404(goal_id, db, lock=True)
    ensure_manager_employee_access(request, goal.employee_id, db, allow_self=True)

    deleted_title = goal.title
    deleted_employee_id = goal.employee_id

    goal.deleted_at = datetime.utcnow()
    db.flush()

    record_performance_event(
        db,
        request,
        "GOAL_ARCHIVED",
        "Performance & Goals",
        target_type="PerformanceGoal",
        target_id=goal_id,
        details=(
            f"Deleted goal '{deleted_title}' "
            f"for employee {deleted_employee_id}"
        ),
    )
    db.commit()

    return {
        "message": "Performance goal archived successfully",
        "goal_id": goal_id,
    }


# ============================================================
@app.post("/goals/{goal_id}/restore", response_model=PerformanceGoalResponse)
def restore_goal(goal_id: int, request: Request, db: Session = Depends(get_db)):
    if request.state.user.get("role") not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Goal restoration denied")
    goal = get_goal_or_404(goal_id, db, archived=True, lock=True)
    ensure_manager_employee_access(request, goal.employee_id, db, allow_self=True)
    goal.deleted_at = None
    db.flush()
    record_performance_event(db, request, "GOAL_RESTORED", "Performance & Goals", target_type="PerformanceGoal", target_id=goal.id)
    db.commit()
    return serialize_goal(goal, db)


# AI-GENERATED HYPER-PERSONALIZED ONBOARDING
# ============================================================

def calculate_plan_progress(plan: OnboardingPlan, db: Session) -> int:
    """Update progress within the caller's task transaction, without committing."""
    db.flush()
    tasks = db.query(OnboardingTask).filter(OnboardingTask.plan_id == plan.id).all()
    completed_count = sum(1 for task in tasks if task.is_completed)
    if not tasks or not completed_count:
        plan.progress = 0
        plan.status = "Not Started"
    elif completed_count == len(tasks):
        plan.progress = 100
        plan.status = "Completed"
    else:
        # Rounded values must never indicate completion if unfinished tasks remain.
        plan.progress = max(1, min(99, int(round(completed_count / len(tasks) * 100))))
        plan.status = "In Progress"
    return plan.progress


def lock_onboarding_task(task_id: int, db: Session):
    """Lock the parent plan before modifying any of its tasks on PostgreSQL."""
    if db.get_bind().dialect.name == "sqlite" and not db.in_transaction():
        db.execute(text("BEGIN IMMEDIATE"))
    plan_id = db.query(OnboardingTask.plan_id).filter(OnboardingTask.id == task_id).scalar()
    if plan_id is None:
        raise HTTPException(status_code=404, detail="Task not found")
    plan = db.query(OnboardingPlan).filter(OnboardingPlan.id == plan_id).with_for_update().first()
    if not plan:
        raise HTTPException(status_code=404, detail="Onboarding plan not found")
    task = db.query(OnboardingTask).filter(
        OnboardingTask.id == task_id, OnboardingTask.plan_id == plan.id
    ).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return plan, task


def record_onboarding_task_event(db: Session, request: Request, action: str, task_id: int, details: str):
    """Task changes, progress and their audit event succeed or roll back together."""
    state = getattr(request.state, "user", {}) or {}
    db.add(AuditLog(
        actor_user_id=int(state["sub"]) if state.get("sub") else None,
        actor_email=state.get("email") or "unknown", actor_role=state.get("role"),
        action=action, module="Onboarding", target_type="OnboardingTask",
        target_id=str(task_id), details=details, result="allowed",
    ))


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
    skip: int = Query(default=0, ge=0),
    limit: Optional[int] = Query(default=None, ge=1, le=500),
):
    """Retrieve onboarding plans. Employees can only view their own plan."""
    role = request.state.user.get("role")

    query = db.query(OnboardingPlan).order_by(OnboardingPlan.created_at.desc(), OnboardingPlan.id.desc())
    journey_scope = managed_scope(db, request)

    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)
        if linked_employee_id is None:
            return []
        query = query.filter(OnboardingPlan.employee_id == linked_employee_id)
    elif role == "manager":
        scope = get_manager_scope(request, db)
        allowed_ids = scope["allowed_employee_ids"]
        allowed = OnboardingPlan.employee_id.in_(allowed_ids)
        if journey_scope is not None:
            allowed = or_(allowed, OnboardingPlan.id.in_(journey_scope))
        query = query.filter(allowed)
        if employee_id is not None:
            if employee_id not in allowed_ids and not query.filter(OnboardingPlan.employee_id == employee_id).first():
                raise HTTPException(status_code=403, detail="Managers can only access onboarding plans for their team")
            query = query.filter(OnboardingPlan.employee_id == employee_id)
    elif employee_id is not None:
        query = query.filter(OnboardingPlan.employee_id == employee_id)

    if status and status != "All":
        query = query.filter(OnboardingPlan.status == status)

    plans = _apply_optional_page(visible_managed_filter(db, query, journey_scope), skip, limit).all()
    journey_metadata = managed_metadata(db, [plan.id for plan in plans], request)
    tasks_by_plan = {plan.id: [] for plan in plans}
    for ids in _id_batches(plan.id for plan in plans):
        tasks = (
            db.query(OnboardingTask)
            .filter(OnboardingTask.plan_id.in_(ids))
            .order_by(OnboardingTask.due_day.asc(), OnboardingTask.id.asc())
            .all()
        )
        for task in tasks:
            tasks_by_plan[task.plan_id].append(task)
    employees = {}
    for ids in _id_batches(plan.employee_id for plan in plans):
        for emp in db.query(Employee.id, Employee.full_name, Employee.email).filter(Employee.id.in_(ids)).all():
            employees[emp.id] = emp
    results = []
    for plan in plans:
        tasks = tasks_by_plan[plan.id]
        emp = employees.get(plan.employee_id)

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
            "journey": journey_metadata.get(plan.id),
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
    journey_scope = managed_scope(db, request)
    plan_query = visible_managed_filter(db, db.query(OnboardingPlan), journey_scope)
    if role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)
        if linked_employee_id is None:
            plans = []
        else:
            plans = plan_query.filter(OnboardingPlan.employee_id == linked_employee_id).all()
    elif role == "manager":
        scope = get_manager_scope(request, db)
        allowed_ids = scope["allowed_employee_ids"]
        allowed = OnboardingPlan.employee_id.in_(allowed_ids)
        if journey_scope is not None:
            allowed = or_(allowed, OnboardingPlan.id.in_(journey_scope))
        plans = plan_query.filter(allowed).all()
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
    plan = db.query(OnboardingPlan).filter(OnboardingPlan.employee_id == employee_id).first()
    if plan and managed(db, plan.id):
        if not explicit_read(db, account(db, request), employee_id):
            raise HTTPException(status_code=403, detail="Journey access required")
    else:
        if role == "employee":
            linked_employee_id = get_linked_employee_id(request, db)
            if linked_employee_id != employee_id:
                raise HTTPException(status_code=403, detail="You can only access your own onboarding roadmap")
        elif role == "manager":
            ensure_manager_employee_access(request, employee_id, db, allow_self=True)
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
        "journey": managed_metadata(db, [plan.id], request).get(plan.id),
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
    """Create a personalized, rule-based roadmap without replacing existing tasks."""
    role = request.state.user.get("role")
    if role not in {"admin", "hr", "manager"}:
        raise HTTPException(status_code=403, detail="Only admins, HR, and managers can generate onboarding plans")

    employee = db.query(Employee).filter(Employee.id == payload.employee_id, Employee.deleted_at.is_(None)).with_for_update().first()
    if not employee:
        raise HTTPException(status_code=404, detail="Employee not found")
    ensure_manager_employee_access(request, employee.id, db, allow_self=True)

    # Serialize plan creation for the same employee on PostgreSQL. Never reset existing history.
    if db.query(OnboardingPlan.id).filter(OnboardingPlan.employee_id == employee.id).first():
        raise HTTPException(status_code=409, detail="An onboarding plan already exists. Manage its tasks instead of replacing it.")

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

    plan = db.query(OnboardingPlan).filter(OnboardingPlan.employee_id == employee_id).with_for_update().first()
    if not plan:
        raise HTTPException(status_code=404, detail="No onboarding plan found for this employee")
    ensure_manager_employee_access(request, plan.employee_id, db, allow_self=True)
    if managed(db, plan.id):
        raise HTTPException(409, "Published journey task list is immutable")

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
    calculate_plan_progress(plan, db)
    record_onboarding_task_event(db, request, "ONBOARDING_TASK_ADDED", task.id,
                                 f"Added onboarding task #{task.id} to plan #{plan.id}")
    db.commit()
    db.refresh(task)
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
    plan, task = lock_onboarding_task(task_id, db)
    role = request.state.user.get("role")
    is_managed = task_guard(db, request, plan, task, payload)

    if not is_managed and role == "employee":
        linked_employee_id = get_linked_employee_id(request, db)
        if not plan or plan.employee_id != linked_employee_id:
            raise HTTPException(status_code=403, detail="You can only update tasks in your own onboarding plan")
    elif not is_managed and role == "manager":
        if not plan:
            raise HTTPException(status_code=404, detail="Onboarding plan not found")
        ensure_manager_employee_access(request, plan.employee_id, db, allow_self=True)

    if payload.is_completed is not None and payload.is_completed != bool(task.is_completed):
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

    calculate_plan_progress(plan, db)
    record_onboarding_task_event(db, request, "ONBOARDING_TASK_UPDATED", task.id,
                                 f"Updated task #{task.id} (Completed: {task.is_completed})")
    db.commit()
    db.refresh(task)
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

    plan, task = lock_onboarding_task(task_id, db)
    if role == "manager":
        ensure_manager_employee_access(request, plan.employee_id, db, allow_self=True)
    if managed(db, plan.id):
        raise HTTPException(409, "Published journey tasks cannot be deleted")
    db.delete(task)
    calculate_plan_progress(plan, db)
    record_onboarding_task_event(db, request, "ONBOARDING_TASK_DELETED", task_id,
                                 f"Deleted task #{task_id} from plan #{plan.id}")
    db.commit()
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

    plan = db.query(OnboardingPlan).filter(OnboardingPlan.id == plan_id).with_for_update().first()
    if not plan:
        raise HTTPException(status_code=404, detail="Onboarding plan not found")

    if managed(db, plan.id):
        raise HTTPException(409, "Published journey cannot be deleted")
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
    limit: Optional[int] = Query(default=None, ge=1, le=500),
    summary_only: bool = Query(default=False),
    include_owners: bool = Query(default=True),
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

    from friction_intelligence import enrich_finding
    all_employees = db.query(Employee).filter(Employee.deleted_at.is_(None)).all()
    if manager_allowed_ids is not None:
        employees = {e.id: e for e in all_employees if e.id in manager_allowed_ids}
    else:
        employees = {e.id: e for e in all_employees}

    # 1. Onboarding delays (incomplete tasks past valid calculated deadline)
    from models import OnboardingJourneyAssignment
    plans = db.query(OnboardingPlan).filter(~OnboardingPlan.id.in_(db.query(OnboardingJourneyAssignment.plan_id))).all()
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
        if not emp or emp.is_active is False:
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
            "_workflow_owner": plan.mentor_name or (emp.manager if emp else None),
        })

    # 2. Recruitment bottlenecks (active candidates un-updated past threshold; exclude Hired/Rejected/Withdrawn)
    if role == "hr":
        excluded_stages = {"hired", "rejected", "withdrawn"}
        for cand in db.query(Candidate).filter(Candidate.deleted_at.is_(None)).all():
            stage = (cand.stage or "").strip()
            if not stage or stage.lower() in excluded_stages:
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
                "_workflow_owner": cand.recruiter,
            })

    # 3. Performance follow-ups (incomplete goals not updated past threshold; exclude Completed/On Hold)
    excluded_goal_statuses = {"completed", "on hold"}
    for goal in db.query(PerformanceGoal).filter(PerformanceGoal.deleted_at.is_(None)).all():
        if manager_allowed_ids is not None and goal.employee_id not in manager_allowed_ids:
            continue
        g_status = (goal.status or "").strip()
        if g_status.lower() in excluded_goal_statuses or goal.progress is None or goal.progress >= 100:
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
        if not emp or not emp.is_active:
            continue
        emp_name = emp.full_name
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
            "_workflow_owner": emp.manager,
            "_overdue_days": (today - due_d).days if is_overdue else 0,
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

    history_map = {}
    if finding_ids:
        for event in db.query(AuditLog).filter(AuditLog.target_type == "PeopleFrictionAction", AuditLog.target_id.in_(finding_ids), AuditLog.action == "FRICTION_ACTION_UPDATED").order_by(AuditLog.created_at.asc(), AuditLog.id.asc()).all():
            before = parse_audit_json(event.before_data) or {}
            after = parse_audit_json(event.after_data) or {}
            history_map.setdefault(event.target_id, []).append({"at": event.created_at.isoformat() + "Z", "before_status": before.get("status"), "status": after.get("status"), "owner_changed": before.get("owner") != after.get("owner")})
    task_ids = [f["source_record_id"] for f in findings if f["category"] == "onboarding_delay"]
    dependency_counts = {}
    if task_ids:
        links = db.query(FrictionTaskDependency).filter(FrictionTaskDependency.prerequisite_id.in_(task_ids)).all()
        linked_ids = {task_id for link in links for task_id in (link.prerequisite_id, link.dependent_id)}
        linked_tasks = {task.id: task for task in db.query(OnboardingTask).filter(OnboardingTask.id.in_(linked_ids)).all()} if linked_ids else {}
        for link in links:
            dependent = linked_tasks.get(link.dependent_id)
            prerequisite = linked_tasks.get(link.prerequisite_id)
            if dependent and prerequisite and dependent.plan_id == prerequisite.plan_id:
                dependency_counts.setdefault(link.prerequisite_id, 0)
                if not dependent.is_completed:
                    dependency_counts[link.prerequisite_id] += 1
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

        threshold = {"onboarding_delay": 7, "recruitment_bottleneck": recruitment_stale_days, "performance_followup": goal_stale_days}[f["category"]]
        enrich_finding(f, threshold=threshold, workflow_owner=f.pop("_workflow_owner", None), overdue_days=f.pop("_overdue_days", 0), history=history_map.get(f["id"], []), dependency_count=dependency_counts.get(f["source_record_id"]) if f["category"] == "onboarding_delay" else None)

    available_owners: list[dict] = []
    if include_owners is not False:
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

    findings.sort(key=lambda item: (item["action"]["status"] == "resolved", -(item["priority"]["score"] or 0), -item["elapsed_days"], item["id"]))

    active_findings = [f for f in findings if f["action"]["status"] != "resolved"]
    summary = {
        "total_findings": len(findings),
        "active_findings": len(active_findings),
        "critical_findings": sum(1 for f in active_findings if f["priority"]["level"] == "Critical"),
        "high_priority": sum(1 for f in active_findings if f["priority"]["level"] == "High"),
        "needs_review": sum(1 for f in active_findings if f["priority"]["level"] in {"Medium", "Low", "Unknown"}),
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
        "findings": [] if summary_only is True else (findings[:limit] if isinstance(limit, int) else findings),
    }


@app.get("/people-friction/workspace")
def get_friction_workspace(request: Request, db: Session = Depends(get_db)):
    """Unified read model; keep distinct source identities and existing write contracts."""
    from friction_router import list_friction_signals
    radar = get_people_friction(request=request, recruitment_stale_days=14, goal_stale_days=30, db=db)
    role = getattr(request.state, "user", {}).get("role")
    manual = list_friction_signals(request=request, db=db) if role == "hr" else []
    status_map = {"Open": "open", "Investigating": "in_progress", "Actioned": "in_progress", "Resolved": "resolved"}
    return {
        "generated_at": radar["generated_at"],
        "detected": [{"key": "detected:" + row["id"], "source": "detected", "id": row["id"], "title": row["title"], "department": row.get("department"), "status": row["action"]["status"], "priority": row.get("priority")} for row in radar["findings"]],
        "manual": [{"key": "manual:" + str(row["id"]), "source": "manual", "id": row["id"], "title": row["title"], "department": row["department"], "status": status_map.get(row["status"], "unknown"), "native_status": row["status"], "severity": row["severity"], "resolution_note": row["resolution_note"]} for row in manual],
        "policy": "Sources remain distinct; manual transitions use v2 and detected actions use the existing action API. No inferred cross-source deduplication."
    }


@app.get("/people-friction/action-centre")
def get_action_centre(request: Request, recruitment_stale_days: int = Query(default=14, ge=1, le=180), goal_stale_days: int = Query(default=30, ge=1, le=365), db: Session = Depends(get_db)):
    from hr_automation import build_action_centre
    # Reuse the same authenticated detector and manager scoping; never read an unscoped action list.
    radar = get_people_friction(request=request, recruitment_stale_days=recruitment_stale_days, goal_stale_days=goal_stale_days, db=db)
    result = build_action_centre(radar["findings"])
    result["generated_at"] = radar["generated_at"]
    result["thresholds"] = radar["thresholds"]
    return result


@app.get("/people-friction/impact")
def get_business_impact(request: Request, days: int = Query(default=30, ge=7, le=90), db: Session = Depends(get_db)):
    from business_impact import build_impact
    radar = get_people_friction(request=request, recruitment_stale_days=14, goal_stale_days=30, db=db)
    return build_impact(radar["findings"], days=days)


class TaskDependencyInput(BaseModel):
    prerequisite_id: int = Field(gt=0)
    dependent_id: int = Field(gt=0)


@app.get("/people-friction/dependencies/{prerequisite_id}")
def list_task_dependencies(prerequisite_id: int, request: Request, db: Session = Depends(get_db)):
    if getattr(request.state, "user", {}).get("role") != "hr":
        raise HTTPException(status_code=403, detail="HR access required")
    task = db.get(OnboardingTask, prerequisite_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if managed(db, task.plan_id):
        raise HTTPException(409, "Managed journey dependencies are fixed by the published template")
    candidates = db.query(OnboardingTask).filter(OnboardingTask.plan_id == task.plan_id, OnboardingTask.id != task.id).order_by(OnboardingTask.id).all()
    linked = {row.dependent_id for row in db.query(FrictionTaskDependency).filter_by(prerequisite_id=task.id).all()}
    return {"prerequisite_id": task.id, "tasks": [{"id": row.id, "title": row.title, "completed": row.is_completed, "linked": row.id in linked} for row in candidates]}


def begin_dependency_write(db: Session):
    # Serialize graph changes, including concurrent attempts to create a cycle.
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(77110460)"))
    elif db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    else:
        raise HTTPException(503, "Unsupported dependency write database")


def commit_dependency_write(db: Session, request: Request, action: str, a: int, b: int):
    actor = request.state.user
    db.add(AuditLog(actor_user_id=int(actor["sub"]), actor_email=actor.get("email") or "unknown",
                    actor_role=actor.get("role"), action=action, module="Friction Radar",
                    target_type="FrictionTaskDependency", target_id=f"{a}:{b}",
                    result="allowed", details="HR confirmed onboarding dependency change"))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Dependency changed; refresh before retrying")
    except Exception:
        db.rollback()
        raise


@app.put("/people-friction/dependencies")
def confirm_task_dependency(payload: TaskDependencyInput, request: Request, db: Session = Depends(get_db)):
    if getattr(request.state, "user", {}).get("role") != "hr":
        raise HTTPException(status_code=403, detail="HR access required")
    begin_dependency_write(db)
    a, b = payload.prerequisite_id, payload.dependent_id
    first, second = db.get(OnboardingTask, a), db.get(OnboardingTask, b)
    if not first or not second:
        raise HTTPException(status_code=404, detail="Task not found")
    if a == b or first.plan_id != second.plan_id:
        raise HTTPException(status_code=422, detail="Dependencies must link distinct tasks in the same plan")
    if managed(db, first.plan_id):
        raise HTTPException(409, "Managed journey dependencies are fixed by the published template")
    task_ids = db.query(OnboardingTask.id).filter(OnboardingTask.plan_id == first.plan_id)
    edges = db.query(FrictionTaskDependency).filter(FrictionTaskDependency.prerequisite_id.in_(task_ids)).all()
    graph = {}
    for edge in edges:
        graph.setdefault(edge.prerequisite_id, set()).add(edge.dependent_id)
    pending, seen = [b], set()
    while pending:
        node = pending.pop()
        if node == a:
            raise HTTPException(status_code=409, detail="Circular dependency")
        if node not in seen:
            seen.add(node)
            pending.extend(graph.get(node, ()))
    if b not in graph.get(a, set()):
        db.add(FrictionTaskDependency(prerequisite_id=a, dependent_id=b))
        commit_dependency_write(db, request, "FRICTION_DEPENDENCY_CONFIRMED", a, b)
    return {"prerequisite_id": a, "dependent_id": b, "confirmed": True}


@app.delete("/people-friction/dependencies/{prerequisite_id}/{dependent_id}")
def remove_task_dependency(prerequisite_id: int, dependent_id: int, request: Request, db: Session = Depends(get_db)):
    if getattr(request.state, "user", {}).get("role") != "hr":
        raise HTTPException(status_code=403, detail="HR access required")
    begin_dependency_write(db)
    first = db.get(OnboardingTask, prerequisite_id)
    second = db.get(OnboardingTask, dependent_id)
    if (first and managed(db, first.plan_id)) or (second and managed(db, second.plan_id)):
        raise HTTPException(409, "Managed journey dependencies are fixed by the published template")
    removed = db.query(FrictionTaskDependency).filter_by(prerequisite_id=prerequisite_id, dependent_id=dependent_id).delete()
    if removed:
        commit_dependency_write(db, request, "FRICTION_DEPENDENCY_REMOVED", prerequisite_id, dependent_id)
    return {"removed": bool(removed)}


VALID_FRICTION_STATUSES = {"open", "in_progress", "resolved"}


class FrictionActionUpsert(BaseModel):
    status: str = "open"
    owner: str | None = None
    due_date: str | None = None
    notes: str | None = None
    expected_updated_at: str | None = Field(default=None, max_length=40)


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
        if not task or managed(db, task.plan_id):
            return False
        plan = db.query(OnboardingPlan).filter(OnboardingPlan.id == task.plan_id).first()
        return bool(plan and plan.employee_id in direct_report_ids)
    if kind == "performance_goal":
        goal = db.query(PerformanceGoal).filter(PerformanceGoal.id == rec_id, PerformanceGoal.deleted_at.is_(None)).first()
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

    from models import OnboardingJourneyTask
    managed_keys = {f"onboarding_task:{x[0]}" for x in db.query(OnboardingJourneyTask.task_id).all()}
    rows = db.query(PeopleFrictionAction).order_by(PeopleFrictionAction.updated_at.desc()).all()
    rows = [row for row in rows if row.finding_id not in managed_keys]
    if role != "hr":
        rows = [r for r in rows if not r.finding_id.startswith("candidate_stage:")]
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

    kind, separator, raw_id = clean_finding_id.partition(":")
    if not separator or kind not in {"candidate_stage", "onboarding_task", "performance_goal"} or not raw_id.isascii() or not raw_id.isdecimal() or len(raw_id) > 10:
        raise HTTPException(status_code=400, detail="Invalid finding_id")
    record_id = int(raw_id)
    if not 0 < record_id <= 2147483647 or str(record_id) != raw_id:
        raise HTTPException(status_code=400, detail="Invalid finding_id")
    if kind == "candidate_stage" and role != "hr":
        raise HTTPException(status_code=403, detail="HR recruitment access required")

    # SQLite needs a write transaction before checking the current action. PostgreSQL
    # serializes updates and first creation on the source record lock below.
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    if role == "manager":
        direct_ids = get_manager_scope(request, db)["direct_report_ids"]
        if not _manager_owns_friction_finding(clean_finding_id, direct_ids, db):
            raise HTTPException(
                status_code=403,
                detail="Managers can only update friction actions for their direct reports",
            )

    source_model = {"candidate_stage": Candidate, "onboarding_task": OnboardingTask, "performance_goal": PerformanceGoal}[kind]
    source_query = db.query(source_model).filter(source_model.id == record_id)
    if hasattr(source_model, "deleted_at"):
        source_query = source_query.filter(source_model.deleted_at.is_(None))
    source = source_query.with_for_update().first()
    if source is None:
        raise HTTPException(status_code=404, detail="Source record not found")
    if kind == "onboarding_task" and managed(db, source.plan_id):
        raise HTTPException(409, "Managed journeys use onboarding task ownership and prerequisites")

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
    if clean_owner and len(clean_owner) > 150:
        raise HTTPException(status_code=422, detail="Owner is too long")
    actor = user.get("email") or user.get("username") or user.get("sub") or role

    row = (
        db.query(PeopleFrictionAction)
        .filter(PeopleFrictionAction.finding_id == clean_finding_id)
        .with_for_update().first()
    )
    if "expected_updated_at" in payload.model_fields_set:
        current_version = (row.updated_at.isoformat() + "Z") if row and row.updated_at else None
        if payload.expected_updated_at != current_version:
            raise HTTPException(409, "Action changed; refresh and review the current record")
    now_dt = datetime.utcnow()
    before = {"status": row.status, "owner": row.owner} if row else {"status": "open", "owner": None}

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

    db.add(AuditLog(actor_email=str(actor), actor_role=role, action="FRICTION_ACTION_UPDATED", module="Friction Radar", target_type="PeopleFrictionAction", target_id=clean_finding_id, before_data=serialize_audit_json(before), after_data=serialize_audit_json({"status": normalized_status, "owner": clean_owner}), result="allowed"))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Action record conflict; refresh before retrying")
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

@app.get("/metrics/performance")
def get_performance_metrics(request: Request):
    ensure_admin_request(request)
    snapshot = performance_monitor.snapshot()
    snapshot["database_pool"] = _database_pool_snapshot()
    return JSONResponse(content=snapshot, headers={"Cache-Control": "no-store"})


@app.get("/health")
def health():
    return {
        "status": "healthy",
        "service": "HumaveliOS",
    }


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
        EmployeeResponse.model_validate(emp).model_dump()
        for emp in sorted(direct_reports, key=lambda e: e.full_name.lower())
    ]

    return {
        "manager_profile": EmployeeResponse.model_validate(own_emp).model_dump() if own_emp else None,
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

    return employees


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
    skip: int = Query(default=0, ge=0),
    limit: Optional[int] = Query(default=None, ge=1, le=500),
):
    query = db.query(Employee).filter(Employee.deleted_at.is_(None))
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

    return _apply_optional_page(query.order_by(Employee.id), skip, limit).all()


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
        after={"employee_id": employee.employee_id},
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
def lifecycle_summary(request: Request, db: Session = Depends(get_db)):
    query = db.query(Employee).filter(Employee.deleted_at.is_(None))
    if request.state.user["role"] == "manager":
        query = query.filter(Employee.id.in_(get_manager_scope(request, db)["direct_report_ids"]))
    return _scoped_lifecycle_summary(db, query.order_by(Employee.id).all())


def _lifecycle_records(db: Session, employees):
    records = []
    for ids in _id_batches(employee.id for employee in employees):
        records.extend(db.query(EmployeeLifecycle).filter(EmployeeLifecycle.employee_id.in_(ids)).all())
    return records


def _scoped_lifecycle_summary(db: Session, employees, records=None):
    if records is None:
        records = _lifecycle_records(db, employees)
    record_by_employee = {record.employee_id: record for record in records}
    today = datetime.now(timezone.utc).date()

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
    future_exit_records = 0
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
                exit_date = record.exit_date.date() if isinstance(record.exit_date, datetime) else record.exit_date
                if exit_date > today:
                    future_exit_records += 1
                    continue
                recorded_exits += 1
                days_ago = (today - exit_date).days
                if 0 <= days_ago <= 90:
                    recent_exits_90_days += 1
                joining_date = employee.date_of_joining.date() if isinstance(employee.date_of_joining, datetime) else employee.date_of_joining
                if joining_date and joining_date <= exit_date:
                    tenure_months = (exit_date.year - joining_date.year) * 12 + (exit_date.month - joining_date.month)
                    if exit_date.day < joining_date.day:
                        tenure_months -= 1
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
        "future_exit_records": future_exit_records,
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
    archived: bool = Query(default=False),
    department: Optional[str] = Query(default=None),
    role: Optional[str] = Query(default=None),
    source: Optional[str] = Query(default=None),
    recruiter: Optional[str] = Query(default=None),
    interview_window: Optional[Literal['all', 'today', 'upcoming', 'past', 'unscheduled']] = Query(default=None),
    last_update_days: Optional[int] = Query(default=None, ge=1, le=180),
    db: Session = Depends(get_db),
):
    query = db.query(Candidate).filter(Candidate.deleted_at.is_not(None) if archived else Candidate.deleted_at.is_(None))

    if last_update_days is not None:
        if archived or interview_window is not None:
            raise HTTPException(status_code=400, detail="Follow-up review applies only to active pipeline records outside the interview agenda")
        cutoff = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=last_update_days)
        query = query.filter(Candidate.stage.in_(("Applied", "Screening", "Interview", "Offer")), Candidate.updated_at <= cutoff)

    if interview_window is not None:
        if archived or stage not in (None, "All", "Interview"):
            raise HTTPException(status_code=400, detail="Interview agenda applies only to active Interview-stage candidates")
        query = query.filter(Candidate.stage == "Interview")
        today = datetime.combine(datetime.now(timezone.utc).date(), datetime.min.time())
        if interview_window == "today":
            query = query.filter(Candidate.interview_date >= today, Candidate.interview_date < today + timedelta(days=1))
        elif interview_window == "upcoming":
            query = query.filter(Candidate.interview_date >= today)
        elif interview_window == "past":
            query = query.filter(Candidate.interview_date < today)
        elif interview_window == "unscheduled":
            query = query.filter(Candidate.interview_date.is_(None))

    if stage and stage != "All":
        query = query.filter(Candidate.stage == stage)

    for column, value in ((Candidate.department, department), (Candidate.role, role), (Candidate.source, source), (Candidate.recruiter, recruiter)):
        if value and value.strip():
            query = query.filter(column.ilike(value.strip()))

    if search:
        pattern = f"%{search}%"
        query = query.filter(
            (Candidate.candidate_id.ilike(pattern))
            | (Candidate.full_name.ilike(pattern))
            | (Candidate.email.ilike(pattern))
            | (Candidate.role.ilike(pattern))
            | (Candidate.department.ilike(pattern))
            | (Candidate.source.ilike(pattern))
            | (Candidate.recruiter.ilike(pattern))
        )

    if interview_window is not None:
        return query.order_by(Candidate.interview_date.asc().nulls_last(), Candidate.id.asc()).offset(skip).limit(limit).all()
    if last_update_days is not None:
        return query.order_by(Candidate.updated_at.asc(), Candidate.id.asc()).offset(skip).limit(limit).all()
    return query.order_by(Candidate.id.desc()).offset(skip).limit(limit).all()


def commit_candidate_write(db, request, action, candidate=None, details=None):
    """Persist candidate changes and their audit event atomically, without candidate PII."""
    actor = request.state.user
    try:
        db.flush()
        db.add(AuditLog(actor_user_id=int(actor["sub"]), actor_email=actor.get("email") or "unknown",
                        actor_role=actor.get("role"), result="allowed", action=action,
                        module="Recruitment", target_type="Candidate",
                        target_id=str(candidate.id) if candidate is not None else None, details=details))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Candidate or audit record conflict; refresh before retrying")
    except Exception:
        db.rollback()
        raise
    if candidate is not None:
        db.refresh(candidate)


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
    commit_candidate_write(db, request, "CANDIDATE_CREATED", candidate, "Created candidate")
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

    commit_candidate_write(db, request, "CANDIDATES_IMPORTED",
                           details=f"Imported {len(imported)} candidate(s); {len(errors)} failed")
    for candidate in imported:
        db.refresh(candidate)

    return {
        "imported": len(imported),
        "failed": len(errors),
        "errors": errors[:100],
        "candidates": imported,
    }


@app.put("/candidates/{candidate_id}", response_model=CandidateResponse)
def update_candidate(candidate_id: int, candidate_data: CandidateCreate, request: Request, db: Session = Depends(get_db), expected_updated_at: Optional[datetime] = Query(default=None)):
    candidate = db.query(Candidate).filter(Candidate.id == candidate_id, Candidate.deleted_at.is_(None)).with_for_update().first()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")

    if expected_updated_at is not None and candidate.updated_at != expected_updated_at:
        raise HTTPException(status_code=409, detail="Candidate changed; reopen the profile before editing")
    if not all(value.strip() for value in (candidate_data.candidate_id, candidate_data.full_name, candidate_data.role, candidate_data.department)):
        raise HTTPException(status_code=400, detail="Candidate ID, name, role and department are required")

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
    commit_candidate_write(db, request, "CANDIDATE_UPDATED", candidate, "Updated candidate profile")
    return candidate


@app.delete("/candidates/{candidate_id}")
def delete_candidate(candidate_id: int, request: Request, db: Session = Depends(get_db), expected_updated_at: Optional[datetime] = Query(default=None)):
    candidate = db.query(Candidate).filter(Candidate.id == candidate_id, Candidate.deleted_at.is_(None)).with_for_update().first()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")
    if expected_updated_at is not None and candidate.updated_at != expected_updated_at:
        raise HTTPException(status_code=409, detail="Candidate changed; reopen the profile before editing")
    candidate.deleted_at = datetime.utcnow()
    commit_candidate_write(db, request, "CANDIDATE_ARCHIVED", candidate, "Archived candidate")
    return {"message": "Candidate archived successfully"}


@app.post("/candidates/{candidate_id}/restore", response_model=CandidateResponse)
def restore_candidate(candidate_id: int, request: Request, db: Session = Depends(get_db), expected_updated_at: Optional[datetime] = Query(default=None)):
    candidate = db.query(Candidate).filter(Candidate.id == candidate_id, Candidate.deleted_at.is_not(None)).with_for_update().first()
    if not candidate:
        raise HTTPException(status_code=404, detail="Archived candidate not found")
    if expected_updated_at is not None and candidate.updated_at != expected_updated_at:
        raise HTTPException(status_code=409, detail="Candidate changed; reopen the profile before editing")
    candidate.deleted_at = None
    commit_candidate_write(db, request, "CANDIDATE_RESTORED", candidate, "Restored candidate")
    return candidate


@app.patch("/candidates/{candidate_id}/stage", response_model=CandidateResponse)
def update_candidate_stage(candidate_id: int, request: Request, stage: str = Query(...), db: Session = Depends(get_db), expected_updated_at: Optional[datetime] = Query(default=None)):
    if stage not in RECRUITMENT_STAGES:
        raise HTTPException(status_code=400, detail="Invalid recruitment stage")
    candidate = db.query(Candidate).filter(Candidate.id == candidate_id, Candidate.deleted_at.is_(None)).with_for_update().first()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")
    if expected_updated_at is not None and candidate.updated_at != expected_updated_at:
        raise HTTPException(status_code=409, detail="Candidate changed; reopen the profile before editing")
    if stage == "Hired" and not candidate.hired_date and candidate.applied_date.date() > date.today():
        raise HTTPException(status_code=400, detail="Hired date cannot be before applied date")
    previous = candidate.stage
    candidate.stage = stage
    if stage == "Hired" and not candidate.hired_date:
        candidate.hired_date = datetime.utcnow()
    commit_candidate_write(db, request, "CANDIDATE_STAGE_UPDATED", candidate, f"Stage changed from {previous} to {stage}")
    return candidate


@app.get("/recruitment/summary")
def recruitment_summary(db: Session = Depends(get_db)):
    candidates = db.query(Candidate.stage, Candidate.source, Candidate.department,
        Candidate.applied_date, Candidate.hired_date).filter(Candidate.deleted_at.is_(None)).order_by(Candidate.id).all()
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
    request: Request,
    db: Session = Depends(get_db),
):
    """Return workforce KPIs and actionable analytics derived from employee data."""
    query = db.query(Employee).filter(Employee.deleted_at.is_(None))
    if request.state.user["role"] == "manager":
        query = query.filter(Employee.id.in_(get_manager_scope(request, db)["direct_report_ids"]))
    employees = query.order_by(Employee.id).all()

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

    today = datetime.now(timezone.utc).date()
    lifecycle_records = _lifecycle_records(db, employees)
    lifecycle_by_employee = {record.employee_id: record for record in lifecycle_records}
    tenure_months: list[float] = []
    future_joiners = 0
    planning_active_headcount = 0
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
        if employee.is_active and joining_date and joining_date <= today:
            lifecycle = lifecycle_by_employee.get(employee.id)
            if not lifecycle or lifecycle.lifecycle_status != 'Exited':
                planning_active_headcount += 1
        if joining_date and joining_date > today:
            future_joiners += 1
        elif joining_date:
            record = lifecycle_by_employee.get(employee.id)
            end_date = None
            if record and record.lifecycle_status == 'Exited':
                end_date = record.exit_date.date() if isinstance(record.exit_date, datetime) else record.exit_date
            elif employee.is_active:
                end_date = today
            if end_date and joining_date <= end_date <= today:
                tenure_months.append((end_date - joining_date).days / 30.44)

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
        if not joining_date or joining_date > today:
            continue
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
    for months in tenure_months:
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
                "message": f"The average recorded tenure is {average_tenure_months} months across {len(tenure_months)} records with valid joining and current or exit dates.",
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
        "tenure_sample_count": len(tenure_months),
        "tenure_excluded_count": total_employees - len(tenure_months),
        "future_joiners": future_joiners,
        "planning_active_headcount": planning_active_headcount,
        "planning_active_exclusions": active_employees - planning_active_headcount,
        "tenure_basis": "Active records through today and completed exits through their recorded exit dates; future starts and unverifiable tenure excluded.",
        "recent_joiners_90_days": recent_joiners_90_days,
        "monthly_hiring_trend": monthly_hiring_trend,
        "tenure_distribution": tenure_distribution,
        "department_breakdown": dict(sorted(department_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "employment_type_breakdown": dict(sorted(employment_type_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "location_breakdown": dict(sorted(location_breakdown.items(), key=lambda item: item[1], reverse=True)),
        "performance_distribution": performance_distribution,
        "data_quality": missing_fields,
        "insights": insights,
        "recruitment": None if request.state.user["role"] == "manager" else recruitment_summary(db),
        "lifecycle": _scoped_lifecycle_summary(db, employees, lifecycle_records),
    }
