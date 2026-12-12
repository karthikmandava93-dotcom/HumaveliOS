"""Human-supervised action prioritization over authorized Radar findings."""
from datetime import date, timedelta

def build_action_centre(findings, today=None):
    today = today or date.today()
    rows = []
    for finding in findings:
        action = finding.get("action") or {}
        if action.get("status") == "resolved":
            continue
        due = None
        try:
            due = date.fromisoformat(action.get("due_date") or "")
        except (ValueError, TypeError):
            pass
        remaining = (due - today).days if due else None
        deadline = "unscheduled" if remaining is None else "overdue" if remaining < 0 else "due_today" if remaining == 0 else "due_soon" if remaining <= 3 else "scheduled"
        priority = finding.get("priority") or {}
        escalation = priority.get("level") == "Critical" and (not action.get("owner") or deadline == "overdue")
        rows.append({
            "id": finding["id"], "title": finding["title"], "category": finding["category"],
            "department": finding.get("department"), "priority": priority,
            "action": action, "intervention": finding.get("intervention"),
            "deadline": deadline, "days_remaining": remaining,
            "escalation_required": escalation,
            "escalation_reason": "Critical issue without an owner or past its action deadline" if escalation else None,
        })
    rows.sort(key=lambda row: (not row["escalation_required"], row["deadline"] != "overdue", -(row["priority"].get("score") or 0), row["id"]))
    summary = {
        "active": len(rows),
        "unassigned": sum(not row["action"].get("owner") for row in rows),
        "overdue": sum(row["deadline"] == "overdue" for row in rows),
        "due_soon": sum(row["deadline"] in {"due_today", "due_soon"} for row in rows),
        "escalations": sum(row["escalation_required"] for row in rows),
    }
    return {"as_of": today.isoformat(), "summary": summary, "actions": rows,
            "briefing": [
                f'{summary["active"]} active operational findings require monitoring.',
                f'{summary["unassigned"]} have no confirmed owner; {summary["overdue"]} are overdue.',
                f'{summary["due_soon"]} are due within three calendar days.',
                f'{summary["escalations"]} critical issues meet escalation review criteria.',
            ], "delivery": "in_app_on_request", "human_approval_required": True}
