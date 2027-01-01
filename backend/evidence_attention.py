"""Bounded aggregate attention summaries; optional provider only at composition root.

No employee/key-result identifiers, dates, amounts, notes, counts or raw records
are passed to the provider. Only the existing categorical selection contract
sees nonempty category aliases. The application renders its own known labels
and exact local counts; a provider cannot suppress categories or alter facts.
"""
from evidence_inference import EvidenceFeature, select_evidence

# Keep the category order deterministic; urgent evidence is first.
_CATEGORIES = {
    "okr_health": {
        "invalid_target": ("missing", "Invalid or inconsistent official target"),
        "blocked_or_at_risk": ("blocked", "Reported blocker or risk / on hold"),
        "overdue": ("variance", "Past due below target"),
        "missing_check_in": ("missing", "Missing or stale check-in"),
        "missing_due_date": ("missing", "No due date recorded"),
        "reported_gap": ("reported_gap", "Reported and official progress differ"),
        "target_changed": ("target_changed", "Target changed since check-in"),
    },
    "payroll_audit": {
        "reconciliation": ("reconciliation", "Reconciliation findings"),
        "blocked": ("blocked", "Blocked or unknown records"),
        "missing": ("missing", "Missing reported amount"),
        "negative_amount": ("negative_amount", "Negative amount requiring review"),
        "other": ("observed", "Other review findings"),
    },
}


def attention_summary(purpose, counts, *, provider=None, approved=False):
    if not isinstance(purpose, str) or purpose not in _CATEGORIES or not isinstance(counts, dict):
        raise ValueError("Unsupported evidence summary")
    config = _CATEGORIES[purpose]
    if any(k not in config or type(v) is not int or v < 0 for k, v in counts.items()):
        raise ValueError("Invalid attention counts")
    active = [(key, signal, label, counts[key]) for key, (signal, label) in config.items() if counts.get(key, 0)]
    selection = select_evidence(purpose, tuple(EvidenceFeature(signal, True) for _, signal, _, _ in active),
                                provider=provider, approved=approved)
    return {"items": [{"category": active[i][0], "label": active[i][2], "count": active[i][3]} for i in selection.indices],
            "scope": "visible_page" if purpose == "okr_health" else "selected_run",
            "unit": "key_results" if purpose == "okr_health" else "findings",
            "mode": selection.mode, "inference_reason": selection.reason,
            "ai_enabled": selection.mode == "model_assisted_v1"}
