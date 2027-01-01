"""Provider-neutral read-only payroll snapshots. No submission or payment operations.

Native snapshots come from the existing calculation store. External adapters
normalize fetched, complete provider snapshots supplied by a trusted loader;
network authorization/tenant mapping are intentionally not enabled.
"""
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Literal, Protocol, Sequence, Mapping, Any

Status = Literal["calculated", "blocked", "excluded", "unknown"]
Basis = Literal["gross_minus_deductions", "provider_reported"]
ZERO = Decimal("0.00")


class ConnectorError(ValueError):
    pass


def money(value: object) -> Decimal | None:
    if value is None:
        return None
    if isinstance(value, bool):
        raise ConnectorError("Invalid money amount")
    try:
        amount = Decimal(str(value))
    except (ValueError, InvalidOperation):
        raise ConnectorError("Invalid money amount") from None
    if not amount.is_finite() or abs(amount) > Decimal("9999999999999.99") or amount != amount.quantize(Decimal(".01")):
        raise ConnectorError("Money must be finite and have whole minor units")
    return amount.quantize(Decimal(".01"))


def identity(value: object) -> str:
    if not isinstance(value, (str, int)) or isinstance(value, bool):
        raise ConnectorError("Missing stable provider identifier")
    value = str(value).strip()
    if not value or len(value) > 150:
        raise ConnectorError("Invalid stable provider identifier")
    return value


@dataclass(frozen=True)
class PayrollLine:
    code: str
    kind: Literal["earning", "deduction", "employer", "other"]
    amount: Decimal


@dataclass(frozen=True)
class PayrollPerson:
    employee_ref: str
    status: Status
    gross: Decimal | None
    deductions: Decimal | None
    employer: Decimal | None
    net: Decimal | None
    basis: Basis
    issue: str | None = None
    lines: tuple[PayrollLine, ...] = ()


@dataclass(frozen=True)
class PayrollSnapshot:
    provider: str
    run_ref: str
    currency: str
    period_start: date
    period_end: date
    status: str
    complete: bool
    employees: tuple[PayrollPerson, ...]
    comparable_group: str
    source_revision: str | None = None

    def __post_init__(self):
        if self.period_start > self.period_end:
            raise ConnectorError("Invalid payroll period")
        if self.currency not in {"INR", "USD", "CAD"}:
            raise ConnectorError("Unsupported or unknown currency")
        refs = [r.employee_ref for r in self.employees]
        if len(refs) != len(set(refs)):
            raise ConnectorError("Duplicate employee identifier within snapshot")


class PayrollConnector(Protocol):
    """Consumers receive only the canonical contract, regardless of provider."""
    provider: str
    def get_run(self, run_ref: str) -> PayrollSnapshot: ...


class SnapshotLoader(Protocol):
    def __call__(self, run_ref: str) -> Mapping[str, Any]: ...


class NativePayrollConnector:
    provider = "humavelios"

    def __init__(self, db):
        self.db = db

    def get_run(self, run_ref: str) -> PayrollSnapshot:
        from calendar import monthrange
        from models import PayrollRun, PayrollPeriod, PayrollEntry, PayrollEntryLine
        try:
            run_id = int(run_ref)
            if run_id <= 0 or str(run_id) != str(run_ref):
                raise ValueError
        except (ValueError, TypeError):
            raise ConnectorError("Run unavailable") from None
        row = self.db.get(PayrollRun, run_id)
        if not row:
            raise ConnectorError("Run unavailable")
        period = self.db.get(PayrollPeriod, row.period_id)
        if not period:
            raise ConnectorError("Run period unavailable")
        entries = self.db.query(PayrollEntry).filter_by(run_id=row.id).order_by(PayrollEntry.employee_id).all()
        lines = self.db.query(PayrollEntryLine).join(PayrollEntry, PayrollEntry.id == PayrollEntryLine.entry_id).filter(
            PayrollEntry.run_id == row.id).order_by(PayrollEntryLine.id).all()
        by_entry = {}
        names = {"Earning": "earning", "Deduction": "deduction", "EmployerContribution": "employer"}
        for line in lines:
            by_entry.setdefault(line.entry_id, []).append(PayrollLine(
                str(line.code), names.get(line.kind, "other"), money(line.amount)))
        return PayrollSnapshot(self.provider, str(row.id), period.currency, date(period.year, period.month, 1),
            date(period.year, period.month, monthrange(period.year, period.month)[1]), row.status, True,
            tuple(PayrollPerson(str(e.employee_id), "calculated" if e.status == "Calculated" else "blocked",
                money(e.gross), money(e.deductions), money(e.employer), money(e.net), "gross_minus_deductions",
                e.issue, tuple(by_entry.get(e.id, []))) for e in entries),
            f"native:{row.policy}", str(row.revision))


