import {useEffect,useRef,useState} from 'react';
import {apiRequest} from '../../lib/api';

const root='/hr-offboarding';
const deadlineLabels={past_last_day:'Past last working day',due_within_seven_days:'Within seven days',upcoming:'Upcoming'};
const sourceLabels={explicit_reporting_link:'Explicit reporting manager',active_case_author:'Active HR case author'};

export function ExitWorkflowQueue({parentBusy,onOpen,revision}){
  const [open,setOpen]=useState(false),[data,setData]=useState(null),[offset,setOffset]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const refresh=async(next=offset)=>{
    if(pending.current)return;
    const ctl=new AbortController();pending.current=ctl;setBusy(true);setError('');setData(null);
    try{
      const result=await apiRequest(root+'/workflow/v1?limit=25&offset='+next,{signal:ctl.signal});
      if(ctl.signal.aborted)return;
      if(result?.schema_version!=='1.0'||!Array.isArray(result.items))throw Error('Workflow queue unavailable');
      setData({...result,revision});setOffset(next);
    }catch(err){if(!ctl.signal.aborted)setError(err.message||'Workflow queue unavailable');}
    finally{if(pending.current===ctl)pending.current=null;if(!ctl.signal.aborted)setBusy(false);}
  };
  const current=data?.revision===revision?data:null;
  return <section className="surface-card hr-ops-panel hcm-exit-workflow" aria-label="Exit workflow monitor">
    <h2>Exit workflow monitor</h2>
    <p>Active cases ordered by last working day. Calendar-day deadlines and outstanding evidence are calculated from recorded cases.</p>
    <button className="btn btn-secondary" type="button" disabled={busy||parentBusy} onClick={()=>{setOpen(true);refresh(0);}}>{open?'Refresh workflow queue':'Open workflow queue'}</button>
    {open&&error&&<p role="alert">{error}</p>}
    {open&&busy&&<p role="status">Loading workflow queue…</p>}
    {open&&!busy&&!error&&!current&&data&&<p role="status">Case information changed. Refresh the workflow queue.</p>}
    {open&&current&&<>
      <p>As of {current.as_of} · Page {Math.floor(offset/25)+1}</p>
      {!current.items.length&&<p>No active exit cases on this page.</p>}
      {current.items.map(item=><article className="hr-ops-comment" key={item.case_id}>
        <strong>Case #{item.case_id} · {deadlineLabels[item.deadline_state]||'Deadline unavailable'}</strong>
        <p>Last day {item.last_day} · {item.status}</p>
        <p>{item.pending_clearances} pending · {item.unassigned_clearances} unassigned · {item.unavailable_owners} unavailable owners · {item.letters_outstanding} letters outstanding</p>
        <p><strong>Next:</strong> {item.next_action}</p>
        <button className="btn btn-secondary" type="button" disabled={busy||parentBusy} onClick={()=>onOpen(item.case_id)}>Review workflow case #{item.case_id}</button>
      </article>)}
      <div className="hr-ops-actions"><button className="btn btn-secondary" type="button" disabled={busy||parentBusy||!offset} onClick={()=>refresh(offset-25)}>Previous workflow page</button><button className="btn btn-secondary" type="button" disabled={busy||parentBusy||!current.has_more} onClick={()=>refresh(offset+25)}>Next workflow page</button></div>
    </>}
  </section>;
}

export function ExitWorkflowRouting({caseId,version,parentBusy,onConfirmed}){
  const [preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const action=async fn=>{
    if(pending.current)return;
    const ctl=new AbortController();pending.current=ctl;setBusy(true);setError('');
    try{await fn(ctl.signal);}
    catch(err){if(!ctl.signal.aborted){setPreview(null);setError(err.message||'Routing unavailable');}}
    finally{if(pending.current===ctl)pending.current=null;if(!ctl.signal.aborted)setBusy(false);}
  };
  const review=()=>action(async signal=>{
    setPreview(null);
    const result=await apiRequest(root+'/cases/'+caseId+'/workflow/v1/preview',{signal});
    if(signal.aborted)return;
    if(result?.schema_version!=='1.0'||result.case_id!==caseId||result.version!==version||typeof result.preview_digest!=='string'||
       !Array.isArray(result.suggestions)||!Array.isArray(result.manual_clearances))throw Error('Case changed. Refresh the case and review routing again.');
    setPreview(result);
  });
  const confirm=()=>action(async signal=>{
    if(!preview||!preview.suggestions.length||preview.version!==version)return;
    const result=await apiRequest(root+'/cases/'+caseId+'/workflow/v1/confirm',{method:'POST',
      body:{expected_version:version,preview_digest:preview.preview_digest},signal});
    if(signal.aborted)return;
    if(result?.case_id!==caseId||!Number.isInteger(result.routed_count))throw Error('Routing response unavailable. Refresh the case before retrying.');
    setPreview(null);await onConfirmed(caseId,result.routed_count);
  });
  return <section className="hr-ops-comment hcm-exit-workflow" aria-label="Clearance routing">
    <h3>Clearance routing</h3>
    <p>Review suggested owners before applying. Existing owners are never overwritten, and no access is revoked automatically.</p>
    <button className="btn btn-secondary" type="button" disabled={busy||parentBusy} onClick={review}>Preview clearance routing</button>
    {error&&<p role="alert">{error}</p>}
    {preview&&<>
      {!preview.suggestions.length&&<p>No automatic owner suggestions available.</p>}
      {preview.suggestions.map(s=><div key={s.clearance_id}><strong>{s.category}</strong><p style={{overflowWrap:'anywhere'}}>{s.owner_email} · {sourceLabels[s.source]||'Verified routing source'}</p></div>)}
      {!!preview.manual_clearances.length&&<p>Manual owner selection: {preview.manual_clearances.join(', ')}</p>}
      {!!preview.suggestions.length&&<button className="btn btn-primary" type="button" disabled={busy||parentBusy} onClick={confirm}>Confirm suggested owners</button>}
    </>}
  </section>;
}
