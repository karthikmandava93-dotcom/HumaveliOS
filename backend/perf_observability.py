"""Process-local, bounded performance telemetry without employee or request payloads."""
from collections import deque
from contextvars import ContextVar
from threading import Lock
import math
import time

from sqlalchemy import event

_request_stats = ContextVar("performance_request_stats", default=None)


class PerformanceMonitor:
    def __init__(self, window_size=200, slow_ms_threshold=250.0):
        self.lock = Lock()
        self.samples = deque(maxlen=window_size)
        self.slow = deque(maxlen=50)
        self.threshold = slow_ms_threshold
        self.total = self.failed = self.queries = 0

    def record(self, method, route, status, elapsed, stats):
        with self.lock:
            self.total += 1
            self.failed += int(status >= 500)
            self.queries += stats["sql_count"]
            self.samples.append(elapsed)
            if elapsed >= self.threshold:
                self.slow.append({
                    "method": method, "path": route, "status_code": status,
                    "duration_ms": round(elapsed, 2), "sql_count": stats["sql_count"],
                    "sql_ms": round(stats["sql_ms"], 2), "recorded_at": int(time.time()),
                })

    def snapshot(self):
        with self.lock:
            values = sorted(self.samples)
            count = len(values)
            return {
                "total_requests": self.total,
                "failed_requests": self.failed,
                "total_sql_queries": self.queries,
                "recent_window_size": count,
                "avg_latency_ms": round(sum(values)/count, 2) if count else 0,
                "p95_latency_ms": round(values[math.ceil(count*.95)-1], 2) if count else 0,
                "max_latency_ms": round(values[-1], 2) if count else 0,
                "slow_threshold_ms": self.threshold,
                "recent_slow_requests": [dict(row) for row in list(self.slow)[-10:]],
                "cache": {"mode": "request-local authorization scope only", "ttl_seconds": 0},
                "scope": "current process; recent bounded window; no raw paths or SQL text",
            }


performance_monitor = PerformanceMonitor()


def install_sql_monitor(engine):
    if getattr(engine, "_humavelios_sql_monitor", False):
        return

    @event.listens_for(engine, "before_cursor_execute")
    def before(_conn, _cursor, _statement, _params, context, _many):
        if _request_stats.get() is not None:
            context._humavelios_start = time.perf_counter()

    @event.listens_for(engine, "after_cursor_execute")
    def after(_conn, _cursor, _statement, _params, context, _many):
        stats = _request_stats.get()
        start = getattr(context, "_humavelios_start", None)
        if stats is not None and start is not None:
            stats["sql_count"] += 1
            stats["sql_ms"] += (time.perf_counter() - start) * 1000

    engine._humavelios_sql_monitor = True


class PerformanceMiddleware:
    """Use context propagation into sync endpoints, not thread-local request state."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        stats = {"sql_count": 0, "sql_ms": 0.0}
        token = _request_stats.set(stats)
        started = time.perf_counter()
        status = 500

        async def measured_send(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, measured_send)
        finally:
            # FastAPI route templates are static; unmatched/denied requests
            # never contribute user-provided path segments or query strings.
            route = getattr(scope.get("route"), "path", None) or "[unmatched]"
            method = scope.get("method", "")
            if method not in {"GET","POST","PUT","PATCH","DELETE","OPTIONS","HEAD"}:
                method = "OTHER"
            performance_monitor.record(method, route, status,
                (time.perf_counter()-started)*1000, stats)
            _request_stats.reset(token)
