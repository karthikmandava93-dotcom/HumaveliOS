import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { PolicyKnowledgePanel } from './PolicyKnowledgePanel';
import '../../styles/hr-operations.css';

const BASE='/compliance';
const SIZE=20;
const today=()=>new Date().toISOString().slice(0,10);
const blank=()=>({code:'',title:'',category:'',body:'',due_date:today()});
const utc=value=>value?new Date(value).toISOString().slice(0,16).replace('T',' ')+' UTC':'—';
function Panel({title,children}){return <section className="surface-card hr-ops-panel" aria-label={title}><h2>{title}</h2>{children}</section>;}
function Pager({label,offset,count,size,onChange,disabled}){return <div className="hr-ops-actions" aria-label={label+' pagination'}><button type="button" className="btn btn-secondary" disabled={disabled||offset===0} onClick={()=>onChange(Math.max(0,offset-size))}>Previous {label}</button><span>Page {Math.floor(offset/size)+1}</span><button type="button" className="btn btn-secondary" disabled={disabled||count<=size} onClick={()=>onChange(offset+size)}>Next {label}</button></div>;}

function Workspace({role}){
  const [tab,setTab]=useState('Policies');
  const [offset,setOffset]=useState(0);
  const [policyStatus,setPolicyStatus]=useState('');
  const [policyCodeInput,setPolicyCodeInput]=useState('');
  const [policyCode,setPolicyCode]=useState('');
  const [revision,setRevision]=useState(0);
  const [result,setResult]=useState(null);
  const [selected,setSelected]=useState(null);
  const [coverageOffset,setCoverageOffset]=useState(0);
  const [coverage,setCoverage]=useState(null);
  const [receiptStatus,setReceiptStatus]=useState('all');
  const [employeeCode,setEmployeeCode]=useState('');
  const [employeeFilter,setEmployeeFilter]=useState('');
  const [draft,setDraft]=useState(blank);
  const [confirmed,setConfirmed]=useState(false);
  const [saving,setSaving]=useState(false);
  const mutationInFlight=useRef(false);
  const [notice,setNotice]=useState('');
  const [error,setError]=useState('');
  const key=JSON.stringify([role,offset,revision,policyStatus,policyCode]);
  const data=result?.key===key?result.data:null;
  const policy=data?.policies.find(p=>p.id===selected);
  const hr=role==='hr'&&data?.access.can_manage===true;
  const coverageKey=JSON.stringify([selected,coverageOffset,revision,receiptStatus,employeeFilter]);
  const currentCoverage=coverage?.key===coverageKey?coverage.data:null;
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    async function load(){
      try{
        const params=new URLSearchParams({limit:String(SIZE+1),offset:String(offset)});
        if(policyStatus)params.set('status',policyStatus);
        if(policyCode)params.set('code',policyCode);
        const [access,policies,summary]=await Promise.all([apiRequest(BASE+'/access',{signal}),apiRequest(BASE+'/policies?'+params.toString(),{signal}),apiRequest(BASE+'/summary',{signal}).catch(()=>null)]);
        if(access?.role!==role||!Array.isArray(policies))throw Error('Unable to verify policy access.');
        if(!signal.aborted)setResult({key,data:{access,policies:policies.slice(0,SIZE),policyCount:policies.length,summary}});
      }catch(e){if(!signal.aborted)setResult({key,error:e.message||'Unable to load policies.'});}
    }
    load();return()=>controller.abort();
  },[key,offset,role,policyStatus,policyCode]);
  const coverageAllowed=hr&&Boolean(policy?.published_at)&&tab==='Policies';
  useEffect(()=>{
    if(!coverageAllowed)return;
    const controller=new AbortController();
    const query=new URLSearchParams({limit:'51',offset:String(coverageOffset)});
    if(receiptStatus!=='all')query.set('receipt_status',receiptStatus);
    if(employeeFilter)query.set('employee_code',employeeFilter);
    apiRequest(BASE+'/policies/'+selected+'/coverage?'+query.toString(),{signal:controller.signal}).then(data=>{
      if(!Array.isArray(data?.records))throw Error('Unable to verify acknowledgement tracking.');
      if(!controller.signal.aborted)setCoverage({key:coverageKey,data:{...data,recordCount:data.records.length,records:data.records.slice(0,50)}});
    }).catch(e=>{if(!controller.signal.aborted)setCoverage({key:coverageKey,error:e.message||'Unable to load acknowledgements.'});});
    return()=>controller.abort();
  },[coverageAllowed,coverageKey,selected,coverageOffset,receiptStatus,employeeFilter]);
  function open(id){setSelected(id);setConfirmed(false);setCoverageOffset(0);setReceiptStatus('all');setEmployeeCode('');setEmployeeFilter('');}
  function refresh(){setConfirmed(false);setRevision(v=>v+1);}
  async function mutate(path,method,body,message,onDone){
    if(mutationInFlight.current)return;
    mutationInFlight.current=true;setSaving(true);setError('');setNotice('');
    try{await apiRequest(BASE+path,{method,body});onDone?.();setNotice(message);refresh();}
    catch(e){setError(e.message||'Policy operation failed.');refresh();}
    finally{mutationInFlight.current=false;setSaving(false);}
  }
  function transition(action){
    if(!policy||!hr)return;
    const message=action==='publish'?'Publish this revision to all active linked employee accounts? Any previous published revision with this code will be archived.':'Archive this revision? Archived policies cannot receive new acknowledgements.';
    if(window.confirm(message))mutate('/policies/'+policy.id,'PATCH',{action},action==='publish'?'Policy published.':'Policy archived.',()=>{setCoverageOffset(0);setReceiptStatus('all');setEmployeeCode('');setEmployeeFilter('');});
  }
  const disabled=saving||!data;
  return <div className="hr-ops compliance">
    <header className="app-page-header"><div><h1 className="app-page-title">Compliance &amp; Policies</h1><p>Published employee policies, versioned acknowledgements and HR follow-up.</p></div><button className="btn btn-secondary" type="button" disabled={saving} onClick={refresh}>Refresh</button></header>
    {notice&&<p role="status">{notice}</p>}{error&&<div role="alert" className="app-alert app-alert--error">{error}</div>}
    {result?.key!==key?<p role="status">Loading policies…</p>:result.error?<div role="alert" className="app-alert app-alert--error">{result.error}<button type="button" className="btn btn-secondary" onClick={refresh}>Retry</button></div>:data&&<>
      <nav className="hr-ops-actions" aria-label="Compliance sections">{['Policies',...(data.access.can_acknowledge||hr?['Policy knowledge base']:[]),...(hr?['Create policy']:[])].map(item=><button key={item} type="button" className={'btn '+(tab===item?'btn-primary':'btn-secondary')} aria-pressed={tab===item} disabled={saving} onClick={()=>setTab(item)}>{item}</button>)}</nav>
      {!data.access.can_acknowledge&&<p className="hr-ops-scope">{hr?'Your HR policy management access is available. To acknowledge policies personally, ask an administrator to link your account to an active employee record.':'No active linked employee profile. Contact HR for personal policy access.'}</p>}
      {tab==='Policy knowledge base'&&(data.access.can_acknowledge||hr)&&<PolicyKnowledgePanel key={revision} onOpenSource={source=>{setPolicyStatus('Published');setPolicyCode(source.code);setPolicyCodeInput(source.code);setOffset(0);open(source.policy_id);setTab('Policies');}}/>}
      {tab==='Policies'&&<>
        <Panel title="Policy library">
          <p>{hr?'Draft, publish and archive immutable revisions. Select a published policy to track acknowledgement deadlines.':'Read current policies and your previous acknowledged revisions.'}</p>
          {data.summary&&<div className="hr-ops-kpis" role="region" aria-label="Policy revision totals">{[['Visible revisions',data.summary.total],...(hr?[['Draft',data.summary.draft]]:[]),['Published',data.summary.published],['Archived',data.summary.archived]].map(([label,value])=><div className="app-kpi-card" key={label}><span className="kpi-tile-label">{label}</span><strong className="kpi-tile-value">{value??'—'}</strong></div>)}</div>}
          {!data.summary&&<p role="status">Revision totals are temporarily unavailable. The policy list is still available.</p>}
          {(data.summary?.total!==0||policyStatus||policyCode)&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();setOffset(0);open(null);setPolicyCode(policyCodeInput.trim());}}>
            <label>Policy status<select className="form-input" value={policyStatus} onChange={e=>{setPolicyStatus(e.target.value);setOffset(0);open(null);}}><option value="">All visible revisions</option>{hr&&<option value="Draft">Draft</option>}<option value="Published">Published</option><option value="Archived">Archived</option></select></label>
            <label>Find policy code<input className="form-input" maxLength={40} pattern="[A-Z0-9_]+" value={policyCodeInput} onChange={e=>setPolicyCodeInput(e.target.value.toUpperCase())} placeholder="Exact policy code"/></label>
            <div className="hr-ops-actions"><button type="submit" className="btn btn-secondary" disabled={saving}>Find policies</button><button type="button" className="btn btn-secondary" disabled={saving} onClick={()=>{setPolicyStatus('');setPolicyCode('');setPolicyCodeInput('');setOffset(0);open(null);}}>Clear policy filters</button></div>
          </form>}
          {!data.policies.length?<div className="app-empty-state"><strong>{policyStatus||policyCode?'No visible policies match these filters.':hr?'No policies yet.':'No policies available.'}</strong><p>{policyStatus||policyCode?'Clear the filters to view your authorized revisions.':hr?'Create an HR-approved draft, publish it when reviewed, and track employee acknowledgements.':'Published policies and your previously acknowledged revisions will appear here.'}</p>{hr&&!policyStatus&&!policyCode&&<button type="button" className="btn btn-primary" onClick={()=>setTab('Create policy')}>Create first policy</button>}</div>:data.policies.map(p=><article className="hr-ops-row" key={p.id}><span><strong>{p.title}</strong><small>{p.category} · {p.code} · Revision {p.revision}</small><small>Due {p.due_date} · {p.status}{p.acknowledged_at?' · Acknowledged':p.status==='Published'&&p.due_date<today()?' · Past deadline':''}</small></span><button type="button" className="btn btn-secondary" disabled={saving} aria-label={'Open '+p.title+' revision '+p.revision} onClick={()=>open(p.id)}>Open</button></article>)}
          {(data.policyCount>SIZE||offset>0)&&<Pager label="policies" offset={offset} count={data.policyCount} size={SIZE} disabled={disabled} onChange={v=>{setOffset(v);open(null);}}/>}
        </Panel>
        {policy&&<Panel title="Policy details">
          <h3>{policy.title}</h3><p>{policy.code} · Revision {policy.revision} · {policy.status} · Due {policy.due_date}</p>
          <div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{policy.body}</div>
          {policy.acknowledged_at?<p role="status">Acknowledged on {utc(policy.acknowledged_at)}</p>:policy.status==='Published'&&data.access.can_acknowledge&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(confirmed)mutate('/policies/'+policy.id+'/acknowledge','POST',{acknowledged:true},'Policy acknowledgement recorded.',()=>setConfirmed(false));}}><label><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm I have read this policy revision.</label><p>This records receipt only; it is not a signature or a certification of compliance.</p><button type="submit" className="btn btn-primary" disabled={disabled||!confirmed}>Acknowledge policy</button></form>}
          {hr&&policy.status!=='Archived'&&<div className="hr-ops-actions">{policy.status==='Draft'&&<button className="btn btn-primary" type="button" disabled={disabled||policy.due_date<today()} onClick={()=>transition('publish')}>Publish policy</button>}<button className="btn btn-secondary" type="button" disabled={disabled} onClick={()=>transition('archive')}>Archive policy</button></div>}
        </Panel>}
        {coverageAllowed&&<Panel title="Acknowledgement tracking">
          <form className="hr-ops-form" onSubmit={e=>{e.preventDefault();setCoverageOffset(0);setEmployeeFilter(employeeCode.trim());}}>
            <label>Receipt status<select className="form-input" value={receiptStatus} onChange={e=>{setCoverageOffset(0);setReceiptStatus(e.target.value);}}><option value="all">All receipts</option><option value="acknowledged">Acknowledged</option><option value="on_time">Acknowledged on time</option><option value="late">Acknowledged late</option>{policy.status==='Published'&&<><option value="pending">Pending</option><option value="overdue">Overdue</option></>}</select></label>
            <label>Employee code<input className="form-input" value={employeeCode} maxLength={100} onChange={e=>setEmployeeCode(e.target.value)} placeholder="Exact employee code"/></label>
            <div className="hr-ops-actions"><button className="btn btn-secondary" type="submit">Find employee</button><button className="btn btn-secondary" type="button" onClick={()=>{setReceiptStatus('all');setEmployeeCode('');setEmployeeFilter('');setCoverageOffset(0);}}>Clear tracking filters</button></div>
          </form>
          {coverage?.key===coverageKey&&coverage.error?<p role="alert">{coverage.error}</p>:!currentCoverage?<p role="status">Loading acknowledgement tracking…</p>:<>
            <p>{currentCoverage.scope==='historical_receipts'?'Historical receipts only; on-time and late receipts use the revision deadline. Previous audience size is not inferred.':'Current active linked employee accounts; new eligible employees appear automatically. Deadline is measured in UTC; receipts after the deadline are counted as late.'}</p>
            <div className="hr-ops-kpis">{[['Eligible',currentCoverage.eligible],['Acknowledged',currentCoverage.acknowledged],['On time',currentCoverage.on_time],['Late',currentCoverage.late],['Pending',currentCoverage.pending],['Overdue',currentCoverage.overdue]].map(([label,value])=><div className="app-kpi-card" key={label}><span className="kpi-tile-label">{label}</span><strong className="kpi-tile-value">{value??'—'}</strong></div>)}</div>
            {!currentCoverage.records.length?<p>No records match these tracking filters on this page.</p>:currentCoverage.records.map(row=><article className="hr-ops-row" key={row.employee_id}><span><strong>{row.name}</strong><small>{row.employee_id}</small></span><span>{row.acknowledged_at?(utc(row.acknowledged_at)+(row.receipt_timing==='on_time'?' · On time':row.receipt_timing==='late'?' · Late':'')):policy.due_date<today()?'Overdue':'Pending'}</span></article>)}
            <Pager label="employees" offset={coverageOffset} count={currentCoverage.recordCount} size={50} disabled={disabled} onChange={setCoverageOffset}/>
          </>}
        </Panel>}
      </>}
      {tab==='Create policy'&&hr&&<Panel title="Create policy draft">
        <p>Use your approved HR policy text. Reusing a code creates the next revision; publishing replaces the previous published revision while preserving its receipts. Drafts are immutable; archive an incorrect draft and create a corrected revision.</p>
        <form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(draft.due_date<today())return;mutate('/policies','POST',draft,'Policy draft created.',()=>{setDraft(blank());setOffset(0);setPolicyStatus('');setPolicyCode('');setPolicyCodeInput('');open(null);setTab('Policies');});}}>
          <label>Policy code<input required className="form-input" maxLength={40} pattern="[A-Z0-9_]+" placeholder="WORKPLACE_POLICY" value={draft.code} onChange={e=>setDraft(p=>({...p,code:e.target.value.toUpperCase()}))}/></label>
          <label>Policy title<input required className="form-input" maxLength={160} value={draft.title} onChange={e=>setDraft(p=>({...p,title:e.target.value}))}/></label>
          <label>Category<input required className="form-input" maxLength={80} placeholder="Workplace conduct" value={draft.category} onChange={e=>setDraft(p=>({...p,category:e.target.value}))}/></label>
          <label>Acknowledgement deadline<input required className="form-input" type="date" min={today()} value={draft.due_date} onChange={e=>setDraft(p=>({...p,due_date:e.target.value}))}/></label>
          <label>Policy text<textarea required className="form-input" rows={9} maxLength={20000} value={draft.body} onChange={e=>setDraft(p=>({...p,body:e.target.value}))}/></label>
          <button type="submit" className="btn btn-primary" disabled={disabled||!draft.code.trim()||!draft.title.trim()||!draft.category.trim()||!draft.body.trim()||!draft.due_date||draft.due_date<today()}>Save policy draft</button>
        </form>
      </Panel>}
    </>}
  </div>;
}
export function CompliancePoliciesPage(){
  const {user}=useAuth();
  return <Workspace key={String(user?.sub??user?.email??'')+'-'+String(user?.role??'')} role={user?.role}/>;
}
