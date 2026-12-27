import {useMemo,useState} from 'react';
import {skillsInventory} from '../../lib/skillsInventory';

const SIZE=20;
export function SkillsInventory({employees,onProfile}){
  const [open,setOpen]=useState(false),[department,setDepartment]=useState(''),[search,setSearch]=useState(''),[selected,setSelected]=useState(''),[page,setPage]=useState(0),[peoplePage,setPeoplePage]=useState(0);
  const departments=useMemo(()=>open?[...new Set(employees.filter(e=>e.is_active===true).map(e=>e.department).filter(Boolean))].sort():[],[employees,open]);
  const inventory=useMemo(()=>open?skillsInventory(employees,department):null,[employees,department,open]);
  const term=search.trim().toLocaleLowerCase('en-US');
  const visible=useMemo(()=>inventory?inventory.rows.filter(row=>row.key.includes(term)):[],[inventory,term]);
  const pages=Math.max(1,Math.ceil(visible.length/SIZE)),current=Math.min(page,pages-1);
  const chosen=inventory?.rows.find(row=>'skill:'+row.key===selected);
  const people=selected==='missing'?inventory?.missing:chosen?.employees;
  const peoplePages=Math.max(1,Math.ceil((people?.length||0)/SIZE)),peopleCurrent=Math.min(peoplePage,peoplePages-1);
  return <section className="surface-card" aria-label="Recorded skills inventory" style={{padding:'1rem',minWidth:0,marginBottom:'1rem'}}>
    <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'0.75rem',justifyContent:'space-between'}}><h2 style={{fontSize:'1.1rem'}}>Recorded skills inventory</h2><button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Hide skills inventory':'Review recorded skills'}</button></div>
    {open&&inventory&&<div style={{display:'grid',gap:'0.75rem',marginTop:'0.75rem',minWidth:0}}>
      <p style={{fontSize:'0.86rem',color:'var(--text-secondary)'}}>Active employees only. Comma, semicolon and line-separated entries are counted once per employee, ignoring case and surrounding whitespace. These are recorded labels, not verified competencies or proficiency ratings.</p>
      <div style={{display:'flex',flexWrap:'wrap',gap:'1rem'}} aria-label="Skills coverage totals">
        <div><small>Active employees</small><strong style={{display:'block'}}>{inventory.total}</strong></div><div><small>With recorded skills</small><strong style={{display:'block'}}>{inventory.recorded}</strong></div><div><small>Distinct recorded skills</small><strong style={{display:'block'}}>{inventory.rows.length}</strong></div><button type="button" className="btn btn-secondary btn-sm" onClick={()=>{setSelected('missing');setPeoplePage(0);}}>No skills recorded ({inventory.missing.length})</button>
      </div>
      <label className="form-label">Skills department<select aria-label="Skills department" className="form-select" value={department} onChange={e=>{setDepartment(e.target.value);setSelected('');setPage(0);setPeoplePage(0);}}><option value="">All departments</option>{departments.map(d=><option key={d}>{d}</option>)}</select></label>
      <label className="form-label">Search recorded skills<input aria-label="Search recorded skills" type="search" className="form-input" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label>
      {!visible.length?<p>No recorded skills match these filters.</p>:<div role="region" aria-label="Skill counts" tabIndex={0} style={{overflowX:'auto',minWidth:0}}><table className="data-table"><thead><tr><th scope="col">Recorded skill</th><th scope="col">Employees</th></tr></thead><tbody>{visible.slice(current*SIZE,(current+1)*SIZE).map(row=><tr key={row.key}><th scope="row"><button className="btn btn-ghost btn-sm" type="button" onClick={()=>{setSelected('skill:'+row.key);setPeoplePage(0);}}>{row.label}</button></th><td>{row.employees.length}</td></tr>)}</tbody></table></div>}
      {visible.length>0&&<div className="emp-pagination"><span>{current*SIZE+1}–{Math.min((current+1)*SIZE,visible.length)} of {visible.length} skills</span><div><button className="btn btn-secondary btn-sm" type="button" disabled={current===0} onClick={()=>setPage(current-1)}>Previous skills</button><button className="btn btn-secondary btn-sm" type="button" disabled={current>=pages-1} onClick={()=>setPage(current+1)}>Next skills</button></div></div>}
      {people&&<section aria-label="Employees with selected skill" style={{display:'grid',gap:'0.5rem',minWidth:0}}><h3>{selected==='missing'?'Employees without recorded skills':chosen?.label+' · recorded employees'}</h3>{!people.length&&<p>No employees in this selection.</p>}{people.slice(peopleCurrent*SIZE,(peopleCurrent+1)*SIZE).map(e=><button type="button" key={e.id} className="btn btn-secondary btn-sm" style={{whiteSpace:'normal',textAlign:'left',justifyContent:'flex-start'}} onClick={()=>onProfile(e.id)}>{e.full_name} · {e.employee_id}</button>)}{people.length>SIZE&&<div className="emp-pagination"><span>{peopleCurrent*SIZE+1}–{Math.min((peopleCurrent+1)*SIZE,people.length)} of {people.length}</span><div><button type="button" className="btn btn-secondary btn-sm" disabled={peopleCurrent===0} onClick={()=>setPeoplePage(peopleCurrent-1)}>Previous employees</button><button type="button" className="btn btn-secondary btn-sm" disabled={peopleCurrent>=peoplePages-1} onClick={()=>setPeoplePage(peopleCurrent+1)}>Next employees</button></div></div>}</section>}
    </div>}
  </section>;
}
