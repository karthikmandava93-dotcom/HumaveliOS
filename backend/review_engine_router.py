"""Explicitly assigned 360 reviews, evidence snapshots and human-only publication."""
from collections import Counter
from datetime import date, datetime, timedelta, timezone
import json
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy import func, or_
from sqlalchemy.orm import Session
from database import get_db
from models import AuditLog, Employee, User, UserEmployeeLink, PerformanceCheckIn, PerformanceKeyResult, PerformanceGoal
from review_models import ReviewCycle, ReviewSubject, ReviewAssignment, ReviewEvidenceDraft
from performance_engine_router import private, serialize_write
from security import extract_request_token, verify_session_token

router = APIRouter(prefix="/review-engine", tags=["360 reviews"])


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def principal(request, response, db, *, hr=False, write=False):
    private(response)
    if write:
        serialize_write(db)
    verified = verify_session_token(db, extract_request_token(request), touch=False)
    if not verified:
        raise HTTPException(401, "Session no longer valid")
    user = verified[0]
    if user.role != request.state.user.get("role"):
        raise HTTPException(403, "Access changed; sign in again")
    if hr and user.role != "hr":
        raise HTTPException(403, "HR review administrator required")
    return user


def active_employee(db, employee_id):
    return db.query(Employee).filter(Employee.id == employee_id, Employee.deleted_at.is_(None), Employee.is_active.is_(True)).first()


def linked_employee(db, user_id):
    return db.query(Employee).join(UserEmployeeLink, UserEmployeeLink.employee_id == Employee.id).filter(
        UserEmployeeLink.user_id == user_id, Employee.deleted_at.is_(None), Employee.is_active.is_(True)).first()


def cycle_row(db, cycle_id):
    row = db.get(ReviewCycle, cycle_id)
    if not row:
        raise HTTPException(404, "Review cycle unavailable")
    return row


def subject_row(db, subject_id):
    row = db.get(ReviewSubject, subject_id)
    if not row or not active_employee(db, row.employee_id):
        raise HTTPException(404, "Review subject unavailable")
    return row


def independent_subject(db,user,subject):
    own=linked_employee(db,user.id)
    if own and own.id==subject.employee_id:
        raise HTTPException(403,"Independent HR reviewer required for your own review")


def expected(row, version, status=None):
    if row.version != version or (status and row.status != status):
        raise HTTPException(409, "Review workflow changed; refresh before retrying")


def audit(db, user, action, target, ident):
    db.add(AuditLog(actor_user_id=user.id, actor_email=user.email, actor_role=user.role,
                    action=action, module="Performance & Goals", target_type=target,
                    target_id=str(ident), result="allowed", details="360 review workflow event; confidential content omitted"))


def commit(db):
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise


def clean(value):
    value = value.strip()
    if not value:
        raise HTTPException(422, "Text must not be blank")
    return value


def cycle_shape(row):
    return {k:getattr(row,k) for k in ("id","title","period_start","period_end","deadline","status","version","close_reason")}


def subject_shape(row, employee):
    return {"id":row.id,"employee_id":row.employee_id,"employee_name":employee.full_name,
            "version":row.version,"released_at":row.released_at,"released_summary":row.released_summary}


def assignment_shape(row, *, feedback=False):
    data = {"id":row.id,"relationship":row.relationship,"submitted_at":row.submitted_at}
    if feedback:
        data.update(strengths=row.strengths,growth=row.growth,evidence=row.evidence)
    return data


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CycleInput(Strict):
    title: str = Field(min_length=1,max_length=150)
    period_start: date
    period_end: date
    deadline: date
    @model_validator(mode="after")
    def validate_dates(self):
        if not self.period_start <= self.period_end <= self.deadline:
            raise ValueError("Review dates must be chronological")
        if (self.period_end-self.period_start).days>366 or (self.deadline-self.period_end).days>90:
            raise ValueError("Review period or submission window too long")
        return self


