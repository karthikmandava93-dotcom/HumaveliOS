import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api';

const base='/hcm-core/v1/onboarding';
const newTask=()=>({key:'',title:'',category:'Setup',due_day:1,owner_role:'employee',prerequisites:''});
const fresh=()=>({code:'',expected_previous_revision:0,name:'',department:'',job:'',tasks:[newTask()]});
const categories=['Setup','Culture','Technical','Milestone','Compliance','Mentorship'];
const owners=['employee','manager','hr'];

export function OnboardingJourneyPanel({eligible,onAssigned}) {
  const [open,setOpen]=useState(false),[list,setList]=useState(null),[page,setPage]=useState(0);
  const [form,setForm]=useState(fresh),[employee,setEmployee]=useState(''),[template,setTemplate]=useState('');
  const [preview,setPreview]=useState(null),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const pending=useRef(null),locked=useRef(false),requestKey=useRef(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const eligibleNow=eligible.some(e=>String(e.id)===employee);
  function invalidate(){setPreview(null);requestKey.current=null;}
  async function action(fn){
    if(locked.current)return;
    locked.current=true;setBusy(true);setError('');setNotice('');
    const controller=new AbortController();pending.current?.abort();pending.current=controller;
    try{await fn(controller.signal);}
    catch(err){if(!controller.signal.aborted){setError(err.message||'Journey operation unavailable');
      if(err.status===401||err.status===403){setList(null);invalidate();}
      else if(err.status===409)invalidate();}}
    finally{locked.current=false;if(!controller.signal.aborted)setBusy(false);}
  }
  async function refresh(signal,next=page){
    setList(null);invalidate();setTemplate('');
    const rows=await apiRequest(base+'/templates?limit=20&offset='+next*20,{signal});
    if(signal.aborted)return;
    if(rows?.schema_version!=='1.0'||!Array.isArray(rows.items))throw Error('Template list unavailable');
    setList(rows);setPage(next);
  }
  function updateTask(index,field,value){
    setForm(prev=>({...prev,tasks:prev.tasks.map((task,i)=>i===index?{...task,[field]:value}:task)}));
  }
  function newRevision(row){
    setForm({code:row.code,expected_previous_revision:row.revision,name:row.name,department:row.department||'',job:row.job||'',
      tasks:row.tasks.map(t=>({...t,prerequisites:t.prerequisites.join(', ')}))});
  }
  function create(event){
    event.preventDefault();
    action(async signal=>{
      const body={...form,department:form.department.trim()||null,job:form.job.trim()||null,
        tasks:form.tasks.map(t=>({...t,prerequisites:t.prerequisites.split(',').map(x=>x.trim().toUpperCase()).filter(Boolean)}))};
      await apiRequest(base+'/templates',{method:'POST',body,signal});
      if(signal.aborted)return;
      setForm(fresh());await refresh(signal,0);setNotice('Draft revision created. Publish it before assigning.');
    });
  }
  function review(){
    action(async signal=>{
      invalidate();
      const result=await apiRequest(base+'/preview',{method:'POST',body:{template_id:Number(template),employee_id:Number(employee)},signal});
      if(signal.aborted)return;
      if(result?.schema_version!=='1.0'||result.employee_id!==Number(employee)||result.template_id!==Number(template)||
         !Array.isArray(result.tasks)||typeof result.preview_digest!=='string')throw Error('Journey preview unavailable');
      requestKey.current=crypto.randomUUID();setPreview(result);
    });
  }
  function assign(){
    if(!preview||!requestKey.current||!eligibleNow||preview.employee_id!==Number(employee)||preview.template_id!==Number(template))return;
    action(async signal=>{
      const result=await apiRequest(base+'/assign',{method:'POST',body:{template_id:preview.template_id,employee_id:preview.employee_id,
        preview_digest:preview.preview_digest,request_key:requestKey.current},signal});
      if(signal.aborted)return;
      if(!Number.isInteger(result?.plan_id))throw Error('Assignment response unavailable. Retry the same confirmation.');
      invalidate();setEmployee('');setNotice('Journey assigned. Existing plans were not replaced.');await onAssigned(result.plan_id);
    });
  }
  return <section className="surface-card ob-journey-panel" aria-label="Journey templates" style={{padding:'1rem',display:'grid',gridTemplateColumns:'minmax(0,1fr)',gap:'.75rem',minWidth:0}}>
    <div style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',alignItems:'center',gap:'.5rem'}}>
      <h2 style={{fontSize:'1.2rem'}}>Journey templates</h2>
      <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>{setOpen(true);action(signal=>refresh(signal));}}>{busy?'Working…':open?'Refresh templates':'Open journey templates'}</button>
    </div>
    {open&&<>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
      {list&&<>
        <p style={{color:'var(--text-secondary)'}}>Published revisions are immutable. Preview the applicable journey before assigning it to an employee.</p>
        <ul style={{listStyle:'none',padding:0,display:'grid',gap:'.5rem'}}>
          {list.items.map(row=><li key={row.id} style={{display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:'.5rem'}}>
            <span>{row.name} · {row.code} r{row.revision} · {row.status} · {row.tasks.length} tasks</span>
            <span style={{display:'flex',gap:'.5rem',flexWrap:'wrap'}}>
              {row.status==='Draft'&&<button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={()=>action(async signal=>{
                await apiRequest(base+'/templates/'+row.id+'/publish',{method:'POST',signal});if(!signal.aborted){await refresh(signal);setNotice('Template revision published.');}
              })}>Publish {row.code} r{row.revision}</button>}
              <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>newRevision(row)}>Use {row.code} r{row.revision} for new revision</button>
            </span>
          </li>)}
        </ul>
        {!list.items.length&&<p>No templates on this page.</p>}
        <div style={{display:'flex',gap:'.5rem',alignItems:'center',flexWrap:'wrap'}}>
          <button className="btn btn-secondary btn-sm" type="button" disabled={busy||page===0} onClick={()=>action(signal=>refresh(signal,page-1))}>Previous templates</button>
          <span>Page {page+1}</span>
          <button className="btn btn-secondary btn-sm" type="button" disabled={busy||!list.has_more} onClick={()=>action(signal=>refresh(signal,page+1))}>Next templates</button>
        </div>
        <form onSubmit={create} style={{display:'grid',gap:'.6rem'}}>
          <h3>Create draft revision</h3>
          <label>Template code<input className="form-input" required pattern="[A-Z0-9][A-Z0-9_\-]*" maxLength={40} value={form.code} onChange={e=>setForm({...form,code:e.target.value.toUpperCase()})}/></label>
          <label>Previous revision (0 for new template)<input className="form-input" type="number" min={0} required value={form.expected_previous_revision} onChange={e=>setForm({...form,expected_previous_revision:Number(e.target.value)})}/></label>
          <label>Journey name<input className="form-input" required maxLength={150} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
          <label>Department match (optional)<input className="form-input" maxLength={100} value={form.department} onChange={e=>setForm({...form,department:e.target.value})}/></label>
          <label>Job title match (optional)<input className="form-input" maxLength={150} value={form.job} onChange={e=>setForm({...form,job:e.target.value})}/></label>
          {form.tasks.map((task,i)=><fieldset key={i} style={{border:'1px solid var(--border-color)',padding:'.75rem',display:'grid',gridTemplateColumns:'minmax(0,1fr)',minWidth:0,gap:'.5rem'}}>
            <legend>Task {i+1}</legend>
            <label>Task key {i+1}<input className="form-input" required pattern="[A-Z0-9][A-Z0-9_\-]*" maxLength={40} value={task.key} onChange={e=>updateTask(i,'key',e.target.value.toUpperCase())}/></label>
            <label>Task title {i+1}<input className="form-input" required maxLength={255} value={task.title} onChange={e=>updateTask(i,'title',e.target.value)}/></label>
            <label>Category {i+1}<select className="form-select" value={task.category} onChange={e=>updateTask(i,'category',e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label>
            <label>Due day {i+1}<input className="form-input" type="number" required min={1} max={90} value={task.due_day} onChange={e=>updateTask(i,'due_day',Number(e.target.value))}/></label>
            <label>Owner role {i+1}<select className="form-select" value={task.owner_role} onChange={e=>updateTask(i,'owner_role',e.target.value)}>{owners.map(c=><option key={c}>{c}</option>)}</select></label>
            <label>Prerequisite keys {i+1} (comma separated)<input className="form-input" maxLength={1200} value={task.prerequisites} onChange={e=>updateTask(i,'prerequisites',e.target.value)}/></label>
            {form.tasks.length>1&&<button type="button" className="btn btn-secondary btn-sm" onClick={()=>setForm({...form,tasks:form.tasks.filter((_,index)=>index!==i)})}>Remove draft task {i+1}</button>}
          </fieldset>)}
          <div style={{display:'flex',gap:'.5rem',flexWrap:'wrap'}}>
            <button type="button" className="btn btn-secondary btn-sm" disabled={form.tasks.length>=30||busy} onClick={()=>setForm({...form,tasks:[...form.tasks,newTask()]})}>Add draft task</button>
            <button className="btn btn-primary btn-sm" disabled={busy} type="submit">Create draft revision</button>
          </div>
        </form>
        <div style={{display:'grid',gap:'.6rem'}}>
          <h3>Assign a published journey</h3>
          <label>Published journey<select className="form-select" value={template} disabled={busy} onChange={e=>{setTemplate(e.target.value);invalidate();}}>
            <option value="">Select template</option>{list.items.filter(r=>r.status==='Published').map(r=><option key={r.id} value={r.id}>{r.name} · r{r.revision}</option>)}</select></label>
          <label>Journey employee<select className="form-select" value={employee} disabled={busy} onChange={e=>{setEmployee(e.target.value);invalidate();}}>
            <option value="">Select eligible employee</option>{eligible.map(e=><option key={e.id} value={e.id}>{e.full_name} · {e.department}</option>)}</select></label>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy||!template||!eligibleNow} onClick={review}>Preview journey</button>
          {preview&&<div style={{display:'grid',gap:'.5rem'}}>
            <strong>{preview.template_name} · revision {preview.template_revision}</strong>
            <p>{preview.department} · {preview.job} · joining {preview.join_date}</p>
            <ul>{preview.tasks.map(t=><li key={t.key}>{t.title} — {t.owner_role}, due {t.due_date}{t.prerequisites.length?' · after '+t.prerequisites.join(', '):''}</li>)}</ul>
            <button type="button" className="btn btn-primary btn-sm" disabled={busy||!eligibleNow} onClick={assign}>Confirm journey assignment</button>
          </div>}
        </div>
      </>}
    </>}
  </section>;
}
