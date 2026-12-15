"""V11.4: immutable estimated payroll snapshots, no statutory or payment processing."""
from calendar import monthrange
from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response, Query
from pydantic import Field
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from database import get_db
from models import (PayrollPeriod, PayrollRun, PayrollEntry, PayrollEntryLine, PayrollAdjustment,
    PayrollRunEvent, Employee, EmployeeLifecycle, EmployeeCompensation, SalaryStructureVersion, AuditLog)
from payroll_router import identity, require, private, serialize_payroll_write
from compensation_router import Payload, Code, Money, structure_shape

router=APIRouter(prefix="/payroll/processing",tags=["Payroll processing"])
ZERO=Decimal("0.00")
POLICY="FULL_MONTH_ONLY_V1"

class Calculate(Payload):
    period_id:int=Field(gt=0,strict=True)
    expected_revision:int=Field(ge=0,strict=True)

class AdjustmentCreate(Payload):
    period_id:int=Field(gt=0,strict=True)
    employee_id:int=Field(gt=0,strict=True)
    reference:Code
    category:Literal["Bonus","Arrears","OneTimeDeduction"]
    amount:Money

def auth(request,response,db,write=False):
    private(response)
    # No default HR/admin, approval capability, or employee salary access.
    if write: serialize_payroll_write(db)
    user=identity(request,db)
    require(db,user,"period.read")
    require(db,user,"compensation.read")
    require(db,user,"run.prepare")
    return user

def period(db,id,write=False):
    p=db.get(PayrollPeriod,id)
    if not p:raise HTTPException(404,"Payroll period unavailable")
    if write and p.status!="Open":raise HTTPException(409,"Payroll period locked")
    if write:
        from models import PayrollApproval
        if db.query(PayrollApproval).filter_by(period_id=p.id,active_slot=1).first():
            raise HTTPException(409,"Payroll is under governance review")
    return p

def record(db,user,p,action,target):
    db.add(PayrollRunEvent(period_id=p.id,actor_id=user.id,action=action,target_id=target))
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,
        action="PAYROLL_RUN_"+action,module="Payroll",target_type="PayrollProcessing",
        result="allowed",details="Restricted payroll processing event"))
    db.commit()

def commit(db,user,p,action,row):
    try:
        db.flush()
        record(db,user,p,action,row.id)
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Payroll record conflict")

def money(v):return None if v is None else format(v,".2f")

def adjustment_shape(a):
    return {"id":a.id,"period_id":a.period_id,"employee_id":a.employee_id,"reference":a.reference,
        "category":a.category,"kind":a.kind,"amount":money(a.amount),"voided":a.voided_at is not None}

def bounds(p):
    return date(p.year,p.month,1),date(p.year,p.month,monthrange(p.year,p.month)[1])

def candidates(db,p):
    first,last=bounds(p)
    # Include historical exits with known dates. Ambiguous inactive records are blocked, not silently paid.
    employees=db.query(Employee,EmployeeLifecycle).outerjoin(EmployeeLifecycle,EmployeeLifecycle.employee_id==Employee.id).filter(
        Employee.date_of_joining<datetime.combine(last,datetime.max.time())).order_by(Employee.id).all()
    result=[]
    for e,life in employees:
        exit_date=life.exit_date.date() if life and life.exit_date else None
        if exit_date and exit_date<first:continue
        issue=None
        if e.deleted_at:issue="DELETED_EMPLOYEE_REVIEW"
        elif not e.is_active and not exit_date:issue="INACTIVE_EMPLOYEE_REVIEW"
        elif e.date_of_joining.date()>first or (exit_date and exit_date<last):issue="PARTIAL_MONTH_REVIEW"
        result.append((e,issue))
    return result

