"""Offboarding case tracking; no automatic employee deactivation, payments or external access changes."""
from datetime import date,datetime,timedelta
from typing import Literal
from fastapi import APIRouter,Depends,HTTPException,Query,Request
from pydantic import BaseModel,ConfigDict,Field
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from hr_operations_router import principal
from models import Employee,User,AuditLog,HRDocument,HROffboardingCase,HROffboardingClearance,HROffboardingFeedback,HROffboardingDocument,HROffboardingEvent

router=APIRouter(prefix="/hr-offboarding",tags=["Offboarding"])
CHECKLIST={"Knowledge transfer":"Department","Asset return":"Administration","Access revocation":"IT","Full and final settlement":"Finance","Exit interview":"HR"}
REQUIRED_DOCS={"Relieving Letter","Experience Certificate"}

class Input(BaseModel):
    model_config=ConfigDict(extra="forbid",str_strip_whitespace=True)
class Create(Input):
    employee_id:int=Field(gt=0)
    separation_type:Literal["Resignation","Termination","Layoff","Retirement","Contract End","Other"]
    notice_date:date
    last_day:date
class Version(Input):
    expected_version:int=Field(ge=1)
class Clearance(Version):
    status:Literal["Confirmed","Not Applicable"]
    evidence:str=Field(min_length=1,max_length=1000)
class Assign(Version):
    owner_id:int=Field(gt=0)
class Feedback(Version):
    body:str=Field(min_length=1,max_length=4000)
class Link(Version):
    document_id:int=Field(gt=0)
class Decision(Version):
    action:Literal["Submit","Complete","Return","Cancel"]

def hr(request,db):
    p,_=principal(request,db)
    if p.role!="hr":raise HTTPException(403,"HR authorization required")
    return p
def scope(db,p,own):
    q=db.query(HROffboardingCase)
    if p.role=="hr":return q
    assigned=db.query(HROffboardingClearance.case_id).filter_by(owner_id=p.user_id)
    if p.role not in ("manager","admin"):assigned=assigned.filter(False)
    from sqlalchemy import or_
    return q.filter(or_(HROffboardingCase.employee_id==own,HROffboardingCase.id.in_(assigned))) if own else q.filter(HROffboardingCase.id.in_(assigned))
def get_case(db,p,own,id,lock=False):
    q=scope(db,p,own).filter(HROffboardingCase.id==id)
    row=(q.with_for_update() if lock else q).first()
    if not row:raise HTTPException(404,"Case unavailable")
    return row
def visible_version(db,p,row):
    return row.version if p.role=="hr" else row.version-db.query(HROffboardingEvent).filter_by(case_id=row.id,action="FEEDBACK_RECORDED").count()
def check(row,payload,states=("Open",),db=None,p=None):
    if (visible_version(db,p,row) if p is not None else row.version)!=payload.expected_version or row.status not in states:raise HTTPException(409,"Case changed or not editable")
def record(db,p,row,action,created=False):
    if not created:row.version+=1
    db.add(HROffboardingEvent(case_id=row.id,actor_id=p.user_id,version=row.version,action=action))
    db.add(AuditLog(actor_user_id=p.user_id,actor_email=p.email,actor_role=p.role,action="HR_EXIT_"+action,module="Offboarding",target_type="HROffboardingCase",target_id=str(row.id),result="allowed",details="Offboarding lifecycle event"))
    db.commit();db.refresh(row)
def clearances(db,row):
    return db.query(HROffboardingClearance).filter_by(case_id=row.id).order_by(HROffboardingClearance.id).all()
def documents(db,row):
    return db.query(HROffboardingDocument,HRDocument).join(HRDocument,HRDocument.id==HROffboardingDocument.document_id).filter(HROffboardingDocument.case_id==row.id).populate_existing().all()
def readiness(db,row,include_letters=True):
    cs=clearances(db,row)
    categories={c.category for c in cs}
    pending=sorted({c.category for c in cs if c.status=="Pending"})
    missing=sorted(set(CHECKLIST)-categories)
    unexpected=sorted(categories-set(CHECKLIST))
    if not include_letters and (pending or missing or unexpected):
        return {"ready":False}
    linked=documents(db,row)
    valid={d.title for link,d in linked if d.employee_id==row.employee_id and d.status=="Issued" and d.version==link.document_version}
    titles={d.title for _,d in linked}
    letters=[{"title":title,"state":"valid" if title in valid else "invalid" if title in titles else "missing"} for title in sorted(REQUIRED_DOCS)]
    return {"ready":not (pending or missing or unexpected) and REQUIRED_DOCS<=valid,
            "pending_clearances":pending,"missing_clearances":missing,"unexpected_clearances":unexpected,"letters":letters}

