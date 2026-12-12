import sys
from pathlib import Path
from datetime import datetime, timezone
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from business_impact import build_impact
NOW = datetime(2026,12,12,tzinfo=timezone.utc)
def event(at,before,after):
    return {"at":at,"before_status":before,"status":after}
def finding(status="open",activity=None,department="Operations"):
    return {"action":{"status":status},"activity":activity or [],"department":department,"priority":{"level":"Critical"}}
def test_empty_cohort():
    result=build_impact([],NOW)
    assert result["measured"]["resolution_share"] is None
    assert result["recent"]["mean_action_hours"] is None
def test_recorded_duration():
    result=build_impact([finding("resolved",[event("2026-12-01T00:00:00Z","open","in_progress"),event("2026-12-02T00:00:00Z","in_progress","resolved")])],NOW)
    assert result["recent"]["mean_action_hours"]==24
    assert result["recent"]["duration_samples"]==1
    assert result["measured"]["marked_resolved"]==1
def test_missing_start_excluded():
    result=build_impact([finding("resolved",[event("2026-12-02T00:00:00Z","open","resolved")])],NOW)
    assert result["recent"]["resolutions"]==1
    assert result["recent"]["mean_action_hours"] is None
def test_period_boundary_not_double_counted():
    result=build_impact([finding(activity=[event("2026-12-05T00:00:00Z","open","in_progress")])],NOW,days=7)
    assert result["previous"]["transitions"]==0
    assert result["recent"]["transitions"]==1
def test_reopen_and_invalid_events():
    result=build_impact([finding(activity=[event("bad","open","resolved"),event("2026-12-01T00:00:00Z","resolved","open"),event("2027-01-01T00:00:00Z","open","resolved")])],NOW)
    assert result["recent"]["reopenings"]==1
    assert result["recent"]["resolutions"]==0
    assert result["measured"]["recorded_events"]==1
def test_department_aggregation():
    result=build_impact([finding(),finding("resolved"),finding(department=None)],NOW)
    assert result["measured"]["active"]==2
    assert result["departments"][0]=={"department":"Operations","findings":2,"active":1,"resolved":1,"critical":1}
    assert result["cohort"]=="current_detected_findings_only"
