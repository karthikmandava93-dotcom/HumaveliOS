import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, CheckSquare, Clock, Plus, Sparkles, Trash2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Avatar, KpiCard, PageHeader } from '../../components/workspace/DesignPrimitives';
import { TableSkeleton } from '../../components/workspace/Skeleton';
import { PaginationBar } from '../../components/workspace/PaginationBar';

const PLAN_PAGE_SIZE = 20;

export function OnboardingPage() {
  const { user } = useAuth();
  const canManage = ['admin', 'hr', 'manager'].includes(user?.role);

  const [plans, setPlans] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [genOpen, setGenOpen] = useState(false);
  const [genForm, setGenForm] = useState({
    employee_id: '',
    experience_level: 'Mid-Level',
    mentor_name: '',
    focus_areas: '',
    custom_notes: '',
  });
  const [saving, setSaving] = useState(false);

  const [taskDrafts, setTaskDrafts] = useState({});
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const loadData = useCallback(async (forceRefresh = false, targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const cacheTtlMs = forceRefresh ? 0 : 15000;
      const reqs = [
        apiRequest(`/onboarding?skip=${targetPage * PLAN_PAGE_SIZE}&limit=${PLAN_PAGE_SIZE + 1}`, { cacheTtlMs }),
      ];
      if (canManage && employees.length === 0) {
        reqs.push(apiRequest('/employees/search?limit=200', { cacheTtlMs: 30000 }));
      }
      const [planList, empList] = await Promise.all(reqs);
      setHasMore(planList.length > PLAN_PAGE_SIZE);
      setPlans(planList.slice(0, PLAN_PAGE_SIZE));
      if (empList) {
        setEmployees(empList);
        if (empList.length > 0 && !genForm.employee_id) {
          setGenForm((prev) => ({ ...prev, employee_id: String(empList[0].id) }));
        }
      }
    } catch (err) {
      setError(err.message || 'Could not load onboarding plans.');
    } finally {
      setLoading(false);
    }
  }, [canManage, employees.length, genForm.employee_id, page]);

  useEffect(() => {
    loadData(false, page);
  }, [loadData, page]);

  const metrics = useMemo(() => {
    const total = plans.length;
    const completed = plans.filter((p) => p.progress === 100 || p.status === 'Completed').length;
    const avgProgress = total ? Math.round(plans.reduce((s, p) => s + (p.progress || 0), 0) / total) : 0;
    const allTasks = plans.flatMap((p) => p.tasks || []);
    const doneTasks = allTasks.filter((t) => t.is_completed).length;
    return { total, completed, avgProgress, doneTasks, totalTasks: allTasks.length };
  }, [plans]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/onboarding/generate', {
        method: 'POST',
        body: {
          employee_id: Number(genForm.employee_id),
          experience_level: genForm.experience_level,
          mentor_name: genForm.mentor_name.trim() || null,
          focus_areas: genForm.focus_areas.trim() || null,
          custom_notes: genForm.custom_notes.trim() || null,
        },
      });
      setGenOpen(false);
      setNotice('AI-assisted 30-60-90 onboarding draft created. Review and edit tasks below.');
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'Could not generate onboarding plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTask = async (task) => {
    setError('');
    const previousPlans = plans;
    setPlans((prev) =>
      prev.map((plan) => {
        if (!plan.tasks.some((t) => t.id === task.id)) return plan;
        const nextTasks = plan.tasks.map((t) =>
          t.id === task.id ? { ...t, is_completed: !task.is_completed } : t
        );
        const doneCount = nextTasks.filter((t) => t.is_completed).length;
        const nextProgress = nextTasks.length ? Math.round((doneCount / nextTasks.length) * 100) : 0;
        const nextStatus = nextProgress === 100 ? 'Completed' : 'In Progress';
        return { ...plan, tasks: nextTasks, progress: nextProgress, status: nextStatus };
      })
    );
    try {
      await apiRequest(`/onboarding/tasks/${task.id}`, {
        method: 'PATCH',
        body: { is_completed: !task.is_completed },
      });
    } catch (err) {
      setPlans(previousPlans);
      setError(err.message || 'Could not update task.');
    }
  };

  const handleAddTask = async (e, employeeId) => {
    e.preventDefault();
    const title = (taskDrafts[employeeId] || '').trim();
    if (!title) return;
    setError('');
    try {
      await apiRequest(`/onboarding/${employeeId}/tasks`, {
        method: 'POST',
        body: { phase: 'day_30', title, category: 'Technical', due_day: 30 },
      });
      setTaskDrafts((prev) => ({ ...prev, [employeeId]: '' }));
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'Could not add task.');
    }
  };

  const handleDeleteTask = async (taskId) => {
    setError('');
    try {
      await apiRequest(`/onboarding/tasks/${taskId}`, { method: 'DELETE' });
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'Could not remove task.');
    }
  };

  return (
    <>
      <PageHeader
        breadcrumb={['Workforce', user?.role === 'employee' ? 'My Onboarding' : 'Onboarding']}
        kicker="Employee Journey"
        title={user?.role === 'employee' ? 'My 30-60-90 Onboarding' : '30-60-90 Day Onboarding'}
        count={plans.length}
        description="Structured milestone plans reviewed, customized and tracked from Day 1 through Day 90."
        actions={
          canManage && employees.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setGenOpen(true)}>
              <Sparkles size={15} />
              <span>Suggest 30-60-90 Plan</span>
            </button>
          )
        }
      />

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

      {!loading && plans.length > 0 && (
        <div className="app-kpi-grid">
          <KpiCard
            label="Active Roadmaps"
            value={metrics.total}
            sub={`${metrics.completed} completed`}
            icon={CheckSquare}
            tone="brand"
          />
          <KpiCard
            label="Average Progress"
            value={`${metrics.avgProgress}%`}
            sub="Across visible plans"
            icon={Sparkles}
            tone="amber"
            ringPercent={metrics.avgProgress}
          />
          <KpiCard
            label="Checklist Completion"
            value={`${metrics.doneTasks}/${metrics.totalTasks}`}
            sub="30-60-90 tasks finished"
            icon={Clock}
            tone="success"
            ringPercent={metrics.totalTasks ? Math.round((metrics.doneTasks / metrics.totalTasks) * 100) : 0}
          />
        </div>
      )}

      {loading ? (
        <TableSkeleton rows={4} />
      ) : plans.length === 0 ? (
        <div className="app-empty-state">
          <CheckSquare size={28} color="var(--brand-primary)" />
          <strong>No onboarding plans yet</strong>
          <p style={{ fontSize: '0.9rem' }}>
            {canManage
              ? 'Select an employee to generate a tailored 30-60-90 day onboarding roadmap.'
              : 'No onboarding plan is currently assigned to your account.'}
          </p>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1.25rem' }}>
          {plans.map((plan) => {
            const p30Done = plan.tasks.filter((t) => t.phase === 'day_30' && t.is_completed).length;
            const p30Total = plan.tasks.filter((t) => t.phase === 'day_30').length;
            const p60Done = plan.tasks.filter((t) => t.phase === 'day_60' && t.is_completed).length;
            const p60Total = plan.tasks.filter((t) => t.phase === 'day_60').length;
            const p90Done = plan.tasks.filter((t) => t.phase === 'day_90' && t.is_completed).length;
            const p90Total = plan.tasks.filter((t) => t.phase === 'day_90').length;

            return (
              <section key={plan.id} className="chart-card" style={{ gap: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
                  <div className="user-cell">
                    <Avatar name={plan.employee_name} size="md" />
                    <div>
                      <h2 style={{ fontSize: '1.12rem' }}>{plan.employee_name}</h2>
                      <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                        {plan.role_title} · {plan.department} · Mentor: {plan.mentor_name || 'Unassigned'}
                      </p>
                    </div>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span className="app-count-badge">D30: {p30Done}/{p30Total}</span>
                    <span className="app-count-badge">D60: {p60Done}/{p60Total}</span>
                    <span className="app-count-badge">D90: {p90Done}/{p90Total}</span>
                    <span className="status-pill status-pill--info">{plan.progress}%</span>
                    <span className={`status-pill ${plan.status === 'Completed' ? 'status-pill--resolved' : 'status-pill--in-progress'}`}>
                      {plan.status}
                    </span>
                  </div>
                </div>

                <div style={{ height: 7, borderRadius: 99, background: 'var(--bg-surface-subtle)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${Math.max(0, Math.min(100, plan.progress))}%`,
                      height: '100%',
                      background: plan.status === 'Completed' ? 'var(--status-success)' : 'var(--brand-primary)',
                      transition: 'width 260ms var(--ease-editorial)',
                    }}
                  />
                </div>

                {plan.ai_summary && (
                  <div className="radar-detail-box" style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                    {plan.ai_summary}
                  </div>
                )}

                <div style={{ display: 'grid', gap: '0.48rem' }}>
                  {plan.tasks.map((task) => (
                    <div
                      key={task.id}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '0.75rem',
                        padding: '0.62rem 0.85rem',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--border-subtle)',
                        background: task.is_completed ? 'var(--bg-page)' : 'var(--bg-surface)',
                      }}
                    >
                      <label style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', cursor: 'pointer', flex: 1 }}>
                        <input
                          type="checkbox"
                          checked={task.is_completed}
                          onChange={() => handleToggleTask(task)}
                        />
                        <div>
                          <div style={{ fontWeight: 500, fontSize: '0.88rem', textDecoration: task.is_completed ? 'line-through' : 'none', color: task.is_completed ? 'var(--text-muted)' : 'var(--text-primary)' }}>
                            {task.title}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {task.phase.replace('_', ' ')} · {task.category} · Due Day {task.due_day}
                          </div>
                        </div>
                      </label>

                      {canManage && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleDeleteTask(task.id)}
                          title="Remove task"
                          aria-label={`Remove task ${task.title}`}
                        >
                          <Trash2 size={14} color="var(--status-danger)" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {canManage && (
                  <form onSubmit={(e) => handleAddTask(e, plan.employee_id)} style={{ display: 'flex', gap: '0.5rem' }}>
                    <input
                      className="form-input"
                      style={{ padding: '0.52rem 0.8rem', fontSize: '0.86rem' }}
                      placeholder="Add custom Day-30 task..."
                      value={taskDrafts[plan.employee_id] || ''}
                      onChange={(e) => setTaskDrafts((prev) => ({ ...prev, [plan.employee_id]: e.target.value }))}
                    />
                    <button type="submit" className="btn btn-secondary btn-sm">
                      <Plus size={14} />
                      <span>Add</span>
                    </button>
                  </form>
                )}
              </section>
            );
          })}
          <PaginationBar
            page={page}
            pageSize={PLAN_PAGE_SIZE}
            hasMore={hasMore}
            onPageChange={setPage}
          />
        </div>
      )}

      {genOpen && (
        <div className="modal-backdrop" onClick={() => setGenOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Generate onboarding plan">
            <h2 style={{ fontSize: '1.3rem', marginBottom: '0.5rem' }}>AI-Assisted 30-60-90 Onboarding Plan</h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Generates a structured draft based on role and department. You can edit or delete any task afterward.
            </p>
            <form onSubmit={handleGenerate} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-field">
                <label className="form-label">Employee *</label>
                <select className="form-select" value={genForm.employee_id} onChange={(e) => setGenForm({ ...genForm, employee_id: e.target.value })}>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.designation} · {emp.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Experience Level</label>
                  <select className="form-select" value={genForm.experience_level} onChange={(e) => setGenForm({ ...genForm, experience_level: e.target.value })}>
                    <option value="Junior">Junior</option>
                    <option value="Mid-Level">Mid-Level</option>
                    <option value="Senior">Senior</option>
                    <option value="Lead / Executive">Lead / Executive</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Mentor Name</label>
                  <input className="form-input" value={genForm.mentor_name} onChange={(e) => setGenForm({ ...genForm, mentor_name: e.target.value })} />
                </div>
              </div>
              <div className="form-field">
                <label className="form-label">Focus Areas</label>
                <input className="form-input" placeholder="Architecture, stakeholder alignment..." value={genForm.focus_areas} onChange={(e) => setGenForm({ ...genForm, focus_areas: e.target.value })} />
              </div>
              <div className="form-field">
                <label className="form-label">Custom Notes</label>
                <textarea className="form-textarea" rows={2} value={genForm.custom_notes} onChange={(e) => setGenForm({ ...genForm, custom_notes: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setGenOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Generating...' : 'Generate Plan'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
