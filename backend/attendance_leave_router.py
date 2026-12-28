"""Attendance & Leave: explicit ownership, human approvals, UTC clock records.
No production policy is inferred: HR configures leave types, allocations and reporting links.
"""
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, text, tuple_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import (AuditLog, Employee, User, UserEmployeeLink, AttendanceReportingLink,
                    AttendanceRecord, LeaveType, LeaveAllocation, LeaveRequest)

router = APIRouter(prefix="/attendance-leave", tags=["Attendance & Leave"])


def utc_now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ReportingInput(Input):
    employee_id: int = Field(gt=0, strict=True)
    manager_user_id: int | None = Field(default=None, gt=0, strict=True)


class LeaveTypeInput(Input):
    code: str = Field(min_length=1, max_length=32, pattern=r"^[A-Z0-9_]+$")
    label: str = Field(min_length=1, max_length=100)


class LeaveTypeState(Input):
    active: bool = Field(strict=True)
    expected_active: bool = Field(strict=True)


class AllocationInput(Input):
    employee_id: int = Field(gt=0, strict=True)
    leave_type_id: int = Field(gt=0, strict=True)
    year: int = Field(ge=2000, le=2100, strict=True)
    allocated_days: int = Field(ge=0, le=366, strict=True)


class RequestInput(Input):
    leave_type_id: int = Field(gt=0, strict=True)
    start_date: date
    end_date: date


class DecisionInput(Input):
    status: Literal["Approved", "Rejected", "Cancelled"]
    expected_version: int = Field(ge=1, strict=True)


def private(response):
    response.headers["Cache-Control"] = "no-store"


def identity(request, db):
    state = getattr(request.state, "user", None) or {}
    if not state.get("sub"):
        raise HTTPException(401, "Authentication required")
    user = db.query(User).filter(User.id == int(state["sub"]), User.deleted_at.is_(None), User.is_active.is_(True)).first()
    if not user:
        raise HTTPException(401, "Session invalid")
    if user.role not in {"hr", "manager", "employee", "admin"}:
        raise HTTPException(403, "Attendance and leave access denied")
    return user


def own_employee(db, user):
    link = db.query(UserEmployeeLink).join(Employee, Employee.id == UserEmployeeLink.employee_id).filter(
        UserEmployeeLink.user_id == user.id, Employee.deleted_at.is_(None), Employee.is_active.is_(True)
    ).first()
    return link.employee_id if link else None


def require_own(db, user):
    own = own_employee(db, user)
    if own is None:
        raise HTTPException(403, "An active linked employee profile is required")
    return own


def require_hr(user):
    if user.role != "hr":
        raise HTTPException(403, "HR authorization required")


def active_employee(db, employee_id):
    return db.query(Employee).filter(Employee.id == employee_id, Employee.deleted_at.is_(None), Employee.is_active.is_(True)).first()


def manager_reports(db, user):
    return db.query(AttendanceReportingLink.employee_id).join(Employee, Employee.id == AttendanceReportingLink.employee_id).filter(
        AttendanceReportingLink.manager_user_id == user.id, Employee.deleted_at.is_(None), Employee.is_active.is_(True)
    )


def scoped(db, user, model):
    query = db.query(model)
    if user.role == "hr":
        return query
    own = own_employee(db, user)
    if user.role == "manager" and own is not None:
        return query.filter((model.employee_id == own) | model.employee_id.in_(manager_reports(db, user)))
    return query.filter(model.employee_id == own) if own is not None else query.filter(False)


def serialize_write(db):
    # First SQL statement of a write transaction: serialize check-in/out, overlap,
    # balance reservation, allocations and decisions against competing writes.
    dialect = db.get_bind().dialect.name
    if dialect == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(77110303)"))
    elif dialect == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    else:
        raise HTTPException(503, "Unsupported attendance write database")


def audit(db, user, action, target_type, target_id):
    db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
                    action="ATTENDANCE_LEAVE_" + action, module="Attendance & Leave",
                    target_type=target_type, target_id=str(target_id), result="allowed",
                    details="Attendance or leave workflow event"))


