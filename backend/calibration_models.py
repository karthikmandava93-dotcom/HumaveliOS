"""Planning-only decisions, independent from salary/payment mutations."""
from datetime import date, datetime
from decimal import Decimal
from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from database import Base
from models import PayrollPaise


class CalibrationDecision(Base):
    __tablename__ = "calibration_decisions"
    __table_args__ = (
        UniqueConstraint("subject_id","revision",name="uq_calibration_subject_revision"),
        CheckConstraint("status IN ('Proposed','Approved','Returned')",name="ck_calibration_status"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("review_subjects.id"),index=True)
    draft_id: Mapped[int] = mapped_column(ForeignKey("review_evidence_drafts.id"))
    revision: Mapped[int] = mapped_column(Integer)
    rating: Mapped[str] = mapped_column(String(32))
    rationale: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(12),default="Proposed")
    version: Mapped[int] = mapped_column(Integer,default=1)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"),nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text,nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime,nullable=True)


class CompensationPlan(Base):
    __tablename__ = "compensation_plans"
    __table_args__ = (
        CheckConstraint("status IN ('Draft','Submitted','Approved','Returned')",name="ck_compensation_plan_status"),
        CheckConstraint("currency='INR' AND monthly_budget >= 0",name="ck_compensation_plan_budget"),
    )
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    title: Mapped[str] = mapped_column(String(150))
    cycle_id: Mapped[int] = mapped_column(ForeignKey("review_cycles.id"),index=True)
    effective_date: Mapped[date] = mapped_column(Date)
    currency: Mapped[str] = mapped_column(String(3),default="INR")
    monthly_budget: Mapped[Decimal] = mapped_column(PayrollPaise())
    status: Mapped[str] = mapped_column(String(12),default="Draft")
    version: Mapped[int] = mapped_column(Integer,default=1)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    submitted_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"),nullable=True)
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"),nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text,nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime,nullable=True)


class CompensationPlanProposal(Base):
    __tablename__ = "compensation_plan_proposals"
    __table_args__ = (
        UniqueConstraint("plan_id","subject_id","revision",name="uq_compensation_proposal_revision"),
        CheckConstraint("baseline_gross >= 0 AND proposed_gross >= baseline_gross",name="ck_compensation_proposal_amounts"),
    )
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("compensation_plans.id"),index=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("review_subjects.id"),index=True)
    calibration_id: Mapped[int] = mapped_column(ForeignKey("calibration_decisions.id"))
    compensation_id: Mapped[int] = mapped_column(ForeignKey("employee_compensation.id"))
    revision: Mapped[int] = mapped_column(Integer)
    baseline_gross: Mapped[Decimal] = mapped_column(PayrollPaise())
    proposed_gross: Mapped[Decimal] = mapped_column(PayrollPaise())
    rationale: Mapped[str] = mapped_column(Text)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)


class CompensationPlanEvent(Base):
    __tablename__ = "compensation_plan_events"
    __table_args__ = (UniqueConstraint("plan_id","version",name="uq_compensation_plan_event_version"),)
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("compensation_plans.id"),index=True)
    version: Mapped[int] = mapped_column(Integer)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(24))
    note: Mapped[str | None] = mapped_column(Text,nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)
