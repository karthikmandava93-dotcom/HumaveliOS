"""V11.6 salary statements: sealed estimates, not evidence of payment."""
from hashlib import sha256
from io import BytesIO
from xml.sax.saxutils import escape
from decimal import Decimal
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Request, Response, Query
from pydantic import Field
from sqlalchemy.orm import Session, defer
from sqlalchemy.exc import IntegrityError
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
from database import get_db
from models import (PayrollPayslip, PayrollPayslipPublication, PayrollPayslipEvent, PayrollFinalization,
    PayrollApproval, PayrollRun, PayrollPeriod, PayrollEntry, AuditLog)
from payroll_router import identity, require, private, own_employee, capabilities, serialize_payroll_write
from payroll_governance_router import canonical, stored
from compensation_router import Payload

router=APIRouter(prefix="/payroll/payslips",tags=["Payroll payslips"])

class Generate(Payload):
    finalization_id:int=Field(gt=0,strict=True)
    employee_id:int=Field(gt=0,strict=True)

def staff(db,user,cap=None):
    for grant in ("period.read","compensation.read","payslip.read"):
        require(db,user,grant)
    if cap:require(db,user,cap)

def auth(request,response,db,cap=None,write=False):
    private(response)
    if write:serialize_payroll_write(db)
    user=identity(request,db)
    staff(db,user,cap)
    return user

def scoped(db,user,include_pdf=False):
    q=db.query(PayrollPayslip)
    if not include_pdf:q=q.options(defer(PayrollPayslip.pdf_bytes))
    if user.role in ("hr","admin"):
        staff(db,user)
        return q
    if user.role!="employee":raise HTTPException(403,"Payslip access denied")
    own=own_employee(db,user)
    if own is None:return q.filter(False)
    return q.join(PayrollPayslipPublication,PayrollPayslipPublication.payslip_id==PayrollPayslip.id).filter(PayrollPayslip.employee_id==own)

def final_snapshot(db,seal):
    if not seal:raise HTTPException(404,"Finalized payroll unavailable")
    run=db.get(PayrollRun,seal.run_id);approval=db.get(PayrollApproval,seal.approval_id);period=db.get(PayrollPeriod,seal.period_id)
    if not run or not approval or not period or approval.status!="Finalized" or period.status!="Locked" or run.status!="Calculated" or run.period_id!=period.id or approval.run_id!=run.id or approval.period_id!=period.id or approval.snapshot_digest!=seal.snapshot_digest:
        raise HTTPException(409,"Finalization integrity unavailable")
    rows=stored(db,run)
    if not rows or any(e["status"]!="Calculated" for e in rows) or canonical(rows)!=seal.snapshot_digest:
        raise HTTPException(409,"Finalized payroll integrity changed")
    return run,period,rows

