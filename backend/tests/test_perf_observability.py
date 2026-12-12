import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from perf_observability import PerformanceMiddleware, PerformanceMonitor, performance_monitor


def test_metrics_bounded_and_route_templates_only():
    monitor = PerformanceMonitor(window_size=2, slow_ms_threshold=0)
    for value in (1, 2, 3):
        monitor.record("GET", "/employees/{id}", 200, value, {"sql_count": 1, "sql_ms": .1})
    snapshot = monitor.snapshot()
    assert snapshot["recent_window_size"] == 2
    assert snapshot["total_requests"] == 3
    assert snapshot["p95_latency_ms"] == 3


def test_unknown_path_does_not_enter_metrics(monkeypatch):
    monkeypatch.setattr(performance_monitor, "threshold", 0)
    async def app(scope, receive, send):
        await send({"type": "http.response.start", "status": 404, "headers": []})
        await send({"type": "http.response.body", "body": b""})
    async def receive():
        return {"type": "http.request", "body": b""}
    async def send(message):
        pass
    asyncio.run(PerformanceMiddleware(app)({"type": "http", "method": "GET",
        "path": "/private-identifier@example.com", "query_string": b"secret=1"}, receive, send))
    snapshot = performance_monitor.snapshot()
    assert snapshot["recent_slow_requests"][-1]["path"] == "[unmatched]"
    assert "private-identifier" not in str(snapshot)
