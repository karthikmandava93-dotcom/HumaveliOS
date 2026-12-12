import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

os.environ['DATABASE_URL'] = 'sqlite:///:memory:'

from starlette.requests import Request
from security import get_client_ip, sanitize_audit_payload


def test_forwarded_header_cannot_override_asgi_client():
    request = Request({
        "type": "http",
        "headers": [(b"x-forwarded-for", b"203.0.113.99")],
        "client": ("192.0.2.10", 12345),
    })
    assert get_client_ip(request) == "192.0.2.10"


def test_nested_audit_secrets_are_redacted():
    assert sanitize_audit_payload({"nested": [{"api_key": "test-only", "status": "open"}]}) == {
        "nested": [{"api_key": "[REDACTED]", "status": "open"}]
    }
