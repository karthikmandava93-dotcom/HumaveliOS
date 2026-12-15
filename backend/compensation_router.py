"""V11.3 fixed monthly INR compensation, append-only configurations."""
from datetime import date
from decimal import Decimal
from typing import Literal, Annotated
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from database import get_db
from models import SalaryComponent, SalaryStructureVersion, SalaryStructureLine, EmployeeCompensation, CompensationEvent, Employee, AuditLog
from payroll_router import identity, require, private, serialize_payroll_write

router = APIRouter(prefix="/payroll/compensation", tags=["Compensation"])
Code = Annotated[str, StringConstraints(pattern=r"^[A-Z][A-Z0-9_]{0,39}$")]
Money = Annotated[str, StringConstraints(pattern=r"^[0-9]{1,10}(\.[0-9]{1,2})?$")]

class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

class ComponentCreate(Payload):
    code: Code
    name: str = Field(min_length=1,max_length=100)
    kind: Literal["Earning","Deduction","EmployerContribution"]

class Line(Payload):
    component_id: int = Field(gt=0,strict=True)
    amount: Money

class StructureCreate(Payload):
    code: Code
    name: str = Field(min_length=1,max_length=100)
    expected_version: int = Field(ge=0,strict=True)
    lines: list[Line] = Field(min_length=1,max_length=100)

class AssignmentCreate(Payload):
    structure_id: int = Field(gt=0,strict=True)
    effective_from: date

def authorize(request,response,db,write=False):
    private(response)
    user=identity(request,db)
    require(db,user,"compensation.read")
    if write: require(db,user,"compensation.manage")
    return user

def audit(db,user,action,target):
    db.add(CompensationEvent(actor_id=user.id,action=action,target_id=target))
    # General audit intentionally contains no salary, employee ID or restricted target ID.
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,
        action="COMPENSATION_"+action,module="Payroll",target_type="Compensation",
        result="allowed",details="Restricted compensation change"))
    db.commit()

def save(db,user,row,action):
    try:
        db.flush()
        audit(db,user,action,row.id)
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Compensation version or record conflict")
    db.refresh(row)

def component_shape(row):
    return {k:getattr(row,k) for k in ("id","code","name","kind")}

def totals(lines):
    sums={kind:Decimal("0.00") for kind in ("Earning","Deduction","EmployerContribution")}
    for kind,amount in lines: sums[kind]+=amount
    gross=sums["Earning"]; deductions=sums["Deduction"]; employer=sums["EmployerContribution"]
    return {"monthly_gross":format(gross,".2f"),"monthly_deductions":format(deductions,".2f"),
        "monthly_employer_contributions":format(employer,".2f"),"estimated_monthly_net":format(gross-deductions,".2f"),
        "annual_configured_ctc":format((gross+employer)*12,".2f")}

def structure_shape(db,row):
    lines=db.query(SalaryStructureLine,SalaryComponent).join(SalaryComponent,SalaryComponent.id==SalaryStructureLine.component_id).filter(SalaryStructureLine.structure_id==row.id).order_by(SalaryStructureLine.id).all()
    return {"id":row.id,"code":row.code,"name":row.name,"version":row.version,"currency":"INR",
        "lines":[{"component_id":c.id,"code":c.code,"name":c.name,"kind":c.kind,"amount":format(l.amount,".2f")} for l,c in lines],
        "preview":totals([(c.kind,l.amount) for l,c in lines])}

@router.get("/components")
def components(request:Request,response:Response,db:Session=Depends(get_db)):
    authorize(request,response,db)
    return [component_shape(r) for r in db.query(SalaryComponent).order_by(SalaryComponent.code).limit(500).all()]

@router.post("/components",status_code=201)
def create_component(payload:ComponentCreate,request:Request,response:Response,db:Session=Depends(get_db)):
    user=authorize(request,response,db,True)
    row=SalaryComponent(**payload.model_dump(),created_by=user.id)
    db.add(row);save(db,user,row,"COMPONENT_CREATED")
    return component_shape(row)

@router.get("/structures")
def structures(request:Request,response:Response,db:Session=Depends(get_db)):
    authorize(request,response,db)
    return [structure_shape(db,r) for r in db.query(SalaryStructureVersion).order_by(SalaryStructureVersion.id.desc()).limit(100).all()]

