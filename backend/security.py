from collections import defaultdict, deque
from datetime import datetime, timedelta
import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import time
from threading import RLock
from urllib.parse import urlsplit
from typing import Any

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from models import User, UserSession

AUTH_COOKIE_NAME = "humavelios_auth"
AUTH_TOKEN_TTL_SECONDS = int(os.getenv("PEOPLEOS_SESSION_TTL_SECONDS", "28800"))
ADMIN_SESSION_TTL_SECONDS = int(os.getenv("PEOPLEOS_ADMIN_SESSION_TTL_SECONDS", "14400"))
PBKDF2_ITERATIONS = 310_000

COMMON_BREACHED_PASSWORDS = {
    "password",
    "password123",
    "password123!",
    "admin123",
    "admin1234",
    "admin@123",
    "qwerty123",
    "qwerty1234",
    "12345678",
    "1234567890",
    "welcome123",
    "changeme123",
    "humavelios123",
}

SENSITIVE_KEY_MARKERS = (
    "password",
    "passwd",
    "secret",
    "token",
    "salt",
    "hash",
    "authorization",
    "cookie",
    "api_key",
    "apikey",
)


def hash_password(password: str, salt: bytes) -> str:
    derived = hashlib.pbkdf2_hmac(
        "sha256",
        password.encode("utf-8"),
        salt,
        PBKDF2_ITERATIONS,
        dklen=32,
    )
    return base64.urlsafe_b64encode(derived).decode("ascii")


def verify_password(password: str, stored_hash: str, stored_salt: str) -> bool:
    try:
        salt = base64.urlsafe_b64decode(stored_salt.encode("ascii"))
    except Exception:
        return False
    candidate = hash_password(password, salt)
    return hmac.compare_digest(candidate, stored_hash)


def validate_password_policy(password: str) -> None:
    if not password or len(password) < 10:
        raise HTTPException(
            status_code=400,
            detail="Password must be at least 10 characters long and include uppercase, lowercase, a digit, and a symbol",
        )
    if password.strip().lower() in COMMON_BREACHED_PASSWORDS:
        raise HTTPException(
            status_code=400,
            detail="This password is too common. Choose a stronger, unique password",
        )
    has_upper = bool(re.search(r"[A-Z]", password))
    has_lower = bool(re.search(r"[a-z]", password))
    has_digit = bool(re.search(r"\d", password))
    has_symbol = bool(re.search(r"[^A-Za-z0-9]", password))
    if not (has_upper and has_lower and has_digit and has_symbol):
        raise HTTPException(
            status_code=400,
            detail="Password must include at least one uppercase letter, one lowercase letter, one digit, and one symbol",
        )


def hash_session_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def get_client_ip(request: Request | None) -> str:
    if request is None:
        return "unknown"
    # Trust the ASGI server's configured proxy handling, not arbitrary request headers.
    if request.client and request.client.host:
        return str(request.client.host)[:64]
    return "unknown"


def get_user_agent(request: Request | None) -> str | None:
    if request is None:
        return None
    ua = request.headers.get("user-agent")
    return ua[:255] if ua else None


def create_user_session(db: Session, user: User, request: Request | None = None, *, commit: bool = True) -> tuple[str, UserSession, int]:
    raw_token = secrets.token_urlsafe(36)
    session_id = secrets.token_hex(16)
    ttl = ADMIN_SESSION_TTL_SECONDS if user.role == "admin" else AUTH_TOKEN_TTL_SECONDS
    now = datetime.utcnow()
    session = UserSession(
        session_id=session_id,
        user_id=user.id,
        token_hash=hash_session_token(raw_token),
        expires_at=now + timedelta(seconds=ttl),
        revoked_at=None,
        ip_address=get_client_ip(request),
        user_agent=get_user_agent(request),
        created_at=now,
        last_seen_at=now,
    )
    db.add(session)
    if commit:
        db.commit()
        db.refresh(session)
    else:
        db.flush()
    return raw_token, session, ttl