class CycleEdit(CycleInput):
    expected_version: int = Field(gt=0,strict=True)


class Transition(Strict):
    expected_version: int = Field(gt=0,strict=True)
    action: Literal["Open","Closed"]
    reason: str | None = Field(None,max_length=500)


class AssignmentInput(Strict):
    expected_version: int = Field(gt=0,strict=True)
    employee_id: int = Field(gt=0,strict=True)
    reviewer_user_id: int = Field(gt=0,strict=True)
    relationship: Literal["Self","Manager","Peer","Direct report"]


class Feedback(Strict):
    strengths: str = Field(min_length=1,max_length=2000)
    growth: str = Field(min_length=1,max_length=2000)
    evidence: str = Field(min_length=1,max_length=2000)


class Version(Strict):
    expected_version: int = Field(gt=0,strict=True)


class Release(Version):
    draft_revision: int = Field(gt=0,strict=True)
    summary: str = Field(min_length=1,max_length=8000)
    privacy_confirmed: Literal[True]


@router.get("/directory")
def directory(request: Request,response: Response,q: str = Query("",max_length=100),
              offset: int=Query(0,ge=0),limit: int=Query(50,ge=1,le=100),db:Session=Depends(get_db)):
    principal(request,response,db,hr=True)
    query=db.query(Employee,UserEmployeeLink,User).outerjoin(UserEmployeeLink,UserEmployeeLink.employee_id==Employee.id).outerjoin(
        User,User.id==UserEmployeeLink.user_id).filter(Employee.deleted_at.is_(None),Employee.is_active.is_(True))
    if q.strip():
        query=query.filter(or_(Employee.full_name.ilike("%"+q.strip()+"%"),Employee.employee_id.ilike("%"+q.strip()+"%")))
    rows=query.order_by(Employee.full_name,Employee.id).offset(offset).limit(limit+1).all()
    return {"items":[{"employee_id":e.id,"name":e.full_name,"employee_code":e.employee_id,
                      "reviewer_user_id":u.id if u and u.is_active and not u.deleted_at else None} for e,l,u in rows[:limit]],
            "has_more":len(rows)>limit}


@router.get("/cycles")
def cycles(request: Request,response: Response,offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),db:Session=Depends(get_db)):
    principal(request,response,db,hr=True)
    rows=db.query(ReviewCycle).order_by(ReviewCycle.id.desc()).offset(offset).limit(limit+1).all()
    return {"items":[cycle_shape(r) for r in rows[:limit]],"has_more":len(rows)>limit}


@router.post("/cycles",status_code=201)
def create(payload:CycleInput,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True)
    values=payload.model_dump();values["title"]=clean(values["title"])
    row=ReviewCycle(**values,created_by=user.id)
    db.add(row);db.flush();audit(db,user,"REVIEW_CYCLE_CREATED","ReviewCycle",row.id);commit(db)
    return cycle_shape(row)


@router.put("/cycles/{cycle_id}")
def edit(cycle_id:int,payload:CycleEdit,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True);row=cycle_row(db,cycle_id)
    expected(row,payload.expected_version,"Draft")
    values=payload.model_dump(exclude={"expected_version"});values["title"]=clean(values["title"])
    for key,value in values.items():setattr(row,key,value)
    row.version+=1;audit(db,user,"REVIEW_CYCLE_EDITED","ReviewCycle",row.id);commit(db)
    return cycle_shape(row)


