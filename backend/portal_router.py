from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from database import get_db
from models import Employee, EmployeeChangeEvent, CorrectionRequest, FieldPolicy, Role, Permission, RolePermission
from rbac_engine import get_principal_from_request, require_permission, shape_employee_for_role, record_employee_visible_change

router = APIRouter()

def employee_principal(request, db, permission):
    principal = require_permission(request, db, permission)
    if principal.role != "employee" or principal.linked_employee_id is None:
        raise HTTPException(403, "Employee profile access required")
    employee = db.query(Employee).filter(Employee.id == principal.linked_employee_id, Employee.deleted_at.is_(None)).first()
    if not employee:
        raise HTTPException(404, "Employee profile unavailable")
    return principal, employee

def event_dict(row):
    return {key: getattr(row, key) for key in ("id", "field_key", "old_value", "new_value", "actor_role_label", "created_at", "acknowledged_at")}

def correction_dict(row):
    return {key: getattr(row, key) for key in ("id", "employee_id", "field_key", "proposed_value", "reason", "status", "decision_note", "created_at", "decided_at")}

@router.get("/portal/employee/summary")
def employee_summary(request: Request, db: Session = Depends(get_db)):
    principal, employee = employee_principal(request, db, "profile.read.own")
    events = db.query(EmployeeChangeEvent).join(FieldPolicy, FieldPolicy.field_key == EmployeeChangeEvent.field_key).filter(EmployeeChangeEvent.employee_id == employee.id, EmployeeChangeEvent.employee_visible.is_(True), FieldPolicy.employee_visible.is_(True)).order_by(EmployeeChangeEvent.created_at.desc(), EmployeeChangeEvent.id.desc()).limit(100).all()
    return {"profile": shape_employee_for_role(employee, "employee"), "updates_to_my_record": [event_dict(row) for row in events]}

@router.post("/portal/employee/feed/{event_id}/acknowledge")
def acknowledge(event_id: int, request: Request, db: Session = Depends(get_db)):
    principal, employee = employee_principal(request, db, "feed.read.own")
    row = db.query(EmployeeChangeEvent).join(FieldPolicy, FieldPolicy.field_key == EmployeeChangeEvent.field_key).filter(EmployeeChangeEvent.id == event_id, EmployeeChangeEvent.employee_id == employee.id, EmployeeChangeEvent.employee_visible.is_(True), FieldPolicy.employee_visible.is_(True)).first()
    if not row:
        raise HTTPException(404, "Update not found")
    if row.acknowledged_at is None:
        row.acknowledged_at = datetime.utcnow()
        db.commit()
    return event_dict(row)

class CorrectionInput(BaseModel):
    field_key: str
    proposed_value: str = Field(min_length=1, max_length=150)
    reason: str = Field(min_length=1, max_length=2000)

class CorrectionDecision(BaseModel):
    status: str
    decision_note: str = Field(min_length=1, max_length=2000)

CORRECTABLE_FIELDS = {"location", "department", "designation", "employment_type", "manager"}

@router.post("/portal/employee/correction-requests", status_code=201)
def create_correction(payload: CorrectionInput, request: Request, db: Session = Depends(get_db)):
    principal, employee = employee_principal(request, db, "correction.create.own")
    policy = db.query(FieldPolicy).filter(FieldPolicy.field_key == payload.field_key).first()
    if payload.field_key not in CORRECTABLE_FIELDS or not policy or not policy.employee_visible or not policy.requires_approval:
        raise HTTPException(400, "Field cannot be corrected through this workflow")
    if not payload.proposed_value.strip() or not payload.reason.strip():
        raise HTTPException(400, "Value and reason are required")
    row = CorrectionRequest(employee_id=employee.id, field_key=payload.field_key, proposed_value=payload.proposed_value.strip(), reason=payload.reason.strip(), status="Open")
    db.add(row)
    db.commit()
    db.refresh(row)
    return correction_dict(row)

def hr_principal(request, db):
    principal = require_permission(request, db, "correction.manage.hr")
    if principal.role != "hr":
        raise HTTPException(403, "HR access required")
    return principal

@router.get("/hr/correction-requests")
def list_corrections(request: Request, db: Session = Depends(get_db)):
    hr_principal(request, db)
    return [correction_dict(row) for row in db.query(CorrectionRequest).order_by(CorrectionRequest.id.desc()).limit(500).all()]

@router.patch("/hr/correction-requests/{correction_id}")
def decide_correction(correction_id: int, payload: CorrectionDecision, request: Request, db: Session = Depends(get_db)):
    principal = hr_principal(request, db)
    row = db.query(CorrectionRequest).filter(CorrectionRequest.id == correction_id).with_for_update().first()
    if not row:
        raise HTTPException(404, "Request not found")
    if row.status != "Open":
        raise HTTPException(409, "Request already decided")
    if payload.status not in {"Accepted", "Rejected"} or not payload.decision_note.strip():
        raise HTTPException(400, "Valid decision and note required")
    if payload.status == "Accepted":
        employee = db.query(Employee).filter(Employee.id == row.employee_id, Employee.deleted_at.is_(None)).first()
        policy = db.query(FieldPolicy).filter(FieldPolicy.field_key == row.field_key).first()
        if not employee or row.field_key not in CORRECTABLE_FIELDS or not policy or not policy.employee_visible or not policy.requires_approval:
            raise HTTPException(409, "Correction no longer applicable")
        old_value = getattr(employee, row.field_key)
        setattr(employee, row.field_key, row.proposed_value)
        record_employee_visible_change(db, employee_id=employee.id, changed_by_user_id=principal.user_id, actor_role=principal.role, field_key=row.field_key, old_value=old_value, new_value=row.proposed_value)
    row.status = payload.status
    row.decided_by = principal.user_id
    row.decision_note = payload.decision_note.strip()
    row.decided_at = datetime.utcnow()
    db.commit()
    return correction_dict(row)

@router.get("/rbac/matrix")
def matrix(request: Request, db: Session = Depends(get_db)):
    principal = get_principal_from_request(request, db)
    if principal.role != "admin":
        raise HTTPException(403, "Administrator access required")
    rows = db.query(Role.key, Permission.key).join(RolePermission, RolePermission.role_id == Role.id).join(Permission, Permission.id == RolePermission.permission_id).all()
    grants = {}
    for role, permission in rows:
        grants.setdefault(role, []).append(permission)
    return {"roles": grants}
