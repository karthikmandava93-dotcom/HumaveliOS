"""HCM6: IT asset custody records, not device control or access provisioning."""
from datetime import date, datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, func, or_, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from hcm_core_router import ROLES, active_profile, identity, permission_present, utc
from models import ITAsset as Asset, ITAssetCustody as Custody, ITAssetEvent as Event, AuditLog, Employee, User, UserEmployeeLink
from security import extract_request_token, verify_session_token

router=APIRouter(prefix="/hcm-core/v1/assets",tags=["IT Assets"])
Category=Literal["Laptop","Desktop","Monitor","Mobile","Accessory","Other"]
Status=Literal["Available","Assigned","Maintenance","Retired"]


class Input(BaseModel):
    model_config=ConfigDict(extra="forbid",strict=True,str_strip_whitespace=True)


class Details(Input):
    name:str=Field(min_length=1,max_length=150)
    category:Category
    serial_number:str|None=Field(default=None,max_length=100)


class Create(Details):
    tag:str=Field(min_length=1,max_length=40,pattern=r"^[A-Z0-9][A-Z0-9_-]*$")


class Version(Input):
    expected_version:int=Field(ge=1)


class Edit(Details,Version):
    pass


class Issue(Version):
    employee_id:int=Field(gt=0)
    expected_return_date:str|None=Field(default=None,pattern=r"^\d{4}-\d{2}-\d{2}$")
    confirmed:Literal[True]


class Return(Version):
    custody_id:int=Field(gt=0)
    condition:Literal["Good","Damaged","Missing parts"]
    confirmed:Literal[True]


class State(Version):
    status:Literal["Available","Maintenance","Retired"]


class Acknowledge(Version):
    confirmed:Literal[True]


def now():
    return datetime.now(timezone.utc).replace(tzinfo=None)


def manage(db,user):
    return user.role=="hr" and permission_present(db,user.role,"profile.write.hr")


def own_profile(db,user):
    return active_profile(db,user.id) if permission_present(db,user.role,"profile.read.own") else None


def require_manage(db,user):
    if not manage(db,user):raise HTTPException(403,"HR asset management capability required")


def write_actor(db,request):
    dialect=db.get_bind().dialect.name
    if dialect=="sqlite":db.execute(text("BEGIN IMMEDIATE"))
    elif dialect!="postgresql":raise HTTPException(503,"Asset writes unavailable")
    token=extract_request_token(request) or ""
    pair=verify_session_token(db,token,touch=False)
    if not pair:raise HTTPException(401,"Authentication required")
    user=db.query(User).filter_by(id=pair[0].id).populate_existing().with_for_update().first()
    if not user or not verify_session_token(db,token,touch=False):raise HTTPException(401,"Authentication required")
    if user.role not in ROLES:raise HTTPException(403,"Workspace role unavailable")
    return user


def clean(value):
    if value is None:return None
    value=value.strip()
    if any(ord(c)<32 for c in value):raise HTTPException(422,"Invalid asset text")
    return value or None


def active_custody(db,asset_id):
    return db.query(Custody).filter_by(asset_id=asset_id,active_slot=1).first()


def locked_asset(db,asset_id,expected):
    asset=db.query(Asset).filter_by(id=asset_id).with_for_update().first()
    if not asset:raise HTTPException(404,"Asset unavailable")
    if asset.version!=expected:raise HTTPException(409,"Asset changed; refresh and review again")
    custody=active_custody(db,asset.id)
    if (asset.status=="Assigned")!=(custody is not None):raise HTTPException(409,"Asset custody integrity requires review")
    return asset,custody


def change_event(db,user,asset,action,custody_id=None,created=False):
    if not created:asset.version+=1
    asset.updated_at=now()
    db.add(Event(asset_id=asset.id,custody_id=custody_id,actor_id=user.id,action=action,version=asset.version))
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,action="HCM_ASSET_"+action,
                    module="IT Assets",target_type="ITAsset",target_id=str(asset.id),result="allowed",details="Asset custody lifecycle event"))


def commit(db):
    try:db.commit()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Asset or custody conflict; refresh and retry") from None


def custody_shape(c):
    return {"id":c.id,"issued_at":utc(c.issued_at),"expected_return_date":c.expected_return_date.isoformat() if c.expected_return_date else None,
            "acknowledged_at":utc(c.acknowledged_at) if c.acknowledged_at else None,
            "returned_at":utc(c.returned_at) if c.returned_at else None,"returned_condition":c.returned_condition,
            "overdue":bool(c.active_slot==1 and c.expected_return_date and c.expected_return_date<now().date())}


