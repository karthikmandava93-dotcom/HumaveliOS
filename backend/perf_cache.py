"""Lightweight thread-safe response cache and API/SQL latency monitor."""

from collections import deque
from contextlib import contextmanager
import os
import threading
import time
from typing import Any, Callable

from sqlalchemy import event, text


DEFAULT_CACHE_TTL_SECONDS = max(0.0, float(os.getenv("PEOPLEOS_CACHE_TTL_SECONDS", "15")))


class ScopedTTLCache:
    """In-process TTL cache strictly scoped per user/role and invalidated on DB commits."""

    def __init__(self, ttl_seconds: float = DEFAULT_CACHE_TTL_SECONDS, max_entries: int = 256):
        self.ttl_seconds = ttl_seconds
        self.max_entries = max_entries
        self._lock = threading.RLock()
        self._epoch = 0
        self._store: dict[tuple[Any, ...], tuple[float, Any]] = {}
        self.hits = 0
        self.misses = 0

    def bump_epoch(self) -> None:
        with self._lock:
            self._epoch += 1
            self._store.clear()

    @property
    def epoch(self) -> int:
        with self._lock:
            return self._epoch

    def get(self, key: tuple[Any, ...]) -> tuple[bool, Any]:
        if self.ttl_seconds <= 0:
            return False, None
        now = time.monotonic()
        with self._lock:
            full_key = (self._epoch, *key)
            entry = self._store.get(full_key)
            if entry is None:
                self.misses += 1
                return False, None
            expires_at, value = entry
            if now >= expires_at:
                self._store.pop(full_key, None)
                self.misses += 1
                return False, None
            self.hits += 1
            return True, value

    def set(self, key: tuple[Any, ...], value: Any) -> Any:
        if self.ttl_seconds <= 0:
            return value
        now = time.monotonic()
        with self._lock:
            if len(self._store) >= self.max_entries:
                # Evict oldest inserted entry to keep memory strictly bounded
                oldest_key = next(iter(self._store), None)
                if oldest_key is not None:
                    self._store.pop(oldest_key, None)
            full_key = (self._epoch, *key)
            self._store[full_key] = (now + self.ttl_seconds, value)
        return value

    def get_or_compute(self, key: tuple[Any, ...], compute: Callable[[], Any]) -> Any:
        found, value = self.get(key)
        if found:
            return value
        computed = compute()
        return self.set(key, computed)


class PerformanceMonitor:
    """Tracks recent HTTP/SQL latency and slow operation counts in memory."""

    def __init__(self, window_size: int = 200, slow_ms_threshold: float = 250.0):
        self._lock = threading.Lock()
        self._latencies = deque(maxlen=window_size)
        self._slow_ops = deque(maxlen=50)
        self.slow_ms_threshold = slow_ms_threshold
        self.total_requests = 0
        self.failed_requests = 0
        self.total_sql_queries = 0

    def record_request(
        self,
        *,
        method: str,
        path: str,
        status_code: int,
        duration_ms: float,
        sql_count: int = 0,
        sql_ms: float = 0.0,
    ) -> None:
        with self._lock:
            self.total_requests += 1
            if status_code >= 500:
                self.failed_requests += 1
            self.total_sql_queries += sql_count
            self._latencies.append(duration_ms)
            if duration_ms >= self.slow_ms_threshold:
                self._slow_ops.append({
                    "method": method,
                    "path": path,
                    "status_code": status_code,
                    "duration_ms": round(duration_ms, 2),
                    "sql_count": sql_count,
                    "sql_ms": round(sql_ms, 2),
                    "recorded_at": int(time.time()),
                })

    def snapshot(self, cache: ScopedTTLCache | None = None) -> dict[str, Any]:
        with self._lock:
            samples = sorted(self._latencies)
            count = len(samples)
            avg_ms = round(sum(samples) / count, 2) if count else 0.0
            p95_ms = round(samples[min(count - 1, int(count * 0.95))], 2) if count else 0.0
            max_ms = round(samples[-1], 2) if count else 0.0
            slow_recent = list(self._slow_ops)[-10:]
            data: dict[str, Any] = {
                "total_requests": self.total_requests,
                "failed_requests": self.failed_requests,
                "total_sql_queries": self.total_sql_queries,
                "recent_window_size": count,
                "avg_latency_ms": avg_ms,
                "p95_latency_ms": p95_ms,
                "max_latency_ms": max_ms,
                "slow_threshold_ms": self.slow_ms_threshold,
                "recent_slow_requests": slow_recent,
            }
        if cache is not None:
            data["cache"] = {
                "ttl_seconds": cache.ttl_seconds,
                "hits": cache.hits,
                "misses": cache.misses,
                "epoch": cache.epoch,
            }
        return data


