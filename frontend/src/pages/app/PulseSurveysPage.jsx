import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import '../../styles/hr-operations.css';

const BASE='/pulse', SIZE=20;
const today=()=>new Date().toISOString().slice(0,10);
const blank=()=>({title:'',description:'',deadline:today()});
const labels=['Strongly disagree','Disagree','Neutral','Agree','Strongly agree'];
function Panel({title,children}){return <section className="surface-card hr-ops-panel" aria-label={title}><h2>{title}</h2>{children}</section>;}

function validatedReport(report, minimum, questions){
  if(!Number.isInteger(minimum)||minimum<5||!report||!['available','suppressed','not_closed'].includes(report.status)||report.minimum_responses!==minimum)throw Error('Survey report unavailable.');
  if(report.status!=='available')return {status:report.status};
  const {eligible_count:n,response_count:r,response_rate:rate}=report;
  if(!Number.isInteger(n)||!Number.isInteger(r)||r<minimum||r>n||!Number.isFinite(rate)||rate<0||rate>100
     ||Math.abs(rate-100*r/n)>0.051||!Array.isArray(report.questions)||report.questions.length!==questions.length
     ||questions.some(q=>report.questions.filter(item=>item.key===q.key&&Number.isFinite(item.average)&&item.average>=1&&item.average<=5).length!==1))
    throw Error('Survey report could not be verified.');
  return {...report,questions:questions.map(q=>({...q,average:report.questions.find(item=>item.key===q.key).average}))};
}

