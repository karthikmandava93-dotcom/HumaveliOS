"""External payment evidence only. No transfer or bank integration."""
from datetime import date, datetime, timezone
import os
from decimal import Decimal
from typing import Literal, Annotated
from fastapi import APIRouter, Depends, HTTPException, Request, Response, Query
from pydantic import Field, StringConstraints
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from models import PayrollDisbursement, PayrollDisbursementEvent, PayrollDisbursementGrant, PayrollFinalization, PayrollEntry, PayrollRun, PayrollPeriod, AuditLog
from payroll_router import identity, private, own_employee, serialize_payroll_write
from payroll_disbursement_service import validate_payment_evidence
from compensation_router import Payload, Money
from payroll_payslip_router import final_snapshot

def release_enabled():
    return os.environ.get("HUMAVELIOS_RELEASE_DISBURSEMENTS") == "1"

def require_release(response: Response):
    response.headers["Cache-Control"] = "no-store"
    if not release_enabled():
        raise HTTPException(403, "Disbursement features are coming soon")

router = APIRouter(prefix="/payroll/disbursements", tags=["Payroll disbursements"], dependencies=[Depends(require_release)])
release_router = APIRouter(prefix="/payroll", tags=["Payroll release availability"])

@release_router.get("/release-availability")
def release_availability(request: Request, response: Response, db: Session=Depends(get_db)):
    private(response)
    identity(request, db)
    return {"disbursements": release_enabled()}

Reference = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,119}$")]

class Record(Payload):
    finalization_id: int = Field(gt=0, strict=True)
    entry_id: int = Field(gt=0, strict=True)
    amount: Money
    method: Literal["BankTransfer", "Cheque", "Other"]
    reference: Reference

class Decision(Payload):
    expected_version: int = Field(ge=1, strict=True)
    action: Literal["Processing", "Paid", "Failed"]
    payment_date: date | None = None

def grants(db, user):
    if user.role not in ("hr", "admin"):
        return set()
    return {g.capability for g in db.query(PayrollDisbursementGrant).filter_by(user_id=user.id, revoked_at=None)}

def authorize(request, response, db, capability=None, write=False):
    private(response)
    if write:
        serialize_payroll_write(db)
    user = identity(request, db)
    allowed = grants(db, user)
    if "disbursement.read" not in allowed or (capability and capability not in allowed):
        raise HTTPException(403, "Disbursement capability required")
    return user

def shape(row):
    return {"id": row.id, "finalization_id": row.finalization_id, "entry_id": row.entry_id,
            "attempt": row.attempt, "amount": format(row.amount, ".2f"), "currency": row.currency,
            "method": row.method, "reference": row.reference, "status": row.status, "version": row.version,
            "payment_date": row.payment_date.isoformat() if row.payment_date else None}

def append_event(db, user, row, action):
    db.flush()
    db.add(PayrollDisbursementEvent(disbursement_id=row.id, actor_id=user.id, version=row.version, action=action))
    db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
        action="DISBURSEMENT_" + action.upper(), module="Payroll", target_type="Disbursement",
        result="allowed", details="Restricted external payment evidence event"))

def save(db, user, row, action):
    try:
        append_event(db, user, row, action)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Payment evidence conflict")
    except Exception:
        db.rollback()
        raise

@router.get("/access")
def access(request: Request, response: Response, db: Session=Depends(get_db)):
    private(response)
    return {"capabilities": sorted(grants(db, identity(request, db)))}

@router.get("/mine")
def my_payments(request: Request, response: Response, db: Session=Depends(get_db),
                offset: int=Query(0, ge=0), limit: int=Query(50, ge=1, le=100),
                year: int | None=Query(None, ge=2000, le=2100),
                month: int | None=Query(None, ge=1, le=12)):
    private(response)
    user = identity(request, db)
    if user.role != "employee":
        raise HTTPException(403, "Personal payment access only")
    employee_id = own_employee(db, user)
    if employee_id is None:
        return []
    # Only independently verified, internally consistent paid evidence is published.
    q = db.query(PayrollDisbursement, PayrollEntry, PayrollFinalization, PayrollPeriod).join(
        PayrollEntry, PayrollEntry.id == PayrollDisbursement.entry_id).join(
        PayrollFinalization, PayrollFinalization.id == PayrollDisbursement.finalization_id).join(
        PayrollPeriod, PayrollPeriod.id == PayrollFinalization.period_id).filter(
        PayrollEntry.employee_id == employee_id, PayrollEntry.run_id == PayrollFinalization.run_id,
        PayrollDisbursement.status == "Paid", PayrollDisbursement.active_slot == 1,
        PayrollDisbursement.amount == PayrollEntry.net)
    if year is not None:
        q = q.filter(PayrollPeriod.year == year)
    if month is not None:
        q = q.filter(PayrollPeriod.month == month)
    rows = q.order_by(PayrollPeriod.year.desc(), PayrollPeriod.month.desc(), PayrollDisbursement.id.desc()).offset(offset).limit(limit).all()
    result = []
    for record, entry, seal, period in rows:
        validate_payment_evidence(db, seal.id, entry.id, record.amount)
        result.append({"id": record.id, "year": period.year, "month": period.month,
            "amount": format(record.amount, ".2f"), "currency": record.currency,
            "status": "Paid", "payment_date": record.payment_date.isoformat(),
            "method": record.method})
    return result