summary_cache = ScopedTTLCache()
perf_monitor = PerformanceMonitor()

_request_sql_state = threading.local()


def install_perf_hooks(engine, session_factory) -> None:
    """Attach SQLAlchemy SQL timing + automatic cache invalidation hooks idempotently."""
    if getattr(engine, "_perf_hooks_installed", False):
        return

    @event.listens_for(engine, "before_cursor_execute")
    def _before_sql(_conn, _cursor, _stmt, _params, context, _executemany):
        stack = getattr(_request_sql_state, "starts", None)
        if stack is not None:
            stack.append(time.perf_counter())

    @event.listens_for(engine, "after_cursor_execute")
    def _after_sql(_conn, _cursor, _stmt, _params, context, _executemany):
        stack = getattr(_request_sql_state, "starts", None)
        if stack:
            dt = (time.perf_counter() - stack.pop()) * 1000.0
            _request_sql_state.sql_ms = getattr(_request_sql_state, "sql_ms", 0.0) + dt
            _request_sql_state.sql_count = getattr(_request_sql_state, "sql_count", 0) + 1

    @event.listens_for(session_factory, "after_commit")
    def _invalidate_on_commit(_session):
        summary_cache.bump_epoch()

    engine._perf_hooks_installed = True


@contextmanager
def measure_request_sql():
    prev_starts = getattr(_request_sql_state, "starts", None)
    prev_ms = getattr(_request_sql_state, "sql_ms", 0.0)
    prev_count = getattr(_request_sql_state, "sql_count", 0)

    _request_sql_state.starts = []
    _request_sql_state.sql_ms = 0.0
    _request_sql_state.sql_count = 0
    stats = {"sql_count": 0, "sql_ms": 0.0}
    try:
        yield stats
    finally:
        stats["sql_count"] = _request_sql_state.sql_count
        stats["sql_ms"] = _request_sql_state.sql_ms
        _request_sql_state.starts = prev_starts
        _request_sql_state.sql_ms = prev_ms
        _request_sql_state.sql_count = prev_count


def ensure_performance_indexes(engine) -> None:
    """Idempotently ensure query performance indexes exist without altering data."""
    ddl_statements = (
        "CREATE INDEX IF NOT EXISTS ix_employees_status_dept ON employees (status, department)",
        "CREATE INDEX IF NOT EXISTS ix_employees_active_id ON employees (is_active, id)",
        "CREATE INDEX IF NOT EXISTS ix_employees_manager ON employees (manager)",
        "CREATE INDEX IF NOT EXISTS ix_candidates_stage_updated ON candidates (stage, updated_at)",
        "CREATE INDEX IF NOT EXISTS ix_goals_emp_status_cycle ON performance_goals (employee_id, status, cycle)",
        "CREATE INDEX IF NOT EXISTS ix_goals_created_id ON performance_goals (created_at, id)",
        "CREATE INDEX IF NOT EXISTS ix_onboarding_plans_status_created ON onboarding_plans (status, created_at)",
        "CREATE INDEX IF NOT EXISTS ix_onboarding_tasks_plan_completed_due ON onboarding_tasks (plan_id, is_completed, due_day)",
        "CREATE INDEX IF NOT EXISTS ix_audit_logs_module_action_created ON audit_logs (module, action, created_at)",
    )
    with engine.begin() as conn:
        for ddl in ddl_statements:
            try:
                conn.execute(text(ddl))
            except Exception:
                # Ignore if a target table hasn't been created yet (tests/migrations)
                pass
