import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { TableSkeleton } from '../../components/workspace/Skeleton';
import { PaginationBar } from '../../components/workspace/PaginationBar';

const GOALS_PAGE_SIZE = 50;

const GOAL_STATUSES = [
  'Not Started',
  'In Progress',
  'Under Review',
  'Completed',
  'On Hold',
];

const GOAL_PRIORITIES = ['Low', 'Medium', 'High'];

function getStatusPillClass(status) {
  switch (status) {
    case 'Completed':
      return 'status-pill--success';
    case 'In Progress':
      return 'status-pill--info';
    case 'Under Review':
      return 'status-pill--warning';
    case 'On Hold':
      return 'status-pill--danger';
    case 'Not Started':
    default:
      return 'status-pill--neutral';
  }
}

function formatDateValue(value, fallback = '—') {
  if (!value) return fallback;
  return String(value).slice(0, 10);
}

function formatDateTimeValue(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16).replace('T', ' ');
  return d.toLocaleString();
}

function parseHistoryDetails(details) {
  if (!details) return null;
  try {
    const parsed = JSON.parse(details);
    if (parsed && typeof parsed === 'object' && ('previous_status' in parsed || 'new_status' in parsed)) {
      return parsed;
    }
  } catch {
    // Plain text audit details
  }
  return null;
}