def calculate_entry(db,p,e,issue,adjustments):
    first,last=bounds(p)
    revisions=db.query(EmployeeCompensation).filter_by(employee_id=e.id).filter(
        EmployeeCompensation.effective_from<=last).order_by(EmployeeCompensation.effective_from.desc()).all()
    assignment=next((a for a in revisions if a.effective_from<=first),None)
    if not issue:
        if any(a.effective_from>first for a in revisions):issue="MID_MONTH_REVISION_REVIEW"
        elif not assignment:issue="MISSING_COMPENSATION"
    lines=[]
    if not issue:
        structure=db.get(SalaryStructureVersion,assignment.structure_id)
        if not structure:issue="INVALID_STRUCTURE"
        else:
            lines=[{**{k:l[k] for k in ("code","name","kind")},"source":"Structure","amount":Decimal(l["amount"])} for l in structure_shape(db,structure)["lines"]]
            lines.extend({"code":a.reference,"name":a.category,"kind":a.kind,"source":"Adjustment","amount":a.amount} for a in adjustments)
    sums={k:ZERO for k in ("Earning","Deduction","EmployerContribution")}
    for l in lines:sums[l["kind"]]+=l["amount"]
    gross=sums["Earning"];deductions=sums["Deduction"];employer=sums["EmployerContribution"]
    if not issue and (gross<=ZERO or deductions>gross):issue="INVALID_TOTALS"
    return {"employee_id":e.id,"employee_code":e.employee_id,"employee_name":e.full_name,
        "compensation_id":assignment.id if assignment else None,"structure_id":assignment.structure_id if assignment else None,
        "status":"Blocked" if issue else "Calculated","issue":issue,
        "gross":None if issue else gross,"deductions":None if issue else deductions,
        "employer":None if issue else employer,"net":None if issue else gross-deductions},lines

def run_shape(db,row):
    entries=db.query(PayrollEntry).filter_by(run_id=row.id).all()
    calculated=[e for e in entries if e.status=="Calculated"]
    p=db.get(PayrollPeriod,row.period_id)
    return {"id":row.id,"period_id":p.id,"year":p.year,"month":p.month,"currency":p.currency,
        "revision":row.revision,"period_version":row.period_version,"status":row.status,"policy":row.policy,
        "candidate_count":len(entries),"calculated_count":len(calculated),"blocked_count":len(entries)-len(calculated),
        **{k:money(sum((getattr(e,k) for e in calculated),ZERO)) for k in ("gross","deductions","employer","net")}}

@router.get("/runs")
def runs(request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db)
    return [run_shape(db,r) for r in db.query(PayrollRun).order_by(PayrollRun.id.desc()).limit(100).all()]

@router.get("/periods")
def periods(request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db)
    return [{"id":p.id,"year":p.year,"month":p.month,"status":p.status,
        "latest_revision":db.query(PayrollRun).filter_by(period_id=p.id).count()} for p in db.query(PayrollPeriod).order_by(PayrollPeriod.year.desc(),PayrollPeriod.month.desc()).limit(120)]

@router.get("/periods/{period_id}/candidates")
def eligible(period_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db);p=period(db,period_id)
    return [{"id":e.id,"employee_code":e.employee_id,"name":e.full_name,"eligibility_issue":issue} for e,issue in candidates(db,p)]

@router.get("/periods/{period_id}/adjustments")
def adjustments(period_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db);period(db,period_id)
    return [adjustment_shape(a) for a in db.query(PayrollAdjustment).filter_by(period_id=period_id).order_by(PayrollAdjustment.id.desc()).all()]

@router.post("/adjustments",status_code=201)
def add_adjustment(payload:AdjustmentCreate,request:Request,response:Response,db:Session=Depends(get_db)):
    user=auth(request,response,db,True);p=period(db,payload.period_id,True)
    require(db,user,"compensation.manage")
    amount=Decimal(payload.amount)
    if amount<=ZERO:raise HTTPException(422,"Positive adjustment required")
    if payload.employee_id not in {e.id for e,issue in candidates(db,p) if issue is None}:
        raise HTTPException(422,"Employee requires eligibility review")
    row=PayrollAdjustment(**{**payload.model_dump(),"amount":amount},kind="Deduction" if payload.category=="OneTimeDeduction" else "Earning",created_by=user.id)
    db.add(row);commit(db,user,p,"ADJUSTMENT_CREATED",row)
    return adjustment_shape(row)

