from dataclasses import replace
from datetime import date, datetime, timezone
from decimal import Decimal
import pytest
from payroll_connectors import ConnectorError, connector_for
from payroll_provider_pages import RunManifest, ProviderPage, assemble_provider_pages


def fixture(provider="gusto"):
    manifest = RunManifest(provider, "tenant-a", "run-a", "immutable-1",
                           "USD" if provider == "gusto" else "INR",
                           date(2026, 12, 1), date(2026, 12, 31), "processed", "monthly", 2, 2,
                           datetime(2027, 1, 1, tzinfo=timezone.utc))
    def row(i):
        if provider == "gusto":
            return {"employee_uuid": f"e{i}", "excluded": False, "gross_pay": "100.00",
                    "net_pay": "90.00", "name": "not retained"}
        return {"code": 0, "employee": {"employee_id": f"e{i}", "gross_pay":"100.00",
                "net_pay": "90.00", "total_deductions":"10.00", "name":"not retained"}}
    pages = tuple(ProviderPage("tenant-a", "run-a", "immutable-1", i, 2, 2, (row(i),)) for i in (1, 2))
    return manifest, pages


@pytest.mark.parametrize("provider", ["gusto", "zoho_payroll"])
def test_complete_pages_normalize_through_neutral_connector(provider):
    manifest, pages = fixture(provider)
    with pytest.raises(ConnectorError):
        assemble_provider_pages(manifest, pages, approved=1)
    envelope = assemble_provider_pages(manifest, pages, approved=True)
    assert "not retained" not in repr(envelope)
    snapshot = connector_for(provider, loader=lambda _: envelope).get_run("run-a")
    assert snapshot.complete and len(snapshot.employees) == 2
    assert snapshot.employees[0].gross == Decimal("100.00")
    assert snapshot.provenance.pages_retrieved == 2


def test_incomplete_mixed_and_duplicate_receipts_fail_closed():
    manifest, pages = fixture()
    malformed = [pages[:1], pages[::-1], (pages[0], replace(pages[1], tenant_ref="other")),
                 (pages[0], replace(pages[1], revision="different")),
                 (pages[0], replace(pages[1], employee_count=3)),
                 (pages[0], replace(pages[1], rows=pages[0].rows)),
                 (pages[0], replace(pages[1], rows=()))]
    for group in malformed:
        with pytest.raises(ConnectorError):
            assemble_provider_pages(manifest, group, approved=True)
    with pytest.raises(ConnectorError):
        assemble_provider_pages(replace(manifest, employee_count=5001), pages, approved=True)


def test_zoho_list_total_is_not_invented_gross():
    manifest, pages = fixture("zoho_payroll")
    row = {"code": 0, "employee": {"employee_id":"e2", "total_earnings":"100.00", "net_pay":"90.00"}}
    envelope = assemble_provider_pages(manifest, (pages[0], replace(pages[1], rows=(row,))), approved=True)
    snapshot = connector_for("zoho_payroll", loader=lambda _: envelope).get_run("run-a")
    assert snapshot.employees[1].gross is None
    assert snapshot.employees[1].status == "unknown"