@router.post("/cycles/{cycle_id}/assignments",status_code=201)
def assign(cycle_id:int,payload:AssignmentInput,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True);cycle=cycle_row(db,cycle_id)
    expected(cycle,payload.expected_version,"Draft")
    employee=active_employee(db,payload.employee_id)
    reviewer=db.get(User,payload.reviewer_user_id)
    linked=linked_employee(db,payload.reviewer_user_id)
    if not employee or not reviewer or not reviewer.is_active or reviewer.deleted_at or not linked:
        raise HTTPException(422,"Active subject and linked reviewer required")
    if (employee.id==linked.id)!=(payload.relationship=="Self"):
        raise HTTPException(422,"Self reviews require the subject's own linked account")
    subject=db.query(ReviewSubject).filter_by(cycle_id=cycle.id,employee_id=employee.id).first()
    if not subject:
        subject=ReviewSubject(cycle_id=cycle.id,employee_id=employee.id);db.add(subject);db.flush()
    if db.query(ReviewAssignment).filter_by(subject_id=subject.id,reviewer_user_id=reviewer.id).first():
        raise HTTPException(409,"Reviewer already assigned")
    if db.query(ReviewAssignment).filter_by(subject_id=subject.id).count()>=30:
        raise HTTPException(422,"Maximum 30 explicitly assigned reviewers per subject")
    row=ReviewAssignment(subject_id=subject.id,reviewer_user_id=reviewer.id,reviewer_employee_id=linked.id,relationship=payload.relationship)
    db.add(row);db.flush();cycle.version+=1
    audit(db,user,"REVIEW_ASSIGNMENT_CREATED","ReviewAssignment",row.id);commit(db)
    return {"assignment":assignment_shape(row),"subject_id":subject.id,"cycle_version":cycle.version}


@router.delete("/cycles/{cycle_id}/assignments/{assignment_id}")
def unassign(cycle_id:int,assignment_id:int,request:Request,response:Response,expected_version:int=Query(...,gt=0),db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True);cycle=cycle_row(db,cycle_id)
    expected(cycle,expected_version,"Draft")
    row=db.query(ReviewAssignment).join(ReviewSubject,ReviewSubject.id==ReviewAssignment.subject_id).filter(
        ReviewAssignment.id==assignment_id,ReviewSubject.cycle_id==cycle.id).first()
    if not row:raise HTTPException(404,"Review assignment unavailable")
    subject=db.get(ReviewSubject,row.subject_id)
    db.delete(row);db.flush()
    if not db.query(ReviewAssignment).filter_by(subject_id=subject.id).count():db.delete(subject)
    cycle.version+=1;audit(db,user,"REVIEW_ASSIGNMENT_REMOVED","ReviewAssignment",assignment_id);commit(db)
    return {"cycle_version":cycle.version}


@router.get("/cycles/{cycle_id}/subjects")
def subjects(cycle_id:int,request:Request,response:Response,offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),db:Session=Depends(get_db)):
    principal(request,response,db,hr=True);cycle=cycle_row(db,cycle_id)
    rows=db.query(ReviewSubject,Employee).join(Employee,Employee.id==ReviewSubject.employee_id).filter(
        ReviewSubject.cycle_id==cycle.id,Employee.deleted_at.is_(None),Employee.is_active.is_(True)).order_by(
        ReviewSubject.id).offset(offset).limit(limit+1).all()
    data=[]
    for s,e in rows[:limit]:
        a=db.query(ReviewAssignment).filter_by(subject_id=s.id).all()
        data.append({**subject_shape(s,e),"assigned":len(a),"submitted":sum(x.submitted_at is not None for x in a)})
    return {"cycle":cycle_shape(cycle),"items":data,"has_more":len(rows)>limit}