function Workspace({role}){
  const [tab,setTab]=useState('Survey library');
  const [offset,setOffset]=useState(0);
  const [statusFilter,setStatusFilter]=useState('');
  const [myResponse,setMyResponse]=useState('');
  const [revision,setRevision]=useState(0);
  const [result,setResult]=useState(null);
  const [selected,setSelected]=useState(null);
  const [report,setReport]=useState(null);
  const [draft,setDraft]=useState(blank);
  const [answers,setAnswers]=useState({});
  const [saving,setSaving]=useState(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const key=JSON.stringify([offset,role,revision,statusFilter,myResponse]);
  const data=result?.key===key?result.data:null;
  const survey=data?.surveys.find(s=>s.id===selected);
  const hr=role==='hr'&&data?.access.can_manage===true;
  const reportKey=JSON.stringify([selected,revision]);
  const reportAllowed=hr&&Boolean(survey)&&tab==='Survey library'&&survey.status==='Closed';
  const metrics=report?.key===reportKey?report.data:null;
  const minimum=data?.access.minimum_responses;
  const questions=data?.access.questions;
  useEffect(()=>{
    const controller=new AbortController(), signal=controller.signal;
    async function load(){
      try{
        const query=new URLSearchParams({limit:String(SIZE+1),offset:String(offset)});
        if(statusFilter)query.set('status',statusFilter);
        if(myResponse)query.set('my_response',myResponse);
        const [access,surveys]=await Promise.all([apiRequest(BASE+'/access',{signal}),apiRequest(BASE+'/surveys?'+query.toString(),{signal})]);
        if(access?.role!==role||!Array.isArray(surveys)||!Array.isArray(access.questions))throw Error('Unable to verify survey access.');
        if(!signal.aborted)setResult({key,data:{access,surveys}});
      }catch(e){if(!signal.aborted)setResult({key,error:e.message||'Unable to load surveys.'});}
    }
    load();return()=>controller.abort();
  },[key,offset,role,statusFilter,myResponse]);
  useEffect(()=>{
    if(!reportAllowed)return;
    const controller=new AbortController();
    apiRequest(BASE+'/surveys/'+selected+'/results',{signal:controller.signal}).then(data=>{
      if(!controller.signal.aborted)setReport({key:reportKey,data:validatedReport(data,minimum,questions)});
    }).catch(e=>{if(!controller.signal.aborted)setReport({key:reportKey,error:e.message||'Unable to load results.'});});
    return()=>controller.abort();
  },[reportAllowed,reportKey,selected,minimum,questions]);
  function open(id){setSelected(id);setAnswers({});}
  function refresh(){setRevision(v=>v+1);}
  async function mutate(path,method,body,message,onDone){
    if(saving)return;
    setSaving(true);setError('');setNotice('');
    try{await apiRequest(BASE+path,{method,body});onDone?.();setNotice(message);refresh();}
    catch(e){setError(e.message||'Survey operation failed.');refresh();}
    finally{setSaving(false);}
  }
  function transition(action){
    if(!survey||!hr)return;
    const warning=action==='open'?'Open this survey for all currently active, linked employee accounts? The question set and eligible audience cannot change after launch.':'Close this survey permanently? No more responses will be accepted.';
    if(window.confirm(warning))mutate('/surveys/'+survey.id,'PATCH',{action},action==='open'?'Survey opened.':'Survey closed.');
  }
  const complete=data?.access.questions.every(q=>Number.isInteger(answers[q.key])&&answers[q.key]>=1&&answers[q.key]<=5);
  const disabled=saving||!data;
  return <div className="hr-ops pulse-surveys">
    <header className="app-page-header"><div><h1 className="app-page-title">Pulse &amp; Surveys</h1><p>Confidential workforce feedback and organization-level engagement insights.</p></div><button type="button" className="btn btn-secondary" disabled={saving} onClick={refresh}>Refresh</button></header>
    {notice&&<p role="status">{notice}</p>}{error&&<div role="alert" className="app-alert app-alert--error">{error}</div>}
    {result?.key!==key?<p role="status">Loading surveys…</p>:result.error?<div role="alert" className="app-alert app-alert--error">{result.error}<button type="button" className="btn btn-secondary" onClick={refresh}>Retry</button></div>:data&&<>
      <nav className="hr-ops-actions" aria-label="Survey sections">{['Survey library',...(hr?['Create survey']:[])].map(t=><button key={t} type="button" aria-pressed={tab===t} className={'btn '+(tab===t?'btn-primary':'btn-secondary')} disabled={saving} onClick={()=>{setTab(t);setAnswers({});}}>{t}</button>)}</nav>
      {!data.access.linked&&<p className="hr-ops-scope">An active linked employee profile is required to participate. Contact HR for help.</p>}
      {tab==='Survey library'&&<>
        <Panel title="Surveys">
          <p>{hr?'Create an organization-wide pulse, open it for participation, and close it to release aggregate results.':'Find surveys you are eligible to participate in. Participation is voluntary.'}</p>
          <div className="hr-ops-form">
            <label>Survey status<select className="form-select" value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setOffset(0);open(null);}}><option value="">All statuses</option>{hr&&<option value="Draft">Draft</option>}<option value="Open">Open</option><option value="Closed">Closed</option></select></label>
            <label>My response<select className="form-select" value={myResponse} onChange={e=>{setMyResponse(e.target.value);setOffset(0);open(null);}}><option value="">All my response states</option><option value="actionable">Available to answer</option><option value="submitted">Already submitted</option></select></label>
          </div>
          {!data.surveys.length?<p>{statusFilter||myResponse?'No surveys match these filters.':hr?'No surveys yet. Create a survey draft to get started.':'No surveys assigned to your account.'}</p>:data.surveys.slice(0,SIZE).map(s=><article className="hr-ops-row" key={s.id}><span><strong>{s.title}</strong><small>{s.status} · Deadline {s.deadline} UTC{s.submitted?' · Submitted':s.status==='Open'&&s.deadline<today()?' · Deadline passed':''}</small></span><button type="button" className="btn btn-secondary" aria-label={'Open '+s.title} disabled={saving} onClick={()=>open(s.id)}>Open</button></article>)}
          <div className="hr-ops-actions" aria-label="Survey pagination"><button type="button" className="btn btn-secondary" disabled={disabled||offset===0} onClick={()=>{setOffset(Math.max(0,offset-SIZE));open(null);}}>Previous surveys</button><span>Page {Math.floor(offset/SIZE)+1}</span><button type="button" className="btn btn-secondary" disabled={disabled||data.surveys.length<=SIZE} onClick={()=>{setOffset(offset+SIZE);open(null);}}>Next surveys</button></div>
        </Panel>
        {survey&&<Panel title="Survey details">
          <h3>{survey.title}</h3><p>{survey.status} · Deadline {survey.deadline} UTC</p>
          {survey.description&&<p style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{survey.description}</p>}
          <p>Ratings are added to organization-wide totals. The system records whether you participated, but does not store individual answers or expose named participation in HR reports. Aggregate participation rates may imply everyone participated when they reach 100%. Results are available to HR only after closure and at least {data.access.minimum_responses} responses. This is confidential feedback, not a guarantee of anonymity.</p>
          {survey.submitted?<p role="status">Your response has been submitted. Thank you for sharing your feedback.</p>:survey.can_submit&&survey.deadline>=today()?<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(complete&&window.confirm('Submit your confidential ratings? They cannot be edited afterwards.'))mutate('/surveys/'+survey.id+'/respond','POST',{answers},'Survey response submitted.',()=>setAnswers({}));}}>
            {data.access.questions.map((q,i)=><label key={q.key}>{i+1}. {q.label}<select required aria-label={q.label} className="form-select" value={answers[q.key]??''} onChange={e=>setAnswers(p=>({...p,[q.key]:e.target.value?Number(e.target.value):undefined}))}><option value="">Select a rating</option>{labels.map((label,index)=><option key={label} value={index+1}>{index+1} — {label}</option>)}</select></label>)}
            <button className="btn btn-primary" type="submit" disabled={disabled||!complete}>Submit feedback</button>
          </form>:survey.status==='Open'&&<p>{survey.eligible?'This survey is no longer accepting responses.':'Your account is not in this survey’s launch audience.'}</p>}
          {hr&&survey.status!=='Closed'&&<div className="hr-ops-actions">{survey.status==='Draft'&&<button type="button" className="btn btn-primary" disabled={disabled||survey.deadline<today()} onClick={()=>transition('open')}>Launch survey</button>}<button type="button" className="btn btn-secondary" disabled={disabled} onClick={()=>transition('close')}>{survey.status==='Draft'?'Discard draft':'Close survey'}</button></div>}
          {hr&&survey.status==='Open'&&<p>Results and response counts remain hidden until the survey is closed. Closing is permanent.</p>}
        </Panel>}
        {reportAllowed&&<Panel title="Aggregate results">
          {report?.key===reportKey&&report.error?<div role="alert">{report.error}<button className="btn btn-secondary" type="button" onClick={refresh}>Retry survey results</button></div>:!metrics?<p role="status">Loading results…</p>:metrics.status==='suppressed'?<p>Results withheld: fewer than {data.access.minimum_responses} responses. No individual scores or exact small-cohort counts are shown.</p>:metrics.status==='available'?<>
            <p>Organization-wide averages on a 1–5 rating scale. No employee-level scores or filters are available.</p>
            <div className="hr-ops-kpis">{[['Eligible at launch',metrics.eligible_count],['Responses',metrics.response_count],['Participation rate',metrics.response_rate+'%']].map(([label,value])=><div className="app-kpi-card" key={label}><span className="kpi-tile-label">{label}</span><strong className="kpi-tile-value">{value}</strong></div>)}</div>
            {metrics.questions.map(q=><article className="hr-ops-controls" key={q.key}><div className="hr-ops-row"><span><strong>{q.label}</strong></span><strong>{q.average.toFixed(2)} / 5</strong></div><progress style={{width:'100%',accentColor:'var(--brand-primary)'}} value={q.average} max={5} aria-label={q.label+' average'}/></article>)}
          </>:<p>Results are not available until closure.</p>}
        </Panel>}
      </>}
      {tab==='Create survey'&&hr&&<Panel title="Create pulse survey">
        <p>Use the five standard engagement statements below. All launch-eligible accounts receive the same survey. At least {data.access.minimum_responses} eligible accounts are required to launch; individual feedback is never displayed.</p>
        <form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(draft.deadline>=today())mutate('/surveys','POST',draft,'Survey draft created.',()=>{setDraft(blank());setOffset(0);setStatusFilter('');setMyResponse('');open(null);setTab('Survey library');});}}>
          <label>Survey title<input className="form-input" required maxLength={160} value={draft.title} onChange={e=>setDraft(p=>({...p,title:e.target.value}))}/></label>
          <label>Description<textarea className="form-input" rows={4} maxLength={1000} value={draft.description} onChange={e=>setDraft(p=>({...p,description:e.target.value}))}/></label>
          <label>Survey deadline<input className="form-input" required type="date" min={today()} value={draft.deadline} onChange={e=>setDraft(p=>({...p,deadline:e.target.value}))}/></label>
          <ol>{data.access.questions.map(q=><li key={q.key}>{q.label}</li>)}</ol>
          <button type="submit" className="btn btn-primary" disabled={disabled||!draft.title.trim()||!draft.deadline||draft.deadline<today()}>Save survey draft</button>
        </form>
      </Panel>}
    </>}
  </div>;
}
export function PulseSurveysPage(){
  const {user}=useAuth();
  return <Workspace key={String(user?.sub??user?.email??'')+'-'+String(user?.role??'')} role={user?.role}/>;
}
