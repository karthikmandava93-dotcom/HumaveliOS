"""HR-authored policies and employee receipt acknowledgements, not legal certification."""
from datetime import date, datetime, timezone
import re
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, case, false, func, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from database import get_db
from models import AuditLog, CompliancePolicy, Employee, PolicyAcknowledgement, User, UserEmployeeLink

router = APIRouter(prefix="/compliance", tags=["Compliance & Policies"])
ROLES = {"admin", "hr", "manager", "employee"}


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def stamp(value):
    return value.isoformat() + "Z" if value else None


class PolicyInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    code: str = Field(min_length=1, max_length=40, pattern=r"^[A-Z0-9_]+$")
    title: str = Field(min_length=1, max_length=160)
    category: str = Field(min_length=1, max_length=80)
    body: str = Field(min_length=1, max_length=20000)
    due_date: date


class Transition(BaseModel):
    model_config = ConfigDict(extra="forbid")
    action: Literal["publish", "archive"]


class Receipt(BaseModel):
    model_config = ConfigDict(extra="forbid")
    acknowledged: Literal[True]


def identity(request, response, db):
    response.headers["Cache-Control"] = "no-store"
    state = getattr(request.state, "user", None) or {}
    if not state.get("sub"):
        raise HTTPException(401, "Authentication required")
    user = db.query(User).filter(User.id == int(state["sub"]), User.deleted_at.is_(None), User.is_active.is_(True)).first()
    if user is None:
        raise HTTPException(401, "Session invalid")
    if user.role not in ROLES:
        raise HTTPException(403, "Policy access denied")
    return user


def active_audience(db):
    return db.query(Employee).join(UserEmployeeLink, UserEmployeeLink.employee_id == Employee.id).join(
        User, User.id == UserEmployeeLink.user_id
    ).filter(Employee.is_active.is_(True), Employee.deleted_at.is_(None),
             User.is_active.is_(True), User.deleted_at.is_(None), User.role.in_(ROLES))


def own_employee(db, user):
    own = active_audience(db).filter(User.id == user.id).first()
    return own.id if own else None


def require_hr(user):
    if user.role != "hr":
        raise HTTPException(403, "HR authorization required")


def serialize(db):
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(77110404)"))
    elif db.get_bind().dialect.name == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    else:
        raise HTTPException(503, "Unsupported policy write database")


def audit(db, user, action, policy_id):
    db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
                    action="COMPLIANCE_POLICY_" + action, module="Compliance & Policies",
                    target_type="CompliancePolicy", target_id=str(policy_id), result="allowed",
                    details="Policy lifecycle or acknowledgement event"))


def persist(db):
    try:
        db.flush()
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Policy or acknowledgement conflict")


def shape(row, receipt=None):
    return {"id": row.id, "code": row.code, "revision": row.revision, "title": row.title,
            "category": row.category, "body": row.body, "status": row.status, "due_date": row.due_date,
            "created_at": stamp(row.created_at), "published_at": stamp(row.published_at),
            "archived_at": stamp(row.archived_at), "acknowledged_at": stamp(receipt)}


@router.get("/access")
def access(request: Request, response: Response, db: Session = Depends(get_db)):
    user = identity(request, response, db)
    own = own_employee(db, user)
    return {"role": user.role, "can_manage": user.role == "hr", "can_acknowledge": own is not None}


def visible_policies(db, user, own):
    q = db.query(CompliancePolicy)
    if user.role != "hr":
        if own is None:
            return q.filter(false())
        prior = db.query(PolicyAcknowledgement.policy_id).filter(PolicyAcknowledgement.employee_id == own)
        q = q.filter((CompliancePolicy.status == "Published") |
                     ((CompliancePolicy.status == "Archived") & CompliancePolicy.id.in_(prior)))
    return q


