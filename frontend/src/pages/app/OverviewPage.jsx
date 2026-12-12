import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  Briefcase,
  CheckSquare,
  Radar,
  RefreshCw,
  Target,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Avatar, KpiCard, PageHeader } from '../../components/workspace/DesignPrimitives';
import { DistributionBars, FunnelChart, TrendBarChart } from '../../components/workspace/Charts';
import { KpiSkeletonGrid, TableSkeleton } from '../../components/workspace/Skeleton';

export function OverviewPage() {
  const { user } = useAuth();
  const role = user?.role || 'employee';

  const [loading, setLoading] = useState(true);
  const [frictionLoading, setFrictionLoading] = useState(false);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const load = useCallback(async (forceRefresh = false) => {
    const cacheTtlMs = forceRefresh ? 0 : 15000;
    setLoading(true);
    setError('');
    try {
      if (role === 'employee') {
        const [profileRes, goalsRes, onboardingRes] = await Promise.allSettled([
          apiRequest('/employees/me', { cacheTtlMs }),
          apiRequest('/goals/summary', { cacheTtlMs }),
          apiRequest('/onboarding', { cacheTtlMs }),
        ]);
        setData({
          profile: profileRes.status === 'fulfilled' ? profileRes.value : null,
          profileError: profileRes.status === 'rejected' ? profileRes.reason.message : '',
          goals: goalsRes.status === 'fulfilled' ? goalsRes.value : null,
          onboarding: onboardingRes.status === 'fulfilled' ? onboardingRes.value[0] || null : null,
        });
        setLoading(false);
      } else if (role === 'manager') {
        const workspace = await apiRequest('/manager/workspace', { cacheTtlMs });
        setData({ managerWorkspace: workspace });
        setLoading(false);
      } else {
        setFrictionLoading(true);
        const frictionPromise = apiRequest('/people-friction?limit=5&include_owners=false', { cacheTtlMs })
          .catch(() => null);

        const [analytics, onboarding, goals] = await Promise.all([
          apiRequest('/analytics/summary', { cacheTtlMs }),
          apiRequest('/onboarding/summary', { cacheTtlMs }),
          apiRequest('/goals/summary', { cacheTtlMs }),
        ]);

        setData({
          analytics,
          onboarding,
          goals,
          recruitment: analytics?.recruitment || null,
          friction: null,
        });
        setLoading(false);

        const friction = await frictionPromise;
        setData((prev) => (prev ? { ...prev, friction } : prev));
        setFrictionLoading(false);
      }
    } catch (err) {
      setError(err.message || 'Could not load workspace overview.');
      setLoading(false);
      setFrictionLoading(false);
    }
  }, [role]);

  useEffect(() => {
    load(false);
  }, [load]);

  if (loading) {
    return (
      <>
        <PageHeader
          breadcrumb={['Workspace', 'Overview']}
          kicker="Loading Workspace"
          title={role === 'employee' ? 'My Employee Portal' : role === 'manager' ? 'Manager Workspace' : 'Workforce Overview'}
          description="Loading priority operational metrics..."
        />
        <KpiSkeletonGrid count={role === 'employee' ? 2 : 5} />
        <TableSkeleton rows={4} />
      </>
    );
  }

  if (error) {
    return (
      <div className="app-alert app-alert--error" role="alert">
        <AlertCircle size={17} />
        <span>{error}</span>
      </div>
    );
  }

  if (role === 'employee') {
    const { profile, profileError, goals, onboarding } = data || {};
    const goalCompletionRate = goals?.total_goals
      ? Math.round(((goals.completed_goals || 0) / goals.total_goals) * 100)
      : 0;

    return (
      <>
        <PageHeader
          breadcrumb={['Workspace', 'My Portal']}
          kicker="Employee Portal"
          title={profile ? `Welcome back, ${profile.full_name.split(' ')[0]}` : 'My Employee Portal'}
          description="Your personal profile, onboarding progress and assigned performance goals."
          actions={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(true)}>
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
          }
        />

        {profileError && <div className="app-alert app-alert--info">{profileError}</div>}

        {profile && (
          <section className="surface-card" style={{ padding: '1.35rem 1.5rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1.25rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', minWidth: 0 }}>
              <Avatar name={profile.full_name} size="lg" />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <h2 style={{ fontSize: '1.18rem' }}>{profile.full_name}</h2>
                  <span className={`status-pill ${profile.is_active ? 'status-pill--active' : 'status-pill--neutral'}`}>
                    {profile.status}
                  </span>
                </div>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  {profile.designation} · {profile.department}
                </p>
                <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                  {profile.employee_id} · Manager: {profile.manager || 'Not assigned'}
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
              <Link to="/app/onboarding" className="btn btn-primary btn-sm">
                <span>Open My Onboarding</span>
                <ArrowRight size={14} />
              </Link>
              <Link to="/app/goals" className="btn btn-secondary btn-sm">
                <span>Open My Goals</span>
                <ArrowRight size={14} />
              </Link>
            </div>
          </section>
        )}

        <div className="app-kpi-grid">
          <KpiCard
            label="My Goals"
            value={goals ? goals.total_goals : '—'}
            sub={goals ? `${goals.completed_goals} completed · ${goals.average_progress}% avg progress` : 'No linked goals'}
            icon={Target}
            tone="brand"
            ringPercent={goalCompletionRate}
          />
          <KpiCard
            label="Onboarding Progress"
            value={onboarding ? `${onboarding.progress}%` : '—'}
            sub={onboarding ? `${onboarding.status} · Mentor: ${onboarding.mentor_name || 'Unassigned'}` : 'No active onboarding plan'}
            icon={CheckSquare}
            tone={onboarding?.status === 'Completed' ? 'success' : 'amber'}
            ringPercent={onboarding ? onboarding.progress : 0}
          />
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
    const teamGoalRate = teamGoals.total_goals
      ? Math.round(((teamGoals.completed_goals || 0) / teamGoals.total_goals) * 100)
      : 0;

    return (
      <>
        <PageHeader
          breadcrumb={['Workspace', 'Manager Workspace']}
          kicker="Team Operations"
          title="Manager Workspace"
          count={mw?.team_count ?? 0}
          description="Direct reports, team goals, onboarding progress and team friction signals."
          actions={
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => load(true)}>
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
          }
        />

        <div className="app-kpi-grid">
          <KpiCard
            label="Direct Reports"
            value={mw?.team_count ?? 0}
            sub="Scoped to your team only"
            icon={Users}
            tone="brand"
          />
          <KpiCard
            label="Team Onboarding"
            value={teamOnb.total_plans ?? 0}
            sub={`Avg progress ${teamOnb.average_progress ?? 0}% · ${teamOnb.needs_attention_count ?? 0} attention`}
            icon={CheckSquare}
            tone="amber"
            ringPercent={teamOnb.average_progress ?? 0}
          />
          <KpiCard
            label="Team Goals"
            value={teamGoals.total_goals ?? 0}
            sub={`${teamGoals.completed_goals ?? 0} completed · ${teamGoals.average_progress ?? 0}% avg`}
            icon={Target}
            tone="success"
            ringPercent={teamGoalRate}
          />
          <KpiCard
            label="Team Friction Signals"
            value={teamFindings.length}
            sub={`${teamFriction?.summary?.critical_findings ?? 0} critical · ${teamFriction?.summary?.high_priority ?? 0} high`}
            icon={Radar}
            tone={teamFindings.length > 0 ? 'danger' : 'success'}
            valueColor={teamFindings.length > 0 ? 'var(--status-danger)' : 'var(--status-success)'}
          />
        </div>

        <section className="chart-card">
          <div className="chart-card-header">
            <div>
              <h2 className="chart-card-title">My Team Directory</h2>
              <p className="chart-card-sub">Direct reports assigned under your management chain</p>
            </div>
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
                    <th>Employee</th>
                    <th>Department</th>
                    <th>Designation</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {teamMembers.map((emp) => (
                    <tr key={emp.id}>
                      <td>
                        <div className="user-cell">
                          <Avatar name={emp.full_name} size="sm" />
                          <div>
                            <div style={{ fontWeight: 600 }}>{emp.full_name}</div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                              {emp.employee_id} · {emp.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td>{emp.department}</td>
                      <td>{emp.designation}</td>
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
        </section>

        <div className="editorial-split-grid">
          <section className="chart-card">
            <div className="chart-card-header">
              <div>
                <h2 className="chart-card-title">Team Onboarding Progress</h2>
                <p className="chart-card-sub">30-60-90 day completion status</p>
              </div>
              <Link to="/app/onboarding" className="btn btn-ghost btn-sm">Open</Link>
            </div>
            {teamPlans.length === 0 ? (
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>No active team onboarding plans.</p>
            ) : (
              teamPlans.map((p) => (
                <div key={p.id} style={{ padding: '0.75rem 0.9rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-page)', border: '1px solid var(--border-subtle)', display: 'grid', gap: '0.35rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.86rem', fontWeight: 600 }}>
                    <span>{p.employee_name}</span>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{p.progress}%</span>
                  </div>
                  <div style={{ height: 6, borderRadius: 99, background: 'var(--bg-surface-subtle)', overflow: 'hidden' }}>
                    <div style={{ width: `${p.progress}%`, height: '100%', background: 'var(--brand-primary)' }} />
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {p.role_title} · {p.status}
                  </div>
                </div>
              ))
            )}
          </section>

          <section className="chart-card">
            <div className="chart-card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <Radar size={17} color="var(--brand-primary)" />
                <h2 className="chart-card-title">Team Friction Signals</h2>
              </div>
              <Link to="/app/friction-radar" className="btn btn-ghost btn-sm">Triage</Link>
            </div>
            {teamFindings.length === 0 ? (
              <p style={{ fontSize: '0.88rem', color: 'var(--text-muted)' }}>No open friction signals for your team.</p>
            ) : (
              teamFindings.slice(0, 5).map((f) => (
                <div key={f.id} style={{ padding: '0.75rem 0.9rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-page)', border: '1px solid var(--border-subtle)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.85rem' }}>{f.title}</strong>
                    <span className={`status-pill ${f.severity === 'Critical' ? 'status-pill--critical' : f.severity === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                      {f.severity}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.77rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                    {f.evidence}
                  </div>
                </div>
              ))
            )}
          </section>
        </div>
      </>
    );
  }

  const { analytics, onboarding, goals, recruitment, friction } = data || {};
  const hiringTrendCounts = (analytics?.monthly_hiring_trend || []).map((m) => Number(m.count) || 0);
  const goalRate = goals?.total_goals
    ? Math.round(((goals.completed_goals || 0) / goals.total_goals) * 100)
    : 0;

  return (
    <>
      <PageHeader
        breadcrumb={['Workspace', 'Overview']}
        kicker="Executive Command"
        title="Workforce Overview"
        description="Live operational intelligence across workforce health, hiring conversion, onboarding, goals and friction risk."
        actions={
          <>
            <Link to="/app/employees" className="btn btn-secondary btn-sm">
              <Users size={14} />
              <span>Directory</span>
            </Link>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => load(true)}>
              <RefreshCw size={14} />
              <span>Refresh</span>
            </button>
          </>
        }
      />

      <div className="app-kpi-grid">
        <KpiCard
          label="Total Employees"
          value={analytics?.total_employees ?? 0}
          sub={`${analytics?.active_employees ?? 0} active (${analytics?.active_rate ?? 0}%)`}
          icon={Users}
          tone="brand"
          trend={`${analytics?.recent_joiners_90_days ?? 0} new 90d`}
          trendTone="success"
          sparkline={hiringTrendCounts}
        />
        <KpiCard
          label="Onboarding Plans"
          value={onboarding?.total_plans ?? 0}
          sub={`Avg progress ${onboarding?.average_progress ?? 0}% · ${onboarding?.needs_attention_count ?? 0} attention`}
          icon={CheckSquare}
          tone="amber"
          ringPercent={onboarding?.average_progress ?? 0}
        />
        <KpiCard
          label="Open Hiring Pipeline"
          value={recruitment?.open_pipeline ?? 0}
          sub={`${recruitment?.total_candidates ?? 0} total · ${recruitment?.hired_candidates ?? 0} hired`}
          icon={Briefcase}
          tone="brand"
          trend={`${recruitment?.hire_conversion_rate ?? 0}% conv`}
          trendTone="info"
        />
        <KpiCard
          label="Performance Goals"
          value={goals?.total_goals ?? 0}
          sub={`${goals?.completed_goals ?? 0} completed · ${goals?.average_progress ?? 0}% avg`}
          icon={Target}
          tone="success"
          ringPercent={goalRate}
        />
        {friction && (
          <KpiCard
            label="Friction Findings"
            value={friction.summary.total_findings}
            sub={`${friction.summary.critical_findings} critical · ${friction.summary.high_priority} high`}
            icon={Radar}
            tone={friction.summary.total_findings > 0 ? 'danger' : 'success'}
            valueColor={friction.summary.total_findings > 0 ? 'var(--status-danger)' : 'var(--status-success)'}
          />
        )}
      </div>

      <div className="editorial-split-grid">
        <TrendBarChart
          title="12-Month Hiring Velocity"
          subtitle="Recorded joiners by month across departments"
          data={analytics?.monthly_hiring_trend || []}
        />
        <FunnelChart
          title="Recruitment Funnel Reach"
          subtitle="Applied-to-Hired active pipeline conversion"
          stageReach={recruitment?.funnel_intelligence?.stage_reach || {}}
          stageConversion={recruitment?.funnel_intelligence?.stage_conversion || {}}
        />
      </div>

      <div className="editorial-split-grid">
        <DistributionBars
          title="Workforce by Department"
          subtitle="Live headcount distribution"
          data={analytics?.department_breakdown || {}}
        />

        {analytics?.insights?.length > 0 && (
          <section className="chart-card">
            <div className="chart-card-header">
              <div>
                <h2 className="chart-card-title">Workforce Insights</h2>
                <p className="chart-card-sub">Automated signals derived from live records</p>
              </div>
              <Link to="/app/analytics" className="btn btn-ghost btn-sm">
                <span>Full Analytics</span>
                <ArrowRight size={13} />
              </Link>
            </div>
            <div style={{ display: 'grid', gap: '0.6rem' }}>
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
          </section>
        )}
      </div>

      {frictionLoading && !friction && <TableSkeleton rows={3} />}
      {friction && friction.findings.length > 0 && (
        <section className="chart-card">
          <div className="chart-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Radar size={18} color="var(--brand-primary)" />
              <div>
                <h2 className="chart-card-title">Top Friction Signals</h2>
                <p className="chart-card-sub">Highest-priority delays requiring owner follow-up</p>
              </div>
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
                {friction.findings.slice(0, 5).map((f) => (
                  <tr key={f.id}>
                    <td>
                      <div className="user-cell">
                        <Avatar name={f.subject_name || f.title} size="sm" />
                        <div>
                          <strong>{f.title}</strong>
                          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{f.evidence}</div>
                        </div>
                      </div>
                    </td>
                    <td>
                      <span className={`status-pill ${f.severity === 'Critical' ? 'status-pill--critical' : f.severity === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                        {f.severity}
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
        </section>
      )}
    </>
  );
}
