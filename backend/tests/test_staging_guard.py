import sys
from pathlib import Path
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from staging_integration import validate_target, STAGING_HOST

def test_staging_target_guard():
    base = f"postgresql://synthetic:fake@{STAGING_HOST}/humavelios_staging"
    assert validate_target(base+"?sslmode=require").host == STAGING_HOST
    for wrong in (base, base.replace(STAGING_HOST,"production.example.com")+"?sslmode=require",
                  base.replace("humavelios_staging","neondb")+"?sslmode=require",
                  base+"?sslmode=require&host=production.example.com",
                  base+"?sslmode=disable", base.replace(STAGING_HOST,STAGING_HOST.replace(".c-5","-pooler.c-5"))+"?sslmode=require"):
        with pytest.raises(ValueError):
            validate_target(wrong)


def test_diagnostic_excludes_exception_text_and_local_values():
    from staging_integration import safe_error_lines
    secret = "postgresql://user:synthetic-secret@example.com/db"
    try:
        raise AttributeError(secret)
    except AttributeError as exc:
        result = "\n".join(safe_error_lines(exc))
    assert "AttributeError" in result
    assert "test_staging_guard.py:" in result
    assert secret not in result
    assert "synthetic-secret" not in result
