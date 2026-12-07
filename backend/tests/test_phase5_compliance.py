import base64
import hashlib
import hmac
import os
import struct
import tempfile
from pathlib import Path
import sys
import time

_TMP_DB = Path(tempfile.gettempdir()) / "humavelios_phase5_sec_test.db"
if _TMP_DB.exists():
    _TMP_DB.unlink()

os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DB.as_posix()}"
os.environ["PEOPLEOS_ADMIN_EMAIL"] = "admin@humavelios.cv"
os.environ["PEOPLEOS_ADMIN_PASSWORD"] = "Adm1n#StrongPass2026"

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from fastapi.testclient import TestClient  # noqa: E402
from main import app  # noqa: E402
from rbac_engine import verify_totp_code  # noqa: E402
from security import auth_rate_limiter  # noqa: E402


def _totp_now(secret_b32: str) -> str:
    padded = secret_b32.strip().replace(" ", "").upper()
    padded += "=" * (-len(padded) % 8)
    key = base64.b32decode(padded, casefold=True)
    counter = int(time.time()) // 30
    msg = struct.pack(">Q", counter)
    digest = hmac.new(key, msg, hashlib.sha1).digest()
    off = digest[-1] & 0x0F
    val = struct.unpack(">I", digest[off : off + 4])[0] & 0x7FFFFFFF
    return f"{val % 1_000_000:06d}"


def test_5_01_totp_verification_and_mfa_enforcement_when_enabled(monkeypatch):
    auth_rate_limiter.reset()
    secret = "JBSWY3DPEHPK3PXP"
    code = _totp_now(secret)
    assert verify_totp_code(secret, code) is True
    assert verify_totp_code(secret, "000000") is False

    monkeypatch.setenv("PEOPLEOS_MFA_TOTP_SECRET", secret)
    c = TestClient(app)
    # Missing MFA code fails with generic error
    r_no_mfa = c.post(
        "/auth/login",
        json={"identifier": "admin@humavelios.cv", "password": "Adm1n#StrongPass2026", "portal": "admin"},
    )
    assert r_no_mfa.status_code == 401

    # Valid TOTP code succeeds
    r_ok = c.post(
        "/auth/login",
        json={
            "identifier": "admin@humavelios.cv",
            "password": "Adm1n#StrongPass2026",
            "portal": "admin",
            "mfa_code": _totp_now(secret),
        },
    )
    assert r_ok.status_code == 200
