"""HCM7: internal benefits catalogue and approval-only enrollment.
No provider enrollment, payment, claim, medical/dependent data or payroll mutation.
"""
from datetime import date,datetime,timezone
from typing import Literal
from fastapi import APIRouter,Depends,HTTPException,Query,Request,Response
from pydantic import BaseModel,ConfigDict,Field
from sqlalchemy import func,or_,text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from hcm_core_router import ROLES,identity,permission_present,active_profile,utc
from models import BenefitPlan as Plan,BenefitEnrollment as Enrollment,BenefitEnrollmentEvent as Event,AuditLog,Employee,User,UserEmployeeLink
from security import extract_request_token,verify_session_token

router=APIRouter(prefix="/hcm-core/v1/benefits",tags=["Benefits"])


class Input(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True,str_strip_whitespace=True)


class NewPlan(Input):
    code:str=Field(min_length=1,max_length=40,pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    plan_year:int=Field(ge=2000,le=2100)
    expected_previous_revision:int=Field(ge=0)
    name:str=Field(min_length=1,max_length=150)
    category:Literal["Health coverage","Wellbeing","Retirement","Allowance","Other"]
    description:str=Field(min_length=1,max_length=2000)
    department:str|None=Field(default=None,max_length=100)
    job:str|None=Field(default=None,max_length=150)
    employment_type:str|None=Field(default=None,max_length=50)
    enrollment_start:str=Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    enrollment_end:str=Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    effective_start:str=Field(pattern=r"^\d{4}-\d{2}-\d{2}$")
    effective_end:str=Field(pattern=r"^\d{4}-\d{2}-\d{2}$")


class PlanTransition(Input):
    expected_revision:int=Field(ge=1)
    action:Literal["publish","archive"]


class Enroll(Input):
    expected_revision:int=Field(ge=1)
    confirmed:Literal[True]


class Withdraw(Input):
    expected_version:int=Field(ge=1)
    confirmed:Literal[True]


class Decision(Input):
    expected_version:int=Field(ge=1)
    action:Literal["Approve","Reject","Cancel"]
    reason:str=Field(min_length=5,max_length=500)


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def clean(value,required=False):
    if value is None:return None
    value=value.strip()
    if (required and not value) or any(ord(c)<32 and c not in "\n\t" for c in value):raise HTTPException(422,"Invalid plan text")
    return value or None


def manage(db,user):
    return user.role=="hr" and permission_present(db,user.role,"profile.write.hr")


def require_manage(db,user):
    if not manage(db,user):raise HTTPException(403,"HR benefits management capability required")


def employee_query(db):
    return db.query(Employee).join(UserEmployeeLink,UserEmployeeLink.employee_id==Employee.id).join(User,User.id==UserEmployeeLink.user_id).filter(
        Employee.is_active.is_(True),Employee.deleted_at.is_(None),Employee.status!="Exited",
        User.is_active.is_(True),User.deleted_at.is_(None),User.role.in_(tuple(ROLES)))


def own_employee(db,user,lock=False):
    if not permission_present(db,user.role,"profile.read.own"):return None
    q=employee_query(db).filter(User.id==user.id)
    return (q.with_for_update() if lock else q).first()


def write_actor(db,request):
    dialect=db.get_bind().dialect.name
    if dialect=="sqlite":db.execute(text("BEGIN IMMEDIATE"))
    elif dialect=="postgresql":db.execute(text("SELECT pg_advisory_xact_lock(77110517)"))
    else:raise HTTPException(503,"Benefits writes unavailable")
    token=extract_request_token(request) or ""
    pair=verify_session_token(db,token,touch=False)
    if not pair:raise HTTPException(401,"Authentication required")
    user=db.query(User).filter_by(id=pair[0].id).populate_existing().with_for_update().first()
    if not user or not verify_session_token(db,token,touch=False):raise HTTPException(401,"Authentication required")
    if user.role not in ROLES:raise HTTPException(403,"Workspace role unavailable")
    return user


def audit(db,user,action,target_type,target_id):
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,action="HCM_BENEFIT_"+action,
        module="Benefits",target_type=target_type,target_id=str(target_id),result="allowed",details="Benefits catalogue or internal enrollment event"))