@router.post("/cycles/{cycle_id}/transition")
def transition(cycle_id:int,payload:Transition,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True);cycle=cycle_row(db,cycle_id)
    today=now().date()
    if payload.action=="Open":
        expected(cycle,payload.expected_version,"Draft")
        if not cycle.period_start<=today<=cycle.deadline:
            raise HTTPException(409,"Outside the configured review window")
        assignments=db.query(ReviewAssignment,ReviewSubject).join(ReviewSubject,ReviewSubject.id==ReviewAssignment.subject_id).filter(
            ReviewSubject.cycle_id==cycle.id).all()
        if not assignments:raise HTTPException(409,"Assign reviewers before opening")
        for row,s in assignments:
            reviewer=db.get(User,row.reviewer_user_id);linked=linked_employee(db,row.reviewer_user_id)
            if not active_employee(db,s.employee_id) or not reviewer or not reviewer.is_active or reviewer.deleted_at or not linked or linked.id!=row.reviewer_employee_id:
                raise HTTPException(409,"An assignment is no longer active; amend it before opening")
    else:
        expected(cycle,payload.expected_version,"Open")
        if today<=cycle.period_end:
            raise HTTPException(409,"Quarter evidence period must end before closing")
        pending=db.query(ReviewAssignment).join(ReviewSubject,ReviewSubject.id==ReviewAssignment.subject_id).filter(
            ReviewSubject.cycle_id==cycle.id,ReviewAssignment.submitted_at.is_(None)).count()
        if pending and not (payload.reason or "").strip():
            raise HTTPException(422,"Document a close reason when feedback is incomplete")
        cycle.closed_at=now();cycle.close_reason=(payload.reason or "").strip() or None
    cycle.status=payload.action;cycle.version+=1
    audit(db,user,"REVIEW_CYCLE_"+payload.action.upper(),"ReviewCycle",cycle.id);commit(db)
    return cycle_shape(cycle)


def draft_shape(draft):
    if not draft:return None
    return {"revision":draft.revision,"mode":draft.mode,"draft_text":draft.draft_text,
            "evidence":json.loads(draft.evidence_json),"created_at":draft.created_at,"ai_enabled":False}


@router.get("/subjects/{subject_id}")
def detail(subject_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True);s=subject_row(db,subject_id);independent_subject(db,user,s);cycle=cycle_row(db,s.cycle_id)
    assignments=db.query(ReviewAssignment,Employee).join(Employee,Employee.id==ReviewAssignment.reviewer_employee_id).filter(
        ReviewAssignment.subject_id==s.id).order_by(ReviewAssignment.id).all()
    # HR may review identities and raw submitted evidence; subjects never use this endpoint.
    draft=db.query(ReviewEvidenceDraft).filter_by(subject_id=s.id).order_by(ReviewEvidenceDraft.revision.desc()).first()
    return {"subject":subject_shape(s,active_employee(db,s.employee_id)),"cycle":cycle_shape(cycle),
            "assignments":[{**assignment_shape(a,feedback=True),"reviewer_name":e.full_name} for a,e in assignments],
            "draft":draft_shape(draft)}


@router.get("/mine")
def mine(request:Request,response:Response,offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),db:Session=Depends(get_db)):
    user=principal(request,response,db)
    own=linked_employee(db,user.id)
    if not own:return {"assignments":[],"released":[],"assignments_has_more":False,"released_has_more":False}
    rows=db.query(ReviewAssignment,ReviewSubject,ReviewCycle,Employee).join(
        ReviewSubject,ReviewSubject.id==ReviewAssignment.subject_id).join(ReviewCycle,ReviewCycle.id==ReviewSubject.cycle_id).join(
        Employee,Employee.id==ReviewSubject.employee_id).filter(
        ReviewAssignment.reviewer_user_id==user.id,ReviewAssignment.reviewer_employee_id==own.id,
        ReviewCycle.status!="Draft",Employee.deleted_at.is_(None),Employee.is_active.is_(True)).order_by(
        ReviewAssignment.id.desc()).offset(offset).limit(limit+1).all()
    summaries=db.query(ReviewSubject,ReviewCycle).join(ReviewCycle,ReviewCycle.id==ReviewSubject.cycle_id).filter(
        ReviewSubject.employee_id==own.id,ReviewSubject.released_at.is_not(None)).order_by(
        ReviewSubject.released_at.desc(),ReviewSubject.id.desc()).offset(offset).limit(limit+1).all()
    today=now().date()
    return {"assignments":[{**assignment_shape(a,feedback=True),"subject_name":e.full_name,"cycle_title":c.title,
                            "deadline":c.deadline,"can_submit":c.status=="Open" and c.period_start<=today<=c.deadline and a.submitted_at is None}
                            for a,s,c,e in rows[:limit]],
            "released":[{"id":s.id,"cycle_title":c.title,"summary":s.released_summary,"released_at":s.released_at}
                        for s,c in summaries[:limit]],"assignments_has_more":len(rows)>limit,"released_has_more":len(summaries)>limit}


