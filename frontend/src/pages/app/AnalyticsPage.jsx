import { useEffect, useState } from 'react';
import { AlertCircle, BarChart3 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { WorkforceReportPanel } from './WorkforceReportPanel';
import { WorkforcePlanningPanel } from './WorkforcePlanningPanel';

function BreakdownBars({ title, data }) {
  const entries = Object.entries(data || {});
  const max = Math.max(1, ...entries.map(([, v]) => Number(v) || 0));

  return (
    <div className="surface-card" style={{ padding: '1.4rem', display: 'grid', gap: '0.85rem' }}>
      <h2 style={{ fontSize: '1.1rem' }}>{title}</h2>
      {entries.length === 0 ? (
        <p style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>No recorded data yet.</p>
      ) : (
        entries.map(([label, val]) => (
          <div key={label} style={{ fontSize: '0.85rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
              <span>{label}</span>
              <strong style={{ fontFamily: 'var(--font-mono)' }}>{val}</strong>
            </div>
            <div style={{ height: 7, borderRadius: 99, background: 'var(--bg-page)', overflow: 'hidden' }}>
              <div style={{ width: `${Math.round(((Number(val) || 0) / max) * 100)}%`, height: '100%', background: 'var(--brand-primary)', borderRadius: 99 }} />
            </div>
          </div>
        ))
      )}
    </div>
  );
}

function AnalyticsWorkspace({user}) {
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision,setRevision]=useState(0);
  const refresh=()=>{setLoading(true);setError('');setRevision(value=>value+1);};

  useEffect(() => {
    const controller=new AbortController();
    const {signal}=controller;
    apiRequest('/analytics/summary',{signal})
      .then(data=>{if(!signal.aborted){if(!Number.isSafeInteger(data?.total_employees)||data.total_employees<0)throw Error('Unable to verify workforce analytics.');setAnalytics(data);}})
      .catch(err=>{if(!signal.aborted){if(err.status===401||err.status===403)setAnalytics(null);setError(err.message || 'Could not load analytics.');}})
      .finally(()=>{if(!signal.aborted)setLoading(false);});
    return()=>controller.abort();
  }, [revision]);

  if (loading&&!analytics) {
    return <div className="surface-card module-loading" style={{ padding: '1.25rem' }} role="status"><span className="module-loading-label">Computing workforce analytics...</span><div className="workspace-skeleton" aria-hidden="true" /><div className="workspace-skeleton" aria-hidden="true" /></div>;
  }

  if (error&&!analytics) {
    return (
      <div className="app-alert app-alert--error" role="alert">
        <AlertCircle size={16} />
        <span>{error}</span>
        <button type="button" className="btn btn-secondary btn-sm" onClick={refresh}>Retry analytics</button>
      </div>
    );
  }

  const refreshControl=<button type="button" className="btn btn-secondary btn-sm" disabled={loading} onClick={refresh}>{loading?'Refreshing analytics…':'Refresh analytics'}</button>;
  const refreshError=error&&analytics?<div className="app-alert app-alert--error" role="alert"><AlertCircle size={16}/><span>Refresh unsuccessful. Showing the last successfully loaded analytics. {error}</span></div>:null;
  if (!analytics || analytics.total_employees === 0) {
    return (
      <>
      {refreshError}
      <div className="app-empty-state">
        <BarChart3 size={28} color="var(--brand-primary)" />
        <strong>No workforce analytics yet</strong>
        <p style={{ fontSize: '0.9rem' }}>Add employee records in Employees 360 to generate analytics.</p>
        {refreshControl}
      </div>
      {analytics && <WorkforcePlanningPanel key={'planning-' + user?.role} analytics={loading||error?null:analytics} role={user?.role} />}
      </>
    );
  }

  return (
    <>
      <div className="app-page-header">
        <div>
          <div className="module-header-kicker">Workforce intelligence</div>
          <h1 className="app-page-title">People Analytics &amp; Lifecycle</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            Real counts, tenure distribution, hiring funnel and data completeness checks.
          </p>
        </div>
        {refreshControl}
      </div>
      {refreshError}

      <div className="app-kpi-grid">
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Total Employees</div>
          <div className="kpi-tile-value">{analytics.total_employees}</div>
          <div className="kpi-tile-sub">{analytics.active_rate}% marked active</div>
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Average Tenure</div>
          <div className="kpi-tile-value">
            {Number.isFinite(analytics.average_tenure_months) ? `${analytics.average_tenure_months} mo` : 'Not enough data'}
          </div>
          {Number.isSafeInteger(analytics.tenure_sample_count)&&<div className="kpi-tile-sub">{analytics.tenure_sample_count} verified records · {analytics.tenure_excluded_count} excluded</div>}
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Recent Joiners (90d)</div>
          <div className="kpi-tile-value">{analytics.recent_joiners_90_days}</div>
        </div>
        <div className="app-kpi-card">
          <div className="kpi-tile-label">Recorded Exits</div>
          <div className="kpi-tile-value">{analytics.lifecycle?.recorded_exits ?? '—'}</div>
        </div>
      </div>

      {analytics.tenure_basis&&<p>{analytics.tenure_basis} {analytics.future_joiners>0?`${analytics.future_joiners} future start(s) excluded from actual joining activity.`:''} {analytics.lifecycle?.future_exit_records>0?`${analytics.lifecycle.future_exit_records} future exit record(s) excluded from completed exits.`:''}</p>}
      <WorkforceReportPanel key={String(user?.sub ?? user?.id) + ":" + user?.role} userId={user?.sub ?? user?.id} analytics={analytics} role={user?.role} stale={loading||Boolean(error)} />

      <WorkforcePlanningPanel key={'planning-' + user?.role} analytics={loading||error?null:analytics} role={user?.role} />

      <div className="workspace-fluid-grid">
        <BreakdownBars title="Department Breakdown" data={analytics.department_breakdown} />
        <BreakdownBars title="Tenure Distribution" data={analytics.tenure_distribution} />
        <BreakdownBars title="Lifecycle Status Breakdown" data={analytics.lifecycle?.status_breakdown} />
        {analytics.recruitment != null && <BreakdownBars title="Hiring Funnel Reach" data={analytics.recruitment.funnel_intelligence?.stage_reach} />}
      </div>

      <div className="surface-card" style={{ padding: '1.4rem', display: 'grid', gap: '0.65rem' }}>
        <h2 style={{ fontSize: '1.1rem' }}>Data Quality &amp; Missing Fields</h2>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem' }}>
          {Object.entries(analytics.data_quality || {}).map(([field, missing]) => (
            <span key={field} className={`status-pill ${missing > 0 ? 'status-pill--warning' : 'status-pill--success'}`}>
              {field}: {missing} missing
            </span>
          ))}
        </div>
        {analytics.lifecycle?.attrition_note && (
          <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '0.35rem' }}>
            {analytics.lifecycle.attrition_note}
          </p>
        )}
      </div>
    </>
  );
}



export function AnalyticsPage(){
  const {user}=useAuth();
  return <AnalyticsWorkspace key={String(user?.sub??user?.email??'')+':'+String(user?.role??'')} user={user}/>;
}
