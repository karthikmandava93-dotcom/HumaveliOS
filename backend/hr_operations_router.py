"""HR Operations foundation. No legacy mutation or permission-seeding in request transactions."""
from typing import Literal
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends, HTTPException, Request, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session
from sqlalchemy import func, or_, and_
from database import get_db
from models import HROperationRequest, HROperationEvent, Employee, User, UserEmployeeLink, AuditLog, HRRequestComment
from rbac_engine import get_principal_from_request

router = APIRouter(prefix="/hr-operations", tags=["HR Operations"])
ROLES = {"admin", "hr", "manager", "employee"}
TRANSITIONS = {"Submitted": {"Assigned", "Cancelled"}, "Assigned": {"In Progress", "Cancelled"},
               "In Progress": {"Resolved", "Cancelled"}, "Resolved": {"Closed", "In Progress"},
               "Closed": set(), "Cancelled": set()}

class CreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    employee_id: int | None = Field(default=None, gt=0)
    category: Literal["General", "Documentation", "Employee Records", "Onboarding", "Offboarding"]
    title: str = Field(min_length=1, max_length=200)
    description: str = Field(min_length=1, max_length=4000)
    priority: Literal["Low", "Medium", "High"] = "Medium"

class ChangeRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expected_version: int = Field(ge=1)
    status: Literal["Assigned", "In Progress", "Resolved", "Closed", "Cancelled"]
    assigned_to: int | None = Field(default=None, gt=0)

def principal(request, db):
    p = get_principal_from_request(request, db)
    if p.role not in ROLES:
        raise HTTPException(403, "Operations access denied")
    # Explicit account-to-employee link; never infer ownership from a name/email.
    link = db.query(UserEmployeeLink).join(Employee, Employee.id == UserEmployeeLink.employee_id).filter(
        UserEmployeeLink.user_id == p.user_id, Employee.deleted_at.is_(None), Employee.is_active.is_(True)).first()
    return p, link.employee_id if link else None

def scope(db, p, own):
    q = db.query(HROperationRequest)
    if p.role == "hr":
        return q
    if p.role == "admin":
        # Aggregate access is separate; record access remains own only.
        return q.filter(HROperationRequest.employee_id == own) if own else q.filter(False)
    # No team-wide access until stable reporting relationships are available.
    return q.filter(HROperationRequest.employee_id == own) if own else q.filter(False)

SLA_HOURS = {"Low":120,"Medium":72,"High":24}
TERMINAL = ("Resolved","Closed","Cancelled")

def sla(row, now=None):
    now = now or datetime.utcnow()
    due = row.created_at + timedelta(hours=SLA_HOURS[row.priority])
    remaining = (due-now).total_seconds()/3600
    state = "inactive" if row.status in TERMINAL else "breached" if remaining <= 0 else "due_soon" if remaining <= 12 else "on_track"
    return {"due_at":due.isoformat()+"Z","state":state,"hours_remaining":round(remaining,1) if state!="inactive" else None,"escalation_required":state=="breached" or (row.priority=="High" and row.status=="Submitted")}

def visible_version(db,row):
    return row.version-db.query(HROperationEvent).filter_by(request_id=row.id,action="INTERNAL_COMMENT").count()

def shape(row,db=None,p=None,now=None):
    result={**{k: getattr(row, k) for k in ("id","employee_id","category","title","description","priority","status","version","created_at","updated_at","assigned_to")}, "sla":sla(row,now)}
    if p is not None and p.role!="hr":
        result["version"]=visible_version(db,row)
        last=db.query(HROperationEvent.created_at).filter(HROperationEvent.request_id==row.id,HROperationEvent.action!="INTERNAL_COMMENT").order_by(HROperationEvent.version.desc()).first()
        result["updated_at"]=last[0] if last else row.created_at
    return result

def record(db, p, row, action, previous=None):
    db.add(HROperationEvent(request_id=row.id, actor_id=p.user_id, version=row.version, action=action,
                             previous_status=previous, status=row.status))
    db.add(AuditLog(actor_user_id=p.user_id, actor_email=p.email, actor_role=p.role, action="HR_REQUEST_"+action,
                    module="HR Operations", target_type="HRRequest", target_id=str(row.id), result="allowed",
                    details="Request state recorded"))
    # No intermediate commits: audit and state changes succeed or fail together.
    db.commit()
    db.refresh(row)

