"""V11.7: validate payment evidence against immutable finalized payroll.
Call inside the existing serialized payroll write transaction, after authorization.
This module never initiates a transfer.
"""
from decimal import Decimal
from fastapi import HTTPException
from models import PayrollFinalization, PayrollEntry
from payroll_payslip_router import final_snapshot


def verified_payment_entry(db, finalization_id: int, entry_id: int):
    seal = db.get(PayrollFinalization, finalization_id)
    run, period, rows = final_snapshot(db, seal)
    entry = db.query(PayrollEntry).filter_by(id=entry_id, run_id=run.id).one_or_none()
    if entry is None:
        raise HTTPException(404, "Finalized payroll entry unavailable")
    snapshot = next((row for row in rows if row["employee_id"] == entry.employee_id), None)
    if snapshot is None or entry.net is None or Decimal(snapshot["net"]) != entry.net:
        raise HTTPException(409, "Finalized payment entry integrity changed")
    if period.currency != "INR":
        raise HTTPException(409, "Unsupported payroll currency")
    return seal, entry


def validate_payment_evidence(db, finalization_id: int, entry_id: int, amount: Decimal):
    seal, entry = verified_payment_entry(db, finalization_id, entry_id)
    if not isinstance(amount, Decimal) or not amount.is_finite() or amount <= 0:
        raise HTTPException(422, "Positive exact payment amount required")
    if amount > Decimal("9999999999.99") or amount * 100 != (amount * 100).to_integral_value():
        raise HTTPException(422, "Payment amount must be within bounds and in whole paise")
    # Keep this release to one full settlement per entry. Partial payments and
    # mismatched evidence require a separate exception workflow, not a Paid flag.
    if amount != entry.net:
        raise HTTPException(409, "Payment amount differs from finalized net payroll")
    return seal, entry
