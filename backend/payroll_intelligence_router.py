"""Read-only payroll intelligence; existing payroll grants remain authoritative."""
from decimal import Decimal
from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session
from database import get_db
from models import PayrollRun, PayrollPeriod
from payroll_router import identity, capabilities, private
from read_snapshot import begin_consistent_read
from security import extract_request_token, verify_session_token
from payroll_connectors import ConnectorError, native_connector
from payroll_intelligence import audit_run, compare_runs
from payroll_question import payroll_intent

router = APIRouter(prefix="/payroll/intelligence", tags=["Payroll intelligence"])


def auth(request, response, db):
    private(response)
    begin_consistent_read(db)
    verified = verify_session_token(db, extract_request_token(request), touch=False)
    if not verified:
        raise HTTPException(401, "Session no longer valid")
    user = identity(request, db)
    if verified[0].id != user.id or user.role != request.state.user.get("role"):
        raise HTTPException(403, "Access changed; sign in again")
    if not {"period.read", "compensation.read", "audit.read"}.issubset(capabilities(db, user)):
        raise HTTPException(403, "Payroll capability required")
    return user


def snapshots(db, run_id, compare_id=None):
    connector = native_connector(db)
    try:
        current = connector.get_run(str(run_id))
        previous = connector.get_run(str(compare_id)) if compare_id else None
        return current, previous
    except ConnectorError:
        raise HTTPException(404, "Payroll run unavailable") from None


def comparison(current, previous, percent, absolute):
    if previous:
        try:
            return compare_runs(current, previous, percent=percent, absolute=absolute)
        except ConnectorError as exc:
            raise HTTPException(422, str(exc)) from None
    return None


@router.get("/runs")
def runs(request: Request, response: Response, offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100),
         db: Session = Depends(get_db)):
    auth(request, response, db)
    rows = db.query(PayrollRun, PayrollPeriod).join(PayrollPeriod, PayrollPeriod.id == PayrollRun.period_id).order_by(
        PayrollPeriod.year.desc(), PayrollPeriod.month.desc(), PayrollRun.revision.desc()).offset(offset).limit(limit+1).all()
    return {"items":[{"id":r.id,"year":p.year,"month":p.month,"revision":r.revision,"status":r.status,"currency":p.currency}
                     for r,p in rows[:limit]],"has_more":len(rows)>limit,
            "provider":"humavelios","external_connectors":"offline_contracts_only","ai_enabled":False}


@router.get("/runs/{run_id}/audit")
def audit(run_id: int, request: Request, response: Response, compare_run_id: int | None = Query(None, gt=0),
          percent: Decimal = Query(Decimal("10"), ge=0, le=1000),
          absolute: Decimal = Query(Decimal("1000"), ge=0, le=10000000, decimal_places=2),
          offset: int = Query(0, ge=0), limit: int = Query(50, ge=1, le=100), db: Session = Depends(get_db)):
    auth(request, response, db)
    current, previous = snapshots(db, run_id, compare_run_id)
    report = audit_run(current)
    changes = comparison(current, previous, percent, absolute)
    findings = report.pop("findings")
    report["findings"] = findings[offset:offset+limit]
    report["findings_has_more"] = len(findings)>offset+limit
    if changes:
        rows=changes.pop("changes")
        changes["changes"]=rows[offset:offset+limit]
        changes["changes_count"]=len(rows)
        changes["changes_has_more"]=len(rows)>offset+limit
        # Bounded display; the full counts are separate from samples.
        for field in ("new_employee_refs","missing_employee_refs"):
            vals=changes[field]
            changes[field+"_count"]=len(vals)
            changes[field]=vals[:100]
    return {"audit":report,"variance":changes,"offset":offset,"limit":limit,"mode":"rules_v1","ai_enabled":False}


class PayrollQuestion(BaseModel):
    model_config=ConfigDict(extra="forbid")
    run_id: int = Field(gt=0, strict=True)
    compare_run_id: int | None = Field(None, gt=0, strict=True)
    question: str = Field(min_length=1,max_length=300)
    percent: Decimal = Field(Decimal("10"), ge=0, le=1000)
    absolute: Decimal = Field(Decimal("1000"), ge=0, le=10000000, decimal_places=2)


@router.post("/query")
def answer(payload: PayrollQuestion, request: Request, response: Response, db: Session = Depends(get_db)):
    auth(request,response,db)
    intent=payroll_intent(payload.question)
    if intent=="unsupported":
        return {"answer":"Supported questions cover calculated payroll totals, candidate counts, blocked or excluded rows, reconciliation findings, and selected-run variances. No payroll evidence was queried.",
                "source":None,"intent":intent,"mode":"rules_v1","ai_enabled":False}
    current,previous=snapshots(db,payload.run_id,payload.compare_run_id if intent=="variance" else None)
    report=audit_run(current)
    currency=report["currency"]
    source={"run_ref":report["run_ref"],"period_start":report["period_start"],"period_end":report["period_end"],
            "source_revision":current.source_revision,"captured_at":report["provenance"]["captured_at"] if report["provenance"] else None,
            "currency":currency}
    # Allowlisted aggregate intents only. No SQL generation, free-form record search,
    # external AI call, inference of statutory amounts, or employee-level disclosure.
    if intent=="variance":
        result=comparison(current,previous,payload.percent,payload.absolute)
        if not result:
            text="Select an earlier comparable payroll run to explain recorded changes."
        else:
            value=result["total_changes"]["net"]
            text=(f"Recorded snapshot net-pay change: {currency} {value}. " if value is not None else "Net-pay change is unavailable. ")+(
                  f"Matched calculated net change: {currency} {result['matched_net_change']} across {result['matched_net_count']} records. " if result["matched_net_change"] is not None else "No matched calculated net amounts. ")+(
                  f"{result['review_count']} matched employees meet the selected variance review threshold; "
                  f"{len(result['new_employee_refs'])} appear only in the current snapshot and {len(result['missing_employee_refs'])} only in the earlier snapshot. Review coverage and recorded component changes; business causes are not inferred.")
            source["compare_run_ref"]=result["compare_run_ref"]
            source["compare_source_revision"]=previous.source_revision
    elif intent=="audit":
        text=(f"{report['counts'].get('blocked',0)} blocked rows, {report['counts'].get('unknown',0)} unknown rows, "
              f"{report['counts'].get('excluded',0)} excluded rows and {report['finding_count']} review findings. "
              "Findings may overlap on the same employee. These are review signals, not payment or statutory conclusions.")
    elif intent in {"net","gross","deductions","employer","totals","gross_net"}:
        fields=["gross","deductions","employer","net"] if intent=="totals" else (["gross","net"] if intent=="gross_net" else [intent])
        text="; ".join(f"{f.capitalize()}: {currency} {report['totals'][f]} ({report['amount_coverage'][f]} calculated rows)" if report["totals"][f] is not None else f"{f.capitalize()}: unavailable" for f in fields)+". Totals include supplied amounts from calculated rows only; blocked, unknown or missing amounts may make coverage partial. They do not confirm payment."
    elif intent=="count":
        text=f"{report['candidate_count']} candidate rows; {report['counts'].get('calculated',0)} calculated. Candidate rows are not necessarily paid employees."
    else:
        text="Supported questions cover calculated payroll totals, candidate counts, blocked or excluded rows, reconciliation findings, and selected-run variances."
    return {"answer":text,"source":source,"intent":intent,"mode":"rules_v1","ai_enabled":False}