@router.post("/adjustments/{adjustment_id}/void")
def void_adjustment(adjustment_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    user=auth(request,response,db,True);require(db,user,"compensation.manage")
    row=db.get(PayrollAdjustment,adjustment_id)
    if not row:raise HTTPException(404,"Adjustment unavailable")
    p=period(db,row.period_id,True)
    if row.voided_at:raise HTTPException(409,"Adjustment already voided")
    row.voided_at=datetime.utcnow();row.voided_by=user.id
    commit(db,user,p,"ADJUSTMENT_VOIDED",row)
    return adjustment_shape(row)

@router.post("/runs",status_code=201)
def run(payload:Calculate,request:Request,response:Response,db:Session=Depends(get_db)):
    user=auth(request,response,db,True);p=period(db,payload.period_id,True)
    latest=db.query(PayrollRun).filter_by(period_id=p.id).order_by(PayrollRun.revision.desc()).first()
    revision=latest.revision if latest else 0
    if revision!=payload.expected_revision:raise HTTPException(409,"Payroll revision changed")
    people=candidates(db,p)
    if not people:raise HTTPException(422,"No candidate employees")
    if len(people)>5000:raise HTTPException(422,"Payroll exceeds current calculation capacity")
    by_employee={}
    for a in db.query(PayrollAdjustment).filter_by(period_id=p.id,voided_at=None).order_by(PayrollAdjustment.id):
        by_employee.setdefault(a.employee_id,[]).append(a)
    if set(by_employee)-{e.id for e,issue in people}:raise HTTPException(409,"Adjustment requires employee eligibility review")
    snapshots=[calculate_entry(db,p,e,issue,by_employee.get(e.id,[])) for e,issue in people]
    row=PayrollRun(period_id=p.id,revision=revision+1,period_version=p.version,
        status="Blocked" if any(s["status"]=="Blocked" for s,_ in snapshots) else "Calculated",policy=POLICY,created_by=user.id)
    db.add(row)
    try:
        db.flush()
        for snapshot,lines in snapshots:
            entry=PayrollEntry(run_id=row.id,**snapshot);db.add(entry);db.flush()
            db.add_all([PayrollEntryLine(entry_id=entry.id,**l) for l in lines])
        commit(db,user,p,"CALCULATED",row)
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Payroll calculation conflict")
    return run_shape(db,row)

@router.get("/runs/{run_id}/entries")
def entries(run_id:int,request:Request,response:Response,db:Session=Depends(get_db),offset:int=Query(0,ge=0),limit:int=Query(100,ge=1,le=200)):
    auth(request,response,db)
    if not db.get(PayrollRun,run_id):raise HTTPException(404,"Payroll run unavailable")
    rows=db.query(PayrollEntry).filter_by(run_id=run_id).order_by(PayrollEntry.id).offset(offset).limit(limit).all()
    return [{"id":e.id,"employee_id":e.employee_id,"employee_code":e.employee_code,"employee_name":e.employee_name,
        "status":e.status,"issue":e.issue,"structure_id":e.structure_id,"compensation_id":e.compensation_id,
        **{k:money(getattr(e,k)) for k in ("gross","deductions","employer","net")}} for e in rows]

@router.get("/runs/{run_id}/entries/{entry_id}/lines")
def entry_lines(run_id:int,entry_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db)
    if not db.query(PayrollEntry).filter_by(id=entry_id,run_id=run_id).first():raise HTTPException(404,"Payroll entry unavailable")
    return [{"code":l.code,"name":l.name,"kind":l.kind,"source":l.source,"amount":money(l.amount)} for l in db.query(PayrollEntryLine).filter_by(entry_id=entry_id).order_by(PayrollEntryLine.id)]
