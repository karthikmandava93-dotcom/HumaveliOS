import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, BarChart3, Clock, RefreshCw, UserMinus, UserPlus, Users } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { KpiCard, PageHeader } from '../../components/workspace/DesignPrimitives';
import { DistributionBars, DonutChart, FunnelChart, TrendBarChart } from '../../components/workspace/Charts';
import { KpiSkeletonGrid, TableSkeleton } from '../../components/workspace/Skeleton';

export function AnalyticsPage() {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAnalytics = useCallback((forceRefresh = false) => {
    setLoading(true);
    setError('');
    apiRequest('/analytics/summary', { cacheTtlMs: forceRefresh ? 0 : 20000 })
      .then(setAnalytics)
      .catch((err) => setError(err.message || 'Could not load analytics.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadAnalytics(false);
  }, [loadAnalytics]);

  const lifecycleSegments = useMemo(() => {
    const sb = analytics?.lifecycle?.status_breakdown || {};
    return [
      { label: 'Active', value: sb.Active || 0, color: 'var(--status-success)' },
      { label: 'Onboarding', value: sb.Onboarding || 0, color: 'var(--brand-primary)' },
      { label: 'On Leave', value: sb['On Leave'] || 0, color: 'var(--signal-amber)' },
      { label: 'Offboarding', value: sb.Offboarding || 0, color: 'var(--status-warning)' },
      { label: 'Exited', value: sb.Exited || 0, color: 'var(--status-danger)' },
    ];
  }, [analytics]);

  if (loading) {
    return (
      <>
        <PageHeader
          breadcrumb={['Performance & Insights', 'Analytics & Lifecycle']}
          kicker="Workforce Intelligence"
          title="People Analytics & Lifecycle"
          description="Computing workforce, retention and funnel metrics..."
        />
        <KpiSkeletonGrid count={4} />
        <TableSkeleton rows={4} />
      </>
    );
  }

  if (error) {
    return (
      <div className="app-alert app-alert--error" role="alert">
        <AlertCircle size={16} />
        <span>{error}</span>
      </div>
    );
  }

  if (!analytics || analytics.total_employees === 0) {
    return (
      <div className="app-empty-state">
        <BarChart3 size={28} color="var(--brand-primary)" />
        <strong>No workforce analytics yet</strong>
        <p style={{ fontSize: '0.9rem' }}>Add employee records in Employees 360 to generate analytics.</p>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        breadcrumb={['Performance & Insights', 'Analytics & Lifecycle']}
        kicker="Workforce Intelligence"
        title="People Analytics & Lifecycle"
        description="Real headcount distributions, tenure trends, hiring funnel conversion and record completeness checks."
        actions={
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => loadAnalytics(true)}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
        }
      />

      <div className="app-kpi-grid">
        <KpiCard
          label="Total Employees"
          value={analytics.total_employees}
          sub={`${analytics.active_rate}% active workforce`}
          icon={Users}
          tone="brand"
          ringPercent={analytics.active_rate}
        />
        <KpiCard
          label="Average Tenure"
          value={analytics.average_tenure_months !== null ? `${analytics.average_tenure_months} mo` : 'N/A'}
          sub="Computed from joining dates"
          icon={Clock}
          tone="amber"
        />
        <KpiCard
          label="Recent Joiners (90d)"
          value={analytics.recent_joiners_90_days}
          sub="New hires onboarded"
          icon={UserPlus}
          tone="success"
        />
        <KpiCard
          label="Recorded Exits"
          value={analytics.lifecycle?.recorded_exits ?? 0}
          sub={`${analytics.lifecycle?.recent_exits_90_days ?? 0} in last 90d`}
          icon={UserMinus}
          tone="danger"
        />
      </div>

      <div className="editorial-split-grid">
        <TrendBarChart
          title="Monthly Hiring Trend (12m)"
          subtitle="Employee joining dates across the last 12 months"
          data={analytics.monthly_hiring_trend || []}
        />
        <DonutChart
          title="Lifecycle Status Breakdown"
          subtitle="Workforce state across employee records"
          segments={lifecycleSegments}
          centerValue={analytics.total_employees}
          centerLabel="employees"
        />
      </div>

      <div className="editorial-split-grid">
        <FunnelChart
          title="Hiring Funnel Reach"
          subtitle="Candidate progression through recruitment stages"
          stageReach={analytics.recruitment?.funnel_intelligence?.stage_reach || {}}
          stageConversion={analytics.recruitment?.funnel_intelligence?.stage_conversion || {}}
        />
        <TrendBarChart
          title="Monthly Recorded Exits (12m)"
          subtitle="Exited lifecycle events by month"
          data={analytics.lifecycle?.monthly_exits || []}
          accent="var(--status-danger)"
        />
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
        <DistributionBars title="Department Breakdown" data={analytics.department_breakdown} />
        <DistributionBars title="Tenure Distribution" data={analytics.tenure_distribution} accent="var(--signal-amber)" />
        <DistributionBars title="Performance Distribution" data={analytics.performance_distribution} accent="var(--status-success)" />
      </div>

      <section className="chart-card">
        <div className="chart-card-header">
          <div>
            <h2 className="chart-card-title">Data Quality &amp; Record Completeness</h2>
            <p className="chart-card-sub">Missing attributes across employee records</p>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
          {Object.entries(analytics.data_quality || {}).map(([field, missing]) => (
            <span key={field} className={`status-pill ${missing > 0 ? 'status-pill--warning' : 'status-pill--success'}`}>
              {field}: {missing} missing
            </span>
          ))}
        </div>
        {analytics.lifecycle?.attrition_note && (
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
            {analytics.lifecycle.attrition_note}
          </p>
        )}
      </section>
    </>
  );
}
