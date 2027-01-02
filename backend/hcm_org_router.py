"""Additive organization catalogue and health. No employee/routing changes."""
from datetime import datetime, timezone
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import and_, func, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased
from database import get_db
from hcm_core_router import identity, permission_present, utc
from models import (AttendanceReportingLink, AuditLog, Employee, OrganisationCatalogEntry as Entry,
                    OrganisationCatalogEvent as Event, User, UserEmployeeLink)
from security import extract_request_token, verify_session_token

router = APIRouter(prefix="/hcm-core/v1/organisation", tags=["Organisation"])
Kind = Literal["department", "location", "job"]
FIELDS = {"department": Employee.department, "location": Employee.location, "job": Employee.designation}


class NewEntry(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    kind: Kind
    code: str = Field(min_length=1, max_length=40, pattern=r"^[A-Z0-9][A-Z0-9_-]*$")
    name: str = Field(min_length=1, max_length=150)


class UpdateEntry(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    expected_version: int = Field(ge=1)
    name: str = Field(min_length=1, max_length=150)
    is_active: bool


def normalized(value):
    # Database matching below is exact after trimming/lowercasing. Do not claim
    # equivalence for aliases, role abbreviations or distinct Unicode spellings.
    value = value.strip()
    if not value or any(ord(c) < 32 for c in value) or len(value.lower()) > 150:
        raise HTTPException(422, "Invalid catalogue name")
    return value, value.lower()


def allowed(db, user, write=False):
    if user.role == "hr" and permission_present(db, user.role, "profile.write.hr"):
        return
    if not write and user.role == "admin" and permission_present(db, user.role, "analytics.read.admin_agg"):
        return
    raise HTTPException(403, "Organisation capability required")


def write_actor(db, request):
    dialect = db.get_bind().dialect.name
    if dialect == "sqlite":
        db.execute(text("BEGIN IMMEDIATE"))
    elif dialect != "postgresql":
        raise HTTPException(503, "Organisation writes unavailable")
    token = extract_request_token(request) or ""
    pair = verify_session_token(db, token, touch=False)
    if not pair:
        raise HTTPException(401, "Authentication required")
    # Synchronize with existing account-update path, then revalidate the session.
    user = db.query(User).filter(User.id == pair[0].id).populate_existing().with_for_update().first()
    pair = verify_session_token(db, token, touch=False)
    if not user or not pair:
        raise HTTPException(401, "Authentication required")
    allowed(db, user, write=True)
    return user


def shape(row):
    return {"id":row.id,"kind":row.kind,"code":row.code,"name":row.name,
            "is_active":row.is_active,"version":row.version,"updated_at":utc(row.updated_at)}


def record(db, row, user, action):
    db.add(Event(entry_id=row.id,actor_id=user.id,version=row.version,name=row.name,is_active=row.is_active))
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,
                    action=action,module="Organisation",target_type="OrganisationCatalogEntry",
                    target_id=str(row.id),result="allowed",details="Organisation catalogue change"))


def persist(db):
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Catalogue code/name or version already exists") from None


@router.get("/catalogue")
def catalogue(request:Request,response:Response,db:Session=Depends(get_db),kind:Kind|None=None,
              limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0)):
    response.headers["Cache-Control"]="no-store"
    user,_=identity(db,request)
    allowed(db,user,write=True)
    q=db.query(Entry)
    if kind: q=q.filter(Entry.kind==kind)
    rows=q.order_by(Entry.kind,Entry.code).offset(offset).limit(limit+1).all()
    return {"schema_version":"1.0","items":[shape(r) for r in rows[:limit]],"has_more":len(rows)>limit}


