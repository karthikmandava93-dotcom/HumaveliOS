import { useCallback, useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api';

const PAGE_SIZE = 30;
const empty = { reported_actual: '', confidence: 'On track', note: '', blocker: '' };
const key = () => crypto.randomUUID();
const stamp = value => value ? new Date(value.endsWith('Z') || /[+-]\d\d:\d\d$/.test(value) ? value : value+'Z').toLocaleString() : 'Not recorded';

export function PerformanceCheckInsPanel({ cycle }) {
  const [rows,setRows]=useState(null),[offset,setOffset]=useState(0),[more,setMore]=useState(false);
  const [loading,setLoading]=useState(true),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [attention,setAttention]=useState(null);
  const [selectedId,setSelectedId]=useState(null),[history,setHistory]=useState(null),[historyMore,setHistoryMore]=useState(false),[historyError,setHistoryError]=useState('');
  const [draft,setDraft]=useState(empty),[busy,setBusy]=useState(false);
  const requestKey=useRef(key()),listRequest=useRef(null),historyRequest=useRef(null);
  const load=useCallback(async(next=0)=>{
    listRequest.current?.abort();historyRequest.current?.abort();
    const controller=new AbortController();listRequest.current=controller;
    setSelectedId(null);setHistory(null);setRows(null);setAttention(null);setLoading(true);setError('');
    try {
      const params=new URLSearchParams({offset:String(next),limit:String(PAGE_SIZE)});
      if(cycle)params.set('cycle',cycle);
      const data=await apiRequest('/performance-engine/key-results?'+params,{signal:controller.signal});
      if(controller.signal.aborted)return;
      if(!Array.isArray(data.items))throw Error('Unexpected check-in response.');
      setRows(data.items);setAttention(data.attention||null);setOffset(next);setMore(data.has_more===true);
    }catch(e){if(!controller.signal.aborted)setError(e.message||'Unable to load check-ins.');}
    finally{if(!controller.signal.aborted)setLoading(false)}
  },[cycle]);
  useEffect(()=>{load();return()=>{listRequest.current?.abort();historyRequest.current?.abort()}},[load]);
  const select=async(row,next=0)=>{
    historyRequest.current?.abort();
    const controller=new AbortController();historyRequest.current=controller;
    setSelectedId(row.id);setHistoryError('');
    if(next===0){setDraft({...empty,reported_actual:String(row.latest_check_in?.reported_actual??row.official_actual)});requestKey.current=key();setHistory(null);}
    try{
      const data=await apiRequest('/performance-engine/key-results/'+row.id+'/check-ins?offset='+next+'&limit=20',{signal:controller.signal});
      if(controller.signal.aborted)return;
      if(!Array.isArray(data.items))throw Error('Unexpected history response.');
      setHistory(old=>next?[...(old||[]),...data.items]:data.items);setHistoryMore(data.has_more===true);
    }catch(e){if(!controller.signal.aborted){setHistoryError(e.message||'History unavailable.');setHistory(null);setHistoryMore(false)}}
  };
  const selected=rows?.find(r=>r.id===selectedId);
  const change=(field,value)=>{requestKey.current=key();setDraft(p=>({...p,[field]:value}));};
  const submit=async e=>{
    e.preventDefault();if(!selected?.can_check_in||busy||history===null)return;
    setBusy(true);setError('');setNotice('');
    try {
      await apiRequest('/performance-engine/key-results/'+selected.id+'/check-ins',{method:'POST',body:{...draft,reported_actual:Number(draft.reported_actual),blocker:draft.blocker.trim()||null,request_key:requestKey.current}});
      setNotice('Check-in recorded. Official result unchanged.');await load(offset);
    }catch(e){setError(e.message||'Check-in could not be confirmed. Retry the same submission or refresh.');}
    finally{setBusy(false)}
  };
  return <section className="goals-insights surface-card" aria-label="Continuous OKR check-ins">
    <div className="goals-toolbar"><div><h2>Continuous OKR check-ins</h2><p>Report measurable progress and blockers. The evidence monitor uses transparent rules; it does not generate ratings or change official results.</p></div><button className="btn btn-secondary btn-sm" onClick={()=>load(offset)} disabled={loading||busy}>Refresh check-ins</button></div>
    {notice&&<div role="status" className="app-alert app-alert--info">{notice}</div>}
    {error&&<div role="alert" className="app-alert app-alert--error">{error}</div>}
    {loading&&<p role="status">Loading authorized key results…</p>}
    {rows?.length===0&&<p>No aligned key results in this scope. HR can connect goals to objectives in Alignment.</p>}
    {attention?.items?.length>0&&<section aria-label="Evidence attention for this page"><h3>Evidence to review on this page</h3><ul>{attention.items.map(item=><li key={item.category}>{item.label}: {item.count}</li>)}</ul><small>One key result can appear in several categories.</small></section>}
    {rows?.map(row=><article key={row.id} className="surface-card" style={{padding:16}}>
      <div className="goals-toolbar"><div><strong>{row.goal_title}</strong><p>{row.objective_title} · {row.employee_name} · {row.cycle}</p></div><span className="status-pill status-pill--neutral">{row.health.status}</span></div>
      <p>{row.metric}: official {row.official_actual} / {row.target}{row.latest_check_in? ' · Reported '+row.latest_check_in.reported_actual : ''}</p>
      <progress aria-label={'Official result for '+row.metric} max={Math.max(1,row.target)} value={Math.min(row.official_actual,Math.max(1,row.target))}/>
      <ul>{row.health.reasons.map(reason=><li key={reason}>{reason}</li>)}</ul>
      <small>Last check-in: {stamp(row.latest_check_in?.created_at)}</small>
      <div><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>select(row)}>Review check-ins for {row.metric}</button></div>
    </article>)}
    {rows?.length>0&&<div className="goals-toolbar"><button className="btn btn-secondary btn-sm" disabled={!offset||busy||loading} onClick={()=>load(Math.max(0,offset-PAGE_SIZE))}>Previous results</button><span>Results {offset+1}–{offset+rows.length}</span><button className="btn btn-secondary btn-sm" disabled={!more||busy||loading} onClick={()=>load(offset+PAGE_SIZE)}>Next results</button></div>}
    {selected&&<section className="surface-card goals-insights" style={{padding:16}} aria-label="Check-in detail">
      <div className="goals-toolbar"><h3>{selected.metric} check-in history</h3><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>{historyRequest.current?.abort();setSelectedId(null);setHistory(null)}}>Close history</button></div>
      {historyError&&<div role="alert">{historyError}<button className="btn btn-secondary btn-sm" onClick={()=>select(selected)}>Retry history</button></div>}
      {history===null&&!historyError&&<p role="status">Loading history…</p>}
      {history?.length===0&&<p>No check-ins recorded.</p>}
      {history?.map(row=><div key={row.id} className="surface-card" style={{padding:12}}><strong>{row.confidence} · {row.reported_actual} / {row.target_at_submission}</strong><p>{row.note}</p>{row.blocker&&<p>Blocker: {row.blocker}</p>}<small>{row.submitter_role} · {stamp(row.created_at)} · Official at submission: {row.official_actual_at_submission}</small></div>)}
      {historyMore&&history&&<button className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>select(selected,history.length)}>More history</button>}
      {selected.can_check_in&&history!==null&&<form className="goals-insights" onSubmit={submit}>
        <h3>Record a check-in</h3>
        <label>Reported actual<input className="form-input" type="number" required min="0" max="1000000000" step="1" value={draft.reported_actual} disabled={busy} onChange={e=>change('reported_actual',e.target.value)}/></label>
        <label>Confidence<select className="form-select" value={draft.confidence} disabled={busy} onChange={e=>change('confidence',e.target.value)}>{['On track','At risk','Blocked'].map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Evidence / progress note<textarea className="form-textarea" required maxLength={2000} rows={3} value={draft.note} disabled={busy} onChange={e=>change('note',e.target.value)}/></label>
        <label>Blocker<textarea className="form-textarea" required={draft.confidence==='Blocked'} maxLength={1000} rows={2} value={draft.blocker} disabled={busy} onChange={e=>change('blocker',e.target.value)}/></label>
        <button className="btn btn-primary" disabled={busy||!draft.note.trim()||draft.reported_actual===''||(draft.confidence==='Blocked'&&!draft.blocker.trim())}>{busy?'Recording…':'Record check-in'}</button>
      </form>}
    </section>}
  </section>;
}
