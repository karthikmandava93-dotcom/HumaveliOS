import { useState } from 'react';
import {
  Activity,
  BarChart3,
  Briefcase,
  CheckSquare,
  Info,
  LayoutDashboard,
  Radar,
  Settings,
  Target,
  Users,
} from 'lucide-react';
import { HumaveliLogo } from '../brand/HumaveliLogo';

const SIDEBAR_ITEMS = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'employees', label: 'Employees', icon: Users },
  { id: 'onboarding', label: 'Onboarding', icon: CheckSquare },
  { id: 'recruitment', label: 'Recruitment', icon: Briefcase },
  { id: 'goals', label: 'Goals', icon: Target },
  { id: 'radar', label: 'Friction Radar', icon: Radar },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function ProductExperiencePreview() {
  const [activeTab, setActiveTab] = useState('overview');

  return (
    <div className="workspace-showcase" role="region" aria-label="HumaveliOS enterprise workspace preview">
      <div className="radar-chrome">
        <div className="radar-chrome-left">
          <div className="chrome-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <HumaveliLogo size={24} />
        </div>
        <div className="demo-data-badge">
          <Info size={13} aria-hidden="true" />
          <span>Demonstration Preview — Sample Data</span>
        </div>
      </div>

      <div className="workspace-preview-grid">
        <nav className="workspace-preview-nav" aria-label="Workspace preview modules">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                className={`workspace-preview-tab ${activeTab === item.id ? 'is-active' : ''}`}
                onClick={() => setActiveTab(item.id)}
              >
                <Icon size={16} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="workspace-preview-canvas">
          {activeTab === 'overview' && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.25rem' }}>Workforce Overview</h3>
                  <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                    Sample organization snapshot · 84 active employees across 5 departments
                  </p>
                </div>
                <span className="status-pill status-pill--info">HR Portal View</span>
              </div>

              <div className="kpi-strip">
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Active Workforce</div>
                  <div className="kpi-tile-value">84</div>
                  <div className="kpi-tile-sub">4 onboarding · 1 notice</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Onboarding Progress</div>
                  <div className="kpi-tile-value">74%</div>
                  <div className="kpi-tile-sub">6 active 30-60-90 plans</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Open Hiring Pipeline</div>
                  <div className="kpi-tile-value">19</div>
                  <div className="kpi-tile-sub">3 offers in progress</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Open Friction Findings</div>
                  <div className="kpi-tile-value" style={{ color: 'var(--status-danger)' }}>4</div>
                  <div className="kpi-tile-sub">1 critical · 2 high</div>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))', gap: '1rem' }}>
                <div className="radar-detail-box">
                  <div className="radar-detail-label">Onboarding &amp; Lifecycle</div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: '0.25rem' }}>
                    {[
                      { name: 'Aarav Kulkarni · Engineering', pct: 45, status: 'Needs Attention' },
                      { name: 'Neha Sharma · Product Design', pct: 82, status: 'On Track' },
                      { name: 'Siddharth Nair · Growth', pct: 92, status: 'On Track' },
                    ].map((row) => (
                      <div key={row.name} style={{ fontSize: '0.82rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.2rem' }}>
                          <span style={{ fontWeight: 500 }}>{row.name}</span>
                          <span style={{ color: 'var(--text-muted)' }}>{row.pct}%</span>
                        </div>
                        <div style={{ height: '6px', borderRadius: '99px', background: 'var(--border-subtle)', overflow: 'hidden' }}>
                          <div style={{ width: `${row.pct}%`, height: '100%', background: row.pct < 50 ? 'var(--signal-amber)' : 'var(--brand-primary)' }} />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="radar-detail-box">
                  <div className="radar-detail-label">Recent Audit &amp; Activity</div>
                  <ul style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.25rem', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <Activity size={13} color="var(--brand-primary)" />
                      <span>HR approved 30-60-90 onboarding plan for Aarav Kulkarni</span>
                    </li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <Activity size={13} color="var(--brand-primary)" />
                      <span>Candidate stage moved from Screening to Interview</span>
                    </li>
                    <li style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                      <Activity size={13} color="var(--signal-amber)" />
                      <span>Friction finding assigned to Talent Acquisition lead</span>
                    </li>
                  </ul>
                </div>
              </div>
            </>
          )}

          {activeTab === 'employees' && (
            <>
              <div>
                <h3 style={{ fontSize: '1.2rem' }}>Employees 360 Directory (Sample)</h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Single source of truth for employee profiles, reporting lines and lifecycle status.
                </p>
              </div>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>Department</th>
                      <th>Manager</th>
                      <th>Location</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ['EMP-104', 'Ananya Rao', 'Engineering', 'Vikram Rao', 'Bengaluru', 'Active'],
                      ['EMP-108', 'Aarav Kulkarni', 'Engineering', 'Vikram Rao', 'Pune', 'Onboarding'],
                      ['EMP-112', 'Neha Sharma', 'Design', 'Meera Nair', 'Mumbai', 'Active'],
                      ['EMP-119', 'Kabir Mehta', 'Operations', 'Priya Menon', 'Delhi NCR', 'On Leave'],
                    ].map(([code, name, dept, mgr, loc, status]) => (
                      <tr key={code}>
                        <td>
                          <strong>{name}</strong>
                          <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{code}</div>
                        </td>
                        <td>{dept}</td>
                        <td>{mgr}</td>
                        <td>{loc}</td>
                        <td>
                          <span className={`status-pill ${status === 'Active' ? 'status-pill--active' : 'status-pill--info'}`}>
                            {status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeTab === 'onboarding' && (
            <>
              <div>
                <h3 style={{ fontSize: '1.2rem' }}>30-60-90 Day Onboarding (Sample)</h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  AI-suggested milestones reviewed, edited and approved by HR before task assignment.
                </p>
              </div>
              <div className="kpi-strip">
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Day 1–30 Foundation</div>
                  <div className="kpi-tile-value">5 / 6</div>
                  <div className="kpi-tile-sub">1 compliance item pending</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Day 31–60 Autonomy</div>
                  <div className="kpi-tile-value">2 / 5</div>
                  <div className="kpi-tile-sub">In progress</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Day 61–90 Impact</div>
                  <div className="kpi-tile-value">0 / 3</div>
                  <div className="kpi-tile-sub">Scheduled</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">HR Approval</div>
                  <div className="kpi-tile-value" style={{ fontSize: '1.1rem', color: 'var(--status-success)' }}>Approved</div>
                  <div className="kpi-tile-sub">Human-reviewed plan</div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'recruitment' && (
            <>
              <div>
                <h3 style={{ fontSize: '1.2rem' }}>Recruitment Pipeline (Sample)</h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Structured stages across Applied, Screening, Interview, Offer and Hired with CSV import validation.
                </p>
              </div>
              <div className="kpi-strip">
                {[
                  ['Applied', '7'],
                  ['Screening', '5'],
                  ['Interview', '4'],
                  ['Offer', '3'],
                ].map(([stage, count]) => (
                  <div key={stage} className="kpi-tile">
                    <div className="kpi-tile-label">{stage}</div>
                    <div className="kpi-tile-value">{count}</div>
                    <div className="kpi-tile-sub">Active candidates</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {activeTab === 'goals' && (
            <>
              <div>
                <h3 style={{ fontSize: '1.2rem' }}>Performance &amp; Goals (Sample)</h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Cycle goals with clear ownership, progress tracking, due dates and unrated transparency.
                </p>
              </div>
              <div className="data-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Goal</th>
                      <th>Owner</th>
                      <th>Progress</th>
                      <th>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>Reduce deployment rollback duration</td>
                      <td>Sneha Verma</td>
                      <td>65%</td>
                      <td><span className="status-pill status-pill--in-progress">In Progress</span></td>
                    </tr>
                    <tr>
                      <td>Finalize Q4 hiring scorecards</td>
                      <td>Kavya Iyer</td>
                      <td>100%</td>
                      <td><span className="status-pill status-pill--resolved">Completed</span></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </>
          )}

          {activeTab === 'radar' && (
            <>
              <div>
                <h3 style={{ fontSize: '1.2rem' }}>Friction Radar Summary (Sample)</h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Deterministic rules flag overdue tasks, stale goals and stalled candidates with evidence.
                </p>
              </div>
              <div className="kpi-strip">
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Critical</div>
                  <div className="kpi-tile-value" style={{ color: 'var(--status-danger)' }}>1</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">High Priority</div>
                  <div className="kpi-tile-value" style={{ color: 'var(--status-warning)' }}>2</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Needs Review</div>
                  <div className="kpi-tile-value">3</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Resolved</div>
                  <div className="kpi-tile-value" style={{ color: 'var(--status-success)' }}>1</div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'analytics' && (
            <>
              <div>
                <h3 style={{ fontSize: '1.2rem' }}>People Analytics (Sample)</h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Headcount, tenure distribution, department share and data-completeness checks.
                </p>
              </div>
              <div className="kpi-strip">
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Active Rate</div>
                  <div className="kpi-tile-value">95.2%</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Avg Tenure</div>
                  <div className="kpi-tile-value">14.6 mo</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Recent Joiners (90d)</div>
                  <div className="kpi-tile-value">9</div>
                </div>
                <div className="kpi-tile">
                  <div className="kpi-tile-label">Data Completeness</div>
                  <div className="kpi-tile-value">94%</div>
                </div>
              </div>
            </>
          )}

          {activeTab === 'settings' && (
            <>
              <div>
                <h3 style={{ fontSize: '1.2rem' }}>Access &amp; Workspace Governance (Sample)</h3>
                <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>
                  Server-enforced RBAC across Admin, HR, Manager and Employee roles with audit logs.
                </p>
              </div>
              <div className="radar-detail-box">
                <div className="radar-detail-label">Active Security Controls</div>
                <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: 1.6 }}>
                  Every API endpoint verifies session validity and role scope on the server. Administrators manage
                  accounts and audit logs, while HR runs people operations and employees only access their own records.
                </p>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