@router.post("/assignments/{assignment_id}/submit")
def submit(assignment_id:int,payload:Feedback,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,write=True);own=linked_employee(db,user.id)
    a=db.query(ReviewAssignment).filter_by(id=assignment_id,reviewer_user_id=user.id).first()
    if not a or not own or a.reviewer_employee_id!=own.id:raise HTTPException(404,"Review assignment unavailable")
    s=subject_row(db,a.subject_id);c=cycle_row(db,s.cycle_id)
    values={k:clean(v) for k,v in payload.model_dump().items()}
    if a.submitted_at:
        if all(getattr(a,k)==v for k,v in values.items()):return assignment_shape(a,feedback=True)
        raise HTTPException(409,"Submitted feedback is immutable")
    if c.status!="Open" or not c.period_start<=now().date()<=c.deadline:
        raise HTTPException(409,"Review submission is closed")
    for key,value in values.items():setattr(a,key,value)
    a.submitted_at=now()
    audit(db,user,"REVIEW_FEEDBACK_SUBMITTED","ReviewAssignment",a.id);commit(db)
    return assignment_shape(a,feedback=True)


def evidence_snapshot(db,s,c):
    start=datetime.combine(c.period_start,datetime.min.time())
    end=datetime.combine(c.period_end+timedelta(days=1),datetime.min.time())
    q=db.query(PerformanceCheckIn,PerformanceKeyResult,PerformanceGoal).join(
        PerformanceKeyResult,PerformanceKeyResult.id==PerformanceCheckIn.key_result_id).join(
        PerformanceGoal,PerformanceGoal.id==PerformanceKeyResult.goal_id).filter(
        PerformanceGoal.employee_id==s.employee_id,PerformanceCheckIn.created_at>=start,PerformanceCheckIn.created_at<end)
    total=q.count()
    rows=q.order_by(PerformanceCheckIn.created_at.desc(),PerformanceCheckIn.id.desc()).limit(100).all()
    # Historic values originate from check-in snapshots, not current mutable goal progress.
    checks=[{"source":"check-in:"+str(x.id),"key_result_id":kr.id,"date":x.created_at.date().isoformat(),
             "reported_actual":x.reported_actual,"official_actual":x.official_actual_at_submission,
             "target":x.target_at_submission,"confidence":x.confidence,"note":x.note,"blocker":x.blocker}
             for x,kr,g in rows]
    assignments=db.query(ReviewAssignment).filter_by(subject_id=s.id).order_by(ReviewAssignment.id).all()
    feedback=[{"source":"feedback:"+str(a.id),"relationship":a.relationship,"strengths":a.strengths,
               "growth":a.growth,"evidence":a.evidence,"submitted_at":a.submitted_at.isoformat()}
               for a in assignments if a.submitted_at is not None]
    return {"period_start":c.period_start.isoformat(),"period_end":c.period_end.isoformat(),
            "check_ins_total":total,"check_ins_truncated":total>len(checks),
            "check_ins":checks,"assigned_reviewers":len(assignments),"submitted_feedback":feedback}


