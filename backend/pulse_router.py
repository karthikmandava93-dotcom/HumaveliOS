"""Confidential pulse surveys: fixed questions, aggregate-only answers and closed cohorts."""
from datetime import date, datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import text, func, case
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import AuditLog, Employee, PulseSurvey, PulseEligibility, PulseAggregate, User, UserEmployeeLink

router = APIRouter(prefix="/pulse", tags=["Pulse & Surveys"])
ROLES = {"admin", "hr", "manager", "employee"}
MIN_RESPONSES = 5
# Version 1 must never be edited after launch; future templates require a new version.
QUESTIONS = (
    ("clarity", "I understand what is expected of me at work."),
    ("workload", "My workload is manageable."),
    ("support", "I receive the support I need to do my work."),
    ("belonging", "I feel respected and included at work."),
    ("growth", "I have opportunities to learn and grow."),
)


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def stamp(value):
    return value.isoformat() + "Z" if value else None


class SurveyInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    title: str = Field(min_length=1, max_length=160)
    description: str = Field(default="", max_length=1000)
    deadline: date


class Transition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["open", "close"]


class Answers(BaseModel):
    model_config = ConfigDict(extra="forbid")
    answers: dict[str, StrictInt]


def identity(request, response, db):
    response.headers["Cache-Control"] = "no-store"
    state = getattr(request.state, "user", None) or {}
    if not state.get("sub"):
        raise HTTPException(401, "Authentication required")
    user = db.query(User).filter(User.id == int(state["sub"]), User.is_active.is_(True),
                                 User.deleted_at.is_(None)).first()
    if user is None:
        raise HTTPException(401, "Session invalid")
    if user.role not in ROLES:
        raise HTTPException(403, "Pulse access denied")
    return user


def audience(db):
    return db.query(Employee.id, User.id.label("user_id")).select_from(Employee).join(
        UserEmployeeLink, UserEmployeeLink.employee_id == Employee.id
    ).join(User, User.id == UserEmployeeLink.user_id).filter(
        Employee.is_active.is_(True), Employee.deleted_at.is_(None),
        User.is_active.is_(True), User.deleted_at.is_(None), User.role.in_(ROLES))


def own_employee(db, user):
    row = audience(db).filter(User.id == user.id).first()
    return row[0] if row else None


def require_hr(user):
    if user.role != "hr":
        raise HTTPException(403, "HR authorization required")


def serialize(db):
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(77110505)"))
    elif db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    else:
        raise HTTPException(503, "Unsupported pulse write database")


def audit(db, user, action, survey_id):
    # Only HR lifecycle operations are audited. No participant-linked submission audit.
    db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
                    action="PULSE_" + action, module="Pulse & Surveys", target_type="PulseSurvey",
                    target_id=str(survey_id), result="allowed", details="Survey lifecycle event"))


