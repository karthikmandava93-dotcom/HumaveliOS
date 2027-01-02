import {useEffect,useRef,useState} from 'react';
import {apiRequest} from '../../lib/api';
const base='/hcm-core/v1/benefits';
const categories=['Health coverage','Wellbeing','Retirement','Allowance','Other'];
const modes={plans:'Benefit plans',enrollments:'Enrollment review',eligible:'Eligible benefits',mine:'My enrollments'};
const day=value=>value?String(value).slice(0,10):'—';
const blank=()=>{const current=new Date().toISOString().slice(0,10),year=Number(current.slice(0,4));return {code:'',plan_year:year,expected_previous_revision:0,name:'',category:'Wellbeing',description:'',department:'',job:'',employment_type:'',enrollment_start:current,enrollment_end:year+'-12-31',effective_start:year+'-01-01',effective_end:year+'-12-31'};};
const envelope=data=>data?.schema_version==='1.0'&&Array.isArray(data.items);
function PlanInfo({plan}){return <><h3>{plan.name}</h3><p>{plan.code} · {plan.plan_year} · Revision {plan.revision} · {plan.status}</p><p>{plan.category}</p><p style={{whiteSpace:'pre-wrap'}}>{plan.description}</p><p>Enrollment window: {plan.enrollment_start} to {plan.enrollment_end} · {plan.window}</p><p>Effective period: {plan.effective_start} to {plan.effective_end}</p><p>Eligibility: {plan.department||'All departments'} · {plan.job||'All job titles'} · {plan.employment_type||'All employment types'}</p></>;}
function EmployeePlan({plan,saving,mutate}){
  const [confirmed,setConfirmed]=useState(false);
  return <article className="hr-ops-comment"><PlanInfo plan={plan}/>
    {plan.active_enrollment&&<p>Current enrollment: {plan.active_enrollment}</p>}
    {plan.can_request&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(confirmed)mutate('/plans/'+plan.id+'/request',{expected_revision:plan.revision,confirmed:true},'Enrollment request recorded.');}}>
      <label className="hcm-benefit-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I request this internal benefit enrollment.</label>
      <button className="btn btn-primary" disabled={saving||!confirmed}>Request enrollment</button></form>}
  </article>;
}
function EnrollmentRow({row,hr,saving,mutate}){
  const [confirmed,setConfirmed]=useState(false),[action,setAction]=useState(''),[reason,setReason]=useState('');
  return <article className="hr-ops-comment"><h3>{row.plan_name}</h3><p>{row.code} · {row.plan_year} · Plan revision {row.plan_revision} · {row.status}</p>
    {hr&&<p>{row.employee_name||'Employee #'+row.employee_id} · Employee #{row.employee_id}</p>}
    <p>Requested {day(row.requested_at)} · Effective {row.effective_start} to {row.effective_end}</p>
    {row.decision_reason&&<p>Review note: {row.decision_reason}</p>}
    {!hr&&row.status==='Pending'&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(confirmed)mutate('/enrollments/'+row.id+'/withdraw',{expected_version:row.version,confirmed:true},'Enrollment request withdrawn.');}}>
      <label className="hcm-benefit-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> Withdraw this pending request.</label><button className="btn btn-secondary" disabled={saving||!confirmed}>Withdraw request</button></form>}
    {hr&&row.can_decide&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(action&&reason.trim().length>=5)mutate('/enrollments/'+row.id+'/decision',{expected_version:row.version,action,reason:reason.trim()},'Enrollment decision recorded.');}}>
      <label>Enrollment decision<select className="form-select" required value={action} onChange={e=>setAction(e.target.value)}><option value="">Select decision</option>{row.status==='Pending'?<>{row.can_approve&&<option>Approve</option>}<option>Reject</option></>:<option>Cancel</option>}</select></label>
      <label>Decision reason<textarea className="form-input" required minLength={5} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label><small>Record an operational reason only. Do not include health, dependent or financial account details.</small>
      <button className="btn btn-primary" disabled={saving||!action||reason.trim().length<5}>Confirm enrollment decision</button>
    </form>}
    {hr&&!row.can_decide&&row.status==='Pending'&&<p>Independent HR review required.</p>}
  </article>;
}