def verify_session_token(db: Session, raw_token: str, *, touch: bool = True) -> tuple[User, UserSession] | None:
    if not raw_token or len(raw_token) < 16:
        return None
    token_hash = hash_session_token(raw_token)
    now = datetime.utcnow()
    verified = (
        db.query(User, UserSession)
        .join(UserSession, UserSession.user_id == User.id)
        .filter(
            UserSession.token_hash == token_hash,
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > now,
            User.is_active == True,
            User.deleted_at.is_(None),
        )
        .first()
    )
    if not verified:
        return None
    user, session = verified
    # Activity is telemetry only: do not extend expiry or cache authorization.
    cutoff = now - timedelta(minutes=5)
    if touch and (session.last_seen_at is None or session.last_seen_at < cutoff):
        db.query(UserSession).filter(
            UserSession.id == session.id,
            UserSession.revoked_at.is_(None),
            UserSession.expires_at > now,
            (UserSession.last_seen_at.is_(None) | (UserSession.last_seen_at < cutoff)),
        ).update({UserSession.last_seen_at: now}, synchronize_session=False)
        db.commit()
    return user, session


def revoke_session_by_token(db: Session, raw_token: str) -> bool:
    if not raw_token:
        return False
    token_hash = hash_session_token(raw_token)
    session = (
        db.query(UserSession)
        .filter(UserSession.token_hash == token_hash, UserSession.revoked_at.is_(None))
        .first()
    )
    if not session:
        return False
    session.revoked_at = datetime.utcnow()
    db.commit()
    return True


def revoke_all_user_sessions(db: Session, user_id: int, *, commit: bool = True) -> int:
    now = datetime.utcnow()
    active_sessions = (
        db.query(UserSession)
        .filter(UserSession.user_id == user_id, UserSession.revoked_at.is_(None))
        .all()
    )
    for sess in active_sessions:
        sess.revoked_at = now
    user = db.query(User).filter(User.id == user_id).first()
    if user:
        user.token_version = (user.token_version or 1) + 1
    if commit:
        db.commit()
    return len(active_sessions)


def trusted_web_origins() -> list[str]:
    """Allow first-party domains and explicitly configured preview origins only."""
    origins = {
        "https://www.humavelios.cv", "https://humavelios.cv",
        "http://localhost:3000", "http://127.0.0.1:3000",
        "http://localhost:5173", "http://127.0.0.1:5173",
    }
    for raw in os.getenv("HUMAVELIOS_EXTRA_WEB_ORIGINS", "").split(","):
        origin = raw.strip()
        if not origin:
            continue
        parsed = urlsplit(origin)
        if (parsed.scheme != "https" or not parsed.hostname or parsed.username or parsed.password
                or parsed.path or parsed.query or parsed.fragment or "*" in origin
                or origin != f"https://{parsed.netloc}"):
            raise ValueError("HUMAVELIOS_EXTRA_WEB_ORIGINS must contain exact HTTPS origins")
        origins.add(origin)
    return sorted(origins)


def unsafe_browser_origin_allowed(request: Request, allowed_origins: list[str]) -> bool:
    if request.method in {"GET", "HEAD", "OPTIONS"}:
        return True
    origin = request.headers.get("origin")
    if origin is not None:
        return origin in allowed_origins
    return request.headers.get("sec-fetch-site", "").lower() != "cross-site"


def secure_auth_cookie(request: Request) -> bool:
    """HTTPS cookies always stay secure; deployment can force Secure behind a proxy."""
    return request.scope.get("scheme") == "https" or os.getenv("COOKIE_SECURE", "").strip().lower() in {"1", "true", "yes", "on"}


def extract_request_token(request: Request) -> str | None:
    authorization = request.headers.get("Authorization", "")
    if authorization.lower().startswith("bearer "):
        return authorization.split(" ", 1)[1].strip() or None
    cookie_token = request.cookies.get(AUTH_COOKIE_NAME)
    return cookie_token.strip() if cookie_token else None