def commit(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Survey operation conflict")


def verified_aggregates(db, row):
    """Never accept or publish totals inconsistent with the immutable cohort."""
    eligible, submitted = db.query(
        func.count(PulseEligibility.id),
        func.coalesce(func.sum(case((PulseEligibility.submitted.is_(True), 1), else_=0)), 0),
    ).filter(PulseEligibility.survey_id == row.id).one()
    aggregates = db.query(PulseAggregate).filter_by(survey_id=row.id).all()
    keys = {key for key, _ in QUESTIONS}
    if (row.question_set != 1 or eligible != row.eligible_count or submitted != row.response_count
            or row.eligible_count < MIN_RESPONSES or not 0 <= row.response_count <= row.eligible_count
            or len(aggregates) != len(keys) or {a.question_key for a in aggregates} != keys
            or any(not row.response_count <= a.score_sum <= 5 * row.response_count for a in aggregates)):
        raise HTTPException(409, "Survey aggregate state is unavailable")
    return aggregates


def shape(row, participant=None):
    return {"id": row.id, "title": row.title, "description": row.description,
            "deadline": row.deadline, "status": row.status, "question_set": row.question_set,
            "opened_at": stamp(row.opened_at), "closed_at": stamp(row.closed_at),
            "eligible": participant is not None, "submitted": bool(participant and participant.submitted),
            "can_submit": bool(participant and not participant.submitted and row.status == "Open"
                               and row.deadline >= now().date())}


@router.get("/access")
def access(request: Request, response: Response, db: Session = Depends(get_db)):
    user = identity(request, response, db)
    return {"role": user.role, "can_manage": user.role == "hr",
            "linked": own_employee(db, user) is not None,
            "minimum_responses": MIN_RESPONSES,
            "questions": [{"key": key, "label": label} for key, label in QUESTIONS]}


@router.get("/surveys")
def surveys(request: Request, response: Response, db: Session = Depends(get_db),
            limit: int = Query(20, ge=1, le=50), offset: int = Query(0, ge=0),
            status: Literal["Draft", "Open", "Closed"] | None = None,
            my_response: Literal["actionable", "submitted"] | None = None):
    user = identity(request, response, db)
    own = own_employee(db, user)
    eligible = db.query(PulseEligibility).filter_by(employee_id=own, user_id=user.id) if own is not None else db.query(PulseEligibility).filter(False)
    q = db.query(PulseSurvey)
    if user.role != "hr":
        q = q.filter(PulseSurvey.id.in_(eligible.with_entities(PulseEligibility.survey_id)), PulseSurvey.status != "Draft")
    if status is not None:
        q = q.filter(PulseSurvey.status == status)
    if my_response is not None:
        # This filter always targets the signed-in account, even for HR.
        own_responses = eligible.filter(PulseEligibility.submitted.is_(my_response == "submitted"))
        q = q.filter(PulseSurvey.id.in_(own_responses.with_entities(PulseEligibility.survey_id)))
        if my_response == "actionable":
            q = q.filter(PulseSurvey.status == "Open", PulseSurvey.deadline >= now().date())
    rows = q.order_by(PulseSurvey.id.desc()).offset(offset).limit(limit).all()
    participants = {p.survey_id: p for p in eligible.filter(PulseEligibility.survey_id.in_([r.id for r in rows])).all()}
    return [shape(r, participants.get(r.id)) for r in rows]


@router.post("/surveys", status_code=201)
def create(payload: SurveyInput, request: Request, response: Response, db: Session = Depends(get_db)):
    serialize(db)
    user = identity(request, response, db)
    require_hr(user)
    if payload.deadline < now().date():
        raise HTTPException(400, "Choose a current or future deadline")
    row = PulseSurvey(**payload.model_dump(), status="Draft", question_set=1,
                      eligible_count=0, response_count=0, created_by=user.id, created_at=now())
    db.add(row)
    db.flush()
    audit(db, user, "DRAFT_CREATED", row.id)
    result = shape(row)
    commit(db)
    return result


@router.patch("/surveys/{survey_id}")
def transition(survey_id: int, payload: Transition, request: Request, response: Response, db: Session = Depends(get_db)):
    serialize(db)
    user = identity(request, response, db)
    require_hr(user)
    row = db.get(PulseSurvey, survey_id)
    if row is None:
        raise HTTPException(404, "Survey unavailable")
    current = now()
    if payload.action == "open":
        if row.status != "Draft" or row.deadline < current.date():
            raise HTTPException(409, "Only a current draft may be opened")
        # Immutable eligibility snapshot. Only currently active linked accounts at launch.
        members = audience(db).all()
        if len(members) < MIN_RESPONSES:
            raise HTTPException(409, "At least five active linked employees are required to launch a survey")
        row.eligible_count = len(members)
        db.add_all([PulseEligibility(survey_id=row.id, employee_id=eid, user_id=uid, submitted=False) for eid, uid in members])
        db.add_all([PulseAggregate(survey_id=row.id, question_key=key, score_sum=0) for key, _ in QUESTIONS])
        row.status, row.opened_at = "Open", current
        audit(db, user, "OPENED", row.id)
    else:
        if row.status not in {"Draft", "Open"}:
            raise HTTPException(409, "Survey is already closed")
        row.status, row.closed_at = "Closed", current
        audit(db, user, "CLOSED", row.id)
    result = shape(row)
    commit(db)
    return result


@router.post("/surveys/{survey_id}/respond", status_code=201)
def respond(survey_id: int, payload: Answers, request: Request, response: Response, db: Session = Depends(get_db)):
    serialize(db)
    user = identity(request, response, db)
    own = own_employee(db, user)
    if own is None:
        raise HTTPException(403, "An active linked profile is required")
    participant = db.query(PulseEligibility).filter_by(survey_id=survey_id, employee_id=own, user_id=user.id).first()
    row = db.get(PulseSurvey, survey_id)
    if not participant or not row:
        raise HTTPException(404, "Survey unavailable")
    if row.status != "Open" or row.deadline < now().date():
        raise HTTPException(409, "Survey is no longer accepting responses")
    if participant.submitted:
        raise HTTPException(409, "A response has already been submitted")
    if set(payload.answers) != {key for key, _ in QUESTIONS} or any(not 1 <= score <= 5 for score in payload.answers.values()):
        raise HTTPException(422, "Complete all five questions with integer ratings from 1 to 5")
    aggregates = verified_aggregates(db, row)
    for aggregate in aggregates:
        aggregate.score_sum += payload.answers[aggregate.question_key]
    row.response_count += 1
    participant.submitted = True
    # No individual rating, free text, response identifier or submission timestamp is persisted.
    commit(db)
    return {"submitted": True}


@router.get("/surveys/{survey_id}/results")
def results(survey_id: int, request: Request, response: Response, db: Session = Depends(get_db)):
    user = identity(request, response, db)
    require_hr(user)
    row = db.get(PulseSurvey, survey_id)
    if row is None:
        raise HTTPException(404, "Survey unavailable")
    if row.status != "Closed":
        return {"status": "not_closed", "minimum_responses": MIN_RESPONSES}
    if row.response_count < MIN_RESPONSES:
        # Do not disclose the exact small cohort count, scores, or individual participation.
        return {"status": "suppressed", "minimum_responses": MIN_RESPONSES}
    totals = {a.question_key: a.score_sum for a in verified_aggregates(db, row)}
    return {"status": "available", "minimum_responses": MIN_RESPONSES,
            "eligible_count": row.eligible_count, "response_count": row.response_count,
            "response_rate": round(100 * row.response_count / row.eligible_count, 1),
            "questions": [{"key": key, "label": label, "average": round(totals[key] / row.response_count, 2)} for key, label in QUESTIONS]}
