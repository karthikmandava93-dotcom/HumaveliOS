"""Human-only calibration and budgeted compensation planning. No payroll writes."""
from datetime import date
from decimal import Decimal
from typing import Literal, Annotated
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import Field, StringConstraints
from sqlalchemy import func
from sqlalchemy.orm import Session
from database import get_db
from models import AuditLog, Employee, EmployeeCompensation, SalaryComponent, SalaryStructureLine
from review_models import ReviewCycle,ReviewSubject,ReviewEvidenceDraft
from calibration_models import CalibrationDecision,CompensationPlan,CompensationPlanProposal,CompensationPlanEvent
from read_snapshot import begin_consistent_read
from review_engine_router import principal,Strict,Version,subject_row,cycle_row,expected,clean,now,commit,active_employee,serialize_write,independent_subject,linked_employee
from payroll_router import require,capabilities,serialize_payroll_write,private,identity
from security import extract_request_token,verify_session_token

router=APIRouter(prefix="/calibration",tags=["Calibration"])
planning=APIRouter(prefix="/payroll/compensation-planning",tags=["Compensation planning"])
Money=Annotated[str,StringConstraints(pattern=r"^[0-9]{1,10}(\.[0-9]{1,2})?$")]


class CalibrationInput(Version):
    draft_revision:int=Field(gt=0,strict=True)
    rating:Literal["Exceeds expectations","Meets expectations","Needs improvement","Insufficient evidence"]
    rationale:str=Field(min_length=1,max_length=3000)


class Decision(Version):
    action:Literal["Approved","Returned"]
    note:str=Field(min_length=1,max_length=1000)


class PlanCreate(Strict):
    title:str=Field(min_length=1,max_length=150)
    cycle_id:int=Field(gt=0,strict=True)
    effective_date:date
    currency:Literal["INR"]
    monthly_budget:Money


class ProposalInput(Version):
    subject_id:int=Field(gt=0,strict=True)
    proposed_gross:Money
    rationale:str=Field(min_length=1,max_length=2000)


def calibration_shape(row, draft_revision):
    return {**{k:getattr(row,k) for k in ("id","subject_id","revision","rating","rationale","status","version","created_by",
                                      "decided_by","decision_note","created_at","decided_at")},
            "draft_revision":draft_revision}


def audit(db,user,action,restricted=False):
    # No salary, employee ID, rating or narratives in global audit logs.
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,
                    action=action,module="Payroll" if restricted else "Performance & Goals",
                    target_type="CompensationPlan" if restricted else "CalibrationDecision",
                    result="allowed",details="Restricted planning workflow event" if restricted else "Human calibration workflow event"))


def latest_draft(db,s):
    return db.query(ReviewEvidenceDraft).filter_by(subject_id=s.id).order_by(ReviewEvidenceDraft.revision.desc()).first()


def latest_calibration(db,s):
    return db.query(CalibrationDecision).filter_by(subject_id=s.id).order_by(CalibrationDecision.revision.desc()).first()


@router.get("/subjects/{subject_id}")
def calibrations(subject_id:int,request:Request,response:Response,offset:int=Query(0,ge=0),limit:int=Query(20,ge=1,le=100),db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True)
    s=subject_row(db,subject_id);independent_subject(db,user,s);cycle=cycle_row(db,s.cycle_id)
    rows=db.query(CalibrationDecision, ReviewEvidenceDraft.revision).join(
        ReviewEvidenceDraft, ReviewEvidenceDraft.id==CalibrationDecision.draft_id).filter(
        CalibrationDecision.subject_id==s.id, ReviewEvidenceDraft.subject_id==s.id).order_by(
        CalibrationDecision.revision.desc()).offset(offset).limit(limit+1).all()
    draft=latest_draft(db,s)
    return {"items":[calibration_shape(r,revision) for r,revision in rows[:limit]],"has_more":len(rows)>limit,
            "subject_version":s.version,"draft_revision":draft.revision if draft else None,
            "cycle_status":cycle.status,"actor_id":user.id,"rating_source":"human_only"}


