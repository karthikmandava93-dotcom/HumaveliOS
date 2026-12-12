import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowRight, Radar, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export function OverviewPage() {
  const { user } = useAuth();
  const role = user?.role || 'employee';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      if (role === 'employee') {
        const [profileRes, goalsRes, onboardingRes] = await Promise.allSettled([
          apiRequest('/employees/me'),
          apiRequest('/goals/summary'),
          apiRequest('/onboarding'),
        ]);
        setData({
          profile: profileRes.status === 'fulfilled' ? profileRes.value : null,
          profileError: profileRes.status === 'rejected' ? profileRes.reason.message : '',
          goals: goalsRes.status === 'fulfilled' ? goalsRes.value : null,
          onboarding: onboardingRes.status === 'fulfilled' ? onboardingRes.value[0] || null : null,
        });
      } else if (role === 'manager') {
        const workspace = await apiRequest('/manager/workspace');
        setData({ managerWorkspace: workspace });
      } else {
        const reqs = [
          apiRequest('/analytics/summary'),
          apiRequest('/onboarding/summary'),
          apiRequest('/goals/summary'),
          apiRequest('/recruitment/summary'),
          apiRequest('/people-friction'),
        ];
        const results = await Promise.allSettled(reqs);
        const [analytics, onboarding, goals, recruitment, friction] = results.map(
          (result) => result.status === 'fulfilled' ? result.value : null
        );
        const unavailable = ['Employees', 'Onboarding', 'Performance', 'Recruitment', 'Friction Radar']
          .filter((_, index) => results[index].status === 'rejected');
        setData({ analytics, onboarding, goals, recruitment, friction, unavailable });
      }
    } catch (err) {
      setError(err.message || 'Could not load workspace overview.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [role]);

  if (loading) {
    return (
      <div className="workspace-loading" role="status" aria-live="polite">
        <div><h1 className="app-page-title">Workspace overview</h1><p style={{ color: 'var(--text-secondary)', marginTop: 6 }}>Loading your workspace metrics…</p></div>
        <div className="app-kpi-grid" aria-hidden="true">{[0, 1, 2, 3].map((i) => <div key={i} className="workspace-skeleton" />)}</div>
        <div className="workspace-skeleton" aria-hidden="true" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="app-alert app-alert--error" role="alert">
        <AlertCircle size={17} />
        <span style={{ flex: 1 }}>{error}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}><RefreshCw size={14} /> Retry</button>
      </div>
    );
  }

  if (role === 'employee') {
    const { profile, profileError, goals, onboarding } = data || {};
    return (
      <>
        <div className="app-page-header">
          <div>
            <h1 className="app-page-title">My Employee Portal</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
              Your personal profile, onboarding progress and assigned performance goals.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>

        {profileError && (
          <div className="app-alert app-alert--info">{profileError}</div>
        )}

        {profile && (
          <div className="surface-card" style={{ padding: '1.5rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div>
              <div className="kpi-tile-label">Employee</div>
              <div style={{ fontWeight: 700, fontSize: '1.05rem', marginTop: '0.2rem' }}>{profile.full_name}</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{profile.employee_id}</div>
            </div>
            <div>
              <div className="kpi-tile-label">Department &amp; Role</div>
              <div style={{ fontWeight: 600, marginTop: '0.2rem' }}>{profile.designation}</div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>{profile.department}</div>
            </div>
            <div>
              <div className="kpi-tile-label">Manager</div>
              <div style={{ fontWeight: 600, marginTop: '0.2rem' }}>{profile.manager || 'Not assigned'}</div>
            </div>
            <div>
              <div className="kpi-tile-label">Status</div>
              <div style={{ marginTop: '0.3rem' }}>
                <span className={`status-pill ${profile.is_active ? 'status-pill--active' : 'status-pill--neutral'}`}>
                  {profile.status}
                </span>
              </div>
            </div>
          </div>
        )}

        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">My Goals</div>
            <div className="kpi-tile-value">{goals ? goals.total_goals : '—'}</div>
            <div className="kpi-tile-sub">
              {goals ? `${goals.completed_goals} completed · ${goals.average_progress}% avg` : 'Goals unavailable'}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Onboarding Progress</div>
            <div className="kpi-tile-value">{onboarding ? `${onboarding.progress}%` : '—'}</div>
            <div className="kpi-tile-sub">{onboarding ? onboarding.status : 'No active onboarding plan'}</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
          <Link to="/app/onboarding" className="btn btn-primary btn-sm">
            <span>Open My Onboarding</span>
            <ArrowRight size={14} />
          </Link>
          <Link to="/app/goals" className="btn btn-secondary btn-sm">
            <span>Open My Goals</span>
            <ArrowRight size={14} />
          </Link>
        </div>
      </>
    );
  }

  if (role === 'manager') {
    const mw = data?.managerWorkspace;
    const teamMembers = mw?.team_members || [];
    const teamGoals = mw?.team_goals_summary || {};
    const teamOnb = mw?.team_onboarding_summary || {};
    const teamPlans = mw?.team_onboarding_plans || [];
    const teamFriction = mw?.team_friction;
    const teamFindings = (teamFriction?.findings || []).filter(f => f.action?.status !== 'resolved');

    return (
      <>
        <div className="app-page-header">
          <div>
            <h1 className="app-page-title">Manager Workspace</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
              Direct reports, team goals, onboarding progress and friction signals for your team.
            </p>
          </div>
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        </div>

        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Direct Reports</div>
            <div className="kpi-tile-value">{mw?.team_count ?? 0}</div>
            <div className="kpi-tile-sub">Scoped to your team only</div>
          </div>

          <div className="app-kpi-card">
            <div className="kpi-tile-label">Team Onboarding</div>
            <div className="kpi-tile-value">{teamOnb.total_plans ?? 0}</div>
            <div className="kpi-tile-sub">
              Avg progress {teamOnb.average_progress ?? 0}% · {teamOnb.needs_attention_count ?? 0} attention
            </div>
          </div>

          <div className="app-kpi-card">
            <div className="kpi-tile-label">Team Goals</div>
            <div className="kpi-tile-value">{teamGoals.total_goals ?? 0}</div>
            <div className="kpi-tile-sub">
              {teamGoals.completed_goals ?? 0} completed · {teamGoals.average_progress ?? 0}% avg
            </div>
          </div>

          <div className="app-kpi-card">
            <div className="kpi-tile-label">Team Friction Signals</div>
            <div
              className="kpi-tile-value"
              style={{ color: teamFindings.length > 0 ? 'var(--status-danger)' : 'var(--status-success)' }}
            >
              {teamFindings.length}
            </div>
            <div className="kpi-tile-sub">
              {teamFriction?.summary?.critical_findings ?? 0} critical · {teamFriction?.summary?.high_priority ?? 0} high
            </div>
          </div>
        </div>

        <div className="surface-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <h2 style={{ fontSize: '1.15rem' }}>My Team List</h2>
            <Link to="/app/employees" className="btn btn-secondary btn-sm">
              <span>View Team Details</span>
              <ArrowRight size={14} />
            </Link>
          </div>
          {teamMembers.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              No direct reports are currently assigned to your manager profile.
            </p>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Team Member</th>
                    <th>Designation</th>
                    <th>Department</th>
                    <th>Location</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {teamMembers.map((emp) => (
                    <tr key={emp.id}>
                      <td>
                        <strong>{emp.full_name}</strong>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {emp.employee_id} · {emp.email}
                        </div>
                      </td>
                      <td>{emp.designation}</td>
                      <td>{emp.department}</td>
                      <td>{emp.location || '—'}</td>
                      <td>
                        <span className={`status-pill ${emp.is_active ? 'status-pill--active' : 'status-pill--neutral'}`}>
                          {emp.status}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.25rem' }}>
          <div className="surface-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '1.1rem' }}>Team Onboarding Progress</h2>
              <Link to="/app/onboarding" className="btn btn-ghost btn-sm">Open</Link>
            </div>
            {teamPlans.length === 0 ? (
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>No active team onboarding plans.</p>
            ) : (
              teamPlans.map((p) => (
                <div key={p.id} style={{ padding: '0.75rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-page)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.88rem', fontWeight: 600 }}>
                    <span>{p.employee_name}</span>
                    <span>{p.progress}%</span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    {p.role_title} · {p.status}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="surface-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Radar size={17} color="var(--brand-primary)" />
                <h2 style={{ fontSize: '1.1rem' }}>Team Friction Signals</h2>
              </div>
              <Link to="/app/friction-radar" className="btn btn-ghost btn-sm">Triage</Link>
            </div>
            {teamFindings.length === 0 ? (
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>No open friction signals for your team.</p>
            ) : (
              teamFindings.slice(0, 5).map((f) => (
                <div key={f.id} style={{ padding: '0.75rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-page)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.86rem' }}>{f.title}</strong>
                    <span className={`status-pill ${(f.priority?.level || f.severity) === 'Critical' ? 'status-pill--critical' : (f.priority?.level || f.severity) === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                      {f.priority?.level || f.severity}{f.priority?.score != null ? ` · ${f.priority.score}` : ''}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                    {f.evidence}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </>
    );
  }

  const { analytics, onboarding, goals, recruitment, friction, unavailable } = data || {};
  const activeFindings = (friction?.findings || []).filter(f => f.action?.status !== 'resolved');
  return (
    <>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Workforce Overview</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            Live operational metrics from your HumaveliOS database.
          </p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
          <RefreshCw size={14} />
          <span>Refresh</span>
        </button>
      </div>

      {unavailable?.length > 0 && (
        <div className="app-alert app-alert--info" role="status">
          <AlertCircle size={17} />
          <span>Unavailable: {unavailable.join(', ')}. Use Refresh to retry.</span>
        </div>
      )}
      <div className="app-kpi-grid">
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Total Employees</div>
          <div className="kpi-tile-value">{analytics?.total_employees ?? '—'}</div>
          <div className="kpi-tile-sub">
            {analytics?.active_employees ?? '—'} active ({analytics?.active_rate ?? '—'}%)
          </div>
        </div>

        <div className="app-kpi-card">
          <div className="kpi-tile-label">Onboarding Plans</div>
          <div className="kpi-tile-value">{onboarding?.total_plans ?? '—'}</div>
          <div className="kpi-tile-sub">
            Avg progress {onboarding?.average_progress ?? '—'}% · {onboarding?.needs_attention_count ?? '—'} attention
          </div>
        </div>

        <div className="app-kpi-card">
          <div className="kpi-tile-label">Open Hiring Pipeline</div>
          <div className="kpi-tile-value">{recruitment?.open_pipeline ?? '—'}</div>
          <div className="kpi-tile-sub">
            {recruitment?.total_candidates ?? '—'} total · {recruitment?.hired_candidates ?? '—'} hired
          </div>
        </div>

        <div className="app-kpi-card">
          <div className="kpi-tile-label">Performance Goals</div>
          <div className="kpi-tile-value">{goals?.total_goals ?? '—'}</div>
          <div className="kpi-tile-sub">
            {goals?.completed_goals ?? '—'} completed · {goals?.average_progress ?? '—'}% avg
          </div>
        </div>

        {friction && (
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Active Friction Findings</div>
            <div className="kpi-tile-value" style={{ color: activeFindings.length > 0 ? 'var(--status-danger)' : 'var(--status-success)' }}>
              {activeFindings.length}
            </div>
            <div className="kpi-tile-sub">
              {friction.summary.critical_findings} critical · {friction.summary.high_priority} high
            </div>
          </div>
        )}
      </div>

      {friction && activeFindings.length > 0 && (
        <div className="surface-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Radar size={18} color="var(--brand-primary)" />
              <h2 style={{ fontSize: '1.15rem' }}>Top Friction Signals</h2>
            </div>
            <Link to="/app/friction-radar" className="btn btn-secondary btn-sm">
              <span>Triage in Friction Radar</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Finding</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>Owner</th>
                </tr>
              </thead>
              <tbody>
                {activeFindings.slice(0, 5).map((f) => (
                  <tr key={f.id}>
                    <td>
                      <strong>{f.title}</strong>
                      <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{f.evidence}</div>
                    </td>
                    <td>
                      <span className={`status-pill ${(f.priority?.level || f.severity) === 'Critical' ? 'status-pill--critical' : (f.priority?.level || f.severity) === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                        {f.priority?.level || f.severity}{f.priority?.score != null ? ` · ${f.priority.score}` : ''}
                      </span>
                    </td>
                    <td>
                      <span className={`status-pill status-pill--${f.action.status.replace('_', '-')}`}>
                        {f.action.status.replace('_', ' ')}
                      </span>
                    </td>
                    <td>{f.action.owner || 'Unassigned'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {analytics?.insights?.length > 0 && (
        <div className="surface-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <h2 style={{ fontSize: '1.12rem' }}>Workforce Insights</h2>
          {analytics.insights.map((ins, i) => (
            <div
              key={i}
              className={`app-alert ${ins.type === 'attention' ? 'app-alert--error' : 'app-alert--info'}`}
            >
              <div>
                <strong>{ins.title}:</strong> {ins.message}
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
