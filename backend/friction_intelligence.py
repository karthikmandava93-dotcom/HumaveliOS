"""Operational issue scoring, not employee or candidate assessment."""
WEIGHTS = {"urgency": 30, "impact": 25, "dependency": 20, "ownership": 15, "recurrence": 10}
VERSION = "2.0"
PLAYBOOKS = {
    "onboarding_delay": ("Onboarding coordinator", ["Confirm the task deadline and blocker", "Coordinate with the assigned mentor", "Agree a completion date and verify completion"]),
    "recruitment_bottleneck": ("Recruitment coordinator", ["Verify the latest pipeline update", "Ask the recruiter or hiring manager for the next step", "Record the agreed follow-up; retain human hiring decisions"]),
    "performance_followup": ("Responsible manager", ["Verify the goal deadline and latest progress", "Discuss workflow blockers and resources", "Agree a follow-up date with the goal owner"]),
}

def calculate_priority(factors):
    known = {key: value for key, value in factors.items() if key in WEIGHTS and value is not None}
    if any(not isinstance(value, (int, float)) or not 0 <= value <= 100 for value in known.values()):
        raise ValueError("Factors must be between 0 and 100")
    weight = sum(WEIGHTS[key] for key in known)
    score = int(sum(WEIGHTS[key] * value for key, value in known.items()) / weight + 0.5) if weight else None
    level = ("Critical" if score >= 80 else "High" if score >= 60 else "Medium" if score >= 40 else "Low") if score is not None else "Unknown"
    return {"score": score, "level": level, "evidence_coverage": weight, "version": VERSION,
            "factors": [{"key": key, "weight": w, "value": known.get(key),
                         "contribution": round(w * known[key] / weight, 2) if key in known else None} for key, w in WEIGHTS.items()]}

def enrich_finding(finding, *, threshold, workflow_owner=None, overdue_days=0, dependency_count=None, history=None):
    category = finding["category"]
    owner = finding.get("action", {}).get("owner")
    delay = max(0, finding["elapsed_days"], overdue_days)
    urgency = min(100, round(50 * delay / max(1, threshold)))
    # Severity is a documented legacy rule, not an employee performance rating.
    impact = {"Critical": 100, "High": 65, "Needs Review": 35}.get(finding["severity"])
    history = history or []
    reopen_count = sum(1 for event in history if event.get("before_status") == "resolved" and event.get("status") in {"open", "in_progress"})
    factors = {"urgency": urgency, "impact": impact,
               "dependency": min(100, dependency_count * 25) if dependency_count is not None else None,
               "ownership": 0 if owner else 100, "recurrence": min(100, reopen_count * 25) if history else None}
    finding["activity"] = history
    finding["reopen_count"] = reopen_count
    finding["dependency_count"] = dependency_count
    finding["priority"] = calculate_priority(factors)
    finding["priority"]["explanations"] = {
        "urgency": "Recorded delay relative to the configured threshold.",
        "impact": "Existing workflow severity rule used as an impact proxy.",
        "ownership": "Whether a confirmed intervention owner exists.",
        "dependency": (f"{dependency_count} explicitly linked dependent tasks." if dependency_count is not None else "No verified dependency data."),
        "recurrence": (f"{reopen_count} recorded reopen transitions in available action history." if history else "No verified recurrence history."),
    }
    owner_role, steps = PLAYBOOKS[category]
    finding["intervention"] = {
        "steps": steps, "suggested_owner": owner or workflow_owner or None,
        "suggested_role": owner_role, "requires_approval": True,
        "target_business_days": 1 if finding["priority"]["level"] == "Critical" else 3,
    }
    return finding