def commit(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Attendance or leave record conflict")


def flush(db):
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Attendance or leave record conflict")


def utc_string(value):
    return value.isoformat() + "Z" if value is not None else None


def attendance_shape(row):
    return {"id": row.id, "employee_id": row.employee_id, "work_date": row.work_date,
            "check_in_at": utc_string(row.check_in_at), "check_out_at": utc_string(row.check_out_at),
            "status": "Completed" if row.check_out_at else "Checked In",
            "worked_minutes": int((row.check_out_at - row.check_in_at).total_seconds() // 60) if row.check_out_at else None}


def request_shape(row):
    return {**{key: getattr(row, key) for key in ("id", "employee_id", "leave_type_id", "start_date", "end_date", "days", "status", "version")},
            "created_at": utc_string(row.created_at), "decided_at": utc_string(row.decided_at)}


def type_shape(row):
    return {"id": row.id, "code": row.code, "label": row.label, "active": row.active}


def committed_days(db, employee_id, leave_type_id, year, statuses):
    return int(db.query(func.coalesce(func.sum(LeaveRequest.days), 0)).filter(
        LeaveRequest.employee_id == employee_id, LeaveRequest.leave_type_id == leave_type_id,
        LeaveRequest.start_date >= date(year, 1, 1), LeaveRequest.start_date <= date(year, 12, 31),
        LeaveRequest.status.in_(statuses)).scalar())


def allocation_shape(db, row, totals=None):
    if totals is None:
        approved = committed_days(db, row.employee_id, row.leave_type_id, row.year, ["Approved"])
        pending = committed_days(db, row.employee_id, row.leave_type_id, row.year, ["Pending"])
    else:
        approved = totals.get((row.employee_id, row.leave_type_id, "Approved"), 0)
        pending = totals.get((row.employee_id, row.leave_type_id, "Pending"), 0)
    return {"employee_id": row.employee_id, "leave_type_id": row.leave_type_id, "year": row.year,
            "allocated_days": row.allocated_days, "approved_days": approved, "pending_days": pending,
            "available_days": row.allocated_days - approved - pending, "unit": "calendar days"}


@router.get("/access")
def access(request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    user = identity(request, db)
    own = own_employee(db, user)
    return {"role": user.role, "own_employee_id": own, "configure": user.role == "hr",
            "team_review": user.role == "hr" or (user.role == "manager" and own is not None),
            "aggregate": user.role == "admin", "clock_timezone": "UTC", "leave_unit": "calendar days"}


@router.get("/directory")
def directory(request: Request, response: Response, db: Session = Depends(get_db), limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)):
    private(response)
    user = identity(request, db)
    if user.role not in {"hr", "manager"}:
        raise HTTPException(403, "HR or assigned manager access required")
    q = db.query(Employee).filter(Employee.deleted_at.is_(None), Employee.is_active.is_(True))
    if user.role == "manager":
        own = own_employee(db, user)
        q = q.filter((Employee.id == own) | Employee.id.in_(manager_reports(db, user))) if own is not None else q.filter(False)
    rows = q.order_by(Employee.id).offset(offset).limit(limit).all()
    if user.role == "manager":
        return [{"id": e.id, "employee_id": e.employee_id, "full_name": e.full_name} for e in rows]
    links = {r.employee_id: r.manager_user_id for r in db.query(AttendanceReportingLink).filter(AttendanceReportingLink.employee_id.in_([e.id for e in rows])).all()}
    return [{"id": e.id, "employee_id": e.employee_id, "full_name": e.full_name, "manager_user_id": links.get(e.id)} for e in rows]


@router.get("/managers")
def managers(request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    user = identity(request, db)
    require_hr(user)
    rows = db.query(User, Employee).join(UserEmployeeLink, UserEmployeeLink.user_id == User.id).join(Employee, Employee.id == UserEmployeeLink.employee_id).filter(
        User.role == "manager", User.is_active.is_(True), User.deleted_at.is_(None), Employee.is_active.is_(True), Employee.deleted_at.is_(None)
    ).order_by(User.id).limit(100).all()
    return [{"user_id": u.id, "employee_id": e.id, "full_name": e.full_name} for u, e in rows]


@router.put("/reporting")
def set_reporting(payload: ReportingInput, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    user = identity(request, db)
    require_hr(user)
    if not active_employee(db, payload.employee_id):
        raise HTTPException(404, "Employee unavailable")
    if payload.manager_user_id is not None:
        manager = db.query(User).filter(User.id == payload.manager_user_id, User.role == "manager", User.is_active.is_(True), User.deleted_at.is_(None)).first()
        manager_employee = own_employee(db, manager) if manager else None
        if manager_employee is None or manager_employee == payload.employee_id:
            raise HTTPException(400, "An active, separately linked manager is required")
    link = db.get(AttendanceReportingLink, payload.employee_id)
    if payload.manager_user_id is None:
        if link:
            db.delete(link)
    elif link:
        link.manager_user_id = payload.manager_user_id
    else:
        db.add(AttendanceReportingLink(employee_id=payload.employee_id, manager_user_id=payload.manager_user_id))
    audit(db, user, "REPORTING_UPDATED", "Employee", payload.employee_id)
    commit(db)
    return payload.model_dump()


@router.post("/clock/in", status_code=201)
def clock_in(request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    user = identity(request, db)
    own = require_own(db, user)
    now = utc_now()
    if db.query(AttendanceRecord).filter(AttendanceRecord.employee_id == own, AttendanceRecord.check_out_at.is_(None)).first():
        raise HTTPException(409, "An open attendance record already exists")
    if db.query(AttendanceRecord).filter_by(employee_id=own, work_date=now.date()).first():
        raise HTTPException(409, "Attendance has already been recorded for this UTC date")
    row = AttendanceRecord(employee_id=own, work_date=now.date(), check_in_at=now)
    db.add(row)
    flush(db)
    audit(db, user, "CHECK_IN", "AttendanceRecord", row.id)
    commit(db)
    return attendance_shape(row)


@router.post("/clock/out")
def clock_out(request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    user = identity(request, db)
    own = require_own(db, user)
    row = db.query(AttendanceRecord).filter(AttendanceRecord.employee_id == own, AttendanceRecord.check_out_at.is_(None)).first()
    if not row:
        raise HTTPException(409, "No open attendance record")
    now = utc_now()
    if now < row.check_in_at:
        raise HTTPException(409, "Server clock is inconsistent with check-in")
    row.check_out_at = now
    audit(db, user, "CHECK_OUT", "AttendanceRecord", row.id)
    commit(db)
    return attendance_shape(row)


@router.get("/attendance")
def attendance(request: Request, response: Response, db: Session = Depends(get_db), employee_id: int | None = Query(None, gt=0),
               start: date | None = None, end: date | None = None, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0),
               status: Literal["Checked In", "Completed"] | None = None):
    private(response)
    user = identity(request, db)
    if start and end and end < start:
        raise HTTPException(400, "Invalid date range")
    q = scoped(db, user, AttendanceRecord)
    if employee_id is not None:
        q = q.filter(AttendanceRecord.employee_id == employee_id)
    if start:
        q = q.filter(AttendanceRecord.work_date >= start)
    if end:
        q = q.filter(AttendanceRecord.work_date <= end)
    if status == "Checked In":
        q = q.filter(AttendanceRecord.check_out_at.is_(None))
    elif status == "Completed":
        q = q.filter(AttendanceRecord.check_out_at.is_not(None))
    return [attendance_shape(row) for row in q.order_by(AttendanceRecord.work_date.desc(), AttendanceRecord.id.desc()).offset(offset).limit(limit).all()]


@router.get("/leave-types")
def list_types(request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    user = identity(request, db)
    q = db.query(LeaveType)
    if user.role != "hr":
        # Keep historical labels for authorized records without making retired types selectable.
        visible_request_types = scoped(db, user, LeaveRequest).with_entities(LeaveRequest.leave_type_id)
        own = own_employee(db, user)
        visible_balance_types = db.query(LeaveAllocation.leave_type_id).filter(
            LeaveAllocation.employee_id == own) if own is not None else db.query(LeaveAllocation.leave_type_id).filter(False)
        q = q.filter(LeaveType.active.is_(True) | LeaveType.id.in_(visible_request_types) |
                     LeaveType.id.in_(visible_balance_types))
    return [type_shape(row) for row in q.order_by(LeaveType.active.desc(), LeaveType.code).limit(100).all()]


@router.post("/leave-types", status_code=201)
def create_type(payload: LeaveTypeInput, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    user = identity(request, db)
    require_hr(user)
    row = LeaveType(**payload.model_dump())
    db.add(row)
    flush(db)
    audit(db, user, "LEAVE_TYPE_CREATED", "LeaveType", row.id)
    commit(db)
    return type_shape(row)


@router.patch("/leave-types/{type_id}")
def set_type_state(type_id: int, payload: LeaveTypeState, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    user = identity(request, db)
    require_hr(user)
    row = db.query(LeaveType).filter(LeaveType.id == type_id).first()
    if row is None:
        raise HTTPException(404, "Leave type unavailable")
    if row.active != payload.expected_active:
        raise HTTPException(409, "Leave type changed; refresh before retrying")
    if row.active == payload.active:
        return type_shape(row)
    row.active = payload.active
    audit(db, user, "LEAVE_TYPE_REACTIVATED" if row.active else "LEAVE_TYPE_RETIRED", "LeaveType", row.id)
    commit(db)
    return type_shape(row)


@router.put("/allocations")
def allocate(payload: AllocationInput, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    user = identity(request, db)
    require_hr(user)
    if not active_employee(db, payload.employee_id) or not db.query(LeaveType).filter_by(id=payload.leave_type_id, active=True).first():
        raise HTTPException(404, "Employee or leave type unavailable")
    used = committed_days(db, payload.employee_id, payload.leave_type_id, payload.year, ["Pending", "Approved"])
    if payload.allocated_days < used:
        raise HTTPException(409, "Allocation cannot be reduced below reserved or approved days")
    row = db.query(LeaveAllocation).filter_by(employee_id=payload.employee_id, leave_type_id=payload.leave_type_id, year=payload.year).first()
    if row:
        row.allocated_days = payload.allocated_days
    else:
        row = LeaveAllocation(**payload.model_dump())
        db.add(row)
        flush(db)
    audit(db, user, "ALLOCATION_UPDATED", "LeaveAllocation", row.id)
    commit(db)
    return allocation_shape(db, row)


@router.get("/allocations")
def allocations(request: Request, response: Response, db: Session = Depends(get_db), year: int | None = Query(None, ge=2000, le=2100),
                employee_id: int | None = Query(None, gt=0), limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)):
    private(response)
    user = identity(request, db)
    # Managers can review requests, but do not receive colleagues' balance records.
    if user.role == "hr":
        q = db.query(LeaveAllocation)
    else:
        own = own_employee(db, user)
        q = db.query(LeaveAllocation).filter(LeaveAllocation.employee_id == own) if own is not None else db.query(LeaveAllocation).filter(False)
    q = q.filter(LeaveAllocation.year == (year if year is not None else utc_now().year))
    if employee_id is not None:
        q = q.filter(LeaveAllocation.employee_id == employee_id)
    rows = q.order_by(LeaveAllocation.id).offset(offset).limit(limit).all()
    if not rows:
        return []
    selected_year = rows[0].year
    pairs = [(row.employee_id, row.leave_type_id) for row in rows]
    totals = {(emp, typ, state): int(days) for emp, typ, state, days in db.query(
        LeaveRequest.employee_id, LeaveRequest.leave_type_id, LeaveRequest.status, func.sum(LeaveRequest.days)
    ).filter(tuple_(LeaveRequest.employee_id, LeaveRequest.leave_type_id).in_(pairs),
             LeaveRequest.start_date >= date(selected_year, 1, 1), LeaveRequest.start_date <= date(selected_year, 12, 31),
             LeaveRequest.status.in_(["Pending", "Approved"])).group_by(
                 LeaveRequest.employee_id, LeaveRequest.leave_type_id, LeaveRequest.status).all()}
    return [allocation_shape(db, row, totals) for row in rows]


def validate_leave_selection(db, leave_type_id, start_date, end_date):
    today = utc_now().date()
    if end_date < start_date or start_date < today or start_date.year != end_date.year or not 2000 <= start_date.year <= 2100:
        raise HTTPException(400, "Use a future or current date range within one calendar year")
    if not db.query(LeaveType).filter_by(id=leave_type_id, active=True).first():
        raise HTTPException(404, "Leave type unavailable")
    return (end_date - start_date).days + 1


def leave_overlap(db, own, start_date, end_date):
    return db.query(LeaveRequest.id).filter(LeaveRequest.employee_id == own, LeaveRequest.status.in_(["Pending", "Approved"]),
        LeaveRequest.start_date <= end_date, LeaveRequest.end_date >= start_date).first() is not None


@router.get("/requests/preview")
def leave_preview(request: Request, response: Response, start_date: date, end_date: date,
                  leave_type_id: int = Query(..., gt=0), db: Session = Depends(get_db)):
    private(response)
    user = identity(request, db)
    own = require_own(db, user)
    days = validate_leave_selection(db, leave_type_id, start_date, end_date)
    allocation = db.query(LeaveAllocation).filter_by(employee_id=own, leave_type_id=leave_type_id, year=start_date.year).first()
    balance = allocation_shape(db, allocation) if allocation else None
    overlap = leave_overlap(db, own, start_date, end_date)
    return {"requested_days":days,"year":start_date.year,"balance":balance,"overlap":overlap,
        "can_submit":bool(balance and balance["available_days"] >= days and not overlap)}


@router.post("/requests", status_code=201)
def request_leave(payload: RequestInput, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    user = identity(request, db)
    own = require_own(db, user)
    days = validate_leave_selection(db, payload.leave_type_id, payload.start_date, payload.end_date)
    balance = db.query(LeaveAllocation).filter_by(employee_id=own, leave_type_id=payload.leave_type_id, year=payload.start_date.year).first()
    if not balance or balance.allocated_days - committed_days(db, own, payload.leave_type_id, payload.start_date.year, ["Pending", "Approved"]) < days:
        raise HTTPException(409, "Insufficient allocated leave")
    if leave_overlap(db, own, payload.start_date, payload.end_date):
        raise HTTPException(409, "Leave overlaps a pending or approved request")
    row = LeaveRequest(employee_id=own, created_by=user.id, **payload.model_dump(), days=days, status="Pending", version=1)
    db.add(row)
    flush(db)
    audit(db, user, "REQUEST_CREATED", "LeaveRequest", row.id)
    commit(db)
    return request_shape(row)


@router.get("/requests")
def requests(request: Request, response: Response, db: Session = Depends(get_db), employee_id: int | None = Query(None, gt=0),
             status: Literal["Pending", "Approved", "Rejected", "Cancelled"] | None = None, limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0)):
    private(response)
    user = identity(request, db)
    q = scoped(db, user, LeaveRequest)
    if employee_id is not None:
        q = q.filter(LeaveRequest.employee_id == employee_id)
    if status:
        q = q.filter(LeaveRequest.status == status)
    return [request_shape(row) for row in q.order_by(LeaveRequest.id.desc()).offset(offset).limit(limit).all()]


@router.patch("/requests/{request_id}")
def decide(request_id: int, payload: DecisionInput, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    user = identity(request, db)
    own = own_employee(db, user)
    row = scoped(db, user, LeaveRequest).filter(LeaveRequest.id == request_id).first()
    if not row:
        raise HTTPException(404, "Leave request unavailable")
    if payload.status == "Cancelled":
        if own != row.employee_id:
            raise HTTPException(403, "Only the requester may cancel pending leave")
    else:
        if own == row.employee_id or row.created_by == user.id or user.role not in {"hr", "manager"}:
            raise HTTPException(403, "Independent HR or assigned manager approval required")
        if not active_employee(db, row.employee_id):
            raise HTTPException(409, "Employee is no longer active")
    if row.status != "Pending" or row.version != payload.expected_version:
        raise HTTPException(409, "Leave request changed or already decided")
    row.status = payload.status
    row.version += 1
    row.decided_by = user.id
    row.decided_at = utc_now()
    audit(db, user, "REQUEST_" + payload.status.upper(), "LeaveRequest", row.id)
    commit(db)
    return request_shape(row)


@router.get("/summary")
def summary(request: Request, response: Response, db: Session = Depends(get_db), start: date | None = None, end: date | None = None):
    private(response)
    user = identity(request, db)
    today = utc_now().date()
    end = end or today
    start = start or end.replace(day=1)
    if end < start or (end - start).days > 366:
        raise HTTPException(400, "Use a date range of at most 367 calendar days")
    a = db.query(AttendanceRecord) if user.role == "admin" else scoped(db, user, AttendanceRecord)
    l = db.query(LeaveRequest) if user.role == "admin" else scoped(db, user, LeaveRequest)
    a = a.filter(AttendanceRecord.work_date >= start, AttendanceRecord.work_date <= end)
    l = l.filter(LeaveRequest.start_date <= end, LeaveRequest.end_date >= start)
    daily = [{"date": day, "recorded": recorded, "completed": completed, "open": recorded - completed}
             for day, recorded, completed in a.with_entities(AttendanceRecord.work_date, func.count(AttendanceRecord.id),
                 func.count(AttendanceRecord.check_out_at)).group_by(AttendanceRecord.work_date).order_by(AttendanceRecord.work_date).all()]
    return {"start": start, "end": end, "attendance_records": sum(row["recorded"] for row in daily),
            "completed_records": sum(row["completed"] for row in daily),
            "open_records": sum(row["open"] for row in daily), "daily_attendance": daily,
            "leave_requests_by_status": dict(l.with_entities(LeaveRequest.status, func.count(LeaveRequest.id)).group_by(LeaveRequest.status).all()),
            "scope": "aggregate" if user.role == "admin" else "all" if user.role == "hr" else "assigned_and_own" if user.role == "manager" else "own",
            "clock_timezone": "UTC", "leave_unit": "calendar days"}