def pdf(period,run,entry):
    # Built-in ReportLab fonts cannot faithfully render every script. Fail closed.
    for value in [entry["employee_name"],entry["employee_code"],*[l["name"] for l in entry["lines"]]]:
        try:value.encode("latin-1")
        except UnicodeEncodeError:raise HTTPException(422,"Unsupported payslip characters in this release")
        if any(ord(c)<32 for c in value):raise HTTPException(422,"Unsupported payslip control characters")
    green=colors.HexColor("#064D40")
    pale=colors.HexColor("#E8F4EF")
    styles=getSampleStyleSheet()
    styles.add(ParagraphStyle(name="Brand",fontName="Helvetica-Bold",fontSize=24,leading=29,textColor=green))
    styles.add(ParagraphStyle(name="Small",fontName="Helvetica",fontSize=9,leading=13,textColor=colors.HexColor("#40564F")))
    styles["BodyText"].leading=15
    def p(v,style="BodyText"):return Paragraph(escape(str(v)),styles[style])
    buf=BytesIO()
    story=[p("HumaveliOS","Brand"),p("PAYROLL & COMPENSATION","Small"),Spacer(1,18),p("Monthly Salary Statement","Heading1"),
        p(f"{period.year:04d} / {period.month:02d} | INR | Revision {run.revision}"),
        p(f"Document reference: PS-{period.year:04d}-{period.month:02d}-{entry['employee_id']}","Small"),
        Spacer(1,12),p("Employee: "+entry["employee_name"]),p("Employee code: "+entry["employee_code"]),Spacer(1,12)]
    for kind,title in (("Earning","Earnings"),("Deduction","Configured deductions"),("EmployerContribution","Employer contributions (not net pay)")):
        story.append(p(title,"Heading2"))
        lines=[l for l in entry["lines"] if l["kind"]==kind]
        table=Table([[p("Component"),p("Amount (INR)")]]+[[p(l["name"]),p(l["amount"])] for l in lines],colWidths=[330,150],repeatRows=1)
        table.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),pale),("VALIGN",(0,0),(-1,-1),"TOP"),("LINEBELOW",(0,0),(-1,-1),0.4,colors.HexColor("#D1E4DC")),("BOTTOMPADDING",(0,0),(-1,-1),8),("TOPPADDING",(0,0),(-1,-1),8)]))
        story.extend([table,Spacer(1,8)])
    totals=Table([[p(label),p("INR "+entry[key])] for label,key in (("Gross earnings","gross"),("Configured deductions","deductions"),("Employer contributions","employer"),("Estimated net payroll","net"))],colWidths=[330,150])
    totals.setStyle(TableStyle([("BACKGROUND",(0,-1),(-1,-1),pale),("BOX",(0,0),(-1,-1),0.5,green),("TOPPADDING",(0,0),(-1,-1),9),("BOTTOMPADDING",(0,0),(-1,-1),9)]))
    story.extend([totals,Spacer(1,15),p("Finalized payroll estimate. Not proof of payment or statutory compliance.","Small")])
    def marks(canvas,doc):
        canvas.saveState();canvas.setFillColor(green);canvas.rect(0,A4[1]-12,A4[0],12,fill=1,stroke=0)
        canvas.setFont("Helvetica",9);canvas.drawString(54,30,"Confidential salary statement");canvas.drawRightString(A4[0]-54,30,f"Page {doc.page}");canvas.restoreState()
    SimpleDocTemplate(buf,pagesize=A4,title="Monthly Salary Statement",author="HumaveliOS",leftMargin=54,rightMargin=54,topMargin=50,bottomMargin=54).build(story,onFirstPage=marks,onLaterPages=marks)
    data=buf.getvalue()
    if len(data)>512000:raise HTTPException(422,"Payslip exceeds document size limit")
    return data

def shape(db,row,user):
    publication=db.query(PayrollPayslipPublication).filter_by(payslip_id=row.id).first()
    seal=db.get(PayrollFinalization,row.finalization_id)
    period=db.get(PayrollPeriod,seal.period_id)
    entry=db.get(PayrollEntry,row.entry_id)
    grants=capabilities(db,user)
    return {"id":row.id,"employee_id":row.employee_id,"employee_code":entry.employee_code,
        "employee_name":entry.employee_name,"year":period.year,"month":period.month,"currency":period.currency,
        "status":"Published" if publication else "Generated","sha256":row.sha256,
        "created_at":row.created_at.isoformat(),"published_at":publication.created_at.isoformat() if publication else None,
        "can_publish":not publication and "run.finalize" in grants and row.created_by!=user.id}

def record(db,user,row,action):
    db.add(PayrollPayslipEvent(payslip_id=row.id,actor_id=user.id,action=action))
    db.add(AuditLog(actor_user_id=user.id,actor_email=user.email,actor_role=user.role,action="PAYSLIP_"+action.upper(),
        module="Payroll",target_type="Payslip",result="allowed",details="Restricted salary statement event"))
    try:db.commit()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Salary statement conflict")

def verify_bytes(row):
    if sha256(row.pdf_bytes).hexdigest()!=row.sha256:raise HTTPException(409,"Salary statement integrity changed")

@router.get("")
def listing(request:Request,response:Response,db:Session=Depends(get_db),offset:int=Query(0,ge=0),limit:int=Query(50,ge=1,le=100),
            year:int | None=Query(None,ge=2000,le=2100),month:int | None=Query(None,ge=1,le=12),
            status:Literal["Generated","Published"] | None=None):
    private(response);user=identity(request,db)
    q=scoped(db,user)
    if year is not None or month is not None:
        q=q.join(PayrollFinalization,PayrollFinalization.id==PayrollPayslip.finalization_id).join(PayrollPeriod,PayrollPeriod.id==PayrollFinalization.period_id)
        if year is not None:q=q.filter(PayrollPeriod.year==year)
        if month is not None:q=q.filter(PayrollPeriod.month==month)
    if status is not None:
        published=db.query(PayrollPayslipPublication.payslip_id)
        q=q.filter(PayrollPayslip.id.in_(published) if status=="Published" else ~PayrollPayslip.id.in_(published))
    return [shape(db,r,user) for r in q.order_by(PayrollPayslip.id.desc()).offset(offset).limit(limit).all()]

