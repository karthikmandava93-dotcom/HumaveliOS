import sys
from pathlib import Path
from datetime import date
from copy import deepcopy
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from hr_automation import build_action_centre

TODAY = date(2026, 12, 12)

def finding(id="goal:1", level="Critical", owner=None, due=None, status="open"):
    return {"id":id,"title":"Synthetic issue","category":"performance_followup","priority":{"level":level,"score":90},"action":{"status":status,"owner":owner,"due_date":due}}

@pytest.mark.parametrize("due,expected",[(None,"unscheduled"),("invalid","unscheduled"),("2026-12-11","overdue"),("2026-12-12","due_today"),("2026-12-15","due_soon"),("2026-12-16","scheduled")])
def test_deadline_boundaries(due,expected):
    assert build_action_centre([finding(due=due)],TODAY)["actions"][0]["deadline"] == expected

def test_escalation_and_resolved_exclusion():
    result = build_action_centre([finding("a"),finding("b",owner="HR",due="2026-12-11"),finding("c",level="High"),finding("d",status="resolved")],TODAY)
    assert result["summary"] == {"active":3,"unassigned":2,"overdue":1,"due_soon":0,"escalations":2}
    assert {row["id"] for row in result["actions"][:2]} == {"a","b"}
    assert all(row["id"] != "d" for row in result["actions"])

def test_briefing_requires_review_and_does_not_mutate():
    rows = [finding()]
    before = deepcopy(rows)
    result = build_action_centre(rows,TODAY)
    assert rows == before
    assert result["human_approval_required"] is True
    assert result["delivery"] == "in_app_on_request"
    assert len(result["briefing"]) == 4

def test_empty_queue():
    assert build_action_centre([],TODAY)["summary"] == dict(active=0,unassigned=0,overdue=0,due_soon=0,escalations=0)
