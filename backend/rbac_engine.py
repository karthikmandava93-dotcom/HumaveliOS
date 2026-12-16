from dataclasses import dataclass
from datetime import datetime
import base64
import hashlib
import hmac
import struct
import time
from typing import Any, Optional

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from models import (
    Employee,
    EmployeeChangeEvent,
    FieldPolicy,
    Notification,
    Permission,
    Role,
    RolePermission,
    User,
    UserEmployeeLink,
)

PORTAL_ROLE_MAP: dict[str, set[str]] = {
    "employee": {"employee"},
    "hr": {"hr"},
    "admin": {"admin"},
    "workspace": {"admin", "hr", "manager", "employee"},
}

PORTAL_HOME_MAP: dict[str, str] = {
    "employee": "/portal/employee",
    "hr": "/portal/hr",
    "admin": "/portal/admin",
}

DEFAULT_PERMISSIONS: list[tuple[str, str]] = [
    ("profile.read.own", "View own employee profile"),
    ("profile.write.own_limited", "Edit own limited contact fields"),
    ("profile.read.reports", "View direct reports basic profile"),
    ("profile.read.all", "View all employee profiles"),
    ("profile.write.hr", "Create/edit/archive employee records as HR"),
    ("profile.read.directory_admin", "View directory basics as Admin"),
    ("compensation.read.own", "View own compensation"),
    ("compensation.read.hr", "View all compensation as HR"),
    ("goals.read.own", "View own goals"),
    ("goals.write.own_progress", "Update own goal progress/status"),
    ("goals.manage.reports", "Create/update/approve direct reports goals"),
    ("goals.manage.hr", "Manage all goals as HR"),
    ("onboarding.read.own", "View own onboarding plan and tasks"),
    ("onboarding.write.own_task", "Update own onboarding task completion"),
    ("onboarding.manage.reports", "Manage direct reports onboarding"),
    ("onboarding.manage.hr", "Create/edit/approve onboarding plans as HR"),
    ("friction.read.reports", "View Friction Radar signals for direct reports"),
    ("friction.manage.hr", "Manage Friction Radar findings as HR"),
    ("recruitment.manage.reports", "View open roles/candidates for own team"),
    ("recruitment.manage.hr", "Manage recruitment & ATS as HR"),
    ("lifecycle.read.reports", "View direct reports lifecycle"),
    ("lifecycle.manage.hr", "Manage lifecycle & exits as HR"),
    ("analytics.read.team", "View team analytics"),
    ("analytics.read.hr", "View full workforce analytics as HR"),
    ("analytics.read.admin_agg", "View aggregated non-person metrics as Admin"),
    ("feed.read.own", "View own employee-visible change feed"),
    ("correction.create.own", "Submit data correction requests for own record"),
    ("correction.manage.hr", "Review and decide employee correction requests"),
    ("users.manage.hr_basic", "Invite Employee and Manager accounts as HR"),
    ("users.manage.admin", "Manage all users, roles, and security settings as Admin"),
    ("audit.read.hr_scoped", "View HR activity audit log"),
    ("audit.read.all", "View full read-only audit log as Admin"),
]

