"""Versioned HR letters. All writes and audit events share a transaction."""
from datetime import datetime
from hashlib import sha256
from io import BytesIO
from string import Template
from typing import Literal
from xml.sax.saxutils import escape

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session, defer
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer

from database import get_db
from hr_operations_router import principal
from models import HRDocumentTemplate, HRDocument, HRDocumentVersion, HRDocumentProvenance, HRDocumentEvent, Employee, AuditLog

router = APIRouter(prefix="/hr-documents", tags=["Document Centre"])
KINDS = ("Offer Letter","Appointment Letter","Experience Certificate","Relieving Letter","Internship Certificate","Employment Verification")
FIELDS = {"employee_name","employee_code","department","designation","employment_type","joining_date","document_date","organization","additional_terms"}

class TemplateInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    name: Literal["Offer Letter","Appointment Letter","Experience Certificate","Relieving Letter","Internship Certificate","Employment Verification"]
    body: str = Field(min_length=1,max_length=8000)

class DraftInput(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    employee_id: int = Field(gt=0)
    template_id: int = Field(gt=0)
    organization: str = Field(min_length=1,max_length=160)
    additional_terms: str = Field(default="",max_length=4000)

class RevisionInput(DraftInput):
    expected_version: int = Field(ge=1)

class Decision(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    expected_version: int = Field(ge=1)
    reason: str = Field(min_length=1,max_length=500)

def hr(request,db):
    p,_=principal(request,db)
    if p.role!="hr": raise HTTPException(403,"HR authorization required")
    return p

def template_dict(t):
    return {"id":t.id,"name":t.name,"version":t.version,"body":t.body,"created_at":t.created_at}

def validate_template(body):
    t=Template(body)
    if not t.is_valid() or not set(t.get_identifiers())<=FIELDS:
        raise HTTPException(422,"Invalid template placeholders")
    if "employee_name" not in t.get_identifiers() or "organization" not in t.get_identifiers():
        raise HTTPException(422,"Employee name and organization placeholders are required")

def audit(db,p,action,target_id,target_type="HRDocument"):
    db.add(AuditLog(actor_user_id=p.user_id,actor_email=p.email,actor_role=p.role,action=action,module="Document Centre",target_type=target_type,target_id=str(target_id),result="allowed",details="Document lifecycle event"))

def event(db,p,d,action,reason=None):
    db.add(HRDocumentEvent(document_id=d.id,actor_id=p.user_id,version=d.version,action=action,reason=reason))
    audit(db,p,"HR_DOCUMENT_"+action,d.id)

def pdf(title,body):
    draft = title == "DRAFT / NOT ISSUED"
    buf=BytesIO()
    styles=getSampleStyleSheet()
    styles["Title"].textColor=colors.HexColor("#063F35")
    styles["BodyText"].fontSize=11
    styles["BodyText"].leading=16
    story=[Paragraph(escape(title),styles["Title"]),Spacer(1,18)]
    for line in body.splitlines():
        story.append(Paragraph(escape(line) or "&#160;",styles["BodyText"]))
        story.append(Spacer(1,5))
    def page_marks(canvas, doc):
        canvas.saveState()
        width,height=A4
        if draft:
            canvas.setFillColor(colors.HexColor("#9B2525"))
            canvas.setFont("Helvetica-Bold",10)
            canvas.drawCentredString(width/2,height-30,"DRAFT / NOT ISSUED")
            canvas.drawCentredString(width/2,32,"DRAFT / NOT ISSUED")
        canvas.setFillColor(colors.HexColor("#40564F"))
        canvas.setFont("Helvetica",9)
        canvas.drawRightString(width-54,20,f"Page {doc.page}")
        canvas.restoreState()
    SimpleDocTemplate(buf,pagesize=A4,title=title,author="HumaveliOS",leftMargin=54,rightMargin=54,topMargin=64,bottomMargin=64).build(story,onFirstPage=page_marks,onLaterPages=page_marks)
    return buf.getvalue()

def render(db,payload):
    t=db.get(HRDocumentTemplate,payload.template_id)
    e=db.query(Employee).filter(Employee.id==payload.employee_id,Employee.deleted_at.is_(None)).first()
    if not t or not e: raise HTTPException(404,"Template or employee unavailable")
    validate_template(t.body)
    values={"employee_name":e.full_name,"employee_code":e.employee_id,"department":e.department,"designation":e.designation,"employment_type":e.employment_type,"joining_date":e.date_of_joining.strftime("%d %B %Y"),"document_date":datetime.utcnow().strftime("%d %B %Y"),"organization":payload.organization,"additional_terms":payload.additional_terms}
    body=Template(t.body).substitute(values)
    if len(body)>16000: raise HTTPException(422,"Rendered letter exceeds size limit")
    # Built-in PDF fonts are limited to Latin-1. Reject unsupported glyphs rather than silently corrupt names.
    try: body.encode("latin-1")
    except UnicodeEncodeError: raise HTTPException(422,"Unsupported characters in letter; Latin-1 text only in this release")
    if any(ord(c)<32 and c not in "\n\r\t" for c in body): raise HTTPException(422,"Unsupported control characters")
    data=pdf(t.name,body)
    if len(data)>512000: raise HTTPException(422,"Generated document exceeds size limit")
    return t,body,data

def version(db,p,d,body,data,t):
    v=HRDocumentVersion(document_id=d.id,version=d.version,rendered_body=body,pdf_bytes=data,sha256=sha256(data).hexdigest(),created_by=p.user_id)
    db.add(v);db.flush()
    db.add(HRDocumentProvenance(version_id=v.id,template_id=t.id,template_version=t.version,template_sha256=sha256(t.body.encode("utf-8")).hexdigest()))

def shape(d):
    return {k:getattr(d,k) for k in ("id","employee_id","template_id","title","status","version","created_at","created_by")}

def scoped(db,p,own):
    q=db.query(HRDocument)
    if p.role=="hr": return q
    if own is None: return q.filter(False)
    return q.filter(HRDocument.employee_id==own,HRDocument.status=="Issued")

def get_doc(db,p,own,id,lock=False):
    q=scoped(db,p,own).filter(HRDocument.id==id)
    d=(q.with_for_update() if lock else q).first()
    if not d: raise HTTPException(404,"Document unavailable")
    return d

@router.get("/templates")
def templates(request:Request,db:Session=Depends(get_db)):
    hr(request,db)
    return [template_dict(t) for t in db.query(HRDocumentTemplate).order_by(HRDocumentTemplate.name,HRDocumentTemplate.version.desc()).limit(200).all()]

@router.post("/templates",status_code=201)
def create_template(payload:TemplateInput,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db)
    validate_template(payload.body)
    previous=db.query(HRDocumentTemplate).filter_by(name=payload.name).order_by(HRDocumentTemplate.version.desc()).with_for_update().first()
    t=HRDocumentTemplate(name=payload.name,version=(previous.version+1 if previous else 1),body=payload.body,created_by=p.user_id)
    db.add(t)
    from sqlalchemy.exc import IntegrityError
    try:
        db.flush()
        audit(db,p,"HR_TEMPLATE_CREATED",t.id,"HRDocumentTemplate")
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Template version changed; retry")
    db.refresh(t)
    return template_dict(t)

@router.get("")
def documents(request:Request,db:Session=Depends(get_db),limit:int=Query(50,ge=1,le=100),offset:int=Query(0,ge=0),
              kind:Literal["Offer Letter","Appointment Letter","Experience Certificate","Relieving Letter","Internship Certificate","Employment Verification"]|None=None,
              status:Literal["Draft","Issued","Revoked"]|None=None,document_id:int|None=Query(None,gt=0),employee_id:int|None=Query(None,gt=0)):
    p,own=principal(request,db)
    q=scoped(db,p,own)
    if employee_id is not None:
        if p.role!="hr":raise HTTPException(403,"HR authorization required for employee filter")
        q=q.filter(HRDocument.employee_id==employee_id)
    if kind:q=q.filter(HRDocument.title==kind)
    if status:q=q.filter(HRDocument.status==status)
    if document_id is not None:q=q.filter(HRDocument.id==document_id)
    return [shape(d) for d in q.order_by(HRDocument.id.desc()).offset(offset).limit(limit).all()]

@router.post("",status_code=201)
def create(payload:DraftInput,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db)
    t,body,data=render(db,payload)
    d=HRDocument(employee_id=payload.employee_id,template_id=t.id,title=t.name,status="Draft",version=1,created_by=p.user_id)
    db.add(d);db.flush()
    version(db,p,d,body,data,t);event(db,p,d,"CREATED")
    db.commit();db.refresh(d)
    return shape(d)

@router.get("/{id}")
def detail(id:int,request:Request,db:Session=Depends(get_db)):
    p,own=principal(request,db);d=get_doc(db,p,own,id)
    vq=db.query(HRDocumentVersion).options(defer(HRDocumentVersion.pdf_bytes)).filter_by(document_id=d.id)
    if p.role!="hr": vq=vq.filter_by(version=d.version)
    versions=vq.order_by(HRDocumentVersion.version.desc()).all()
    events=db.query(HRDocumentEvent).filter_by(document_id=d.id).order_by(HRDocumentEvent.id).all() if p.role=="hr" else []
    provenance={}
    if p.role=="hr":
        provenance={v.version_id:{"template_id":v.template_id,"template_version":v.template_version,"template_sha256":v.template_sha256} for v in db.query(HRDocumentProvenance).filter(HRDocumentProvenance.version_id.in_([v.id for v in versions])).all()}
    return {**shape(d),"versions":[{"version":v.version,"sha256":v.sha256,"created_at":v.created_at,**({"rendered_body":v.rendered_body,"template_provenance":provenance.get(v.id)} if p.role=="hr" else {})} for v in versions],"events":[{"action":e.action,"version":e.version,"reason":e.reason,"created_at":e.created_at} for e in events]}

@router.post("/{id}/revise")
def revise(id:int,payload:RevisionInput,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db);d=get_doc(db,p,None,id,True)
    if d.status!="Draft" or d.version!=payload.expected_version: raise HTTPException(409,"Only current drafts can be revised")
    if payload.employee_id!=d.employee_id: raise HTTPException(400,"Document employee cannot change")
    t,body,data=render(db,payload)
    d.template_id=t.id;d.title=t.name;d.version+=1;d.created_by=p.user_id
    version(db,p,d,body,data,t);event(db,p,d,"REVISED")
    db.commit();db.refresh(d)
    return shape(d)

@router.post("/{id}/issue")
def issue(id:int,payload:Decision,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db);d=get_doc(db,p,None,id,True)
    if d.status!="Draft" or d.version!=payload.expected_version: raise HTTPException(409,"Draft changed or already decided")
    if d.created_by==p.user_id: raise HTTPException(403,"A different HR reviewer must approve the draft")
    if not db.query(Employee).filter(Employee.id==d.employee_id,Employee.deleted_at.is_(None)).first(): raise HTTPException(409,"Employee unavailable")
    d.status="Issued";event(db,p,d,"ISSUED",payload.reason)
    db.commit();db.refresh(d)
    return shape(d)

@router.post("/{id}/revoke")
def revoke(id:int,payload:Decision,request:Request,db:Session=Depends(get_db)):
    p=hr(request,db);d=get_doc(db,p,None,id,True)
    if d.status!="Issued" or d.version!=payload.expected_version: raise HTTPException(409,"Only current issued documents can be revoked")
    d.status="Revoked";event(db,p,d,"REVOKED",payload.reason)
    db.commit();db.refresh(d)
    return shape(d)

@router.get("/{id}/pdf")
def download(id:int,request:Request,db:Session=Depends(get_db),version:int|None=Query(None,ge=1)):
    p,own=principal(request,db);d=get_doc(db,p,own,id,True)
    if d.status=="Revoked": raise HTTPException(409,"Document revoked")
    selected=version or d.version
    if p.role!="hr" and selected!=d.version: raise HTTPException(404,"Document unavailable")
    v=db.query(HRDocumentVersion).filter_by(document_id=d.id,version=selected).first()
    if not v: raise HTTPException(404,"Version unavailable")
    # Draft downloads are explicitly watermarked, never official issued bytes.
    data=v.pdf_bytes if d.status=="Issued" and selected==d.version else pdf("DRAFT / NOT ISSUED",v.rendered_body)
    if sha256(v.pdf_bytes).hexdigest()!=v.sha256: raise HTTPException(500,"Document integrity check failed")
    event(db,p,d,"DOWNLOADED")
    db.commit()
    return Response(data,media_type="application/pdf",headers={"Content-Disposition":f'attachment; filename="hr-document-{id}-v{selected}.pdf"',"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"})