@router.post("/catalogue",status_code=201)
def create(payload:NewEntry,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    user=write_actor(db,request)
    name,key=normalized(payload.name)
    row=Entry(kind=payload.kind,code=payload.code,name=name,name_key=key,is_active=True,version=1)
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Catalogue code or name already exists") from None
    record(db,row,user,"ORG_CATALOG_CREATED")
    result=shape(row)
    persist(db)
    return result


@router.patch("/catalogue/{entry_id}")
def change(entry_id:int,payload:UpdateEntry,request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    user=write_actor(db,request)
    row=db.query(Entry).filter(Entry.id==entry_id).with_for_update().first()
    if not row: raise HTTPException(404,"Catalogue entry unavailable")
    if row.version!=payload.expected_version: raise HTTPException(409,"Catalogue entry changed; refresh")
    name,key=normalized(payload.name)
    if row.name==name and row.is_active==payload.is_active: return shape(row)
    row.name=name;row.name_key=key;row.is_active=payload.is_active;row.version+=1
    row.updated_at=datetime.now(timezone.utc).replace(tzinfo=None)
    record(db,row,user,"ORG_CATALOG_UPDATED")
    result=shape(row)
    persist(db)
    return result


def cycle_members(edges):
    """O(n) functional graph cycle members, no recursion or sensitive output."""
    done=set(); cyclic=set()
    for start in edges:
        trail=[]; indices={}; node=start
        while node in edges and node not in done:
            if node in indices:
                cyclic.update(trail[indices[node]:]);break
            indices[node]=len(trail);trail.append(node);node=edges[node]
        done.update(trail)
    return cyclic


def build_health(db,now):
    active=and_(Employee.deleted_at.is_(None),Employee.is_active.is_(True))
    total=db.query(func.count(Employee.id)).filter(active).scalar() or 0
    coverage=[]
    for kind,field in FIELDS.items():
        blank=func.coalesce(func.trim(field),"")==""
        # No fuzzy match, no persistent assignment, never changes employee data.
        match=db.query(Entry.id).filter(Entry.kind==kind,Entry.is_active.is_(True),
                                       Entry.name_key==func.lower(func.trim(field))).exists()
        missing=db.query(func.count(Employee.id)).filter(active,blank).scalar() or 0
        matched=db.query(func.count(Employee.id)).filter(active,~blank,match).scalar() or 0
        configured=db.query(func.count(Entry.id)).filter(Entry.kind==kind,Entry.is_active.is_(True)).scalar() or 0
        coverage.append({"kind":kind,"configured_active":configured,"recorded_matched":matched,
                         "missing":missing,"recorded_unmatched":total-matched-missing})
    manager=aliased(User); profile=aliased(Employee)
    rows=(db.query(AttendanceReportingLink.employee_id,profile.id).join(Employee,Employee.id==AttendanceReportingLink.employee_id)
          .outerjoin(manager,and_(manager.id==AttendanceReportingLink.manager_user_id,manager.role=="manager",
                                  manager.deleted_at.is_(None),manager.is_active.is_(True)))
          .outerjoin(UserEmployeeLink,UserEmployeeLink.user_id==manager.id)
          .outerjoin(profile,and_(profile.id==UserEmployeeLink.employee_id,profile.deleted_at.is_(None),profile.is_active.is_(True)))
          .filter(active).limit(10001).all())
    if len(rows)>10000:
        reporting={"coverage":"capacity_exceeded","valid_links":None,"invalid_links":None,"cycle_members":None,"no_explicit_link":None}
    else:
        edges={subject:target for subject,target in rows if target is not None and subject!=target}
        invalid=sum(target is None or subject==target for subject,target in rows)
        reporting={"coverage":"complete","valid_links":len(edges),"invalid_links":invalid,
                   "cycle_members":len(cycle_members(edges)),"no_explicit_link":total-len(rows)}
    return {"schema_version":"1.0","as_of":utc(now),"active_employees":total,"catalogue_coverage":coverage,
            "reporting":reporting,"mode":"rules_v1","automatic_actions":False}


@router.get("/health")
def health(request:Request,response:Response,db:Session=Depends(get_db)):
    response.headers["Cache-Control"]="no-store"
    user,_=identity(db,request)
    allowed(db,user)
    return build_health(db,datetime.now(timezone.utc).replace(tzinfo=None))
