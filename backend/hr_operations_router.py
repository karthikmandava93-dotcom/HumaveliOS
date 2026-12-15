"""HR Operations foundation. No legacy mutation or permission-seeding in request transactions."""
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session
from sqlalchemy import func
from database import get_db
from models import HROperationRequest, HROperationEvent, Employee, User, UserEmployeeLink, AuditLog
from rbac_engine import get_principal_from_request

router = APIRouter(prefix="/hr-operations", tags=["HR Operations"])
ROLES = {"admin", "hr", "manager", "employee"}
TRANSITIONS = {"Submitted": {"Assigned", "Cancelled"}, "Assigned": {"In Progress", "Cancelled"},
               "In Progress": {"Resolved", "Cancelled"}, "Resolved": {"Closed", "In Progress"},
               "Closed": set(), "Cancelled": set()}

class CreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    employee_id: int | None = Field(default=None, gt=0)
    category: Literal["General", "Documentation", "Employee Records", "Onboarding", "Offboarding"]
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=4000)
    priority: Literal["Low", "Medium", "High"] = "Medium"

class ChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: int = Field(ge=1)
    status: Literal["Assigned", "In Progress", "Resolved", "Closed", "Cancelled"]
    assigned_to: int | None = Field(default=None, gt=0)

def principal(request, db):
    p = get_principal_from_request(request, db)
    if p.role not in ROLES:
        raise HTTPException(403, "Operations access denied")
    # Explicit account-to-employee link; never infer ownership from a name/email.
    link = db.query(UserEmployeeLink).join(Employee, Employee.id == UserEmployeeLink.employee_id).filter(
        UserEmployeeLink.user_id == p.user_id, Employee.deleted_at.is_(None), Employee.is_active.is_(True)).first()
    return p, link.employee_id if link else None

def scope(db, p, own):
    q = db.query(HROperationRequest)
    if p.role == "hr":
        return q
    if p.role == "admin":
        # Aggregate access is separate; record access remains own only.
        return q.filter(HROperationRequest.employee_id == own) if own else q.filter(False)
    # No team-wide access until stable reporting relationships are available.
    return q.filter(HROperationRequest.employee_id == own) if own else q.filter(False)

def shape(row):
    return {k: getattr(row, k) for k in ("id","employee_id","category","title","description","priority","status","version","created_at","updated_at","assigned_to")}

def record(db, p, row, action, previous=None):
    db.add(HROperationEvent(request_id=row.id, actor_id=p.user_id, version=row.version, action=action,
                             previous_status=previous, status=row.status))
    db.add(AuditLog(actor_user_id=p.user_id, actor_email=p.email, actor_role=p.role, action="HR_REQUEST_"+action,
                    module="HR Operations", target_type="HRRequest", target_id=str(row.id), result="allowed",
                    details="Request state recorded"))
    # No intermediate commits: audit and state changes succeed or fail together.
    db.commit()
    db.refresh(row)

@router.get("/summary")
def summary(request: Request, db: Session = Depends(get_db)):
    p, own = principal(request, db)
    q = db.query(HROperationRequest) if p.role == "admin" else scope(db,p,own)
    counts = dict(q.with_entities(HROperationRequest.status, func.count(HROperationRequest.id)).group_by(HROperationRequest.status).all())
    return {"total":sum(counts.values()),"by_status":counts,"scope":"aggregate" if p.role=="admin" else "all" if p.role=="hr" else "own"}

@router.get("/requests")
def requests(request: Request, db: Session = Depends(get_db), limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)):
    p, own = principal(request, db)
    return [shape(row) for row in scope(db,p,own).order_by(HROperationRequest.id.desc()).offset(offset).limit(limit).all()]

@router.post("/requests", status_code=201)
def create(payload: CreateRequest, request: Request, db: Session = Depends(get_db)):
    p, own = principal(request,db)
    target = payload.employee_id if payload.employee_id is not None else own
    if target is None or (p.role != "hr" and target != own):
        raise HTTPException(403,"Employee scope required")
    if not db.query(Employee).filter(Employee.id==target,Employee.deleted_at.is_(None),Employee.is_active.is_(True)).first():
        raise HTTPException(404,"Employee unavailable")
    row=HROperationRequest(employee_id=target,created_by=p.user_id,category=payload.category,title=payload.title,
                           description=payload.description,priority=payload.priority,status="Submitted",version=1)
    db.add(row)
    db.flush()
    record(db,p,row,"CREATED")
    return shape(row)

@router.get("/requests/{request_id}")
def detail(request_id: int, request: Request, db: Session = Depends(get_db)):
    p, own=principal(request,db)
    row=scope(db,p,own).filter(HROperationRequest.id==request_id).first()
    if not row:
        raise HTTPException(404,"Request not found")
    events=db.query(HROperationEvent).filter(HROperationEvent.request_id==row.id).order_by(HROperationEvent.version).all()
    return {**shape(row),"events":[{"version":e.version,"action":e.action,"status":e.status,"previous_status":e.previous_status,"created_at":e.created_at} for e in events]}

@router.patch("/requests/{request_id}")
def change(request_id: int, payload: ChangeRequest, request: Request, db: Session = Depends(get_db)):
    p, own=principal(request,db)
    if p.role!="hr":
        raise HTTPException(403,"HR authorization required")
    row=scope(db,p,own).filter(HROperationRequest.id==request_id).with_for_update().first()
    if not row:
        raise HTTPException(404,"Request not found")
    if row.version!=payload.expected_version:
        raise HTTPException(409,"Request changed; refresh")
    if payload.status not in TRANSITIONS[row.status]:
        raise HTTPException(409,"Invalid transition")
    if payload.status=="Assigned":
        if payload.assigned_to is None or not db.query(User).filter(User.id==payload.assigned_to,User.role=="hr",User.is_active.is_(True),User.deleted_at.is_(None)).first():
            raise HTTPException(400,"Active HR assignee required")
        row.assigned_to=payload.assigned_to
    elif payload.assigned_to is not None:
        raise HTTPException(400,"Assignee only permitted during assignment")
    old=row.status
    row.status=payload.status
    row.version+=1
    record(db,p,row,"TRANSITION",old)
    return shape(row)
