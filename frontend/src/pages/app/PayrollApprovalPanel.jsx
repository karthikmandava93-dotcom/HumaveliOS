import {useEffect,useState} from 'react';
import {apiRequest} from '../../lib/api';
const root='/payroll/governance';
const period=r=>r.year+' / '+String(r.month).padStart(2,'0');
const money=v=>v==null?'—':'₹'+v;
const status=s=>s==='UnderReview'?'Under review':s;
export function PayrollApprovalPanel({canAudit,onChanged}){
  const [queue,setQueue]=useState({available:[],approvals:[]}),[selected,setSelected]=useState('');
  const [entries,setEntries]=useState([]),[history,setHistory]=useState([]),[reason,setReason]=useState('');
  const [busy,setBusy]=useState(true),[saving,setSaving]=useState(false),[detailBusy,setDetailBusy]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[denied,setDenied]=useState(false),[rev,setRev]=useState(0);
  const [confirmation,setConfirmation]=useState(null);
  const approval=queue.approvals.find(a=>String(a.id)===selected);
  function fail(e){setError(e.message||'Payroll governance request failed.');if(e.status===401||e.status===403)setDenied(true);}
  useEffect(()=>{
    const c=new AbortController();setBusy(true);setError('');
    apiRequest(root+'/queue',{signal:c.signal}).then(data=>{
      if(c.signal.aborted)return;
      if(!Array.isArray(data?.available)||!Array.isArray(data?.approvals))throw Error('Approval queue unavailable.');
      setQueue(data);
    }).catch(e=>{if(!c.signal.aborted){setQueue({available:[],approvals:[]});fail(e);}}).finally(()=>{if(!c.signal.aborted)setBusy(false);});
    return()=>c.abort();
  },[rev]);
  useEffect(()=>{
    const c=new AbortController();setEntries([]);setHistory([]);setReason('');setDetailBusy(Boolean(selected));
    if(selected&&!denied){
      const paths=['/entries',...(canAudit?['/history']:[])];
      Promise.all(paths.map(p=>apiRequest(root+'/approvals/'+selected+p,{signal:c.signal}))).then(([e,h])=>{if(!c.signal.aborted){setEntries(e);setHistory(h||[]);}}).catch(e=>{if(!c.signal.aborted)fail(e);}).finally(()=>{if(!c.signal.aborted)setDetailBusy(false);});
    }
    return()=>c.abort();
  },[selected,rev,canAudit,denied]);
  async function mutate(path,body,message){
    setSaving(true);setError('');setNotice('');
    try{
      const result=await apiRequest(root+path,{method:'POST',body});
      if(!result||!Number.isInteger(result.id)||!Array.isArray(result.allowed_actions))throw Error('Invalid payroll decision response. Refresh approvals before retrying.');
      setQueue(q=>({available:q.available.filter(r=>r.id!==result.run.id),approvals:[result,...q.approvals.filter(a=>a.id!==result.id)]}));
      setSelected(String(result.id));setNotice(message);setReason('');setRev(v=>v+1);
      onChanged?.(result);
    }catch(e){fail(e);}
    finally{setSaving(false);}
  }
  if(denied)return <section className="surface-card payroll-panel"><h2>Payroll governance access restricted</h2><p role="alert">Authorization changed. Refresh the payroll workspace.</p></section>;
  return <section className="surface-card payroll-panel governance-panel" aria-label="Payroll Approval Centre">
    <div className="governance-banner"><div><small>PAYROLL GOVERNANCE</small><h2>Payroll Approval Centre</h2><p>Independent review and finalization of calculated payroll estimates.</p></div><button type="button" className="btn btn-secondary" disabled={busy||saving||Boolean(confirmation)} onClick={()=>setRev(v=>v+1)}>Refresh approvals</button></div>
    {confirmation&&<section className="payroll-revision" role="region" aria-label="Confirm payroll decision"><h3>Confirm payroll decision</h3><p>{confirmation.prompt}</p><div className="payroll-heading"><button type="button" className="btn btn-secondary" onClick={()=>setConfirmation(null)}>Cancel decision</button><button type="button" className="btn btn-primary" disabled={saving||busy||detailBusy} onClick={()=>{const pending=confirmation;setConfirmation(null);mutate(pending.path,pending.body,pending.message);}}>Confirm decision</button></div></section>}
    {busy&&<p role="status">Loading approval queue…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {!busy&&<>
      <div className="payroll-kpis">{[['Ready for submission',queue.available.length],['Awaiting review',queue.approvals.filter(a=>['Submitted','UnderReview'].includes(a.status)).length],['Awaiting finalization',queue.approvals.filter(a=>a.status==='Approved').length],['Finalized (listed)',queue.approvals.filter(a=>a.status==='Finalized').length]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      <p>Counts cover the listed queue. Finalization locks a period; it does not pay salaries or certify statutory compliance.</p>
      <h3>Ready for submission</h3>
      {queue.available.length===0?<p>No eligible snapshots available for submission.</p>:<ul className="payroll-list">{queue.available.map(r=><li key={r.id}><div><strong>{period(r)} · revision {r.revision}</strong><small>{r.calculated_count} calculated · {money(r.net)} estimated net</small></div><button type="button" className="btn btn-primary" disabled={saving||Boolean(confirmation)} onClick={()=>{setConfirmation({path:'/submit',body:{run_id:r.id,expected_revision:r.revision},message:'Payroll submitted for review.',prompt:'Submit this exact payroll revision for independent review?'});}}>Submit for review</button></li>)}</ul>}
      <h3>Approval queue</h3>
      <label>Approval record<select aria-label="Approval record" className="form-select" value={selected} disabled={saving||Boolean(confirmation)} onChange={e=>setSelected(e.target.value)}><option value="">Select approval</option>{queue.approvals.map(a=><option key={a.id} value={a.id}>{period(a.run)} · revision {a.run.revision} · {status(a.status)}</option>)}</select></label>
      {approval&&<article className="payroll-revision">
        <div className="payroll-heading"><h3>{period(approval.run)} · revision {approval.run.revision}</h3><span className="governance-status">{status(approval.status)}</span></div>
        <div className="payroll-kpis">{[['Employees',approval.run.calculated_count],['Blocking issues',approval.run.blocked_count],['Gross earnings',money(approval.run.gross)],['Configured deductions',money(approval.run.deductions)],['Employer contributions',money(approval.run.employer)],['Estimated net',money(approval.run.net)]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
        <h4>Submitted payroll register</h4>
        {detailBusy?<p role="status">Loading review details…</p>:entries.length===0?<p>No review entries available.</p>:<ul className="payroll-list">{entries.map(e=><li key={e.employee_id}><div><strong>{e.employee_code} · {e.employee_name}</strong><small>{e.status} · estimated net {money(e.net)}</small><details><summary>Salary calculation lines</summary><ul className="payroll-list">{e.lines.map((l,i)=><li key={i}><div>{l.name}<small>{l.kind} · {l.source}</small></div><strong>{money(l.amount)}</strong></li>)}</ul></details></div></li>)}</ul>}
        {canAudit&&<><h4>Confidential approval timeline</h4><ul className="payroll-list">{history.map(e=><li key={e.version}><div><strong>{e.action} · version {e.version}</strong><small>Actor #{e.actor_id} · {e.created_at}</small>{e.reason&&<p>{e.reason}</p>}</div></li>)}</ul></>}
        {approval.allowed_actions.length>0&&<form className="governance-actions" onSubmit={e=>e.preventDefault()}>
          {approval.allowed_actions.includes('Reject')&&<label>Rejection reason<textarea className="form-input" aria-label="Rejection reason" rows={3} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>}
          <div className="payroll-heading">{approval.allowed_actions.map(action=><button key={action} type="button" className={'btn '+(action==='Reject'?'btn-secondary':'btn-primary')} disabled={saving||Boolean(confirmation)||detailBusy||entries.length===0||(action==='Reject'&&!reason.trim())} onClick={()=>{
            setConfirmation({path:'/approvals/'+approval.id+'/decision',body:{expected_version:approval.version,action,...(action==='Reject'?{reason:reason.trim()}:{})},message:'Payroll decision recorded.',prompt:action==='Finalize'?'Finalize this approved revision and irreversibly lock its period? No payment will occur.':action+' this payroll submission?'});
          }}>{({Review:'Start independent review',Approve:'Approve payroll',Reject:'Reject payroll',Finalize:'Finalize payroll'})[action]}</button>)}</div>
        </form>}
        {approval.status==='Finalized'&&<p>Finalized estimate — period locked. No salary payment has been initiated.</p>}
        {approval.status==='Rejected'&&<p>Rejected — a new calculation revision is required before resubmission.</p>}
      </article>}
    </>}
  </section>;
}