@router.get("/finalizations")
def finalizations(request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db,"run.prepare")
    return [{"id":s.id,"year":p.year,"month":p.month,"revision":r.revision} for s,p,r in db.query(PayrollFinalization,PayrollPeriod,PayrollRun).join(PayrollPeriod,PayrollPeriod.id==PayrollFinalization.period_id).join(PayrollRun,PayrollRun.id==PayrollFinalization.run_id).order_by(PayrollFinalization.id.desc()).limit(120)]

@router.get("/finalizations/{seal_id}/employees")
def eligible(seal_id:int,request:Request,response:Response,db:Session=Depends(get_db),offset:int=Query(0,ge=0),limit:int=Query(100,ge=1,le=200)):
    auth(request,response,db,"run.prepare")
    seal=db.get(PayrollFinalization,seal_id);_,_,rows=final_snapshot(db,seal)
    generated={r.employee_id for r in db.query(PayrollPayslip.employee_id).filter_by(finalization_id=seal_id)}
    return [{"employee_id":e["employee_id"],"employee_name":e["employee_name"],"employee_code":e["employee_code"],"generated":e["employee_id"] in generated} for e in rows[offset:offset+limit]]

@router.post("/generate",status_code=201)
def generate(payload:Generate,request:Request,response:Response,db:Session=Depends(get_db)):
    user=auth(request,response,db,"run.prepare",True)
    seal=db.get(PayrollFinalization,payload.finalization_id)
    run,period,rows=final_snapshot(db,seal)
    entry=next((e for e in rows if e["employee_id"]==payload.employee_id),None)
    if not entry:raise HTTPException(404,"Finalized employee entry unavailable")
    if db.query(PayrollPayslip).filter_by(finalization_id=seal.id,employee_id=payload.employee_id).first():raise HTTPException(409,"Salary statement already generated")
    source=db.query(PayrollEntry).filter_by(run_id=run.id,employee_id=payload.employee_id).one()
    data=pdf(period,run,entry)
    row=PayrollPayslip(finalization_id=seal.id,entry_id=source.id,employee_id=source.employee_id,pdf_bytes=data,sha256=sha256(data).hexdigest(),snapshot_digest=seal.snapshot_digest,created_by=user.id)
    db.add(row)
    try:db.flush()
    except IntegrityError:
        db.rollback();raise HTTPException(409,"Salary statement already generated")
    record(db,user,row,"Generated")
    return shape(db,row,user)

@router.post("/{id}/publish")
def publish(id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    user=auth(request,response,db,"run.finalize",True)
    row=db.get(PayrollPayslip,id)
    if not row:raise HTTPException(404,"Salary statement unavailable")
    if row.created_by==user.id:raise HTTPException(403,"Independent publisher required")
    if db.query(PayrollPayslipPublication).filter_by(payslip_id=id).first():raise HTTPException(409,"Salary statement already published")
    seal=db.get(PayrollFinalization,row.finalization_id)
    final_snapshot(db,seal)
    if row.snapshot_digest!=seal.snapshot_digest:raise HTTPException(409,"Salary statement source integrity changed")
    verify_bytes(row)
    db.add(PayrollPayslipPublication(payslip_id=id,published_by=user.id))
    record(db,user,row,"Published")
    return shape(db,row,user)

@router.get("/{id}/pdf")
def download(id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    private(response);user=identity(request,db)
    row=scoped(db,user,True).filter(PayrollPayslip.id==id).first()
    if not row:raise HTTPException(404,"Salary statement unavailable")
    verify_bytes(row)
    data=row.pdf_bytes
    record(db,user,row,"Downloaded")
    return Response(data,media_type="application/pdf",headers={"Cache-Control":"no-store","Content-Disposition":f'attachment; filename="payslip-{id}.pdf"',"X-Content-Type-Options":"nosniff"})

@router.get("/{id}/history")
def history(id:int,request:Request,response:Response,db:Session=Depends(get_db)):
    auth(request,response,db,"audit.read")
    if not db.get(PayrollPayslip,id):raise HTTPException(404,"Salary statement unavailable")
    return [{"action":e.action,"actor_id":e.actor_id,"created_at":e.created_at.isoformat()} for e in db.query(PayrollPayslipEvent).filter_by(payslip_id=id).order_by(PayrollPayslipEvent.id.desc()).limit(200)]