def rules_draft(snapshot):
    """Local, deterministic evidence draft. No rating, inference or external call."""
    feedback=snapshot["submitted_feedback"]; checks=snapshot["check_ins"]
    lines=[f"Review period {snapshot['period_start']} to {snapshot['period_end']}.",
           f"{len(feedback)} of {snapshot['assigned_reviewers']} assigned feedback responses were submitted; "
           f"{snapshot['check_ins_total']} check-ins recorded during the evidence period."]
    if snapshot["check_ins_truncated"]:lines.append("Only the newest 100 check-ins are included; review remaining records separately.")
    latest={}
    for x in checks:latest.setdefault(x["key_result_id"],x)
    for x in list(latest.values())[:15]:
        lines.append(f"[{x['source']}] Key result {x['key_result_id']} on {x['date']}: official {x['official_actual']} / target {x['target']}; "
                     f"reported {x['reported_actual']}; reported confidence {x['confidence']}.")
    if len(latest)>15:lines.append("Additional key results are in the evidence panel.")
    if not checks:lines.append("No OKR check-in evidence was captured in the configured period.")
    if feedback:
        counts=Counter(x["relationship"] for x in feedback)
        lines.append("Feedback coverage: "+", ".join(f"{k}: {v}" for k,v in sorted(counts.items()))+".")
        # Source references guide the human author; raw confidential text is not copied into a release draft.
        lines.append("Strengths and growth: review submitted observations from "+", ".join("["+x["source"]+"]" for x in feedback)+
                     ". Verify examples, resolve conflicting observations and write a privacy-reviewed summary.")
    else:lines.append("No submitted review feedback; do not infer performance conclusions.")
    lines.append("Human review required. This draft is evidence inventory, not a performance rating or recommendation.")
    return "\n".join(lines)


@router.post("/subjects/{subject_id}/draft",status_code=201)
def generate(subject_id:int,payload:Version,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True);s=subject_row(db,subject_id);independent_subject(db,user,s);c=cycle_row(db,s.cycle_id)
    expected(s,payload.expected_version)
    if c.status!="Closed" or s.released_at:raise HTTPException(409,"Close the review cycle before drafting; released summaries are immutable")
    from calibration_models import CalibrationDecision
    calibration=db.query(CalibrationDecision).filter_by(subject_id=s.id).order_by(CalibrationDecision.revision.desc()).first()
    if calibration and calibration.status in ("Proposed","Approved"):
        raise HTTPException(409,"Return pending calibration before generating a new evidence draft; approved calibration is immutable")
    snapshot=evidence_snapshot(db,s,c)
    revision=(db.query(func.max(ReviewEvidenceDraft.revision)).filter_by(subject_id=s.id).scalar() or 0)+1
    row=ReviewEvidenceDraft(subject_id=s.id,revision=revision,mode="rules_v1",evidence_json=json.dumps(snapshot,ensure_ascii=False),
                            draft_text=rules_draft(snapshot),created_by=user.id)
    db.add(row);db.flush();s.version+=1
    audit(db,user,"REVIEW_EVIDENCE_DRAFT_CREATED","ReviewEvidenceDraft",row.id);commit(db)
    return {"draft":draft_shape(row),"subject_version":s.version}


@router.post("/subjects/{subject_id}/release")
def release(subject_id:int,payload:Release,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True);s=subject_row(db,subject_id);independent_subject(db,user,s);c=cycle_row(db,s.cycle_id)
    expected(s,payload.expected_version)
    latest=db.query(ReviewEvidenceDraft).filter_by(subject_id=s.id).order_by(ReviewEvidenceDraft.revision.desc()).first()
    if c.status!="Closed" or s.released_at or not latest or latest.revision!=payload.draft_revision:
        raise HTTPException(409,"A current evidence draft and closed cycle are required")
    summary=clean(payload.summary)
    if summary==latest.draft_text.strip():
        raise HTTPException(422,"Write a human-reviewed summary rather than releasing the evidence inventory unchanged")
    s.released_summary=summary;s.released_by=user.id;s.released_at=now();s.version+=1
    audit(db,user,"REVIEW_SUMMARY_RELEASED","ReviewSubject",s.id);commit(db)
    return subject_shape(s,active_employee(db,s.employee_id))