@router.get("/summary")
def summary(request: Request, db: Session = Depends(get_db)):
    p, own = principal(request, db)
    q = db.query(HROperationRequest) if p.role == "admin" else scope(db,p,own)
    counts = dict(q.with_entities(HROperationRequest.status, func.count(HROperationRequest.id)).group_by(HROperationRequest.status).all())
    return {"total":sum(counts.values()),"by_status":counts,"scope":"aggregate" if p.role=="admin" else "all" if p.role=="hr" else "own"}

@router.get("/intelligence")
def intelligence(request: Request, db: Session = Depends(get_db)):
    p, own = principal(request, db)
    q = db.query(HROperationRequest) if p.role=="admin" else scope(db,p,own)
    now = datetime.utcnow()
    active = q.filter(~HROperationRequest.status.in_(TERMINAL))
    counts = {"active":active.count(),"unassigned":active.filter(HROperationRequest.assigned_to.is_(None)).count(),"breached":0,"due_soon":0,"escalations":0}
    for priority,hours in SLA_HOURS.items():
        bucket=active.filter(HROperationRequest.priority==priority)
        cutoff=now-timedelta(hours=hours)
        counts["breached"]+=bucket.filter(HROperationRequest.created_at<=cutoff).count()
        counts["due_soon"]+=bucket.filter(HROperationRequest.created_at>cutoff,HROperationRequest.created_at<=cutoff+timedelta(hours=12)).count()
        condition=HROperationRequest.created_at<=cutoff
        if priority=="High":
            condition=or_(condition,HROperationRequest.status=="Submitted")
        counts["escalations"]+=bucket.filter(condition).count()
    return {"counts":counts,"policy_hours":SLA_HOURS,"clock":"elapsed_calendar_hours","delivery":"in_app_on_request"}

@router.get("/assignees")
def assignees(request: Request, db: Session = Depends(get_db)):
    p,_=principal(request,db)
    if p.role!="hr": raise HTTPException(403,"HR authorization required")
    return [{"id":u.id,"email":u.email} for u in db.query(User).filter(User.role=="hr",User.is_active.is_(True),User.deleted_at.is_(None)).order_by(User.email).limit(100).all()]

def filter_attention(q, attention, now):
    # SQL-side filtering before pagination, with the same clock and policy as sla().
    if not attention:
        return q
    if attention == "inactive":
        return q.filter(HROperationRequest.status.in_(TERMINAL))
    q = q.filter(~HROperationRequest.status.in_(TERMINAL))
    if attention == "active":
        return q
    if attention == "unassigned":
        return q.filter(HROperationRequest.assigned_to.is_(None))
    conditions = []
    for priority, hours in SLA_HOURS.items():
        cutoff = now - timedelta(hours=hours)
        created = HROperationRequest.created_at
        if attention == "breached":
            match = created <= cutoff
        elif attention == "due_soon":
            match = and_(created > cutoff, created <= cutoff + timedelta(hours=12))
        elif attention == "on_track":
            match = created > cutoff + timedelta(hours=12)
        elif attention == "escalation":
            match = created <= cutoff
            if priority == "High":
                match = or_(match, HROperationRequest.status == "Submitted")
        else:
            raise ValueError("Unsupported attention filter")
        conditions.append(and_(HROperationRequest.priority == priority, match))
    return q.filter(or_(*conditions))


@router.get("/requests")
def requests(request: Request, db: Session = Depends(get_db), limit: int = Query(50, ge=1, le=100), offset: int = Query(0, ge=0), search: str = Query("", max_length=200), status: Literal["Submitted","Assigned","In Progress","Resolved","Closed","Cancelled"] | None = None, priority: Literal["Low","Medium","High"] | None = None, category: Literal["General","Documentation","Employee Records","Onboarding","Offboarding"] | None = None, attention: Literal["active","breached","due_soon","on_track","escalation","unassigned","inactive"] | None = None, sort: Literal["newest","oldest"] = "newest"):
    p, own = principal(request, db)
    q=scope(db,p,own)
    if search.strip(): q=q.filter(HROperationRequest.title.icontains(search.strip(),autoescape=True))
    if status: q=q.filter(HROperationRequest.status==status)
    if priority: q=q.filter(HROperationRequest.priority==priority)
    if category: q=q.filter(HROperationRequest.category==category)
    now = datetime.utcnow()
    q = filter_attention(q, attention, now)
    ordering = (HROperationRequest.created_at.asc(), HROperationRequest.id.asc()) if sort == "oldest" else (HROperationRequest.id.desc(),)
    return [shape(row,db,p,now) for row in q.order_by(*ordering).offset(offset).limit(limit).all()]

