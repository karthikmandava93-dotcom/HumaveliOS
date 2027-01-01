"""Additive review-cycle schema; raw feedback never appears in employee summaries."""
from datetime import date, datetime
from sqlalchemy import CheckConstraint, Date, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from database import Base


class ReviewCycle(Base):
    __tablename__ = "review_cycles"
    __table_args__ = (
        CheckConstraint("status IN ('Draft','Open','Closed')", name="ck_review_cycle_status"),
        CheckConstraint("period_start <= period_end AND period_end <= deadline", name="ck_review_cycle_dates"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(150))
    period_start: Mapped[date] = mapped_column(Date)
    period_end: Mapped[date] = mapped_column(Date)
    deadline: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(12), default="Draft", index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    close_reason: Mapped[str | None] = mapped_column(Text, nullable=True)


class ReviewSubject(Base):
    __tablename__ = "review_subjects"
    __table_args__ = (UniqueConstraint("cycle_id","employee_id",name="uq_review_subject"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    cycle_id: Mapped[int] = mapped_column(ForeignKey("review_cycles.id"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    released_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    released_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    released_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ReviewAssignment(Base):
    __tablename__ = "review_assignments"
    __table_args__ = (
        UniqueConstraint("subject_id","reviewer_user_id",name="uq_review_assignment"),
        CheckConstraint("relationship IN ('Self','Manager','Peer','Direct report')",name="ck_review_assignment_relationship"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("review_subjects.id"), index=True)
    reviewer_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    reviewer_employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    relationship: Mapped[str] = mapped_column(String(20))
    strengths: Mapped[str | None] = mapped_column(Text, nullable=True)
    growth: Mapped[str | None] = mapped_column(Text, nullable=True)
    evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    submitted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class ReviewEvidenceDraft(Base):
    __tablename__ = "review_evidence_drafts"
    __table_args__ = (UniqueConstraint("subject_id","revision",name="uq_review_evidence_revision"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    subject_id: Mapped[int] = mapped_column(ForeignKey("review_subjects.id"), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    mode: Mapped[str] = mapped_column(String(30), default="rules_v1")
    evidence_json: Mapped[str] = mapped_column(Text)
    draft_text: Mapped[str] = mapped_column(Text)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
