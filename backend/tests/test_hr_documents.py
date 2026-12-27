"""Synthetic document lifecycle, scope and rollback tests; never a live database."""
import os
import sys
from pathlib import Path
from datetime import datetime
import base64
import pytest

def test_document_lifecycle(tmp_path):
    os.environ["DATABASE_URL"]="sqlite:///"+(tmp_path/"documents.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app,hash_password
    from database import SessionLocal
    from models import User,Employee,UserEmployeeLink,HRDocument,HRDocumentVersion,HRDocumentEvent,AuditLog
    from fastapi.testclient import TestClient
    from sqlalchemy import event
    from hashlib import sha256
    password="Synthetic!Documents9"
    salt=b"synthetic-doc-01"
    ids={}
    with SessionLocal() as db:
        for name,role in (("author","hr"),("reviewer","hr"),("owner","employee"),("other","employee"),("admin","admin"),("manager","manager")):
            u=User(email=f"doc-{name}@example.com",role=role,password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode(),is_active=True)
            e=Employee(employee_id=f"DOC-{name}",full_name=f"Synthetic {name}",email=u.email,department="Operations",designation="Analyst",employment_type="Full-Time",date_of_joining=datetime.utcnow())
            db.add_all([u,e]);db.flush();ids[name]=e.id;db.add(UserEmployeeLink(user_id=u.id,employee_id=e.id))
        db.commit()
    clients={}
    for name in ids:
        c=TestClient(app);res=c.post("/auth/login",json={"email":f"doc-{name}@example.com","password":password})
        assert res.status_code==200,res.text
        clients[name]=c
    a,b,o,x,admin,m=[clients[n] for n in ("author","reviewer","owner","other","admin","manager")]
    root="/hr-documents"
    template={"name":"Experience Certificate","body":"This certifies $employee_name worked with $organization.\n$additional_terms"}
    assert TestClient(app).get(root).status_code==401
    assert o.post(root+"/templates",json=template).status_code==403
    assert a.post(root+"/templates",json={**template,"body":"$employee_name $organization $password"}).status_code==422
    t=a.post(root+"/templates",json=template);assert t.status_code==201,t.text
    t2=a.post(root+"/templates",json={**template,"body":template["body"]+"\nRevised wording."});assert t2.status_code==201
    assert t2.json()["version"]==2
    payload={"employee_id":ids["owner"],"template_id":t.json()["id"],"organization":"Synthetic Company","additional_terms":"Approved terms"}
    assert o.post(root,json=payload).status_code==403
    d=a.post(root,json=payload);assert d.status_code==201,d.text
    path=root+"/"+str(d.json()["id"])
    assert o.get(path).status_code==404
    assert o.get(path+"/pdf").status_code==404
    assert o.get(root).json()==[]
    from io import BytesIO
    from pypdf import PdfReader
    draft_response=a.get(path+"/pdf")
    assert draft_response.status_code==200
    assert draft_response.content.startswith(b"%PDF-")
    draft_reader=PdfReader(BytesIO(draft_response.content))
    assert all("DRAFT / NOT ISSUED" in page.extract_text() for page in draft_reader.pages)
    assert "Synthetic owner" in draft_reader.pages[0].extract_text()
    assert a.post(path+"/issue",json={"expected_version":1,"reason":"Self approval"}).status_code==403
    assert a.post(path+"/revise",json={**payload,"employee_id":ids["other"],"expected_version":1}).status_code==400
    rev=a.post(path+"/revise",json={**payload,"template_id":t2.json()["id"],"expected_version":1})
    assert rev.status_code==200,rev.text
    assert rev.json()["version"]==2
    history=a.get(path).json()["versions"]
    assert [(v["version"],v["template_provenance"]["template_id"],v["template_provenance"]["template_version"]) for v in history]==[(2,t2.json()["id"],2),(1,t.json()["id"],1)]
    assert history[0]["template_provenance"]["template_sha256"]==sha256(t2.json()["body"].encode("utf-8")).hexdigest()
    assert history[1]["template_provenance"]["template_sha256"]==sha256(t.json()["body"].encode("utf-8")).hexdigest()
    assert b.post(path+"/issue",json={"expected_version":1,"reason":"Stale"}).status_code==409
    def fail(*args):raise RuntimeError("synthetic audit failure")
    event.listen(AuditLog,"before_insert",fail)
    try:
        with pytest.raises(RuntimeError,match="synthetic audit failure"):
            b.post(path+"/issue",json={"expected_version":2,"reason":"Reviewed"})
    finally:event.remove(AuditLog,"before_insert",fail)
    assert a.get(path).json()["status"]=="Draft"
    assert all(e["action"]!="ISSUED" for e in a.get(path).json()["events"])
    issued=b.post(path+"/issue",json={"expected_version":2,"reason":"Reviewed"})
    assert issued.status_code==200,issued.text
    for c in (x,admin,m):
        assert c.get(path).status_code==404
        assert c.get(path+"/pdf").status_code==404
    detail=o.get(path).json()
    assert len(detail["versions"])==1 and detail["versions"][0]["version"]==2
    assert "template_provenance" not in detail["versions"][0]
    assert "rendered_body" not in detail["versions"][0] and detail["events"]==[]
    assert o.get(path+"/pdf?version=1").status_code==404
    result=o.get(path+"/pdf")
    assert result.status_code==200 and result.content.startswith(b"%PDF-")
    assert "no-store" in result.headers["cache-control"]
    assert sha256(result.content).hexdigest()==detail["versions"][0]["sha256"]
    issued_reader=PdfReader(BytesIO(result.content))
    issued_text="\n".join(page.extract_text() for page in issued_reader.pages)
    assert "Experience Certificate" in issued_text
    assert "Synthetic owner" in issued_text
    assert "Synthetic Company" in issued_text
    assert "Revised wording." in issued_text
    assert "DRAFT / NOT ISSUED" not in issued_text
    assert a.post(path+"/revise",json={**payload,"expected_version":2}).status_code==409
    assert b.post(path+"/revoke",json={"expected_version":2,"reason":"Withdrawn"}).status_code==200
    assert o.get(path+"/pdf").status_code==404 and o.get(root).json()==[]
    assert a.get(path+"/pdf").status_code==409
    with SessionLocal() as db:
        assert db.query(HRDocumentVersion).count()==2
        assert db.query(HRDocument).count()==1
        assert db.query(HRDocumentEvent).filter_by(action="ISSUED").count()==1
        assert db.query(HRDocumentEvent).filter_by(action="REVOKED").count()==1


    # A pre-provenance revision cannot be attributed retroactively.
    from models import HRDocumentProvenance
    with SessionLocal() as db:
        old=db.query(HRDocumentVersion).filter_by(version=1).one()
        db.delete(db.get(HRDocumentProvenance,old.id));db.commit()
    assert a.get(path).json()["versions"][1]["template_provenance"] is None

    # Multi-page pagination and literal-text rendering independently parsed.
    from hr_documents_router import pdf
    long_body="\n".join(f"Section {n:03d}: Synthetic employee & company <terms>." for n in range(1,181))
    for title in ("DRAFT / NOT ISSUED","Experience Certificate"):
        reader=PdfReader(BytesIO(pdf(title,long_body)))
        assert len(reader.pages)>=3
        all_text="\n".join(page.extract_text() for page in reader.pages)
        for n in range(1,181):
            assert f"Section {n:03d}:" in all_text
        assert "& company <terms>" in all_text
        for index,page in enumerate(reader.pages,1):
            text=page.extract_text()
            assert f"Page {index}" in text
            assert ("DRAFT / NOT ISSUED" in text)==(title=="DRAFT / NOT ISSUED")
            assert abs(float(page.mediabox.width)-595.28)<1
            assert abs(float(page.mediabox.height)-841.89)<1


    # V27 document discovery applies filters to authorization before pagination.
    offer=a.post(root+"/templates",json={"name":"Offer Letter","body":"$employee_name at $organization"})
    assert offer.status_code==201,offer.text
    own_draft=a.post(root,json=payload)
    assert own_draft.status_code==201,own_draft.text
    own_issued=a.post(root,json={**payload,"template_id":offer.json()["id"]})
    assert own_issued.status_code==201,own_issued.text
    own_id=own_issued.json()["id"]
    assert b.post(root+"/"+str(own_id)+"/issue",json={"expected_version":1,"reason":"Reviewed"}).status_code==200
    other_issued=a.post(root,json={**payload,"employee_id":ids["other"],"template_id":offer.json()["id"]})
    assert other_issued.status_code==201,other_issued.text
    other_id=other_issued.json()["id"]
    assert b.post(root+"/"+str(other_id)+"/issue",json={"expected_version":1,"reason":"Reviewed"}).status_code==200
    assert [r["id"] for r in o.get(root,params={"kind":"Offer Letter","status":"Issued"}).json()]==[own_id]
    assert o.get(root,params={"kind":"Experience Certificate","status":"Draft"}).json()==[]
    assert o.get(root,params={"status":"Revoked"}).json()==[]
    assert o.get(root,params={"document_id":other_id}).json()==[]
    assert [r["id"] for r in x.get(root,params={"document_id":other_id}).json()]==[other_id]
    assert o.get(root,params={"employee_id":ids["other"]}).status_code==403
    assert [r["id"] for r in a.get(root,params={"employee_id":ids["owner"],"status":"Draft"}).json()]==[own_draft.json()["id"]]
    assert [r["id"] for r in a.get(root,params={"status":"Revoked"}).json()]==[d.json()["id"]]
    assert o.get(root,params={"document_id":0}).status_code==422
    assert o.get(root,params={"status":"unknown"}).status_code==422
    assert TestClient(app).get(root,params={"document_id":own_id}).status_code==401
    with SessionLocal() as db:
        original=db.get(HRDocument,own_id)
        for n in range(55):
            db.add(HRDocument(employee_id=ids["other"],template_id=t.json()["id"],title="Experience Certificate",status="Draft",version=1,created_by=original.created_by))
        db.commit()
    assert own_id not in [r["id"] for r in a.get(root).json()]
    assert [r["id"] for r in a.get(root,params={"document_id":own_id}).json()]==[own_id]
    assert [r["id"] for r in a.get(root,params={"kind":"Offer Letter","status":"Issued","offset":1,"limit":1}).json()]==[own_id]
