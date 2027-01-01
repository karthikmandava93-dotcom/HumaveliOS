"""Deterministic, explainable payroll evidence layer; no statutory advice."""
from decimal import Decimal
from collections import Counter, defaultdict
from evidence_attention import attention_summary
from payroll_connectors import PayrollSnapshot, PayrollPerson, ZERO, amount_text, ConnectorError


def total_people(rows):
    fields=("gross","deductions","employer","net")
    totals={k:ZERO for k in fields}
    coverage={k:0 for k in fields}
    for row in rows:
        if row.status!="calculated":
            continue
        for field in fields:
            value=getattr(row,field)
            if value is not None:
                totals[field]+=value
                coverage[field]+=1
    return {k:amount_text(totals[k]) if coverage[k] else None for k in fields}, coverage


def line_totals(row):
    totals = defaultdict(lambda: ZERO)
    for line in row.lines:
        totals[line.kind] += line.amount
    return totals


def audit_run(snapshot: PayrollSnapshot):
    if not snapshot.complete:
        raise ConnectorError("Complete snapshot required for audit")
    findings = []
    counts = Counter(r.status for r in snapshot.employees)
    metrics, coverage = total_people(snapshot.employees)
    for row in snapshot.employees:
        if row.status in ("blocked", "unknown"):
            findings.append({"employee_ref":row.employee_ref,"code":"PAYROLL_REVIEW_REQUIRED","severity":"review",
                             "detail":row.issue or "Missing or blocked calculation"})
            continue
        if row.status == "excluded":
            continue
        for field in ("gross", "net"):
            val = getattr(row, field)
            if val is None:
                findings.append({"employee_ref":row.employee_ref,"code":"MISSING_"+field.upper(),"severity":"review",
                                 "detail":"Provider did not supply this amount"})
            elif val < ZERO:
                findings.append({"employee_ref":row.employee_ref,"code":"NEGATIVE_"+field.upper(),"severity":"review",
                                 "detail":"Negative reported amount requires contextual review"})
        if row.basis == "gross_minus_deductions":
            if None not in (row.gross, row.deductions, row.net) and row.gross-row.deductions != row.net:
                findings.append({"employee_ref":row.employee_ref,"code":"NET_RECONCILIATION","severity":"critical",
                                 "detail":"Gross less deductions does not equal recorded net"})
            amounts = line_totals(row)
            for kind, field in (("earning","gross"),("deduction","deductions"),("employer","employer")):
                if getattr(row,field) is not None and amounts[kind] != getattr(row,field):
                    findings.append({"employee_ref":row.employee_ref,"code":"LINE_TOTAL_"+field.upper(),"severity":"critical",
                                     "detail":"Recorded component lines do not sum to the recorded total"})
    groups=Counter()
    for finding in findings:
        code=finding["code"]
        category=("reconciliation" if code=="NET_RECONCILIATION" or code.startswith("LINE_TOTAL_")
                  else "blocked" if code=="PAYROLL_REVIEW_REQUIRED"
                  else "missing" if code.startswith("MISSING_")
                  else "negative_amount" if code.startswith("NEGATIVE_")
                  else "other")
        groups[category]+=1
    return {"attention":attention_summary("payroll_audit",dict(groups)), "run_ref":snapshot.run_ref,"provider":snapshot.provider,"currency":snapshot.currency,
            "period_start":snapshot.period_start.isoformat(),"period_end":snapshot.period_end.isoformat(),
            "status":snapshot.status,"complete":snapshot.complete,"counts":dict(counts),
            "totals":metrics,"amount_coverage":coverage,
            "coverage_complete":{k: v > 0 and v == counts["calculated"] and not counts["blocked"] and not counts["unknown"] for k,v in coverage.items()},
            "provenance":snapshot.provenance.public() if snapshot.provenance else None,"candidate_count":len(snapshot.employees),
            "reconciliation_basis":"native exact line and net reconciliation" if all(
                r.basis=="gross_minus_deductions" for r in snapshot.employees) and snapshot.provider=="humavelios"
                else "provider-reported amounts; full component/net reconciliation not asserted",
            "findings":findings,"finding_count":len(findings),"mode":"rules_v1",
            "limitations":["Totals include only calculated rows with a supplied amount; review coverage and blocked/excluded records.",
                           "Flags are review signals, not statutory validation, payment confirmation, or fraud determinations."]}