@router.get("/summary")
def summary(request: Request, response: Response, db: Session = Depends(get_db)):
    user = identity(request, response, db)
    q = visible_policies(db, user, own_employee(db, user))
    counts = dict(q.with_entities(CompliancePolicy.status, func.count(CompliancePolicy.id)).group_by(CompliancePolicy.status).all())
    return {"total": sum(counts.values()), "draft": counts.get("Draft", 0),
            "published": counts.get("Published", 0), "archived": counts.get("Archived", 0)}


@router.get("/policies")
def policies(request: Request, response: Response, db: Session = Depends(get_db),
             limit: int = Query(20, ge=1, le=50), offset: int = Query(0, ge=0),
             status: Literal["Draft", "Published", "Archived"] | None = None,
             code: str | None = Query(None, min_length=1, max_length=40, pattern=r"^[A-Z0-9_]+$")):
    user = identity(request, response, db)
    own = own_employee(db, user)
    q = visible_policies(db, user, own)
    if status is not None:
        q = q.filter(CompliancePolicy.status == status)
    if code is not None:
        q = q.filter(CompliancePolicy.code == code)
    rows = q.order_by(CompliancePolicy.id.desc()).offset(offset).limit(limit).all()
    receipts = dict(db.query(PolicyAcknowledgement.policy_id, PolicyAcknowledgement.acknowledged_at).filter(
        PolicyAcknowledgement.employee_id == own, PolicyAcknowledgement.policy_id.in_([r.id for r in rows])).all()) if own else {}
    return [shape(row, receipts.get(row.id)) for row in rows]


@router.post("/policies", status_code=201)
def create_policy(payload: PolicyInput, request: Request, response: Response, db: Session = Depends(get_db)):
    serialize(db)
    user = identity(request, response, db)
    require_hr(user)
    if payload.due_date < now().date():
        raise HTTPException(400, "Choose a current or future acknowledgement deadline")
    if db.query(CompliancePolicy).filter_by(code=payload.code, status="Draft").first():
        raise HTTPException(409, "Archive or publish the existing draft before creating another revision")
    revision = db.query(func.coalesce(func.max(CompliancePolicy.revision), 0)).filter_by(code=payload.code).scalar() + 1
    row = CompliancePolicy(**payload.model_dump(), revision=revision, status="Draft", created_by=user.id, created_at=now())
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Policy revision conflict")
    audit(db, user, "DRAFT_CREATED", row.id)
    result = shape(row)
    persist(db)
    return result


@router.patch("/policies/{policy_id}")
def transition(policy_id: int, payload: Transition, request: Request, response: Response, db: Session = Depends(get_db)):
    serialize(db)
    user = identity(request, response, db)
    require_hr(user)
    row = db.get(CompliancePolicy, policy_id)
    if row is None:
        raise HTTPException(404, "Policy unavailable")
    current = now()
    if payload.action == "publish":
        if row.status != "Draft" or row.due_date < current.date():
            raise HTTPException(409, "Only a current draft with a valid deadline can be published")
        for prior in db.query(CompliancePolicy).filter_by(code=row.code, status="Published").all():
            prior.status, prior.archived_at = "Archived", current
            audit(db, user, "SUPERSEDED", prior.id)
        row.status, row.published_at = "Published", current
        audit(db, user, "PUBLISHED", row.id)
    else:
        if row.status not in {"Draft", "Published"}:
            raise HTTPException(409, "Policy is already archived")
        row.status, row.archived_at = "Archived", current
        audit(db, user, "ARCHIVED", row.id)
    result = shape(row)
    persist(db)
    return result


@router.post("/policies/{policy_id}/acknowledge", status_code=201)
def acknowledge(policy_id: int, payload: Receipt, request: Request, response: Response, db: Session = Depends(get_db)):
    serialize(db)
    user = identity(request, response, db)
    own = own_employee(db, user)
    if own is None:
        raise HTTPException(403, "An active linked employee profile is required")
    row = db.get(CompliancePolicy, policy_id)
    if row is None or row.status != "Published":
        raise HTTPException(404, "Published policy unavailable")
    if db.query(PolicyAcknowledgement).filter_by(policy_id=policy_id, employee_id=own).first():
        raise HTTPException(409, "This revision is already acknowledged")
    received = now()
    db.add(PolicyAcknowledgement(policy_id=policy_id, employee_id=own, actor_user_id=user.id, acknowledged_at=received))
    audit(db, user, "ACKNOWLEDGED", row.id)
    persist(db)
    return {"policy_id": policy_id, "acknowledged_at": stamp(received)}


