"""V11.2: deny-by-default payroll foundation; no salary processing."""
from datetime import datetime
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from database import get_db
from models import User, Employee, UserEmployeeLink, PayrollAccessGrant, PayrollPeriod, PayrollEvent, AuditLog

router = APIRouter(prefix="/payroll", tags=["Payroll"])

def identity(request, db):
    state = getattr(request.state, "user", None) or {}
    if not state.get("sub"):
        raise HTTPException(401, "Authentication required")
    user = db.query(User).filter(User.id == int(state["sub"]), User.deleted_at.is_(None), User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(401, "Session invalid")
    if user.role not in ("hr", "admin", "manager", "employee"):
        raise HTTPException(403, "Payroll access denied")
    return user

def own_employee(db, user):
    link = db.query(UserEmployeeLink).join(Employee, Employee.id == UserEmployeeLink.employee_id).filter(
        UserEmployeeLink.user_id == user.id, Employee.deleted_at.is_(None)).first()
    return link.employee_id if link else None

def capabilities(db, user):
    if user.role not in ("hr", "admin"):
        return set()
    return {g.capability for g in db.query(PayrollAccessGrant).filter_by(user_id=user.id, revoked_at=None).all()}

def require(db, user, capability):
    if capability not in capabilities(db, user):
        raise HTTPException(403, "Payroll capability required")

def serialize_payroll_write(db):
    # Transaction-scoped global lock coordinates period finalization and salary revisions.
    # SQLite uses its database-wide write reservation before any domain reads.
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(77110302)"))
    elif db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    else:
        raise HTTPException(503,"Unsupported payroll write database")

def private(response):
    response.headers["Cache-Control"] = "no-store"

class PeriodCreate(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    year: int = Field(ge=2000, le=2100)
    month: int = Field(ge=1, le=12)
    currency: Literal["INR"] = "INR"

class PeriodLock(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    expected_version: int = Field(ge=1)

def shape(row):
    return {key: getattr(row,key) for key in ("id","year","month","currency","status","version")}

def record(db, user, row, action):
    db.add(PayrollEvent(period_id=row.id, actor_id=user.id, action=action, version=row.version))
    db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
        action="PAYROLL_"+action, module="Payroll", target_type="PayrollPeriod",
        target_id=str(row.id), result="allowed", details="Payroll period lifecycle event"))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Payroll period conflict")
    db.refresh(row)

@router.get("/access")
def access(request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    user = identity(request, db)
    return {"capabilities": sorted(capabilities(db,user)), "own_employee_id": own_employee(db,user)}

@router.get("/periods")
def periods(request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    user = identity(request,db)
    require(db,user,"period.read")
    return [shape(row) for row in db.query(PayrollPeriod).order_by(PayrollPeriod.year.desc(),PayrollPeriod.month.desc()).limit(120).all()]

@router.post("/periods", status_code=201)
def create_period(payload: PeriodCreate, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_payroll_write(db)
    user=identity(request,db)
    require(db,user,"period.manage")
    row=PayrollPeriod(**payload.model_dump(),created_by=user.id)
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Payroll period already exists")
    record(db,user,row,"PERIOD_CREATED")
    return shape(row)

@router.post("/periods/{period_id}/lock")
def lock_period(period_id: int, payload: PeriodLock, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_payroll_write(db)
    user=identity(request,db)
    require(db,user,"period.manage")
    row=db.query(PayrollPeriod).filter_by(id=period_id).with_for_update().first()
    if not row:
        raise HTTPException(404,"Period unavailable")
    if row.version != payload.expected_version or row.status != "Open":
        raise HTTPException(409,"Period changed or locked")
    if row.created_by == user.id:
        raise HTTPException(403,"Independent period reviewer required")
    from models import PayrollApproval
    if db.query(PayrollApproval).filter_by(period_id=row.id,active_slot=1).first():
        raise HTTPException(409,"Payroll governance must resolve the active submission")
    row.status="Locked"
    row.version += 1
    record(db,user,row,"PERIOD_LOCKED")
    return shape(row)
