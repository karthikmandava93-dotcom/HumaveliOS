import {useEffect,useState} from 'react';
import {apiRequest} from '../../lib/api';
const root='/payroll/processing';
const issues={MISSING_COMPENSATION:'Missing salary structure',PARTIAL_MONTH_REVIEW:'Partial month requires review',MID_MONTH_REVISION_REVIEW:'Mid-month revision requires review',INACTIVE_EMPLOYEE_REVIEW:'Inactive employee requires review',DELETED_EMPLOYEE_REVIEW:'Deleted employee requires review',INVALID_STRUCTURE:'Invalid structure',INVALID_TOTALS:'Invalid salary totals'};
const money=v=>v==null?'—':'₹'+v;
const periodLabel=p=>p.year+' / '+String(p.month).padStart(2,'0');
export function PayrollProcessingPanel({canAdjust}){
  const [periods,setPeriods]=useState([]),[runs,setRuns]=useState([]),[periodId,setPeriodId]=useState(''),[runId,setRunId]=useState('');
  const [candidates,setCandidates]=useState([]),[adjustments,setAdjustments]=useState([]),[entries,setEntries]=useState([]),[lines,setLines]=useState([]);
  const [entryId,setEntryId]=useState(''),[offset,setOffset]=useState(0),[employee,setEmployee]=useState(''),[reference,setReference]=useState(''),[category,setCategory]=useState('Bonus'),[amount,setAmount]=useState('');
  const [revision,setRevision]=useState(0),[busy,setBusy]=useState(true),[saving,setSaving]=useState(false),[detailBusy,setDetailBusy]=useState(false),[error,setError]=useState(''),[denied,setDenied]=useState(false);
  const selectedPeriod=periods.find(p=>String(p.id)===periodId);
  const selectedRun=runs.find(r=>String(r.id)===runId);
  function fail(e){setError(e.message||'Payroll request failed.');if(e.status===401||e.status===403)setDenied(true);}
  useEffect(()=>{
    const c=new AbortController();
    setBusy(true);setError('');
    Promise.all(['/periods','/runs'].map(p=>apiRequest(root+p,{signal:c.signal}))).then(([p,r])=>{if(!c.signal.aborted){setPeriods(p);setRuns(r);}}).catch(e=>{if(!c.signal.aborted){setPeriods([]);setRuns([]);fail(e);}}).finally(()=>{if(!c.signal.aborted)setBusy(false);});
    return()=>c.abort();
  },[revision]);
  useEffect(()=>{
    const c=new AbortController();setCandidates([]);setAdjustments([]);setEmployee('');
    if(periodId&&!denied)Promise.all(['/candidates','/adjustments'].map(p=>apiRequest(root+'/periods/'+periodId+p,{signal:c.signal}))).then(([a,b])=>{if(!c.signal.aborted){setCandidates(a);setAdjustments(b);}}).catch(e=>{if(!c.signal.aborted)fail(e);});
    return()=>c.abort();
  },[periodId,revision,denied]);
  useEffect(()=>{
    const c=new AbortController();setEntries([]);setEntryId('');setLines([]);setDetailBusy(Boolean(runId));
    if(runId&&!denied)apiRequest(root+'/runs/'+runId+'/entries?offset='+offset+'&limit=100',{signal:c.signal}).then(x=>{if(!c.signal.aborted)setEntries(x);}).catch(e=>{if(!c.signal.aborted)fail(e);}).finally(()=>{if(!c.signal.aborted)setDetailBusy(false);});
    return()=>c.abort();
  },[runId,offset,revision,denied]);
  useEffect(()=>{
    const c=new AbortController();setLines([]);
    if(runId&&entryId&&!denied)apiRequest(root+'/runs/'+runId+'/entries/'+entryId+'/lines',{signal:c.signal}).then(x=>{if(!c.signal.aborted)setLines(x);}).catch(e=>{if(!c.signal.aborted)fail(e);});
    return()=>c.abort();
  },[runId,entryId,denied]);
  async function mutate(path,body,success){
    setSaving(true);setError('');
    try{const result=await apiRequest(root+path,{method:'POST',body});success?.(result);setRevision(x=>x+1);}
    catch(e){fail(e);}
    finally{setSaving(false);}
  }
  if(denied)return <section className="surface-card payroll-panel"><h2>Payroll processing access restricted</h2><p role="alert">Authorization changed. Refresh the payroll workspace.</p></section>;
  return <section className="surface-card payroll-panel processing-panel">
    <div className="payroll-heading"><h2>Payroll Command Centre</h2><button className="btn btn-secondary" type="button" disabled={busy||saving} onClick={()=>setRevision(x=>x+1)}>Refresh processing</button></div>
    <p>Estimated calculations only. Full-month configurations are supported; partial-month cases require review. No approval, statutory calculation or payment occurs here.</p>
    {busy&&<p role="status">Loading payroll processing…</p>}{error&&<p role="alert">{error}</p>}
    {!busy&&<>
      <label>Processing period<select aria-label="Processing period" className="form-select" value={periodId} onChange={e=>{setPeriodId(e.target.value);setRunId('');setOffset(0);setEntryId('');}}><option value="">Select period</option>{periods.map(p=><option key={p.id} value={p.id}>{periodLabel(p)} · {p.status}</option>)}</select></label>
      {selectedPeriod&&<>
        <div className="payroll-kpis"><div><small>Candidate employees</small><strong>{candidates.length}</strong></div><div><small>Eligibility review</small><strong>{candidates.filter(e=>e.eligibility_issue).length}</strong></div><div><small>Latest snapshot revision</small><strong>{selectedPeriod.latest_revision}</strong></div></div>
        <h3>Candidate eligibility</h3><ul className="payroll-list">{candidates.filter(e=>e.eligibility_issue).map(e=><li key={e.id}>{e.employee_code} · {issues[e.eligibility_issue]||e.eligibility_issue}</li>)}</ul>
        <button type="button" className="btn btn-primary" disabled={saving||selectedPeriod.status!=='Open'} onClick={()=>mutate('/runs',{period_id:selectedPeriod.id,expected_revision:selectedPeriod.latest_revision},r=>{setRunId(String(r.id));setOffset(0);})}>Calculate payroll snapshot</button>
        <h3>Payroll adjustments</h3>
        {canAdjust&&selectedPeriod.status==='Open'&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate('/adjustments',{period_id:selectedPeriod.id,employee_id:Number(employee),reference,category,amount},()=>{setReference('');setAmount('');});}}>
          <label>Adjustment employee<select aria-label="Adjustment employee" required className="form-select" value={employee} onChange={e=>setEmployee(e.target.value)}><option value="">Select employee</option>{candidates.filter(x=>!x.eligibility_issue).map(x=><option key={x.id} value={x.id}>{x.employee_code} · {x.name}</option>)}</select></label>
          <label>Adjustment reference<input className="form-input" required maxLength={40} pattern="[A-Z][A-Z0-9_]*" value={reference} onChange={e=>setReference(e.target.value.toUpperCase())}/></label>
          <label>Adjustment category<select aria-label="Adjustment category" className="form-select" value={category} onChange={e=>setCategory(e.target.value)}><option>Bonus</option><option>Arrears</option><option>OneTimeDeduction</option></select></label>
          <label>Adjustment amount<input className="form-input" required inputMode="decimal" pattern="[0-9]{1,10}(\.[0-9]{1,2})?" value={amount} onChange={e=>setAmount(e.target.value)}/></label>
          <button className="btn btn-primary" disabled={saving}>Record adjustment</button>
        </form>}
        {adjustments.length===0?<p>No adjustments recorded.</p>:<ul className="payroll-list">{adjustments.map(a=><li key={a.id}><div><strong>{a.reference} · {money(a.amount)}</strong><small>{a.category} · {candidates.find(e=>e.id===a.employee_id)?.employee_code||a.employee_id} · {a.voided?'Voided':'Active'}</small></div>{canAdjust&&!a.voided&&selectedPeriod.status==='Open'&&<button type="button" className="btn btn-secondary" disabled={saving} onClick={()=>{if(window.confirm('Void this adjustment for future snapshots?'))mutate('/adjustments/'+a.id+'/void',undefined);}}>Void adjustment</button>}</li>)}</ul>}
      </>}
      <h3>Calculation history</h3>
      <label>Payroll snapshot<select aria-label="Payroll snapshot" className="form-select" value={runId} onChange={e=>{setRunId(e.target.value);setOffset(0);setEntryId('');}}><option value="">Select snapshot</option>{runs.filter(r=>!periodId||String(r.period_id)===periodId).map(r=><option key={r.id} value={r.id}>{periodLabel(r)} · revision {r.revision} · {r.status}</option>)}</select></label>
      {selectedRun&&<>
        <p>Revision {selectedRun.revision} · {selectedRun.status} · Historical estimate, not approved or paid.</p>
        <div className="payroll-kpis">{[['Candidates',selectedRun.candidate_count],['Calculated',selectedRun.calculated_count],['Blocked',selectedRun.blocked_count],['Calculated gross',money(selectedRun.gross)],['Configured deductions',money(selectedRun.deductions)],['Employer contributions',money(selectedRun.employer)],['Estimated net',money(selectedRun.net)]].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
        <h3>Validation Centre &amp; payroll register</h3>
        {detailBusy&&<p role="status">Loading payroll register…</p>}
        <ul className="payroll-list">{entries.map(e=><li key={e.id}><div><strong>{e.employee_code} · {e.employee_name}</strong><small>{e.status} · {e.issue?issues[e.issue]||e.issue:money(e.net)}</small></div><button type="button" className="btn btn-secondary" onClick={()=>setEntryId(String(e.id))}>View breakdown</button></li>)}</ul>
        <div className="payroll-heading"><button type="button" className="btn btn-secondary" disabled={offset===0||detailBusy} onClick={()=>setOffset(x=>Math.max(0,x-100))}>Previous entries</button><span>Entries {offset+1}–{offset+entries.length}</span><button type="button" className="btn btn-secondary" disabled={offset+100>=selectedRun.candidate_count||detailBusy} onClick={()=>setOffset(x=>x+100)}>Next entries</button></div>
        {entryId&&<article className="payroll-revision"><h4>Calculation breakdown</h4>{lines.length===0?<p>No calculated lines available.</p>:<ul className="payroll-list">{lines.map((l,i)=><li key={i}><div>{l.name}<small>{l.kind} · {l.source}</small></div><strong>{money(l.amount)}</strong></li>)}</ul>}</article>}
      </>}
    </>}
  </section>;
}
