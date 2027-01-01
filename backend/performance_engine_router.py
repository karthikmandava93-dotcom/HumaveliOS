"""Role-scoped, append-only OKR check-ins and explainable health signals."""
from datetime import datetime, timezone
from collections import Counter
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, text
from sqlalchemy.orm import Session
from database import get_db
from models import AuditLog, Employee, PerformanceCheckIn, PerformanceGoal, PerformanceKeyResult, PerformanceObjective
from security import extract_request_token, verify_session_token
from read_snapshot import begin_consistent_read
from evidence_attention import attention_summary

router = APIRouter(prefix="/performance-engine", tags=["Performance Engine"])


class CheckInInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    request_key: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    reported_actual: int = Field(ge=0, le=1000000000, strict=True)
    confidence: Literal["On track", "At risk", "Blocked"]
    note: str = Field(min_length=1, max_length=2000)
    blocker: str | None = Field(default=None, max_length=1000)


def private(response):
    response.headers["Cache-Control"] = "no-store"


def scope(request, db):
    # Reuse the exact established employee/manager/direct-report scope.
    from main import scoped_active_goals
    return scoped_active_goals(request, db).join(Employee, Employee.id == PerformanceGoal.employee_id).filter(Employee.deleted_at.is_(None))


def serialize_write(db):
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(77110621)"))
    elif db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    else:
        raise HTTPException(503, "Unsupported performance write database")


def scoped_result(request, db, key_id, lock=False):
    kr = db.query(PerformanceKeyResult).filter_by(id=key_id).first()
    if not kr:
        raise HTTPException(404, "Key result unavailable")
    q = scope(request, db).filter(PerformanceGoal.id == kr.goal_id)
    # Do not lock the joined Employee row; lock the goal against archive.
    goal = (q.with_for_update(of=PerformanceGoal) if lock else q).first()
    if not goal:
        raise HTTPException(404, "Key result unavailable")
    if lock:
        kr = db.query(PerformanceKeyResult).filter_by(id=key_id).populate_existing().with_for_update().first()
        if not kr:
            raise HTTPException(404, "Key result unavailable")
    return kr, goal


def check_in_shape(row):
    return {key: getattr(row, key) for key in (
        "id", "key_result_id", "submitter_role", "reported_actual",
        "official_actual_at_submission", "target_at_submission", "confidence",
        "note", "blocker", "created_at",
    )}


def health(kr, goal, latest, today):
    """Deterministic evidence monitor; never a rating or employment recommendation."""
    due = goal.due_date.date() if isinstance(goal.due_date, datetime) else goal.due_date
    completion = round(100 * kr.actual / kr.target, 1) if kr.target > 0 else None
    age = (today - latest.created_at.date()).days if latest else None
    reasons = []
    signals = set()
    if completion is None:
        status = "Needs review"
        reasons.append("Invalid or unavailable target"); signals.add("invalid_target")
    elif goal.status == "Completed" and kr.actual < kr.target:
        status = "Needs review"
        reasons.append("Completed goal has an official result below target"); signals.add("invalid_target")
    elif kr.actual >= kr.target:
        status = "Target met"
        reasons.append("Official measurable result reached its target")
    else:
        if due and due < today:
            reasons.append("Goal due date has passed"); signals.add("overdue")
        if goal.status == "On Hold":
            reasons.append("Goal is on hold"); signals.add("blocked_or_at_risk")
        if latest and latest.confidence in ("At risk", "Blocked"):
            reasons.append("Latest check-in reports " + latest.confidence.lower()); signals.add("blocked_or_at_risk")
        if not latest:
            reasons.append("No check-in recorded"); signals.add("missing_check_in")
        elif age >= 14:
            reasons.append("Latest check-in is at least 14 days old"); signals.add("missing_check_in")
        if due is None:
            reasons.append("No due date recorded"); signals.add("missing_due_date")
        status = "At risk" if ((due and due < today) or goal.status == "On Hold" or
                               (latest and latest.confidence in ("At risk", "Blocked"))) else (
            "Needs check-in" if latest is None or age >= 14 else "Monitoring")
        if not reasons:
            reasons.append("Recent check-in recorded; outcome remains below target")
    if latest and latest.reported_actual != kr.actual:
        reasons.append("Reported progress differs from the official result; review before updating")
        signals.add("reported_gap")
    if latest and latest.target_at_submission != kr.target:
        reasons.append("Official target changed since the recorded check-in; review before comparing progress")
        signals.add("target_changed")
    return {"status": status, "official_completion_pct": completion,
            "days_since_check_in": age, "reasons": reasons, "signals":sorted(signals), "mode": "rules_v1"}


def read_principal(request, response, db):
    private(response)
    begin_consistent_read(db)
    verified = verify_session_token(db, extract_request_token(request), touch=False)
    if not verified:
        raise HTTPException(401, "Session no longer valid")
    state = request.state.user
    user = verified[0]
    if str(user.id) != str(state.get("sub")) or user.role != state.get("role"):
        raise HTTPException(403, "Access changed; sign in again")