@router.post("/subjects/{subject_id}",status_code=201)
def propose(subject_id:int,payload:CalibrationInput,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True);s=subject_row(db,subject_id);independent_subject(db,user,s);cycle=cycle_row(db,s.cycle_id)
    expected(s,payload.expected_version)
    d=latest_draft(db,s);latest=latest_calibration(db,s)
    if cycle.status!="Closed" or not d or d.revision!=payload.draft_revision:
        raise HTTPException(409,"Current evidence draft and closed cycle required")
    if latest and latest.status!="Returned":
        raise HTTPException(409,"Current calibration is pending or approved")
    row=CalibrationDecision(subject_id=s.id,draft_id=d.id,revision=(latest.revision if latest else 0)+1,
                            rating=payload.rating,rationale=clean(payload.rationale),created_by=user.id)
    db.add(row);db.flush();s.version+=1
    audit(db,user,"CALIBRATION_PROPOSED");commit(db)
    return calibration_shape(row,d.revision)


@router.post("/decisions/{decision_id}")
def decide(decision_id:int,payload:Decision,request:Request,response:Response,db:Session=Depends(get_db)):
    user=principal(request,response,db,hr=True,write=True);row=db.get(CalibrationDecision,decision_id)
    if not row:raise HTTPException(404,"Calibration unavailable")
    s=subject_row(db,row.subject_id)
    independent_subject(db,user,s)
    expected(row,payload.expected_version,"Proposed")
    if row.created_by==user.id:raise HTTPException(403,"Independent HR calibration reviewer required")
    draft=latest_draft(db,s)
    if payload.action=="Approved" and (not draft or draft.id!=row.draft_id):
        raise HTTPException(409,"Evidence draft changed; return and create a new calibration")
    row.status=payload.action;row.decision_note=clean(payload.note);row.decided_by=user.id;row.decided_at=now();row.version+=1;s.version+=1
    audit(db,user,"CALIBRATION_"+payload.action.upper());commit(db)
    return calibration_shape(row,db.get(ReviewEvidenceDraft,row.draft_id).revision)


def plan_auth(request,response,db,*,write=False,capability=None):
    private(response)
    if write:
        serialize_payroll_write(db)
        if db.get_bind().dialect.name=="postgresql":serialize_write(db)
    else:
        begin_consistent_read(db)
    verified=verify_session_token(db,extract_request_token(request),touch=False)
    if not verified:raise HTTPException(401,"Session no longer valid")
    user=identity(request,db)
    if verified[0].id!=user.id or user.role!=request.state.user.get("role"):
        raise HTTPException(403,"Access changed; sign in again")
    for cap in ("period.read","compensation.read"):
        require(db,user,cap)
    if capability:require(db,user,capability)
    # Only users with explicit plan-relevant existing capabilities may view planning.
    if not capabilities(db,user).intersection({"compensation.manage","run.approve","audit.read"}):
        raise HTTPException(403,"Compensation planning capability required")
    return user


def plan_row(db,ident):
    row=db.get(CompensationPlan,ident)
    if not row:raise HTTPException(404,"Compensation plan unavailable")
    return row


def money(v):
    return format(v,".2f")


def current_proposals(db,plan_id):
    latest=db.query(CompensationPlanProposal.subject_id,func.max(CompensationPlanProposal.revision).label("revision")).filter_by(
        plan_id=plan_id).group_by(CompensationPlanProposal.subject_id).subquery()
    return db.query(CompensationPlanProposal).join(latest,(latest.c.subject_id==CompensationPlanProposal.subject_id)&(
        latest.c.revision==CompensationPlanProposal.revision)).filter(CompensationPlanProposal.plan_id==plan_id).order_by(
        CompensationPlanProposal.subject_id).all()


def delta(rows):
    return sum((r.proposed_gross-r.baseline_gross for r in rows),Decimal("0.00"))