@router.post("/structures",status_code=201)
def create_structure(payload:StructureCreate,request:Request,response:Response,db:Session=Depends(get_db)):
    serialize_payroll_write(db)
    user=authorize(request,response,db,True)
    ids=[l.component_id for l in payload.lines]
    if len(set(ids))!=len(ids): raise HTTPException(422,"Duplicate component")
    components={c.id:c for c in db.query(SalaryComponent).filter(SalaryComponent.id.in_(ids)).all()}
    if len(components)!=len(ids): raise HTTPException(422,"Unknown component")
    values=[(components[l.component_id].kind,Decimal(l.amount)) for l in payload.lines]
    preview=totals(values)
    if Decimal(preview["monthly_gross"])<=0 or Decimal(preview["estimated_monthly_net"])<0:
        raise HTTPException(422,"Positive gross and nonnegative net required")
    latest=db.query(SalaryStructureVersion).filter_by(code=payload.code).order_by(SalaryStructureVersion.version.desc()).with_for_update().first()
    version=latest.version if latest else 0
    if version!=payload.expected_version: raise HTTPException(409,"Structure version changed")
    row=SalaryStructureVersion(code=payload.code,name=payload.name,version=version+1,created_by=user.id)
    db.add(row)
    try:
        db.flush()
        db.add_all([SalaryStructureLine(structure_id=row.id,component_id=l.component_id,amount=Decimal(l.amount)) for l in payload.lines])
        save(db,user,row,"STRUCTURE_CREATED")
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Structure version conflict")
    return structure_shape(db,row)

@router.get("/employees")
def employees(request:Request,response:Response,db:Session=Depends(get_db)):
    authorize(request,response,db)
    rows=db.query(Employee).filter(Employee.deleted_at.is_(None)).order_by(Employee.id).limit(500).all()
    return [{"id":e.id,"name":e.full_name,"employee_id":e.employee_id} for e in rows]

def history(db,employee_id):
    rows=db.query(EmployeeCompensation).filter_by(employee_id=employee_id).order_by(EmployeeCompensation.effective_from.desc()).all()
    return [{"id":r.id,"effective_from":r.effective_from.isoformat(),"effective_until_exclusive":rows[i-1].effective_from.isoformat() if i else None,
        "structure":structure_shape(db,db.get(SalaryStructureVersion,r.structure_id))} for i,r in enumerate(rows)]

@router.get("/employees/{employee_id}/history")
def employee_history(employee_id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    authorize(request,response,db)
    if not db.get(Employee,employee_id): raise HTTPException(404,"Employee unavailable")
    return history(db,employee_id)

@router.post("/employees/{employee_id}/history",status_code=201)
def assign(employee_id:int,payload:AssignmentCreate,request:Request,response:Response,db:Session=Depends(get_db)):
    serialize_payroll_write(db)
    user=authorize(request,response,db,True)
    employee=db.query(Employee).filter(Employee.id==employee_id,Employee.deleted_at.is_(None),Employee.is_active.is_(True)).with_for_update().first()
    if not employee: raise HTTPException(404,"Employee unavailable")
    if not db.get(SalaryStructureVersion,payload.structure_id): raise HTTPException(422,"Unknown structure")
    if payload.effective_from<employee.date_of_joining.date(): raise HTTPException(422,"Effective date precedes joining")
    latest=db.query(EmployeeCompensation).filter_by(employee_id=employee_id).order_by(EmployeeCompensation.effective_from.desc()).first()
    if latest and payload.effective_from<=latest.effective_from: raise HTTPException(409,"Revision must follow the latest effective date")
    # Do not change a period that was already locked.
    from models import PayrollPeriod
    locked=db.query(PayrollPeriod).filter(PayrollPeriod.status=="Locked").all()
    if any((p.year,p.month)>=(payload.effective_from.year,payload.effective_from.month) for p in locked):
        raise HTTPException(409,"Revision intersects a locked payroll period")
    row=EmployeeCompensation(employee_id=employee_id,structure_id=payload.structure_id,effective_from=payload.effective_from,created_by=user.id)
    db.add(row);save(db,user,row,"ASSIGNMENT_CREATED")
    return history(db,employee_id)