ROLE_PERMISSION_GRANTS: dict[str, set[str]] = {
    "employee": {
        "profile.read.own",
        "profile.write.own_limited",
        "compensation.read.own",
        "goals.read.own",
        "goals.write.own_progress",
        "onboarding.read.own",
        "onboarding.write.own_task",
        "feed.read.own",
        "correction.create.own",
    },
    "manager": {
        "profile.read.own",
        "profile.write.own_limited",
        "profile.read.reports",
        "goals.read.own",
        "goals.write.own_progress",
        "goals.manage.reports",
        "onboarding.read.own",
        "onboarding.write.own_task",
        "onboarding.manage.reports",
        "friction.read.reports",
        "recruitment.manage.reports",
        "lifecycle.read.reports",
        "analytics.read.team",
        "feed.read.own",
        "correction.create.own",
    },
    "hr": {
        "profile.read.own",
        "profile.write.own_limited",
        "profile.read.reports",
        "profile.read.all",
        "profile.write.hr",
        "compensation.read.own",
        "compensation.read.hr",
        "goals.read.own",
        "goals.write.own_progress",
        "goals.manage.reports",
        "goals.manage.hr",
        "onboarding.read.own",
        "onboarding.write.own_task",
        "onboarding.manage.reports",
        "onboarding.manage.hr",
        "friction.read.reports",
        "friction.manage.hr",
        "recruitment.manage.reports",
        "recruitment.manage.hr",
        "lifecycle.read.reports",
        "lifecycle.manage.hr",
        "analytics.read.team",
        "analytics.read.hr",
        "feed.read.own",
        "correction.create.own",
        "correction.manage.hr",
        "users.manage.hr_basic",
        "audit.read.hr_scoped",
    },
    "admin": {
        "profile.read.own",
        "profile.write.own_limited",
        "profile.read.directory_admin",
        "analytics.read.admin_agg",
        "feed.read.own",
        "correction.create.own",
        "users.manage.admin",
        "audit.read.all",
    },
}

# field_key -> (employee_visible, employee_editable, requires_approval)
DEFAULT_FIELD_POLICIES: list[tuple[str, bool, bool, bool]] = [
    ("phone", True, True, True),
    ("location", True, True, True),
    ("department", True, False, True),
    ("designation", True, False, True),
    ("employment_type", True, False, True),
    ("manager", True, False, True),
    ("status", True, False, False),
    ("performance_score", False, False, False),
    ("exit_notes", False, False, False),
    ("internal_notes", False, False, False),
]


@dataclass(frozen=True)
class AuthPrincipal:
    user_id: int
    email: str
    role: str
    session_id: Optional[str]
    linked_employee_id: Optional[int]
    linked_employee_name: Optional[str]


def ensure_rbac_seeds(db: Session) -> None:
    """Idempotently seed roles, permissions, role_permissions, and default field_policies."""
    role_rows: dict[str, Role] = {}
    for key, label in [
        ("admin", "Admin"),
        ("hr", "HR"),
        ("manager", "Manager"),
        ("employee", "Employee"),
    ]:
        row = db.query(Role).filter(Role.key == key).first()
        if not row:
            row = Role(key=key, label=label)
            db.add(row)
            db.flush()
        elif row.label != label:
            row.label = label
        role_rows[key] = row

    perm_rows: dict[str, Permission] = {}
    for key, desc in DEFAULT_PERMISSIONS:
        row = db.query(Permission).filter(Permission.key == key).first()
        if not row:
            row = Permission(key=key, description=desc)
            db.add(row)
            db.flush()
        perm_rows[key] = row

    for role_key, perm_keys in ROLE_PERMISSION_GRANTS.items():
        r_row = role_rows[role_key]
        for p_key in perm_keys:
            p_row = perm_rows[p_key]
            exists = (
                db.query(RolePermission)
                .filter(
                    RolePermission.role_id == r_row.id,
                    RolePermission.permission_id == p_row.id,
                )
                .first()
            )
            if not exists:
                db.add(RolePermission(role_id=r_row.id, permission_id=p_row.id))

    for f_key, vis, edit, appr in DEFAULT_FIELD_POLICIES:
        fp = db.query(FieldPolicy).filter(FieldPolicy.field_key == f_key).first()
        if not fp:
            db.add(
                FieldPolicy(
                    field_key=f_key,
                    employee_visible=vis,
                    employee_editable=edit,
                    requires_approval=appr,
                )
            )

    db.commit()


