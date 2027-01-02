"""Managed onboarding template revisions, explicit preview and atomic assignment.

Legacy plans retain existing behavior. Managed plans use the same plan/task
tables, but preserve published template evidence and enforce ordered completion.
"""
import hashlib
import json
from datetime import datetime, timedelta
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from hcm_core_router import identity, active_profile, permission_present
from models import (AttendanceReportingLink, AuditLog, Employee, User, UserEmployeeLink,
    OnboardingPlan, OnboardingTask, OnboardingJourneyTemplate as Template,
    OnboardingJourneyAssignment as Assignment, OnboardingJourneyTask as Binding)
from security import extract_request_token, verify_session_token

router=APIRouter(prefix="/hcm-core/v1/onboarding",tags=["Onboarding journeys"])


class TaskSpec(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True)
    key:str=Field(min_length=1,max_length=40,pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    title:str=Field(min_length=1,max_length=255)
    category:Literal["Setup","Culture","Technical","Milestone","Compliance","Mentorship"]
    due_day:int=Field(ge=1,le=90)
    owner_role:Literal["employee","manager","hr"]
    prerequisites:list[str]=Field(default_factory=list,max_length=30)


class NewTemplate(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True)
    code:str=Field(min_length=1,max_length=40,pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    expected_previous_revision:int=Field(ge=0)
    name:str=Field(min_length=1,max_length=150)
    department:str|None=Field(default=None,max_length=100)
    job:str|None=Field(default=None,max_length=150)
    tasks:list[TaskSpec]=Field(min_length=1,max_length=30)


class Preview(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True)
    template_id:int=Field(gt=0)
    employee_id:int=Field(gt=0)


class Assign(Preview):
    request_key:str=Field(min_length=16,max_length=64,pattern=r"^[A-Za-z0-9_-]+$")
    preview_digest:str=Field(pattern=r"^[a-f0-9]{64}$")


def hr(db,user):
    if user.role!="hr" or not permission_present(db,user.role,"onboarding.manage.hr"):
        raise HTTPException(403,"HR onboarding capability required")


def write_actor(db,request):
    dialect=db.get_bind().dialect.name
    if dialect=="sqlite": db.execute(text("BEGIN IMMEDIATE"))
    elif dialect=="postgresql": db.execute(text("SELECT pg_advisory_xact_lock(77110309)"))
    else: raise HTTPException(503,"Journey writes unavailable")
    token=extract_request_token(request) or ""
    pair=verify_session_token(db,token,touch=False)
    if not pair: raise HTTPException(401,"Authentication required")
    user=db.query(User).filter_by(id=pair[0].id).populate_existing().with_for_update().first()
    if not user or not verify_session_token(db,token,touch=False):
        raise HTTPException(401,"Authentication required")
    hr(db,user)
    return user


def clean(value,required=False):
    if value is None: return None
    value=value.strip()
    if (required and not value) or any(ord(x)<32 for x in value):
        raise HTTPException(422,"Invalid template text")
    return value or None


def validated_tasks(specs):
    tasks=[x.model_dump() for x in specs]
    for x in tasks: x["title"]=clean(x["title"],True)
    by_key={x["key"]:x for x in tasks}
    if len(by_key)!=len(tasks): raise HTTPException(422,"Duplicate task key")
    for x in tasks:
        deps=x["prerequisites"]
        if len(set(deps))!=len(deps) or x["key"] in deps or any(k not in by_key for k in deps):
            raise HTTPException(422,"Invalid prerequisite")
        if any(by_key[k]["due_day"]>x["due_day"] for k in deps):
            raise HTTPException(422,"Prerequisite is due after dependent task")
    remaining=set(by_key); done=set()
    while remaining:
        ready={k for k in remaining if set(by_key[k]["prerequisites"])<=done}
        if not ready: raise HTTPException(422,"Task prerequisites contain a cycle")
        remaining-=ready;done|=ready
    return tasks


def encoded(value):
    return json.dumps(value,sort_keys=True,separators=(",",":"),ensure_ascii=False)


def spec(template):
    return json.loads(template.tasks_json)


def shape(row):
    return {"id":row.id,"code":row.code,"revision":row.revision,"name":row.name,
            "department":row.department,"job":row.job,"status":row.status,"tasks":spec(row)}


def audit(db,user,action,target_type,target_id):
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,
                    action=action,module="Onboarding",target_type=target_type,target_id=str(target_id),
                    result="allowed",details="Managed onboarding journey event"))


