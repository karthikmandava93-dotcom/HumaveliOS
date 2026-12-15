"""V11.5 payroll governance. Finalization seals an estimate; never transfers funds."""
import hashlib
import json
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import Field
from sqlalchemy.orm import Session
from sqlalchemy.exc import IntegrityError
from database import get_db
from models import (PayrollApproval, PayrollApprovalEvent, PayrollFinalization, PayrollRun,
    PayrollEntry, PayrollEntryLine, PayrollPeriod, PayrollAdjustment, PayrollEvent, AuditLog)
from payroll_router import identity, require, private, capabilities, serialize_payroll_write
from payroll_processing_router import run_shape, candidates, calculate_entry, money
from compensation_router import Payload

router=APIRouter(prefix="/payroll/governance",tags=["Payroll governance"])

class Submit(Payload):
    run_id:int=Field(gt=0,strict=True)
    expected_revision:int=Field(gt=0,strict=True)

class Decision(Payload):
    expected_version:int=Field(gt=0,strict=True)
    action:Literal["Review","Approve","Reject","Finalize"]
    reason:str|None=Field(default=None,max_length=500)

def auth(request,response,db,cap=None,write=False):
    private(response)
    if write:serialize_payroll_write(db)
    user=identity(request,db)
    require(db,user,"period.read")
    require(db,user,"compensation.read")
    grants=capabilities(db,user)
    if cap:require(db,user,cap)
    elif not grants.intersection({"run.prepare","run.approve","run.finalize","audit.read"}):
        raise HTTPException(403,"Payroll governance capability required")
    return user

def canonical(entries):
    return hashlib.sha256(json.dumps(entries,sort_keys=True,separators=(",",":"),ensure_ascii=False).encode()).hexdigest()

def normalize(entry,lines):
    return {**entry,"lines":sorted([{**l,"amount":money(l["amount"])} for l in lines],key=lambda l:(l["source"],l["code"],l["kind"],l["name"],l["amount"]))}

def stored(db,run):
    rows=[]
    for e in db.query(PayrollEntry).filter_by(run_id=run.id).order_by(PayrollEntry.employee_id):
        fields={k:getattr(e,k) for k in ("employee_id","employee_code","employee_name","compensation_id","structure_id","status","issue")}
        fields.update({k:money(getattr(e,k)) for k in ("gross","deductions","employer","net")})
        lines=[{k:getattr(l,k) for k in ("code","name","kind","source","amount")} for l in db.query(PayrollEntryLine).filter_by(entry_id=e.id)]
        rows.append(normalize(fields,lines))
    return rows

def check_current(db,run):
    p=db.get(PayrollPeriod,run.period_id)
    latest=db.query(PayrollRun).filter_by(period_id=p.id).order_by(PayrollRun.revision.desc()).first()
    if p.status!="Open" or p.version!=run.period_version or latest.id!=run.id:
        raise HTTPException(409,"Payroll snapshot is stale or period locked")
    if run.status!="Calculated":raise HTTPException(409,"Blocked payroll cannot enter approval")
    saved=stored(db,run)
    if not saved or any(e["status"]!="Calculated" for e in saved):raise HTTPException(409,"Payroll has blocking issues")
    by_employee={}
    for a in db.query(PayrollAdjustment).filter_by(period_id=p.id,voided_at=None):
        by_employee.setdefault(a.employee_id,[]).append(a)
    current=[]
    people=candidates(db,p)
    if set(by_employee)-{e.id for e,_ in people}:raise HTTPException(409,"Payroll adjustment eligibility changed")
    for e,issue in people:
        entry,lines=calculate_entry(db,p,e,issue,by_employee.get(e.id,[]))
        entry.update({k:money(entry[k]) for k in ("gross","deductions","employer","net")})
        current.append(normalize(entry,lines))
    digest=canonical(saved)
    if digest!=canonical(current):raise HTTPException(409,"Payroll inputs changed; calculate a new revision")
    return p,digest

def shape(db,row,user):
    run=db.get(PayrollRun,row.run_id)
    grants=capabilities(db,user)
    actions=[]
    if row.status=="Submitted" and "run.approve" in grants and user.id not in (row.submitted_by,run.created_by):actions=["Review","Reject"]
    if row.status=="UnderReview" and "run.approve" in grants and row.reviewer_id==user.id:actions=["Approve","Reject"]
    if row.status=="Approved" and "run.finalize" in grants and user.id not in (row.submitted_by,row.reviewer_id,run.created_by):actions=["Finalize"]
    if row.status=="Approved" and "run.approve" in grants and row.reviewer_id==user.id:actions.append("Reject")
    return {"id":row.id,"status":row.status,"version":row.version,"run":run_shape(db,run),"allowed_actions":actions}

