import {useMemo,useState} from 'react';
import {EMPLOYEE_REVIEW_FIELDS,employeeRecordReview} from '../../lib/employeeRecordReview';

const SIZE=20;
const names=Object.fromEntries(EMPLOYEE_REVIEW_FIELDS);
export function EmployeeRecordReview({employees,onProfile}){
  const [open,setOpen]=useState(false),[department,setDepartment]=useState(''),[field,setField]=useState('all'),[page,setPage]=useState(0);
  const departments=useMemo(()=>open?[...new Set(employees.filter(e=>e.is_active===true).map(e=>e.department).filter(Boolean))].sort():[],[employees,open]);
  const review=useMemo(()=>open?employeeRecordReview(employees,department):null,[employees,department,open]);
  const rows=review?review.incomplete.filter(row=>field==='all'||row.missing.includes(field)):[];
  const pages=Math.max(1,Math.ceil(rows.length/SIZE)),current=Math.min(page,pages-1);
  return <section className="surface-card" aria-label="Employee record completeness" style={{padding:'1rem',minWidth:0,marginBottom:'1rem'}}>
    <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'0.75rem',justifyContent:'space-between'}}><h2 style={{fontSize:'1.1rem'}}>Employee record completeness</h2><button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={()=>setOpen(v=>!v)}>{open?'Hide completeness review':'Review missing fields'}</button></div>
    {open&&review&&<div style={{display:'grid',gap:'0.75rem',marginTop:'0.75rem',minWidth:0}}>
      <p style={{fontSize:'0.86rem',color:'var(--text-secondary)'}}>Review six recorded directory fields for active employees. Blank values are flagged for review, not automatically filled or classified as invalid; some fields may be intentionally unrecorded.</p>
      <div style={{display:'flex',flexWrap:'wrap',gap:'1rem'}} aria-label="Record completeness totals"><div><small>Active employees</small><strong style={{display:'block'}}>{review.total}</strong></div><div><small>All six fields present</small><strong style={{display:'block'}}>{review.complete}</strong></div><div><small>At least one blank field</small><strong style={{display:'block'}}>{review.incomplete.length}</strong></div></div>
      <label className="form-label">Completeness department<select className="form-select" value={department} onChange={e=>{setDepartment(e.target.value);setPage(0);}}><option value="">All departments</option>{departments.map(d=><option key={d}>{d}</option>)}</select></label>
      <label className="form-label">Missing field<select className="form-select" value={field} onChange={e=>{setField(e.target.value);setPage(0);}}><option value="all">Any reviewed field ({review.incomplete.length})</option>{EMPLOYEE_REVIEW_FIELDS.map(([key,label])=><option key={key} value={key}>{label} ({review.counts[key]})</option>)}</select></label>
      {!rows.length?<p>No active employee records match this missing-field filter.</p>:<><div role="region" aria-label="Missing directory fields" tabIndex={0} style={{overflowX:'auto',minWidth:0}}><table className="data-table"><thead><tr><th scope="col">Employee</th><th scope="col">Blank fields</th></tr></thead><tbody>{rows.slice(current*SIZE,(current+1)*SIZE).map(({employee,missing})=><tr key={employee.id}><th scope="row"><button className="btn btn-ghost btn-sm" type="button" onClick={()=>onProfile(employee.id)}>{employee.full_name} · {employee.employee_id}</button></th><td>{missing.map(key=>names[key]).join(', ')}</td></tr>)}</tbody></table></div><div className="emp-pagination"><span>{current*SIZE+1}–{Math.min((current+1)*SIZE,rows.length)} of {rows.length} records</span><div><button type="button" className="btn btn-secondary btn-sm" disabled={current===0} onClick={()=>setPage(current-1)}>Previous records</button><button type="button" className="btn btn-secondary btn-sm" disabled={current>=pages-1} onClick={()=>setPage(current+1)}>Next records</button></div></div></>}
    </div>}
  </section>;
}
