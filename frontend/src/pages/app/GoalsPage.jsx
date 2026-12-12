import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  Clock,
  Eye,
  Filter,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Target,
  Trash2,
  Users,
} from 'lucide-react';
import {
  AlertBanner,
  Drawer,
  EmptyPanel,
  FilterChip,
  LoadingPanel,
  Modal,
  PageHeader,
  PersonCell,
  ResetFiltersButton,
  SearchInput,
  StatusBadge,
  ViewTabs,
} from '../../components/workspace/WorkspaceUI';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

const GOAL_STATUSES = [
  'Not Started',
  'In Progress',
  'Under Review',
  'Completed',
  'On Hold',
];

const GOAL_PRIORITIES = ['Low', 'Medium', 'High'];

function getStatusTone(status) {
  switch (status) {
    case 'Completed':
      return 'success';
    case 'In Progress':
      return 'info';
    case 'Under Review':
      return 'warning';
    case 'On Hold':
      return 'danger';
    case 'Not Started':
    default:
      return 'neutral';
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
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState('table');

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const goalParams = new URLSearchParams();
      if (statusFilter !== 'All') goalParams.set('status', statusFilter);
      if (canCreate && selectedEmployeeId !== 'All') {
        goalParams.set('employee_id', selectedEmployeeId);
      }

      const summaryParams = new URLSearchParams();
      if (canCreate && selectedEmployeeId !== 'All') {
        summaryParams.set('employee_id', selectedEmployeeId);
      }

      const goalQuery = goalParams.toString() ? `?${goalParams.toString()}` : '';
      const summaryQuery = summaryParams.toString() ? `?${summaryParams.toString()}` : '';

      const reqs = [
        apiRequest(`/goals${goalQuery}`),
        apiRequest(`/goals/summary${summaryQuery}`),
      ];
      if (canCreate) reqs.push(apiRequest('/employees/search'));

      const [gList, gSum, empList] = await Promise.all(reqs);
      setGoals(gList);
      setSummary(gSum);

      if (empList) {
        setEmployees(empList);
        if (empList.length > 0) {
          setForm((prev) => (prev.employee_id ? prev : { ...prev, employee_id: String(empList[0].id) }));
        }
      }

      setSelectedGoal((prev) => (prev ? gList.find((item) => item.id === prev.id) || null : null));
    } catch (err) {
      setError(err.message || 'Could not load performance goals.');
    } finally {
      setLoading(false);
    }
  }, [canCreate, selectedEmployeeId, statusFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const resolveEmployeeLabel = useCallback(
    (goal) => {
      if (goal.employee_name) {
        return goal.employee_code ? `${goal.employee_name} (${goal.employee_code})` : goal.employee_name;
      }
      const emp = employeeMap.get(goal.employee_id);
      if (emp) {
        return emp.employee_id ? `${emp.full_name} (${emp.employee_id})` : emp.full_name;
      }
      return `Employee #${goal.employee_id}`;
    },
    [employeeMap]
  );

  const filteredGoals = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return goals;
    return goals.filter((g) => {
      const empLabel = resolveEmployeeLabel(g).toLowerCase();
      return (
        (g.title || '').toLowerCase().includes(q) ||
        (g.category || '').toLowerCase().includes(q) ||
        (g.description || '').toLowerCase().includes(q) ||
        (!isEmployee && empLabel.includes(q))
      );
    });
  }, [goals, searchQuery, resolveEmployeeLabel, isEmployee]);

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
      await loadData();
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
    try {
      await apiRequest(`/goals/${goal.id}`, {
        method: 'PUT',
        body: { progress: nextProgress, status: resolvedStatus },
      });
      setNotice(`Updated "${goal.title}".`);
      await loadData();
    } catch (err) {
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
      await Promise.all([loadData(), loadGoalHistory(updated.id)]);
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
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not delete goal.');
    }
  };

  const hasFilters = statusFilter !== 'All' || (canCreate && selectedEmployeeId !== 'All') || searchQuery.trim() !== '';

  return (
    <>
      <PageHeader
        title={isEmployee ? 'My Goals' : role === 'manager' ? 'Team Goals' : 'Performance & Goals'}
        count={filteredGoals.length}
        subtitle={
          isEmployee
            ? 'View your assigned performance goals, timelines and current status.'
            : 'Manage employee performance goals, review progress and update goal statuses.'
        }
        actions={
          <>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadData} disabled={loading}>
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
            {canCreate && employees.length > 0 && (
              <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
                <Plus size={14} />
                <span>New Goal</span>
              </button>
            )}
          </>
        }
      />

      <AlertBanner tone="error" message={error} />
      <AlertBanner tone="success" message={notice} />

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

      <div className="ws-controls-bar">
        <div className="ws-filter-bar">
          <ViewTabs
            value={viewMode}
            onChange={setViewMode}
            options={[
              { id: 'table', label: 'Table' },
              { id: 'board', label: 'Board' },
              { id: 'list', label: 'List' },
            ]}
          />

          {canCreate && (
            <FilterChip icon={Users} label="Employee">
              <select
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
            </FilterChip>
          )}

          <FilterChip icon={Filter} label="Status">
            <select
              aria-label="Filter by goal status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All</option>
              {GOAL_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </FilterChip>

          {hasFilters && (
            <ResetFiltersButton
              onClick={() => {
                setStatusFilter('All');
                setSelectedEmployeeId('All');
                setSearchQuery('');
              }}
            />
          )}
        </div>

        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder={isEmployee ? 'Search goal title or category...' : 'Search goal, employee, category...'}
        />
      </div>

      {loading ? (
        <LoadingPanel message={`Loading ${isEmployee ? 'your goals' : 'performance goals'}...`} />
      ) : filteredGoals.length === 0 ? (
        <EmptyPanel
          icon={Target}
          title={isEmployee ? 'No goals assigned yet' : 'No goals found'}
          description={
            isEmployee
              ? statusFilter !== 'All' || searchQuery.trim()
                ? 'No assigned goals match your active search or status filter.'
                : 'Goals assigned to your employee account by HR or your manager will appear here.'
              : 'Assign a new goal or clear your active employee/status filters.'
          }
        />
      ) : viewMode === 'board' ? (
        <div className="ws-board-grid">
          {GOAL_STATUSES.filter((s) => statusFilter === 'All' || statusFilter === s).map((status) => {
            const items = filteredGoals.filter((g) => g.status === status);
            return (
              <div key={status} className="ws-board-col">
                <div className="ws-board-col-header">
                  <StatusBadge label={status} tone={getStatusTone(status)} />
                  <span className="ws-header-count" style={{ fontSize: '0.78rem' }}>{items.length}</span>
                </div>
                {items.length === 0 ? (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', padding: '0.4rem 0.25rem' }}>
                    No goals
                  </div>
                ) : (
                  items.map((g) => (
                    <div key={g.id} className="ws-board-card">
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{g.title}</div>
                      {!isEmployee && (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {resolveEmployeeLabel(g)}
                        </div>
                      )}
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        <span>{g.category}</span>
                        <span style={{ fontFamily: 'var(--font-mono)' }}>{g.progress}%</span>
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.2rem' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          Due {formatDateValue(g.due_date, '—')}
                        </span>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          style={{ height: 26, fontSize: '0.74rem', padding: '0 0.5rem' }}
                          onClick={() => openGoalDetails(g)}
                        >
                          {isHrOrAdmin ? 'Manage' : 'Details'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === 'list' ? (
        <div className="ws-list-stack">
          {filteredGoals.map((g) => (
            <div key={g.id} className="ws-list-row">
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.88rem' }}>{g.title}</div>
                <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                  {!isEmployee ? `${resolveEmployeeLabel(g)} · ` : ''}
                  {g.category} · Cycle {g.cycle} · Target {formatDateValue(g.due_date, 'No due date')}
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                  {g.progress}%
                </span>
                <StatusBadge label={g.status} tone={getStatusTone(g.status)} />
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => openGoalDetails(g)}>
                  {isHrOrAdmin ? <SlidersHorizontal size={13} /> : <Eye size={13} />}
                  <span>{isHrOrAdmin ? 'Manage Status' : 'View Details'}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th><span className="ws-th-inner"><Target size={13} /> Goal</span></th>
                {!isEmployee && <th><span className="ws-th-inner"><Users size={13} /> Employee</span></th>}
                <th>Priority</th>
                <th><span className="ws-th-inner"><Calendar size={13} /> Assigned &amp; Target</span></th>
                <th>Progress</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredGoals.map((g) => (
                <tr key={g.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{g.title}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      {g.category} · Cycle {g.cycle}
                    </div>
                  </td>

                  {!isEmployee && (
                    <td>
                      <PersonCell
                        name={g.employee_name || resolveEmployeeLabel(g)}
                        subtitle={g.employee_code || undefined}
                        photoUrl={g.employee_photo_url}
                      />
                    </td>
                  )}

                  <td>
                    <StatusBadge
                      label={g.priority}
                      tone={g.priority === 'High' ? 'high' : g.priority === 'Low' ? 'neutral' : 'info'}
                      dot={false}
                    />
                  </td>

                  <td style={{ fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    <div>Assigned: {formatDateValue(g.created_at)}</div>
                    <div>Target: {formatDateValue(g.due_date, 'No due date')}</div>
                  </td>

                  <td>
                    {isEmployee ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 110 }}>
                        <div
                          style={{
                            flex: 1,
                            height: 6,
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
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', minWidth: 34 }}>
                          {g.progress}%
                        </span>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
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
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', minWidth: 34 }}>
                          {g.progress}%
                        </span>
                      </div>
                    )}
                  </td>

                  <td>
                    {role === 'manager' ? (
                      <select
                        className="form-select"
                        style={{ height: 30, padding: '0 0.45rem', fontSize: '0.8rem', width: 'auto' }}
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
                      <StatusBadge label={g.status} tone={getStatusTone(g.status)} />
                    )}
                  </td>

                  <td>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '0.25rem' }}>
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
                          className="ws-icon-btn ws-icon-btn--ghost ws-icon-btn--danger"
                          onClick={() => handleDelete(g)}
                          title="Delete goal"
                          aria-label={`Delete ${g.title}`}
                        >
                          <Trash2 size={14} />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Goal Details & HR Status Slide-Over Drawer */}
      <Drawer
        open={Boolean(selectedGoal)}
        onClose={closeGoalDetails}
        title={selectedGoal?.title || 'Goal Details'}
        subtitle={
          selectedGoal && !isEmployee
            ? `Assigned to: ${resolveEmployeeLabel(selectedGoal)}`
            : selectedGoal
              ? `${selectedGoal.category} · Cycle ${selectedGoal.cycle}`
              : ''
        }
        badges={
          selectedGoal && (
            <>
              <StatusBadge label={selectedGoal.status} tone={getStatusTone(selectedGoal.status)} />
              <StatusBadge
                label={`${selectedGoal.priority} Priority`}
                tone={selectedGoal.priority === 'High' ? 'high' : 'info'}
                dot={false}
              />
            </>
          )
        }
        footer={
          <button type="button" className="btn btn-secondary btn-sm" onClick={closeGoalDetails}>
            Close
          </button>
        }
      >
        {selectedGoal && (
          <>
            <AlertBanner tone="error" message={modalError} />

            <div
              style={{
                padding: '0.85rem 0.95rem',
                borderRadius: 8,
                background: 'var(--bg-page)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.85rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.55,
              }}
            >
              {selectedGoal.description || 'No description provided for this goal.'}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                gap: '0.85rem',
                fontSize: '0.83rem',
              }}
            >
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Category</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedGoal.category}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Cycle</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedGoal.cycle}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Assigned Date</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Calendar size={13} />
                  <span>{formatDateValue(selectedGoal.created_at)}</span>
                </div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Target Date</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Clock size={13} />
                  <span>{formatDateValue(selectedGoal.due_date, 'No due date')}</span>
                </div>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', marginBottom: '0.35rem' }}>
                <span style={{ color: 'var(--text-muted)', fontWeight: 600 }}>Progress</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{selectedGoal.progress}%</span>
              </div>
              <div
                style={{
                  height: 7,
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
                  paddingTop: '0.85rem',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'grid',
                  gap: '0.8rem',
                }}
              >
                <div className="form-field">
                  <label htmlFor="hr-goal-status-select" className="form-label">
                    Update Goal Status
                  </label>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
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
                  <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Status Audit History
                  </div>
                  {historyLoading ? (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Loading audit history...</div>
                  ) : goalHistory.length === 0 ? (
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>No status changes recorded yet.</div>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.35rem', maxHeight: 180, overflowY: 'auto' }}>
                      {goalHistory.map((item) => {
                        const parsed = parseHistoryDetails(item.details);
                        return (
                          <div
                            key={item.id}
                            style={{
                              padding: '0.5rem 0.65rem',
                              borderRadius: 7,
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
          </>
        )}
      </Drawer>

      <Modal
        open={modalOpen && canCreate}
        onClose={() => setModalOpen(false)}
        title="Create Performance Goal"
        subtitle="Assign a goal with cycle, target date and priority."
      >
        <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.85rem' }}>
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
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create Goal'}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
