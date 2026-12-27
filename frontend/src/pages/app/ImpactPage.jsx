import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

const format = value => value == null ? 'Not available' : String(value);
const difference = (previous, recent) => {
  if (typeof previous !== 'number' || typeof recent !== 'number' || !Number.isFinite(previous) || !Number.isFinite(recent)) return 'Not available';
  const delta = Math.round((recent - previous) * 100) / 100;
  return delta > 0 ? '+' + delta : String(delta);
};
const money = value => new Intl.NumberFormat('en-IN', {style:'currency',currency:'INR',maximumFractionDigits:0}).format(value);
export function ImpactPage() {
  const [data,setData] = useState(null);
  const [days,setDays] = useState(30);
  const [refresh,setRefresh] = useState(0);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(true);
  const [assumptions,setAssumptions] = useState({team:3,before:60,after:10,workdays:22,rate:300,cost:0});
  useEffect(()=>{
    const controller = new AbortController();
    setLoading(true); setError(''); setData(null);
    apiRequest('/people-friction/impact?days='+days,{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setData(result);}).catch(err=>{if(!controller.signal.aborted&&err.name!=='AbortError')setError(err.message);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
    return ()=>controller.abort();
  },[days,refresh]);
  const a=assumptions;
  const hours=(a.before-a.after)*a.team*a.workdays/60;
  const value=hours*a.rate;
  const net=value-a.cost;
  const roi=a.cost>0?100*net/a.cost:null;
  function report(){
    if(!data)return;
    const lines=['HumaveliOS | Operational impact report','Generated: '+data.generated_at,'Scope: current detected findings only','Comparison windows: '+days+' days each','MEASURED',JSON.stringify(data.measured,null,2),'PREVIOUS PERIOD',JSON.stringify(data.previous,null,2),'RECENT PERIOD',JSON.stringify(data.recent,null,2),'DEPARTMENTS',JSON.stringify(data.departments,null,2),'LIMITATIONS',...data.limitations,'ESTIMATED SCENARIO (not observed savings)',JSON.stringify(a,null,2),'Monthly hours difference: '+hours.toFixed(1),'Monthly productivity value: '+money(value),'Net estimated value: '+money(net),'Estimated ROI: '+(roi==null?'Not applicable':roi.toFixed(1)+'%')];
    const url=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/plain;charset=utf-8'}));
    const link=document.createElement('a');link.href=url;link.download='humavelios-impact-report.txt';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <>
    <div className="app-page-header"><div><div className="module-header-kicker">Executive intelligence</div><h1 className="app-page-title">Business Impact</h1><p>Understand recorded operational outcomes and model potential productivity value.</p></div><button className="btn btn-secondary" disabled={!data||loading} onClick={report}>Export impact report</button></div>
    <div className="app-toolbar"><label htmlFor="impact-period">Comparison window</label><select id="impact-period" className="form-select" value={days} onChange={e=>setDays(Number(e.target.value))}>{[7,14,30,60,90].map(d=><option key={d} value={d}>{d} days</option>)}</select><button type="button" className="btn btn-secondary" disabled={loading} onClick={()=>setRefresh(value=>value+1)}>Refresh impact metrics</button></div>
    {loading&&<div role="status" className="surface-card module-loading" style={{padding:'1rem'}}>Loading recorded impact metrics…</div>}
    {error&&<div role="alert" className="app-alert app-alert--error">{error}</div>}
    {data&&<>
      <div className="module-header-kicker">Measured · current detected findings</div>
      <div className="app-kpi-grid">{[['Active issues','active'],['Marked resolved','marked_resolved'],['Recorded events','recorded_events'],['Resolution share','resolution_share']].map(([label,key])=><div key={key} className="app-kpi-card"><div className="kpi-tile-label">{label}</div><div className="kpi-tile-value">{format(data.measured[key])}{key==='resolution_share'&&data.measured[key]!=null?'%':''}</div></div>)}</div>
      <section className="surface-card automation-briefing"><h2>Recorded period comparison</h2><p>Equal-length windows; descriptive comparison, not causal before/after proof.</p><div className="data-table-wrap"><table className="data-table"><thead><tr><th>Metric</th><th>Previous {days} days</th><th>Recent {days} days</th><th>Change (recent − previous)</th></tr></thead><tbody>{[['Status transitions','transitions'],['Resolution events','resolutions'],['Reopenings','reopenings'],['Mean action hours','mean_action_hours'],['Duration samples','duration_samples']].map(([label,key])=><tr key={key}><td>{label}</td><td>{format(data.previous[key])}</td><td>{format(data.recent[key])}</td><td>{difference(data.previous[key],data.recent[key])}</td></tr>)}</tbody></table></div></section>
      <section className="surface-card automation-briefing"><h2>Department intelligence</h2>{data.departments.length?data.departments.map(row=><div key={row.department} className="intelligence-factor"><div><strong>{row.department}</strong><span>{row.active} active · {row.critical} critical · {row.resolved} marked resolved</span></div><progress aria-label={row.department+' active share'} value={row.active} max={Math.max(1,row.findings)}/></div>):<p>No detected findings.</p>}</section>
      <section className="surface-card automation-briefing"><h2>Measurement limitations</h2><ul>{data.limitations.map(line=><li key={line}>{line}</li>)}</ul></section>
    </>}
    <section className="surface-card automation-briefing"><div className="module-header-kicker">Estimated scenario · not measured results</div><h2>Productivity and ROI calculator</h2><p>Editable assumptions. Productivity value is not guaranteed cash savings.</p><div className="automation-form">{[['team','HR team members',10000],['before','Manual minutes per person per day',1440],['after','Assumed minutes with HumaveliOS',1440],['workdays','Working days per month',31],['rate','Hourly cost (INR)',1000000],['cost','Monthly implementation and operating cost (INR)',100000000]].map(([key,label,max])=><label key={key}>{label}<input type="number" min="0" max={max} className="form-input" value={a[key]} onChange={e=>setAssumptions(old=>({...old,[key]:Math.min(max,Math.max(0,Number(e.target.value)||0))}))}/></label>)}</div><div className="app-kpi-grid">{[['Monthly hours difference',hours.toFixed(1)],['Estimated productivity value',money(value)],['Estimated net value',money(net)],['Estimated ROI',roi==null?'N/A — zero cost':roi.toFixed(1)+'%']].map(([label,value])=><div className="app-kpi-card" key={label}><div className="kpi-tile-label">{label}</div><div className="kpi-tile-value">{value}</div></div>)}</div><p>Negative values indicate a projected loss of time or productivity value. ROI is undefined when entered cost is zero.</p></section>
  </>;
}
