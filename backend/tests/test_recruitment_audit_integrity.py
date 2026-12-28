"""Synthetic candidate lifecycle; an unavailable audit trail must not permit mutations."""
import base64
import os
import sys
from pathlib import Path


def test_recruitment_audit_rollbacks(tmp_path):
    os.environ["DATABASE_URL"] = "sqlite:///" + (tmp_path / "candidate_audit.db").as_posix()
    for key in ("PEOPLEOS_ADMIN_EMAIL","PEOPLEOS_ADMIN_PASSWORD","PEOPLEOS_MFA_TOTP_SECRET"):
        os.environ.pop(key,None)
    sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
    from main import app, hash_password
    from database import SessionLocal
    from models import AuditLog, User, Candidate
    from sqlalchemy import event
    from fastapi.testclient import TestClient
    salt = b"synthetic-recruitment"
    password = "Synthetic!Candidate9"
    with SessionLocal() as db:
        db.add(User(email="synthetic-audit-hr@example.com",role="hr",is_active=True,
                    password_hash=hash_password(password,salt),password_salt=base64.urlsafe_b64encode(salt).decode()))
        db.commit()
    client = TestClient(app,raise_server_exceptions=False)
    assert client.post("/auth/login",json={"email":"synthetic-audit-hr@example.com","password":password}).status_code == 200
    payload = {"candidate_id":"SYN-AUDIT-001","full_name":"Synthetic applicant","email":"synthetic-applicant@example.com",
               "role":"Analyst","department":"Test","source":"Direct","stage":"Applied","applied_date":"2020-01-01"}
    bulk = {**payload,"candidate_id":"SYN-AUDIT-002","email":"synthetic-bulk@example.com"}
    def failure(*args):
        if args[-1].module == "Recruitment":
            raise RuntimeError("synthetic audit insert error")
    def reject(method,path,body=None):
        event.listen(AuditLog,"before_insert",failure)
        try:
            kwargs = {"json":body} if body is not None else {}
            response = client.request(method,path,**kwargs)
            assert response.status_code == 500, response.text
        finally:
            event.remove(AuditLog,"before_insert",failure)
    reject("POST","/candidates",payload)
    assert client.get("/candidates").json() == []
    reject("POST","/candidates/import",[bulk])
    assert client.get("/candidates").json() == []
    created = client.post("/candidates",json=payload)
    assert created.status_code == 201, created.text
    cid = created.json()["id"]
    url = f"/candidates/{cid}"
    reject("PUT",url,{**payload,"full_name":"Uncommitted synthetic edit"})
    reject("PATCH",url+"/stage?stage=Screening")
    reject("DELETE",url)
    active = client.get("/candidates").json()
    assert len(active) == 1 and active[0]["full_name"] == payload["full_name"] and active[0]["stage"] == "Applied"
    assert client.delete(url).status_code == 200
    reject("POST",url+"/restore")
    assert client.get("/candidates").json() == []
    assert len(client.get("/candidates?archived=true").json()) == 1
    assert client.post(url+"/restore").status_code == 200
    imported = client.post("/candidates/import",json=[bulk])
    assert imported.status_code == 200 and imported.json()["imported"] == 1
    with SessionLocal() as db:
        assert db.query(Candidate).count() == 2
        logs = db.query(AuditLog).filter(AuditLog.module=="Recruitment").all()
        assert {log.action for log in logs} == {"CANDIDATE_CREATED","CANDIDATE_ARCHIVED","CANDIDATE_RESTORED","CANDIDATES_IMPORTED"}
        assert len(logs) == 4
        assert all(payload["full_name"] not in (log.details or "") for log in logs)