def external_envelope(raw, provider, run_ref):
    # Trusted loader must explicitly attest all pages were retrieved; no assumption.
    if not isinstance(raw, Mapping) or raw.get("complete") is not True:
        raise ConnectorError("Incomplete externally supplied payroll snapshot")
    if identity(raw.get("run_ref")) != identity(run_ref):
        raise ConnectorError("Snapshot run mismatch")
    try:
        start, end = date.fromisoformat(raw["period_start"]), date.fromisoformat(raw["period_end"])
    except (ValueError, TypeError, KeyError):
        raise ConnectorError("Missing or invalid provider period") from None
    currency = raw.get("currency")
    if currency not in {"INR", "USD", "CAD"}:
        raise ConnectorError("Unsupported or unknown currency")
    group = identity(raw.get("comparable_group"))
    # Caller-provided group identifies a verified pay schedule and normalization policy.
    return start, end, currency, f"{provider}:{group}"


class GustoSnapshotConnector:
    """Documented get-single-payroll employee_compensations payload.
    Gusto gross/net include provider-specific tax, tip and deduction semantics;
    no deductions total is fabricated from gross minus net.
    """
    provider = "gusto"
    def __init__(self, loader: SnapshotLoader):
        self.loader = loader

    def get_run(self, run_ref: str) -> PayrollSnapshot:
        raw = self.loader(run_ref)
        start, end, currency, group = external_envelope(raw, self.provider, run_ref)
        if currency != "USD":
            raise ConnectorError("Gusto adapter requires explicit USD currency")
        rows = raw.get("employee_compensations")
        if not isinstance(rows, list):
            raise ConnectorError("Missing Gusto employee compensations")
        employees = []
        for r in rows:
            if not isinstance(r, Mapping):
                raise ConnectorError("Invalid Gusto employee compensation")
            ref = identity(r.get("employee_uuid"))
            excluded = r.get("excluded")
            if not isinstance(excluded, bool):
                raise ConnectorError("Missing explicit Gusto exclusion flag")
            gross, net = money(r.get("gross_pay")), money(r.get("net_pay"))
            status = "excluded" if excluded else ("calculated" if gross is not None and net is not None else "unknown")
            employees.append(PayrollPerson(ref, status, gross if not excluded else None, None, None,
                                          net if not excluded else None, "provider_reported",
                                          "MISSING_PAY_TOTAL" if status == "unknown" else None))
        return PayrollSnapshot(self.provider, identity(run_ref), currency, start, end,
            identity(raw.get("status")), True, tuple(employees), group)


class ZohoPayrollSnapshotConnector:
    """Zoho pay-run employee detail payloads supplied as complete employee records.
    Gross/net and total_deductions are provider-reported, not assumed inclusive of taxes/reimbursements.
    """
    provider = "zoho_payroll"
    def __init__(self, loader: SnapshotLoader):
        self.loader = loader

    def get_run(self, run_ref: str) -> PayrollSnapshot:
        raw = self.loader(run_ref)
        start, end, currency, group = external_envelope(raw, self.provider, run_ref)
        rows = raw.get("employee_details")
        if not isinstance(rows, list):
            raise ConnectorError("Missing Zoho employee details")
        employees = []
        for response in rows:
            if not isinstance(response, Mapping) or response.get("code") != 0 or not isinstance(response.get("employee"), Mapping):
                raise ConnectorError("Unsuccessful Zoho employee detail")
            r = response["employee"]
            ref = identity(r.get("employee_id"))
            gross, net = money(r.get("gross_pay")), money(r.get("net_pay"))
            status = "calculated" if gross is not None and net is not None else "unknown"
            employees.append(PayrollPerson(ref, status, gross, money(r.get("total_deductions")), None, net,
                                          "provider_reported", "MISSING_PAY_TOTAL" if status == "unknown" else None))
        return PayrollSnapshot(self.provider, identity(run_ref), currency, start, end,
            identity(raw.get("status")), True, tuple(employees), group)


# Never instantiate a configured external loader from an untrusted API request.
def connector_for(provider: str, *, db=None, loader: SnapshotLoader | None = None) -> PayrollConnector:
    """Composition root only; an external adapter needs an explicitly trusted loader."""
    if provider == "humavelios" and db is not None and loader is None:
        return NativePayrollConnector(db)
    external = {"gusto": GustoSnapshotConnector, "zoho_payroll": ZohoPayrollSnapshotConnector}
    if provider in external and loader is not None and db is None:
        return external[provider](loader)
    raise ConnectorError("Payroll connector unavailable or not configured")


def native_connector(db) -> PayrollConnector:
    return connector_for("humavelios", db=db)


def amount_text(value: Decimal | None) -> str | None:
    return None if value is None else format(value, ".2f")