def commit(db):
    try:db.commit()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Benefits revision or enrollment conflict; refresh") from None


def plan_shape(row):
    today=now().date()
    return {"id":row.id,"code":row.code,"plan_year":row.plan_year,"revision":row.revision,"name":row.name,"category":row.category,
            "description":row.description,"department":row.department,"job":row.job,"employment_type":row.employment_type,
            "enrollment_start":row.enrollment_start.isoformat(),"enrollment_end":row.enrollment_end.isoformat(),
            "effective_start":row.effective_start.isoformat(),"effective_end":row.effective_end.isoformat(),"status":row.status,
            "window":"Upcoming" if today<row.enrollment_start else "Closed" if today>row.enrollment_end else "Open"}


def matches(plan,employee):
    return all(not expected or expected.strip().lower()==(actual or "").strip().lower() for expected,actual in
        ((plan.department,employee.department),(plan.job,employee.designation),(plan.employment_type,employee.employment_type)))


def enrollment_shape(row,plan,employee_name=None,hr=False):
    data={"id":row.id,"plan_id":row.plan_id,"code":row.code,"plan_year":row.plan_year,"plan_name":plan.name,
          "plan_revision":plan.revision,"plan_status":plan.status,"status":row.status,"version":row.version,
          "effective_start":plan.effective_start.isoformat(),"effective_end":plan.effective_end.isoformat(),
          "requested_at":utc(row.requested_at),"decided_at":utc(row.decided_at) if row.decided_at else None,"decision_reason":row.decision_reason}
    if hr:data.update(employee_id=row.employee_id,employee_name=employee_name)
    return data


def record(db,user,row,action,reason=None,created=False):
    if not created:row.version+=1
    db.add(Event(enrollment_id=row.id,actor_id=user.id,version=row.version,action=action,reason=reason))
    audit(db,user,action,"BenefitEnrollment",row.id)


@router.get("/access")
def access(request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request)
    return {"schema_version":"1.0","can_manage":manage(db,user),"can_enroll":own_employee(db,user) is not None}


@router.get("/plans")
def plans(request:Request,response:Response,db:Session=Depends(get_db),limit:int=Query(25,ge=1,le=50),offset:int=Query(0,ge=0),
          status:Literal["Draft","Published","Archived"]|None=None,plan_year:int|None=Query(None,ge=2000,le=2100)):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request);require_manage(db,user)
    q=db.query(Plan)
    if status:q=q.filter(Plan.status==status)
    if plan_year:q=q.filter(Plan.plan_year==plan_year)
    rows=q.order_by(Plan.id.desc()).offset(offset).limit(limit+1).all()
    return {"schema_version":"1.0","items":[plan_shape(p) for p in rows[:limit]],"has_more":len(rows)>limit}


@router.post("/plans",status_code=201)
def create_plan(payload:NewPlan,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);require_manage(db,user)
    dates={}
    try:
        for field in ("enrollment_start","enrollment_end","effective_start","effective_end"):dates[field]=date.fromisoformat(getattr(payload,field))
    except ValueError:raise HTTPException(422,"Invalid benefits date") from None
    if (dates["enrollment_start"]>dates["enrollment_end"] or dates["effective_start"]>dates["effective_end"] or
        dates["enrollment_end"]>dates["effective_end"] or dates["effective_start"].year!=payload.plan_year or
        dates["effective_end"].year!=payload.plan_year or dates["enrollment_end"]<now().date()):
        raise HTTPException(422,"Invalid enrollment window or effective plan year")
    latest=db.query(Plan).filter_by(code=payload.code,plan_year=payload.plan_year).order_by(Plan.revision.desc()).first()
    if (latest.revision if latest else 0)!=payload.expected_previous_revision:raise HTTPException(409,"Benefits revision changed")
    if latest and latest.status=="Draft":raise HTTPException(409,"Publish or archive the existing draft first")
    row=Plan(code=payload.code,plan_year=payload.plan_year,revision=payload.expected_previous_revision+1,
        name=clean(payload.name,True),category=payload.category,description=clean(payload.description,True),
        department=clean(payload.department),job=clean(payload.job),employment_type=clean(payload.employment_type),created_by=user.id,**dates)
    db.add(row)
    try:db.flush()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Benefits revision conflict") from None
    audit(db,user,"DRAFT_CREATED","BenefitPlan",row.id);commit(db);return plan_shape(row)