@router.get("/finalizations")
def finalizations(request: Request, response: Response, db: Session=Depends(get_db),
                  offset: int=Query(0, ge=0), limit: int=Query(50, ge=1, le=100)):
    authorize(request, response, db)
    rows = db.query(PayrollFinalization, PayrollPeriod, PayrollRun).join(
        PayrollPeriod, PayrollPeriod.id == PayrollFinalization.period_id).join(
        PayrollRun, PayrollRun.id == PayrollFinalization.run_id).order_by(
        PayrollFinalization.id.desc()).offset(offset).limit(limit).all()
    return [{"id": seal.id, "year": period.year, "month": period.month, "revision": run.revision}
            for seal, period, run in rows]

@router.get("/finalizations/{seal_id}/entries")
def finalized_entries(seal_id: int, request: Request, response: Response, db: Session=Depends(get_db),
                      offset: int=Query(0, ge=0), limit: int=Query(50, ge=1, le=100)):
    user = authorize(request, response, db)
    run, period, _ = final_snapshot(db, db.get(PayrollFinalization, seal_id))
    entries = db.query(PayrollEntry).filter_by(run_id=run.id).order_by(PayrollEntry.id).offset(offset).limit(limit).all()
    ids = [entry.id for entry in entries]
    records = db.query(PayrollDisbursement).filter(PayrollDisbursement.entry_id.in_(ids)).order_by(
        PayrollDisbursement.attempt.desc()).all() if ids else []
    latest = {}
    for record in records:
        latest.setdefault(record.entry_id, record)
    allowed = grants(db, user)
    result = []
    for entry in entries:
        record = latest.get(entry.id)
        actions = []
        if record and "disbursement.approve" in allowed and record.created_by != user.id and record.reviewed_by in (None, user.id):
            actions = {"Pending": ["Processing", "Paid", "Failed"], "Processing": ["Paid", "Failed"]}.get(record.status, [])
        result.append({"entry_id": entry.id, "employee_code": entry.employee_code, "employee_name": entry.employee_name,
            "net": format(entry.net, ".2f"), "currency": period.currency,
            "status": record.status if record else "Unrecorded",
            "record": shape(record) if record else None, "allowed_actions": actions,
            "can_record": "disbursement.prepare" in allowed and entry.net > 0 and (record is None or record.status == "Failed")})
    return result

@router.get("/finalizations/{seal_id}/reconciliation")
def reconciliation(seal_id: int, request: Request, response: Response, db: Session=Depends(get_db)):
    authorize(request, response, db, "disbursement.reconcile")
    run, period, _ = final_snapshot(db, db.get(PayrollFinalization, seal_id))
    entries = db.query(PayrollEntry).filter_by(run_id=run.id).all()
    records = db.query(PayrollDisbursement).join(PayrollEntry, PayrollEntry.id == PayrollDisbursement.entry_id).filter(
        PayrollEntry.run_id == run.id).order_by(PayrollDisbursement.attempt.desc()).all()
    latest = {}
    for record in records:
        latest.setdefault(record.entry_id, record)
    buckets = {name: {"count": 0, "amount": Decimal("0")} for name in
        ("Paid", "Pending", "Processing", "Failed", "Unrecorded", "NoPaymentDue", "Mismatch")}
    payable = Decimal("0")
    for entry in entries:
        due = max(entry.net, Decimal("0"))
        payable += due
        record = latest.get(entry.id)
        if record and (record.finalization_id != seal_id or record.amount != entry.net or due == 0):
            status = "Mismatch"
        elif due == 0:
            status = "NoPaymentDue"
        else:
            status = record.status if record else "Unrecorded"
        buckets[status]["count"] += 1
        buckets[status]["amount"] += due
    paid = buckets["Paid"]["amount"]
    return {"finalization_id": seal_id, "currency": period.currency, "employee_count": len(entries),
        "payable": format(payable, ".2f"), "verified_paid": format(paid, ".2f"),
        "outstanding": format(payable - paid, ".2f"),
        "statuses": {k: {"count": v["count"], "amount": format(v["amount"], ".2f")} for k, v in buckets.items()},
        "basis": "Recorded external payment evidence; not bank confirmation"}

