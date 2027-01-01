import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

const base='/payroll/compensation-planning';
const empty={title:'',cycle_id:'',effective_date:'',currency:'INR',monthly_budget:''};
function useRead(path,revision){
  const [state,setState]=useState(null);
  useEffect(()=>{
    if(!path)return;
    const c=new AbortController();
    apiRequest(path,{signal:c.signal}).then(data=>{if(!c.signal.aborted)setState({path,revision,data})}).catch(e=>{if(!c.signal.aborted)setState({path,revision,error:e.message||'Unable to load planning records.'})});
    return()=>c.abort();
  },[path,revision]);
  return state?.path===path&&state.revision===revision?state:{};
}
function Load({read}){return read.error?<p role="alert">{read.error}</p>:!read.data?<p role="status">Loading authorized planning records…</p>:null}
function Pager({offset,setOffset,more,busy,label}){
  return <div className="payroll-heading"><button type="button" className="btn btn-secondary btn-sm" disabled={busy||!offset} onClick={()=>setOffset(v=>Math.max(0,v-30))}>Previous {label}</button><button type="button" className="btn btn-secondary btn-sm" disabled={busy||!more} onClick={()=>setOffset(v=>v+30)}>Next {label}</button></div>
}
export function CompensationPlanningPanel(){
  const [open,setOpen]=useState(false);
  return <section className="surface-card payroll-panel"><div className="payroll-heading"><div><h2>Compensation planning</h2><p>Budgeted gross salary increase proposals, independently approved and never applied automatically.</p></div><button type="button" className="btn btn-secondary" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Close compensation planning':'Open compensation planning'}</button></div>{open&&<PlanningWorkspace/>}</section>
}
function PlanningWorkspace(){
  const [rev,setRev]=useState(0),[offset,setOffset]=useState(0),[cycleOffset,setCycleOffset]=useState(0),[proposalOffset,setProposalOffset]=useState(0),[eligibleOffset,setEligibleOffset]=useState(0),[planId,setPlanId]=useState(null);
  const [form,setForm]=useState(empty),[chosen,setChosen]=useState(null),[gross,setGross]=useState(''),[rationale,setRationale]=useState(''),[note,setNote]=useState('');
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const list=useRead(base+'/plans?offset='+offset,rev),cycles=useRead(list.data?.can_manage?base+'/cycles?offset='+cycleOffset:null,rev);
  const root=planId?base+'/plans/'+planId:null;
  const detail=useRead(root?root+'?offset='+proposalOffset:null,rev);
  const data=detail.data,plan=data?.plan,editable=data?.can_manage&&['Draft','Returned'].includes(plan?.status);
  const eligible=useRead(root&&editable?root+'/eligible?offset='+eligibleOffset:null,rev);
  function select(id){setPlanId(id);setProposalOffset(0);setEligibleOffset(0);setChosen(null);setGross('');setRationale('');setNote('')}
  async function mutate(url,body,after,message){
    if(busy)return;setBusy(true);setError('');setNotice('');
    try{const result=await apiRequest(url,{method:'POST',body});after?.(result);setNotice(message||'Planning workflow updated.')}
    catch(e){setError(e.message||'Planning request failed.')}finally{setBusy(false);setRev(v=>v+1)}
  }
  return <section className="surface-card payroll-panel" aria-label="Compensation planning workspace">
    <div className="payroll-heading"><h3>Salary planning (INR)</h3><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>setRev(v=>v+1)}>Refresh compensation plans</button></div>
    <p>Amounts are monthly configured gross increases; no statutory, net-pay or employer-cost estimate. Approval records a proposal only.</p>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}<Load read={list}/>
    {list.data?.can_manage&&<><h4>Create a compensation plan</h4><Load read={cycles}/>
      {cycles.data&&<><form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate(base+'/plans',{...form,cycle_id:Number(form.cycle_id)},r=>{select(r.id);setForm(empty)},'Compensation plan created.')}}>
        <label>Plan title<input className="form-input" required maxLength={150} disabled={busy} value={form.title} onChange={e=>setForm(v=>({...v,title:e.target.value}))}/></label>
        <label>Closed review cycle<select className="form-select" required disabled={busy} value={form.cycle_id} onChange={e=>setForm(v=>({...v,cycle_id:e.target.value}))}><option value="">Select closed review cycle</option>{cycles.data.items.map(c=><option key={c.id} value={c.id}>{c.title}</option>)}</select></label>
        <label>Proposed effective date<input className="form-input" type="date" required disabled={busy} value={form.effective_date} onChange={e=>setForm(v=>({...v,effective_date:e.target.value}))}/></label>
        <label>Monthly gross increase budget (INR)<input className="form-input" type="number" min="0" max="9999999999.99" step="0.01" required disabled={busy} value={form.monthly_budget} onChange={e=>setForm(v=>({...v,monthly_budget:e.target.value}))}/></label>
        <button className="btn btn-primary" disabled={busy||!form.title.trim()||!form.cycle_id}>Create compensation plan</button>
      </form><Pager offset={cycleOffset} setOffset={v=>{setForm(f=>({...f,cycle_id:''}));setCycleOffset(v)}} more={cycles.data.has_more} busy={busy} label="closed cycles"/></>}
    </>}
    {list.data&&<><h4>Existing plans</h4>{!list.data.items.length?<p>No compensation plans available.</p>:<ul className="payroll-list">{list.data.items.map(p=><li key={p.id}><div><strong>{p.title} · {p.status}</strong><small>INR {p.planned_monthly_increase} / {p.monthly_budget} · {p.proposal_count} proposals</small></div><button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>select(p.id)}>View compensation plan</button></li>)}</ul>}<Pager offset={offset} setOffset={setOffset} more={list.data.has_more} busy={busy} label="plans"/></>}
    {planId&&<Load read={detail}/>}
    {plan&&<section className="surface-card payroll-panel" aria-label="Selected compensation plan"><h3>{plan.title} · {plan.status}</h3>
      <p>Proposed effective date {plan.effective_date} · Not applied to payroll</p><div className="app-kpi-grid">{[['Monthly budget',plan.monthly_budget],['Proposed monthly increase',plan.planned_monthly_increase],['Remaining budget',plan.remaining_monthly_budget]].map(([label,value])=><div className="app-kpi-card" key={label}><div className="kpi-tile-label">{label}</div><strong>INR {value}</strong></div>)}</div>
      <h4>Current proposals</h4>{!data.items.length?<p>No proposals on this page.</p>:<ul className="payroll-list">{data.items.map(p=><li key={p.id}><div><strong>{p.employee_name} · Revision {p.revision}</strong><small>Current gross INR {p.baseline_gross} → proposed INR {p.proposed_gross}</small><p>{p.rationale}</p></div><span>Increase INR {p.monthly_increase}</span></li>)}</ul>}<Pager offset={proposalOffset} setOffset={setProposalOffset} more={data.has_more} busy={busy} label="proposals"/>
      {editable&&<><h4>Propose or revise gross increase</h4><p>Only employees with a current independently approved calibration and configured gross baseline are eligible. No rating-based amount is suggested.</p><Load read={eligible}/>
        {eligible.data&&<><ul className="payroll-list">{eligible.data.items.map(p=><li key={p.subject_id}><div><strong>{p.employee_name}</strong><small>{p.eligible?'Baseline gross INR '+p.baseline_gross:'No valid baseline'}</small></div><button type="button" className="btn btn-secondary btn-sm" disabled={busy||!p.eligible} onClick={()=>{setChosen(p);setGross(p.baseline_gross);setRationale('')}}>Choose employee</button></li>)}</ul><Pager offset={eligibleOffset} setOffset={setEligibleOffset} more={eligible.data.has_more} busy={busy} label="eligible employees"/></>}
        {chosen&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate(root+'/proposals',{expected_version:plan.version,subject_id:chosen.subject_id,proposed_gross:gross,rationale:rationale.trim()},()=>{setChosen(null);setGross('');setRationale('')},'Versioned proposal recorded.')}}>
          <p>{chosen.employee_name} · baseline INR {chosen.baseline_gross}</p><label>Proposed monthly gross (INR)<input className="form-input" type="number" min={chosen.baseline_gross} max="9999999999.99" step="0.01" required disabled={busy} value={gross} onChange={e=>setGross(e.target.value)}/></label>
          <label>Business rationale<textarea aria-label="Business rationale" className="form-input" required maxLength={2000} disabled={busy} value={rationale} onChange={e=>setRationale(e.target.value)}/></label><button className="btn btn-primary" disabled={busy||!gross||!rationale.trim()}>Record gross increase proposal</button></form>}
        <button type="button" className="btn btn-primary" disabled={busy||!plan.proposal_count} onClick={()=>mutate(root+'/submit',{expected_version:plan.version},null,'Plan submitted for independent approval.')}>Submit compensation plan</button>
      </>}
      {plan.status==='Submitted'&&data.can_approve&&(!data.independent_approver?<p>Awaiting an independent approver.</p>:<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate(root+'/decision',{expected_version:plan.version,action:'Approved',note:note.trim()},()=>setNote(''),'Planning-only approval recorded. No salary changed.')}}>
        <label>Independent approval note<textarea aria-label="Independent approval note" className="form-input" required maxLength={1000} value={note} disabled={busy} onChange={e=>setNote(e.target.value)}/></label><button className="btn btn-primary" disabled={busy||!note.trim()}>Approve planning only</button><button type="button" className="btn btn-secondary" disabled={busy||!note.trim()} onClick={()=>mutate(root+'/decision',{expected_version:plan.version,action:'Returned',note:note.trim()},()=>setNote(''),'Plan returned for revision.')}>Return compensation plan</button></form>)}
      <h4>Plan history (latest 50 events)</h4><ul className="payroll-list">{data.events.map(e=><li key={e.version}><div><strong>Version {e.version} · {e.action}</strong><small>Actor {e.actor_id} · {String(e.created_at).slice(0,10)}</small>{e.note&&<p>{e.note}</p>}</div></li>)}</ul>
    </section>}
  </section>
}