export function BenefitsPanel(){
  const [tab,setTab]=useState('plans'),[page,setPage]=useState(0),[revision,setRevision]=useState(0),[result,setResult]=useState(null);
  const [planStatus,setPlanStatus]=useState(''),[enrollmentStatus,setEnrollmentStatus]=useState('Pending'),[form,setForm]=useState(blank);
  const [saving,setSaving]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const locked=useRef(false);
  const key=JSON.stringify([tab,page,revision,planStatus,enrollmentStatus]);
  const data=result?.key===key?result.data:null;
  useEffect(()=>{
    const ctl=new AbortController(),signal=ctl.signal;
    async function load(){
      try{const access=await apiRequest(base+'/access',{signal});
        if(access?.schema_version!=='1.0'||typeof access.can_manage!=='boolean'||typeof access.can_enroll!=='boolean')throw Error('Benefits access could not be verified.');
        const allowed=[...(access.can_manage?['plans','enrollments']:[]),...(access.can_enroll?['eligible','mine']:[])];
        const mode=allowed.includes(tab)?tab:allowed[0];
        const params=new URLSearchParams({limit:'25',offset:String(page*25)});
        if(mode==='plans'&&planStatus)params.set('status',planStatus);
        if(mode==='enrollments'&&enrollmentStatus)params.set('status',enrollmentStatus);
        const rows=mode?await apiRequest(base+'/'+mode+'?'+params,{signal}):{schema_version:'1.0',items:[],has_more:false};
        if(!envelope(rows))throw Error('Benefits records unavailable');
        if(!signal.aborted)setResult({key,data:{mode,allowed,...rows}});
      }catch(e){if(!signal.aborted)setResult({key,error:e.message||'Benefits records unavailable'});}
    }
    load();return()=>ctl.abort();
  },[key,tab,page,planStatus,enrollmentStatus]);
  async function mutate(path,body,message){
    if(locked.current)return;
    locked.current=true;setSaving(true);setError('');setNotice('');
    try{
      const r=await apiRequest(base+path,{method:'POST',body});
      if(!Number.isInteger(r?.id)||typeof r.status!=='string'||(!Number.isInteger(r.revision)&&!Number.isInteger(r.version)))throw Error('Benefits response unavailable. Refresh records.');
      if(path==='/plans'){setForm(blank());setPlanStatus('');setPage(0);}
      setNotice(message);
    }catch(e){setError(e.message||'Benefits operation failed');}
    finally{locked.current=false;setSaving(false);setRevision(v=>v+1);}
  }
  function newRevision(plan){setForm({code:plan.code,plan_year:plan.plan_year,expected_previous_revision:plan.revision,name:plan.name,category:plan.category,description:plan.description,
    department:plan.department||'',job:plan.job||'',employment_type:plan.employment_type||'',enrollment_start:plan.enrollment_start,enrollment_end:plan.enrollment_end,effective_start:plan.effective_start,effective_end:plan.effective_end});}
  function transition(plan,action){if(window.confirm(action==='publish'?'Publish this plan revision to employees matching its recorded eligibility? Existing enrollments remain on their original revision.':'Archive this plan revision? Existing enrollment records remain unchanged.'))mutate('/plans/'+plan.id+'/transition',{expected_revision:plan.revision,action},action==='publish'?'Benefit plan published.':'Benefit plan archived.');}
  function field(name,value){setForm(previous=>({...previous,[name]:value}));}
  return <section className="hr-ops-exit hcm-benefits" aria-label="Benefits workspace">
    <section className="surface-card hr-ops-panel"><h2>Benefits Administration</h2><p>Manage plan revisions, recorded eligibility and internal enrollment approvals. No provider coverage or payroll deduction is activated here.</p>
      <button className="btn btn-secondary" disabled={saving} onClick={()=>setRevision(v=>v+1)}>Refresh benefits</button>
      {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
      {result?.key!==key?<p role="status">Loading benefits…</p>:result.error?<p role="alert">{result.error}</p>:data&&<>
        <nav className="hr-ops-actions" aria-label="Benefits sections">{data.allowed.map(mode=><button className="btn btn-secondary" key={mode} aria-pressed={data.mode===mode} disabled={saving} onClick={()=>{setTab(mode);setPage(0);}}>{modes[mode]}</button>)}</nav>
        {!data.mode&&<p>No authorized benefits access. Contact HR to link an active employee profile.</p>}
        {data.mode==='plans'&&<><label>Plan status<select className="form-select" value={planStatus} onChange={e=>{setPlanStatus(e.target.value);setPage(0);}}><option value="">All revisions</option>{['Draft','Published','Archived'].map(s=><option key={s}>{s}</option>)}</select></label>
          {data.items.map(plan=><article className="hr-ops-comment" key={plan.id}><PlanInfo plan={plan}/><div className="hr-ops-actions">
            {plan.status==='Draft'&&<button className="btn btn-primary" disabled={saving} onClick={()=>transition(plan,'publish')}>Publish {plan.code} r{plan.revision}</button>}
            {plan.status!=='Archived'&&<button className="btn btn-secondary" disabled={saving} onClick={()=>transition(plan,'archive')}>Archive {plan.code} r{plan.revision}</button>}
            {plan.status!=='Draft'&&<button className="btn btn-secondary" disabled={saving} onClick={()=>newRevision(plan)}>Use {plan.code} r{plan.revision} for new revision</button>}</div></article>)}</>}
        {data.mode==='eligible'&&data.items.map(plan=><EmployeePlan key={plan.id+':'+revision} plan={plan} saving={saving} mutate={mutate}/>)}
        {data.mode==='enrollments'&&<label>Enrollment status<select className="form-select" value={enrollmentStatus} onChange={e=>{setEnrollmentStatus(e.target.value);setPage(0);}}><option value="">All statuses</option>{['Pending','Approved','Rejected','Withdrawn','Cancelled'].map(s=><option key={s}>{s}</option>)}</select></label>}
        {['enrollments','mine'].includes(data.mode)&&data.items.map(row=><EnrollmentRow key={row.id+':'+row.version} row={row} hr={data.mode==='enrollments'} saving={saving} mutate={mutate}/>)}
        {data.mode&&!data.items.length&&<p>No benefits records on this page.</p>}
        {data.mode&&<div className="hr-ops-actions"><button className="btn btn-secondary" disabled={saving||!page} onClick={()=>setPage(v=>v-1)}>Previous page</button><span>Page {page+1}</span><button className="btn btn-secondary" disabled={saving||!data.has_more} onClick={()=>setPage(v=>v+1)}>Next page</button></div>}
      </>}
    </section>
    {data?.mode==='plans'&&<section className="surface-card hr-ops-panel" aria-label="Create benefit plan"><h2>Create benefit plan revision</h2>
      <form className="hr-ops-form" onSubmit={e=>{e.preventDefault();mutate('/plans',{...form,department:form.department.trim()||null,job:form.job.trim()||null,employment_type:form.employment_type.trim()||null},'Benefit plan draft created.');}}>
        <label>Plan code<input className="form-input" required maxLength={40} pattern="[A-Z0-9][A-Z0-9_\-]*" value={form.code} onChange={e=>field('code',e.target.value.toUpperCase())}/></label>
        <label>Plan year<input className="form-input" required type="number" min={2000} max={2100} value={form.plan_year} onChange={e=>field('plan_year',Number(e.target.value))}/></label>
        <label>Previous revision (0 for new plan)<input className="form-input" required type="number" min={0} value={form.expected_previous_revision} onChange={e=>field('expected_previous_revision',Number(e.target.value))}/></label>
        <label>Plan name<input className="form-input" required maxLength={150} value={form.name} onChange={e=>field('name',e.target.value)}/></label>
        <label>Plan category<select className="form-select" value={form.category} onChange={e=>field('category',e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
        <label>Plan description<textarea className="form-input" required maxLength={2000} value={form.description} onChange={e=>field('description',e.target.value)}/></label>
        <label>Department match (optional)<input className="form-input" maxLength={100} value={form.department} onChange={e=>field('department',e.target.value)}/></label>
        <label>Job title match (optional)<input className="form-input" maxLength={150} value={form.job} onChange={e=>field('job',e.target.value)}/></label>
        <label>Employment type match (optional)<input className="form-input" maxLength={50} value={form.employment_type} onChange={e=>field('employment_type',e.target.value)}/></label>
        {[['Enrollment opens','enrollment_start'],['Enrollment closes','enrollment_end'],['Effective start','effective_start'],['Effective end','effective_end']].map(([label,name])=><label key={name}>{label}<input className="form-input" required type="date" value={form[name]} onChange={e=>field(name,e.target.value)}/></label>)}
        <button className="btn btn-primary" disabled={saving}>Create benefit draft</button>
      </form>
    </section>}
  </section>;
}
