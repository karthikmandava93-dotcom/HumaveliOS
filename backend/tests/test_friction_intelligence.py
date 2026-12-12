import sys
from pathlib import Path
import pytest
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from friction_intelligence import WEIGHTS, calculate_priority, enrich_finding

@pytest.mark.parametrize("value,level", [(0,"Low"),(39,"Low"),(40,"Medium"),(59,"Medium"),(60,"High"),(79,"High"),(80,"Critical"),(100,"Critical")])
def test_boundaries(value, level):
    result = calculate_priority({key:value for key in WEIGHTS})
    assert result["score"] == value
    assert result["level"] == level
    assert result["evidence_coverage"] == 100

def test_weighted_example():
    assert calculate_priority(dict(urgency=90,impact=80,dependency=70,ownership=100,recurrence=60))["score"] == 82

def test_missing_evidence():
    result = calculate_priority({"urgency":80,"impact":60,"dependency":None})
    assert result["score"] == 71
    assert result["evidence_coverage"] == 55
    assert next(f for f in result["factors"] if f["key"] == "dependency")["value"] is None
    assert calculate_priority({})["score"] is None

@pytest.mark.parametrize("value", [-1,101,float("nan"),"80"])
def test_invalid_factors(value):
    with pytest.raises(ValueError):
        calculate_priority({"urgency":value})

@pytest.mark.parametrize("category", ["onboarding_delay","recruitment_bottleneck","performance_followup"])
def test_intervention(category):
    finding = {"category":category,"elapsed_days":14,"severity":"Critical","action":{"owner":None}}
    result = enrich_finding(finding,threshold=7,workflow_owner="Coordinator")
    assert result["priority"]["score"] == 100
    assert result["priority"]["evidence_coverage"] == 70
    assert result["intervention"]["suggested_owner"] == "Coordinator"
    assert result["intervention"]["requires_approval"] is True
    assert len(result["intervention"]["steps"]) == 3
    assert result["action"]["owner"] is None

def test_overdue_goal_urgency_and_existing_owner():
    result = enrich_finding({"category":"performance_followup","elapsed_days":1,"severity":"High","action":{"owner":"Confirmed owner"}},threshold=30,overdue_days=60)
    assert result["priority"]["factors"][0]["value"] == 100
    assert result["intervention"]["suggested_owner"] == "Confirmed owner"
    assert result["priority"]["factors"][3]["value"] == 0


def test_recorded_reopening_and_explicit_dependency():
    finding = {"category":"onboarding_delay","elapsed_days":14,"severity":"Critical","action":{"owner":None}}
    history = [{"before_status":"open","status":"resolved"},{"before_status":"resolved","status":"open"}]
    result = enrich_finding(finding,threshold=7,dependency_count=2,history=history)
    assert result["reopen_count"] == 1
    assert result["dependency_count"] == 2
    assert result["priority"]["evidence_coverage"] == 100
    assert result["priority"]["factors"][2]["value"] == 50
    assert result["priority"]["factors"][4]["value"] == 25
    assert result["activity"] == history

def test_unverified_dependencies_and_recurrence_stay_unknown():
    result = enrich_finding({"category":"performance_followup","elapsed_days":10,"severity":"High","action":{}},threshold=30)
    assert result["priority"]["factors"][2]["value"] is None
    assert result["priority"]["factors"][4]["value"] is None
    assert result["dependency_count"] is None
    assert result["activity"] == []