def user_has_permission(db: Session, role_key: str, permission_key: str) -> bool:
    role_norm = (role_key or "").strip().lower()
    perm_norm = (permission_key or "").strip()
    if not role_norm or not perm_norm:
        return False
    ensure_rbac_seeds(db)
    hit = (
        db.query(RolePermission)
        .join(Role, Role.id == RolePermission.role_id)
        .join(Permission, Permission.id == RolePermission.permission_id)
        .filter(Role.key == role_norm, Permission.key == perm_norm)
        .first()
    )
    return hit is not None


def get_principal_from_request(request: Request, db: Session) -> AuthPrincipal:
    state_user = getattr(request.state, "user", None)
    if not state_user or not state_user.get("sub"):
        raise HTTPException(status_code=401, detail="Authentication required")
    user_id = int(state_user["sub"])
    user = db.query(User).filter(User.id == user_id, User.deleted_at.is_(None)).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="Session invalid or user inactive")

    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.user_id == user.id).first()
    emp_id: Optional[int] = None
    emp_name: Optional[str] = None
    if link:
        emp = db.query(Employee).filter(Employee.id == link.employee_id, Employee.deleted_at.is_(None)).first()
        if emp:
            emp_id = emp.id
            emp_name = emp.full_name
    if emp_id is None:
        emp = db.query(Employee).filter(Employee.email == user.email, Employee.deleted_at.is_(None)).first()
        if emp:
            emp_id = emp.id
            emp_name = emp.full_name

    return AuthPrincipal(
        user_id=user.id,
        email=user.email,
        role=user.role,
        session_id=state_user.get("session_id"),
        linked_employee_id=emp_id,
        linked_employee_name=emp_name,
    )


def get_direct_report_employee_ids(db: Session, principal: AuthPrincipal) -> set[int]:
    if not principal.linked_employee_name:
        return set()
    email_lower = principal.email.lower()
    name_lower = principal.linked_employee_name.lower()
    rows = db.query(Employee).filter(Employee.deleted_at.is_(None)).all()
    ids: set[int] = set()
    for e in rows:
        mgr = (e.manager or "").strip().lower()
        if mgr and (mgr == name_lower or mgr == email_lower or f"({email_lower})" in mgr):
            ids.add(e.id)
    return ids


def authorize(
    db: Session,
    principal: AuthPrincipal,
    permission_key: str,
    resource: dict[str, Any] | None = None,
) -> bool:
    """Centralized permission + ownership/scoping policy (deny by default)."""
    if not user_has_permission(db, principal.role, permission_key):
        return False

    res = resource or {}
    target_emp_id = res.get("employee_id")

    if permission_key.endswith(".own") or permission_key.endswith(".own_limited") or permission_key.endswith(".own_progress") or permission_key.endswith(".own_task"):
        if target_emp_id is not None and principal.linked_employee_id != int(target_emp_id):
            return False
        return True

    if ".reports" in permission_key or permission_key == "analytics.read.team":
        if principal.role in {"admin", "hr"}:
            return True
        if target_emp_id is not None:
            allowed_ids = get_direct_report_employee_ids(db, principal)
            if principal.linked_employee_id is not None:
                allowed_ids.add(principal.linked_employee_id)
            return int(target_emp_id) in allowed_ids
        return True

    return True


def require_permission(
    request: Request,
    db: Session,
    permission_key: str,
    resource: dict[str, Any] | None = None,
    audit_callback: Any = None,
) -> AuthPrincipal:
    principal = get_principal_from_request(request, db)
    allowed = authorize(db, principal, permission_key, resource)
    if not allowed:
        if callable(audit_callback):
            audit_callback(
                db,
                request,
                "AUTHORIZATION_DENIED",
                "Authorization",
                target_type=str((resource or {}).get("target_type") or "Resource"),
                target_id=str((resource or {}).get("employee_id") or permission_key),
                details=f"Denied '{permission_key}' for role '{principal.role}'",
                result="denied",
                actor_user_id=principal.user_id,
                actor_email=principal.email,
                actor_role=principal.role,
            )
        raise HTTPException(status_code=403, detail="You do not have permission to perform this action")
    return principal


