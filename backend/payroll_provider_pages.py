"""Trusted read-only provider page assembly; no network or credentials.

Provider-specific API clients must attest an immutable run revision and explicit
counts after checking upstream metadata. This is a contract for authorized
sandbox clients, not an API endpoint or an assertion of live provider support.
"""
from dataclasses import dataclass
from datetime import datetime, timezone, date
from typing import Sequence, Mapping
from payroll_connectors import ConnectorError, MAX_EXTERNAL_SNAPSHOT_EMPLOYEES, identity


@dataclass(frozen=True)
class RunManifest:
    provider: str
    tenant_ref: str
    run_ref: str
    revision: str
    currency: str
    period_start: date
    period_end: date
    status: str
    comparable_group: str
    employee_count: int
    page_count: int
    captured_at: datetime


@dataclass(frozen=True)
class ProviderPage:
    """Receipt from trusted client after verifying upstream tenant/run/revision."""
    tenant_ref: str
    run_ref: str
    revision: str
    number: int
    page_count: int
    employee_count: int
    rows: tuple


def assemble_provider_pages(manifest: RunManifest, pages: Sequence[ProviderPage], *, approved=False):
    """Fail closed on incomplete, mixed, repeated, oversize or mutable snapshots."""
    if approved is not True:
        raise ConnectorError("Provider page collection is not approved")
    if not isinstance(manifest, RunManifest) or manifest.provider not in ("gusto", "zoho_payroll"):
        raise ConnectorError("Invalid provider manifest")
    for field in ("tenant_ref", "run_ref", "revision", "status", "comparable_group"):
        if type(getattr(manifest, field)) is not str or identity(getattr(manifest, field)) != getattr(manifest, field):
            raise ConnectorError("Invalid manifest identity")
    if (type(manifest.employee_count) is not int or not 0 <= manifest.employee_count <= MAX_EXTERNAL_SNAPSHOT_EMPLOYEES
            or type(manifest.page_count) is not int or not 1 <= manifest.page_count <= max(1, manifest.employee_count)
            or type(manifest.period_start) is not date or type(manifest.period_end) is not date
            or manifest.period_start > manifest.period_end
            or type(manifest.captured_at) is not datetime or manifest.captured_at.utcoffset() is None
            or manifest.currency not in ("INR", "USD", "CAD")
            or (manifest.provider == "gusto" and manifest.currency != "USD")):
        raise ConnectorError("Invalid manifest metadata")
    if type(pages) not in (tuple, list) or len(pages) != manifest.page_count:
        raise ConnectorError("Incomplete provider pages")
    rows, seen = [], set()
    for number, page in enumerate(pages, 1):
        if (not isinstance(page, ProviderPage) or type(page.number) is not int or page.number != number
                or page.tenant_ref != manifest.tenant_ref or page.run_ref != manifest.run_ref
                or page.revision != manifest.revision or type(page.page_count) is not int
                or page.page_count != manifest.page_count or type(page.employee_count) is not int
                or page.employee_count != manifest.employee_count or type(page.rows) is not tuple
                or len(page.rows) > 100 or (not page.rows and manifest.employee_count != 0)
                or len(rows) + len(page.rows) > manifest.employee_count):
            raise ConnectorError("Inconsistent provider page receipt")
        for row in page.rows:
            if not isinstance(row, Mapping):
                raise ConnectorError("Invalid provider page row")
            if manifest.provider == "gusto":
                ref = identity(row.get("employee_uuid"))
                if type(row.get("excluded")) is not bool:
                    raise ConnectorError("Missing exclusion flag")
                minimal = {k: row.get(k) for k in ("employee_uuid", "excluded", "gross_pay", "net_pay")}
                minimal["employee_uuid"] = ref
            else:
                # Explicit detail responses only, not list summaries where
                # total_earnings cannot safely be substituted for gross_pay.
                if type(row.get("code")) is not int or row["code"] != 0 or not isinstance(row.get("employee"), Mapping):
                    raise ConnectorError("Invalid employee detail")
                detail = row["employee"]
                ref = identity(detail.get("employee_id"))
                minimal = {"code": 0, "employee": {k: detail.get(k) for k in (
                    "employee_id", "gross_pay", "net_pay", "total_deductions")}}
                minimal["employee"]["employee_id"] = ref
            if ref in seen:
                raise ConnectorError("Duplicate provider employee")
            seen.add(ref)
            rows.append(minimal)
    if len(rows) != manifest.employee_count:
        raise ConnectorError("Incomplete employee count")
    return {"complete": True, "provider": manifest.provider, "tenant_ref": manifest.tenant_ref,
            "run_ref": manifest.run_ref, "period_start": manifest.period_start.isoformat(),
            "period_end": manifest.period_end.isoformat(), "status": manifest.status,
            "currency": manifest.currency, "comparable_group": manifest.comparable_group,
            "captured_at": manifest.captured_at.astimezone(timezone.utc).isoformat(),
            "expected_employee_count": manifest.employee_count,
            "pages_expected": manifest.page_count, "pages_retrieved": len(pages),
            ("employee_compensations" if manifest.provider == "gusto" else "employee_details"): rows}
