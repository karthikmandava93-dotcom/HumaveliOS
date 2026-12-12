import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckSquare,
  Eye,
  Plus,
  Sparkles,
  Trash2,
  UserCheck,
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

export function OnboardingPage() {
  const { user } = useAuth();
  const role = user?.role || 'employee';
  const canManage = ['admin', 'hr', 'manager'].includes(role);

  const [plans, setPlans] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [viewMode, setViewMode] = useState('list');
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedPlan, setSelectedPlan] = useState(null);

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

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const reqs = [apiRequest('/onboarding')];
      if (canManage) {
        reqs.push(apiRequest('/employees/search'));
      }
      const [planList, empList] = await Promise.all(reqs);
      setPlans(planList);
      setSelectedPlan((prev) => (prev ? planList.find((p) => p.id === prev.id) || null : null));
      if (empList) {
        setEmployees(empList);
        if (empList.length > 0) {
          setGenForm((prev) => (prev.employee_id ? prev : { ...prev, employee_id: String(empList[0].id) }));
        }
      }
    } catch (err) {
      setError(err.message || 'Could not load onboarding plans.');
    } finally {
      setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredPlans = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return plans.filter((p) => {
      if (statusFilter !== 'All' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (p.employee_name || '').toLowerCase().includes(q) ||
        (p.role_title || '').toLowerCase().includes(q) ||
        (p.department || '').toLowerCase().includes(q) ||
        (p.mentor_name || '').toLowerCase().includes(q)
      );
    });
  }, [plans, statusFilter, searchQuery]);

  const stats = useMemo(() => {
    const total = plans.length;
    const completed = plans.filter((p) => p.status === 'Completed').length;
    const avgProgress = total ? Math.round(plans.reduce((s, p) => s + (p.progress || 0), 0) / total) : 0;
    const totalTasks = plans.reduce((s, p) => s + (p.tasks?.length || 0), 0);
    const doneTasks = plans.reduce((s, p) => s + (p.tasks?.filter((t) => t.is_completed).length || 0), 0);
    return { total, completed, avgProgress, totalTasks, doneTasks };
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
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not generate onboarding plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTask = async (task) => {
    setError('');
    try {
      await apiRequest(`/onboarding/tasks/${task.id}`, {
        method: 'PATCH',
        body: { is_completed: !task.is_completed },
      });
      await loadData();
    } catch (err) {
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
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not add task.');
    }
  };

  const handleDeleteTask = async (taskId) => {
    setError('');
    try {
      await apiRequest(`/onboarding/tasks/${taskId}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not remove task.');
    }
  };

  const renderPlanChecklist = (plan) => (
    <section
      key={plan.id}
      className="surface-card"
      style={{ padding: '1rem 1.15rem', display: 'grid', gap: '0.85rem' }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'center' }}>
        <PersonCell
          name={plan.employee_name}
          subtitle={`${plan.role_title} · ${plan.department} · Mentor: ${plan.mentor_name || 'Unassigned'}`}
          photoUrl={plan.employee_photo_url}
          email={plan.employee_email}
        />
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <StatusBadge label={`${plan.progress}% complete`} tone="info" dot={false} />
          <StatusBadge
            label={plan.status}
            tone={plan.status === 'Completed' ? 'resolved' : 'in-progress'}
          />
        </div>
      </div>

      {plan.ai_summary && (
        <div
          style={{
            padding: '0.7rem 0.85rem',
            borderRadius: 8,
            background: 'var(--bg-page)',
            border: '1px solid var(--border-subtle)',
            fontSize: '0.82rem',
            color: 'var(--text-secondary)',
          }}
        >
          {plan.ai_summary}
        </div>
      )}

      <div style={{ display: 'grid', gap: '0.4rem' }}>
        {plan.tasks.map((task) => (
          <div
            key={task.id}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.65rem',
              padding: '0.55rem 0.75rem',
              borderRadius: 8,
              border: '1px solid var(--border-subtle)',
              background: task.is_completed ? 'var(--bg-page)' : 'var(--bg-surface)',
            }}
          >
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', cursor: 'pointer', flex: 1 }}>
              <input
                type="checkbox"
                checked={task.is_completed}
                onChange={() => handleToggleTask(task)}
              />
              <div>
                <div
                  style={{
                    fontSize: '0.84rem',
                    fontWeight: 500,
                    textDecoration: task.is_completed ? 'line-through' : 'none',
                    color: task.is_completed ? 'var(--text-muted)' : 'var(--text-primary)',
                  }}
                >
                  {task.title}
                </div>
                <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  {task.phase.replace('_', ' ')} · {task.category} · Due Day {task.due_day}
                </div>
              </div>
            </label>

            {canManage && (
              <button
                type="button"
                className="ws-icon-btn ws-icon-btn--ghost ws-icon-btn--danger"
                onClick={() => handleDeleteTask(task.id)}
                title="Remove task"
                aria-label={`Remove ${task.title}`}
              >
                <Trash2 size={14} />
              </button>
            )}
          </div>
        ))}
      </div>

      {canManage && (
        <form onSubmit={(e) => handleAddTask(e, plan.employee_id)} style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            className="form-input"
            placeholder="Add custom Day-30 task..."
            value={taskDrafts[plan.employee_id] || ''}
            onChange={(e) => setTaskDrafts((prev) => ({ ...prev, [plan.employee_id]: e.target.value }))}
          />
          <button type="submit" className="btn btn-secondary btn-sm">
            <Plus size={13} />
            <span>Add</span>
          </button>
        </form>
      )}
    </section>
  );

  const hasFilters = statusFilter !== 'All' || searchQuery.trim() !== '';

  return (
    <>
      <PageHeader
        title={role === 'employee' ? 'My Onboarding' : role === 'manager' ? 'Team Onboarding' : '30-60-90 Day Onboarding'}
        count={filteredPlans.length}
        subtitle="AI-assisted onboarding roadmaps reviewed, edited and tracked with human oversight."
        actions={
          canManage &&
          employees.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setGenOpen(true)}>
              <Sparkles size={14} />
              <span>Suggest 30-60-90 Plan</span>
            </button>
          )
        }
      />

      <AlertBanner tone="error" message={error} />
      <AlertBanner tone="success" message={notice} />

      <div className="app-kpi-grid">
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Active Plans</div>
          <div className="kpi-tile-value">{stats.total}</div>
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Completed Plans</div>
          <div className="kpi-tile-value" style={{ color: 'var(--status-success)' }}>{stats.completed}</div>
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Tasks Completed</div>
          <div className="kpi-tile-value">{stats.doneTasks}/{stats.totalTasks}</div>
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Average Progress</div>
          <div className="kpi-tile-value">{stats.avgProgress}%</div>
        </div>
      </div>

      <div className="ws-controls-bar">
        <div className="ws-filter-bar">
          <ViewTabs
            value={viewMode}
            onChange={setViewMode}
            options={[
              { id: 'list', label: 'Checklist' },
              { id: 'table', label: 'Table' },
            ]}
          />

          <FilterChip icon={UserCheck} label="Status">
            <select
              aria-label="Filter onboarding by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="All">All</option>
              <option value="Not Started">Not Started</option>
              <option value="In Progress">In Progress</option>
              <option value="On Track">On Track</option>
              <option value="Needs Attention">Needs Attention</option>
              <option value="Completed">Completed</option>
            </select>
          </FilterChip>

          {hasFilters && (
            <ResetFiltersButton
              onClick={() => {
                setStatusFilter('All');
                setSearchQuery('');
              }}
            />
          )}
        </div>

        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search employee, role, mentor..."
        />
      </div>

      {loading ? (
        <LoadingPanel message="Loading onboarding plans..." />
      ) : filteredPlans.length === 0 ? (
        <EmptyPanel
          icon={CheckSquare}
          title="No onboarding plans yet"
          description={
            canManage
              ? 'Select an employee to generate a tailored 30-60-90 day onboarding roadmap.'
              : 'No onboarding plan is currently assigned to your account.'
          }
        />
      ) : viewMode === 'table' ? (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th><span className="ws-th-inner"><Users size={13} /> Employee</span></th>
                <th><span className="ws-th-inner"><Building2 size={13} /> Role &amp; Dept</span></th>
                <th>Mentor</th>
                <th>Progress</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredPlans.map((plan) => {
                const done = plan.tasks.filter((t) => t.is_completed).length;
                return (
                  <tr key={plan.id}>
                    <td>
                      <PersonCell
                        name={plan.employee_name}
                        subtitle={`${done}/${plan.tasks.length} tasks`}
                        photoUrl={plan.employee_photo_url}
                        email={plan.employee_email}
                      />
                    </td>
                    <td>
                      <div style={{ fontWeight: 500 }}>{plan.role_title}</div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{plan.department}</div>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{plan.mentor_name || 'Unassigned'}</td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{plan.progress}%</td>
                    <td>
                      <StatusBadge
                        label={plan.status}
                        tone={plan.status === 'Completed' ? 'resolved' : 'in-progress'}
                      />
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                        <button
                          type="button"
                          className="ws-icon-btn ws-icon-btn--ghost"
                          onClick={() => setSelectedPlan(plan)}
                          title="Open checklist drawer"
                        >
                          <Eye size={14} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ display: 'grid', gap: '1rem' }}>
          {filteredPlans.map((plan) => renderPlanChecklist(plan))}
        </div>
      )}

      <Drawer
        open={Boolean(selectedPlan)}
        onClose={() => setSelectedPlan(null)}
        title={selectedPlan?.employee_name || 'Onboarding Plan'}
        subtitle={selectedPlan ? `${selectedPlan.role_title} · ${selectedPlan.department}` : ''}
        badges={
          selectedPlan && (
            <>
              <StatusBadge label={`${selectedPlan.progress}% complete`} tone="info" dot={false} />
              <StatusBadge
                label={selectedPlan.status}
                tone={selectedPlan.status === 'Completed' ? 'resolved' : 'in-progress'}
              />
            </>
          )
        }
      >
        {selectedPlan && renderPlanChecklist(selectedPlan)}
      </Drawer>

      <Modal
        open={genOpen}
        onClose={() => setGenOpen(false)}
        title="AI-Assisted 30-60-90 Onboarding Plan"
        subtitle="Generates a structured draft based on role and department. You can edit or delete any task afterward."
      >
        <form onSubmit={handleGenerate} style={{ display: 'grid', gap: '0.85rem' }}>
          <div className="form-field">
            <label className="form-label">Employee *</label>
            <select
              className="form-select"
              value={genForm.employee_id}
              onChange={(e) => setGenForm({ ...genForm, employee_id: e.target.value })}
            >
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
              <select
                className="form-select"
                value={genForm.experience_level}
                onChange={(e) => setGenForm({ ...genForm, experience_level: e.target.value })}
              >
                <option value="Junior">Junior</option>
                <option value="Mid-Level">Mid-Level</option>
                <option value="Senior">Senior</option>
                <option value="Lead / Executive">Lead / Executive</option>
              </select>
            </div>
            <div className="form-field">
              <label className="form-label">Mentor Name</label>
              <input
                className="form-input"
                value={genForm.mentor_name}
                onChange={(e) => setGenForm({ ...genForm, mentor_name: e.target.value })}
              />
            </div>
          </div>
          <div className="form-field">
            <label className="form-label">Focus Areas</label>
            <input
              className="form-input"
              placeholder="API reliability, customer onboarding..."
              value={genForm.focus_areas}
              onChange={(e) => setGenForm({ ...genForm, focus_areas: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Leadership Notes</label>
            <textarea
              rows={2}
              className="form-textarea"
              value={genForm.custom_notes}
              onChange={(e) => setGenForm({ ...genForm, custom_notes: e.target.value })}
            />
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setGenOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>
              {saving ? 'Generating...' : 'Generate Draft Plan'}
            </button>
          </div>
        </form>
      </Modal>
    </>
  );
}
