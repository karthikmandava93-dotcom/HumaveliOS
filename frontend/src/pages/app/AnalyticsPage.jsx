import { useCallback, useEffect, useState } from 'react';
import { BarChart3, RefreshCw } from 'lucide-react';
import {
  AlertBanner,
  EmptyPanel,
  LoadingPanel,
  PageHeader,
  StatusBadge,
} from '../../components/workspace/WorkspaceUI';
import { apiRequest } from '../../lib/api';

function BreakdownBars({ title, data }) {
  const entries = Object.entries(data || {});
  const max = Math.max(1, ...entries.map(([, v]) => Number(v) || 0));

  return (
    <div className="surface-card" style={{ padding: '1.1rem 1.2rem', display: 'grid', gap: '0.75rem' }}>
      <h2 style={{ fontSize: '0.98rem', fontWeight: 600 }}>{title}</h2>
      {entries.length === 0 ? (
        <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>No recorded data yet.</p>
      ) : (
        entries.map(([label, val]) => (
          <div key={label} style={{ fontSize: '0.82rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
              <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
              <strong style={{ fontFamily: 'var(--font-mono)', fontVariantNumeric: 'tabular-nums' }}>{val}</strong>
            </div>
            <div style={{ height: 6, borderRadius: 99, background: 'var(--bg-surface-subtle)', overflow: 'hidden' }}>
              <div
                style={{
                  width: `${Math.round(((Number(val) || 0) / max) * 100)}%`,
                  height: '100%',
                  background: 'var(--brand-primary)',
                  borderRadius: 99,
                }}
              />
            </div>
          </div>
        ))
      )}
    </div>
  );
}

export function AnalyticsPage() {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback(() => {
    setLoading(true);
    setError('');
    apiRequest('/analytics/summary')
      .then(setAnalytics)
      .catch((err) => setError(err.message || 'Could not load analytics.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading) {
    return <LoadingPanel message="Computing workforce analytics..." />;
  }

  if (error) {
    return <AlertBanner tone="error" message={error} />;
  }

  if (!analytics || analytics.total_employees === 0) {
    return (
      <EmptyPanel
        icon={BarChart3}
        title="No workforce analytics yet"
        description="Add employee records in Employees 360 to generate analytics."
      />
    );
  }

  return (
    <>
      <PageHeader
        title="People Analytics & Lifecycle"
        count={analytics.total_employees}
        subtitle="Headcount composition, tenure distribution, hiring funnel reach and data completeness."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadAnalytics}>
            <RefreshCw size={13} />
            <span>Refresh</span>
          </button>
        }
      />

      <div className="app-kpi-grid">
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Total Employees</div>
          <div className="kpi-tile-value">{analytics.total_employees}</div>
          <div className="kpi-tile-sub">{analytics.active_rate}% active</div>
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Average Tenure</div>
          <div className="kpi-tile-value">
            {analytics.average_tenure_months !== null ? `${analytics.average_tenure_months} mo` : '—'}
          </div>
          <div className="kpi-tile-sub">Across active workforce</div>
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Recent Joiners (90d)</div>
          <div className="kpi-tile-value">{analytics.recent_joiners_90_days}</div>
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Recorded Exits</div>
          <div className="kpi-tile-value">{analytics.lifecycle?.recorded_exits ?? 0}</div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0.9rem' }}>
        <BreakdownBars title="Department Breakdown" data={analytics.department_breakdown} />
        <BreakdownBars title="Tenure Distribution" data={analytics.tenure_distribution} />
        <BreakdownBars title="Lifecycle Status Breakdown" data={analytics.lifecycle?.status_breakdown} />
        <BreakdownBars title="Hiring Funnel Reach" data={analytics.recruitment?.funnel_intelligence?.stage_reach} />
      </div>

      <div className="surface-card" style={{ padding: '1.1rem 1.2rem', display: 'grid', gap: '0.65rem' }}>
        <h2 style={{ fontSize: '0.98rem', fontWeight: 600 }}>Data Quality &amp; Missing Fields</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
          {Object.entries(analytics.data_quality || {}).map(([field, missing]) => (
            <StatusBadge
              key={field}
              label={`${field}: ${missing} missing`}
              tone={missing > 0 ? 'warning' : 'success'}
            />
          ))}
        </div>
        {analytics.lifecycle?.attrition_note && (
          <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
            {analytics.lifecycle.attrition_note}
          </p>
        )}
      </div>
    </>
  );
}
