import { useMemo, useState } from 'react';
import { cohortOptions, onboardingCohortSnapshot } from '../../lib/onboardingCohorts';

export function OnboardingCohortPanel({plans,role}) {
  const [open,setOpen] = useState(false);
  const [cohort,setCohort] = useState('all');
  const options = useMemo(()=>cohortOptions(plans),[plans]);
  const selected = cohort === 'all' || options.includes(cohort) ? cohort : 'all';
  const date = new Date().toISOString().slice(0,10);
  const snapshot = useMemo(()=>onboardingCohortSnapshot(plans,selected,date),[plans,selected,date]);
  if (!['hr','admin','manager'].includes(role)) return null;
  return <section className="surface-card" aria-label="Onboarding cohort review" style={{padding:'1rem',minWidth:0,marginBottom:'1rem'}}>
    <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'0.75rem',justifyContent:'space-between'}}>
      <h2 style={{fontSize:'1.1rem'}}>Onboarding cohort review</h2>
      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'Hide cohort review':'View cohort review'}</button>
    </div>
    {open && <div style={{display:'grid',gap:'0.75rem',marginTop:'0.75rem',minWidth:0}}>
      <p style={{fontSize:'0.86rem',color:'var(--text-secondary)'}}>Current recorded plan snapshot by creation month (not hire date). {role==='manager'?'Your authorized team only.':'Includes plans in your authorized view.'} This is not a historical trend or employee performance rating.</p>
      <label className="form-label">Plan creation cohort
        <select className="form-select" value={selected} onChange={event=>setCohort(event.target.value)}>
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
      <p style={{fontSize:'0.8rem',color:'var(--text-secondary)'}}>A plan is overdue for a phase only when its phase has unfinished tasks and its recorded target is before {date} (UTC date). The same plan may appear in multiple phases. {snapshot.unknownPhaseTasks>0? snapshot.unknownPhaseTasks+' tasks with an unrecognized phase are excluded from milestone totals.':''}</p>
    </div>}
  </section>;
}
