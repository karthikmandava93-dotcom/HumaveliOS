import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckSquare,
  Radar,
  RefreshCw,
  ShieldCheck,
  Target,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  AlertBanner,
  LoadingPanel,
  PageHeader,
  PersonCell,
  StatusBadge,
} from '../../components/workspace/WorkspaceUI';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export function OverviewPage() {
  const { user } = useAuth();
  const role = user?.role || 'employee';

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const load = useCallback(async () => {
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
        const [analytics, onboarding, goals, recruitment, friction] = await Promise.all(reqs);
        setData({ analytics, onboarding, goals, recruitment, friction: friction || null });
      }
    } catch (err) {
      setError(err.message || 'Could not load workspace overview.');
    } finally {
      setLoading(false);
    }
  }, [role]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return <LoadingPanel message="Loading workspace metrics..." />;
  }

  if (error) {
    return <AlertBanner tone="error" message={error} />;
  }

  if (role === 'employee') {
    const { profile, profileError, goals, onboarding } = data || {};
    return (
      <>
        <PageHeader
          title="My Employee Portal"
          subtitle="Your personal profile, onboarding progress and assigned performance goals."
          actions={
            <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
          }
        />

        {profileError && <AlertBanner tone="info" message={profileError} />}

        {profile && (
          <div
            className="surface-card"
            style={{
              padding: '1rem 1.15rem',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
              gap: '1rem',
              alignItems: 'center',
            }}
          >
            <div>
              <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginBottom: '0.35rem' }}>
                Employee
              </div>
              <PersonCell name={profile.full_name} subtitle={profile.employee_id} />
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Role &amp; Department
              </div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem', marginTop: '0.2rem' }}>{profile.designation}</div>
              <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{profile.department}</div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Manager
              </div>
              <div style={{ fontWeight: 600, fontSize: '0.88rem', marginTop: '0.2rem' }}>
                {profile.manager || 'Not assigned'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Status
              </div>
              <div style={{ marginTop: '0.25rem' }}>
                <StatusBadge label={profile.status} tone={profile.is_active ? 'active' : 'neutral'} />
              </div>
            </div>
          </div>
        )}

        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">My Goals</div>
            <div className="kpi-tile-value">{goals ? goals.total_goals : '—'}</div>
            <div className="kpi-tile-sub">
              {goals
                ? `${goals.completed_goals} completed · ${goals.under_review_goals ?? 0} in review · ${goals.average_progress}% avg`
                : 'No linked goals'}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Onboarding Progress</div>
            <div className="kpi-tile-value">{onboarding ? `${onboarding.progress}%` : '—'}</div>
            <div className="kpi-tile-sub">{onboarding ? onboarding.status : 'No active onboarding plan'}</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.85rem' }}>
          <Link
            to="/app/goals"
            className="surface-card"
            style={{
              padding: '1rem 1.15rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span className="ws-icon-btn" aria-hidden="true">
                <Target size={15} color="var(--brand-primary)" />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>My Goals</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  View assigned objectives &amp; current status
                </div>
              </div>
            </div>
            <ArrowRight size={15} color="var(--text-muted)" />
          </Link>

          <Link
            to="/app/onboarding"
            className="surface-card"
            style={{
              padding: '1rem 1.15rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '0.75rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <span className="ws-icon-btn" aria-hidden="true">
                <CheckSquare size={15} color="var(--brand-primary)" />
              </span>
              <div>
                <div style={{ fontWeight: 600, fontSize: '0.9rem' }}>My Onboarding</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                  Track 30-60-90 day milestones &amp; tasks
                </div>
              </div>
            </div>
            <ArrowRight size={15} color="var(--text-muted)" />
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
    const teamFindings = teamFriction?.findings || [];

    return (
      <>
        <PageHeader
          title="Manager Workspace"
          count={mw?.team_count ?? 0}
          subtitle="Direct reports, team goals, onboarding progress and friction signals scoped to your team."
          actions={
            <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
          }
        />

        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Direct Reports</div>
            <div className="kpi-tile-value">{mw?.team_count ?? 0}</div>
            <div className="kpi-tile-sub">Scoped to your team</div>
          </div>

          <div className="app-kpi-card">
            <div className="kpi-tile-label">Team Onboarding</div>
            <div className="kpi-tile-value">{teamOnb.total_plans ?? 0}</div>
            <div className="kpi-tile-sub">
              Avg {teamOnb.average_progress ?? 0}% · {teamOnb.needs_attention_count ?? 0} attention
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

        <div style={{ display: 'grid', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <h2 style={{ fontSize: '1.02rem', fontWeight: 600 }}>Direct Reports</h2>
            <Link to="/app/employees" className="btn btn-secondary btn-sm">
              <span>View Team Directory</span>
              <ArrowRight size={13} />
            </Link>
          </div>
          {teamMembers.length === 0 ? (
            <div className="surface-card" style={{ padding: '1rem', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              No direct reports are currently assigned to your manager profile.
            </div>
          ) : (
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>
                      <span className="ws-th-inner"><Users size={13} /> Team Member</span>
                    </th>
                    <th>Designation</th>
                    <th>
                      <span className="ws-th-inner"><Building2 size={13} /> Department</span>
                    </th>
                    <th>Location</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {teamMembers.map((emp) => (
                    <tr key={emp.id}>
                      <td>
                        <PersonCell name={emp.full_name} subtitle={`${emp.employee_id} · ${emp.email}`} />
                      </td>
                      <td>{emp.designation}</td>
                      <td>{emp.department}</td>
                      <td style={{ color: 'var(--text-secondary)' }}>{emp.location || '—'}</td>
                      <td>
                        <StatusBadge label={emp.status} tone={emp.is_active ? 'active' : 'neutral'} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem' }}>
          <div className="surface-card" style={{ padding: '1rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ fontSize: '0.98rem', fontWeight: 600 }}>Team Onboarding Progress</h2>
              <Link to="/app/onboarding" className="btn btn-ghost btn-sm">Open</Link>
            </div>
            {teamPlans.length === 0 ? (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No active team onboarding plans.</p>
            ) : (
              teamPlans.map((p) => (
                <div
                  key={p.id}
                  style={{
                    padding: '0.65rem 0.75rem',
                    borderRadius: 8,
                    background: 'var(--bg-page)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 600 }}>
                    <span>{p.employee_name}</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{p.progress}%</span>
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                    {p.role_title} · {p.status}
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="surface-card" style={{ padding: '1rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Radar size={15} color="var(--brand-primary)" />
                <h2 style={{ fontSize: '0.98rem', fontWeight: 600 }}>Team Friction Signals</h2>
              </div>
              <Link to="/app/friction-radar" className="btn btn-ghost btn-sm">Triage</Link>
            </div>
            {teamFindings.length === 0 ? (
              <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No open friction signals for your team.</p>
            ) : (
              teamFindings.slice(0, 5).map((f) => (
                <div
                  key={f.id}
                  style={{
                    padding: '0.65rem 0.75rem',
                    borderRadius: 8,
                    background: 'var(--bg-page)',
                    border: '1px solid var(--border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.83rem' }}>{f.title}</strong>
                    <StatusBadge
                      label={f.severity}
                      tone={f.severity === 'Critical' ? 'critical' : f.severity === 'High' ? 'high' : 'info'}
                    />
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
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

  const { analytics, onboarding, goals, recruitment, friction } = data || {};
  return (
    <>
      <PageHeader
        title="Workforce Overview"
        subtitle="Live operational metrics, hiring throughput, onboarding velocity and friction alerts."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
        }
      />

      <div className="app-kpi-grid">
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Total Employees</div>
          <div className="kpi-tile-value">{analytics?.total_employees ?? 0}</div>
          <div className="kpi-tile-sub">
            {analytics?.active_employees ?? 0} active ({analytics?.active_rate ?? 0}%)
          </div>
        </div>

        <div className="app-kpi-card">
          <div className="kpi-tile-label">Onboarding Plans</div>
          <div className="kpi-tile-value">{onboarding?.total_plans ?? 0}</div>
          <div className="kpi-tile-sub">
            Avg {onboarding?.average_progress ?? 0}% · {onboarding?.needs_attention_count ?? 0} attention
          </div>
        </div>

        <div className="app-kpi-card">
          <div className="kpi-tile-label">Open Hiring Pipeline</div>
          <div className="kpi-tile-value">{recruitment?.open_pipeline ?? 0}</div>
          <div className="kpi-tile-sub">
            {recruitment?.total_candidates ?? 0} total · {recruitment?.hired_candidates ?? 0} hired
          </div>
        </div>

        <div className="app-kpi-card">
          <div className="kpi-tile-label">Performance Goals</div>
          <div className="kpi-tile-value">{goals?.total_goals ?? 0}</div>
          <div className="kpi-tile-sub">
            {goals?.completed_goals ?? 0} completed · {goals?.average_progress ?? 0}% avg
          </div>
        </div>

        {friction && (
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Friction Signals</div>
            <div
              className="kpi-tile-value"
              style={{ color: friction.summary.total_findings > 0 ? 'var(--status-danger)' : 'var(--status-success)' }}
            >
              {friction.summary.total_findings}
            </div>
            <div className="kpi-tile-sub">
              {friction.summary.critical_findings} critical · {friction.summary.high_priority} high
            </div>
          </div>
        )}
      </div>

      {friction && friction.findings.length > 0 && (
        <div style={{ display: 'grid', gap: '0.65rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Radar size={16} color="var(--brand-primary)" />
              <h2 style={{ fontSize: '1.02rem', fontWeight: 600 }}>Priority Friction Signals</h2>
            </div>
            <Link to="/app/friction-radar" className="btn btn-secondary btn-sm">
              <span>Triage in Friction Radar</span>
              <ArrowRight size={13} />
            </Link>
          </div>

          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Finding</th>
                  <th>Severity</th>
                  <th>Status</th>
                  <th>
                    <span className="ws-th-inner"><UserCheck size={13} /> Owner</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {friction.findings.slice(0, 5).map((f) => (
                  <tr key={f.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{f.title}</div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{f.evidence}</div>
                    </td>
                    <td>
                      <StatusBadge
                        label={f.severity}
                        tone={f.severity === 'Critical' ? 'critical' : f.severity === 'High' ? 'high' : 'info'}
                      />
                    </td>
                    <td>
                      <StatusBadge
                        label={f.action.status.replace('_', ' ')}
                        tone={f.action.status === 'resolved' ? 'resolved' : f.action.status === 'in_progress' ? 'in-progress' : 'open'}
                      />
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>{f.action.owner || 'Unassigned'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {analytics?.insights?.length > 0 && (
        <div className="surface-card" style={{ padding: '1rem 1.15rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <ShieldCheck size={15} color="var(--brand-primary)" />
            <h2 style={{ fontSize: '0.98rem', fontWeight: 600 }}>Workforce Insights</h2>
          </div>
          {analytics.insights.map((ins, i) => (
            <AlertBanner
              key={i}
              tone={ins.type === 'attention' ? 'error' : 'info'}
              message={`${ins.title}: ${ins.message}`}
            />
          ))}
        </div>
      )}
    </>
  );
}
