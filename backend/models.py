from datetime import datetime, date
from decimal import Decimal
from sqlalchemy import Date, Numeric

from sqlalchemy import LargeBinary, CheckConstraint, Boolean, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from database import Base


class Employee(Base):
    __tablename__ = "employees"

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    employee_id: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(150))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    department: Mapped[str] = mapped_column(String(100))
    designation: Mapped[str] = mapped_column(String(100))
    employment_type: Mapped[str] = mapped_column(String(50))
    date_of_joining: Mapped[datetime] = mapped_column(DateTime)
    status: Mapped[str] = mapped_column(String(50), default="Active")
    location: Mapped[str | None] = mapped_column(String(150), nullable=True)
    manager: Mapped[str | None] = mapped_column(String(150), nullable=True)
    performance_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    skills: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class EmployeeLifecycle(Base):
    __tablename__ = "employee_lifecycle"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    employee_id: Mapped[int] = mapped_column(Integer, ForeignKey("employees.id"), unique=True, index=True)
    lifecycle_status: Mapped[str] = mapped_column(String(50), default="Active")
    exit_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    exit_reason: Mapped[str | None] = mapped_column(String(150), nullable=True)
    exit_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class Candidate(Base):
    __tablename__ = "candidates"

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    candidate_id: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    full_name: Mapped[str] = mapped_column(String(150))
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    role: Mapped[str] = mapped_column(String(150))
    department: Mapped[str] = mapped_column(String(100))
    source: Mapped[str] = mapped_column(String(100))
    stage: Mapped[str] = mapped_column(String(50), default="Applied")
    applied_date: Mapped[datetime] = mapped_column(DateTime)
    interview_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    offer_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    hired_date: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    recruiter: Mapped[str | None] = mapped_column(String(150), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class User(Base):
    __tablename__ = "users"

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)
    token_version: Mapped[int] = mapped_column(Integer, default=1, server_default="1")

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    email: Mapped[str] = mapped_column(String(255), unique=True, index=True)
    password_hash: Mapped[str] = mapped_column(String(128))
    password_salt: Mapped[str] = mapped_column(String(64))
    role: Mapped[str] = mapped_column(String(50), default="admin")
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class UserEmployeeLink(Base):
    __tablename__ = "user_employee_links"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), unique=True, index=True)
    employee_id: Mapped[int] = mapped_column(Integer, ForeignKey("employees.id"), unique=True, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class AuditLog(Base):
    __tablename__ = "audit_logs"

    actor_role: Mapped[str | None] = mapped_column(String(50), nullable=True, index=True)
    before_data: Mapped[str | None] = mapped_column(Text, nullable=True)
    after_data: Mapped[str | None] = mapped_column(Text, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    result: Mapped[str] = mapped_column(String(20), default="allowed", server_default="allowed", index=True)

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )

    actor_user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    actor_email: Mapped[str] = mapped_column(
        String(255),
        index=True,
    )

    action: Mapped[str] = mapped_column(
        String(100),
        index=True,
    )

    module: Mapped[str] = mapped_column(
        String(100),
        index=True,
    )

    target_type: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    target_id: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    details: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        index=True,
    )


class PerformanceGoal(Base):
    __tablename__ = "performance_goals"

    deleted_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True, index=True)

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        index=True,
    )

    employee_id: Mapped[int] = mapped_column(
        Integer,
        ForeignKey("employees.id"),
        index=True,
    )

    title: Mapped[str] = mapped_column(
        String(200),
    )

    description: Mapped[str | None] = mapped_column(
        Text,
        nullable=True,
    )

    category: Mapped[str] = mapped_column(
        String(100),
        default="General",
    )

    cycle: Mapped[str] = mapped_column(
        String(100),
        default="2026",
        index=True,
    )

    due_date: Mapped[datetime | None] = mapped_column(
        DateTime,
        nullable=True,
    )

    progress: Mapped[int] = mapped_column(
        Integer,
        default=0,
    )

    status: Mapped[str] = mapped_column(
        String(50),
        default="Not Started",
        index=True,
    )

    priority: Mapped[str] = mapped_column(
        String(50),
        default="Medium",
    )

    created_by_user_id: Mapped[int | None] = mapped_column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
    )

    updated_at: Mapped[datetime] = mapped_column(
        DateTime,
        default=datetime.utcnow,
        onupdate=datetime.utcnow,
    )


class OnboardingPlan(Base):
    __tablename__ = "onboarding_plans"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    employee_id: Mapped[int] = mapped_column(Integer, ForeignKey("employees.id"), unique=True, index=True)
    role_title: Mapped[str] = mapped_column(String(150))
    department: Mapped[str] = mapped_column(String(100))
    experience_level: Mapped[str] = mapped_column(String(50), default="Mid-Level")
    mentor_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    focus_areas: Mapped[str | None] = mapped_column(Text, nullable=True)
    ai_summary: Mapped[str | None] = mapped_column(Text, nullable=True)
    target_date_30: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    target_date_60: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    target_date_90: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    status: Mapped[str] = mapped_column(String(50), default="In Progress")
    progress: Mapped[int] = mapped_column(Integer, default=0)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class OnboardingTask(Base):
    __tablename__ = "onboarding_tasks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    plan_id: Mapped[int] = mapped_column(Integer, ForeignKey("onboarding_plans.id", ondelete="CASCADE"), index=True)
    phase: Mapped[str] = mapped_column(String(20), index=True)
    title: Mapped[str] = mapped_column(String(255))
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    category: Mapped[str] = mapped_column(String(50), default="Technical")
    due_day: Mapped[int] = mapped_column(Integer, default=30)
    is_completed: Mapped[bool] = mapped_column(Boolean, default=False)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