def persist(db):
    try: db.commit()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Journey changed or already exists") from None


@router.get("/templates")
def templates(request:Request,response:Response,db:Session=Depends(get_db),
              limit:int=Query(20,ge=1,le=50),offset:int=Query(0,ge=0)):
    response.headers["Cache-Control"]="no-store"
    user,_=identity(db,request);hr(db,user)
    rows=db.query(Template).order_by(Template.code,Template.revision.desc()).offset(offset).limit(limit+1).all()
    return {"schema_version":"1.0","items":[shape(x) for x in rows[:limit]],"has_more":len(rows)>limit}


@router.post("/templates",status_code=201)
def create(payload:NewTemplate,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    actor=write_actor(db,request)
    latest=db.query(Template).filter_by(code=payload.code).order_by(Template.revision.desc()).first()
    previous=latest.revision if latest else 0
    if previous!=payload.expected_previous_revision: raise HTTPException(409,"Template revision changed; refresh")
    row=Template(code=payload.code,revision=previous+1,name=clean(payload.name,True),
                 department=clean(payload.department),job=clean(payload.job),
                 tasks_json=encoded(validated_tasks(payload.tasks)),status="Draft",created_by=actor.id)
    db.add(row)
    try: db.flush()
    except IntegrityError: db.rollback();raise HTTPException(409,"Template revision already exists") from None
    audit(db,actor,"JOURNEY_TEMPLATE_CREATED","OnboardingJourneyTemplate",row.id)
    result=shape(row);persist(db);return result


@router.post("/templates/{template_id}/publish")
def publish(template_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    actor=write_actor(db,request)
    row=db.get(Template,template_id)
    if not row: raise HTTPException(404,"Template unavailable")
    latest=db.query(Template).filter_by(code=row.code).order_by(Template.revision.desc()).first()
    if row.status=="Published" and latest.id==row.id: return shape(row)
    if row.status!="Draft" or latest.id!=row.id: raise HTTPException(409,"Only latest draft can be published")
    for old in db.query(Template).filter_by(code=row.code,status="Published").all():
        old.status="Archived";old.published_slot=None
        audit(db,actor,"JOURNEY_TEMPLATE_ARCHIVED","OnboardingJourneyTemplate",old.id)
    db.flush()
    row.status="Published";row.published_slot=1
    audit(db,actor,"JOURNEY_TEMPLATE_PUBLISHED","OnboardingJourneyTemplate",row.id)
    result=shape(row);persist(db);return result


def manager_for(db,employee_id):
    # Canonical explicit manager mapping, never manager display text.
    if not db.query(Employee.id).filter(Employee.id==employee_id,Employee.deleted_at.is_(None),Employee.is_active.is_(True)).first(): return None
    return (db.query(User.id).join(AttendanceReportingLink,AttendanceReportingLink.manager_user_id==User.id)
            .join(UserEmployeeLink,UserEmployeeLink.user_id==User.id)
            .join(Employee,Employee.id==UserEmployeeLink.employee_id)
            .filter(AttendanceReportingLink.employee_id==employee_id,User.role=="manager",
                    User.is_active.is_(True),User.deleted_at.is_(None),Employee.is_active.is_(True),
                    Employee.deleted_at.is_(None),Employee.id!=employee_id).scalar())


def make_preview(db,payload,lock=False):
    row=db.get(Template,payload.template_id)
    if not row or row.status!="Published": raise HTTPException(409,"Published template unavailable")
    query=db.query(Employee).filter(Employee.id==payload.employee_id,Employee.is_active.is_(True),Employee.deleted_at.is_(None))
    if lock: query=query.with_for_update()
    employee=query.first()
    if not employee or employee.status=="Exited": raise HTTPException(404,"Active employee unavailable")
    if db.query(OnboardingPlan.id).filter_by(employee_id=employee.id).first():
        raise HTTPException(409,"Employee already has an onboarding plan")
    for expected,actual in ((row.department,employee.department),(row.job,employee.designation)):
        if expected and expected.strip().casefold()!=(actual or "").strip().casefold():
            raise HTTPException(409,"Template applicability does not match employee")
    tasks=spec(row)
    manager=manager_for(db,employee.id) if any(x["owner_role"]=="manager" for x in tasks) else None
    if any(x["owner_role"]=="manager" for x in tasks) and manager is None:
        raise HTTPException(409,"Manager-owned tasks require an active explicit reporting link")
    if any(x["owner_role"]=="employee" for x in tasks):
        linked=db.query(User.id).join(UserEmployeeLink,UserEmployeeLink.user_id==User.id).filter(
            UserEmployeeLink.employee_id==employee.id,User.is_active.is_(True),User.deleted_at.is_(None),
            User.role.in_(("employee","manager"))).scalar()
        if linked is None: raise HTTPException(409,"Employee-owned tasks require an active linked account")
    else: linked=None
    material={"template_id":row.id,"revision":row.revision,"tasks":tasks,"employee_id":employee.id,
              "department":employee.department,"job":employee.designation,"joining":employee.date_of_joining.isoformat(),
              "manager":manager,"employee_user":linked}
    digest=hashlib.sha256(encoded(material).encode()).hexdigest()
    preview={"schema_version":"1.0","template_id":row.id,"template_revision":row.revision,
             "employee_id":employee.id,"template_name":row.name,"department":employee.department,
             "job":employee.designation,"join_date":employee.date_of_joining.date().isoformat(),
             "tasks":[{**x,"due_date":(employee.date_of_joining+timedelta(days=x["due_day"])).date().isoformat()} for x in tasks],
             "preview_digest":digest,"mode":"rules_v1"}
    return row,employee,preview


@router.post("/preview")
def preview(payload:Preview,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    user,_=identity(db,request);hr(db,user)
    return make_preview(db,payload)[2]


@router.post("/assign",status_code=201)
def assign(payload:Assign,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    actor=write_actor(db,request)
    old=db.query(Assignment).filter_by(actor_id=actor.id,request_key=payload.request_key).first()
    if old:
        if (old.template_id,old.employee_id,old.preview_digest)!=(payload.template_id,payload.employee_id,payload.preview_digest):
            raise HTTPException(409,"Request key reused for different assignment")
        return {"plan_id":old.plan_id,"assignment_id":old.id,"replayed":True}
    template,employee,plan_preview=make_preview(db,payload,lock=True)
    if payload.preview_digest!=plan_preview["preview_digest"]: raise HTTPException(409,"Preview changed; review again")
    start=employee.date_of_joining
    plan=OnboardingPlan(employee_id=employee.id,role_title=employee.designation,department=employee.department,
        experience_level="Template",ai_summary=f"HR-approved journey {template.code} revision {template.revision}. Rule-based assignment.",
        target_date_30=start+timedelta(days=30),target_date_60=start+timedelta(days=60),target_date_90=start+timedelta(days=90),
        status="Not Started",progress=0)
    db.add(plan)
    try:
        db.flush()
        assignment=Assignment(template_id=template.id,plan_id=plan.id,employee_id=employee.id,actor_id=actor.id,
                              request_key=payload.request_key,preview_digest=payload.preview_digest)
        db.add(assignment);db.flush()
        for x in spec(template):
            phase="day_30" if x["due_day"]<=30 else "day_60" if x["due_day"]<=60 else "day_90"
            task=OnboardingTask(plan_id=plan.id,title=x["title"],phase=phase,category=x["category"],due_day=x["due_day"],is_completed=False)
            db.add(task);db.flush()
            db.add(Binding(task_id=task.id,assignment_id=assignment.id,task_key=x["key"],owner_role=x["owner_role"],
                           prerequisites_json=encoded(x["prerequisites"])))
        audit(db,actor,"JOURNEY_ASSIGNED","OnboardingPlan",plan.id)
        result={"plan_id":plan.id,"assignment_id":assignment.id,"replayed":False}
        persist(db);return result
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Employee journey already exists") from None


def managed(db,plan_id):
    return db.query(Assignment.id).filter_by(plan_id=plan_id).first() is not None


def account(db,request):
    pair=verify_session_token(db,extract_request_token(request) or "",touch=False)
    if not pair: raise HTTPException(401,"Authentication required")
    return pair[0]


def explicit_read(db,user,employee_id):
    if user.role=="hr": return permission_present(db,user.role,"onboarding.manage.hr")
    if user.role=="employee": return active_profile(db,user.id)==employee_id and permission_present(db,user.role,"onboarding.read.own")
    if user.role=="manager":
        own=active_profile(db,user.id)==employee_id and permission_present(db,user.role,"onboarding.read.own")
        return own or (manager_for(db,employee_id)==user.id and permission_present(db,user.role,"onboarding.manage.reports"))
    return False


def managed_scope(db,request):
    """Permitted managed plan IDs; None means there are no managed records."""
    if not db.query(Assignment.id).first(): return None
    user=account(db,request)
    if user.role=="hr" and permission_present(db,user.role,"onboarding.manage.hr"):
        return db.query(Assignment.plan_id)
    ids=[]
    if user.role in ("employee","manager") and permission_present(db,user.role,"onboarding.read.own"):
        own=active_profile(db,user.id)
        if own: ids.append(own)
    if user.role=="manager" and active_profile(db,user.id) and permission_present(db,user.role,"onboarding.manage.reports"):
        ids.extend(x[0] for x in db.query(AttendanceReportingLink.employee_id).join(Employee,Employee.id==AttendanceReportingLink.employee_id).filter(
            AttendanceReportingLink.manager_user_id==user.id,Employee.is_active.is_(True),Employee.deleted_at.is_(None)).all())
    return db.query(Assignment.plan_id).filter(Assignment.employee_id.in_(ids))


def visible_managed_filter(db,query,scope):
    if scope is None:return query
    return query.filter(or_(~OnboardingPlan.id.in_(db.query(Assignment.plan_id)),OnboardingPlan.id.in_(scope)))


def owner_roles(db,user,employee_id):
    roles=set()
    if user.role in ("employee","manager") and active_profile(db,user.id)==employee_id and permission_present(db,user.role,"onboarding.write.own_task"):
        roles.add("employee")
    if user.role=="manager" and manager_for(db,employee_id)==user.id and permission_present(db,user.role,"onboarding.manage.reports"):
        roles.add("manager")
    if user.role=="hr" and permission_present(db,user.role,"onboarding.manage.hr"):
        roles.add("hr")
    return roles


def managed_metadata(db,plan_ids,request):
    out={}
    for offset in range(0,len(plan_ids),500):
        assignments=db.query(Assignment,Template).join(Template).filter(Assignment.plan_id.in_(plan_ids[offset:offset+500])).all()
        out.update({a.plan_id:{"code":t.code,"revision":t.revision,"name":t.name,"tasks":{}} for a,t in assignments})
        if not assignments: continue
        user=account(db,request)
        assignment_to_plan={a.id:a.plan_id for a,_ in assignments}
        roles_by_assignment={a.id:owner_roles(db,user,a.employee_id) for a,_ in assignments}
        for b in db.query(Binding).filter(Binding.assignment_id.in_(assignment_to_plan)).all():
            out[assignment_to_plan[b.assignment_id]]["tasks"][str(b.task_id)]={"key":b.task_key,"owner_role":b.owner_role,
                "prerequisites":json.loads(b.prerequisites_json),"can_update":b.owner_role in roles_by_assignment[b.assignment_id]}
    return out


def task_guard(db,request,plan,task,payload):
    """Return True for managed tasks, enforcing current explicit owner/scope and DAG."""
    assignment=db.query(Assignment).filter_by(plan_id=plan.id).first()
    if not assignment:return False
    user=account(db,request)
    b=db.get(Binding,task.id)
    if not b or b.assignment_id!=assignment.id: raise HTTPException(409,"Journey task binding unavailable")
    if not explicit_read(db,user,plan.employee_id): raise HTTPException(403,"Journey access required")
    owner=b.owner_role in owner_roles(db,user,plan.employee_id)
    if not owner: raise HTTPException(403,"Assigned task owner required")
    if any(getattr(payload,field) is not None for field in ("title","description","category","due_day")):
        raise HTTPException(409,"Published journey task details are immutable")
    if payload.is_completed is None or payload.is_completed==bool(task.is_completed):return True
    rows=db.query(Binding,OnboardingTask).join(OnboardingTask,OnboardingTask.id==Binding.task_id).filter(
        Binding.assignment_id==assignment.id,OnboardingTask.plan_id==plan.id).all()
    states={binding.task_key:t.is_completed for binding,t in rows}
    if payload.is_completed:
        if any(not states.get(k,False) for k in json.loads(b.prerequisites_json)):
            raise HTTPException(409,"Complete prerequisite tasks first")
    elif any(t.is_completed and b.task_key in json.loads(binding.prerequisites_json) for binding,t in rows):
        raise HTTPException(409,"Reopen dependent tasks first")
    return True
