"""Human-controlled workflow decisions; no implicit document issuance or legacy mutations."""
import json
from datetime import datetime,timedelta,timezone
from typing import Literal
from fastapi import APIRouter,Depends,HTTPException,Query,Request
from pydantic import BaseModel,ConfigDict,Field
from sqlalchemy import or_
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from hr_operations_router import principal
from models import HRApprovalWorkflow,HRWorkItem,HRWorkDependency,HRWorkEvent,Employee,User,UserEmployeeLink,AuditLog

router=APIRouter(prefix="/hr-work",tags=["Approvals and Tasks"])
DONE=("Approved","Completed")
TERMINAL=(*DONE,"Rejected","Cancelled")

class Input(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)

class WorkflowInput(Input):
    name:str=Field(min_length=1,max_length=120)
    approver_ids:list[int]=Field(min_length=1,max_length=5)

class WorkInput(Input):
    title:str=Field(min_length=1,max_length=200)
    description:str=Field(min_length=1,max_length=4000)
    kind:Literal["Approval","Task"]
    priority:Literal["Low","Medium","High"]="Medium"
    employee_id:int=Field(gt=0)
    owner_id:int|None=Field(None,gt=0)
    workflow_id:int|None=Field(None,gt=0)
    due_at:datetime
    prerequisites:list[int]=Field(default_factory=list,max_length=20)

class Decision(Input):
    action:Literal["Start","Complete","Approve","Reject","Cancel"]
    expected_version:int=Field(ge=1)
    reason:str=Field(min_length=1,max_length=500)

def hr(request,db):
    p,_=principal(request,db)
    if p.role!="hr":raise HTTPException(403,"HR authorization required")
    return p

def active_user(db,id):
    return db.query(User).filter(User.id==id,User.is_active.is_(True),User.deleted_at.is_(None)).first()

def approvers(w):
    return json.loads(w.approver_ids)

def audit(db,p,action,target,target_type):
    db.add(AuditLog(actor_user_id=p.user_id,actor_email=p.email,actor_role=p.role,action="HR_WORK_"+action,module="Approvals & Tasks",target_type=target_type,target_id=str(target),result="allowed",details="Work lifecycle event"))

def record(db,p,row,action,reason=None):
    db.add(HRWorkEvent(item_id=row.id,actor_id=p.user_id,version=row.version,action=action,reason=reason))
    audit(db,p,action,row.id,"HRWorkItem")
    db.commit()
    db.refresh(row)

def scope(db,p,own):
    q=db.query(HRWorkItem)
    if p.role=="hr":return q
    # Explicit current ownership OR own employee record; no manager team inference.
    return q.filter(or_(HRWorkItem.owner_id==p.user_id,HRWorkItem.employee_id==own)) if own else q.filter(HRWorkItem.owner_id==p.user_id)

def get_item(db,p,own,id,lock=False):
    q=scope(db,p,own).filter(HRWorkItem.id==id)
    row=(q.with_for_update() if lock else q).first()
    if not row:raise HTTPException(404,"Work item unavailable")
    return row

def blocked(db,row):
    return db.query(HRWorkDependency).join(HRWorkItem,HRWorkItem.id==HRWorkDependency.prerequisite_id).filter(HRWorkDependency.item_id==row.id,~HRWorkItem.status.in_(DONE)).count()>0

def timing(row,now=None):
    remaining=(row.due_at-(now or datetime.utcnow())).total_seconds()
    return "inactive" if row.status in TERMINAL else "overdue" if remaining<=0 else "due_soon" if remaining<=86400 else "on_track"

def shape(db,p,row,now=None):
    workflow=db.get(HRApprovalWorkflow,row.workflow_id) if row.workflow_id else None
    owner=p.user_id==row.owner_id
    is_blocked=blocked(db,row)
    actions=[]
    if row.status not in TERMINAL:
        if p.role=="hr":actions.append("Cancel")
        if owner and p.role in ("hr","manager") and p.user_id!=row.created_by and row.kind=="Approval" and workflow and row.step<len(approvers(workflow)) and approvers(workflow)[row.step]==p.user_id:
            if not is_blocked:actions.append("Approve")
            actions.append("Reject")
        if owner and row.kind=="Task" and not is_blocked and row.status in ("Pending","In Progress"):
            actions.append("Start" if row.status=="Pending" else "Complete")
    return {**{k:getattr(row,k) for k in ("id","title","description","kind","status","priority","employee_id","owner_id","workflow_id","step","version")},"due_at":row.due_at.isoformat()+"Z","timing":timing(row,now),"blocked":is_blocked,"actions":actions,"step_count":len(approvers(workflow)) if workflow else 0}

