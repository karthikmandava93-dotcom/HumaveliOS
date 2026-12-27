import {useEffect,useRef,useState} from 'react';
import {apiRequest,downloadPayslip} from '../../lib/api';
const root='/payroll/payslips';
const month=r=>r.year+' / '+String(r.month).padStart(2,'0');
export function PayslipPanel({employee=false,canGenerate=false,canAudit=false,sourceRevision=0}){
  const [archive,setArchive]=useState(null),[employeeList,setEmployeeList]=useState(null),[audit,setAudit]=useState(null);
  const [seal,setSeal]=useState(''),[personChoice,setPersonChoice]=useState(null),[offset,setOffset]=useState(0),[personOffset,setPersonOffset]=useState(0);
  const [selected,setSelected]=useState(null),[confirmation,setConfirmation]=useState(null);
  const [saving,setSaving]=useState(false),[denied,setDenied]=useState(false);
  const [error,setError]=useState(''),[notice,setNotice]=useState(''),[revision,setRevision]=useState(0);
  const [year,setYear]=useState(''),[periodMonth,setPeriodMonth]=useState(''),[status,setStatus]=useState(''),[applied,setApplied]=useState({year:'',month:'',status:''});
  const archiveKey=JSON.stringify([revision,sourceRevision,offset,canGenerate,employee,applied]);
  const peopleKey=JSON.stringify([seal,personOffset,revision,sourceRevision,canGenerate]);
  const auditKey=JSON.stringify([selected,revision,sourceRevision,canAudit]);
  const busy=archive?.key!==archiveKey;
  const rows=busy?[]:archive.rows, seals=busy?[]:archive.seals;
  const peopleBusy=Boolean(seal&&canGenerate&&employeeList?.key!==peopleKey);
  const people=seal&&canGenerate&&!peopleBusy?employeeList.people:[];
  const person=personChoice?.key===peopleKey?personChoice.value:'';
  const history=selected&&canAudit&&audit?.key===auditKey?audit.history:[];
  const lifetime=useRef(null);
  useEffect(()=>{const c=new AbortController();lifetime.current=c;return()=>c.abort();},[]);
  function fail(e){setError(e.message||'Salary statement request failed.');if(e.status===401||e.status===403){setDenied(true);setArchive(null);setEmployeeList(null);setAudit(null);}}
  useEffect(()=>{
    const c=new AbortController();
    const query=new URLSearchParams({offset:String(offset),limit:'50'});
    if(applied.year)query.set('year',applied.year);
    if(applied.month)query.set('month',applied.month);
    if(applied.status)query.set('status',applied.status);
    const paths=['?'+query.toString(),...(canGenerate?['/finalizations']:[])];
    Promise.all(paths.map(p=>apiRequest(root+p,{signal:c.signal}))).then(([list,available])=>{
      if(c.signal.aborted)return;
      if(!Array.isArray(list)||(canGenerate&&!Array.isArray(available)))throw Error('Salary statement archive unavailable.');
      setArchive({key:archiveKey,rows:list,seals:available||[]});
    }).catch(e=>{if(!c.signal.aborted){setArchive({key:archiveKey,rows:[],seals:[]});fail(e);}});
    return()=>c.abort();
  },[archiveKey,offset,canGenerate,applied]);
  useEffect(()=>{
    const c=new AbortController();
    if(seal&&canGenerate)apiRequest(root+'/finalizations/'+seal+'/employees?offset='+personOffset+'&limit=100',{signal:c.signal}).then(data=>{if(!c.signal.aborted){if(!Array.isArray(data))throw Error('Finalized employee list unavailable.');setEmployeeList({key:peopleKey,people:data});}}).catch(e=>{if(!c.signal.aborted){setEmployeeList({key:peopleKey,people:[]});fail(e);}});
    return()=>c.abort();
  },[peopleKey,seal,personOffset,canGenerate]);
  useEffect(()=>{
    const c=new AbortController();
    if(selected&&canAudit)apiRequest(root+'/'+selected+'/history',{signal:c.signal}).then(data=>{if(!c.signal.aborted){if(!Array.isArray(data))throw Error('Salary statement history unavailable.');setAudit({key:auditKey,history:data});}}).catch(e=>{if(!c.signal.aborted)fail(e);});
    return()=>c.abort();
  },[auditKey,selected,canAudit]);
  async function perform(){
    const pending=confirmation,signal=lifetime.current?.signal;
    if(!pending||saving||signal?.aborted)return;
    setConfirmation(null);setSaving(true);setError('');setNotice('');
    try{await apiRequest(root+pending.path,{method:'POST',body:pending.body,signal});if(signal?.aborted)return;setNotice(pending.message);setOffset(0);setRevision(v=>v+1);}
    catch(e){if(!signal?.aborted)fail(e);}
    finally{if(!signal?.aborted)setSaving(false);}
  }
  async function download(id){
    const signal=lifetime.current?.signal;setSaving(true);setError('');setNotice('');
    try{await downloadPayslip(id,signal);if(!signal?.aborted){setNotice('Salary statement downloaded.');setRevision(v=>v+1);}}
    catch(e){if(!signal?.aborted)fail(e);}
    finally{if(!signal?.aborted)setSaving(false);}
  }
  if(denied)return <section className="surface-card payroll-panel"><h2>Salary statement access restricted</h2><p role="alert">Authorization changed. Refresh the payroll workspace.</p></section>;
  const locked=busy||saving||Boolean(confirmation);
  return <section className="surface-card payroll-panel payslip-panel" aria-label={employee?'My Payslips':'Payslip Centre'}>
    <div className="governance-banner"><div><small>CONFIDENTIAL SALARY STATEMENTS</small><h2>{employee?'My Payslips':'Payslip Centre'}</h2><p>{employee?'Download your own published monthly statements.':'Generate and independently publish statements from finalized payroll.'}</p></div><button type="button" className="btn btn-secondary" disabled={locked} onClick={()=>{setError('');setRevision(v=>v+1);}}>Refresh statements</button></div>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">Loading salary statements…</p>}
    <p>Finalized payroll estimates only. These statements are not proof of payment or statutory compliance.</p>
    {confirmation&&<section className="payroll-revision" role="region" aria-label="Confirm salary statement action"><h3>Confirm salary statement action</h3><p>{confirmation.prompt}</p><div className="payroll-heading"><button type="button" className="btn btn-secondary" onClick={()=>setConfirmation(null)}>Cancel action</button><button type="button" className="btn btn-primary" disabled={saving||busy} onClick={perform}>Confirm action</button></div></section>}
    {canGenerate&&<div className="payroll-revision"><h3>Generate finalized statement</h3>
      <label>Finalized payroll<select className="form-select" aria-label="Finalized payroll" value={seal} disabled={locked} onChange={e=>{setSeal(e.target.value);setPersonOffset(0);setPersonChoice(null);setEmployeeList(null);}}><option value="">Select finalized payroll</option>{seals.map(s=><option key={s.id} value={s.id}>{month(s)} · revision {s.revision}</option>)}</select></label>
      <label>Statement employee<select className="form-select" aria-label="Statement employee" value={person} disabled={locked||peopleBusy||!seal} onChange={e=>setPersonChoice({key:peopleKey,value:e.target.value})}><option value="">Select employee</option>{people.map(p=><option key={p.employee_id} value={p.employee_id} disabled={p.generated}>{p.employee_code} · {p.employee_name}{p.generated?' (generated)':''}</option>)}</select></label>
      {seal&&<div className="payroll-heading"><button type="button" className="btn btn-secondary" disabled={locked||peopleBusy||personOffset===0} onClick={()=>{setPersonChoice(null);setEmployeeList(null);setPersonOffset(v=>v-100);}}>Previous employees</button><button type="button" className="btn btn-secondary" disabled={locked||peopleBusy||people.length<100} onClick={()=>{setPersonChoice(null);setEmployeeList(null);setPersonOffset(v=>v+100);}}>Next employees</button></div>}
      <button type="button" className="btn btn-primary" disabled={locked||peopleBusy||!seal||!people.some(p=>String(p.employee_id)===person&&!p.generated)} onClick={()=>setConfirmation({path:'/generate',body:{finalization_id:Number(seal),employee_id:Number(person)},prompt:'Generate an immutable salary statement from this finalized payroll entry?',message:'Salary statement generated.'})}>Generate payslip</button>
    </div>}
    <form className="payroll-form" onSubmit={e=>{e.preventDefault();if(locked||year&&(!/^\d{4}$/.test(year)||Number(year)<2000||Number(year)>2100))return;setSelected(null);setOffset(0);setError('');setApplied({year,month:periodMonth,status});}}>
      <label>Statement year<input className="form-input" type="number" min="2000" max="2100" step="1" placeholder="All years" disabled={locked} value={year} onChange={e=>setYear(e.target.value)}/></label>
      <label>Statement month<select className="form-select" disabled={locked} value={periodMonth} onChange={e=>setPeriodMonth(e.target.value)}><option value="">All months</option>{Array.from({length:12},(_,i)=><option key={i} value={String(i+1)}>{new Intl.DateTimeFormat('en-IN',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))}</option>)}</select></label>
      {!employee&&<label>Statement status<select className="form-select" disabled={locked} value={status} onChange={e=>setStatus(e.target.value)}><option value="">All statuses</option><option>Generated</option><option>Published</option></select></label>}
      <button type="submit" className="btn btn-secondary" disabled={locked}>Filter statements</button><button type="button" className="btn btn-secondary" disabled={locked} onClick={()=>{setYear('');setPeriodMonth('');setStatus('');setSelected(null);setOffset(0);setError('');setApplied({year:'',month:'',status:''});}}>Clear statement filters</button>
    </form>
    {!busy&&<><div className="payroll-kpis">{[['Listed statements',rows.length],['Published (listed)',rows.filter(r=>r.status==='Published').length],...(!employee?[['Awaiting publication (listed)',rows.filter(r=>r.status==='Generated').length]]:[])].map(([k,v])=><div key={k}><small>{k}</small><strong>{v}</strong></div>)}</div>
      <h3>Salary statement archive</h3>{rows.length===0?<p>{applied.year||applied.month||applied.status?'No salary statements match these filters.':employee?'No published salary statements available.':'No salary statements generated.'}</p>:<ul className="payroll-list">{rows.map(r=><li key={r.id}><div><strong>{month(r)} · {r.currency}</strong>{!employee&&<small>{r.employee_code} · {r.employee_name}</small>}<span className="governance-status">{r.status}</span><details><summary>Document integrity</summary><small>SHA-256</small><code className="payslip-digest">{r.sha256}</code></details></div><div className="payslip-buttons">
      <button type="button" className="btn btn-secondary" disabled={locked} onClick={()=>download(r.id)}>Download PDF</button>
      {!employee&&r.can_publish&&<button type="button" className="btn btn-primary" disabled={locked} onClick={()=>setConfirmation({path:'/'+r.id+'/publish',prompt:'Publish this immutable statement to the verified employee? This action cannot be undone.',message:'Salary statement published.'})}>Publish payslip</button>}
      {canAudit&&<button type="button" className="btn btn-secondary" disabled={locked} onClick={()=>{setAudit(null);setSelected(v=>v===r.id?null:r.id);}}>{selected===r.id?'Hide audit history':'View audit history'}</button>}
      </div>{canAudit&&selected===r.id&&<div className="payslip-history"><h4>Confidential payslip history</h4>{history.length===0?<p>No history loaded.</p>:<ul className="payroll-list">{history.map((e,i)=><li key={i}><div><strong>{e.action}</strong><small>Actor #{e.actor_id} · {e.created_at}</small></div></li>)}</ul>}</div>}</li>)}</ul>}
      <div className="payroll-heading"><button type="button" className="btn btn-secondary" disabled={locked||offset===0} onClick={()=>{setSelected(null);setOffset(v=>v-50);}}>Previous statements</button><button type="button" className="btn btn-secondary" disabled={locked||rows.length<50} onClick={()=>{setSelected(null);setOffset(v=>v+50);}}>Next statements</button></div></>}
  </section>;
}