@router.get("/policies/{policy_id}/coverage")
def coverage(policy_id: int, request: Request, response: Response, db: Session = Depends(get_db),
             limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0),
             receipt_status: Literal["all", "acknowledged", "on_time", "late", "pending", "overdue"] = "all",
             employee_code: str | None = Query(None, min_length=1, max_length=100)):
    user = identity(request, response, db)
    require_hr(user)
    row = db.get(CompliancePolicy, policy_id)
    if row is None or row.published_at is None:
        raise HTTPException(404, "Published policy unavailable")
    # Receipt deadlines are UTC calendar dates. Never infer a historical audience.
    receipt = PolicyAcknowledgement.acknowledged_at
    on_time = func.date(receipt) <= row.due_date
    late = func.date(receipt) > row.due_date

    def record(employee, acknowledged_at):
        return {"employee_id": employee.employee_id, "name": employee.full_name,
                "acknowledged_at": stamp(acknowledged_at),
                "receipt_timing": ("late" if acknowledged_at.date() > row.due_date else "on_time")
                if acknowledged_at else None}

    if row.status == "Archived":
        q = db.query(PolicyAcknowledgement, Employee).join(
            Employee, Employee.id == PolicyAcknowledgement.employee_id).filter(
            PolicyAcknowledgement.policy_id == policy_id)
        total, timely, delayed = q.with_entities(
            func.count(PolicyAcknowledgement.id), func.count(case((on_time, 1))),
            func.count(case((late, 1)))).one()
        if employee_code is not None:
            q = q.filter(Employee.employee_id == employee_code)
        if receipt_status in {"pending", "overdue"}:
            q = q.filter(false())
        elif receipt_status == "on_time":
            q = q.filter(on_time)
        elif receipt_status == "late":
            q = q.filter(late)
        records = [record(e, a.acknowledged_at)
                   for a, e in q.order_by(Employee.id).offset(offset).limit(limit).all()]
        return {"scope": "historical_receipts", "eligible": None, "acknowledged": total,
                "on_time": timely, "late": delayed, "pending": None, "overdue": None, "records": records}

    # One aggregate statement over the authorized current audience and its optional receipt
    # keeps the totals internally consistent if links/receipts change concurrently.
    audience = active_audience(db).outerjoin(PolicyAcknowledgement, and_(
        PolicyAcknowledgement.policy_id == policy_id,
        PolicyAcknowledgement.employee_id == Employee.id))
    eligible, acknowledged, timely, delayed = audience.with_entities(
        func.count(Employee.id), func.count(PolicyAcknowledgement.id),
        func.count(case((on_time, 1))), func.count(case((late, 1)))).one()
    people_query = audience.with_entities(Employee, receipt)
    if receipt_status == "acknowledged":
        people_query = people_query.filter(receipt.is_not(None))
    elif receipt_status == "on_time":
        people_query = people_query.filter(on_time)
    elif receipt_status == "late":
        people_query = people_query.filter(late)
    elif receipt_status in {"pending", "overdue"}:
        people_query = people_query.filter(receipt.is_(None))
        if receipt_status == "overdue" and row.due_date >= now().date():
            people_query = people_query.filter(false())
    if employee_code is not None:
        people_query = people_query.filter(Employee.employee_id == employee_code)
    records = [record(e, a) for e, a in people_query.order_by(Employee.id).offset(offset).limit(limit).all()]
    pending = eligible - acknowledged
    return {"scope": "current_active_linked", "eligible": eligible, "acknowledged": acknowledged,
            "on_time": timely, "late": delayed, "pending": pending,
            "overdue": pending if row.due_date < now().date() else 0, "records": records}


