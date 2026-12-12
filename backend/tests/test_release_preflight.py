import os
import sys
from pathlib import Path
from tempfile import TemporaryDirectory

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
_tmp = TemporaryDirectory()
os.environ["DATABASE_URL"] = f"sqlite:///{(Path(_tmp.name) / 'security.db').as_posix()}"

from starlette.requests import Request
from security import secure_auth_cookie
from release_preflight import main


def request(scheme):
    return Request({"type": "http", "scheme": scheme, "method": "GET", "path": "/", "headers": []})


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
