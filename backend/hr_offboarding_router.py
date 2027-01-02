"""Offboarding case tracking; no automatic employee deactivation, payments or external access changes."""
from datetime import date,datetime,timedelta
import hashlib,json
from typing import Literal
from fastapi import APIRouter,Depends,HTTPException,Query,Request,Response
from pydantic import BaseModel,ConfigDict,Field
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from hr_operations_router import principal
from security import extract_request_token,verify_session_token
from models import Employee,User,UserEmployeeLink,AttendanceReportingLink,AuditLog,HRDocument,HROffboardingCase,HROffboardingClearance,HROffboardingFeedback,HROffboardingDocument,HROffboardingEvent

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


# HCM4: explicit, human-confirmed workflow automation layered on existing exit cases.
class RoutingConfirmation(Version):
    model_config=ConfigDict(extra="forbid",strict=True)
    preview_digest:str=Field(pattern=r"^[a-f0-9]{64}$")


def eligible_owner_query(db):
    return db.query(User).filter(User.is_active.is_(True),User.deleted_at.is_(None),User.role.in_(("hr","manager","admin")))


def routing_preview_data(db,row,lock=False):
    if row.status!="Open":raise HTTPException(409,"Only open exit cases can be routed")
    # Existing explicit reporting relationship only; no inference from names or titles.
    subject=db.query(Employee).filter(Employee.id==row.employee_id,Employee.deleted_at.is_(None),Employee.is_active.is_(True))
    if lock:subject=subject.with_for_update()
    employee=subject.first()
    manager=None
    if employee:
        q=eligible_owner_query(db).join(AttendanceReportingLink,AttendanceReportingLink.manager_user_id==User.id).join(
            UserEmployeeLink,UserEmployeeLink.user_id==User.id).join(Employee,Employee.id==UserEmployeeLink.employee_id).filter(
            AttendanceReportingLink.employee_id==row.employee_id,User.role=="manager",Employee.id!=row.employee_id,
            Employee.deleted_at.is_(None),Employee.is_active.is_(True))
        if lock:q=q.with_for_update()
        manager=q.first()
    q=eligible_owner_query(db).filter(User.id==row.created_by,User.role=="hr")
    if lock:q=q.with_for_update()
    author=q.first()
    candidates={"Knowledge transfer":(manager,"explicit_reporting_link"),"Exit interview":(author,"active_case_author")}
    suggestions=[];manual=[]
    for item in clearances(db,row):
        if item.status!="Pending" or item.owner_id is not None:continue
        owner,reason=candidates.get(item.category,(None,None))
        if owner:
            suggestions.append({"clearance_id":item.id,"category":item.category,"owner_id":owner.id,
                                "owner_email":owner.email,"source":reason})
        else:manual.append(item.category)
    material={"case_id":row.id,"version":row.version,"suggestions":suggestions,"manual_clearances":manual}
    digest=hashlib.sha256(json.dumps(material,sort_keys=True,separators=(",",":")).encode()).hexdigest()
    return {"schema_version":"1.0",**material,"preview_digest":digest}


@router.get("/workflow/v1")
def workflow_queue(request:Request,response:Response,db:Session=Depends(get_db),
                   limit:int=Query(25,ge=1,le=50),offset:int=Query(0,ge=0)):
    hr(request,db);response.headers["Cache-Control"]="private, no-store"
    today=date.today()
    rows=db.query(HROffboardingCase).filter(HROffboardingCase.status.in_(("Open","Review"))).order_by(
        HROffboardingCase.last_day.asc(),HROffboardingCase.id.asc()).offset(offset).limit(limit+1).all()
    items=[]
    for row in rows[:limit]:
        pending=[c for c in clearances(db,row) if c.status=="Pending"]
        assigned={c.owner_id for c in pending if c.owner_id is not None}
        active={u.id for u in eligible_owner_query(db).filter(User.id.in_(assigned)).all()} if assigned else set()
        unowned=sum(c.owner_id is None for c in pending)
        unavailable=sum(c.owner_id is not None and c.owner_id not in active for c in pending)
        report=readiness(db,row)
        due=(row.last_day.date()-today).days
        if row.status=="Review":
            next_action="Restore clearance or letter readiness" if not report["ready"] else "Independent HR review" if due<=0 else "Await last working day"
        elif report["missing_clearances"] or report["unexpected_clearances"]:next_action="Review checklist integrity"
        elif unowned or unavailable:next_action="Assign or review clearance owners"
        elif pending:next_action="Collect clearance evidence"
        elif not report["ready"]:next_action="Issue or link valid exit letters"
        else:next_action="Submit for independent review"
        items.append({"case_id":row.id,"employee_id":row.employee_id,"status":row.status,"version":row.version,
                      "last_day":row.last_day.date().isoformat(),"days_remaining":due,
                      "deadline_state":"past_last_day" if due<0 else "due_within_seven_days" if due<=7 else "upcoming",
                      "pending_clearances":len(pending),"unassigned_clearances":unowned,"unavailable_owners":unavailable,
                      "letters_outstanding":sum(x["state"]!="valid" for x in report["letters"]),
                      "next_action":next_action})
    return {"schema_version":"1.0","as_of":today.isoformat(),"items":items,"has_more":len(rows)>limit}


@router.get("/cases/{id}/workflow/v1/preview")
def workflow_preview(id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    p=hr(request,db);response.headers["Cache-Control"]="private, no-store"
    return routing_preview_data(db,get_case(db,p,None,id))


@router.post("/cases/{id}/workflow/v1/confirm")
def workflow_confirm(id:int,payload:RoutingConfirmation,request:Request,response:Response,db:Session=Depends(get_db)):
    # Revalidate the session before writes; SQLite serializes writers, PostgreSQL locks the case and routing sources.
    response.headers["Cache-Control"]="private, no-store"
    dialect=db.get_bind().dialect.name
    if dialect=="sqlite":db.execute(text("BEGIN IMMEDIATE"))
    elif dialect!="postgresql":raise HTTPException(503,"Workflow writes unavailable")
    token=extract_request_token(request) or ""
    pair=verify_session_token(db,token,touch=False)
    if not pair:raise HTTPException(401,"Authentication required")
    actor=db.query(User).filter_by(id=pair[0].id).populate_existing().with_for_update().first()
    if not actor or not verify_session_token(db,token,touch=False):raise HTTPException(401,"Authentication required")
    p=hr(request,db)
    if actor.id!=p.user_id or actor.role!="hr":raise HTTPException(403,"HR authorization required")
    row=get_case(db,p,None,id,True);check(row,payload)
    preview=routing_preview_data(db,row,lock=True)
    if preview["preview_digest"]!=payload.preview_digest:raise HTTPException(409,"Workflow preview changed; review it again")
    suggestions=preview["suggestions"]
    if not suggestions:raise HTTPException(409,"No unassigned clearance routes available")
    for suggestion in suggestions:
        c=get_clearance(db,row,suggestion["clearance_id"])
        if c.owner_id is not None or c.status!="Pending":raise HTTPException(409,"Clearance changed; review it again")
        c.owner_id=suggestion["owner_id"]
    try:record(db,p,row,"WORKFLOW_ROUTED")
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Exit case changed; review it again") from None
    return {"schema_version":"1.0","case_id":row.id,"version":row.version,"routed_count":len(suggestions)}