@router.post("/requests", status_code=201)
def create(payload: CreateRequest, request: Request, db: Session = Depends(get_db)):
    p, own = principal(request,db)
    target = payload.employee_id if payload.employee_id is not None else own
    if target is None or (p.role != "hr" and target != own):
        raise HTTPException(403,"Employee scope required")
    if not db.query(Employee).filter(Employee.id==target,Employee.deleted_at.is_(None),Employee.is_active.is_(True)).first():
        raise HTTPException(404,"Employee unavailable")
    row=HROperationRequest(employee_id=target,created_by=p.user_id,category=payload.category,title=payload.title,
                           description=payload.description,priority=payload.priority,status="Submitted",version=1)
    db.add(row)
    db.flush()
    record(db,p,row,"CREATED")
    return shape(row,db,p)

@router.get("/requests/{request_id}")
def detail(request_id: int, request: Request, db: Session = Depends(get_db)):
    p, own=principal(request,db)
    row=scope(db,p,own).filter(HROperationRequest.id==request_id).first()
    if not row:
        raise HTTPException(404,"Request not found")
    events=db.query(HROperationEvent).filter(HROperationEvent.request_id==row.id).order_by(HROperationEvent.version).all()
    if p.role != "hr":
        events = [e for e in events if e.action != "INTERNAL_COMMENT"]
    return {**shape(row,db,p),"events":[{"version":e.version if p.role=="hr" else i+1,"action":e.action,"status":e.status,"previous_status":e.previous_status,"created_at":e.created_at} for i,e in enumerate(events)]}

@router.patch("/requests/{request_id}")
def change(request_id: int, payload: ChangeRequest, request: Request, db: Session = Depends(get_db)):
    p, own=principal(request,db)
    if p.role!="hr":
        raise HTTPException(403,"HR authorization required")
    row=scope(db,p,own).filter(HROperationRequest.id==request_id).with_for_update().first()
    if not row:
        raise HTTPException(404,"Request not found")
    if row.version!=payload.expected_version:
        raise HTTPException(409,"Request changed; refresh")
    if payload.status not in TRANSITIONS[row.status]:
        raise HTTPException(409,"Invalid transition")
    if payload.status=="Assigned":
        if payload.assigned_to is None or not db.query(User).filter(User.id==payload.assigned_to,User.role=="hr",User.is_active.is_(True),User.deleted_at.is_(None)).first():
            raise HTTPException(400,"Active HR assignee required")
        row.assigned_to=payload.assigned_to
    elif payload.assigned_to is not None:
        raise HTTPException(400,"Assignee only permitted during assignment")
    old=row.status
    row.status=payload.status
    row.version+=1
    record(db,p,row,"TRANSITION",old)
    return shape(row)


class CommentInput(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)
    body: str=Field(min_length=1,max_length=4000)
    visibility: Literal["public","internal"]="public"
    expected_version: int=Field(ge=1)

@router.get("/requests/{request_id}/comments")
def comments(request_id: int, request: Request, db: Session=Depends(get_db), limit: int=Query(50,ge=1,le=100), offset: int=Query(0,ge=0)):
    p,own=principal(request,db)
    row=scope(db,p,own).filter(HROperationRequest.id==request_id).first()
    if not row: raise HTTPException(404,"Request not found")
    q=db.query(HRRequestComment).filter(HRRequestComment.request_id==row.id)
    if p.role!="hr": q=q.filter(HRRequestComment.visibility=="public")
    return [{"id":c.id,"body":c.body,"visibility":c.visibility,"created_at":c.created_at,"mine":c.actor_id==p.user_id} for c in q.order_by(HRRequestComment.id.desc()).offset(offset).limit(limit).all()]

@router.post("/requests/{request_id}/comments",status_code=201)
def add_comment(request_id: int,payload: CommentInput,request: Request,db: Session=Depends(get_db)):
    p,own=principal(request,db)
    if payload.visibility=="internal" and p.role!="hr": raise HTTPException(403,"HR authorization required")
    row=scope(db,p,own).filter(HROperationRequest.id==request_id).with_for_update().first()
    if not row: raise HTTPException(404,"Request not found")
    if row.status in {"Closed","Cancelled"}: raise HTTPException(409,"Request is closed")
    if (row.version if p.role=="hr" else visible_version(db,row))!=payload.expected_version: raise HTTPException(409,"Request changed; refresh")
    c=HRRequestComment(request_id=row.id,actor_id=p.user_id,visibility=payload.visibility,body=payload.body)
    db.add(c)
    row.version+=1
    record(db,p,row,"INTERNAL_COMMENT" if payload.visibility=="internal" else "COMMENT",row.status)
    return {"id":c.id,"version":row.version if p.role=="hr" else visible_version(db,row)}