@router.get("/owners")
def owners(request:Request,db:Session=Depends(get_db)):
    hr(request,db)
    return [{"id":u.id,"email":u.email,"role":u.role} for u in db.query(User).filter(User.is_active.is_(True),User.deleted_at.is_(None),User.role.in_(("hr","manager","employee","admin"))).order_by(User.email).limit(200).all()]

@router.get("/workflows")
def workflows(request:Request,db:Session=Depends(get_db)):
    hr(request,db)
    return [{"id":w.id,"name":w.name,"version":w.version,"approver_ids":approvers(w)} for w in db.query(HRApprovalWorkflow).order_by(HRApprovalWorkflow.id.desc()).limit(200).all()]

@router.post("/workflows",status_code=201)
def create_workflow(payload:WorkflowInput,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db)
    if len(set(payload.approver_ids))!=len(payload.approver_ids):raise HTTPException(422,"Approvers must be distinct")
    for id in payload.approver_ids:
        u=active_user(db,id)
        if not u or u.role not in ("hr","manager"):raise HTTPException(422,"Approvers must be active HR or manager accounts")
    previous=db.query(HRApprovalWorkflow).filter_by(name=payload.name).order_by(HRApprovalWorkflow.version.desc()).with_for_update().first()
    w=HRApprovalWorkflow(name=payload.name,version=previous.version+1 if previous else 1,approver_ids=json.dumps(payload.approver_ids),created_by=p.user_id)
    db.add(w)
    try:
        db.flush();audit(db,p,"WORKFLOW_CREATED",w.id,"HRApprovalWorkflow");db.commit()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Workflow version changed; retry")
    return {"id":w.id,"name":w.name,"version":w.version,"approver_ids":approvers(w)}

@router.get("/summary")
def summary(request:Request,db:Session=Depends(get_db)):
    p,own=principal(request,db)
    q=scope(db,p,own).filter(~HRWorkItem.status.in_(TERMINAL))
    now=datetime.utcnow()
    return {"active":q.count(),"my_inbox":q.filter(HRWorkItem.owner_id==p.user_id).count(),"overdue":q.filter(HRWorkItem.due_at<=now).count(),"due_soon":q.filter(HRWorkItem.due_at>now,HRWorkItem.due_at<=now+timedelta(days=1)).count(),"blocked":q.filter(HRWorkItem.id.in_(db.query(HRWorkDependency.item_id).join(HRWorkItem,HRWorkItem.id==HRWorkDependency.prerequisite_id).filter(~HRWorkItem.status.in_(DONE)))).count()}

@router.get("/items")
def items(request:Request,db:Session=Depends(get_db),limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0),mine:bool=False,kind:Literal["Approval","Task"]|None=None,status:Literal["Pending","In Progress","Approved","Rejected","Completed","Cancelled"]|None=None,search:str=Query("",max_length=200),priority:Literal["Low","Medium","High"]|None=None,attention:Literal["active","overdue","due_soon","on_track","blocked","clear","inactive"]|None=None):
    p,own=principal(request,db);q=scope(db,p,own)
    if mine:q=q.filter(HRWorkItem.owner_id==p.user_id)
    if kind:q=q.filter(HRWorkItem.kind==kind)
    if status:q=q.filter(HRWorkItem.status==status)
    if search.strip():q=q.filter(HRWorkItem.title.icontains(search.strip(),autoescape=True))
    if priority:q=q.filter(HRWorkItem.priority==priority)
    now=datetime.utcnow()
    if attention=="inactive":
        q=q.filter(HRWorkItem.status.in_(TERMINAL))
    elif attention:
        q=q.filter(~HRWorkItem.status.in_(TERMINAL))
        if attention=="overdue":q=q.filter(HRWorkItem.due_at<=now)
        elif attention=="due_soon":q=q.filter(HRWorkItem.due_at>now,HRWorkItem.due_at<=now+timedelta(days=1))
        elif attention=="on_track":q=q.filter(HRWorkItem.due_at>now+timedelta(days=1))
        elif attention in ("blocked","clear"):
            blocked_ids=db.query(HRWorkDependency.item_id).join(HRWorkItem,HRWorkItem.id==HRWorkDependency.prerequisite_id).filter(~HRWorkItem.status.in_(DONE))
            condition=HRWorkItem.id.in_(blocked_ids)
            q=q.filter(condition if attention=="blocked" else ~condition)
    return [shape(db,p,row,now) for row in q.order_by(HRWorkItem.due_at,HRWorkItem.id).offset(offset).limit(limit).all()]

