"""HR-only structured interview notes; no automated ranking or candidate stage changes."""
from datetime import datetime, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StrictInt
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import AuditLog, Candidate, InterviewScorecard, User

router = APIRouter(prefix="/candidates", tags=["Interview scorecards"])
RATING_FIELDS = ("role_knowledge", "problem_solving", "communication", "practical_demonstration")
Rating = Annotated[StrictInt, Field(ge=0, le=5)]


class ScorecardInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    round_number: Annotated[StrictInt, Field(ge=1, le=10)]
    role_knowledge: Rating
    problem_solving: Rating
    communication: Rating
    practical_demonstration: Rating
    evidence: str = Field(min_length=10, max_length=2000)


def require_hr(request, response, db):
    response.headers["Cache-Control"] = "no-store"
    state = getattr(request.state, "user", None) or {}
    if not state.get("sub"):
        raise HTTPException(401, "Authentication required")
    user = db.query(User).filter(User.id == int(state["sub"]), User.is_active.is_(True),
                                 User.deleted_at.is_(None)).first()
    if user is None:
        raise HTTPException(401, "Session invalid")
    if user.role != "hr":
        raise HTTPException(403, "HR authorization required")
    return user


def get_candidate(db, candidate_id, lock=False):
    query = db.query(Candidate).filter(Candidate.id == candidate_id, Candidate.deleted_at.is_(None))
    if lock and db.get_bind().dialect.name == "postgresql":
        query = query.with_for_update()
    row = query.first()
    if row is None:
        raise HTTPException(404, "Candidate not found")
    return row


def shape(row, reviewer, current_user):
    return {"id": row.id, "round_number": row.round_number, "rubric_version": row.rubric_version,
            "ratings": {key: getattr(row, key) for key in RATING_FIELDS},
            "evidence": row.evidence, "reviewer": reviewer,
            "own_review": row.reviewer_id == current_user,
            "created_at": row.created_at.isoformat() + "Z"}


@router.get("/{candidate_id}/interview-scorecards")
def list_scorecards(candidate_id: int, request: Request, response: Response,
                    offset: int = Query(0, ge=0), limit: int = Query(20, ge=1, le=50),
                    db: Session = Depends(get_db)):
    user = require_hr(request, response, db)
    candidate = get_candidate(db, candidate_id)
    q = db.query(InterviewScorecard, User.email).join(User, User.id == InterviewScorecard.reviewer_id).filter(
        InterviewScorecard.candidate_id == candidate.id)
    records = q.order_by(InterviewScorecard.id.desc()).offset(offset).limit(limit + 1).all()
    own_rounds = db.query(InterviewScorecard.round_number).filter_by(candidate_id=candidate.id, reviewer_id=user.id).all()
    return {"records": [shape(row, reviewer, user.id) for row, reviewer in records[:limit]],
            "has_more": len(records) > limit, "can_submit": candidate.stage == "Interview",
            "own_rounds": sorted(r[0] for r in own_rounds)}


@router.post("/{candidate_id}/interview-scorecards", status_code=201)
def create_scorecard(candidate_id: int, payload: ScorecardInput, request: Request, response: Response,
                     db: Session = Depends(get_db)):
    # Serialize SQLite writes before the candidate-stage check; row lock on PostgreSQL.
    if db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    user = require_hr(request, response, db)
    candidate = get_candidate(db, candidate_id, lock=True)
    if candidate.stage != "Interview":
        raise HTTPException(409, "Scorecards can only be submitted during the Interview stage")
    if not any(getattr(payload, key) for key in RATING_FIELDS):
        raise HTTPException(422, "Assess at least one job-related criterion")
    card = InterviewScorecard(candidate_id=candidate.id, reviewer_id=user.id,
                              rubric_version=1, created_at=datetime.now(timezone.utc).replace(tzinfo=None),
                              **payload.model_dump())
    try:
        db.add(card)
        db.flush()
        result = shape(card, user.email, user.id)
        # Never include ratings or evidence text in the audit log.
        db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
                        action="INTERVIEW_SCORECARD_CREATED", module="Recruitment",
                        target_type="InterviewScorecard", target_id=str(card.id),
                        result="allowed", details="Interview scorecard recorded"))
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "A scorecard for this reviewer and round already exists")
    return result