export function GoalsPage() {
  const { user } = useAuth();
  const role = user?.role || 'employee';
  const isEmployee = role === 'employee';
  const isHrOrAdmin = role === 'hr' || role === 'admin';
  const canCreate = ['admin', 'hr', 'manager'].includes(role);
  const canEditGoal = ['admin', 'hr', 'manager'].includes(role);

  const [goals, setGoals] = useState([]);
  const [summary, setSummary] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    employee_id: '',
    title: '',
    description: '',
    category: 'General',
    cycle: '2026',
    due_date: '',
    progress: 0,
    status: 'Not Started',
    priority: 'Medium',
  });
  const [saving, setSaving] = useState(false);

  const [selectedGoal, setSelectedGoal] = useState(null);
  const [draftStatus, setDraftStatus] = useState('Not Started');
  const [statusSaving, setStatusSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [goalHistory, setGoalHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const employeeMap = useMemo(() => {
    const map = new Map();
    for (const emp of employees) {
      map.set(emp.id, emp);
    }
    return map;
  }, [employees]);

  const loadData = useCallback(async (forceRefresh = false, targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const cacheTtlMs = forceRefresh ? 0 : 15000;
      const goalParams = new URLSearchParams();
      if (statusFilter !== 'All') goalParams.set('status', statusFilter);
      if (canCreate && selectedEmployeeId !== 'All') {
        goalParams.set('employee_id', selectedEmployeeId);
      }
      goalParams.set('skip', String(targetPage * GOALS_PAGE_SIZE));
      goalParams.set('limit', String(GOALS_PAGE_SIZE + 1));

      const summaryParams = new URLSearchParams();
      if (canCreate && selectedEmployeeId !== 'All') {
        summaryParams.set('employee_id', selectedEmployeeId);
      }

      const goalQuery = `?${goalParams.toString()}`;
      const summaryQuery = summaryParams.toString() ? `?${summaryParams.toString()}` : '';

      const reqs = [
        apiRequest(`/goals${goalQuery}`, { cacheTtlMs }),
        apiRequest(`/goals/summary${summaryQuery}`, { cacheTtlMs }),
      ];
      if (canCreate && employees.length === 0) {
        reqs.push(apiRequest('/employees/search?limit=200', { cacheTtlMs: 30000 }));
      }

      const [gList, gSum, empList] = await Promise.all(reqs);
      const sliced = gList.slice(0, GOALS_PAGE_SIZE);
      setHasMore(gList.length > GOALS_PAGE_SIZE);
      setGoals(sliced);
      setSummary(gSum);

      if (empList) {
        setEmployees(empList);
        if (empList.length > 0) {
          setForm((prev) => (prev.employee_id ? prev : { ...prev, employee_id: String(empList[0].id) }));
        }
      }

      setSelectedGoal((prev) => (prev ? sliced.find((item) => item.id === prev.id) || null : null));
    } catch (err) {
      setError(err.message || 'Could not load performance goals.');
    } finally {
      setLoading(false);
    }
  }, [canCreate, employees.length, selectedEmployeeId, statusFilter, page]);

  useEffect(() => {
    setPage(0);
  }, [selectedEmployeeId, statusFilter]);

  useEffect(() => {
    loadData(false, page);
  }, [loadData, page]);

  const loadGoalHistory = useCallback(
    async (goalId) => {
      if (!isHrOrAdmin) {
        setGoalHistory([]);
        return;
      }
      setHistoryLoading(true);
      try {
        const items = await apiRequest(`/goals/${goalId}/history`);
        setGoalHistory(items || []);
      } catch {
        setGoalHistory([]);
      } finally {
        setHistoryLoading(false);
      }
    },
    [isHrOrAdmin]
  );

  const openGoalDetails = async (goal) => {
    setSelectedGoal(goal);
    setDraftStatus(goal.status);
    setModalError('');
    await loadGoalHistory(goal.id);
  };

  const closeGoalDetails = () => {
    setSelectedGoal(null);
    setModalError('');
    setGoalHistory([]);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!canCreate) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/goals', {
        method: 'POST',
        body: {
          employee_id: Number(form.employee_id),
          title: form.title,
          description: form.description.trim() || null,
          category: form.category,
          cycle: form.cycle,
          due_date: form.due_date || null,
          progress: Number(form.progress),
          status: form.status,
          priority: form.priority,
        },
      });
      setModalOpen(false);
      setForm((prev) => ({
        ...prev,
        title: '',
        description: '',
        due_date: '',
        progress: 0,
        status: 'Not Started',
      }));
      setNotice('Goal created.');
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'Could not create goal.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateProgress = async (goal, nextProgress, nextStatus) => {
    if (!canEditGoal) return;
    setError('');
    setNotice('');
    const resolvedStatus = nextProgress === 100 ? 'Completed' : nextStatus;
    const prevGoals = goals;
    setGoals((prev) =>
      prev.map((item) =>
        item.id === goal.id ? { ...item, progress: nextProgress, status: resolvedStatus } : item
      )
    );
    try {
      await apiRequest(`/goals/${goal.id}`, {
        method: 'PUT',
        body: { progress: nextProgress, status: resolvedStatus },
      });
      setNotice(`Updated "${goal.title}".`);
      await loadData(true, page);
    } catch (err) {
      setGoals(prevGoals);
      setError(err.message || 'Could not update goal.');
    }
  };

  const handleSaveStatus = async (e) => {
    e.preventDefault();
    if (!isHrOrAdmin || !selectedGoal) return;
    setStatusSaving(true);
    setModalError('');
    setError('');
    setNotice('');
    try {
      const updated = await apiRequest(`/goals/${selectedGoal.id}/status`, {
        method: 'PATCH',
        body: { status: draftStatus },
      });
      setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      setSelectedGoal(updated);
      setDraftStatus(updated.status);
      setNotice(`Goal status for "${updated.title}" updated to ${updated.status}.`);
      await Promise.all([loadData(true, page), loadGoalHistory(updated.id)]);
    } catch (err) {
      setModalError(err.message || 'Could not update goal status.');
    } finally {
      setStatusSaving(false);
    }
  };

  const handleDelete = async (goal) => {
    if (!canCreate) return;
    if (!window.confirm(`Delete goal "${goal.title}"?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/goals/${goal.id}`, { method: 'DELETE' });
      if (selectedGoal?.id === goal.id) {
        closeGoalDetails();
      }
      setNotice('Goal deleted.');
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'Could not delete goal.');
    }
  };

  const resolveEmployeeLabel = (goal) => {
    if (goal.employee_name) {
      return goal.employee_code ? `${goal.employee_name} (${goal.employee_code})` : goal.employee_name;
    }
    const emp = employeeMap.get(goal.employee_id);
    if (emp) {
      return emp.employee_id ? `${emp.full_name} (${emp.employee_id})` : emp.full_name;
    }
    return `Employee #${goal.employee_id}`;
  };

  return (
    <>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">
            {isEmployee ? 'My Goals' : role === 'manager' ? 'Team Goals' : 'Performance & Goals'}
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            {isEmployee
              ? 'View your assigned performance goals, timelines and current status.'
              : 'Manage employee performance goals, review progress and update goal statuses.'}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadData(true, page)} disabled={loading}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
          {canCreate && employees.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
              <Plus size={14} />
              <span>New Goal</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="app-alert app-alert--error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="app-alert app-alert--success" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {summary && (
        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Total Goals</div>
            <div className="kpi-tile-value">{summary.total_goals}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">In Progress</div>
            <div className="kpi-tile-value">{summary.in_progress_goals}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Under Review</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-warning)' }}>
              {summary.under_review_goals ?? 0}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Completed</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-success)' }}>
              {summary.completed_goals}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Average Progress</div>
            <div className="kpi-tile-value">{summary.average_progress}%</div>
          </div>
        </div>
      )}

      <div className="app-toolbar">
        {canCreate && (
          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 220 }}
            aria-label="Filter by employee"
            value={selectedEmployeeId}
            onChange={(e) => setSelectedEmployeeId(e.target.value)}
          >
            <option value="All">All employees</option>
            {employees.map((emp) => (
              <option key={emp.id} value={String(emp.id)}>
                {emp.full_name} ({emp.employee_id})
              </option>
            ))}
          </select>
        )}

        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 170 }}
          aria-label="Filter by goal status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="All">All statuses</option>
          {GOAL_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : goals.length === 0 ? (
        <div className="app-empty-state">
          <Target size={28} color="var(--brand-primary)" />
          <strong>{isEmployee ? 'No goals assigned yet' : 'No goals found'}</strong>
          <p style={{ fontSize: '0.9rem', maxWidth: 420 }}>
            {isEmployee
              ? statusFilter !== 'All'
                ? 'No assigned goals match the selected status filter.'
                : 'Goals assigned to your employee account by HR or your manager will appear here.'
              : 'Assign a new goal or clear your active employee/status filters.'}
          </p>
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Goal</th>
                {!isEmployee && <th>Employee</th>}
                <th>Priority</th>
                <th>Assigned &amp; Target Date</th>
                <th>Progress</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {goals.map((g) => (
                <tr key={g.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{g.title}</div>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {g.category} · Cycle {g.cycle}
                    </div>
                    {g.description && (
                      <div
                        style={{
                          fontSize: '0.78rem',
                          color: 'var(--text-secondary)',
                          marginTop: '0.2rem',
                          maxWidth: 340,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {g.description}
                      </div>
                    )}
                  </td>

                  {!isEmployee && (
                    <td style={{ fontSize: '0.84rem', fontWeight: 500 }}>
                      {resolveEmployeeLabel(g)}
                    </td>
                  )}

                  <td>
                    <span className={`status-pill ${g.priority === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                      {g.priority}
                    </span>
                  </td>

                  <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    <div>Assigned: {formatDateValue(g.created_at)}</div>
                    <div>Target: {formatDateValue(g.due_date, 'No due date')}</div>
                  </td>

                  <td>
                    {isEmployee ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 120 }}>
                        <div
                          style={{
                            flex: 1,
                            height: 7,
                            borderRadius: 999,
                            background: 'var(--bg-surface-subtle)',
                            overflow: 'hidden',
                          }}
                          aria-hidden="true"
                        >
                          <div
                            style={{
                              width: `${Math.max(0, Math.min(100, g.progress))}%`,
                              height: '100%',
                              background: g.status === 'Completed' ? 'var(--status-success)' : 'var(--brand-primary)',
                            }}
                          />
                        </div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', minWidth: 36 }}>
                          {g.progress}%
                        </span>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={g.progress}
                          aria-label={`Progress for ${g.title}`}
                          onChange={(e) =>
                            handleUpdateProgress(
                              g,
                              Number(e.target.value),
                              g.status === 'Not Started' ? 'In Progress' : g.status
                            )
                          }
                        />
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', minWidth: 36 }}>
                          {g.progress}%
                        </span>
                      </div>
                    )}
                  </td>

                  <td>
                    {role === 'manager' ? (
                      <select
                        className="form-select"
                        style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem', width: 'auto' }}
                        aria-label={`Status for ${g.title}`}
                        value={g.status}
                        onChange={(e) =>
                          handleUpdateProgress(
                            g,
                            e.target.value === 'Completed' ? 100 : g.progress,
                            e.target.value
                          )
                        }
                      >
                        {GOAL_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    ) : (
                      <span className={`status-pill ${getStatusPillClass(g.status)}`}>
                        {g.status}
                      </span>
                    )}
                  </td>

                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openGoalDetails(g)}
                      >
                        {isHrOrAdmin ? <SlidersHorizontal size={13} /> : <Eye size={13} />}
                        <span>{isHrOrAdmin ? 'Manage Status' : 'View Details'}</span>
                      </button>
                      {canCreate && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleDelete(g)}
                          title="Delete goal"
                          aria-label={`Delete ${g.title}`}
                        >
                          <Trash2 size={14} color="var(--status-danger)" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <PaginationBar
            page={page}
            pageSize={GOALS_PAGE_SIZE}
            hasMore={hasMore}
            onPageChange={setPage}
          />
        </div>
      )}

      {selectedGoal && (
        <div className="modal-backdrop" onClick={closeGoalDetails}>
          <div
            className="modal-panel"
            style={{ maxWidth: 560, display: 'grid', gap: '1rem' }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Goal details"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                  <span className={`status-pill ${getStatusPillClass(selectedGoal.status)}`}>
                    {selectedGoal.status}
                  </span>
                  <span className={`status-pill ${selectedGoal.priority === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                    {selectedGoal.priority} Priority
                  </span>
                </div>
                <h2 style={{ fontSize: '1.28rem', lineHeight: 1.3 }}>{selectedGoal.title}</h2>
                {!isEmployee && (
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    Assigned to: {resolveEmployeeLabel(selectedGoal)}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={closeGoalDetails}
                aria-label="Close goal details"
              >
                <X size={16} />
              </button>
            </div>

            {modalError && (
              <div className="app-alert app-alert--error" role="alert">
                <AlertCircle size={15} />
                <span>{modalError}</span>
              </div>
            )}

            <div
              style={{
                padding: '0.9rem 1rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-page)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.9rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.55,
              }}
            >
              {selectedGoal.description || 'No description provided for this goal.'}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                gap: '0.75rem',
                fontSize: '0.84rem',
              }}
            >
              <div>
                <div className="kpi-tile-label">Category</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedGoal.category}</div>
              </div>
              <div>
                <div className="kpi-tile-label">Cycle</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedGoal.cycle}</div>
              </div>
              <div>
                <div className="kpi-tile-label">Assigned Date</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Calendar size={13} />
                  <span>{formatDateValue(selectedGoal.created_at)}</span>
                </div>
              </div>
              <div>
                <div className="kpi-tile-label">Target Date</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Clock size={13} />
                  <span>{formatDateValue(selectedGoal.due_date, 'No due date')}</span>
                </div>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '0.35rem' }}>
                <span className="kpi-tile-label">Progress</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{selectedGoal.progress}%</span>
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: 'var(--bg-surface-subtle)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.max(0, Math.min(100, selectedGoal.progress))}%`,
                    height: '100%',
                    background: selectedGoal.status === 'Completed' ? 'var(--status-success)' : 'var(--brand-primary)',
                  }}
                />
              </div>
            </div>

            {isHrOrAdmin && (
              <form
                onSubmit={handleSaveStatus}
                style={{
                  paddingTop: '0.9rem',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'grid',
                  gap: '0.75rem',
                }}
              >
                <div className="form-field">
                  <label htmlFor="hr-goal-status-select" className="form-label">
                    Update Goal Status
                  </label>
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <select
                      id="hr-goal-status-select"
                      className="form-select"
                      style={{ flex: 1, minWidth: 180 }}
                      value={draftStatus}
                      onChange={(e) => setDraftStatus(e.target.value)}
                    >
                      {GOAL_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={statusSaving || draftStatus === selectedGoal.status}
                    >
                      {statusSaving ? 'Saving...' : 'Save Status'}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: '0.4rem' }}>
                  <div className="kpi-tile-label">Status Audit History</div>
                  {historyLoading ? (
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Loading audit history...</div>
                  ) : goalHistory.length === 0 ? (
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No status changes recorded yet.</div>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.35rem', maxHeight: 150, overflowY: 'auto' }}>
                      {goalHistory.map((item) => {
                        const parsed = parseHistoryDetails(item.details);
                        return (
                          <div
                            key={item.id}
                            style={{
                              padding: '0.5rem 0.65rem',
                              borderRadius: 'var(--radius-xs)',
                              background: 'var(--bg-page)',
                              border: '1px solid var(--border-subtle)',
                              fontSize: '0.78rem',
                            }}
                          >
                            <div style={{ fontWeight: 600 }}>
                              {parsed
                                ? `${parsed.previous_status} → ${parsed.new_status}`
                                : item.details || item.action}
                            </div>
                            <div style={{ color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                              By {item.actor_email} · {formatDateTimeValue(item.created_at)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </form>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={closeGoalDetails}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && canCreate && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Create goal">
            <h2 style={{ fontSize: '1.3rem', marginBottom: '1rem' }}>Create Performance Goal</h2>
            <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-field">
                <label className="form-label">Employee *</label>
                <select
                  className="form-select"
                  value={form.employee_id}
                  onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Goal Title *</label>
                <input
                  className="form-input"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Description</label>
                <textarea
                  className="form-textarea"
                  rows={3}
                  placeholder="Describe expected outcomes and success criteria..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Category</label>
                  <input
                    className="form-input"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Cycle</label>
                  <input
                    className="form-input"
                    value={form.cycle}
                    onChange={(e) => setForm({ ...form, cycle: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Due Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Priority</label>
                  <select
                    className="form-select"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  >
                    {GOAL_PRIORITIES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Creating...' : 'Create Goal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