@router.post("/plans/{plan_id}/transition")
def transition(plan_id:int,payload:PlanTransition,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);require_manage(db,user)
    row=db.get(Plan,plan_id)
    if not row:raise HTTPException(404,"Benefits plan unavailable")
    if row.revision!=payload.expected_revision:raise HTTPException(409,"Benefits revision changed")
    if payload.action=="publish":
        latest=db.query(func.max(Plan.revision)).filter_by(code=row.code,plan_year=row.plan_year).scalar()
        if row.status!="Draft" or row.revision!=latest or row.enrollment_end<now().date():raise HTTPException(409,"Current eligible draft required")
        for old in db.query(Plan).filter_by(code=row.code,plan_year=row.plan_year,status="Published").all():
            old.status="Archived";old.published_slot=None;audit(db,user,"SUPERSEDED","BenefitPlan",old.id)
        db.flush();row.status="Published";row.published_slot=1
    else:
        if row.status not in ("Draft","Published"):raise HTTPException(409,"Plan already archived")
        row.status="Archived";row.published_slot=None
    audit(db,user,payload.action.upper(),"BenefitPlan",row.id);commit(db);return plan_shape(row)


@router.get("/eligible")
def eligible(request:Request,response:Response,db:Session=Depends(get_db),limit:int=Query(25,ge=1,le=50),offset:int=Query(0,ge=0)):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request);employee=own_employee(db,user)
    if not employee:raise HTTPException(403,"Active linked employee profile required")
    q=db.query(Plan).filter(Plan.status=="Published")
    for column,value in ((Plan.department,employee.department),(Plan.job,employee.designation),(Plan.employment_type,employee.employment_type)):
        q=q.filter(or_(column.is_(None),func.lower(func.trim(column))==(value or "").strip().lower()))
    rows=q.order_by(Plan.plan_year.desc(),Plan.id.desc()).offset(offset).limit(limit+1).all()
    active={(e.code,e.plan_year):e.status for e in db.query(Enrollment).filter(
        Enrollment.employee_id==employee.id,Enrollment.active_slot==1,Enrollment.code.in_([p.code for p in rows[:limit]])).all()}
    items=[]
    for plan in rows[:limit]:
        if not matches(plan,employee):continue
        item=plan_shape(plan);existing=active.get((plan.code,plan.plan_year))
        items.append({**item,"active_enrollment":existing,"can_request":item["window"]=="Open" and existing is None})
    return {"schema_version":"1.0","items":items,"has_more":len(rows)>limit}


@router.post("/plans/{plan_id}/request",status_code=201)
def request_enrollment(plan_id:int,payload:Enroll,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);employee=own_employee(db,user,lock=True)
    if not employee:raise HTTPException(403,"Active linked employee profile required")
    plan=db.get(Plan,plan_id)
    if not plan or plan.status!="Published" or not matches(plan,employee):raise HTTPException(404,"Eligible published plan unavailable")
    if plan.revision!=payload.expected_revision or not plan.enrollment_start<=now().date()<=plan.enrollment_end:
        raise HTTPException(409,"Enrollment revision or window changed")
    if db.query(Enrollment.id).filter_by(employee_id=employee.id,code=plan.code,plan_year=plan.plan_year,active_slot=1).first():
        raise HTTPException(409,"An active enrollment already exists for this plan year")
    row=Enrollment(plan_id=plan.id,employee_id=employee.id,code=plan.code,plan_year=plan.plan_year,active_slot=1,requested_by=user.id)
    db.add(row)
    try:db.flush()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Enrollment already exists") from None
    record(db,user,row,"REQUESTED",created=True);commit(db);return enrollment_shape(row,plan)