def independent_plan_reviewer(db,row,user,proposals):
    contributors={x[0] for x in db.query(CompensationPlanProposal.created_by).filter_by(plan_id=row.id).distinct().all()}
    if user.id in contributors|{row.created_by,row.submitted_by}:return False
    own=linked_employee(db,user.id)
    if own and any(db.get(ReviewSubject,p.subject_id).employee_id==own.id for p in proposals):return False
    return True


def plan_shape(row,rows):
    planned=delta(rows)
    return {"id":row.id,"title":row.title,"cycle_id":row.cycle_id,"effective_date":row.effective_date,"currency":row.currency,
            "monthly_budget":money(row.monthly_budget),"planned_monthly_increase":money(planned),"remaining_monthly_budget":money(row.monthly_budget-planned),
            "proposal_count":len(rows),"status":row.status,"version":row.version,"created_by":row.created_by,
            "submitted_by":row.submitted_by,"decided_by":row.decided_by,"decision_note":row.decision_note,"applied_to_payroll":False}


def baseline(db,employee_id,effective_date):
    c=db.query(EmployeeCompensation).filter(EmployeeCompensation.employee_id==employee_id,
        EmployeeCompensation.effective_from<=effective_date).order_by(EmployeeCompensation.effective_from.desc()).first()
    if not c:raise HTTPException(409,"No configured compensation baseline at selected effective date")
    gross=db.query(func.sum(SalaryStructureLine.amount)).join(SalaryComponent,SalaryComponent.id==SalaryStructureLine.component_id).filter(
        SalaryStructureLine.structure_id==c.structure_id,SalaryComponent.kind=="Earning").scalar()
    if gross is None or gross<=0:raise HTTPException(409,"Missing or invalid configured gross baseline")
    return c,gross


def approved_calibration(db,s):
    c=latest_calibration(db,s);d=latest_draft(db,s)
    if not c or c.status!="Approved" or not d or c.draft_id!=d.id:
        raise HTTPException(409,"Current independently approved calibration required")
    return c


def proposal_shape(row,employee):
    return {"id":row.id,"subject_id":row.subject_id,"employee_name":employee.full_name if employee else "Unavailable employee",
            "revision":row.revision,"baseline_gross":money(row.baseline_gross),"proposed_gross":money(row.proposed_gross),
            "monthly_increase":money(row.proposed_gross-row.baseline_gross),"rationale":row.rationale,
            "compensation_id":row.compensation_id,"calibration_id":row.calibration_id}


@planning.get("/cycles")
def plan_cycles(request:Request,response:Response,offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),db:Session=Depends(get_db)):
    plan_auth(request,response,db)
    rows=db.query(ReviewCycle).filter_by(status="Closed").order_by(ReviewCycle.id.desc()).offset(offset).limit(limit+1).all()
    return {"items":[{"id":r.id,"title":r.title,"period_end":r.period_end} for r in rows[:limit]],"has_more":len(rows)>limit}


@planning.get("/plans")
def plans(request:Request,response:Response,offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),db:Session=Depends(get_db)):
    user=plan_auth(request,response,db)
    rows=db.query(CompensationPlan).order_by(CompensationPlan.id.desc()).offset(offset).limit(limit+1).all()
    return {"items":[plan_shape(r,current_proposals(db,r.id)) for r in rows[:limit]],"has_more":len(rows)>limit,
            "actor_id":user.id,"can_manage":"compensation.manage" in capabilities(db,user),"can_approve":"run.approve" in capabilities(db,user)}


@planning.post("/plans",status_code=201)
def create_plan(payload:PlanCreate,request:Request,response:Response,db:Session=Depends(get_db)):
    user=plan_auth(request,response,db,write=True,capability="compensation.manage")
    c=cycle_row(db,payload.cycle_id)
    if c.status!="Closed" or payload.effective_date<=c.period_end:
        raise HTTPException(422,"Closed review cycle and effective date after its evidence period required")
    if payload.effective_date<now().date():
        raise HTTPException(422,"Planning effective date must not be in the past")
    row=CompensationPlan(title=clean(payload.title),cycle_id=c.id,effective_date=payload.effective_date,currency=payload.currency,
                         monthly_budget=Decimal(payload.monthly_budget),created_by=user.id)
    db.add(row);db.flush();record_event(db,row,user,"Created");commit(db)
    return plan_shape(row,[])



