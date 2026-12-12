from datetime import date
import os
from pathlib import Path
import sys
import tempfile
from types import SimpleNamespace
from urllib.parse import parse_qs, urlparse

from fastapi import HTTPException
import pytest

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_profiles_test.db"
_TMP_UPLOADS = Path(tempfile.gettempdir()) / "humavelios_profiles_uploads"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin.prof@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"
os.environ["PEOPLEOS_JWT_SECRET"] = "test-secret-for-profiles-and-photos"
os.environ["UPLOAD_DIR"] = str(_TMP_UPLOADS)

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from database import SessionLocal  # noqa: E402
import main  # noqa: E402
from models import Employee, User  # noqa: E402


VALID_PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
VALID_JPG = b"\xff\xd8\xff\xe0" + b"\x00" * 32
VALID_WEBP = b"RIFF\x24\x00\x00\x00WEBP" + b"\x00" * 32


def make_request(user_row: User | None = None, headers: dict[str, str] | None = None):
    state = SimpleNamespace()
    if user_row is not None:
        state.user = {"sub": str(user_row.id), "email": user_row.email, "role": user_row.role}
    return SimpleNamespace(state=state, headers=headers or {})


class MockUploadFile:
    def __init__(self, data: bytes, filename: str, content_type: str):
        self._data = data
        self.filename = filename
        self.content_type = content_type

    async def read(self, size: int = -1) -> bytes:
        return self._data[:size] if size >= 0 else self._data


def make_upload(data: bytes, filename: str, content_type: str) -> MockUploadFile:
    return MockUploadFile(data=data, filename=filename, content_type=content_type)


def run_async(coro):
    try:
        coro.send(None)
    except StopIteration as stop:
        return stop.value
    raise RuntimeError("Coroutine unexpectedly yielded")


def seed_roles_and_employees():
    with SessionLocal() as db:
        admin = db.query(User).filter(User.email == "admin.prof@humavelios.cv").first()
        assert admin is not None

        hr_req = make_request(admin)
        hr_user_res = main.create_user(
            main.UserCreateRequest(
                email="hr.prof@humavelios.cv",
                password="Str0ng#HrPass2026",
                role="hr",
            ),
            hr_req,
            db,
        )
        hr_user = db.query(User).filter(User.id == hr_user_res["id"]).first()

        emp1 = main.create_employee(
            main.EmployeeCreate(
                employee_id="EMP-P101",
                full_name="Aarav Nair",
                email="aarav.prof@humavelios.cv",
                department="Engineering",
                designation="Platform Engineer",
                employment_type="Full-Time",
                date_of_joining=date(2026, 1, 15),
                status="Active",
            ),
            make_request(hr_user),
            db,
        )
        emp2 = main.create_employee(
            main.EmployeeCreate(
                employee_id="EMP-P102",
                full_name="Meera Joshi",
                email="meera.prof@humavelios.cv",
                department="Design",
                designation="Product Designer",
                employment_type="Full-Time",
                date_of_joining=date(2026, 2, 1),
                status="Active",
            ),
            make_request(hr_user),
            db,
        )

        u1_res = main.create_user(
            main.UserCreateRequest(
                email="aarav.prof@humavelios.cv",
                password="Str0ng#EmpPass2026",
                role="employee",
                employee_id=emp1.id,
            ),
            hr_req,
            db,
        )
        u2_res = main.create_user(
            main.UserCreateRequest(
                email="meera.prof@humavelios.cv",
                password="Str0ng#EmpPass2026",
                role="employee",
                employee_id=emp2.id,
            ),
            hr_req,
            db,
        )
        return admin.id, hr_user.id, u1_res["id"], u2_res["id"], emp1.id, emp2.id


