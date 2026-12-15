"""V11.7.1 database constraints on a disposable SQLite database."""
import os
import sys
from pathlib import Path
from datetime import datetime, date
from decimal import Decimal
import pytest

def test_disbursement_constraints(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "disbursement.db").as_posix()
    sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
    from database import Base, engine, SessionLocal
    from models import User, Employee, PayrollPeriod, PayrollRun, PayrollEntry, PayrollApproval, PayrollFinalization, PayrollDisbursement, PayrollDisbursementEvent
    from sqlalchemy import event, inspect
    from sqlalchemy.exc import IntegrityError

    @event.listens_for(engine, "connect")
    def foreign_keys(connection, record):
        connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        for i in (1, 2):
            db.add(User(id=i, email=f"synthetic-{i}@example.com", role="hr", password_hash="synthetic", password_salt="synthetic", is_active=True))
        db.add(Employee(id=1, employee_id="SYN-1", full_name="Synthetic Employee", email="worker@example.com", department="Test", designation="Test", employment_type="Full-Time", date_of_joining=datetime(2025,1,1)))
        db.flush()
        db.add(PayrollPeriod(id=1, year=2026, month=12, status="Locked", created_by=1))
        db.flush()
        db.add(PayrollRun(id=1, period_id=1, revision=1, period_version=1, status="Calculated", created_by=1))
        db.flush()
        db.add(PayrollEntry(id=1, run_id=1, employee_id=1, employee_code="SYN-1", employee_name="Synthetic Employee", status="Calculated", gross=Decimal("25000.11"), deductions=Decimal("0.02"), employer=Decimal("0"), net=Decimal("25000.09")))
        db.add(PayrollApproval(id=1, run_id=1, period_id=1, status="Finalized", submitted_by=1, reviewer_id=2, snapshot_digest="a"*64))
        db.flush()
        db.add(PayrollFinalization(id=1, approval_id=1, period_id=1, run_id=1, finalized_by=2, snapshot_digest="a"*64))
        db.commit()
        def make(**changes):
            values=dict(finalization_id=1, entry_id=1, attempt=1, active_slot=1, amount=Decimal("25000.09"), currency="INR", method="BankTransfer", reference="SYN-REF-1", status="Pending", created_by=1)
            values.update(changes)
            return PayrollDisbursement(**values)
        def rejected(**changes):
            with pytest.raises(IntegrityError):
                with db.begin_nested():
                    db.add(make(**changes))
                    db.flush()
        rejected(amount=Decimal("0"))
        rejected(currency="USD")
        rejected(method="Unknown")
        rejected(reference=" ")
        rejected(entry_id=999)
        rejected(finalization_id=999)
        rejected(status="Paid", reviewed_by=2, reviewed_at=datetime.utcnow())
        rejected(status="Processing", reviewed_by=1, reviewed_at=datetime.utcnow())
        row=make()
        db.add(row)
        db.flush()
        rid=row.id
        db.add(PayrollDisbursementEvent(disbursement_id=rid, actor_id=1, version=1, action="Recorded"))
        db.commit()
        assert db.get(PayrollDisbursement,rid).amount==Decimal("25000.09")
        rejected(attempt=2, reference="SYN-REF-2")
        rejected(attempt=2, active_slot=None, status="Failed", reviewed_by=2, reviewed_at=datetime.utcnow())
        row=db.get(PayrollDisbursement,rid)
        row.status="Failed"
        row.active_slot=None
        row.reviewed_by=2
        row.reviewed_at=datetime.utcnow()
        row.version=2
        db.add(PayrollDisbursementEvent(disbursement_id=rid,actor_id=2,version=2,action="Failed"))
        db.commit()
        retry=make(attempt=2,reference="SYN-REF-2")
        db.add(retry)
        db.commit()
        assert db.query(PayrollDisbursement).count()==2
        with pytest.raises(IntegrityError):
            with db.begin_nested():
                db.add(PayrollDisbursementEvent(disbursement_id=rid,actor_id=2,version=2,action="Failed"))
                db.flush()
        assert db.query(PayrollDisbursementEvent).count()==2
    assert inspect(engine).has_table("payroll_disbursement_events")