class PasswordResetToken(Base):
    __tablename__ = "password_reset_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id"), index=True)
    token_hash: Mapped[str] = mapped_column(String(128), unique=True, index=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    used_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class PeopleFrictionAction(Base):
    __tablename__ = "people_friction_actions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    finding_id: Mapped[str] = mapped_column(String(120), unique=True, index=True)
    status: Mapped[str] = mapped_column(String(32), default="open", index=True)
    owner: Mapped[str | None] = mapped_column(String(150), nullable=True)
    due_date: Mapped[str | None] = mapped_column(String(20), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_by: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class DemoRequest(Base):
    __tablename__ = "demo_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    full_name: Mapped[str] = mapped_column(String(150))
    work_email: Mapped[str] = mapped_column(String(255), index=True)
    company_name: Mapped[str] = mapped_column(String(150))
    company_size: Mapped[str] = mapped_column(String(50))
    role: Mapped[str] = mapped_column(String(120))
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    email_sent: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class UserSession(Base):
    __tablename__ = "user_sessions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    session_id: Mapped[str] = mapped_column(String(64), unique=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"))
    token_hash: Mapped[str] = mapped_column(String(128), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    ip_address: Mapped[str | None] = mapped_column(String(64), nullable=True)
    user_agent: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    last_seen_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Role(Base):
    __tablename__ = "roles"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    key: Mapped[str] = mapped_column(String(50), unique=True)
    label: Mapped[str] = mapped_column(String(100))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Permission(Base):
    __tablename__ = "permissions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    key: Mapped[str] = mapped_column(String(100), unique=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class RolePermission(Base):
    __tablename__ = "role_permissions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    role_id: Mapped[int] = mapped_column(Integer, ForeignKey("roles.id", ondelete="CASCADE"))
    permission_id: Mapped[int] = mapped_column(Integer, ForeignKey("permissions.id", ondelete="CASCADE"))


class FieldPolicy(Base):
    __tablename__ = "field_policies"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    field_key: Mapped[str] = mapped_column(String(100), unique=True)
    employee_visible: Mapped[bool] = mapped_column(Boolean, default=False)
    employee_editable: Mapped[bool] = mapped_column(Boolean, default=False)
    requires_approval: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class EmployeeChangeEvent(Base):
    __tablename__ = "employee_change_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(Integer, ForeignKey("employees.id", ondelete="CASCADE"))
    changed_by_user_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    actor_role_label: Mapped[str] = mapped_column(String(50), default='HR')
    field_key: Mapped[str] = mapped_column(String(100))
    old_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    new_value: Mapped[str | None] = mapped_column(Text, nullable=True)
    employee_visible: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(Integer, ForeignKey("users.id", ondelete="CASCADE"))
    type: Mapped[str] = mapped_column(String(60))
    title: Mapped[str] = mapped_column(String(200))
    message: Mapped[str] = mapped_column(Text)
    payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class CorrectionRequest(Base):
    __tablename__ = "correction_requests"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(Integer, ForeignKey("employees.id", ondelete="CASCADE"))
    field_key: Mapped[str] = mapped_column(String(100))
    proposed_value: Mapped[str] = mapped_column(Text)
    reason: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(32), default='Open')
    decided_by: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    decision_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class FrictionSignal(Base):
    __tablename__ = "friction_signals"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    department: Mapped[str] = mapped_column(String(100))
    severity: Mapped[str] = mapped_column(String(32), default='Medium')
    status: Mapped[str] = mapped_column(String(32), default='Open')
    summary: Mapped[str] = mapped_column(Text)
    resolution_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    owner_user_id: Mapped[int | None] = mapped_column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class FrictionTaskDependency(Base):
    """Explicit HR-confirmed prerequisite links within one onboarding plan."""
    __tablename__ = "friction_task_dependencies"
    __table_args__ = (UniqueConstraint("prerequisite_id", "dependent_id", name="uq_friction_task_dependency"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    prerequisite_id: Mapped[int] = mapped_column(Integer, ForeignKey("onboarding_tasks.id", ondelete="CASCADE"), index=True)
    dependent_id: Mapped[int] = mapped_column(Integer, ForeignKey("onboarding_tasks.id", ondelete="CASCADE"), index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class PerformanceObjective(Base):
    __tablename__ = "performance_objectives"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    cycle: Mapped[str] = mapped_column(String(100), index=True)
    department: Mapped[str | None] = mapped_column(String(100), nullable=True)
    parent_id: Mapped[int | None] = mapped_column(ForeignKey("performance_objectives.id"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class PerformanceKeyResult(Base):
    __tablename__ = "performance_key_results"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    objective_id: Mapped[int] = mapped_column(ForeignKey("performance_objectives.id"), index=True)
    goal_id: Mapped[int] = mapped_column(ForeignKey("performance_goals.id"), unique=True)
    metric: Mapped[str] = mapped_column(String(150))
    target: Mapped[int] = mapped_column(Integer)
    actual: Mapped[int] = mapped_column(Integer, default=0)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class HROperationRequest(Base):
    __tablename__ = "hr_requests"
    __table_args__ = (
        CheckConstraint("status IN ('Submitted','Assigned','In Progress','Resolved','Closed','Cancelled')", name="ck_hr_request_status"),
        CheckConstraint("priority IN ('Low','Medium','High')", name="ck_hr_request_priority"),
        CheckConstraint("version >= 1", name="ck_hr_request_version"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    assigned_to: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True, index=True)
    category: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    priority: Mapped[str] = mapped_column(String(10), default="Medium")
    status: Mapped[str] = mapped_column(String(20), default="Submitted", index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class HROperationEvent(Base):
    __tablename__ = "hr_request_events"
    __table_args__ = (UniqueConstraint("request_id", "version", name="uq_hr_event_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("hr_requests.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(30))
    previous_status: Mapped[str | None] = mapped_column(String(20), nullable=True)
    status: Mapped[str] = mapped_column(String(20))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HRRequestComment(Base):
    __tablename__ = "hr_request_comments"
    __table_args__ = (CheckConstraint("visibility IN ('public','internal')", name="ck_hr_comment_visibility"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("hr_requests.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    visibility: Mapped[str] = mapped_column(String(10))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HRDocumentTemplate(Base):
    __tablename__ = "hr_document_templates"
    __table_args__ = (UniqueConstraint("name", "version", name="uq_hr_template_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    version: Mapped[int] = mapped_column(Integer)
    body: Mapped[str] = mapped_column(Text)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HRDocument(Base):
    __tablename__ = "hr_documents"
    __table_args__ = (CheckConstraint("status IN ('Draft','Issued','Revoked')", name="ck_hr_document_status"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("hr_document_templates.id"))
    title: Mapped[str] = mapped_column(String(200))
    status: Mapped[str] = mapped_column(String(20), default="Draft", index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HRDocumentVersion(Base):
    __tablename__ = "hr_document_versions"
    __table_args__ = (UniqueConstraint("document_id", "version", name="uq_hr_document_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("hr_documents.id"), index=True)
    version: Mapped[int] = mapped_column(Integer)
    rendered_body: Mapped[str] = mapped_column(Text)
    pdf_bytes: Mapped[bytes] = mapped_column(LargeBinary)
    sha256: Mapped[str] = mapped_column(String(64))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HRDocumentProvenance(Base):
    """Immutable template attribution for versions created after V10.8.
    Missing attribution on older versions is deliberately unknown.
    """
    __tablename__ = "hr_document_provenance"
    version_id: Mapped[int] = mapped_column(ForeignKey("hr_document_versions.id"), primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("hr_document_templates.id"))
    template_version: Mapped[int] = mapped_column(Integer)
    template_sha256: Mapped[str] = mapped_column(String(64))


class HRDocumentEvent(Base):
    __tablename__ = "hr_document_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("hr_documents.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(30))
    reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HRApprovalWorkflow(Base):
    __tablename__ = "hr_approval_workflows"
    __table_args__ = (UniqueConstraint("name", "version", name="uq_hr_workflow_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    version: Mapped[int] = mapped_column(Integer)
    approver_ids: Mapped[str] = mapped_column(Text)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HRWorkItem(Base):
    __tablename__ = "hr_work_items"
    __table_args__ = (
        CheckConstraint("kind IN ('Approval','Task')", name="ck_hr_work_kind"),
        CheckConstraint("status IN ('Pending','In Progress','Approved','Rejected','Completed','Cancelled')", name="ck_hr_work_status"),
        CheckConstraint("priority IN ('Low','Medium','High')", name="ck_hr_work_priority"),
        CheckConstraint("version >= 1 AND step >= 0", name="ck_hr_work_version"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(200))
    description: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(String(10))
    status: Mapped[str] = mapped_column(String(20), default="Pending", index=True)
    priority: Mapped[str] = mapped_column(String(10))
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    workflow_id: Mapped[int | None] = mapped_column(ForeignKey("hr_approval_workflows.id"), nullable=True)
    step: Mapped[int] = mapped_column(Integer, default=0)
    version: Mapped[int] = mapped_column(Integer, default=1)
    due_at: Mapped[datetime] = mapped_column(DateTime, index=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HRWorkDependency(Base):
    __tablename__ = "hr_work_dependencies"
    __table_args__ = (UniqueConstraint("item_id", "prerequisite_id", name="uq_hr_work_dependency"),
                      CheckConstraint("item_id != prerequisite_id", name="ck_hr_work_no_self"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("hr_work_items.id"), index=True)
    prerequisite_id: Mapped[int] = mapped_column(ForeignKey("hr_work_items.id"))


class HRWorkEvent(Base):
    __tablename__ = "hr_work_events"
    __table_args__ = (UniqueConstraint("item_id", "version", name="uq_hr_work_event_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    item_id: Mapped[int] = mapped_column(ForeignKey("hr_work_items.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(32))
    reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HROffboardingCase(Base):
    __tablename__ = "hr_offboarding_cases"
    __table_args__ = (
        UniqueConstraint("employee_id", "active_slot", name="uq_hr_exit_active_slot"),
        CheckConstraint("status IN ('Open','Review','Completed','Cancelled')", name="ck_hr_exit_status"),
        CheckConstraint("(status IN ('Open','Review') AND active_slot = 1 AND active_slot IS NOT NULL) OR (status IN ('Completed','Cancelled') AND active_slot IS NULL)", name="ck_hr_exit_slot"),
        CheckConstraint("version >= 1", name="ck_hr_exit_version"),
        CheckConstraint("last_day >= notice_date", name="ck_hr_exit_dates"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    active_slot: Mapped[int | None] = mapped_column(Integer, nullable=True, default=1)
    status: Mapped[str] = mapped_column(String(20), default="Open", index=True)
    separation_type: Mapped[str] = mapped_column(String(30))
    notice_date: Mapped[datetime] = mapped_column(DateTime)
    last_day: Mapped[datetime] = mapped_column(DateTime, index=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    submitted_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HROffboardingClearance(Base):
    __tablename__ = "hr_offboarding_clearances"
    __table_args__ = (
        UniqueConstraint("case_id", "category", name="uq_hr_exit_clearance"),
        CheckConstraint("status IN ('Pending','Confirmed','Not Applicable')", name="ck_hr_exit_clearance"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("hr_offboarding_cases.id"), index=True)
    category: Mapped[str] = mapped_column(String(40))
    department: Mapped[str] = mapped_column(String(40))
    owner_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(20), default="Pending")
    evidence: Mapped[str | None] = mapped_column(Text, nullable=True)


class HROffboardingFeedback(Base):
    __tablename__ = "hr_offboarding_feedback"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("hr_offboarding_cases.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    body: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class HROffboardingDocument(Base):
    __tablename__ = "hr_offboarding_documents"
    __table_args__ = (UniqueConstraint("case_id", "document_id", name="uq_hr_exit_document"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("hr_offboarding_cases.id"), index=True)
    document_id: Mapped[int] = mapped_column(ForeignKey("hr_documents.id"))
    document_version: Mapped[int] = mapped_column(Integer)


class HROffboardingEvent(Base):
    __tablename__ = "hr_offboarding_events"
    __table_args__ = (UniqueConstraint("case_id", "version", name="uq_hr_exit_event"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("hr_offboarding_cases.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# V11.2: payroll metadata only; no salary or banking data in the foundation.
class PayrollAccessGrant(Base):
    __tablename__ = "payroll_access_grants"
    __table_args__ = (UniqueConstraint("user_id", "capability", name="uq_payroll_grant"),
        CheckConstraint("capability IN ('period.read','period.manage','compensation.read','compensation.manage','run.prepare','run.approve','run.finalize','audit.read','payslip.read')", name="ck_payroll_capability"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    capability: Mapped[str] = mapped_column(String(40))
    granted_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

class PayrollPeriod(Base):
    __tablename__ = "payroll_periods"
    __table_args__ = (UniqueConstraint("year", "month", "currency", name="uq_payroll_period"),
        CheckConstraint("month BETWEEN 1 AND 12", name="ck_payroll_month"),
        CheckConstraint("year BETWEEN 2000 AND 2100", name="ck_payroll_year"),
        CheckConstraint("currency = 'INR'", name="ck_payroll_currency"),
        CheckConstraint("status IN ('Open','Locked')", name="ck_payroll_period_status"),
        CheckConstraint("version >= 1", name="ck_payroll_period_version"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    year: Mapped[int] = mapped_column(Integer)
    month: Mapped[int] = mapped_column(Integer)
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    status: Mapped[str] = mapped_column(String(12), default="Open")
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class PayrollEvent(Base):
    __tablename__ = "payroll_events"
    __table_args__ = (UniqueConstraint("period_id","version",name="uq_payroll_period_event"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    period_id: Mapped[int] = mapped_column(ForeignKey("payroll_periods.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(32))
    version: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# V11.3: immutable fixed-monthly salary configuration in INR.
class SalaryComponent(Base):
    __tablename__ = "salary_components"
    __table_args__ = (CheckConstraint("kind IN ('Earning','Deduction','EmployerContribution')", name="ck_salary_component_kind"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True)
    name: Mapped[str] = mapped_column(String(100))
    kind: Mapped[str] = mapped_column(String(24))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))

class SalaryStructureVersion(Base):
    __tablename__ = "salary_structure_versions"
    __table_args__ = (UniqueConstraint("code","version",name="uq_salary_structure_version"),
        CheckConstraint("version >= 1",name="ck_salary_structure_version"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(100))
    version: Mapped[int] = mapped_column(Integer)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class SalaryStructureLine(Base):
    __tablename__ = "salary_structure_lines"
    __table_args__ = (UniqueConstraint("structure_id","component_id",name="uq_salary_structure_line"),
        CheckConstraint("amount >= 0 AND amount <= 9999999999.99",name="ck_salary_line_amount"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    structure_id: Mapped[int] = mapped_column(ForeignKey("salary_structure_versions.id"), index=True)
    component_id: Mapped[int] = mapped_column(ForeignKey("salary_components.id"))
    amount: Mapped[Decimal] = mapped_column(Numeric(12,2))

class EmployeeCompensation(Base):
    __tablename__ = "employee_compensation"
    __table_args__ = (UniqueConstraint("employee_id","effective_from",name="uq_employee_compensation_date"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    structure_id: Mapped[int] = mapped_column(ForeignKey("salary_structure_versions.id"))
    effective_from: Mapped[date] = mapped_column(Date)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class CompensationEvent(Base):
    __tablename__ = "compensation_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(32))
    target_id: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# Store V11.4 money as integer paise on both database engines.
# SQLAlchemy presents Decimal rupees to the calculation engine.
from sqlalchemy import BigInteger
from sqlalchemy.types import TypeDecorator

class PayrollPaise(TypeDecorator):
    impl = BigInteger
    cache_ok = True

    def process_bind_param(self, value, dialect):
        if value is None:
            return None
        paise = Decimal(value) * 100
        if not paise.is_finite() or paise != paise.to_integral_value():
            raise ValueError("Payroll amount must contain whole paise")
        return int(paise)

    def process_result_value(self, value, dialect):
        return None if value is None else Decimal(value).scaleb(-2)

# V11.4: each calculation is an immutable candidate snapshot, never a payment.
class PayrollRun(Base):
    __tablename__ = "payroll_runs"
    __table_args__ = (UniqueConstraint("period_id","revision",name="uq_payroll_run_revision"),
        CheckConstraint("revision >= 1",name="ck_payroll_run_revision"),
        CheckConstraint("status IN ('Calculated','Blocked')",name="ck_payroll_run_status"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    period_id: Mapped[int] = mapped_column(ForeignKey("payroll_periods.id"), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    period_version: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16))
    policy: Mapped[str] = mapped_column(String(50), default="FULL_MONTH_ONLY_V1")
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class PayrollEntry(Base):
    __tablename__ = "payroll_entries"
    __table_args__ = (UniqueConstraint("run_id","employee_id",name="uq_payroll_entry_employee"),
        CheckConstraint("status IN ('Calculated','Blocked')",name="ck_payroll_entry_status"),
        CheckConstraint("(status='Blocked' AND gross IS NULL AND deductions IS NULL AND employer IS NULL AND net IS NULL) OR (status='Calculated' AND gross IS NOT NULL AND deductions IS NOT NULL AND employer IS NOT NULL AND net IS NOT NULL AND gross >= 0 AND deductions >= 0 AND employer >= 0 AND net >= 0 AND net = gross-deductions)",name="ck_payroll_entry_totals"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("payroll_runs.id"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    employee_code: Mapped[str] = mapped_column(String(50))
    employee_name: Mapped[str] = mapped_column(String(150))
    compensation_id: Mapped[int | None] = mapped_column(ForeignKey("employee_compensation.id"), nullable=True)
    structure_id: Mapped[int | None] = mapped_column(ForeignKey("salary_structure_versions.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(16))
    issue: Mapped[str | None] = mapped_column(String(50), nullable=True)
    gross: Mapped[Decimal | None] = mapped_column(PayrollPaise(), nullable=True)
    deductions: Mapped[Decimal | None] = mapped_column(PayrollPaise(), nullable=True)
    employer: Mapped[Decimal | None] = mapped_column(PayrollPaise(), nullable=True)
    net: Mapped[Decimal | None] = mapped_column(PayrollPaise(), nullable=True)

class PayrollEntryLine(Base):
    __tablename__ = "payroll_entry_lines"
    __table_args__ = (CheckConstraint("amount >= 0",name="ck_payroll_entry_line_amount"),
        CheckConstraint("kind IN ('Earning','Deduction','EmployerContribution')",name="ck_payroll_entry_line_kind"),
        CheckConstraint("source IN ('Structure','Adjustment')",name="ck_payroll_entry_line_source"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("payroll_entries.id"), index=True)
    code: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(100))
    kind: Mapped[str] = mapped_column(String(24))
    source: Mapped[str] = mapped_column(String(16))
    amount: Mapped[Decimal] = mapped_column(PayrollPaise())

class PayrollAdjustment(Base):
    __tablename__ = "payroll_adjustments"
    __table_args__ = (UniqueConstraint("period_id","reference",name="uq_payroll_adjustment_reference"),
        CheckConstraint("amount > 0 AND amount <= 999999999999",name="ck_payroll_adjustment_amount"),
        CheckConstraint("kind IN ('Earning','Deduction')",name="ck_payroll_adjustment_kind"))
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    period_id: Mapped[int] = mapped_column(ForeignKey("payroll_periods.id"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    reference: Mapped[str] = mapped_column(String(40))
    kind: Mapped[str] = mapped_column(String(24))
    category: Mapped[str] = mapped_column(String(24))
    amount: Mapped[Decimal] = mapped_column(PayrollPaise())
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    voided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    voided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

class PayrollRunEvent(Base):
    __tablename__ = "payroll_run_events"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    period_id: Mapped[int] = mapped_column(ForeignKey("payroll_periods.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(32))
    target_id: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# V11.5 governance is separate from immutable calculation snapshots.
class PayrollApproval(Base):
    __tablename__ = "payroll_approvals"
    __table_args__ = (
        UniqueConstraint("run_id",name="uq_payroll_approval_run"),
        UniqueConstraint("period_id","active_slot",name="uq_payroll_approval_active"),
        CheckConstraint("status IN ('Submitted','UnderReview','Rejected','Approved','Finalized')",name="ck_payroll_approval_status"),
        CheckConstraint("version >= 1",name="ck_payroll_approval_version"),
        CheckConstraint("(status='Rejected' AND active_slot IS NULL) OR (status<>'Rejected' AND active_slot=1 AND active_slot IS NOT NULL)",name="ck_payroll_approval_slot"),
        CheckConstraint("reviewer_id IS NULL OR reviewer_id <> submitted_by",name="ck_payroll_approval_independent"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("payroll_runs.id"), index=True)
    period_id: Mapped[int] = mapped_column(ForeignKey("payroll_periods.id"), index=True)
    active_slot: Mapped[int | None] = mapped_column(Integer, nullable=True, default=1)
    status: Mapped[str] = mapped_column(String(20))
    version: Mapped[int] = mapped_column(Integer, default=1)
    submitted_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    snapshot_digest: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class PayrollApprovalEvent(Base):
    __tablename__ = "payroll_approval_events"
    __table_args__ = (UniqueConstraint("approval_id","version",name="uq_payroll_approval_event_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    approval_id: Mapped[int] = mapped_column(ForeignKey("payroll_approvals.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(24))
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class PayrollFinalization(Base):
    __tablename__ = "payroll_finalizations"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    approval_id: Mapped[int] = mapped_column(ForeignKey("payroll_approvals.id"), unique=True)
    period_id: Mapped[int] = mapped_column(ForeignKey("payroll_periods.id"), unique=True)
    run_id: Mapped[int] = mapped_column(ForeignKey("payroll_runs.id"), unique=True)
    finalized_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    snapshot_digest: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# V11.6: immutable document bytes and separate one-time publication.
class PayrollPayslip(Base):
    __tablename__ = "payroll_payslips"
    __table_args__ = (
        UniqueConstraint("finalization_id","employee_id",name="uq_payslip_finalization_employee"),
        CheckConstraint("length(sha256)=64 AND length(snapshot_digest)=64",name="ck_payslip_digest"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    finalization_id: Mapped[int] = mapped_column(ForeignKey("payroll_finalizations.id"), index=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("payroll_entries.id"), unique=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    pdf_bytes: Mapped[bytes] = mapped_column(LargeBinary)
    sha256: Mapped[str] = mapped_column(String(64))
    snapshot_digest: Mapped[str] = mapped_column(String(64))
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class PayrollPayslipPublication(Base):
    __tablename__ = "payroll_payslip_publications"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    payslip_id: Mapped[int] = mapped_column(ForeignKey("payroll_payslips.id"), unique=True)
    published_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

class PayrollPayslipEvent(Base):
    __tablename__ = "payroll_payslip_events"
    __table_args__ = (CheckConstraint("action IN ('Generated','Published','Downloaded')",name="ck_payslip_event_action"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    payslip_id: Mapped[int] = mapped_column(ForeignKey("payroll_payslips.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(16))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# V11.7.1: external payment evidence only; no transfer execution.
class PayrollDisbursement(Base):
    __tablename__ = "payroll_disbursements"
    __table_args__ = (
        UniqueConstraint("entry_id", "attempt", name="uq_disbursement_attempt"),
        UniqueConstraint("entry_id", "active_slot", name="uq_disbursement_active"),
        UniqueConstraint("reference", name="uq_disbursement_reference"),
        CheckConstraint("attempt >= 1 AND version >= 1", name="ck_disbursement_version"),
        CheckConstraint("amount > 0 AND amount <= 999999999999", name="ck_disbursement_amount"),
        CheckConstraint("currency = 'INR'", name="ck_disbursement_currency"),
        CheckConstraint("method IN ('BankTransfer','Cheque','Other')", name="ck_disbursement_method"),
        CheckConstraint("length(trim(reference)) > 0", name="ck_disbursement_reference"),
        CheckConstraint("status IN ('Pending','Processing','Paid','Failed')", name="ck_disbursement_status"),
        CheckConstraint("(status='Failed' AND active_slot IS NULL) OR (status<>'Failed' AND active_slot IS NOT NULL AND active_slot=1)", name="ck_disbursement_slot"),
        CheckConstraint("reviewed_by IS NULL OR reviewed_by <> created_by", name="ck_disbursement_checker"),
        CheckConstraint("(status='Pending' AND reviewed_by IS NULL AND reviewed_at IS NULL) OR (status<>'Pending' AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)", name="ck_disbursement_review"),
        CheckConstraint("(status='Paid' AND payment_date IS NOT NULL) OR (status<>'Paid' AND payment_date IS NULL)", name="ck_disbursement_paid_date"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    finalization_id: Mapped[int] = mapped_column(ForeignKey("payroll_finalizations.id"), index=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("payroll_entries.id"), index=True)
    attempt: Mapped[int] = mapped_column(Integer, default=1)
    active_slot: Mapped[int | None] = mapped_column(Integer, nullable=True, default=1)
    amount: Mapped[Decimal] = mapped_column(PayrollPaise())
    currency: Mapped[str] = mapped_column(String(3), default="INR")
    method: Mapped[str] = mapped_column(String(20))
    reference: Mapped[str] = mapped_column(String(120))
    status: Mapped[str] = mapped_column(String(16), default="Pending")
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    reviewed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    payment_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class PayrollDisbursementEvent(Base):
    __tablename__ = "payroll_disbursement_events"
    __table_args__ = (
        UniqueConstraint("disbursement_id", "version", name="uq_disbursement_event_version"),
        CheckConstraint("version >= 1", name="ck_disbursement_event_version"),
        CheckConstraint("action IN ('Recorded','Processing','Paid','Failed')", name="ck_disbursement_event_action"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    disbursement_id: Mapped[int] = mapped_column(ForeignKey("payroll_disbursements.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(16))
    reason: Mapped[str | None] = mapped_column(String(500), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


# Separate grants preserve the existing payroll capability constraint on upgrades.
class PayrollDisbursementGrant(Base):
    __tablename__ = "payroll_disbursement_grants"
    __table_args__ = (
        UniqueConstraint("user_id", "capability", name="uq_disbursement_grant"),
        CheckConstraint("capability IN ('disbursement.read','disbursement.prepare','disbursement.approve','disbursement.reconcile')", name="ck_disbursement_grant_cap"),
        CheckConstraint("user_id <> granted_by", name="ck_disbursement_grant_independent"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    capability: Mapped[str] = mapped_column(String(40))
    granted_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)

# V13 Attendance & Leave. New additive tables only.
class AttendanceReportingLink(Base):
    __tablename__ = "attendance_reporting_links"
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), primary_key=True)
    manager_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)


class AttendanceRecord(Base):
    __tablename__ = "attendance_records"
    __table_args__ = (
        UniqueConstraint("employee_id", "work_date", name="uq_attendance_employee_day"),
        CheckConstraint("check_out_at IS NULL OR check_out_at >= check_in_at", name="ck_attendance_time_order"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    work_date: Mapped[date] = mapped_column(Date, index=True)
    check_in_at: Mapped[datetime] = mapped_column(DateTime)
    check_out_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class LeaveType(Base):
    __tablename__ = "attendance_leave_types"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(32), unique=True)
    label: Mapped[str] = mapped_column(String(100))
    active: Mapped[bool] = mapped_column(Boolean, default=True)


class LeaveAllocation(Base):
    __tablename__ = "attendance_leave_allocations"
    __table_args__ = (
        UniqueConstraint("employee_id", "leave_type_id", "year", name="uq_leave_allocation_employee_type_year"),
        CheckConstraint("allocated_days >= 0 AND allocated_days <= 366", name="ck_leave_allocation_days"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    leave_type_id: Mapped[int] = mapped_column(ForeignKey("attendance_leave_types.id"))
    year: Mapped[int] = mapped_column(Integer)
    allocated_days: Mapped[int] = mapped_column(Integer)


class LeaveRequest(Base):
    __tablename__ = "attendance_leave_requests"
    __table_args__ = (
        CheckConstraint("end_date >= start_date AND days > 0", name="ck_leave_request_dates"),
        CheckConstraint("status IN ('Pending','Approved','Rejected','Cancelled')", name="ck_leave_request_status"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    leave_type_id: Mapped[int] = mapped_column(ForeignKey("attendance_leave_types.id"))
    start_date: Mapped[date] = mapped_column(Date, index=True)
    end_date: Mapped[date] = mapped_column(Date)
    days: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(String(16), default="Pending", index=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)

# V14 Compliance & Policies: immutable policy revisions, explicit receipts.
class CompliancePolicy(Base):
    __tablename__ = "compliance_policies"
    __table_args__ = (
        UniqueConstraint("code", "revision", name="uq_compliance_policy_revision"),
        CheckConstraint("revision >= 1", name="ck_compliance_policy_revision"),
        CheckConstraint("status IN ('Draft','Published','Archived')", name="ck_compliance_policy_status"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(40), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    title: Mapped[str] = mapped_column(String(160))
    category: Mapped[str] = mapped_column(String(80))
    body: Mapped[str] = mapped_column(Text)
    due_date: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16), default="Draft", index=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    published_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    archived_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class PolicyAcknowledgement(Base):
    __tablename__ = "compliance_policy_acknowledgements"
    __table_args__ = (UniqueConstraint("policy_id", "employee_id", name="uq_policy_ack_employee"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    policy_id: Mapped[int] = mapped_column(ForeignKey("compliance_policies.id"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    actor_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    acknowledged_at: Mapped[datetime] = mapped_column(DateTime)

# V15 Pulse & Surveys: no individual answer rows or free-text responses.
class PulseSurvey(Base):
    __tablename__ = "pulse_surveys"
    __table_args__ = (
        CheckConstraint("status IN ('Draft','Open','Closed')", name="ck_pulse_status"),
        CheckConstraint("question_set = 1", name="ck_pulse_question_set"),
        CheckConstraint("eligible_count >= 0 AND response_count >= 0 AND response_count <= eligible_count", name="ck_pulse_counts"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    title: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(String(1000))
    deadline: Mapped[date] = mapped_column(Date)
    question_set: Mapped[int] = mapped_column(Integer, default=1)
    status: Mapped[str] = mapped_column(String(16), default="Draft", index=True)
    eligible_count: Mapped[int] = mapped_column(Integer, default=0)
    response_count: Mapped[int] = mapped_column(Integer, default=0)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    opened_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    closed_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)


class PulseEligibility(Base):
    __tablename__ = "pulse_eligibilities"
    __table_args__ = (UniqueConstraint("survey_id", "employee_id", name="uq_pulse_eligible_employee"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    survey_id: Mapped[int] = mapped_column(ForeignKey("pulse_surveys.id"), index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    submitted: Mapped[bool] = mapped_column(Boolean, default=False)


class PulseAggregate(Base):
    __tablename__ = "pulse_aggregates"
    __table_args__ = (
        UniqueConstraint("survey_id", "question_key", name="uq_pulse_question"),
        CheckConstraint("score_sum >= 0", name="ck_pulse_score_sum"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    survey_id: Mapped[int] = mapped_column(ForeignKey("pulse_surveys.id"), index=True)
    question_key: Mapped[str] = mapped_column(String(32))
    score_sum: Mapped[int] = mapped_column(Integer, default=0)

# V18 — interview scorecards are HR-authored evidence, not automatic decisions.
class InterviewScorecard(Base):
    __tablename__ = "interview_scorecards"
    __table_args__ = (
        UniqueConstraint("candidate_id", "reviewer_id", "round_number", name="uq_interview_scorecard_round_reviewer"),
        CheckConstraint("round_number >= 1 AND round_number <= 10", name="ck_interview_scorecard_round"),
        CheckConstraint("rubric_version = 1", name="ck_interview_scorecard_rubric"),
        CheckConstraint("role_knowledge BETWEEN 0 AND 5 AND problem_solving BETWEEN 0 AND 5 AND communication BETWEEN 0 AND 5 AND practical_demonstration BETWEEN 0 AND 5", name="ck_interview_scorecard_ratings"),
        CheckConstraint("role_knowledge + problem_solving + communication + practical_demonstration > 0", name="ck_interview_scorecard_assessed"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    candidate_id: Mapped[int] = mapped_column(ForeignKey("candidates.id"), index=True)
    reviewer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    round_number: Mapped[int] = mapped_column(Integer)
    rubric_version: Mapped[int] = mapped_column(Integer, default=1)
    role_knowledge: Mapped[int] = mapped_column(Integer)
    problem_solving: Mapped[int] = mapped_column(Integer)
    communication: Mapped[int] = mapped_column(Integer)
    practical_demonstration: Mapped[int] = mapped_column(Integer)
    evidence: Mapped[str] = mapped_column(String(2000))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

# Performance Engine: append-only self/manager check-ins, separate from approved KR values.
class PerformanceCheckIn(Base):
    __tablename__ = "performance_check_ins"
    __table_args__ = (
        CheckConstraint("reported_actual >= 0 AND reported_actual <= 1000000000", name="ck_performance_check_in_actual"),
        CheckConstraint("confidence IN ('On track','At risk','Blocked')", name="ck_performance_check_in_confidence"),
        UniqueConstraint("key_result_id", "submitted_by", "request_key", name="uq_performance_check_in_request"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    key_result_id: Mapped[int] = mapped_column(ForeignKey("performance_key_results.id"), index=True)
    submitted_by: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    submitter_role: Mapped[str] = mapped_column(String(16))
    request_key: Mapped[str] = mapped_column(String(64))
    reported_actual: Mapped[int] = mapped_column(Integer)
    official_actual_at_submission: Mapped[int] = mapped_column(Integer)
    target_at_submission: Mapped[int] = mapped_column(Integer)
    confidence: Mapped[str] = mapped_column(String(16))
    note: Mapped[str] = mapped_column(Text)
    blocker: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)

# HCM2: additive organisation catalogue; existing employee fields are preserved.
class OrganisationCatalogEntry(Base):
    __tablename__ = "hcm_org_catalog"
    __table_args__ = (
        UniqueConstraint("kind", "code", name="uq_hcm_org_kind_code"),
        UniqueConstraint("kind", "name_key", name="uq_hcm_org_kind_name"),
        CheckConstraint("kind IN ('department','location','job')", name="ck_hcm_org_kind"),
        CheckConstraint("version >= 1", name="ck_hcm_org_version"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    kind: Mapped[str] = mapped_column(String(20), index=True)
    code: Mapped[str] = mapped_column(String(40))
    name: Mapped[str] = mapped_column(String(150))
    name_key: Mapped[str] = mapped_column(String(150))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    version: Mapped[int] = mapped_column(Integer, default=1)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class OrganisationCatalogEvent(Base):
    __tablename__ = "hcm_org_catalog_events"
    __table_args__ = (UniqueConstraint("entry_id", "version", name="uq_hcm_org_event_version"),)
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    entry_id: Mapped[int] = mapped_column(ForeignKey("hcm_org_catalog.id"), index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(150))
    is_active: Mapped[bool] = mapped_column(Boolean)
    occurred_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

# HCM3: immutable template revisions and bindings to existing onboarding records.
class OnboardingJourneyTemplate(Base):
    __tablename__ = "hcm_journey_templates"
    __table_args__ = (
        UniqueConstraint("code", "revision", name="uq_hcm_journey_revision"),
        UniqueConstraint("code", "published_slot", name="uq_hcm_journey_published"),
        CheckConstraint("revision >= 1", name="ck_hcm_journey_revision"),
        CheckConstraint("(status = 'Published' AND published_slot = 1 AND published_slot IS NOT NULL) OR (status IN ('Draft','Archived') AND published_slot IS NULL)", name="ck_hcm_journey_status"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    code: Mapped[str] = mapped_column(String(40), index=True)
    revision: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(150))
    department: Mapped[str | None] = mapped_column(String(100), nullable=True)
    job: Mapped[str | None] = mapped_column(String(150), nullable=True)
    tasks_json: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(16), default="Draft")
    published_slot: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class OnboardingJourneyAssignment(Base):
    __tablename__ = "hcm_journey_assignments"
    __table_args__ = (
        UniqueConstraint("actor_id","request_key",name="uq_hcm_journey_request"),
        UniqueConstraint("plan_id",name="uq_hcm_journey_plan"),
        UniqueConstraint("employee_id",name="uq_hcm_journey_employee"),
    )
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("hcm_journey_templates.id"))
    plan_id: Mapped[int] = mapped_column(ForeignKey("onboarding_plans.id"))
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"))
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    request_key: Mapped[str] = mapped_column(String(64))
    preview_digest: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class OnboardingJourneyTask(Base):
    __tablename__ = "hcm_journey_tasks"
    __table_args__ = (
        UniqueConstraint("assignment_id","task_key",name="uq_hcm_journey_task_key"),
        CheckConstraint("owner_role IN ('employee','manager','hr')",name="ck_hcm_journey_task_owner"),
    )
    task_id: Mapped[int] = mapped_column(ForeignKey("onboarding_tasks.id"), primary_key=True)
    assignment_id: Mapped[int] = mapped_column(ForeignKey("hcm_journey_assignments.id"), index=True)
    task_key: Mapped[str] = mapped_column(String(40))
    owner_role: Mapped[str] = mapped_column(String(16))
    prerequisites_json: Mapped[str] = mapped_column(Text)


# HCM6: IT asset inventory, exclusive custody and immutable transition evidence.
class ITAsset(Base):
    __tablename__ = "hcm_it_assets"
    __table_args__ = (
        UniqueConstraint("tag",name="uq_hcm_asset_tag"),
        CheckConstraint("status IN ('Available','Assigned','Maintenance','Retired')",name="ck_hcm_asset_status"),
        CheckConstraint("version >= 1",name="ck_hcm_asset_version"),
    )
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    tag: Mapped[str] = mapped_column(String(40),index=True)
    name: Mapped[str] = mapped_column(String(150))
    category: Mapped[str] = mapped_column(String(30))
    serial_number: Mapped[str | None] = mapped_column(String(100),nullable=True)
    status: Mapped[str] = mapped_column(String(16),default="Available",index=True)
    version: Mapped[int] = mapped_column(Integer,default=1)
    created_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow,onupdate=datetime.utcnow)


class ITAssetCustody(Base):
    __tablename__ = "hcm_it_asset_custody"
    __table_args__ = (
        UniqueConstraint("asset_id","active_slot",name="uq_hcm_asset_active_custody"),
        CheckConstraint("(active_slot = 1 AND active_slot IS NOT NULL AND returned_at IS NULL AND returned_condition IS NULL) OR (active_slot IS NULL AND returned_at IS NOT NULL AND returned_condition IS NOT NULL)",name="ck_hcm_asset_custody_state"),
        CheckConstraint("returned_condition IS NULL OR returned_condition IN ('Good','Damaged','Missing parts')",name="ck_hcm_asset_return_condition"),
    )
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    asset_id: Mapped[int] = mapped_column(ForeignKey("hcm_it_assets.id"),index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"),index=True)
    active_slot: Mapped[int | None] = mapped_column(Integer,nullable=True)
    issued_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    issued_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)
    expected_return_date: Mapped[date | None] = mapped_column(Date,nullable=True)
    acknowledged_at: Mapped[datetime | None] = mapped_column(DateTime,nullable=True)
    returned_at: Mapped[datetime | None] = mapped_column(DateTime,nullable=True)
    returned_condition: Mapped[str | None] = mapped_column(String(20),nullable=True)


class ITAssetEvent(Base):
    __tablename__ = "hcm_it_asset_events"
    __table_args__ = (UniqueConstraint("asset_id","version",name="uq_hcm_asset_event_version"),)
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    asset_id: Mapped[int] = mapped_column(ForeignKey("hcm_it_assets.id"),index=True)
    custody_id: Mapped[int | None] = mapped_column(ForeignKey("hcm_it_asset_custody.id"),nullable=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(String(30))
    version: Mapped[int] = mapped_column(Integer)
    occurred_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)


# HCM7: benefits plan revisions and approval-only enrollment records.
class BenefitPlan(Base):
    __tablename__ = "hcm_benefit_plans"
    __table_args__ = (
        UniqueConstraint("code","plan_year","revision",name="uq_hcm_benefit_revision"),
        UniqueConstraint("code","plan_year","published_slot",name="uq_hcm_benefit_published"),
        CheckConstraint("revision >= 1",name="ck_hcm_benefit_revision"),
        CheckConstraint("(status = 'Published' AND published_slot = 1 AND published_slot IS NOT NULL) OR (status IN ('Draft','Archived') AND published_slot IS NULL)",name="ck_hcm_benefit_plan_state"),
        CheckConstraint("enrollment_start <= enrollment_end AND effective_start <= effective_end AND enrollment_end <= effective_end",name="ck_hcm_benefit_dates"),
    )
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    code: Mapped[str] = mapped_column(String(40),index=True)
    plan_year: Mapped[int] = mapped_column(Integer,index=True)
    revision: Mapped[int] = mapped_column(Integer)
    name: Mapped[str] = mapped_column(String(150))
    category: Mapped[str] = mapped_column(String(40))
    description: Mapped[str] = mapped_column(Text)
    department: Mapped[str | None] = mapped_column(String(100),nullable=True)
    job: Mapped[str | None] = mapped_column(String(150),nullable=True)
    employment_type: Mapped[str | None] = mapped_column(String(50),nullable=True)
    enrollment_start: Mapped[date] = mapped_column(Date)
    enrollment_end: Mapped[date] = mapped_column(Date)
    effective_start: Mapped[date] = mapped_column(Date)
    effective_end: Mapped[date] = mapped_column(Date)
    status: Mapped[str] = mapped_column(String(16),default="Draft",index=True)
    published_slot: Mapped[int | None] = mapped_column(Integer,nullable=True)
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)


class BenefitEnrollment(Base):
    __tablename__ = "hcm_benefit_enrollments"
    __table_args__ = (
        UniqueConstraint("employee_id","code","plan_year","active_slot",name="uq_hcm_benefit_active_enrollment"),
        CheckConstraint("(status IN ('Pending','Approved') AND active_slot = 1 AND active_slot IS NOT NULL) OR (status IN ('Rejected','Withdrawn','Cancelled') AND active_slot IS NULL)",name="ck_hcm_benefit_enrollment_state"),
        CheckConstraint("version >= 1",name="ck_hcm_benefit_enrollment_version"),
    )
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    plan_id: Mapped[int] = mapped_column(ForeignKey("hcm_benefit_plans.id"),index=True)
    employee_id: Mapped[int] = mapped_column(ForeignKey("employees.id"),index=True)
    code: Mapped[str] = mapped_column(String(40))
    plan_year: Mapped[int] = mapped_column(Integer)
    active_slot: Mapped[int | None] = mapped_column(Integer,nullable=True)
    status: Mapped[str] = mapped_column(String(16),default="Pending",index=True)
    version: Mapped[int] = mapped_column(Integer,default=1)
    requested_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    requested_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"),nullable=True)
    decided_at: Mapped[datetime | None] = mapped_column(DateTime,nullable=True)
    decision_reason: Mapped[str | None] = mapped_column(String(500),nullable=True)


class BenefitEnrollmentEvent(Base):
    __tablename__ = "hcm_benefit_enrollment_events"
    __table_args__ = (UniqueConstraint("enrollment_id","version",name="uq_hcm_benefit_event_version"),)
    id: Mapped[int] = mapped_column(Integer,primary_key=True)
    enrollment_id: Mapped[int] = mapped_column(ForeignKey("hcm_benefit_enrollments.id"),index=True)
    actor_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    version: Mapped[int] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(20))
    reason: Mapped[str | None] = mapped_column(String(500),nullable=True)
    occurred_at: Mapped[datetime] = mapped_column(DateTime,default=datetime.utcnow)
