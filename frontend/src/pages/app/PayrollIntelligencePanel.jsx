import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

const label=(r)=>r.year+' / '+String(r.month).padStart(2,'0')+' · Revision '+r.revision+' · '+r.status;
const amount=(v,c)=>v==null?'Unavailable':c+' '+v;

export function PayrollIntelligencePanel(){
  const [open,setOpen]=useState(false);
  return <section className="surface-card payroll-panel"><div className="payroll-heading"><div><h2>Payroll Intelligence</h2><p>Review calculated run evidence and variances with existing audit permissions.</p></div><button type="button" className="btn btn-secondary" onClick={()=>setOpen(v=>!v)} aria-expanded={open}>{open?'Close payroll intelligence':'Open payroll intelligence'}</button></div>{open&&<PayrollIntelligenceWorkspace/>}</section>;
}
function PayrollIntelligenceWorkspace(){
  const [runs,setRuns]=useState(null),[runOffset,setRunOffset]=useState(0),[runMore,setRunMore]=useState(false),[listError,setListError]=useState('');
  const [refresh,setRefresh]=useState(0),[current,setCurrent]=useState(''),[prior,setPrior]=useState('');
  const [percent,setPercent]=useState('10'),[absolute,setAbsolute]=useState('1000');
  const [applied,setApplied]=useState(null),[report,setReport]=useState(null),[reportError,setReportError]=useState('');
  const [offset,setOffset]=useState(0),[question,setQuestion]=useState(''),[answer,setAnswer]=useState(null),[queryError,setQueryError]=useState(''),[asking,setAsking]=useState(false);
  const [queryGeneration,setQueryGeneration]=useState(0);
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest('/payroll/intelligence/runs?offset='+runOffset+'&limit=50',{signal:controller.signal}).then(data=>{
      if(controller.signal.aborted)return;
      if(!Array.isArray(data.items))throw Error('Payroll runs unavailable.');
      setRuns(data.items);setRunMore(data.has_more===true);setListError('');
    }).catch(e=>{if(!controller.signal.aborted){setRuns(null);setListError(e.message||'Unable to retrieve authorized runs.')}});
    return()=>controller.abort();
  },[refresh,runOffset]);
  useEffect(()=>{
    if(!applied)return;
    const c=new AbortController();
    const q=new URLSearchParams({offset:String(offset),limit:'50',percent:applied.percent,absolute:applied.absolute});
    if(applied.prior)q.set('compare_run_id',applied.prior);
    apiRequest('/payroll/intelligence/runs/'+applied.current+'/audit?'+q,{signal:c.signal}).then(data=>{
      if(c.signal.aborted)return;
      if(!data?.audit||String(data.audit.run_ref)!==applied.current)throw Error('Audit response does not match selection.');
      setReport(data);setReportError('');
    }).catch(e=>{if(!c.signal.aborted){setReport(null);setReportError(e.message||'Audit unavailable.')}});
    return()=>c.abort();
  },[applied,offset]);
  useEffect(()=>{
    if(!asking||!applied||!question.trim())return;
    const c=new AbortController();
    apiRequest('/payroll/intelligence/query',{method:'POST',signal:c.signal,body:{run_id:Number(applied.current),compare_run_id:applied.prior?Number(applied.prior):null,question:question.trim(),percent:applied.percent,absolute:applied.absolute}}).then(data=>{
      if(c.signal.aborted)return;
      if(typeof data?.answer!=='string'||(data.intent==='unsupported'?data.source!==null:String(data.source?.run_ref)!==applied.current))throw Error('Unexpected answer.');
      setAnswer(data);
    }).catch(e=>{if(!c.signal.aborted)setQueryError(e.message||'Unable to answer question.')}).finally(()=>{if(!c.signal.aborted)setAsking(false)});
    return()=>c.abort();
  },[queryGeneration,asking,applied,question]);
  const clear=()=>{setApplied(null);setReport(null);setReportError('');setAnswer(null);setQueryError('');setAsking(false);setOffset(0)};
  const audit=report?.audit, variance=report?.variance;
  const same=current&&current===prior;
  return <section className="surface-card payroll-panel" aria-label="Payroll Intelligence">
    <div className="payroll-heading"><div><h3>Run audit &amp; comparison</h3><p>Read-only run evidence, reconciliation and comparison. Rules-based; AI and external connections are not enabled.</p></div><button className="btn btn-secondary" disabled={asking} onClick={()=>{clear();setRuns(null);setCurrent('');setPrior('');setRefresh(v=>v+1)}}>Refresh intelligence runs</button></div>
    {runs===null&&!listError&&<p role="status">Loading authorized payroll runs…</p>}
    {listError&&<p role="alert">{listError}</p>}
    {runs?.length===0&&<p>No payroll calculation snapshots available.</p>}
    {runs?.length>0&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();setReport(null);setReportError('');setAnswer(null);setQueryError('');setOffset(0);setApplied({current,prior,percent,absolute});}}>
      <label>Audit run<select className="form-select" required value={current} disabled={asking} onChange={e=>{clear();setCurrent(e.target.value)}}><option value="">Select run</option>{runs.map(r=><option key={r.id} value={r.id}>{label(r)}</option>)}</select></label>
      <label>Compare with<select className="form-select" value={prior} disabled={asking} onChange={e=>{clear();setPrior(e.target.value)}}><option value="">No comparison</option>{runs.map(r=><option key={r.id} value={r.id}>{label(r)}</option>)}</select></label>
      <label>Variance threshold (%)<input className="form-input" type="number" required min="0" max="1000" step="0.1" value={percent} onChange={e=>{clear();setPercent(e.target.value)}} disabled={asking}/></label>
      <label>Absolute threshold (run currency)<input className="form-input" type="number" required min="0" max="10000000" step="0.01" value={absolute} onChange={e=>{clear();setAbsolute(e.target.value)}} disabled={asking}/></label>
      <button className="btn btn-primary" disabled={!current||same||asking}>Audit selected run</button>
    </form>}
    {runs?.length>0&&<div className="payroll-heading"><button className="btn btn-secondary btn-sm" disabled={!runOffset||asking} onClick={()=>{clear();setRuns(null);setCurrent('');setPrior('');setRunOffset(v=>Math.max(0,v-50))}}>Previous audit runs</button><button className="btn btn-secondary btn-sm" disabled={!runMore||asking} onClick={()=>{clear();setRuns(null);setCurrent('');setPrior('');setRunOffset(v=>v+50)}}>Next audit runs</button></div>}
    {applied&&!report&&!reportError&&<p role="status">Calculating evidence from selected snapshots…</p>}
    {reportError&&<p role="alert">{reportError}</p>}
    {audit&&<div className="surface-card payroll-panel" aria-label="Run audit result">
      <h3>Run {audit.run_ref} · {audit.period_start} – {audit.period_end}</h3><p>{audit.reconciliation_basis}</p>{audit.provenance&&<small>Snapshot captured {audit.provenance.captured_at} · {audit.provenance.normalization_version}</small>}
      <div className="app-kpi-grid">{Object.entries(audit.totals).map(([k,v])=><div className="app-kpi-card" key={k}><div className="kpi-tile-label">{k}</div><strong>{amount(v,audit.currency)}</strong><small>{audit.amount_coverage[k]} calculated rows{audit.coverage_complete?.[k]===false?" · partial coverage":""}</small></div>)}</div>
      <p>{audit.candidate_count} candidates · {audit.counts.calculated||0} calculated · {audit.counts.blocked||0} blocked · {audit.finding_count} findings</p>
      {audit.limitations.map(v=><p key={v}>{v}</p>)}
      {audit.attention?.items?.length>0&&<section aria-label="Run evidence attention"><h3>Evidence to review in this run</h3><ul>{audit.attention.items.map(item=><li key={item.category}>{item.label}: {item.count}</li>)}</ul></section>}
      <h3>Audit findings</h3>
      {!audit.findings.length?<p>No findings on this page.</p>:<ul className="payroll-list">{audit.findings.map((f,i)=><li key={f.employee_ref+':'+f.code+':'+i}><div><strong>{f.code.replaceAll('_',' ')}</strong><small>Employee record {f.employee_ref} · {f.detail}</small></div><span>{f.severity}</span></li>)}</ul>}
      {variance&&<><h3>Variance evidence</h3><p>{variance.comparison.replaceAll('_',' ')} · {variance.review_count} threshold flags · {variance.new_employee_refs_count} new / {variance.missing_employee_refs_count} missing records</p><p>Recorded net change: {amount(variance.total_changes.net,audit.currency)}</p>{variance.matched_net_count!==undefined&&<p>Matched calculated net change: {amount(variance.matched_net_change,audit.currency)} ({variance.matched_net_count} records)</p>}{variance.limitations.map(v=><p key={v}>{v}</p>)}<ul className="payroll-list">{variance.changes.map(r=><li key={r.employee_ref}><div><strong>Employee record {r.employee_ref} · {r.status}</strong><small>{r.reason}</small>{r.evidence?.map(e=><small key={e.component}>{e.component}: {amount(e.change,audit.currency)}</small>)}</div><span>{amount(r.net_change,audit.currency)}</span></li>)}</ul></>}
      <div className="payroll-heading"><button className="btn btn-secondary btn-sm" disabled={!offset||asking} onClick={()=>{setReport(null);setOffset(v=>Math.max(0,v-50))}}>Previous findings</button><button className="btn btn-secondary btn-sm" disabled={asking||(!audit.findings_has_more&&!variance?.changes_has_more)} onClick={()=>{setReport(null);setOffset(v=>v+50)}}>Next findings</button></div>
      <form className="payroll-form" onSubmit={e=>{e.preventDefault();setAnswer(null);setQueryError('');setAsking(true);setQueryGeneration(v=>v+1)}}>
        <label>Ask about this payroll run<input className="form-input" required maxLength={300} disabled={asking} value={question} onChange={e=>{setQuestion(e.target.value);setAnswer(null)}} placeholder="What is total net pay?"/></label><button className="btn btn-secondary" disabled={asking||!question.trim()}>{asking?'Checking evidence…':'Ask payroll'}</button>
      </form>
      {queryError&&<p role="alert">{queryError}</p>}{answer&&<div role="status"><strong>{answer.intent==='unsupported'?'Question not supported':'Evidence-based answer'}</strong><p>{answer.answer}</p>{answer.source?<small>Source: run {answer.source.run_ref}{answer.source.source_revision!=null?' · revision '+answer.source.source_revision:''} · {answer.source.period_start} – {answer.source.period_end}</small>:<small>No payroll evidence queried.</small>}</div>}
    </div>}
  </section>;
}
