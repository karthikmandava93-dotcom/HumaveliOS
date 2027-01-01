import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { DisbursementPanel } from './DisbursementPanel';
import { PayslipPanel } from './PayslipPanel';
import { PayrollApprovalPanel } from './PayrollApprovalPanel';
import { PayrollProcessingPanel } from './PayrollProcessingPanel';
import { CompensationPanel } from './CompensationPanel';
import { PayrollIntelligencePanel } from './PayrollIntelligencePanel';
import { CompensationPlanningPanel } from './CompensationPlanningPanel';
import { useAuth } from '../../lib/auth';
import '../../styles/payroll.css';

function MyPayments(){
  const [offset,setOffset]=useState(0),[revision,setRevision]=useState(0),[result,setResult]=useState(null);
  const [year,setYear]=useState(''),[month,setMonth]=useState(''),[applied,setApplied]=useState({year:'',month:''});
  const requestKey=JSON.stringify([offset,revision,applied]);
  const ready=result?.key===requestKey;
  const rows=ready?result.rows:[];
  useEffect(()=>{
    const c=new AbortController();
    const query=new URLSearchParams({offset:String(offset),limit:'50'});
    if(applied.year)query.set('year',applied.year);
    if(applied.month)query.set('month',applied.month);
    apiRequest('/payroll/disbursements/mine?'+query.toString(),{signal:c.signal}).then(data=>{
      if(!Array.isArray(data))throw Error('Payment records unavailable.');
      if(!c.signal.aborted)setResult({key:requestKey,rows:data});
    }).catch(e=>{if(!c.signal.aborted)setResult({key:requestKey,rows:[],error:e.message||'Payment records unavailable.'});});
    return()=>c.abort();
  },[requestKey,offset,applied]);
  return <section className="surface-card payroll-panel" aria-label="My Payments"><div className="payroll-heading"><h2>My Payments</h2><button type="button" className="btn btn-secondary" disabled={!ready} onClick={()=>setRevision(v=>v+1)}>Refresh my payments</button></div><p>Your independently verified external salary payment records. Not a bank confirmation.</p>
    <form className="payroll-form" onSubmit={e=>{e.preventDefault();if(year&&(!/^\d{4}$/.test(year)||Number(year)<2000||Number(year)>2100))return;setOffset(0);setApplied({year,month});}}>
      <label>Payroll year<input className="form-input" type="number" min="2000" max="2100" step="1" value={year} onChange={e=>setYear(e.target.value)} placeholder="All years"/></label>
      <label>Payroll month<select className="form-select" value={month} onChange={e=>setMonth(e.target.value)}><option value="">All months</option>{Array.from({length:12},(_,i)=><option value={String(i+1)} key={i}>{new Intl.DateTimeFormat('en-IN',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))}</option>)}</select></label>
      <button className="btn btn-secondary" type="submit">Filter payments</button><button className="btn btn-secondary" type="button" onClick={()=>{setYear('');setMonth('');setOffset(0);setApplied({year:'',month:''});}}>Clear payment filters</button>
    </form>
    {!ready?<p role="status">Loading payments…</p>:result.error?<p role="alert">{result.error}</p>:<>{!rows.length?<p>{applied.year||applied.month?'No verified payments match these filters.':'No verified payments available.'}</p>:<ul className="payroll-list">{rows.map(row=><li key={row.id}><div><strong>{row.year} / {String(row.month).padStart(2,'0')}</strong><small>{row.currency} {row.amount} · {row.method}</small></div><div><strong>{row.status}</strong><small>Payment date: {row.payment_date}</small></div></li>)}</ul>}<div className="payroll-heading"><button type="button" className="btn btn-secondary" disabled={offset===0} onClick={()=>setOffset(v=>v-50)}>Previous personal payments</button><button type="button" className="btn btn-secondary" disabled={rows.length<50} onClick={()=>setOffset(v=>v+50)}>Next personal payments</button></div></>}</section>;
}

function UpcomingPayroll({employee,availability}){
  const features=employee?[['My Payments','Personal verified salary payment history.']]:[
    ['Disbursement Centre','External salary payment recording, bulk processing and independent verification.'],
    ['Reconciliation Intelligence','Period-wide settlement, outstanding balances, payment exceptions and audit history.'],
    ['Statutory Payroll','PF, ESI, TDS and statutory reporting.'],
    ['Advanced Payroll Processing','Off-cycle payroll, arrears, reimbursements and final settlement.'],
    ['Bank Settlement Integration','Automated settlement reconciliation and payment integrations.']
  ];
  return <section className="surface-card payroll-panel" aria-label="Upcoming payroll capabilities"><div className="governance-banner"><div><small>PRODUCT ROADMAP</small><h2>Upcoming payroll capabilities</h2><p>{availability===null?'Payment feature availability could not be confirmed. Payment functions remain disabled until the service can verify availability.':'Advanced capabilities planned for future releases.'}</p></div></div><ul className="payroll-list">{features.map(([name,description],index)=><li key={name}><div><strong>{name}</strong><small>{description}</small></div><span className="governance-status">{availability===null&&(employee||index<2)?'Availability unknown':'Coming Soon'}</span></li>)}</ul></section>;
}

