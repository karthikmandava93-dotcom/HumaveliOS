import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
_tmp = TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{(Path(_tmp.name) / 'security.db').as_posix()}"

from starlette.requests import Request
from security import secure_auth_cookie, trusted_web_origins, unsafe_browser_origin_allowed
from release_preflight import main


def request(scheme, method="GET", headers=()):
    return Request({"type": "http", "scheme": scheme, "server": ("testserver", 443 if scheme=="https" else 80),
        "method": method, "path": "/", "headers": [(k.encode(),v.encode()) for k,v in headers]})


def test_cookie_security_behind_https_proxy(monkeypatch):
    monkeypatch.delenv("COOKIE_SECURE", raising=False)
    assert secure_auth_cookie(request("https"))
    assert not secure_auth_cookie(request("http"))
    monkeypatch.setenv("COOKIE_SECURE", "true")
    assert secure_auth_cookie(request("http"))
    monkeypatch.setenv("COOKIE_SECURE", "false")
    assert secure_auth_cookie(request("https"))


def test_preflight_requires_explicit_approved_postgres_target(monkeypatch, capsys):
    monkeypatch.delenv("HUMAVELIOS_PREFLIGHT_DATABASE_URL", raising=False)
    assert main() == 2
    monkeypatch.setenv("HUMAVELIOS_PREFLIGHT_DATABASE_URL", "sqlite:///do-not-open.db")
    assert main() == 2
    assert "do-not-open" not in capsys.readouterr().out


def test_exact_preview_origin_and_unsafe_browser_requests(monkeypatch):
    monkeypatch.setenv("HUMAVELIOS_EXTRA_WEB_ORIGINS", "https://approved-preview.vercel.app")
    origins = trusted_web_origins()
    assert "https://approved-preview.vercel.app" in origins
    assert "https://unrelated-preview.vercel.app" not in origins
    assert unsafe_browser_origin_allowed(request("https","POST",[("origin","https://www.humavelios.cv")]), origins)
    assert unsafe_browser_origin_allowed(request("https","POST",[("origin","https://approved-preview.vercel.app")]), origins)
    assert not unsafe_browser_origin_allowed(request("https","POST",[("origin","https://unrelated-preview.vercel.app")]), origins)
    assert not unsafe_browser_origin_allowed(request("https","POST",[("origin","null")]), origins)
    assert not unsafe_browser_origin_allowed(request("https","DELETE",[("sec-fetch-site","cross-site")]), origins)
    assert unsafe_browser_origin_allowed(request("https","POST"), origins)


def test_wildcard_preview_origin_rejected(monkeypatch):
    import pytest
    monkeypatch.setenv("HUMAVELIOS_EXTRA_WEB_ORIGINS", "https://*.vercel.app")
    with pytest.raises(ValueError):
        trusted_web_origins()