@router.get("/key-results")
def monitor(request: Request, response: Response, cycle: str | None = Query(None, max_length=100),
            offset: int = Query(0, ge=0), limit: int = Query(30, ge=1, le=100), db: Session = Depends(get_db)):
    read_principal(request,response,db)
    q = scope(request, db)
    if cycle:
        q = q.filter(PerformanceGoal.cycle == cycle)
    rows = db.query(PerformanceKeyResult, PerformanceGoal, PerformanceObjective, Employee).join(
        PerformanceGoal, PerformanceGoal.id == PerformanceKeyResult.goal_id).join(
        PerformanceObjective, PerformanceObjective.id == PerformanceKeyResult.objective_id).join(
        Employee, Employee.id == PerformanceGoal.employee_id).filter(
        PerformanceGoal.id.in_(q.with_entities(PerformanceGoal.id))).order_by(
        PerformanceKeyResult.id).offset(offset).limit(limit + 1).all()
    keys = [kr.id for kr, _, _, _ in rows[:limit]]
    latest_by_key = {}
    if keys:
        ids = db.query(PerformanceCheckIn.key_result_id, func.max(PerformanceCheckIn.id).label("last_id")).filter(
            PerformanceCheckIn.key_result_id.in_(keys)).group_by(PerformanceCheckIn.key_result_id).subquery()
        latest_by_key = {r.key_result_id: r for r in db.query(PerformanceCheckIn).join(
            ids, PerformanceCheckIn.id == ids.c.last_id).all()}
    today = datetime.now(timezone.utc).date()
    result = []
    for kr, goal, objective, emp in rows[:limit]:
        latest = latest_by_key.get(kr.id)
        result.append({"id": kr.id, "goal_id": goal.id, "goal_title": goal.title, "employee_name": emp.full_name,
                       "objective_title": objective.title, "cycle": goal.cycle, "metric": kr.metric,
                       "target": kr.target, "official_actual": kr.actual, "due_date": goal.due_date,
                       "latest_check_in": check_in_shape(latest) if latest else None,
                       "health": health(kr, goal, latest, today), "can_check_in": emp.is_active and goal.status != "Completed"})
    counts=Counter(signal for row in result for signal in row["health"]["signals"])
    return {"items": result, "attention":attention_summary("okr_health",dict(counts)), "has_more": len(rows) > limit, "offset": offset, "limit": limit,
            "as_of": today, "mode": "rules_v1", "ai_enabled": False}


@router.get("/key-results/{key_id}/check-ins")
def history(key_id: int, request: Request, response: Response, offset: int = Query(0, ge=0),
            limit: int = Query(20, ge=1, le=100), db: Session = Depends(get_db)):
    read_principal(request,response,db)
    scoped_result(request, db, key_id)
    rows = db.query(PerformanceCheckIn).filter_by(key_result_id=key_id).order_by(
        PerformanceCheckIn.id.desc()).offset(offset).limit(limit + 1).all()
    return {"items": [check_in_shape(r) for r in rows[:limit]], "has_more": len(rows) > limit}


@router.post("/key-results/{key_id}/check-ins", status_code=201)
def submit(key_id: int, payload: CheckInInput, request: Request, response: Response, db: Session = Depends(get_db)):
    private(response)
    serialize_write(db)
    verified = verify_session_token(db, extract_request_token(request), touch=False)
    if not verified:
        raise HTTPException(401, "Session no longer valid")
    user = verified[0]
    if str(user.id) != str(request.state.user.get("sub")) or user.role != request.state.user.get("role"):
        raise HTTPException(403, "Access changed; sign in again")
    kr, goal = scoped_result(request, db, key_id, lock=True)
    note = payload.note.strip()
    blocker = (payload.blocker or "").strip() or None
    if not note or (payload.confidence == "Blocked" and not blocker):
        raise HTTPException(422, "A check-in note and, when blocked, a blocker are required")
    existing = db.query(PerformanceCheckIn).filter_by(key_result_id=kr.id, submitted_by=user.id,
                                                     request_key=payload.request_key).first()
    if existing:
        if (existing.reported_actual, existing.confidence, existing.note, existing.blocker) != (
            payload.reported_actual, payload.confidence, note, blocker
        ):
            raise HTTPException(409, "Check-in request key already used with different content")
        return check_in_shape(existing)
    emp = db.get(Employee, goal.employee_id)
    if not emp or not emp.is_active or goal.status == "Completed":
        raise HTTPException(409, "Check-ins are closed for this result")
    row = PerformanceCheckIn(key_result_id=kr.id, submitted_by=user.id, submitter_role=user.role,
                             request_key=payload.request_key, reported_actual=payload.reported_actual,
                             official_actual_at_submission=kr.actual, target_at_submission=kr.target,
                             confidence=payload.confidence, note=note, blocker=blocker)
    try:
        db.add(row)
        db.flush()
        db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
                        action="PERFORMANCE_CHECK_IN_RECORDED", module="Performance & Goals",
                        target_type="PerformanceCheckIn", target_id=str(row.id), result="allowed",
                        details="Measured result check-in recorded; official result unchanged"))
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(row)
    return check_in_shape(row)