def record(db,user,row,action,reason=None):
    db.add(PayrollApprovalEvent(approval_id=row.id,actor_id=user.id,version=row.version,action=action,reason=reason))
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,
        action="PAYROLL_GOV_"+action.upper(),module="Payroll",target_type="PayrollGovernance",
        result="allowed",details="Restricted payroll governance event"))
    try:db.commit()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Payroll governance conflict")

@router.get("/queue")
def queue(request:Request,response:Response,db:Session=Depends(get_db)):
    user=auth(request,response,db)
    grants=capabilities(db,user)
    available=[]
    if "run.prepare" in grants:
        for p in db.query(PayrollPeriod).filter_by(status="Open").order_by(PayrollPeriod.id.desc()).limit(120):
            if db.query(PayrollApproval).filter_by(period_id=p.id,active_slot=1).first():continue
            run=db.query(PayrollRun).filter_by(period_id=p.id).order_by(PayrollRun.revision.desc()).first()
            if run and run.created_by==user.id and run.status=="Calculated" and not db.query(PayrollApproval).filter_by(run_id=run.id).first():
                available.append(run_shape(db,run))
    rows=db.query(PayrollApproval).order_by(PayrollApproval.id.desc()).limit(100).all()
    return {"available":available,"approvals":[shape(db,r,user) for r in rows]}

@router.post("/submit",status_code=201)
def submit(payload:Submit,request:Request,response:Response,db:Session=Depends(get_db)):
    user=auth(request,response,db,"run.prepare",True)
    run=db.get(PayrollRun,payload.run_id)
    if not run:raise HTTPException(404,"Payroll snapshot unavailable")
    if run.created_by!=user.id:raise HTTPException(403,"Original preparer required")
    if run.revision!=payload.expected_revision:raise HTTPException(409,"Payroll revision changed")
    p,digest=check_current(db,run)
    if db.query(PayrollApproval).filter_by(run_id=run.id).first() or db.query(PayrollApproval).filter_by(period_id=p.id,active_slot=1).first():
        raise HTTPException(409,"Payroll already submitted")
    row=PayrollApproval(run_id=run.id,period_id=p.id,status="Submitted",submitted_by=user.id,snapshot_digest=digest)
    db.add(row)
    try:db.flush()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Payroll submission conflict")
    record(db,user,row,"Submit")
    return shape(db,row,user)

@router.get("/approvals/{approval_id}/entries")
def entries(approval_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db)
    row=db.get(PayrollApproval,approval_id)
    if not row:raise HTTPException(404,"Approval unavailable")
    return stored(db,db.get(PayrollRun,row.run_id))

@router.get("/approvals/{approval_id}/history")
def history(approval_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db,"audit.read")
    if not db.get(PayrollApproval,approval_id):raise HTTPException(404,"Approval unavailable")
    return [{"version":e.version,"action":e.action,"actor_id":e.actor_id,"reason":e.reason,"created_at":e.created_at.isoformat()} for e in db.query(PayrollApprovalEvent).filter_by(approval_id=approval_id).order_by(PayrollApprovalEvent.version)]

@router.post("/approvals/{approval_id}/decision")
def decision(approval_id:int,payload:Decision,request:Request,response:Response,db:Session=Depends(get_db)):
    user=auth(request,response,db,"run.finalize" if payload.action=="Finalize" else "run.approve",True)
    row=db.get(PayrollApproval,approval_id)
    if not row:raise HTTPException(404,"Approval unavailable")
    if row.version!=payload.expected_version:raise HTTPException(409,"Approval version changed")
    run=db.get(PayrollRun,row.run_id)
    if user.id in (row.submitted_by,run.created_by):raise HTTPException(403,"Independent actor required")
    action=payload.action
    if action=="Finalize" and user.id==row.reviewer_id:raise HTTPException(403,"Independent finalizer required")
    if action not in shape(db,row,user)["allowed_actions"]:raise HTTPException(409,"Approval transition unavailable")
    if action=="Reject":
        if not payload.reason or not payload.reason.strip():raise HTTPException(422,"Rejection reason required")
        row.status="Rejected";row.active_slot=None;row.reviewer_id=user.id
    else:
        p,digest=check_current(db,run)
        if digest!=row.snapshot_digest:raise HTTPException(409,"Snapshot integrity changed")
        if action=="Review":row.status="UnderReview";row.reviewer_id=user.id
        elif action=="Approve":row.status="Approved"
        else:
            row.status="Finalized"
            db.add(PayrollFinalization(approval_id=row.id,period_id=p.id,run_id=run.id,finalized_by=user.id,snapshot_digest=digest))
            p.status="Locked";p.version+=1
            db.add(PayrollEvent(period_id=p.id,actor_id=user.id,action="PERIOD_FINALIZED",version=p.version))
    row.version+=1
    record(db,user,row,action,payload.reason)
    return shape(db,row,user)