def ready(db,row):
    return readiness(db,row,include_letters=False)["ready"]

def shape(db,p,own,row,include_readiness=False):
    # An explicitly assigned clearance owner sees only their own checklist, not the separation type.
    full=p.role=="hr" or own==row.employee_id
    result={k:getattr(row,k) for k in ("id","employee_id","status")}
    result["version"]=visible_version(db,p,row)
    if full:
        result.update(notice_date=row.notice_date.date(),last_day=row.last_day.date(),notice_days=(row.last_day-row.notice_date).days,days_remaining=(row.last_day.date()-date.today()).days)
    if p.role=="hr":
        report=readiness(db,row,include_letters=include_readiness)
        result.update(separation_type=row.separation_type,ready=report["ready"],created_by=row.created_by,submitted_by=row.submitted_by)
        if include_readiness:
            result["readiness"]={**report,
                "last_day_reached":row.last_day.date()<=date.today(),
                "independent_reviewer":p.user_id not in (row.created_by,row.submitted_by),
                "can_complete":row.status=="Review" and report["ready"] and row.last_day.date()<=date.today() and p.user_id not in (row.created_by,row.submitted_by)}

    return result

@router.get("/owners")
def owners(request:Request,db:Session=Depends(get_db)):
    hr(request,db)
    return [{"id":u.id,"email":u.email,"role":u.role} for u in db.query(User).filter(User.is_active.is_(True),User.deleted_at.is_(None),User.role.in_(("hr","manager","admin"))).order_by(User.email).limit(200).all()]
@router.get("/cases")
def cases(request:Request,db:Session=Depends(get_db),limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0)):
    p,own=principal(request,db)
    return [shape(db,p,own,row) for row in scope(db,p,own).order_by(HROffboardingCase.id.desc()).offset(offset).limit(limit).all()]
@router.post("/cases",status_code=201)
def create(payload:Create,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db)
    e=db.query(Employee).filter(Employee.id==payload.employee_id,Employee.deleted_at.is_(None),Employee.is_active.is_(True)).first()
    if not e:raise HTTPException(404,"Employee unavailable")
    if payload.notice_date<e.date_of_joining.date() or payload.last_day<payload.notice_date:raise HTTPException(422,"Invalid notice or last working date")
    row=HROffboardingCase(employee_id=e.id,separation_type=payload.separation_type,notice_date=datetime.combine(payload.notice_date,datetime.min.time()),last_day=datetime.combine(payload.last_day,datetime.min.time()),created_by=p.user_id)
    db.add(row)
    try:
        db.flush()
        for category,department in CHECKLIST.items():db.add(HROffboardingClearance(case_id=row.id,category=category,department=department))
        record(db,p,row,"CREATED",True)
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Active case already exists or data conflict")
    return shape(db,p,None,row)
@router.get("/cases/{id}")
def detail(id:int,request:Request,db:Session=Depends(get_db)):
    p,own=principal(request,db);row=get_case(db,p,own,id)
    cs=clearances(db,row)
    if p.role!="hr" and own!=row.employee_id:cs=[c for c in cs if c.owner_id==p.user_id]
    data={**shape(db,p,own,row,include_readiness=True),"clearances":[{"id":c.id,"category":c.category,"department":c.department,"status":c.status,"owner_id":c.owner_id,"can_confirm":row.status=="Open" and c.status=="Pending" and (p.role=="hr" or (p.user_id==c.owner_id and p.role in ("manager","admin"))),**({"evidence":c.evidence} if p.role=="hr" or c.owner_id==p.user_id else {})} for c in cs]}
    if p.role=="hr":
        data["feedback"]=[{"id":f.id,"body":f.body,"created_at":f.created_at} for f in db.query(HROffboardingFeedback).filter_by(case_id=id).order_by(HROffboardingFeedback.id).all()]
        data["documents"]=[{"id":d.id,"title":d.title,"status":d.status,"version":link.document_version} for link,d in documents(db,row)]
        data["events"]=[{"action":e.action,"version":e.version,"created_at":e.created_at} for e in db.query(HROffboardingEvent).filter_by(case_id=id).order_by(HROffboardingEvent.version).all()]
    return data
