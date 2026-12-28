import { useState } from 'react';
import { activePlanningBaseline, projectHeadcount, PLANNING_HORIZONS, MAX_MONTHLY_CHANGE } from '../../lib/workforcePlanning';

const formatCount = value => new Intl.NumberFormat('en-IN').format(value);
const signedCount = value => (value > 0 ? '+' : '') + formatCount(value);

export function WorkforcePlanningPanel({ analytics, role }) {
  const [months, setMonths] = useState(6);
  const [hires, setHires] = useState('0');
  const [exits, setExits] = useState('0');
  const [target, setTarget] = useState('');
  const baseline = activePlanningBaseline(analytics, role);
  if (!['admin', 'hr', 'manager'].includes(role)) return null;
  const result = projectHeadcount({ baseline, months, hires, exits, target });

  function reset() {
    setMonths(6);
    setHires('0');
    setExits('0');
    setTarget('');
  }

  return (
    <section className="surface-card" aria-labelledby="workforce-planning-title" style={{ padding:'1.4rem', display:'grid', gap:'1rem', minWidth:0 }}>
      <div>
        <h2 id="workforce-planning-title" style={{ fontSize:'1.1rem' }}>Workforce scenario planning</h2>
        <p style={{ color:'var(--text-secondary)', fontSize:'0.86rem' }}>
          {role === 'manager' ? 'Direct reports only.' : 'Uses your existing analytics scope.'} Model active headcount using your own monthly assumptions, not an automated forecast.
        </p>
      </div>
      {baseline === null ? (
        <p role="status">Active headcount is unavailable in the current analytics snapshot. Refresh the workspace before planning.</p>
      ) : (
        <>
          <p style={{ fontSize:'0.9rem' }}>Current active headcount: <strong>{formatCount(baseline)}</strong></p>
          {Number.isSafeInteger(analytics?.planning_active_headcount)&&<p>Started, marked-active records without a recorded exit. {analytics.planning_active_exclusions} marked-active record(s) excluded from the planning baseline.</p>}
          <div className="workspace-fluid-grid">
            <div>
              <label className="form-label" htmlFor="planning-horizon">Planning horizon</label>
              <select className="form-select" id="planning-horizon" value={months} onChange={e => setMonths(Number(e.target.value))} style={{ width:'100%' }}>
                {PLANNING_HORIZONS.map(value => <option key={value} value={value}>{value} months</option>)}
              </select>
            </div>
            <div>
              <label className="form-label" htmlFor="planning-hires">Planned hires per month</label>
              <input className="form-input" type="number" min="0" max={MAX_MONTHLY_CHANGE} step="1" id="planning-hires" value={hires} onChange={e => setHires(e.target.value)} style={{ width:'100%' }} />
            </div>
            <div>
              <label className="form-label" htmlFor="planning-exits">Planned exits per month</label>
              <input className="form-input" type="number" min="0" max={MAX_MONTHLY_CHANGE} step="1" id="planning-exits" value={exits} onChange={e => setExits(e.target.value)} style={{ width:'100%' }} />
            </div>
            <div>
              <label className="form-label" htmlFor="planning-target">Target active headcount (optional)</label>
              <input className="form-input" type="number" min="0" step="1" id="planning-target" value={target} onChange={e => setTarget(e.target.value)} placeholder="No target" style={{ width:'100%' }} />
            </div>
          </div>
          <div style={{ display:'flex', flexWrap:'wrap', gap:'0.6rem', alignItems:'center' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={reset}>Reset scenario</button>
            <span style={{ fontSize:'0.82rem', color:'var(--text-muted)' }}>Same hires and exits each month; hires are counted before exits. Nothing is saved or applied to employees.</span>
          </div>
          {result.error ? <p className="app-alert app-alert--error" role="alert">{result.error}</p> : (
            <>
              <div className="app-kpi-grid" role="status" aria-label="Scenario summary">
                {[
                  ['Projected active headcount', formatCount(result.ending)],
                  ['Net headcount change', signedCount(result.netChange)],
                  ['Total planned hires', formatCount(result.totalHires)],
                  ['Total planned exits', formatCount(result.totalExits)],
                  ...(result.target === null ? [] : [['Difference from target', signedCount(result.targetDifference)]]),
                ].map(([label,value]) => <div className="app-kpi-card" key={label}><div className="kpi-tile-label">{label}</div><div className="kpi-tile-value" style={{ overflowWrap:'anywhere' }}>{value}</div></div>)}
              </div>
              <div role="region" aria-label="Monthly headcount projection" tabIndex={0} style={{ overflow:'auto', maxHeight:'26rem', minWidth:0 }}>
                <table style={{ width:'100%', borderCollapse:'collapse', textAlign:'left', fontSize:'0.86rem' }}>
                  <thead><tr>{['Month','Opening','Hires','Exits','Closing'].map(label => <th key={label} scope="col" style={{ padding:'0.55rem', background:'var(--bg-page)' }}>{label}</th>)}</tr></thead>
                  <tbody>{result.rows.map(row => <tr key={row.month}><th scope="row" style={{ padding:'0.55rem', textAlign:'left' }}>Month {row.month}</th>{[row.opening,row.hires,row.exits,row.closing].map((value,index) => <td key={index} style={{ padding:'0.55rem', borderBottom:'1px solid var(--bg-page)' }}>{formatCount(value)}</td>)}</tr>)}</tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  );
}