def compare_runs(current: PayrollSnapshot, previous: PayrollSnapshot, *, percent=Decimal("10"), absolute=Decimal("1000")):
    if not current.complete or not previous.complete:
        raise ConnectorError("Complete snapshots required for variance comparison")
    if current.run_ref == previous.run_ref:
        raise ConnectorError("Select a different run")
    if any(not isinstance(v, Decimal) or not v.is_finite() or v < ZERO or v > limit
           for v,limit in ((percent,Decimal("1000")),(absolute,Decimal("10000000")))):
        raise ConnectorError("Invalid variance threshold")
    if (current.provenance is None) != (previous.provenance is None):
        raise ConnectorError("Snapshot provenance differs")
    if current.provenance and (current.provenance.tenant_ref, current.provenance.normalization_version) != (
            previous.provenance.tenant_ref, previous.provenance.normalization_version):
        raise ConnectorError("Snapshot provenance differs")
    if (current.provider,current.currency,current.comparable_group) != (previous.provider,previous.currency,previous.comparable_group):
        raise ConnectorError("Runs are not comparable: provider, currency or calculation policy differs")
    same = (current.period_start,current.period_end)==(previous.period_start,previous.period_end)
    if same:
        if current.run_ref==previous.run_ref:
            raise ConnectorError("Select a different run")
        if current.source_revision is None or previous.source_revision is None:
            raise ConnectorError("Same-period comparison requires explicit revisions")
        try:
            current_revision, previous_revision = int(current.source_revision), int(previous.source_revision)
        except ValueError:
            raise ConnectorError("Revision ordering unavailable") from None
        if previous_revision < 1 or current_revision <= previous_revision:
            raise ConnectorError("Select an earlier revision")
    elif previous.period_end >= current.period_start:
        raise ConnectorError("Select an earlier non-overlapping period")
    p = {r.employee_ref:r for r in previous.employees}
    c = {r.employee_ref:r for r in current.employees}
    added = sorted(c.keys()-p.keys())
    removed = sorted(p.keys()-c.keys())
    changes=[]
    matched_count=0
    matched_delta=ZERO
    for ref in sorted(c.keys()&p.keys()):
        a,b=c[ref],p[ref]
        if a.status!="calculated" or b.status!="calculated" or a.net is None or b.net is None:
            changes.append({"employee_ref":ref,"status":"not_comparable","reason":"Calculated net unavailable in one or both snapshots"})
            continue
        delta=a.net-b.net
        matched_count+=1
        matched_delta+=delta
        pct=None if b.net==ZERO else (delta/abs(b.net))*Decimal(100)
        flag=abs(delta)>=absolute and (pct is None or abs(pct)>=percent)
        components=[]
        for field in ("gross","deductions","employer"):
            av,bv=getattr(a,field),getattr(b,field)
            if av is not None and bv is not None and av!=bv:
                components.append({"component":field,"change":amount_text(av-bv)})
        if a.basis=="gross_minus_deductions" and b.basis==a.basis and a.lines and b.lines:
            def by_code(row):
                result=defaultdict(lambda:ZERO)
                for l in row.lines:result[(l.kind,l.code)]+=l.amount
                return result
            al,bl=by_code(a),by_code(b)
            for k in sorted(al.keys()|bl.keys()):
                amount=al[k]-bl[k]
                if amount!=ZERO:
                    components.append({"component":k[0]+":"+k[1],"change":amount_text(amount)})
        if delta or components:
            changes.append({"employee_ref":ref,"status":"review" if flag else "changed","net_change":amount_text(delta),
                            "net_change_pct":None if pct is None else format(pct.quantize(Decimal(".1")),".1f"),
                            "evidence":components,"reason":"Observed amount differences; business cause requires review"})
    now,now_cov=total_people(current.employees)
    then,then_cov=total_people(previous.employees)
    delta_totals={k: amount_text(Decimal(now[k])-Decimal(then[k])) if now[k] is not None and then[k] is not None else None for k in now}
    return {"comparison":"same_period_revision" if same else "earlier_period","compare_run_ref":previous.run_ref,
            "currency":current.currency,"net_review_threshold":{"percent":str(percent),"absolute":amount_text(absolute)},
            "new_employee_refs":added,"missing_employee_refs":removed,"total_changes":delta_totals,
            "matched_net_change":amount_text(matched_delta) if matched_count else None,
            "matched_net_count":matched_count,
            "period_gap_days":0 if same else (current.period_start-previous.period_end).days-1,
            "current_coverage":now_cov,"previous_coverage":then_cov,
            "changes":changes,"review_count":sum(r["status"]=="review" for r in changes),
            "limitations":["Comparison is between explicitly selected snapshots; coverage, period lengths and employee composition may differ.",
                           "Amount changes are observed evidence, not inferred causes. Thresholds are configurable review signals."]}
