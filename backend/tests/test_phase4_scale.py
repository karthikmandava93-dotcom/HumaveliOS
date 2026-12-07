import os
import tempfile
from datetime import datetime
from pathlib import Path
import sys
import time

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_phase4_scale_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from database import Base, SessionLocal, engine  # noqa: E402
import models  # noqa: E401
from models import Employee  # noqa: E402


def test_4_01_bulk_5k_insert_and_indexed_query_latency():
    Base.metadata.create_all(bind=engine)
    joining_dt = datetime(2026, 1, 10)
    start = time.perf_counter()
    with SessionLocal() as db:
        batch = [
            Employee(
                employee_id=f"EMP-S-{i:05d}",
                full_name=f"Scale Employee {i}",
                email=f"emp.s.{i}@humavelios.cv",
                department="Engineering" if i % 3 == 0 else ("HR" if i % 3 == 1 else "Operations"),
                designation="Software Engineer",
                employment_type="Full-Time",
                date_of_joining=joining_dt,
                status="Active" if i % 4 != 0 else "Onboarding",
                location="Kolhapur",
            )
            for i in range(5000)
        ]
        db.bulk_save_objects(batch)
        db.commit()

    q_start = time.perf_counter()
    with SessionLocal() as db:
        active_eng = (
            db.query(Employee)
            .filter(
                Employee.department == "Engineering",
                Employee.status == "Active",
                Employee.deleted_at.is_(None),
            )
            .limit(50)
            .all()
        )
        assert len(active_eng) == 50
    elapsed_ms = (time.perf_counter() - q_start) * 1000
    total_s = time.perf_counter() - start
    assert elapsed_ms < 500, f"Query took too long: {elapsed_ms:.1f}ms"
    assert total_s < 20