@router.get("/mine")
def mine(request:Request,response:Response,db:Session=Depends(get_db),limit:int=Query(25,ge=1,le=50),offset:int=Query(0,ge=0)):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request);employee=own_employee(db,user)
    if not employee:raise HTTPException(403,"Active linked employee profile required")
    rows=db.query(Enrollment,Plan).join(Plan,Plan.id==Enrollment.plan_id).filter(Enrollment.employee_id==employee.id).order_by(
        Enrollment.id.desc()).offset(offset).limit(limit+1).all()
    return {"schema_version":"1.0","items":[enrollment_shape(e,p) for e,p in rows[:limit]],"has_more":len(rows)>limit}


@router.get("/enrollments")
def enrollments(request:Request,response:Response,db:Session=Depends(get_db),limit:int=Query(25,ge=1,le=50),offset:int=Query(0,ge=0),
                status:Literal["Pending","Approved","Rejected","Withdrawn","Cancelled"]|None=None):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request);require_manage(db,user)
    q=db.query(Enrollment,Plan,Employee).join(Plan,Plan.id==Enrollment.plan_id).join(Employee,Employee.id==Enrollment.employee_id)
    if status:q=q.filter(Enrollment.status==status)
    rows=q.order_by(Enrollment.id.desc()).offset(offset).limit(limit+1).all()
    own=active_profile(db,user.id)
    items=[]
    for e,p,person in rows[:limit]:
        independent=e.requested_by!=user.id and own!=e.employee_id
        items.append({**enrollment_shape(e,p,person.full_name,True),
            "can_decide":independent and e.status in ("Pending","Approved"),
            "can_approve":independent and e.status=="Pending" and p.status=="Published" and person.is_active and person.deleted_at is None and person.status!="Exited" and matches(p,person) and now().date()<=p.effective_end})
    return {"schema_version":"1.0","items":items,"has_more":len(rows)>limit}


@router.post("/enrollments/{enrollment_id}/withdraw")
def withdraw(enrollment_id:int,payload:Withdraw,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);employee=own_employee(db,user,lock=True)
    if not employee:raise HTTPException(403,"Active linked employee profile required")
    row=db.query(Enrollment).filter_by(id=enrollment_id,employee_id=employee.id).first()
    if not row:raise HTTPException(404,"Enrollment unavailable")
    if row.status!="Pending" or row.version!=payload.expected_version:raise HTTPException(409,"Pending enrollment version required")
    row.status="Withdrawn";row.active_slot=None;row.decided_by=user.id;row.decided_at=now()
    record(db,user,row,"WITHDRAWN");commit(db);return enrollment_shape(row,db.get(Plan,row.plan_id))


@router.post("/enrollments/{enrollment_id}/decision")
def decision(enrollment_id:int,payload:Decision,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);require_manage(db,user)
    row=db.get(Enrollment,enrollment_id)
    if not row:raise HTTPException(404,"Enrollment unavailable")
    if row.version!=payload.expected_version or row.status!=("Approved" if payload.action=="Cancel" else "Pending"):
        raise HTTPException(409,"Enrollment state or version changed")
    if row.requested_by==user.id or active_profile(db,user.id)==row.employee_id:raise HTTPException(403,"Independent HR reviewer required")
    plan=db.get(Plan,row.plan_id)
    if payload.action=="Approve":
        employee=employee_query(db).filter(Employee.id==row.employee_id).with_for_update().first()
        if not employee or plan.status!="Published" or not matches(plan,employee) or now().date()>plan.effective_end:
            raise HTTPException(409,"Current eligible published plan required for approval")
        row.status="Approved"
    else:
        row.status="Rejected" if payload.action=="Reject" else "Cancelled";row.active_slot=None
    reason=clean(payload.reason,True);row.decided_by=user.id;row.decided_at=now();row.decision_reason=reason
    record(db,user,row,row.status.upper(),reason);commit(db)
    employee=db.get(Employee,row.employee_id)
    return enrollment_shape(row,plan,employee.full_name if employee else None,True)
