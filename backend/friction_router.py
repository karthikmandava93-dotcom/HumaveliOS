from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy.orm import Session

from database import get_db
from models import AuditLog, Employee, FrictionSignal
from rbac_engine import require_permission
from state_machines import (
    FrictionStatus,
    normalize_employee_status,
    validate_employee_transition,
    validate_friction_transition,
    validate_nullable_performance_score,
)

router = APIRouter(tags=["Phase 3 State Machines & Friction Radar"])


class FrictionSignalCreate(BaseModel):
    title: str
    department: str
    severity: str = "Medium"
    summary: str


class FrictionTransitionPayload(BaseModel):
    status: str
    resolution_note: Optional[str] = None


class EmployeeTransitionPayload(BaseModel):
    status: str
    performance_score: Optional[int] = None
    clear_performance_score: bool = False


def _write_phase3_audit(
    db: Session,
    request: Request,
    *,
    action: str,
    module: str,
    target_type: str,
    target_id: str,
    details: str,
    before: dict | None = None,
    after: dict | None = None,
    result: str = "allowed",
    actor_user_id: int | None = None,
    actor_email: str = "system",
    actor_role: str | None = None,
) -> None:
    db.add(
        AuditLog(
            actor_user_id=actor_user_id,
            actor_email=actor_email,
            actor_role=actor_role,
            action=action,
            module=module,
            target_type=target_type,
            target_id=str(target_id),
            details=details,
            before_data=str(before) if before is not None else None,
            after_data=str(after) if after is not None else None,
            ip_address=request.client.host if request.client else "unknown",
            user_agent=request.headers.get("user-agent", ""),
            result=result,
            created_at=datetime.utcnow(),
        )
    )


@router.get("/v2/friction-radar")
def list_friction_signals(request: Request, db: Session = Depends(get_db)):
    principal = require_permission(request, db, "friction.read.reports")
    # Manual signals have no employee ownership link; do not expose them to managers.
    if principal.role != "hr":
        return []
    rows = (
        db.query(FrictionSignal)
        .order_by(FrictionSignal.created_at.desc(), FrictionSignal.id.desc())
        .all()
    )
    return [
        {
            "id": s.id,
            "title": s.title,
            "department": s.department,
            "severity": s.severity,
            "status": s.status,
            "summary": s.summary,
            "resolution_note": s.resolution_note,
            "created_at": s.created_at.isoformat() + "Z",
            "updated_at": s.updated_at.isoformat() + "Z",
        }
        for s in rows
    ]


@router.post("/v2/friction-radar", status_code=201)
def create_friction_signal(
    payload: FrictionSignalCreate,
    request: Request,
    db: Session = Depends(get_db),
):
    principal = require_permission(request, db, "friction.manage.hr")
    clean_title = (payload.title or "").strip()
    clean_dept = (payload.department or "").strip()
    clean_summary = (payload.summary or "").strip()
    if not clean_title or not clean_dept or not clean_summary:
        raise HTTPException(status_code=422, detail="Title, department, and summary are required")

    signal = FrictionSignal(
        title=clean_title,
        department=clean_dept,
        severity=(payload.severity or "Medium").strip(),
        status=FrictionStatus.OPEN.value,
        summary=clean_summary,
        owner_user_id=principal.user_id,
        created_at=datetime.utcnow(),
        updated_at=datetime.utcnow(),
    )
    db.add(signal)
    db.flush()
    _write_phase3_audit(
        db,
        request,
        action="FRICTION_SIGNAL_CREATED",
        module="Friction Radar",
        target_type="FrictionSignal",
        target_id=str(signal.id),
        details=f"Created Friction Radar signal '{signal.title}' ({signal.department})",
        after={"status": signal.status, "severity": signal.severity},
        actor_user_id=principal.user_id,
        actor_email=principal.email,
        actor_role=principal.role,
    )
    db.commit()
    db.refresh(signal)
    return {
        "id": signal.id,
        "title": signal.title,
        "department": signal.department,
        "severity": signal.severity,
        "status": signal.status,
        "summary": signal.summary,
        "resolution_note": signal.resolution_note,
    }


@router.patch("/v2/friction-radar/{signal_id}/transition")
def transition_friction_signal(
    signal_id: int,
    payload: FrictionTransitionPayload,
    request: Request,
    db: Session = Depends(get_db),
):
    principal = require_permission(request, db, "friction.manage.hr")
    signal = db.query(FrictionSignal).filter(FrictionSignal.id == signal_id).first()
    if not signal:
        raise HTTPException(status_code=404, detail="Friction Radar signal not found")

    prev_status = signal.status
    validated_next = validate_friction_transition(
        prev_status,
        payload.status,
        payload.resolution_note,
    )
    signal.status = validated_next.value
    if payload.resolution_note is not None:
        signal.resolution_note = payload.resolution_note.strip() or None
    signal.updated_at = datetime.utcnow()

    _write_phase3_audit(
        db,
        request,
        action="FRICTION_SIGNAL_TRANSITIONED",
        module="Friction Radar",
        target_type="FrictionSignal",
        target_id=str(signal.id),
        details=f"Transitioned signal #{signal.id}: {prev_status} -> {signal.status}",
        before={"status": prev_status},
        after={"status": signal.status, "resolution_note": signal.resolution_note},
        actor_user_id=principal.user_id,
        actor_email=principal.email,
        actor_role=principal.role,
    )
    db.commit()
    db.refresh(signal)
    return {
        "id": signal.id,
        "status": signal.status,
        "resolution_note": signal.resolution_note,
    }


@router.patch("/v2/employees/{employee_pk}/state")
def transition_employee_state(
    employee_pk: int,
    payload: EmployeeTransitionPayload,
    request: Request,
    db: Session = Depends(get_db),
):
    principal = require_permission(request, db, "profile.write.hr")
    emp = (
        db.query(Employee)
        .filter(Employee.id == employee_pk, Employee.deleted_at.is_(None))
        .first()
    )
    if not emp:
        raise HTTPException(status_code=404, detail="Employee not found")

    prev_status = normalize_employee_status(emp.status).value
    next_status = validate_employee_transition(prev_status, payload.status).value

    prev_score = emp.performance_score
    if payload.clear_performance_score:
        next_score = None
    elif payload.performance_score is not None:
        next_score = validate_nullable_performance_score(payload.performance_score)
    else:
        next_score = prev_score

    emp.status = next_status
    emp.performance_score = next_score

    _write_phase3_audit(
        db,
        request,
        action="EMPLOYEE_STATE_TRANSITIONED",
        module="Lifecycle",
        target_type="Employee",
        target_id=str(emp.id),
        details=f"Employee {emp.employee_id}: {prev_status} -> {next_status}",
        before={"status": prev_status, "performance_score": prev_score},
        after={"status": next_status, "performance_score": next_score},
        actor_user_id=principal.user_id,
        actor_email=principal.email,
        actor_role=principal.role,
    )
    db.commit()
    db.refresh(emp)
    return {
        "id": emp.id,
        "employee_id": emp.employee_id,
        "status": emp.status,
        "performance_score": emp.performance_score,
    }