def record_event(db,row,user,action,note=None):
    db.add(CompensationPlanEvent(plan_id=row.id,version=row.version,actor_id=user.id,action=action,note=note))
    audit(db,user,"COMPENSATION_PLAN_"+action.upper(),True)


@planning.get("/plans/{plan_id}")
def plan_detail(plan_id:int,request:Request,response:Response,offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),db:Session=Depends(get_db)):
    user=plan_auth(request,response,db);row=plan_row(db,plan_id);proposals=current_proposals(db,row.id)
    items=[]
    for p in proposals[offset:offset+limit]:
        s=db.get(ReviewSubject,p.subject_id)
        items.append(proposal_shape(p,active_employee(db,s.employee_id) if s else None))
    events=db.query(CompensationPlanEvent).filter_by(plan_id=row.id).order_by(CompensationPlanEvent.version.desc()).limit(50).all()
    return {"plan":plan_shape(row,proposals),"items":items,"has_more":len(proposals)>offset+limit,
            "events":[{"version":e.version,"action":e.action,"note":e.note,"actor_id":e.actor_id,"created_at":e.created_at} for e in events],
            "actor_id":user.id,"can_manage":"compensation.manage" in capabilities(db,user),"can_approve":"run.approve" in capabilities(db,user),
            "independent_approver":independent_plan_reviewer(db,row,user,proposals)}


@planning.get("/plans/{plan_id}/eligible")
def eligible(plan_id:int,request:Request,response:Response,offset:int=Query(0,ge=0),limit:int=Query(30,ge=1,le=100),db:Session=Depends(get_db)):
    plan_auth(request,response,db);row=plan_row(db,plan_id)
    latest=db.query(CalibrationDecision.subject_id,func.max(CalibrationDecision.revision).label("revision")).group_by(
        CalibrationDecision.subject_id).subquery()
    latest_evidence=db.query(ReviewEvidenceDraft.subject_id,func.max(ReviewEvidenceDraft.revision).label("revision")).group_by(
        ReviewEvidenceDraft.subject_id).subquery()
    rows=db.query(ReviewSubject,Employee).join(Employee,Employee.id==ReviewSubject.employee_id).join(
        CalibrationDecision,CalibrationDecision.subject_id==ReviewSubject.id).join(latest,(latest.c.subject_id==CalibrationDecision.subject_id)&(
        latest.c.revision==CalibrationDecision.revision)).join(ReviewEvidenceDraft,ReviewEvidenceDraft.id==CalibrationDecision.draft_id).join(
        latest_evidence,(latest_evidence.c.subject_id==ReviewEvidenceDraft.subject_id)&(latest_evidence.c.revision==ReviewEvidenceDraft.revision)).filter(
        ReviewSubject.cycle_id==row.cycle_id,CalibrationDecision.status=="Approved",Employee.deleted_at.is_(None),Employee.is_active.is_(True)).order_by(
        ReviewSubject.id).offset(offset).limit(limit+1).all()
    items=[]
    for s,e in rows[:limit]:
        try:
            _,gross=baseline(db,e.id,row.effective_date)
            items.append({"subject_id":s.id,"employee_name":e.full_name,"baseline_gross":money(gross),"eligible":True})
        except HTTPException:
            items.append({"subject_id":s.id,"employee_name":e.full_name,"baseline_gross":None,"eligible":False})
    # No ratings or confidential review feedback enter the payroll planning response.
    return {"items":items,"has_more":len(rows)>limit}