def inventory_shape(asset,custody=None,employee_name=None):
    return {"id":asset.id,"tag":asset.tag,"name":asset.name,"category":asset.category,"serial_number":asset.serial_number,
            "status":asset.status,"version":asset.version,"updated_at":utc(asset.updated_at),
            "custody":{**custody_shape(custody),"employee_id":custody.employee_id,"employee_name":employee_name} if custody else None,
            "integrity_ok":(asset.status=="Assigned")==(custody is not None)}


def result(db,asset):
    custody=active_custody(db,asset.id)
    person=db.get(Employee,custody.employee_id) if custody else None
    return inventory_shape(asset,custody,person.full_name if person else None)


def eligible_query(db):
    return db.query(Employee).join(UserEmployeeLink,UserEmployeeLink.employee_id==Employee.id).join(User,User.id==UserEmployeeLink.user_id).filter(
        Employee.is_active.is_(True),Employee.deleted_at.is_(None),Employee.status!="Exited",
        User.is_active.is_(True),User.deleted_at.is_(None),User.role.in_(tuple(ROLES)))


@router.get("/access")
def access(request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    user,_=identity(db,request)
    return {"schema_version":"1.0","can_manage":manage(db,user),"can_read_own":own_profile(db,user) is not None}


@router.get("/inventory")
def inventory(request:Request,response:Response,db:Session=Depends(get_db),limit:int=Query(25,ge=1,le=50),
              offset:int=Query(0,ge=0),status:Status|None=None,tag:str|None=Query(None,pattern=r"^[A-Z0-9][A-Z0-9_-]*$",max_length=40),
              employee_id:int|None=Query(None,gt=0)):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request);require_manage(db,user)
    q=db.query(Asset,Custody,Employee.full_name).outerjoin(Custody,and_(Custody.asset_id==Asset.id,Custody.active_slot==1)).outerjoin(Employee,Employee.id==Custody.employee_id)
    if status:q=q.filter(Asset.status==status)
    if tag:q=q.filter(Asset.tag==tag)
    if employee_id:q=q.filter(Custody.employee_id==employee_id)
    rows=q.order_by(Asset.id.desc()).offset(offset).limit(limit+1).all()
    return {"schema_version":"1.0","items":[inventory_shape(a,c,n) for a,c,n in rows[:limit]],"has_more":len(rows)>limit}


@router.get("/eligible")
def eligible(request:Request,response:Response,db:Session=Depends(get_db),query:str=Query(min_length=2,max_length=100)):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request);require_manage(db,user)
    term=query.strip().lower()
    if len(term)<2:raise HTTPException(422,"Enter employee name or code")
    rows=eligible_query(db).filter(or_(func.lower(Employee.full_name).contains(term,autoescape=True),
        func.lower(Employee.employee_id).contains(term,autoescape=True))).order_by(Employee.full_name,Employee.id).limit(21).all()
    return {"schema_version":"1.0","items":[{"id":e.id,"employee_code":e.employee_id,"name":e.full_name} for e in rows[:20]],"has_more":len(rows)>20}


@router.get("/mine")
def mine(request:Request,response:Response,db:Session=Depends(get_db),limit:int=Query(25,ge=1,le=50),offset:int=Query(0,ge=0)):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request);employee=own_profile(db,user)
    if employee is None:raise HTTPException(403,"Active linked employee profile required")
    rows=db.query(Custody,Asset).join(Asset,Asset.id==Custody.asset_id).filter(Custody.employee_id==employee).order_by(
        Custody.id.desc()).offset(offset).limit(limit+1).all()
    # No current custodian/status of a returned asset is exposed to a former owner.
    return {"schema_version":"1.0","items":[{"asset_tag":a.tag,"asset_name":a.name,"category":a.category,
        "asset_version":a.version if c.active_slot==1 else None,**custody_shape(c)} for c,a in rows[:limit]],"has_more":len(rows)>limit}


@router.get("/inventory/{asset_id}/events")
def events(asset_id:int,request:Request,response:Response,db:Session=Depends(get_db),limit:int=Query(25,ge=1,le=50),offset:int=Query(0,ge=0)):
    response.headers["Cache-Control"]="no-store";user,_=identity(db,request);require_manage(db,user)
    if not db.get(Asset,asset_id):raise HTTPException(404,"Asset unavailable")
    rows=db.query(Event).filter_by(asset_id=asset_id).order_by(Event.version.desc()).offset(offset).limit(limit+1).all()
    return {"schema_version":"1.0","items":[{"version":e.version,"action":e.action,"custody_id":e.custody_id,"occurred_at":utc(e.occurred_at)} for e in rows[:limit]],"has_more":len(rows)>limit}


