"""Versioned HCM identity boundary and read-only security attention.

No authorization mutation, automatic enforcement, external inference, or raw
security telemetry is exposed by these endpoints.
"""
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import and_, func, or_
from sqlalchemy.orm import Session
from database import get_db
from models import AuditLog, Employee, Permission, Role, RolePermission, User, UserEmployeeLink, UserSession
from read_snapshot import begin_consistent_read
from security import extract_request_token, verify_session_token

router = APIRouter(prefix="/hcm-core/v1", tags=["HCM Core"])
ROLES = frozenset({"admin", "hr", "manager", "employee"})


def identity(db, request):
    """Revalidate the credential inside the same read snapshot as the data."""
    begin_consistent_read(db)
    verified = verify_session_token(db, extract_request_token(request) or "", touch=False)
    if not verified:
        raise HTTPException(401, "Authentication required")
    user, session = verified
    if user.role not in ROLES:
        raise HTTPException(403, "Workspace role unavailable")
    return user, session


def active_profile(db, user_id):
    # Explicit canonical link only. Never infer a module principal from email
    # or mutable manager names; legacy modules retain their existing behavior.
    return (db.query(Employee.id).join(UserEmployeeLink, UserEmployeeLink.employee_id == Employee.id)
            .filter(UserEmployeeLink.user_id == user_id, Employee.deleted_at.is_(None),
                    Employee.is_active.is_(True)).scalar())


def permission_present(db, role, permission):
    # Read-only lookup: unlike legacy seed-on-read paths this never writes.
    return db.query(RolePermission.id).join(Role, Role.id == RolePermission.role_id).join(
        Permission, Permission.id == RolePermission.permission_id).filter(
            Role.key == role, Permission.key == permission).first() is not None


def utc(value):
    return value.replace(tzinfo=timezone.utc).isoformat()


@router.get("/context")
def context(request: Request, response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    user, session = identity(db, request)
    employee_id = active_profile(db, user.id)
    return {"schema_version": "1.0", "scope": "deployment_workspace",
            "principal": {"user_id": user.id, "role": user.role,
                          "employee_id": employee_id, "employee_link": "active" if employee_id else "unavailable"},
            "session": {"expires_at": utc(session.expires_at)},
            "authorization": "server_evaluated_per_operation"}


def identity_health(db, now):
    """Bounded output, database-side grouped counts, no raw IP/UA/identifiers."""
    active = and_(User.deleted_at.is_(None), User.is_active.is_(True))
    sessions = and_(UserSession.revoked_at.is_(None), UserSession.expires_at > now,
                    UserSession.created_at <= now)
    def count(query):
        return query.scalar() or 0
    live = count(db.query(func.count(UserSession.id)).join(User).filter(active, sessions))
    unusable = count(db.query(func.count(UserSession.id)).join(User).filter(
        sessions, or_(User.deleted_at.is_not(None), User.is_active.is_(False))))
    multiple = (db.query(UserSession.user_id).join(User).filter(active, sessions)
                .group_by(UserSession.user_id).having(func.count(UserSession.id) >= 4).subquery())
    privileged = (db.query(UserSession.user_id).join(User).filter(active, sessions, User.role == "admin")
                  .group_by(UserSession.user_id).having(func.count(UserSession.id) >= 3).subquery())
    # Count identifier clusters, not confirmed accounts. Login identifiers are
    # untrusted and can be spoofed; never expose them or infer compromise.
    failed = (db.query(AuditLog.actor_email).filter(AuditLog.action == "LOGIN_FAILED",
              AuditLog.result == "denied", AuditLog.created_at >= now - timedelta(hours=24),
              AuditLog.created_at <= now).group_by(AuditLog.actor_email)
              .having(func.count(AuditLog.id) >= 5).subquery())
    failed_total = count(db.query(func.count(AuditLog.id)).filter(AuditLog.action == "LOGIN_FAILED",
                        AuditLog.result == "denied", AuditLog.created_at >= now - timedelta(hours=24),
                        AuditLog.created_at <= now))
    linked = db.query(UserEmployeeLink.user_id).join(Employee).filter(
        Employee.deleted_at.is_(None), Employee.is_active.is_(True))
    missing = count(db.query(func.count(User.id)).filter(active, User.role.in_(("employee", "manager")),
                                                         ~User.id.in_(linked)))
    signals = [
        {"code": "inactive_account_session_rows", "count": unusable, "severity": "review"},
        {"code": "privileged_concurrent_sessions", "count": count(db.query(func.count()).select_from(privileged)), "severity": "review"},
        {"code": "repeated_failed_identifiers", "count": count(db.query(func.count()).select_from(failed)), "severity": "review"},
        {"code": "multiple_concurrent_sessions", "count": count(db.query(func.count()).select_from(multiple)), "severity": "attention"},
        {"code": "missing_active_employee_link", "count": missing, "severity": "attention"},
    ]
    return {"schema_version": "1.0", "as_of": utc(now), "mode": "rules_v1",
            "active_accounts": count(db.query(func.count(User.id)).filter(active)),
            "unexpired_sessions": live, "failed_logins_24h": failed_total,
            "signals": signals, "automatic_actions": False}


@router.get("/identity/health")
def health(request: Request, response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    user, _ = identity(db, request)
    if user.role != "admin" or not permission_present(db, user.role, "audit.read.all"):
        raise HTTPException(403, "Security audit capability required")
    return identity_health(db, datetime.now(timezone.utc).replace(tzinfo=None))
