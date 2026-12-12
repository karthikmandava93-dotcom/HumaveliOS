import { useEffect, useState } from 'react';
import { Activity, KeyRound, Monitor, Moon, Shield, Sun, UserCheck } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useTheme } from '../../lib/theme';
import { Avatar, KpiCard, PageHeader } from '../../components/workspace/DesignPrimitives';

export function SettingsPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const role = user?.role || 'employee';

  const [profile, setProfile] = useState(null);
  const [metrics, setMetrics] = useState(null);

  useEffect(() => {
    apiRequest('/employees/me', { cacheTtlMs: 30000 })
      .then(setProfile)
      .catch(() => setProfile(null));

    if (role === 'admin') {
      apiRequest('/metrics/performance', { cacheTtlMs: 5000 })
        .then(setMetrics)
        .catch(() => setMetrics(null));
    }
  }, [role]);

  const skillTags = profile?.skills
    ? profile.skills.split(',').map((s) => s.trim()).filter(Boolean)
    : [];

  return (
    <>
      <PageHeader
        breadcrumb={['Administration', 'Profile & Settings']}
        kicker="Account & Preferences"
        title="Profile & Workspace Settings"
        description="Inspect your authenticated identity, linked employee profile, interface appearance and system diagnostics."
      />

      <div className="editorial-split-grid">
        <section className="chart-card">
          <div className="chart-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
              <Avatar name={profile?.full_name || user?.email || ''} size="lg" />
              <div>
                <h2 className="chart-card-title">{profile?.full_name || user?.email}</h2>
                <p className="chart-card-sub">
                  {profile ? `${profile.designation} · ${profile.department}` : `${user?.email} (${role})`}
                </p>
              </div>
            </div>
            <span className="status-pill status-pill--info" style={{ textTransform: 'capitalize' }}>
              {role}
            </span>
          </div>

          <div className="radar-detail-box" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '0.8rem', fontSize: '0.84rem' }}>
            <div>
              <div className="radar-detail-label">Account Email</div>
              <div style={{ wordBreak: 'break-word' }}>{user?.email}</div>
            </div>
            <div>
              <div className="radar-detail-label">Access Role</div>
              <div style={{ textTransform: 'capitalize', fontWeight: 600 }}>{role}</div>
            </div>
            {profile && (
              <>
                <div>
                  <div className="radar-detail-label">Employee Code</div>
                  <div style={{ fontFamily: 'var(--font-mono)' }}>{profile.employee_id}</div>
                </div>
                <div>
                  <div className="radar-detail-label">Reporting Manager</div>
                  <div>{profile.manager || 'Not assigned'}</div>
                </div>
                <div>
                  <div className="radar-detail-label">Location</div>
                  <div>{profile.location || 'Unspecified'}</div>
                </div>
                <div>
                  <div className="radar-detail-label">Joined</div>
                  <div>{String(profile.date_of_joining).slice(0, 10)}</div>
                </div>
              </>
            )}
          </div>

          {skillTags.length > 0 && (
            <div>
              <div className="radar-detail-label">Skills &amp; Expertise</div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
                {skillTags.map((tag) => (
                  <span key={tag} className="app-count-badge">{tag}</span>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="chart-card">
          <div className="chart-card-header">
            <div>
              <h2 className="chart-card-title">Interface &amp; Shortcuts</h2>
              <p className="chart-card-sub">Customize your workspace appearance across sessions</p>
            </div>
            <Monitor size={18} color="var(--brand-primary)" />
          </div>

          <div className="form-field">
            <span className="form-label">Color Theme</span>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTheme('light')}
              >
                <Sun size={14} />
                <span>Light Pearl</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTheme('dark')}
              >
                <Moon size={14} />
                <span>Midnight Obsidian</span>
              </button>
            </div>
          </div>

          <div className="radar-detail-box" style={{ display: 'grid', gap: '0.5rem', fontSize: '0.83rem' }}>
            <div className="radar-detail-label">Keyboard Shortcuts</div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Open quick module navigation</span>
              <span className="topbar-kbd">Ctrl + K</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Close active dialog or drawer</span>
              <span className="topbar-kbd">Esc</span>
            </div>
          </div>

          <div className="app-alert app-alert--info" style={{ fontSize: '0.82rem' }}>
            <Shield size={15} />
            <span>
              Permissions are enforced server-side via authenticated JWT claims and PostgreSQL/SQLite role rules.
            </span>
          </div>
        </section>
      </div>

      {role === 'admin' && metrics && (
        <section className="chart-card">
          <div className="chart-card-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Activity size={17} color="var(--brand-primary)" />
              <div>
                <h2 className="chart-card-title">Runtime Performance Telemetry</h2>
                <p className="chart-card-sub">Live API latency, SQL query counters and server cache hit rate</p>
              </div>
            </div>
          </div>

          <div className="app-kpi-grid">
            <KpiCard
              label="Total Requests"
              value={metrics.total_requests}
              sub={`${metrics.failed_requests} failed (5xx)`}
              icon={Activity}
              tone="brand"
            />
            <KpiCard
              label="Avg / P95 Latency"
              value={`${metrics.avg_latency_ms} ms`}
              sub={`P95: ${metrics.p95_latency_ms} ms · Max: ${metrics.max_latency_ms} ms`}
              icon={UserCheck}
              tone="success"
            />
            <KpiCard
              label="Total SQL Queries"
              value={metrics.total_sql_queries}
              sub="Across recorded requests"
              icon={KeyRound}
              tone="amber"
            />
            {metrics.cache && (
              <KpiCard
                label="Summary Cache Hits"
                value={metrics.cache.hits}
                sub={`${metrics.cache.misses} misses · TTL ${metrics.cache.ttl_seconds}s`}
                icon={Shield}
                tone="brand"
              />
            )}
          </div>
        </section>
      )}
    </>
  );
}
