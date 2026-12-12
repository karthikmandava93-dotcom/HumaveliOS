import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

def test_synthetic_demo_workflow():
    with TemporaryDirectory() as tmp:
        from demo_seed import seed
        seed(Path(tmp) / "demo.db")
        from main import app
        from fastapi.testclient import TestClient
        from database import SessionLocal, engine
        from models import User, OnboardingTask
        from security import auth_rate_limiter
        auth_rate_limiter.reset()
        c = TestClient(app)
        password = os.environ["PEOPLEOS_ADMIN_PASSWORD"]
        assert c.get("/people-friction/impact").status_code == 401
        login = c.post("/auth/login", json={"email":"hr@example.com","password":password})
        assert login.status_code == 200
        headers = {"Authorization":"Bearer "+login.json()["access_token"]}
        radar = c.get("/people-friction",headers=headers)
        assert radar.status_code == 200, radar.text
        rows = radar.json()["findings"]
        assert {"onboarding_delay","recruitment_bottleneck","performance_followup"} <= {row["category"] for row in rows}
        task = next(row for row in rows if row["category"]=="onboarding_delay" and row["dependency_count"]==1)
        with SessionLocal() as db:
            tasks = db.query(OnboardingTask).all()
            other = next(t.id for t in tasks if t.id != task["source_record_id"])
        assert c.put("/people-friction/dependencies",headers=headers,json={"prerequisite_id":other,"dependent_id":task["source_record_id"]}).status_code==409
        assert c.put("/people-friction/dependencies",headers=headers,json={"prerequisite_id":task["source_record_id"],"dependent_id":other}).status_code==200
        action_url="/people-friction/actions/"+task["id"]
        assert c.put(action_url,headers=headers,json={"status":"in_progress","owner":"Demo HR coordinator"}).status_code==200
        assert c.put(action_url,headers=headers,json={"status":"resolved","owner":"Demo HR coordinator","notes":"Synthetic resolution"}).status_code==200
        centre=c.get("/people-friction/action-centre",headers=headers)
        assert centre.status_code==200
        assert all(row["id"]!=task["id"] for row in centre.json()["actions"])
        impact=c.get("/people-friction/impact",headers=headers)
        assert impact.status_code==200
        assert impact.json()["recent"]["resolutions"]>=1
        assert c.delete(f"/people-friction/dependencies/{task['source_record_id']}/{other}",headers=headers).status_code==200
        engine.dispose()