@router.get("/finalizations/{seal_id}/entries/{entry_id}/history")
def payment_history(seal_id: int, entry_id: int, request: Request, response: Response,
                    db: Session=Depends(get_db), offset: int=Query(0, ge=0), limit: int=Query(50, ge=1, le=100)):
    authorize(request, response, db, "disbursement.reconcile")
    run, _, _ = final_snapshot(db, db.get(PayrollFinalization, seal_id))
    if not db.query(PayrollEntry).filter_by(id=entry_id, run_id=run.id).first():
        raise HTTPException(404, "Finalized payroll entry unavailable")
    rows = db.query(PayrollDisbursementEvent, PayrollDisbursement).join(
        PayrollDisbursement, PayrollDisbursement.id == PayrollDisbursementEvent.disbursement_id).filter(
        PayrollDisbursement.entry_id == entry_id, PayrollDisbursement.finalization_id == seal_id).order_by(
        PayrollDisbursementEvent.id.desc()).offset(offset).limit(limit).all()
    return [{"attempt": record.attempt, "reference": record.reference, "action": event.action,
        "version": event.version, "actor_id": event.actor_id, "created_at": event.created_at.isoformat()}
        for event, record in rows]

@router.get("")
def listing(request: Request, response: Response, db: Session=Depends(get_db),
            offset: int=Query(0, ge=0), limit: int=Query(50, ge=1, le=100)):
    authorize(request, response, db)
    return [shape(row) for row in db.query(PayrollDisbursement).order_by(PayrollDisbursement.id.desc()).offset(offset).limit(limit)]

class Batch(Payload):
    records: list[Record] = Field(min_length=1, max_length=50)

def prepare_record(db, user, payload):
    amount = Decimal(payload.amount)
    seal, entry = validate_payment_evidence(db, payload.finalization_id, payload.entry_id, amount)
    reference = payload.reference.upper()
    if db.query(PayrollDisbursement).filter_by(reference=reference).first():
        raise HTTPException(409, "Payment reference already recorded")
    if db.query(PayrollDisbursement).filter_by(entry_id=entry.id, active_slot=1).first():
        raise HTTPException(409, "Active payment evidence already exists")
    attempt = (db.query(func.max(PayrollDisbursement.attempt)).filter_by(entry_id=entry.id).scalar() or 0) + 1
    row = PayrollDisbursement(finalization_id=seal.id, entry_id=entry.id, amount=amount, method=payload.method,
        reference=reference, attempt=attempt, created_by=user.id, active_slot=1, status="Pending", version=1)
    db.add(row)
    return row

@router.post("", status_code=201)
def record(payload: Record, request: Request, response: Response, db: Session=Depends(get_db)):
    user = authorize(request, response, db, "disbursement.prepare", True)
    row = prepare_record(db, user, payload)
    save(db, user, row, "Recorded")
    return shape(row)

@router.post("/bulk", status_code=201)
def bulk_record(payload: Batch, request: Request, response: Response, db: Session=Depends(get_db)):
    user = authorize(request, response, db, "disbursement.prepare", True)
    entries = [item.entry_id for item in payload.records]
    references = [item.reference.upper() for item in payload.records]
    if len(set(entries)) != len(entries) or len(set(references)) != len(references):
        raise HTTPException(409, "Duplicate entry or reference in batch")
    if len({item.finalization_id for item in payload.records}) != 1:
        raise HTTPException(422, "Batch must belong to one finalized payroll")
    rows = []
    try:
        for index, item in enumerate(payload.records):
            try:
                row = prepare_record(db, user, item)
                append_event(db, user, row, "Recorded")
                rows.append(row)
            except HTTPException as exc:
                raise HTTPException(exc.status_code, detail={"row": index + 1, "message": exc.detail}) from exc
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Payment batch conflict; no records saved")
    except Exception:
        db.rollback()
        raise
    return {"count": len(rows), "records": [shape(row) for row in rows]}

@router.post("/{record_id}/decision")
def decision(record_id: int, payload: Decision, request: Request, response: Response, db: Session=Depends(get_db)):
    user = authorize(request, response, db, "disbursement.approve", True)
    row = db.query(PayrollDisbursement).filter_by(id=record_id).with_for_update().first()
    if row is None:
        raise HTTPException(404, "Payment evidence unavailable")
    if row.created_by == user.id:
        raise HTTPException(403, "Independent payment reviewer required")
    if row.version != payload.expected_version:
        raise HTTPException(409, "Payment evidence version changed")
    transitions = {"Pending": {"Processing", "Paid", "Failed"}, "Processing": {"Paid", "Failed"}}
    if payload.action not in transitions.get(row.status, set()):
        raise HTTPException(409, "Payment evidence transition unavailable")
    if row.reviewed_by is not None and row.reviewed_by != user.id:
        raise HTTPException(403, "Assigned independent reviewer required")
    if payload.action == "Paid":
        if payload.payment_date is None or payload.payment_date > datetime.now(timezone.utc).date():
            raise HTTPException(422, "Valid external payment date required")
    elif payload.payment_date is not None:
        raise HTTPException(422, "Payment date is only permitted for verified payment")
    validate_payment_evidence(db, row.finalization_id, row.entry_id, row.amount)
    row.status = payload.action
    row.version += 1
    row.reviewed_by = user.id
    row.reviewed_at = datetime.now(timezone.utc).replace(tzinfo=None)
    row.payment_date = payload.payment_date
    if row.status == "Failed":
        row.active_slot = None
    save(db, user, row, payload.action)
    return shape(row)