@planning.post("/plans/{plan_id}/proposals",status_code=201)
def proposal(plan_id:int,payload:ProposalInput,request:Request,response:Response,db:Session=Depends(get_db)):
    user=plan_auth(request,response,db,write=True,capability="compensation.manage");row=plan_row(db,plan_id)
    if row.version!=payload.expected_version or row.status not in ("Draft","Returned"):
        raise HTTPException(409,"Plan changed or no longer editable")
    s=subject_row(db,payload.subject_id)
    independent_subject(db,user,s)
    if s.cycle_id!=row.cycle_id:raise HTTPException(404,"Subject unavailable in this plan")
    c=approved_calibration(db,s);b,gross=baseline(db,s.employee_id,row.effective_date)
    proposed=Decimal(payload.proposed_gross)
    if proposed<gross:raise HTTPException(422,"This workflow plans nonnegative gross increases only")
    current=current_proposals(db,row.id)
    previous=next((p for p in current if p.subject_id==s.id),None)
    if len(current)>=500 and not previous:raise HTTPException(422,"Maximum 500 proposal subjects per plan")
    revised=delta([p for p in current if p.subject_id!=s.id])+proposed-gross
    if revised>row.monthly_budget:raise HTTPException(422,"Proposed increase exceeds the monthly plan budget")
    p=CompensationPlanProposal(plan_id=row.id,subject_id=s.id,calibration_id=c.id,compensation_id=b.id,
                               revision=(previous.revision if previous else 0)+1,baseline_gross=gross,proposed_gross=proposed,
                               rationale=clean(payload.rationale),created_by=user.id)
    db.add(p);db.flush();row.version+=1;record_event(db,row,user,"Proposal");commit(db)
    return {"proposal":proposal_shape(p,active_employee(db,s.employee_id)),"plan_version":row.version}


def validate_plan(db,row,proposals):
    if not proposals or delta(proposals)>row.monthly_budget:
        raise HTTPException(409,"Nonempty plan within the monthly budget required")
    if row.effective_date<now().date():raise HTTPException(409,"Planning effective date has passed")
    for p in proposals:
        s=subject_row(db,p.subject_id);c=approved_calibration(db,s);b,gross=baseline(db,s.employee_id,row.effective_date)
        if c.id!=p.calibration_id or b.id!=p.compensation_id or gross!=p.baseline_gross:
            raise HTTPException(409,"Calibration or compensation baseline changed; revise proposals before approval")


@planning.post("/plans/{plan_id}/submit")
def submit_plan(plan_id:int,payload:Version,request:Request,response:Response,db:Session=Depends(get_db)):
    user=plan_auth(request,response,db,write=True,capability="compensation.manage");row=plan_row(db,plan_id)
    if row.version!=payload.expected_version or row.status not in ("Draft","Returned"):
        raise HTTPException(409,"Plan changed or cannot be submitted")
    proposals=current_proposals(db,row.id);validate_plan(db,row,proposals)
    row.status="Submitted";row.submitted_by=user.id;row.decided_by=None;row.decision_note=None;row.decided_at=None;row.version+=1
    record_event(db,row,user,"Submitted");commit(db)
    return plan_shape(row,proposals)


@planning.post("/plans/{plan_id}/decision")
def plan_decision(plan_id:int,payload:Decision,request:Request,response:Response,db:Session=Depends(get_db)):
    user=plan_auth(request,response,db,write=True,capability="run.approve");row=plan_row(db,plan_id)
    expected(row,payload.expected_version,"Submitted")
    # Independent both from plan author and every historical contributor.
    proposals=current_proposals(db,row.id)
    if not independent_plan_reviewer(db,row,user,proposals):
        raise HTTPException(403,"Independent compensation plan approver required")
    if payload.action=="Approved":validate_plan(db,row,proposals)
    row.status=payload.action;row.decided_by=user.id;row.decision_note=clean(payload.note);row.decided_at=now();row.version+=1
    record_event(db,row,user,payload.action,row.decision_note);commit(db)
    return plan_shape(row,proposals)
