import { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Target, Trash2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

const GOAL_STATUSES = ['Not Started', 'In Progress', 'Completed', 'On Hold'];
const GOAL_PRIORITIES = ['Low', 'Medium', 'High'];

export function GoalsPage() {
  const { user } = useAuth();
  const canCreate = ['admin', 'hr', 'manager'].includes(user?.role);

  const [goals, setGoals] = useState([]);
  const [summary, setSummary] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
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

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const q = statusFilter !== 'All' ? `?status=${encodeURIComponent(statusFilter)}` : '';
      const reqs = [apiRequest(`/goals${q}`), apiRequest('/goals/summary')];
      if (canCreate) reqs.push(apiRequest('/employees/search'));
      const [gList, gSum, empList] = await Promise.all(reqs);
      setGoals(gList);
      setSummary(gSum);
      if (empList) {
        setEmployees(empList);
        if (empList.length > 0 && !form.employee_id) {
          setForm((prev) => ({ ...prev, employee_id: String(empList[0].id) }));
        }
      }
    } catch (err) {
      setError(err.message || 'Could not load performance goals.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [statusFilter]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/goals', {
        method: 'POST',
        body: {
          employee_id: Number(form.employee_id),
          title: form.title,
          description: form.description || null,
          category: form.category,
          cycle: form.cycle,
          due_date: form.due_date || null,
          progress: Number(form.progress),
          status: form.status,
          priority: form.priority,
        },
      });
      setModalOpen(false);
      setForm((prev) => ({ ...prev, title: '', description: '', progress: 0, status: 'Not Started' }));
      setNotice('Goal created.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not create goal.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateProgress = async (goal, nextProgress, nextStatus) => {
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

  const handleDelete = async (goal) => {
    if (!window.confirm(`Delete goal "${goal.title}"?`)) return;
    try {
      await apiRequest(`/goals/${goal.id}`, { method: 'DELETE' });
      setNotice('Goal deleted.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not delete goal.');
    }
  };

  return (
    <>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Performance &amp; Goals</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            Cycle goals with clear ownership, progress tracking and due-date accountability.
          </p>
        </div>
        {canCreate && employees.length > 0 && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
            <Plus size={14} />
            <span>New Goal</span>
          </button>
        )}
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
            <div className="kpi-tile-label">Completed</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-success)' }}>{summary.completed_goals}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">In Progress</div>
            <div className="kpi-tile-value">{summary.in_progress_goals}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Average Progress</div>
            <div className="kpi-tile-value">{summary.average_progress}%</div>
          </div>
        </div>
      )}

      <div className="app-toolbar">
        <select className="form-select" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="All">All statuses</option>
          {GOAL_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {loading ? (
        <div className="surface-card" style={{ padding: '2rem' }}>Loading goals...</div>
      ) : goals.length === 0 ? (
        <div className="app-empty-state">
          <Target size={28} color="var(--brand-primary)" />
          <strong>No goals found</strong>
          <p style={{ fontSize: '0.9rem' }}>Create a goal or clear your status filter.</p>
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Goal</th>
                <th>Priority</th>
                <th>Cycle &amp; Due</th>
                <th>Progress</th>
                <th>Status</th>
                {canCreate && <th>Actions</th>}
              </tr>
            </thead>
            <tbody>
              {goals.map((g) => (
                <tr key={g.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{g.title}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      Employee #{g.employee_id} · {g.category}
                    </div>
                  </td>
                  <td>
                    <span className={`status-pill ${g.priority === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                      {g.priority}
                    </span>
                  </td>
                  <td style={{ fontSize: '0.82rem' }}>
                    {g.cycle}
                    {g.due_date ? ` · Due ${String(g.due_date).slice(0, 10)}` : ''}
                  </td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={g.progress}
                        aria-label={`Progress for ${g.title}`}
                        onChange={(e) => handleUpdateProgress(g, Number(e.target.value), g.status === 'Not Started' ? 'In Progress' : g.status)}
                      />
                      <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', minWidth: 36 }}>{g.progress}%</span>
                    </div>
                  </td>
                  <td>
                    <select
                      className="form-select"
                      style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem', width: 'auto' }}
                      value={g.status}
                      onChange={(e) => handleUpdateProgress(g, e.target.value === 'Completed' ? 100 : g.progress, e.target.value)}
                    >
                      {GOAL_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  {canCreate && (
                    <td>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDelete(g)} title="Delete goal">
                        <Trash2 size={14} color="var(--status-danger)" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Create goal">
            <h2 style={{ fontSize: '1.3rem', marginBottom: '1rem' }}>Create Performance Goal</h2>
            <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-field">
                <label className="form-label">Employee *</label>
                <select className="form-select" value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>{emp.full_name} ({emp.department})</option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Goal Title *</label>
                <input className="form-input" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Category</label>
                  <input className="form-input" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Cycle</label>
                  <input className="form-input" value={form.cycle} onChange={(e) => setForm({ ...form, cycle: e.target.value })} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Due Date</label>
                  <input type="date" className="form-input" value={form.due_date} onChange={(e) => setForm({ ...form, due_date: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Priority</label>
                  <select className="form-select" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                    {GOAL_PRIORITIES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create Goal'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