export function PayrollPage() {
  const { user } = useAuth();
  const [access,setAccess]=useState(null);
  const [release,setRelease]=useState(null);
  const releaseKey=JSON.stringify([user?.email,user?.role]);
  const [periods,setPeriods]=useState([]);
  const [error,setError]=useState('');
  const [loading,setBusy]=useState(true);
  const [loadedKey,setLoadedKey]=useState(null);
  const [saving,setSaving]=useState(false);
  const [revision,setRevision]=useState(0);
  const [processingRevision,setProcessingRevision]=useState(0);
  const [periodYear,setPeriodYear]=useState('');
  const [periodStatus,setPeriodStatus]=useState('');
  const requestKey=JSON.stringify([releaseKey,revision]);
  const busy=loading||loadedKey!==requestKey;
  const [year,setYear]=useState(String(new Date().getFullYear()));
  const [month,setMonth]=useState(String(new Date().getMonth()+1));
  useEffect(()=>{
    const controller=new AbortController();
    setBusy(true);setError('');setAccess(null);setPeriods([]);setRelease(null);
    async function load(){
      try{
        const grants=await apiRequest('/payroll/access',{signal:controller.signal});
        if(!grants || !Array.isArray(grants.capabilities))throw new Error('Payroll access response unavailable.');
        const rows=grants.capabilities.includes('period.read')?await apiRequest('/payroll/periods',{signal:controller.signal}):[];
        if(!Array.isArray(rows))throw Error('Payroll period response unavailable.');
        const availability=await apiRequest('/payroll/release-availability',{signal:controller.signal}).catch(()=>null);
        if(!controller.signal.aborted){setAccess(grants);setPeriods(rows);setRelease({key:requestKey,enabled:typeof availability?.disbursements==='boolean'?availability.disbursements:null});}
      }catch(e){if(!controller.signal.aborted)setError(e.message||'Unable to load payroll.');}
      finally{if(!controller.signal.aborted){setLoadedKey(requestKey);setBusy(false);}}
    }
    load();return ()=>controller.abort();
  },[revision,user?.email,user?.role,requestKey]);
  const availability=release?.key===requestKey?release.enabled:null;
  const paymentReleased=!busy&&Boolean(access)&&availability===true;
  const periodYears=[...new Set(periods.map(p=>String(p.year)))].sort((a,b)=>Number(b)-Number(a));
  const visiblePeriods=periods.filter(p=>(!periodYear||String(p.year)===periodYear)&&(!periodStatus||p.status===periodStatus));
  const personalPayslips=user?.role==='employee'&&access?.own_employee_id!=null;
  const staffPayslips=['hr','admin'].includes(user?.role)&&['period.read','compensation.read','payslip.read'].every(c=>access?.capabilities.includes(c));
  const canRead=access?.capabilities.includes('period.read');
  const canManage=access?.capabilities.includes('period.manage')&&canRead;
  async function mutate(path,body){
    setSaving(true);setError('');
    try{await apiRequest(path,{method:'POST',body});setRevision(v=>v+1);}
    catch(e){setError(e.message||'Payroll operation failed.');}
    finally{setSaving(false);}
  }
  return <section className="payroll-foundation">
    <header className="app-page-header payroll-header">
      <div><span className="module-header-kicker">COMPENSATION INTELLIGENCE</span><h1 className="app-page-title">Payroll &amp; Compensation</h1><p>Secure payroll periods and accountable access.</p></div>
    </header>
    <div className="surface-card payroll-panel">
      <div className="payroll-heading"><h2>Payroll foundation</h2><button type="button" className="btn btn-secondary" disabled={busy||saving} onClick={()=>setRevision(v=>v+1)}>Refresh</button></div>
      {busy&&<p role="status">Loading payroll access…</p>}
      {error&&<p role="alert">{error}</p>}
      {!busy&&access&&!personalPayslips&&!canRead&&!access.capabilities.includes('compensation.read')&&<div><h3>Restricted payroll access</h3><p>Payroll period access requires explicit authorization. Personal salary statements require a verified employee link.</p></div>}
      {!busy&&canRead&&<>
        <div className="payroll-kpis"><div><small>Listed periods</small><strong>{periods.length}</strong></div><div><small>Open periods</small><strong>{periods.filter(p=>p.status==='Open').length}</strong></div><div><small>Locked periods</small><strong>{periods.filter(p=>p.status==='Locked').length}</strong></div></div>
        <h3>Payroll periods</h3>
        {canManage&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate('/payroll/periods',{year:Number(year),month:Number(month),currency:'INR'});}}>
          <label>Year<input className="form-input" type="number" min="2000" max="2100" required value={year} onChange={e=>setYear(e.target.value)}/></label>
          <label>Month<select className="form-select" value={month} onChange={e=>setMonth(e.target.value)}>{Array.from({length:12},(_,i)=><option key={i} value={i+1}>{new Intl.DateTimeFormat('en-IN',{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))}</option>)}</select></label>
          <button className="btn btn-primary" disabled={saving} type="submit">Create period</button>
        </form>}
        {periods.length>0&&<div className="payroll-form" aria-label="Listed payroll period filters"><label>Period year<select aria-label="Period year" className="form-select" value={periodYear} onChange={e=>setPeriodYear(e.target.value)}><option value="">All listed years</option>{periodYears.map(y=><option key={y} value={y}>{y}</option>)}</select></label><label>Period status<select aria-label="Period status" className="form-select" value={periodStatus} onChange={e=>setPeriodStatus(e.target.value)}><option value="">All statuses</option><option value="Open">Open</option><option value="Locked">Locked</option></select></label><button type="button" className="btn btn-secondary" onClick={()=>{setPeriodYear('');setPeriodStatus('');}}>Clear period filters</button><p role="status">Showing {visiblePeriods.length} of {periods.length} listed periods{periods.length===120?' (latest 120 returned by the service)':''}.</p></div>}
        {periods.length===0?<p>No payroll periods available.</p>:visiblePeriods.length===0?<p>No listed periods match these filters.</p>:<ul className="payroll-list">{visiblePeriods.map(p=><li key={p.id}><div><strong>{p.year} / {String(p.month).padStart(2,'0')}</strong><small>{p.currency} · {p.status}</small></div>{canManage&&p.status==='Open'&&<button type="button" className="btn btn-secondary" disabled={saving} onClick={()=>{if(window.confirm('Lock this period? Locking is irreversible in this phase and requires an independent reviewer.'))mutate('/payroll/periods/'+p.id+'/lock',{expected_version:p.version});}}>Lock period</button>}</li>)}</ul>}
      </>}
    </div>
    {!busy&&["period.read","compensation.read","run.prepare"].every(c=>access?.capabilities.includes(c))&&<PayrollProcessingPanel key={'processing:'+(user?.email||'')+':'+processingRevision} canAdjust={access.capabilities.includes("compensation.manage")}/>}
    {!busy&&["period.read","compensation.read"].every(c=>access?.capabilities.includes(c))&&["run.prepare","run.approve","run.finalize","audit.read"].some(c=>access?.capabilities.includes(c))&&<PayrollApprovalPanel key={'governance:'+(user?.email||'')} canAudit={access.capabilities.includes("audit.read")} onChanged={result=>{setProcessingRevision(v=>v+1);if(result?.status==="Finalized")setPeriods(rows=>rows.map(p=>p.id===result.run.period_id?{...p,status:"Locked",version:p.version+1}:p));}}/>}
    {!busy&&["period.read","compensation.read","audit.read"].every(c=>access?.capabilities.includes(c))&&<PayrollIntelligencePanel key={'intelligence:'+(user?.email||'')+':'+processingRevision}/>}
    {!busy&&["period.read","compensation.read"].every(c=>access?.capabilities.includes(c))&&["compensation.manage","run.approve","audit.read"].some(c=>access?.capabilities.includes(c))&&<CompensationPlanningPanel key={'planning:'+(user?.email||'')}/>}
    {!busy&&access?.capabilities.includes("compensation.read")&&<CompensationPanel key={'compensation:'+(user?.email||'')} canManage={access.capabilities.includes("compensation.manage")}/>}
    {!busy&&(personalPayslips||staffPayslips)&&<PayslipPanel key={'payslips:'+(user?.role||'')+':'+(user?.email||'')+':'+(access?.own_employee_id??'staff')} employee={personalPayslips} canGenerate={staffPayslips&&access.capabilities.includes('run.prepare')} canAudit={staffPayslips&&access.capabilities.includes('audit.read')} sourceRevision={processingRevision}/>}
    {!busy&&paymentReleased&&personalPayslips&&<MyPayments key={'my-payments:'+user.email+':'+access.own_employee_id+':'+revision}/>}
    {!busy&&paymentReleased&&['hr','admin'].includes(user?.role)&&<DisbursementPanel key={'disbursement:'+user.role+':'+user.email+':'+revision} sourceRevision={processingRevision}/>}
    {!busy&&!paymentReleased&&(personalPayslips||['hr','admin'].includes(user?.role))&&<UpcomingPayroll employee={personalPayslips} availability={availability}/>}
    <div className="surface-card payroll-panel"><h2>Foundation scope</h2><p>Salary structures are available to explicitly authorized accounts. Estimated payroll calculations are available to authorized preparers. Independent approvals and finalization are available to explicitly authorized accounts. Published salary statements are available to verified employees and authorized payroll staff. {paymentReleased?'External payment evidence is available only with independently verified permissions; it does not initiate bank transfers.':availability===false?'Advanced payment evidence capabilities are not currently released.':'Payment evidence availability has not been confirmed.'} Statutory payroll and bank settlement automation are not available in this foundation. Locking a period does not calculate or pay salaries.</p></div>
  </section>;
}