@router.post("/items",status_code=201)
def create(payload:WorkInput,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db)
    if not db.query(Employee).filter(Employee.id==payload.employee_id,Employee.deleted_at.is_(None),Employee.is_active.is_(True)).first():raise HTTPException(404,"Employee unavailable")
    if payload.due_at.tzinfo is None:raise HTTPException(422,"Deadline must include timezone")
    due=payload.due_at.astimezone(timezone.utc).replace(tzinfo=None)
    if due<=datetime.utcnow():raise HTTPException(422,"Deadline must be in the future")
    w=None
    if payload.kind=="Approval":
        w=db.get(HRApprovalWorkflow,payload.workflow_id) if payload.workflow_id else None
        if not w or payload.owner_id is not None:raise HTTPException(422,"Approval requires workflow only")
        ids=approvers(w)
        if p.user_id in ids:raise HTTPException(403,"Creator cannot approve own work")
        for id in ids:
            u=active_user(db,id)
            if not u or u.role not in ("hr","manager"):raise HTTPException(409,"Workflow approver unavailable")
        owner=ids[0]
    else:
        if payload.workflow_id or not payload.owner_id:raise HTTPException(422,"Task requires owner only")
        u=active_user(db,payload.owner_id)
        if not u or u.role not in ("hr","manager","employee","admin"):raise HTTPException(422,"Task owner unavailable")
        # Employee/administrator task ownership must refer to the explicit employee link.
        if u.role in ("employee","admin") and not db.query(UserEmployeeLink).filter_by(user_id=u.id,employee_id=payload.employee_id).first():raise HTTPException(403,"Task owner must match employee record")
        owner=u.id
    if len(set(payload.prerequisites))!=len(payload.prerequisites):raise HTTPException(422,"Duplicate prerequisite")
    for id in payload.prerequisites:
        pre=db.get(HRWorkItem,id)
        if not pre or pre.employee_id!=payload.employee_id:raise HTTPException(422,"Prerequisites must exist for same employee")
    row=HRWorkItem(title=payload.title,description=payload.description,kind=payload.kind,priority=payload.priority,employee_id=payload.employee_id,owner_id=owner,created_by=p.user_id,workflow_id=w.id if w else None,due_at=due)
    db.add(row);db.flush()
    # New items can depend only on existing items; edges are immutable, preventing cycles.
    for id in payload.prerequisites:db.add(HRWorkDependency(item_id=row.id,prerequisite_id=id))
    record(db,p,row,"CREATED")
    return shape(db,p,row)

@router.get("/items/{id}")
def detail(id:int,request:Request,db:Session=Depends(get_db)):
    p,own=principal(request,db);row=get_item(db,p,own,id)
    events=db.query(HRWorkEvent).filter_by(item_id=id).order_by(HRWorkEvent.version).all()
    return {**shape(db,p,row),"events":[{"action":e.action,"version":e.version,"created_at":e.created_at,**({"reason":e.reason} if p.role=="hr" or p.user_id==e.actor_id else {})} for e in events],"prerequisites":[d.prerequisite_id for d in db.query(HRWorkDependency).filter_by(item_id=id).all()] if p.role=="hr" else []}

@router.post("/items/{id}/decision")
def decide(id:int,payload:Decision,request:Request,db:Session=Depends(get_db)):
    p,own=principal(request,db);row=get_item(db,p,own,id,True)
    if row.version!=payload.expected_version or row.status in TERMINAL:raise HTTPException(409,"Work item changed or closed")
    if payload.action not in shape(db,p,row)["actions"]:raise HTTPException(403,"Action not authorized or prerequisites incomplete")
    action=payload.action
    if action=="Cancel":row.status="Cancelled"
    elif action=="Reject":row.status="Rejected"
    elif action=="Start":row.status="In Progress"
    elif action=="Complete":row.status="Completed"
    elif action=="Approve":
        if p.role not in ("hr","manager"):raise HTTPException(403,"Approver role required")
        w=db.get(HRApprovalWorkflow,row.workflow_id);ids=approvers(w)
        if row.step>=len(ids) or ids[row.step]!=p.user_id:raise HTTPException(403,"Not current approver")
        if row.step+1==len(ids):row.status="Approved"
        else:
            u=active_user(db,ids[row.step+1])
            if not u or u.role not in ("hr","manager"):raise HTTPException(409,"Next approver unavailable")
            row.step+=1;row.owner_id=u.id;row.status="Pending"
    row.version+=1
    record(db,p,row,action.upper(),payload.reason)
    return shape(db,p,row)