def shape_employee_for_role(emp: Employee, role: str, *, include_sensitive: bool = False) -> dict[str, Any]:
    """Per-role serializer ensuring unauthorized fields never reach the client."""
    role_norm = (role or "employee").strip().lower()
    base: dict[str, Any] = {
        "id": emp.id,
        "employee_id": emp.employee_id,
        "full_name": emp.full_name,
        "email": emp.email,
        "status": emp.status,
        "is_active": emp.is_active,
    }
    if role_norm == "admin":
        return base

    extended: dict[str, Any] = {
        **base,
        "department": emp.department,
        "designation": emp.designation,
        "employment_type": emp.employment_type,
        "date_of_joining": emp.date_of_joining,
        "location": emp.location,
        "manager": emp.manager,
        "skills": emp.skills,
        "created_at": emp.created_at,
        "updated_at": emp.updated_at,
    }
    if role_norm == "hr" or include_sensitive:
        extended["performance_score"] = emp.performance_score
    else:
        extended["performance_score"] = None
    return extended


def record_employee_visible_change(
    db: Session,
    *,
    employee_id: int,
    changed_by_user_id: Optional[int],
    actor_role: str,
    field_key: str,
    old_value: Any,
    new_value: Any,
) -> Optional[EmployeeChangeEvent]:
    """Write an employee_change_events row + notification if field_policies marks it employee_visible."""
    if old_value == new_value:
        return None
    ensure_rbac_seeds(db)
    policy = db.query(FieldPolicy).filter(FieldPolicy.field_key == field_key).first()
    is_visible = bool(policy.employee_visible) if policy else False
    if not is_visible:
        return None

    old_str = "Not set" if old_value is None else str(old_value)
    new_str = "Not set" if new_value is None else str(new_value)

    event = EmployeeChangeEvent(
        employee_id=employee_id,
        changed_by_user_id=changed_by_user_id,
        actor_role_label=(actor_role or "hr").upper(),
        field_key=field_key,
        old_value=old_str,
        new_value=new_str,
        employee_visible=True,
        created_at=datetime.utcnow(),
    )
    db.add(event)
    db.flush()

    link = db.query(UserEmployeeLink).filter(UserEmployeeLink.employee_id == employee_id).first()
    if link:
        db.add(
            Notification(
                user_id=link.user_id,
                type="record_updated",
                title=f"Update to your {field_key.replace('_', ' ')} field",
                message=f"Changed from '{old_str}' to '{new_str}' by {(actor_role or 'HR').upper()}.",
                payload_json=f'{{"field_key":"{field_key}","event_id":{event.id}}}',
                created_at=datetime.utcnow(),
            )
        )
    return event


def verify_totp_code(secret_b32: str, code: str, window: int = 1) -> bool:
    """RFC 6238 TOTP verification for HR and Admin MFA."""
    cleaned_code = (code or "").strip()
    if len(cleaned_code) != 6 or any(ch not in '0123456789' for ch in cleaned_code):
        return False
    secret_clean = (secret_b32 or "").strip().replace(" ", "").upper()
    if not secret_clean:
        return False
    padded = secret_clean + "=" * (-len(secret_clean) % 8)
    try:
        key = base64.b32decode(padded, casefold=True)
    except Exception:
        return False

    counter = int(time.time()) // 30
    for offset in range(-window, window + 1):
        if counter + offset < 0:
            continue
        msg = struct.pack(">Q", counter + offset)
        digest = hmac.new(key, msg, hashlib.sha1).digest()
        offset_byte = digest[-1] & 0x0F
        otp_val = struct.unpack(">I", digest[offset_byte : offset_byte + 4])[0] & 0x7FFFFFFF
        candidate = f"{otp_val % 1_000_000:06d}"
        if hmac.compare_digest(candidate, cleaned_code):
            return True
    return False
