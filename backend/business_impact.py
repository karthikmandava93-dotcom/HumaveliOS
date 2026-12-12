"""Measured action analytics; never infer savings or employee performance."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from statistics import mean

def parse_time(value):
    try:
        dt = datetime.fromisoformat(value.replace("Z", "+00:00"))
        return dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except (AttributeError, TypeError, ValueError):
        return None

def build_impact(findings, now=None, days=30):
    now = now or datetime.now(timezone.utc)
    recent_start = now - timedelta(days=days)
    prior_start = recent_start - timedelta(days=days)
    periods = [{"transitions":0,"resolutions":0,"reopenings":0,"durations":[]}, {"transitions":0,"resolutions":0,"reopenings":0,"durations":[]}]
    departments = defaultdict(lambda: {"findings":0,"active":0,"resolved":0,"critical":0})
    recorded = 0
    for finding in findings:
        action = finding.get("action") or {}
        status = action.get("status","open")
        group = departments[finding.get("department") or "Unspecified"]
        group["findings"] += 1
        group["resolved" if status == "resolved" else "active"] += 1
        group["critical"] += int(status != "resolved" and (finding.get("priority") or {}).get("level") == "Critical")
        started = None
        events = sorted(((parse_time(event.get("at")), event) for event in finding.get("activity",[])), key=lambda pair: pair[0] or datetime.min.replace(tzinfo=timezone.utc))
        for at,event in events:
            if at is None or at > now:
                continue
            recorded += 1
            before, after = event.get("before_status"), event.get("status")
            idx = 1 if recent_start <= at else 0 if prior_start <= at else None
            if before == after:
                continue
            if idx is not None:
                periods[idx]["transitions"] += 1
            if after == "in_progress" and before != "in_progress" and started is None:
                started = at
            if before == "resolved" and after in {"open","in_progress"}:
                started = at if after == "in_progress" else None
                if idx is not None:
                    periods[idx]["reopenings"] += 1
            if after == "resolved" and before != "resolved":
                if idx is not None:
                    periods[idx]["resolutions"] += 1
                    if started is not None:
                        periods[idx]["durations"].append((at-started).total_seconds()/3600)
                started = None
    def format_period(p,start,end):
        durations = p["durations"]
        return {"start":start.isoformat(),"end":end.isoformat(),"transitions":p["transitions"],"resolutions":p["resolutions"],"reopenings":p["reopenings"],"mean_action_hours":round(mean(durations),2) if durations else None,"duration_samples":len(durations)}
    resolved = sum(row["resolved"] for row in departments.values())
    return {"generated_at":now.isoformat(),"cohort":"current_detected_findings_only","measured":{"findings":len(findings),"active":len(findings)-resolved,"marked_resolved":resolved,"recorded_events":recorded,"resolution_share":round(100*resolved/len(findings),1) if findings else None},"previous":format_period(periods[0],prior_start,recent_start),"recent":format_period(periods[1],recent_start,now),"departments":[{"department":key,**row} for key,row in sorted(departments.items())],"limitations":["Only currently detected findings and their recorded action history are included; issues no longer detected are absent.","Marked resolved means an action status, not independently verified business recovery.","Period comparisons are descriptive, not causal before/after evidence.","Action duration uses recorded in-progress to resolved transitions; missing start dates are excluded.","No measured time savings or financial ROI is available."]}