def sanitize_audit_payload(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for k, v in value.items():
            key_lower = str(k).lower()
            if any(marker in key_lower for marker in SENSITIVE_KEY_MARKERS):
                cleaned[str(k)] = "[REDACTED]"
            else:
                cleaned[str(k)] = sanitize_audit_payload(v)
        return cleaned
    if isinstance(value, (list, tuple)):
        return [sanitize_audit_payload(item) for item in value]
    if isinstance(value, datetime):
        return value.isoformat()
    return value


def serialize_audit_json(value: Any) -> str | None:
    if value is None:
        return None
    return json.dumps(sanitize_audit_payload(value), default=str, separators=(",", ":"))


def parse_audit_json(raw: str | None) -> Any:
    if not raw:
        return None
    try:
        return json.loads(raw)
    except Exception:
        return None


class AuthRateLimiter:
    """Thread-safe, process-local sliding windows and failed-login lockouts."""

    def __init__(self, window_seconds: int = 900, max_ip_requests: int = 20,
                 max_failed_logins: int = 5, lockout_seconds: int = 900) -> None:
        self.window_seconds = window_seconds
        self.max_ip_requests = max_ip_requests
        self.max_failed_logins = max_failed_logins
        self.lockout_seconds = lockout_seconds
        self._ip_hits: dict[str, deque[float]] = defaultdict(deque)
        self._failed_logins: dict[str, deque[float]] = defaultdict(deque)
        self._lockouts: dict[str, float] = {}
        self._guard = RLock()
        self._next_cleanup = 0.0

    def reset(self) -> None:
        with self._guard:
            self._ip_hits.clear()
            self._failed_logins.clear()
            self._lockouts.clear()
            self._next_cleanup = 0.0

    def _prune(self, dq: deque[float], now: float, window: int) -> None:
        cutoff = now - window
        while dq and dq[0] < cutoff:
            dq.popleft()

    def _cleanup(self, now: float) -> None:
        if now < self._next_cleanup:
            return
        self._next_cleanup = now + 60
        for buckets in (self._ip_hits, self._failed_logins):
            for key, dq in list(buckets.items()):
                self._prune(dq, now, self.window_seconds)
                if not dq:
                    buckets.pop(key, None)
        for key, expiry in list(self._lockouts.items()):
            if expiry <= now:
                self._lockouts.pop(key, None)

    def check_ip_rate(self, ip: str, bucket: str) -> None:
        with self._guard:
            now = time.monotonic()
            self._cleanup(now)
            key = f"{bucket}:{ip}"
            dq = self._ip_hits[key]
            self._prune(dq, now, self.window_seconds)
            if len(dq) >= self.max_ip_requests:
                raise HTTPException(status_code=429, detail="Too many authentication requests. Please try again later.")
            dq.append(now)

    def check_login_lockout(self, ip: str, identifier: str) -> None:
        with self._guard:
            now = time.monotonic()
            self._cleanup(now)
            key = f"{ip}:{identifier.strip().lower()}"
            locked_until = self._lockouts.get(key, 0.0)
            if locked_until > now:
                raise HTTPException(status_code=429, detail="Account temporarily locked due to repeated failed sign-in attempts. Try again later.")
            self._lockouts.pop(key, None)

    def record_login_failure(self, ip: str, identifier: str) -> None:
        with self._guard:
            now = time.monotonic()
            self._cleanup(now)
            key = f"{ip}:{identifier.strip().lower()}"
            dq = self._failed_logins[key]
            self._prune(dq, now, self.window_seconds)
            dq.append(now)
            if len(dq) >= self.max_failed_logins:
                self._lockouts[key] = now + self.lockout_seconds
                self._failed_logins.pop(key, None)

    def clear_login_failures(self, ip: str, identifier: str) -> None:
        with self._guard:
            key = f"{ip}:{identifier.strip().lower()}"
            self._failed_logins.pop(key, None)
            self._lockouts.pop(key, None)


auth_rate_limiter = AuthRateLimiter()


SECURITY_HEADERS: dict[str, str] = {
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    "Cache-Control": "no-store",
}
