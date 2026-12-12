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
  UserPen,
  Users,
} from 'lucide-react';
import { Avatar } from '../../components/workspace/Avatar';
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
          subtitle="Your professional identity, assigned goals and 30-60-90 onboarding milestones."
          actions={
            <>
              <Link to="/app/profile" className="btn btn-secondary btn-sm">
                <UserPen size={13} />
                <span>My Profile</span>
              </Link>
              <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
                <RefreshCw size={13} />
                <span>Refresh</span>
              </button>
            </>
          }
        />

        {profileError && <AlertBanner tone="info" message={profileError} />}

        <div className="hv-editorial-split">
          <div className="hv-editorial-panel">
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
              <Avatar
                src={user?.photo_url || profile?.photo_url}
                name={profile?.full_name || user?.full_name || user?.email}
                email={user?.email}
                size="lg"
                ring
              />
              <div>
                <div style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--signal-amber)', fontWeight: 600 }}>
                  Employee Identity
                </div>
                <h2 style={{ fontSize: '1.3rem', marginTop: '0.15rem' }}>
                  {profile?.full_name || user?.full_name || user?.email}
                </h2>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', marginTop: '0.15rem' }}>
                  {profile ? `${profile.designation} · ${profile.department}` : user?.designation || 'Team Member'}
                </div>
              </div>
            </div>

            {profile && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.85rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.82rem' }}>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Employee ID</div>
                  <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{profile.employee_id}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Reporting Manager</div>
                  <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{profile.manager || 'Not assigned'}</div>
                </div>
                <div>
                  <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Status</div>
                  <div style={{ marginTop: '0.2rem' }}>
                    <StatusBadge label={profile.status} tone={profile.is_active ? 'active' : 'neutral'} />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="app-kpi-grid" style={{ gridTemplateColumns: '1fr' }}>
            <div className="app-kpi-card">
              <div className="kpi-tile-label">My Assigned Goals</div>
              <div className="kpi-tile-value">{goals ? goals.total_goals : '—'}</div>
              <div className="kpi-tile-sub">
                {goals
                  ? `${goals.completed_goals} completed · ${goals.under_review_goals ?? 0} under review · ${goals.average_progress}% avg`
                  : 'No linked goals'}
              </div>
            </div>
            <div className="app-kpi-card">
              <div className="kpi-tile-label">Onboarding Progress</div>
              <div className="kpi-tile-value">{onboarding ? `${onboarding.progress}%` : '—'}</div>
              <div className="kpi-tile-sub">{onboarding ? onboarding.status : 'No active onboarding plan'}</div>
            </div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.85rem' }}>
          <Link
            to="/app/goals"
            className="surface-card"
            style={{
              padding: '1.05rem 1.2rem',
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
                <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>My Goals</div>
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
              padding: '1.05rem 1.2rem',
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
                <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>My Onboarding</div>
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
                        <PersonCell
                          name={emp.full_name}
                          subtitle={`${emp.employee_id} · ${emp.email}`}
                          photoUrl={emp.photo_url}
                          email={emp.email}
                        />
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
          <div className="surface-card" style={{ padding: '1.1rem 1.2rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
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
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', fontWeight: 600, alignItems: 'center' }}>
                    <PersonCell name={p.employee_name} subtitle={`${p.role_title} · ${p.status}`} photoUrl={p.employee_photo_url} />
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{p.progress}%</span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="surface-card" style={{ padding: '1.1rem 1.2rem', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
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
        title={role === 'admin' ? 'Admin Control Overview' : 'HR Operations Overview'}
        subtitle="Executive command across workforce health, hiring momentum, onboarding and Friction Radar."
        actions={
          <>
            <Link to="/app/profile" className="btn btn-secondary btn-sm">
              <UserPen size={13} />
              <span>My Profile</span>
            </Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={load}>
              <RefreshCw size={13} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      <div className="hv-editorial-split">
        <div className="hv-editorial-panel">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
              <Avatar
                src={user?.photo_url}
                name={user?.full_name || user?.email}
                email={user?.email}
                size="lg"
                ring
              />
              <div>
                <div style={{ fontSize: '0.7rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--signal-amber)', fontWeight: 600 }}>
                  {role === 'admin' ? 'System Administrator' : 'People Operations Lead'}
                </div>
                <h2 style={{ fontSize: '1.22rem', marginTop: '0.15rem' }}>
                  {user?.full_name || user?.email}
                </h2>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  {user?.designation || `${role.toUpperCase()} Workspace`}
                </div>
              </div>
            </div>
            <StatusBadge
              label={friction?.summary?.total_findings > 0 ? `${friction.summary.total_findings} friction signals` : 'Operations healthy'}
              tone={friction?.summary?.total_findings > 0 ? 'warning' : 'success'}
            />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '0.75rem', paddingTop: '0.85rem', borderTop: '1px solid var(--border-subtle)' }}>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Active Workforce</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                {analytics?.active_employees ?? 0}
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 500 }}> / {analytics?.total_employees ?? 0}</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Hiring Pipeline</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-display)' }}>
                {recruitment?.open_pipeline ?? 0}
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontWeight: 500 }}> open</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Goals Avg Progress</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 700, fontFamily: 'var(--font-display)', color: 'var(--brand-primary)' }}>
                {goals?.average_progress ?? 0}%
              </div>
            </div>
          </div>
        </div>

        <div className="app-kpi-grid" style={{ gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' }}>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Onboarding</div>
            <div className="kpi-tile-value">{onboarding?.total_plans ?? 0}</div>
            <div className="kpi-tile-sub">{onboarding?.average_progress ?? 0}% avg</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Total Goals</div>
            <div className="kpi-tile-value">{goals?.total_goals ?? 0}</div>
            <div className="kpi-tile-sub">{goals?.completed_goals ?? 0} completed</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Candidates</div>
            <div className="kpi-tile-value">{recruitment?.total_candidates ?? 0}</div>
            <div className="kpi-tile-sub">{recruitment?.hired_candidates ?? 0} hired</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Friction</div>
            <div
              className="kpi-tile-value"
              style={{ color: friction?.summary?.total_findings > 0 ? 'var(--status-danger)' : 'var(--status-success)' }}
            >
              {friction?.summary?.total_findings ?? 0}
            </div>
            <div className="kpi-tile-sub">{friction?.summary?.critical_findings ?? 0} critical</div>
          </div>
        </div>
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
        <div className="surface-card" style={{ padding: '1.1rem 1.2rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <ShieldCheck size={15} color="var(--signal-amber)" />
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
