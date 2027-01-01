import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

const ratings=['Exceeds expectations','Meets expectations','Needs improvement','Insufficient evidence'];
export function CalibrationPanel({subjectId,onChange}){
  const [open,setOpen]=useState(false);
  return <section className="surface-card payroll-panel"><div className="payroll-heading"><div><h3>Performance calibration</h3><p>Independent human review of the current evidence draft. No automatic rating or payroll change.</p></div><button className="btn btn-secondary" type="button" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close calibration':'Open calibration'}</button></div>{open&&<CalibrationWorkspace key={subjectId} subjectId={subjectId} onChange={onChange}/>}</section>
}
function CalibrationWorkspace({subjectId,onChange}){
  const path='/calibration/subjects/'+subjectId;
  const [refresh,setRefresh]=useState(0),[offset,setOffset]=useState(0),[read,setRead]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [rating,setRating]=useState(''),[rationale,setRationale]=useState(''),[note,setNote]=useState('');
  useEffect(()=>{
    const c=new AbortController();
    apiRequest(path+'?offset='+offset,{signal:c.signal}).then(data=>{if(!c.signal.aborted)setRead({refresh,offset,data})}).catch(e=>{if(!c.signal.aborted)setRead({refresh,offset,error:e.message||'Unable to load calibration.'})});
    return()=>c.abort();
  },[path,refresh,offset]);
  const current=read?.refresh===refresh&&read.offset===offset?read:null,data=current?.data,latest=offset===0?data?.items[0]:null;
  async function mutate(url,body){
    if(busy)return;
    setBusy(true);setError('');setNotice('');
    try{await apiRequest(url,{method:'POST',body});setRating('');setRationale('');setNote('');setOffset(0);setNotice('Calibration workflow updated.');onChange?.()}
    catch(e){setError(e.message||'Calibration update failed.')}finally{setBusy(false);setRefresh(v=>v+1)}
  }
  return <section className="surface-card payroll-panel" aria-label="Calibration decisions">
    <div className="payroll-heading"><h4>Human calibration decisions</h4><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>setRefresh(v=>v+1)}>Refresh calibration</button></div>
    {!current&&<p role="status">Loading calibration…</p>}{(error||current?.error)&&<p role="alert">{error||current.error}</p>}{notice&&<p role="status">{notice}</p>}
    {data&&<>{data.items.length===0?<p>No calibration decisions yet.</p>:<ul className="payroll-list">{data.items.map(r=><li key={r.id}><div><strong>Revision {r.revision} · {r.rating} · {r.status}</strong>{r.draft_revision!=null&&<small>Evidence draft revision {r.draft_revision}</small>}<p>{r.rationale}</p>{r.decision_note&&<p>Decision: {r.decision_note}</p>}</div></li>)}</ul>}
      {offset===0&&data.cycle_status==='Closed'&&data.draft_revision&&(!latest||latest.status==='Returned')&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate(path,{expected_version:data.subject_version,draft_revision:data.draft_revision,rating,rationale:rationale.trim()})}}>
        <label>Human-selected rating<select className="form-select" required disabled={busy} value={rating} onChange={e=>setRating(e.target.value)}><option value="">Select rating</option>{ratings.map(v=><option key={v}>{v}</option>)}</select></label>
        <label>Calibration rationale and evidence references<textarea aria-label="Calibration rationale and evidence references" className="form-input" required maxLength={3000} rows={4} disabled={busy} value={rationale} onChange={e=>setRationale(e.target.value)}/></label>
        <button className="btn btn-primary" disabled={busy||!rating||!rationale.trim()}>Propose calibration</button>
      </form>}
      {offset===0&&latest?.status==='Proposed'&&(latest.created_by===data.actor_id?<p>Awaiting a different authorized HR reviewer.</p>:<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate('/calibration/decisions/'+latest.id,{expected_version:latest.version,action:'Approved',note:note.trim()})}}>
        <label>Independent review note<textarea aria-label="Independent review note" className="form-input" required maxLength={1000} disabled={busy} value={note} onChange={e=>setNote(e.target.value)}/></label><button className="btn btn-primary" disabled={busy||!note.trim()}>Approve calibration</button><button type="button" className="btn btn-secondary" disabled={busy||!note.trim()} onClick={()=>mutate('/calibration/decisions/'+latest.id,{expected_version:latest.version,action:'Returned',note:note.trim()})}>Return calibration</button>
      </form>)}
      <div className="payroll-heading"><button type="button" className="btn btn-secondary btn-sm" disabled={busy||!offset} onClick={()=>setOffset(v=>Math.max(0,v-20))}>Previous decisions</button><button type="button" className="btn btn-secondary btn-sm" disabled={busy||!data.has_more} onClick={()=>setOffset(v=>v+20)}>Next decisions</button></div>
    </>}
  </section>
}