def test_profile_and_photo_lifecycle_for_all_roles():
    admin_id, hr_id, emp1_uid, emp2_uid, emp1_pk, emp2_pk = seed_roles_and_employees()

    with SessionLocal() as db:
        admin = db.query(User).filter(User.id == admin_id).first()
        hr = db.query(User).filter(User.id == hr_id).first()
        emp1_u = db.query(User).filter(User.id == emp1_uid).first()
        emp2_u = db.query(User).filter(User.id == emp2_uid).first()

        # 1. Default fallback when no photo uploaded
        init_emp1 = main.get_my_profile(make_request(emp1_u), db)
        assert init_emp1["photo_url"] is None
        assert init_emp1["full_name"] == "Aarav Nair"
        assert init_emp1["employee_id"] == "EMP-P101"

        # 2. Invalid file type and >5MB rejected
        with pytest.raises(HTTPException) as bad_mime:
            run_async(
                main.upload_my_profile_photo(
                    make_request(emp1_u),
                    file=make_upload(b"%PDF-1.4\n", "doc.pdf", "application/pdf"),
                    db=db,
                )
            )
        assert bad_mime.value.status_code == 400

        with pytest.raises(HTTPException) as bad_magic:
            run_async(
                main.upload_my_profile_photo(
                    make_request(emp1_u),
                    file=make_upload(b"not-actually-an-image-bytes", "fake.png", "image/png"),
                    db=db,
                )
            )
        assert bad_magic.value.status_code == 400

        oversized = VALID_PNG + (b"\x00" * (5 * 1024 * 1024 + 10))
        with pytest.raises(HTTPException) as too_big:
            run_async(
                main.upload_my_profile_photo(
                    make_request(emp1_u),
                    file=make_upload(oversized, "huge.png", "image/png"),
                    db=db,
                )
            )
        assert too_big.value.status_code == 400

        # 3. Employee, HR, and Admin can upload, replace, and persist photos (JPG, PNG, WEBP)
        for actor, blob, fname, ctype in [
            (admin, VALID_PNG, "admin.png", "image/png"),
            (hr, VALID_JPG, "hr.jpg", "image/jpeg"),
            (emp1_u, VALID_WEBP, "emp1.webp", "image/webp"),
        ]:
            res = run_async(
                main.upload_my_profile_photo(
                    make_request(actor),
                    file=make_upload(blob, fname, ctype),
                    db=db,
                )
            )
            assert res["photo_url"] is not None
            parsed = urlparse(res["photo_url"])
            key = Path(parsed.path).name
            sig = parse_qs(parsed.query)["sig"][0]
            assert (_TMP_UPLOADS / key).is_file()

            # Authorized access succeeds with valid sig
            photo_resp = main.get_profile_photo(key, make_request(), sig=sig)
            assert photo_resp.status_code == 200

            # Unauthorized access fails with 401
            with pytest.raises(HTTPException) as unauth:
                main.get_profile_photo(key, make_request(), sig="bad-sig")
            assert unauth.value.status_code == 401

        # Replace employee photo removes previous file on disk
        old_emp1_url = main.get_my_profile(make_request(emp1_u), db)["photo_url"]
        old_emp1_key = Path(urlparse(old_emp1_url).path).name
        replaced = run_async(
            main.upload_my_profile_photo(
                make_request(emp1_u),
                file=make_upload(VALID_PNG, "emp1_v2.png", "image/png"),
                db=db,
            )
        )
        new_emp1_key = Path(urlparse(replaced["photo_url"]).path).name
        assert new_emp1_key != old_emp1_key
        assert not (_TMP_UPLOADS / old_emp1_key).exists()
        assert (_TMP_UPLOADS / new_emp1_key).is_file()

        # 4. Global avatar integration across employee directory, users list, auth_me, and audit logs
        emp_list = main.search_employees(
            make_request(hr),
            search=None,
            department=None,
            status=None,
            location=None,
            employment_type=None,
            is_active=None,
            db=db,
        )
        emp1_row = next(e for e in emp_list if e.id == emp1_pk)
        assert emp1_row.photo_url == replaced["photo_url"]

        users_list = main.list_users(make_request(admin), db=db)
        hr_row = next(u for u in users_list if u["id"] == hr.id)
        assert hr_row["photo_url"] is not None

        me_payload = main.auth_me(make_request(emp1_u), db=db)
        assert me_payload["photo_url"] == replaced["photo_url"]

        audit_rows = main.get_audit_logs(
            make_request(admin),
            skip=0,
            limit=50,
            action=None,
            module=None,
            search=None,
            db=db,
        )
        assert any(r.actor_photo_url == replaced["photo_url"] for r in audit_rows)

        # Health & readiness endpoints
        assert main.health()["status"] == "healthy"
        ready = main.health_ready(db=db)
        assert ready["status"] == "ready"
        assert ready["database"] == "connected"

        # 5. Role-based profile editing permissions
        emp_edit = main.update_my_profile(
            main.UserProfileUpdate(
                phone="+91 98765 00001",
                location="Bengaluru",
                bio="Building resilient cloud infrastructure.",
                skills="Python, Kubernetes, PostgreSQL",
            ),
            make_request(emp1_u),
            db,
        )
        assert emp_edit["phone"] == "+91 98765 00001"
        assert emp_edit["bio"] == "Building resilient cloud infrastructure."

        # Employee cannot edit restricted HR fields or another employee's profile
        with pytest.raises(HTTPException) as emp_restricted:
            main.update_my_profile(
                main.UserProfileUpdate(designation="VP Engineering"),
                make_request(emp1_u),
                db,
            )
        assert emp_restricted.value.status_code == 403

        with pytest.raises(HTTPException) as emp_other_view:
            main.get_employee_profile_view(emp2_pk, make_request(emp1_u), db)
        assert emp_other_view.value.status_code == 403

        with pytest.raises(HTTPException) as emp_other_edit:
            main.update_employee_profile_by_hr(
                emp2_pk,
                main.UserProfileUpdate(bio="Unauthorized edit"),
                make_request(emp1_u),
                db,
            )
        assert emp_other_edit.value.status_code == 403

        # HR can view & update employee profile
        hr_emp2 = main.update_employee_profile_by_hr(
            emp2_pk,
            main.UserProfileUpdate(designation="Senior Product Designer", bio="Design systems lead"),
            make_request(hr),
            db,
        )
        assert hr_emp2["designation"] == "Senior Product Designer"
        assert hr_emp2["bio"] == "Design systems lead"

        # 6. Remove photo clears DB & disk
        removed = main.delete_my_profile_photo(make_request(emp1_u), db)
        assert removed["photo_url"] is None
        assert not (_TMP_UPLOADS / new_emp1_key).exists()

        # Re-check persistence with a fresh DB session
        with SessionLocal() as fresh_db:
            fresh_emp1 = fresh_db.query(User).filter(User.id == emp1_uid).first()
            fresh_hr = fresh_db.query(User).filter(User.id == hr_id).first()
            assert main.get_my_profile(make_request(fresh_emp1), fresh_db)["bio"] == "Building resilient cloud infrastructure."
            assert main.get_my_profile(make_request(fresh_hr), fresh_db)["photo_url"] is not None