# HCM5: bounded extractive policy knowledge retrieval, without external inference.
class KnowledgeQuery(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, strict=True)
    question: str = Field(min_length=2, max_length=300)


WORD_PATTERN = re.compile(r"[^\W_]+", re.UNICODE)
QUESTION_WORDS = {"a","an","and","are","as","at","be","by","can","could","do","does","for","from","how","i","in",
                  "is","it","many","me","my","of","on","or","our","please","policy","policies","should","the","their",
                  "this","to","was","we","what","when","where","which","who","will","with","would","you","your"}
KNOWLEDGE_CANDIDATE_LIMIT = 150


def knowledge_words(value):
    return {word.casefold() for word in WORD_PATTERN.findall(value) if len(word)>=2}


def knowledge_windows(body):
    # Overlapping source spans, not generated sentences. Adjust to nearby word boundaries.
    for start in range(0,len(body),320):
        end=min(len(body),start+480)
        if start:
            # Bound backward adjustment to avoid unbounded long-token scanning.
            lower=max(0,start-40)
            while start>lower and not body[start-1].isspace():start-=1
        upper=min(len(body),end+40)
        while end<upper and end<len(body) and not body[end-1].isspace():end+=1
        while start<end and body[start].isspace():start+=1
        while end>start and body[end-1].isspace():end-=1
        if start<end:yield start,end,body[start:end]
        if end==len(body):break


def knowledge_result(*,status,items=None):
    return {"schema_version":"1.0","mode":"extractive_rules_v1","scope":"current_published_only",
            "status":status,"items":items or []}


@router.post("/knowledge/v1/search")
def policy_knowledge(payload:KnowledgeQuery,request:Request,response:Response,db:Session=Depends(get_db)):
    user=identity(request,response,db)
    own=own_employee(db,user)
    if user.role!="hr" and own is None:raise HTTPException(403,"An active linked employee profile is required")
    terms=knowledge_words(payload.question)-QUESTION_WORDS
    if not terms or len(terms)>12:return knowledge_result(status="refine_query")
    # Parameterized literal substring prefilter; exact Unicode token matching below.
    columns=(CompliancePolicy.code,CompliancePolicy.title,CompliancePolicy.category,CompliancePolicy.body)
    filters=[func.lower(column).contains(term.lower(),autoescape=True) for term in sorted(terms) for column in columns]
    candidates=visible_policies(db,user,own).filter(CompliancePolicy.status=="Published",or_(*filters)).order_by(
        CompliancePolicy.id.desc()).limit(KNOWLEDGE_CANDIDATE_LIMIT+1).all()
    if len(candidates)>KNOWLEDGE_CANDIDATE_LIMIT:return knowledge_result(status="refine_query")
    minimum=min(2,len(terms))
    ranked=[]
    for row in candidates:
        heading=knowledge_words(" ".join((row.code,row.title,row.category))) & terms
        best=None
        for start,end,excerpt in knowledge_windows(row.body):
            hits=knowledge_words(excerpt)&terms
            coverage=len(hits|heading)
            if coverage<minimum or (not hits and len(heading)<minimum):continue
            score=(coverage,len(hits),len(heading),-start)
            if best is None or score>best[0]:best=(score,start,end,excerpt,hits)
        if best is None:continue
        score,start,end,excerpt,hits=best
        item={"policy_id":row.id,"code":row.code,"revision":row.revision,"title":row.title,"category":row.category,
              "published_at":stamp(row.published_at),"excerpt":excerpt,"excerpt_start":start,"excerpt_end":end,
              "match_type":"passage_match" if hits else "heading_match"}
        ranked.append((score,row.id,item))
    ranked.sort(key=lambda value:(value[0],value[1]),reverse=True)
    return knowledge_result(status="matches" if ranked else "no_match",items=[item for _,_,item in ranked[:5]])
