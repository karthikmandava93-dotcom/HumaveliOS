"""Quarter-bounded, citation-grounded review evidence synthesis."""
from collections import Counter, defaultdict
from evidence_inference import EvidenceFeature, select_evidence


def review_synthesis(snapshot):
    """No external model is configured; selection contract is offline-ready only."""
    checks=snapshot["check_ins"];feedback=snapshot["submitted_feedback"]
    lines=[f"Review period {snapshot['period_start']} to {snapshot['period_end']}.",
           f"{len(feedback)} of {snapshot['assigned_reviewers']} assigned feedback responses submitted; "
           f"{snapshot['check_ins_total']} check-ins recorded during the evidence period."]
    if snapshot["check_ins_truncated"]:
        lines.append("Coverage limit: only the newest 100 check-ins are available in this evidence snapshot; earlier observations may be omitted.")
    groups=defaultdict(list)
    for x in checks:groups[x["key_result_id"]].append(x)
    items=[];features=[]
    # The persisted query is newest-first (timestamp and ID), so preserve that order.
    counts=Counter()
    for key,rows in groups.items():
        newer,older=rows[0],rows[-1]
        refs=f"[{newer['source']}]"
        line=(f"{refs} Key result {key} on {newer['date']}: official {newer['official_actual']} / target {newer['target']}; "
              f"reported {newer['reported_actual']}; reported confidence {newer['confidence']}.")
        signal="observed"
        if len(rows)>1:
            if newer["target"]!=older["target"]:
                signal="target_changed"
                line+=f" [{older['source']}] Earlier target {older['target']} versus latest {newer['target']}; no like-for-like percentage trend asserted."
            else:
                change=newer["official_actual"]-older["official_actual"]
                signal="increase" if change>0 else "decrease" if change<0 else "stable"
                line+=f" [{older['source']}] Official actual changed from {older['official_actual']} to {newer['official_actual']} across the captured observations (same target; change {change:+d})."
        counts[signal]+=1
        gaps=[x for x in rows if x["reported_actual"]!=x["official_actual"]]
        if gaps:
            line+=f" {len(gaps)} captured reported/official discrepancies; latest such observation [{gaps[0]['source']}]."
        blockers=[x for x in rows if x["confidence"]=="Blocked" or x["blocker"]]
        if blockers:
            line+=f" {len(blockers)} captured blocker observations; most recent [{blockers[0]['source']}]."
        needs_review=bool(gaps or blockers or signal=="target_changed")
        features.append(EvidenceFeature("blocked" if blockers else "reported_gap" if gaps else signal,needs_review))
        items.append(line)
    selection=select_evidence("review_evidence",tuple(features))
    if checks:
        lines.append(f"Captured evidence spans {len(groups)} distinct key results. "
                     f"Observed endpoint comparisons: {counts['increase']} increases, {counts['decrease']} decreases, "
                     f"{counts['stable']} unchanged, {counts['target_changed']} target changes and {counts['observed']} single observations. "
                     "These are recorded changes, not performance ratings.")
        lines.extend(items[i] for i in selection.indices)
        if len(items)>len(selection.indices):
            lines.append(f"Showing {len(selection.indices)} of {len(items)} key result evidence groups; all captured check-ins are in the source panel.")
    else:
        lines.append("No OKR check-in evidence captured in the configured period.")
    if feedback:
        relationships=Counter(x["relationship"] for x in feedback)
        lines.append("Feedback coverage: "+", ".join(f"{k}: {v}" for k,v in sorted(relationships.items()))+".")
        for key,label in (("strengths","Strength observations"),("growth","Growth observations"),("evidence","Specific examples")):
            refs=[f"[{x['source']}]" for x in feedback if isinstance(x.get(key),str) and x[key].strip()]
            lines.append(f"{label}: {len(refs)} submitted responses with this field populated. " + (" ".join(refs) if refs else "No source recorded."))
        lines.append("Read the confidential source responses to interpret themes, reconcile disagreements and write a privacy-reviewed summary. Raw reviewer narratives are intentionally not copied into this draft.")
    else:
        lines.append("No submitted review feedback; do not infer performance conclusions.")
    lines.append("Human review required. This source-cited draft records observations, not a performance rating, recommendation or causal determination.")
    return {"text":"\n".join(lines),"mode":selection.mode,"inference_reason":selection.reason,
            "key_result_groups":len(groups),"selected_key_result_groups":len(selection.indices)}
