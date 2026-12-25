import { useMemo, useState } from 'react';
import { reportingLineReview, REPORTING_STATES } from '../../lib/reportingLines';

const PAGE_SIZE=20;
const labels=Object.fromEntries(REPORTING_STATES);

export function ReportingLineReview({employees,onProfile}) {
  const [open,setOpen]=useState(false);
  const [filter,setFilter]=useState('all');
  const [search,setSearch]=useState('');
  const [page,setPage]=useState(0);
  const review=useMemo(()=>open ? reportingLineReview(employees):null,[employees,open]);
  const term=search.trim().toLowerCase();
  const visible=useMemo(()=>review ? review.rows.filter(row=>(filter==='all'||row.state===filter)&&
    (!term||[row.employee.full_name,row.employee.employee_id,row.employee.department,row.employee.manager].some(value=>String(value??'').toLowerCase().includes(term))))
    .sort((a,b)=>String(a.employee.full_name).localeCompare(String(b.employee.full_name))||a.employee.id-b.employee.id):[],[review,filter,term]);
  const pageCount=Math.max(1,Math.ceil(visible.length/PAGE_SIZE));
  const currentPage=Math.min(page,pageCount-1);
  return <section className="surface-card" aria-label="Reporting line review" style={{padding:'1rem',minWidth:0,marginBottom:'1rem'}}>
    <div style={{display:'flex',flexWrap:'wrap',alignItems:'center',gap:'0.75rem',justifyContent:'space-between'}}>
      <h2 style={{fontSize:'1.1rem'}}>Reporting line review</h2>
      <button type="button" className="btn btn-secondary btn-sm" aria-expanded={open} onClick={()=>setOpen(value=>!value)}>{open?'Hide reporting review':'Review reporting lines'}</button>
    </div>
    {open&&review&&<div style={{display:'grid',gap:'0.75rem',marginTop:'0.75rem',minWidth:0}}>
      <p style={{fontSize:'0.86rem',color:'var(--text-secondary)'}}>Review active employees against the current directory. Manager references match a recorded employee ID, email, or full name exactly (ignoring case and surrounding whitespace). Matches are not confirmed reporting relationships. A blank manager may be intentional.</p>
      <div style={{display:'flex',flexWrap:'wrap',gap:'0.6rem 1.1rem'}} aria-label="Reporting review totals">
        {REPORTING_STATES.map(([key,label])=><div key={key} style={{minWidth:0,overflowWrap:'anywhere'}}><small>{label}</small><div style={{fontWeight:700}}>{review.counts[key]}</div></div>)}
      </div>
      <label className="form-label">Reporting review status
        <select className="form-select" value={filter} onChange={event=>{setFilter(event.target.value);setPage(0);}}>
          <option value="all">All active employees</option>
          {REPORTING_STATES.map(([key,label])=><option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <label className="form-label">Search reporting lines
        <input className="form-input" type="search" value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} placeholder="Employee, department or manager"/>
      </label>
      {!visible.length?<p>No reporting lines match these filters.</p>:<div role="region" aria-label="Reporting review results" tabIndex={0} style={{overflowX:'auto',minWidth:0}}>
        <table className="data-table" style={{width:'100%',fontSize:'0.85rem'}}>
          <thead><tr>{['Employee','Recorded manager','Directory match','Review status'].map(label=><th scope="col" key={label}>{label}</th>)}</tr></thead>
          <tbody>{visible.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE).map(row=><tr key={row.employee.id}>
            <th scope="row"><button type="button" className="btn btn-ghost btn-sm" style={{whiteSpace:'normal',textAlign:'left'}} aria-label={'Review profile for '+row.employee.full_name+' ('+row.employee.employee_id+')'} onClick={()=>onProfile(row.employee.id)}>{row.employee.full_name}</button><div><small>{row.employee.employee_id}</small></div></th>
            <td>{row.employee.manager?.trim()||'Not recorded'}</td>
            <td>{row.manager?row.manager.full_name+' ('+row.manager.employee_id+')':row.matchCount>1?row.matchCount+' possible matches':'—'}</td>
            <td>{labels[row.state]}</td>
          </tr>)}</tbody>
        </table>
      </div>}
      {visible.length>0&&<div style={{display:'flex',flexWrap:'wrap',gap:'0.5rem',alignItems:'center'}}><span>{currentPage*PAGE_SIZE+1}–{Math.min((currentPage+1)*PAGE_SIZE,visible.length)} of {visible.length} reporting lines</span><button type="button" className="btn btn-secondary btn-sm" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>Previous results</button><button type="button" className="btn btn-secondary btn-sm" disabled={currentPage>=pageCount-1} onClick={()=>setPage(currentPage+1)}>Next results</button></div>}
      <p style={{fontSize:'0.8rem'}}>Read-only review. Corrections are made manually through the existing employee profile; the review does not alter permissions or create reporting relationships.</p>
    </div>}
  </section>;
}
