import {useEffect,useRef,useState} from 'react';
import {apiRequest} from '../../lib/api';

const root='/payroll/disbursements';
const money=value=>{const [whole,fraction='00']=String(value).split('.');return '₹'+BigInt(whole).toLocaleString('en-IN')+'.'+fraction.padEnd(2,'0');};
const paise=value=>BigInt(String(value).replace('.',''));
const total=rows=>{const p=rows.reduce((sum,r)=>sum+paise(r.net),0n);return money(String(p/100n)+'.'+String(p%100n).padStart(2,'0'));};
const emptyDraft={method:'BankTransfer',reference:''};

export function DisbursementPanel({sourceRevision=0}){
  const [revision,setRevision]=useState(0),[seal,setSeal]=useState(''),[offset,setOffset]=useState(0),[sealOffset,setSealOffset]=useState(0);
  const [access,setAccess]=useState(null),[register,setRegister]=useState(null),[drafts,setDrafts]=useState({});
  const [confirmation,setConfirmation]=useState(null),[paymentDate,setPaymentDate]=useState('');
  const [saving,setSaving]=useState(false),[denied,setDenied]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const life=useRef(null);
  const accessKey=JSON.stringify([revision,sourceRevision,sealOffset]);
  const registerKey=JSON.stringify([accessKey,seal,offset]);
  const ready=access?.key===accessKey;
  const canRead=ready&&access.caps.includes('disbursement.read');
  const canPrepare=canRead&&access.caps.includes('disbursement.prepare');
  const canReconcile=canRead&&access.caps.includes('disbursement.reconcile');
  const [report,setReport]=useState(null),[historyChoice,setHistoryChoice]=useState(null),[history,setHistory]=useState(null),[filterChoice,setFilterChoice]=useState(null);
  const reportKey=JSON.stringify([accessKey,seal]);
  const historyId=historyChoice?.key===registerKey?historyChoice.id:null;
  const historyKey=JSON.stringify([registerKey,historyId,historyChoice?.offset??0]);
  const filter=filterChoice?.key===registerKey?filterChoice.value:'All';
  const seals=canRead?access.seals:[];
  const active=seals.some(s=>String(s.id)===seal);
  const busy=!ready||(active&&register?.key!==registerKey);
  const rows=active&&register?.key===registerKey?register.rows:[];
  const selected=rows.filter(r=>r.can_record&&drafts[r.entry_id]);
  const locked=busy||saving||Boolean(confirmation);
  useEffect(()=>{const c=new AbortController();life.current=c;return()=>c.abort();},[]);
  useEffect(()=>{
    const c=new AbortController();
    async function load(){
      try{
        const data=await apiRequest(root+'/access',{signal:c.signal});
        if(!Array.isArray(data?.capabilities))throw Error('Payment access unavailable.');
        const list=data.capabilities.includes('disbursement.read')?await apiRequest(root+'/finalizations?offset='+sealOffset+'&limit=50',{signal:c.signal}):[];
        if(!Array.isArray(list))throw Error('Finalized payroll list unavailable.');
        if(!c.signal.aborted)setAccess({key:accessKey,caps:data.capabilities,seals:list});
      }catch(e){if(!c.signal.aborted){setAccess({key:accessKey,caps:[],seals:[]});setError(e.message||'Payment access unavailable.');}}
    }
    load();return()=>c.abort();
  },[accessKey,sealOffset]);
  useEffect(()=>{
    const c=new AbortController();
    if(active&&canRead)apiRequest(root+'/finalizations/'+seal+'/entries?offset='+offset+'&limit=50',{signal:c.signal}).then(data=>{
      if(!Array.isArray(data))throw Error('Payment register unavailable.');
      if(!c.signal.aborted)setRegister({key:registerKey,rows:data});
    }).catch(e=>{if(!c.signal.aborted){setRegister({key:registerKey,rows:[]});setError(e.message||'Payment register unavailable.');if(e.status===401||e.status===403)setDenied(true);}});
    return()=>c.abort();
  },[active,canRead,seal,offset,registerKey]);
  useEffect(()=>{
    const c=new AbortController();
    if(active&&canReconcile)apiRequest(root+'/finalizations/'+seal+'/reconciliation',{signal:c.signal}).then(data=>{
      if(!data?.statuses)throw Error('Reconciliation report unavailable.');
      if(!c.signal.aborted)setReport({key:reportKey,data});
    }).catch(e=>{if(!c.signal.aborted)setReport({key:reportKey,error:e.message||'Reconciliation unavailable.'});});
    return()=>c.abort();
  },[active,canReconcile,seal,reportKey]);
  useEffect(()=>{
    const c=new AbortController();
    if(active&&canReconcile&&historyId)apiRequest(root+'/finalizations/'+seal+'/entries/'+historyId+'/history?offset='+(historyChoice?.offset??0)+'&limit=50',{signal:c.signal}).then(data=>{
      if(!Array.isArray(data))throw Error('Payment history unavailable.');
      if(!c.signal.aborted)setHistory({key:historyKey,data});
    }).catch(e=>{if(!c.signal.aborted)setHistory({key:historyKey,error:e.message||'Payment history unavailable.'});});
    return()=>c.abort();
  },[active,canReconcile,seal,historyId,historyKey,historyChoice?.offset]);
  function refresh(){setDrafts({});setConfirmation(null);setError('');setNotice('');setRevision(v=>v+1);}
  function changeDraft(id,field,value){setDrafts(old=>({...old,[id]:{...old[id], [field]:value}}));}
  function selectRow(id,checked){setDrafts(old=>{const next={...old};if(checked)next[id]={...emptyDraft};else delete next[id];return next;});}
  function review(row,action){setPaymentDate('');setConfirmation({path:'/'+row.record.id+'/decision',body:{expected_version:row.record.version,action},prompt:action+' external payment evidence for '+row.employee_name+'?',message:'Payment decision recorded.'});}
  function prepare(){
    if(!canPrepare||!selected.length||selected.some(r=>!drafts[r.entry_id].reference.trim()))return;
    const records=selected.map(r=>({finalization_id:Number(seal),entry_id:r.entry_id,amount:r.net,...drafts[r.entry_id]}));
    setConfirmation({path:records.length===1?'':'/bulk',body:records.length===1?records[0]:{records},prompt:'Record '+records.length+' external payment reference(s) for independent review? No money will be transferred.',message:'Payment evidence recorded.'});
  }
  async function perform(){
    const signal=life.current?.signal,pending=confirmation;
    if(!pending||saving||busy||signal?.aborted)return;
    setSaving(true);setError('');setNotice('');
    try{
      const body=pending.body.action==='Paid'?{...pending.body,payment_date:paymentDate}:pending.body;
      await apiRequest(root+pending.path,{method:'POST',body,signal});
      if(signal?.aborted)return;
      setConfirmation(null);setDrafts({});setNotice(pending.message);setRevision(v=>v+1);
    }catch(e){if(!signal?.aborted){setConfirmation(null);setError(e.message||'Payment operation failed.');if(e.status===401||e.status===403){setDenied(true);setRegister(null);setDrafts({});}}}
    finally{if(!signal?.aborted)setSaving(false);}
  }
  if(denied)return <section className="surface-card payroll-panel"><h2>Disbursement access restricted</h2><p role="alert">Authorization changed. Refresh the workspace.</p></section>;
  if(ready&&!canRead&&!error)return null;
  return <section className="surface-card payroll-panel governance-panel" aria-label="Disbursement Centre">
    <div className="governance-banner"><div><small>PAYMENT EVIDENCE &amp; CONTROL</small><h2>Disbursement Centre</h2><p>Record and independently verify external salary payments.</p></div><button type="button" className="btn btn-secondary" disabled={locked} onClick={refresh}>Refresh payments</button></div>
    <p>Records only. HumaveliOS does not initiate bank transfers or verify bank settlement automatically.</p>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}{busy&&<p role="status">Loading payment register…</p>}
    {canRead&&<><label>Finalized payroll for payments<select className="form-select" value={seal} disabled={locked} onChange={e=>{setSeal(e.target.value);setOffset(0);setDrafts({});setError('');setNotice('');}}><option value="">Select finalized payroll</option>{seals.map(s=><option key={s.id} value={s.id}>{s.year} / {String(s.month).padStart(2,'0')} · revision {s.revision}</option>)}</select></label>
    <div className="payroll-heading"><button type="button" className="btn btn-secondary" disabled={locked||sealOffset===0} onClick={()=>{setSeal('');setDrafts({});setSealOffset(v=>v-50);}}>Previous periods</button><button type="button" className="btn btn-secondary" disabled={locked||seals.length<50} onClick={()=>{setSeal('');setDrafts({});setSealOffset(v=>v+50);}}>Next periods</button></div>
    {active&&!busy&&<><div className="payroll-kpis">{[['Net payable (listed)',rows],['Verified paid (listed)',rows.filter(r=>r.status==='Paid')],['Awaiting verification (listed)',rows.filter(r=>['Pending','Processing'].includes(r.status))],['Failed (listed)',rows.filter(r=>r.status==='Failed')],['Unrecorded (listed)',rows.filter(r=>r.status==='Unrecorded')]].map(([label,items])=><div key={label}><small>{label}</small><strong>{total(items)}</strong><small>{items.length} employees</small></div>)}</div>
    {canReconcile&&<section className="payroll-revision" aria-label="Period reconciliation"><h3>Period reconciliation</h3><p>Entire finalized period · recorded evidence, not bank confirmation.</p>{report?.key!==reportKey?<p role="status">Loading reconciliation…</p>:report.error?<p role="alert">{report.error}</p>:<><div className="payroll-kpis">{[['Total payable',report.data.payable],['Verified payment evidence',report.data.verified_paid],['Outstanding',report.data.outstanding]].map(([label,value])=><div key={label}><small>{label}</small><strong>{money(value)}</strong></div>)}</div><ul className="payroll-list">{Object.entries(report.data.statuses).map(([status,value])=><li key={status}><strong>{status}</strong><small>{value.count} employees · {money(value.amount)}</small></li>)}</ul></>}</section>}
    <h3>Employee payment register</h3><label>Filter listed payments<select className="form-select" value={filter} disabled={locked} onChange={e=>{setFilterChoice({key:registerKey,value:e.target.value});setDrafts({});}}>{['All','Paid','Pending','Processing','Failed','Unrecorded','Mismatch','NoPaymentDue'].map(v=><option key={v}>{v}</option>)}</select></label>{!rows.length&&<p>No finalized entries on this page.</p>}
    <ul className="payroll-list">{rows.filter(r=>filter==='All'||r.status===filter).map(r=><li key={r.entry_id}><div><strong>{r.employee_name}</strong><small>{r.employee_code} · {money(r.net)}</small><span className="governance-status">{r.status}</span>{r.record&&<small>Reference: {r.record.reference} · attempt {r.record.attempt}{r.record.payment_date?' · '+r.record.payment_date:''}</small>}</div>
    <div>{canPrepare&&r.can_record&&<label><input type="checkbox" checked={Boolean(drafts[r.entry_id])} disabled={locked} onChange={e=>selectRow(r.entry_id,e.target.checked)}/> Record payment</label>}
    {drafts[r.entry_id]&&r.can_record&&<><label>Payment method<select className="form-select" disabled={locked} value={drafts[r.entry_id].method} onChange={e=>changeDraft(r.entry_id,'method',e.target.value)}><option value="BankTransfer">Bank transfer</option><option value="Cheque">Cheque</option><option value="Other">Other</option></select></label><label>External reference<input className="form-input" disabled={locked} maxLength={120} value={drafts[r.entry_id].reference} onChange={e=>changeDraft(r.entry_id,'reference',e.target.value)}/></label></>}
    {canReconcile&&<button type="button" className="btn btn-secondary" disabled={locked} onClick={()=>setHistoryChoice(historyId===r.entry_id?null:{key:registerKey,id:r.entry_id,offset:0})}>{historyId===r.entry_id?'Hide payment history':'View payment history'}</button>}
    {canReconcile&&historyId===r.entry_id&&<section aria-label="Payment attempt history"><h4>Payment attempt history</h4>{history?.key!==historyKey?<p role="status">Loading history…</p>:history.error?<p role="alert">{history.error}</p>:<><ul className="payroll-list">{history.data.map((event,i)=><li key={i}><small>{event.action} · attempt {event.attempt} · version {event.version}</small><small>{event.reference} · Actor #{event.actor_id} · {event.created_at}</small></li>)}</ul>{!history.data.length&&<p>No payment attempts on this page.</p>}<button type="button" className="btn btn-secondary" disabled={locked||!historyChoice.offset} onClick={()=>setHistoryChoice({...historyChoice,offset:historyChoice.offset-50})}>Previous history</button><button type="button" className="btn btn-secondary" disabled={locked||history.data.length<50} onClick={()=>setHistoryChoice({...historyChoice,offset:historyChoice.offset+50})}>Next history</button></>}</section>}
    {r.allowed_actions.map(action=><button key={action} type="button" className="btn btn-secondary" disabled={locked} onClick={()=>review(r,action)}>Mark {action}</button>)}</div></li>)}</ul>
    {canPrepare&&<button type="button" className="btn btn-primary" disabled={locked||!selected.length||selected.some(r=>!drafts[r.entry_id].reference.trim())} onClick={prepare}>Record selected payments ({selected.length})</button>}
    <div className="payroll-heading"><button type="button" className="btn btn-secondary" disabled={locked||offset===0} onClick={()=>{setDrafts({});setOffset(v=>v-50);}}>Previous payments</button><button type="button" className="btn btn-secondary" disabled={locked||rows.length<50} onClick={()=>{setDrafts({});setOffset(v=>v+50);}}>Next payments</button></div></>}
    </>}
    {confirmation&&<section className="payroll-revision" aria-label="Confirm payment evidence"><h3>Confirm payment evidence</h3><p>{confirmation.prompt}</p>{confirmation.body.action==='Paid'&&<label>External payment date<input type="date" className="form-input" value={paymentDate} disabled={saving} onChange={e=>setPaymentDate(e.target.value)}/></label>}<div className="payroll-heading"><button type="button" className="btn btn-secondary" disabled={saving} onClick={()=>setConfirmation(null)}>Cancel action</button><button type="button" className="btn btn-primary" disabled={busy||saving||(confirmation.body.action==='Paid'&&!paymentDate)} onClick={perform}>Confirm action</button></div></section>}
  </section>;
}
