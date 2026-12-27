import { useMemo, useState } from 'react';
import { cohortOptions, onboardingCohortSnapshot, onboardingAttentionRows, ONBOARDING_PHASES } from '../../lib/onboardingCohorts';

export function OnboardingCohortPanel({plans,role,onPlan}) {
  const [open,setOpen] = useState(false);
  const [cohort,setCohort] = useState('all');
  const [attention,setAttention]=useState(false);
  const [phase,setPhase]=useState('day_30');
  const [reason,setReason]=useState('overdue');
  const [page,setPage]=useState(0);
  const options = useMemo(()=>cohortOptions(plans),[plans]);
  const selected = cohort === 'all' || options.includes(cohort) ? cohort : 'all';
  const date = new Date().toISOString().slice(0,10);
  const snapshot = useMemo(()=>onboardingCohortSnapshot(plans,selected,date),[plans,selected,date]);
  const rows=useMemo(()=>attention?onboardingAttentionRows(plans,selected,phase,reason,date):[],[attention,plans,selected,phase,reason,date]);
  const size=20,pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.min(page,pages-1);
  if (!['hr','admin','manager'].includes(role)) return null;
  return <section className="surface-card" aria-label="Onboarding cohort review" style={{padding:'1rem',minWidth:0,marginBottom:'1rem'}}>
    <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'0.75rem',justifyContent:'space-between'}}>
      <h2 style={{fontSize:'1.1rem'}}>Onboarding cohort review</h2>
      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'Hide cohort review':'View cohort review'}</button>
    </div>
    {open && <div style={{display:'grid',gap:'0.75rem',marginTop:'0.75rem',minWidth:0}}>
      <p style={{fontSize:'0.86rem',color:'var(--text-secondary)'}}>Current recorded plan snapshot by creation month (not hire date). {role==='manager'?'Your authorized team only.':'Includes plans in your authorized view.'} This is not a historical trend or employee performance rating.</p>
      <label className="form-label">Plan creation cohort
        <select className="form-select" value={selected} onChange={event=>{setCohort(event.target.value);setPage(0);}}>
          <option value="all">All plan months</option>
          {options.map(key=><option key={key} value={key}>{key==='unrecorded'?'Creation date not recorded':key}</option>)}
        </select>
      </label>
      <div aria-label="Cohort totals" style={{display:'flex',flexWrap:'wrap',gap:'1rem'}}>
        <div><small>Plans in cohort</small><div style={{fontWeight:700}}>{snapshot.planCount}</div></div>
        <div><small>All recorded tasks complete</small><div style={{fontWeight:700}}>{snapshot.completePlans}</div></div>
        <div><small>Plans without tasks</small><div style={{fontWeight:700}}>{snapshot.noTaskPlans}</div></div>
      </div>
      <div role="region" aria-label="Milestone completion by phase" tabIndex={0} style={{overflowX:'auto',minWidth:0}}>
        <table className="data-table" style={{width:'100%',minWidth:0,fontSize:'0.85rem'}}>
          <thead><tr>{['Milestone','Completed tasks','Overdue plans','Pending without target','Plans without phase tasks'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{snapshot.phases.map(row=><tr key={row.key}>
            <th scope="row">{row.label}</th><td>{row.completed} / {row.assigned}{row.percentage===null?' (not available)':' ('+row.percentage+'%)'}</td>
            <td>{row.overdue}</td><td>{row.missingTarget}</td><td>{row.noTasks}</td>
          </tr>)}</tbody>
        </table>
      </div>
      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={attention} onClick={()=>setAttention(value=>!value)}>{attention?'Hide milestone attention list':'Review milestone attention list'}</button>
      {attention&&<section aria-label="Milestone attention list" style={{display:'grid',gap:'0.75rem',minWidth:0}}>
        <label className="form-label">Milestone phase<select className="form-select" value={phase} onChange={e=>{setPhase(e.target.value);setPage(0);}}>{ONBOARDING_PHASES.map(item=><option key={item.key} value={item.key}>{item.label}</option>)}</select></label>
        <label className="form-label">Attention reason<select className="form-select" value={reason} onChange={e=>{setReason(e.target.value);setPage(0);}}><option value="overdue">Overdue unfinished milestone</option><option value="missingTarget">Unfinished without recorded target</option><option value="noTasks">No recorded phase tasks</option></select></label>
        {!rows.length?<p>No plans match this milestone reason.</p>:<>
          <p>{rows.length} matching plans in this cohort</p>
          {rows.slice(current*size,(current+1)*size).map(row=><div className="hr-ops-row" key={row.id} style={{display:'flex',flexWrap:'wrap',gap:'0.5rem',justifyContent:'space-between',alignItems:'center'}}><div><strong>{row.employee}</strong><div><small>{row.pending} of {row.assigned} unfinished · Target {row.target||'not recorded'}</small></div></div><button type="button" className="btn btn-secondary btn-sm" onClick={()=>onPlan(row.id)} aria-label={'Review onboarding for '+row.employee}>Review plan</button></div>)}
          <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'0.75rem'}}><button className="btn btn-secondary btn-sm" type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Previous plans</button><span>Page {current+1} of {pages}</span><button className="btn btn-secondary btn-sm" type="button" disabled={current>=pages-1} onClick={()=>setPage(current+1)}>Next plans</button></div>
        </>}
      </section>}
      <p style={{fontSize:'0.8rem',color:'var(--text-secondary)'}}>A plan is overdue for a phase only when its phase has unfinished tasks and its recorded target is before {date} (UTC date). The same plan may appear in multiple phases. {snapshot.unknownPhaseTasks>0? snapshot.unknownPhaseTasks+' tasks with an unrecognized phase are excluded from milestone totals.':''}</p>
    </div>}
  </section>;
}