@router.post("/inventory",status_code=201)
def create(payload:Create,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);require_manage(db,user)
    name=clean(payload.name)
    if not name:raise HTTPException(422,"Asset name required")
    asset=Asset(tag=payload.tag,name=name,category=payload.category,serial_number=clean(payload.serial_number))
    db.add(asset)
    try:db.flush()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Asset tag already registered") from None
    change_event(db,user,asset,"CREATED",created=True);commit(db);return result(db,asset)


@router.patch("/inventory/{asset_id}")
def edit(asset_id:int,payload:Edit,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);require_manage(db,user)
    asset,_=locked_asset(db,asset_id,payload.expected_version)
    if asset.status not in ("Available","Maintenance"):raise HTTPException(409,"Only unassigned non-retired assets can be corrected")
    name=clean(payload.name)
    if not name:raise HTTPException(422,"Asset name required")
    asset.name=name;asset.category=payload.category;asset.serial_number=clean(payload.serial_number)
    change_event(db,user,asset,"UPDATED");commit(db);return result(db,asset)


@router.post("/inventory/{asset_id}/assign")
def assign(asset_id:int,payload:Issue,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);require_manage(db,user)
    asset,custody=locked_asset(db,asset_id,payload.expected_version)
    if asset.status!="Available" or custody:raise HTTPException(409,"Only an available asset may be assigned")
    try:due=date.fromisoformat(payload.expected_return_date) if payload.expected_return_date else None
    except ValueError:raise HTTPException(422,"Invalid return date") from None
    if due and due<now().date():raise HTTPException(422,"Return date cannot precede issue date")
    employee=eligible_query(db).filter(Employee.id==payload.employee_id).with_for_update().first()
    if not employee:raise HTTPException(409,"Active linked employee required")
    custody=Custody(asset_id=asset.id,employee_id=employee.id,active_slot=1,issued_by=user.id,expected_return_date=due)
    db.add(custody)
    try:db.flush()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Asset already has active custody") from None
    asset.status="Assigned";change_event(db,user,asset,"ISSUED",custody.id);commit(db);return result(db,asset)


@router.post("/assignments/{custody_id}/acknowledge")
def acknowledge(custody_id:int,payload:Acknowledge,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request)
    employee=own_profile(db,user)
    if employee is None:raise HTTPException(403,"Active linked employee profile required")
    ref=db.query(Custody.asset_id).filter(Custody.id==custody_id,Custody.employee_id==employee).first()
    if not ref:raise HTTPException(404,"Custody unavailable")
    asset,custody=locked_asset(db,ref[0],payload.expected_version)
    if not custody or custody.id!=custody_id or custody.employee_id!=employee or custody.acknowledged_at:
        raise HTTPException(409,"Active unacknowledged custody required")
    custody.acknowledged_at=now();change_event(db,user,asset,"ACKNOWLEDGED",custody.id);commit(db)
    return {"schema_version":"1.0","custody_id":custody.id,"acknowledged_at":utc(custody.acknowledged_at),"asset_version":asset.version}


@router.post("/inventory/{asset_id}/return")
def receive(asset_id:int,payload:Return,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);require_manage(db,user)
    asset,custody=locked_asset(db,asset_id,payload.expected_version)
    if asset.status!="Assigned" or not custody or custody.id!=payload.custody_id:raise HTTPException(409,"Active custody required")
    custody.active_slot=None;custody.returned_at=now();custody.returned_condition=payload.condition
    asset.status="Available" if payload.condition=="Good" else "Maintenance"
    change_event(db,user,asset,"RETURNED",custody.id);commit(db);return result(db,asset)


@router.post("/inventory/{asset_id}/state")
def state(asset_id:int,payload:State,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store";user=write_actor(db,request);require_manage(db,user)
    asset,custody=locked_asset(db,asset_id,payload.expected_version)
    if custody or asset.status not in ("Available","Maintenance") or payload.status==asset.status:
        raise HTTPException(409,"Invalid asset state transition")
    asset.status=payload.status;change_event(db,user,asset,payload.status.upper());commit(db);return result(db,asset)