def get_clearance(db,row,cid):
    c=db.query(HROffboardingClearance).filter_by(case_id=row.id,id=cid).first()
    if not c:raise HTTPException(404,"Clearance unavailable")
    return c
@router.post("/cases/{id}/clearances/{cid}/assign")
def assign(id:int,cid:int,payload:Assign,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db);row=get_case(db,p,None,id,True);check(row,payload)
    c=get_clearance(db,row,cid)
    if c.status!="Pending":raise HTTPException(409,"Clearance already decided")
    u=db.query(User).filter(User.id==payload.owner_id,User.is_active.is_(True),User.deleted_at.is_(None),User.role.in_(("hr","manager","admin"))).first()
    if not u:raise HTTPException(422,"Owner unavailable")
    c.owner_id=u.id;record(db,p,row,"CLEARANCE_ASSIGNED")
    return shape(db,p,None,row)
@router.post("/cases/{id}/clearances/{cid}/confirm")
def confirm(id:int,cid:int,payload:Clearance,request:Request,db:Session=Depends(get_db)):
    p,own=principal(request,db);row=get_case(db,p,own,id,True);check(row,payload,db=db,p=p)
    c=get_clearance(db,row,cid)
    if p.role!="hr" and (p.user_id!=c.owner_id or p.role not in ("manager","admin")):raise HTTPException(403,"Clearance owner required")
    if c.status!="Pending":raise HTTPException(409,"Clearance already decided")
    if payload.status=="Not Applicable" and p.role!="hr":raise HTTPException(403,"HR exception required")
    c.status=payload.status;c.evidence=payload.evidence;record(db,p,row,"CLEARANCE_CONFIRMED")
    return shape(db,p,own,row)
@router.post("/cases/{id}/feedback")
def feedback(id:int,payload:Feedback,request:Request,db:Session=Depends(get_db)):
    p,own=principal(request,db);row=get_case(db,p,own,id,True);check(row,payload,db=db,p=p)
    if p.role!="hr" and own!=row.employee_id:raise HTTPException(403,"Feedback access denied")
    db.add(HROffboardingFeedback(case_id=id,actor_id=p.user_id,body=payload.body));record(db,p,row,"FEEDBACK_RECORDED")
    return {"version":visible_version(db,p,row)}
@router.post("/cases/{id}/documents")
def link(id:int,payload:Link,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db);row=get_case(db,p,None,id,True);check(row,payload)
    d=db.query(HRDocument).filter(HRDocument.id==payload.document_id,HRDocument.employee_id==row.employee_id,HRDocument.status=="Issued",HRDocument.title.in_(REQUIRED_DOCS)).with_for_update().first()
    if not d:raise HTTPException(422,"Issued exit document for this employee required")
    if db.query(HROffboardingDocument).filter_by(case_id=id,document_id=d.id).first():raise HTTPException(409,"Already linked")
    db.add(HROffboardingDocument(case_id=id,document_id=d.id,document_version=d.version));record(db,p,row,"DOCUMENT_LINKED")
    return shape(db,p,None,row)
@router.post("/cases/{id}/decision")
def decide(id:int,payload:Decision,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db);row=get_case(db,p,None,id,True);check(row,payload,("Open","Review"))
    if payload.action=="Submit":
        if row.status!="Open" or not ready(db,row):raise HTTPException(409,"Clearances and issued exit letters required")
        row.status="Review";row.submitted_by=p.user_id
    elif payload.action=="Complete":
        if row.status!="Review" or not ready(db,row) or row.last_day.date()>date.today():raise HTTPException(409,"Review, clearances, issued letters and last working day required")
        if p.user_id in (row.created_by,row.submitted_by):raise HTTPException(403,"Independent HR completion reviewer required")
        # Serialize with Document Centre revocation before final readiness check.
        doc_ids=[link.document_id for link,_ in documents(db,row)]
        db.query(HRDocument).filter(HRDocument.id.in_(doc_ids)).order_by(HRDocument.id).with_for_update().populate_existing().all()
        if not ready(db,row):raise HTTPException(409,"Exit document changed")
        row.status="Completed";row.active_slot=None
    elif payload.action=="Return":
        if row.status!="Review":raise HTTPException(409,"Case not in review")
        row.status="Open";row.submitted_by=None
    else:row.status="Cancelled";row.active_slot=None
    record(db,p,row,payload.action.upper())
    return shape(db,p,None,row)
