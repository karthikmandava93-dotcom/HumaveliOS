import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import '../../styles/payroll.css';
import { CalibrationPanel } from './CalibrationPanel';

const base='/review-engine';
const emptyCycle={title:'',period_start:'',period_end:'',deadline:''};
const emptyFeedback={strengths:'',growth:'',evidence:''};
const date=v=>String(v||'').slice(0,10);
function useRead(path,revision){
  const [state,setState]=useState(null);
  useEffect(()=>{
    if(!path)return;
    const c=new AbortController();
    apiRequest(path,{signal:c.signal}).then(data=>{if(!c.signal.aborted)setState({path,revision,data})})
      .catch(e=>{if(!c.signal.aborted)setState({path,revision,error:e.message||'Unable to load reviews.'})});
    return()=>c.abort();
  },[path,revision]);
  return state?.path===path&&state.revision===revision?state:{};
}
function Status({read}){return read.error?<p role="alert">{read.error}</p>:!read.data?<p role="status">Loading review records…</p>:null}
function Pager({offset,setOffset,more,busy=false,label,size=30}){
  return <div className="payroll-heading"><button type="button" className="btn btn-secondary btn-sm" disabled={!offset||busy} onClick={()=>setOffset(v=>Math.max(0,v-size))}>Previous {label}</button><button type="button" className="btn btn-secondary btn-sm" disabled={!more||busy} onClick={()=>setOffset(v=>v+size)}>Next {label}</button></div>
}
function TextFields({values,setValues,disabled}){
  return <>{['strengths','growth','evidence'].map(k=><label key={k}>{k==='growth'?'Growth opportunities':k==='evidence'?'Specific evidence and examples':'Strengths'}<textarea aria-label={k==='growth'?'Growth opportunities':k==='evidence'?'Specific evidence and examples':'Strengths'} className="form-input" required maxLength={2000} rows={3} disabled={disabled} value={values[k]} onChange={e=>setValues(v=>({...v,[k]:e.target.value}))}/></label>)}</>
}
function MyReviews(){
  const [offset,setOffset]=useState(0),[revision,setRevision]=useState(0),[selected,setSelected]=useState(null);
  const [feedback,setFeedback]=useState(emptyFeedback),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const read=useRead(base+'/mine?offset='+offset,revision);
  const data=read.data;
  const current=data?.assignments.find(r=>r.id===selected);
  async function submit(e){
    e.preventDefault();if(!current?.can_submit||busy)return;
    setBusy(true);setError('');setNotice('');
    try{await apiRequest(base+'/assignments/'+current.id+'/submit',{method:'POST',body:feedback});setSelected(null);setFeedback(emptyFeedback);setNotice('Feedback submitted. Submitted responses cannot be changed.');setRevision(v=>v+1)}
    catch(e){setError(e.message||'Could not submit feedback.')}finally{setBusy(false)}
  }
  return <section className="surface-card payroll-panel" aria-label="My reviews">
    <div className="payroll-heading"><h3>My review assignments</h3><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>{setSelected(null);setFeedback(emptyFeedback);setRevision(v=>v+1)}}>Refresh my reviews</button></div>
    <Status read={read}/>{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {data&&<>{data.assignments.length===0?<p>No assigned reviews in your scope.</p>:<ul className="payroll-list">{data.assignments.map(r=><li key={r.id}><div><strong>{r.subject_name} · {r.relationship}</strong><small>{r.cycle_title} · Due {r.deadline} · {r.submitted_at?'Submitted':r.can_submit?'Open':'Closed'}</small></div><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>{setSelected(r.id);setFeedback(r.submitted_at?{strengths:r.strengths,growth:r.growth,evidence:r.evidence}:emptyFeedback);setError('');setNotice('')}}>{r.submitted_at?'View my response':r.can_submit?'Write feedback':'View assignment'}</button></li>)}</ul>}
    {current&&<form className="payroll-form" onSubmit={submit}><h4>{current.subject_name} · {current.relationship}</h4><p>Your feedback is confidential to HR; only a separately reviewed summary is released.</p>{(current.can_submit||current.submitted_at)&&<TextFields values={feedback} setValues={setFeedback} disabled={busy||!current.can_submit}/>}
      {current.can_submit&&<button className="btn btn-primary" disabled={busy||!Object.values(feedback).every(v=>v.trim())}>Submit final feedback</button>}<button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>{setSelected(null);setFeedback(emptyFeedback)}}>Close assignment</button></form>}
    <h3>My released summaries</h3>{data.released.length===0?<p>No released summaries yet.</p>:data.released.map(r=><article className="surface-card" key={r.id}><h4>{r.cycle_title}</h4><p style={{whiteSpace:'pre-wrap'}}>{r.summary}</p><small>Released {date(r.released_at)}</small></article>)}
    <Pager offset={offset} setOffset={v=>{setSelected(null);setFeedback(emptyFeedback);setOffset(v)}} more={data.assignments_has_more||data.released_has_more} busy={busy} label="reviews"/></>}
  </section>
}
function CycleFields({value,change,busy}){
  return <><label>Review cycle title<input className="form-input" required maxLength={150} value={value.title} disabled={busy} onChange={e=>change(v=>({...v,title:e.target.value}))}/></label>
    {['period_start','period_end','deadline'].map((k,i)=><label key={k}>{['Evidence period start','Evidence period end','Submission deadline'][i]}<input type="date" className="form-input" required value={value[k]} disabled={busy} onChange={e=>change(v=>({...v,[k]:e.target.value}))}/></label>)}</>
}
function HRReviews(){
  const [rev,setRev]=useState(0),[offset,setOffset]=useState(0),[subjectOffset,setSubjectOffset]=useState(0),[cycleId,setCycleId]=useState(null),[subjectId,setSubjectId]=useState(null);
  const [form,setForm]=useState(emptyCycle),[editing,setEditing]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [query,setQuery]=useState(''),[dirQuery,setDirQuery]=useState(''),[dirOffset,setDirOffset]=useState(0),[chosenSubject,setChosenSubject]=useState(null),[chosenReviewer,setChosenReviewer]=useState(null),[relationship,setRelationship]=useState('Self');
  const [reason,setReason]=useState(''),[summary,setSummary]=useState(''),[confirmed,setConfirmed]=useState(false);
  const cycles=useRead(base+'/cycles?offset='+offset,rev),subjects=useRead(cycleId?base+'/cycles/'+cycleId+'/subjects?offset='+subjectOffset:null,rev);
  const detail=useRead(subjectId?base+'/subjects/'+subjectId:null,rev),cycle=subjects.data?.cycle,subject=detail.data?.subject,draft=detail.data?.draft;
  const directory=useRead(cycle?.status==='Draft'?base+'/directory?offset='+dirOffset+'&q='+encodeURIComponent(dirQuery):null,rev);
  const root=cycleId?base+'/cycles/'+cycleId:'';
  function clearSubject(){setSubjectId(null);setSummary('');setConfirmed(false)}
  function selectCycle(id){setCycleId(id);setSubjectOffset(0);clearSubject();setEditing(false);setForm(emptyCycle);setReason('');setChosenSubject(null);setChosenReviewer(null);setError('');setNotice('')}
  async function mutate(path,method,body,after,message){
    if(busy)return;setBusy(true);setError('');setNotice('');
    try{const result=await apiRequest(path,{method,...(body?{body}:{})});after?.(result);setRev(v=>v+1);setNotice(message||'Review workflow updated.')}
    catch(e){setError(e.message||'Review update failed.');setRev(v=>v+1)}finally{setBusy(false)}
  }
  return <section className="surface-card payroll-panel" aria-label="HR review administration">
    <div className="payroll-heading"><h3>Review cycle administration</h3><button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={()=>{setRev(v=>v+1);setError('')}}>Refresh review cycles</button></div>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    <form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate(editing?root:base+'/cycles',editing?'PUT':'POST',editing?{...form,expected_version:cycle.version}:form,r=>{selectCycle(r.id);setForm(emptyCycle)},editing?'Review cycle updated.':'Review cycle created.')}}>
      <h4>{editing?'Edit draft cycle':'Create review cycle'}</h4><CycleFields value={form} change={setForm} busy={busy}/><button className="btn btn-primary" disabled={busy||!form.title.trim()||(editing&&!cycle)}>{editing?'Save draft dates':'Create review cycle'}</button>{editing&&<button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>{setEditing(false);setForm(emptyCycle)}}>Cancel edit</button>}
    </form>
    <Status read={cycles}/>{cycles.data&&<><h4>Review cycles</h4>{!cycles.data.items.length?<p>No review cycles yet.</p>:<ul className="payroll-list">{cycles.data.items.map(r=><li key={r.id}><div><strong>{r.title}</strong><small>{r.period_start} – {r.period_end} · {r.status}</small></div><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>selectCycle(r.id)}>Manage cycle</button></li>)}</ul>}<Pager offset={offset} setOffset={setOffset} more={cycles.data.has_more} busy={busy} label="cycles"/></>}
    {cycleId&&<Status read={subjects}/>}
    {cycle&&<div className="surface-card payroll-panel"><h3>{cycle.title} · {cycle.status}</h3><p>Evidence {cycle.period_start} – {cycle.period_end}; feedback deadline {cycle.deadline}</p>
      {cycle.status==='Draft'&&<><div className="payroll-heading"><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>{setEditing(true);setForm({title:cycle.title,period_start:cycle.period_start,period_end:cycle.period_end,deadline:cycle.deadline})}}>Edit cycle dates</button><button type="button" className="btn btn-primary" disabled={busy||!subjects.data.items.length} onClick={()=>mutate(root+'/transition','POST',{expected_version:cycle.version,action:'Open'},null,'Review cycle opened.')}>Open review cycle</button></div>
      <h4>Assign reviewers</h4><p>Choose an employee and an active linked reviewer. Relationship is assigned by HR; self review requires the employee’s own account.</p>
      <form className="payroll-form" onSubmit={e=>{e.preventDefault();setDirQuery(query.trim());setDirOffset(0)}}><label>Search employee directory<input className="form-input" value={query} maxLength={100} disabled={busy} onChange={e=>setQuery(e.target.value)}/></label><button className="btn btn-secondary" disabled={busy}>Search directory</button></form><Status read={directory}/>
      {directory.data&&<><ul className="payroll-list">{directory.data.items.map(r=><li key={r.employee_id}><div><strong>{r.name}</strong><small>{r.employee_code}</small></div><button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={()=>setChosenSubject(r)}>Choose subject</button><button className="btn btn-secondary btn-sm" type="button" disabled={busy||!r.reviewer_user_id} onClick={()=>setChosenReviewer(r)}>Choose reviewer</button></li>)}</ul><Pager offset={dirOffset} setOffset={setDirOffset} more={directory.data.has_more} busy={busy} label="employees" size={50}/></>}
      <form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate(root+'/assignments','POST',{expected_version:cycle.version,employee_id:chosenSubject.employee_id,reviewer_user_id:chosenReviewer.reviewer_user_id,relationship},()=>{setChosenReviewer(null)},'Reviewer assigned.')}}>
      <p>Subject: {chosenSubject?.name||'Not chosen'} · Reviewer: {chosenReviewer?.name||'Not chosen'}</p><label>Reviewer relationship<select className="form-select" value={relationship} disabled={busy} onChange={e=>setRelationship(e.target.value)}>{['Self','Manager','Peer','Direct report'].map(v=><option key={v}>{v}</option>)}</select></label><button className="btn btn-primary" disabled={busy||!chosenSubject||!chosenReviewer||((chosenSubject.employee_id===chosenReviewer.employee_id)!==(relationship==='Self'))}>Assign reviewer</button></form></>}
      {cycle.status==='Open'&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate(root+'/transition','POST',{expected_version:cycle.version,action:'Closed',reason:reason.trim()||null},null,'Review cycle closed.')}}><label>Close reason (required if feedback is incomplete)<textarea className="form-input" maxLength={500} disabled={busy} value={reason} onChange={e=>setReason(e.target.value)}/></label><button className="btn btn-primary" disabled={busy}>Close review cycle</button></form>}
      {cycle.close_reason&&<p>Close reason: {cycle.close_reason}</p>}
      <h4>Review subjects</h4>{!subjects.data.items.length?<p>No subjects assigned.</p>:<ul className="payroll-list">{subjects.data.items.map(r=><li key={r.id}><div><strong>{r.employee_name}</strong><small>{r.submitted}/{r.assigned} submitted · {r.released_at?'Released':'Not released'}</small></div><button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={()=>{setSubjectId(r.id);setSummary('');setConfirmed(false)}}>Review evidence</button></li>)}</ul>}<Pager offset={subjectOffset} setOffset={v=>{clearSubject();setSubjectOffset(v)}} more={subjects.data.has_more} busy={busy} label="subjects"/>
    </div>}
    {subjectId&&<Status read={detail}/>}
    {subject&&detail.data&&<div className="surface-card payroll-panel"><h3>{subject.employee_name} · confidential HR evidence</h3>
      <ul className="payroll-list">{detail.data.assignments.map(a=><li key={a.id}><div><strong>{a.reviewer_name} · {a.relationship}</strong><small>{a.submitted_at?'Submitted':'Pending'}</small>{a.submitted_at&&<><p>Strengths: {a.strengths}</p><p>Growth: {a.growth}</p><p>Evidence: {a.evidence}</p></>}</div>{cycle?.status==='Draft'&&<button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={()=>mutate(root+'/assignments/'+a.id+'?expected_version='+cycle.version,'DELETE',null,clearSubject,'Reviewer removed.')}>Remove assignment</button>}</li>)}</ul>
      {cycle?.status==='Closed'&&!subject.released_at&&<button type="button" className="btn btn-primary" disabled={busy} onClick={()=>mutate(base+'/subjects/'+subject.id+'/draft','POST',{expected_version:subject.version},()=>{setSummary('');setConfirmed(false)},'Evidence draft generated.')}>{draft?'Regenerate evidence draft':'Generate evidence draft'}</button>}
      {draft&&<><h4>Evidence draft · revision {draft.revision}</h4><p>{draft.mode==='rules_v2'?'Source-cited rules-based synthesis. External AI is not enabled; no automatic rating is generated.':'Rules-based evidence inventory. External AI is not enabled; no automatic rating is generated.'}</p><p style={{whiteSpace:'pre-wrap'}}>{draft.draft_text}</p><details><summary>View source check-ins ({draft.evidence.check_ins_total})</summary><ul className="payroll-list">{draft.evidence.check_ins.map(x=><li key={x.source}><div><strong>{x.source} · {x.date}</strong><small>Official {x.official_actual}/{x.target} · Reported {x.reported_actual}</small><p>{x.note}</p>{x.blocker&&<p>Blocker: {x.blocker}</p>}</div></li>)}</ul></details></>}
      {draft&&!subject.released_at&&cycle?.status==='Closed'&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate(base+'/subjects/'+subject.id+'/release','POST',{expected_version:subject.version,draft_revision:draft.revision,summary:summary.trim(),privacy_confirmed:confirmed},()=>{setSummary('');setConfirmed(false)},'Human-reviewed summary released to the employee.')}}>
        <label>Human-reviewed release summary<textarea className="form-input" rows={6} required maxLength={8000} disabled={busy} value={summary} onChange={e=>setSummary(e.target.value)}/></label>
        <label><input type="checkbox" style={{width:"auto"}} required checked={confirmed} disabled={busy} onChange={e=>setConfirmed(e.target.checked)}/> I verified evidence and removed confidential reviewer details. This release is final.</label>
        <button className="btn btn-primary" disabled={busy||!confirmed||!summary.trim()}>Release reviewed summary</button></form>}
      {cycle?.status==='Closed'&&<CalibrationPanel key={subject.id} subjectId={subject.id} onChange={()=>{setRev(v=>v+1);setSummary('');setConfirmed(false);setNotice('Calibration updated. Review evidence refreshed.')}}/>}
      {subject.released_at&&<><h4>Released summary</h4><p style={{whiteSpace:'pre-wrap'}}>{subject.released_summary}</p><small>Released {date(subject.released_at)}</small></>}
    </div>}
  </section>
}
export function ReviewEnginePanel({role}){
  return <div className="payroll-panel"><section className="surface-card"><h2>360° reviews</h2><p>Explicitly assigned feedback, quarter evidence and human-reviewed release. No automatic ratings or compensation decisions.</p></section>{role==='hr'&&<HRReviews/>}<MyReviews/></div>
}
