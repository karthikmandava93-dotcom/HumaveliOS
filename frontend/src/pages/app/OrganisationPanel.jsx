import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api';

const base='/hcm-core/v1/organisation';
const empty={kind:'department',code:'',name:'',is_active:true};
const labels={department:'Department',location:'Location',job:'Job title'};

export function OrganisationPanel({readOnly=false}) {
  const [opened,setOpened]=useState(false);
  const [data,setData]=useState(null),[catalogue,setCatalogue]=useState(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('');
  const [form,setForm]=useState(empty),[edit,setEdit]=useState(null),[page,setPage]=useState(0);
  const pending=useRef(null),locked=useRef(false);
  useEffect(()=>()=>{pending.current?.abort();},[]);
  async function load(clickedPage=0) {
    pending.current?.abort();
    const controller=new AbortController();pending.current=controller;
    setBusy(true);setError('');setData(null);setCatalogue(null);setEdit(null);setForm(empty);
    try {
      const jobs=[apiRequest(base+'/health',{signal:controller.signal})];
      if(!readOnly)jobs.push(apiRequest(base+'/catalogue?limit=50&offset='+clickedPage*50,{signal:controller.signal}));
      const [health,entries]=await Promise.all(jobs);
      if(controller.signal.aborted)return;
      if(health?.schema_version!=='1.0'||!Array.isArray(health.catalogue_coverage)||!health.reporting||
        (!readOnly&&(entries?.schema_version!=='1.0'||!Array.isArray(entries.items))))throw Error('Organisation data unavailable');
      setData(health);setCatalogue(entries||null);setPage(clickedPage);
    }catch(err){if(!controller.signal.aborted)setError(err.message||'Organisation data unavailable');}
    finally{if(!controller.signal.aborted)setBusy(false);}
  }
  async function save(event){
    event.preventDefault();
    if(locked.current||busy||!catalogue)return;
    locked.current=true;setBusy(true);setError('');setNotice('');
    const controller=new AbortController();pending.current?.abort();pending.current=controller;
    try {
      await apiRequest(base+'/catalogue'+(edit?'/'+edit.id:''),{
        method:edit?'PATCH':'POST',signal:controller.signal,
        body:edit?{expected_version:edit.version,name:form.name,is_active:form.is_active}:
          {kind:form.kind,code:form.code,name:form.name}});
      if(controller.signal.aborted)return;
      setNotice('Catalogue saved. Existing employee records were not changed.');
      await load(page);
    }catch(err){
      if(!controller.signal.aborted){setError(err.message||'Catalogue update unavailable');setCatalogue(null);setData(null);setEdit(null);setForm(empty);}
    }finally{locked.current=false;if(!controller.signal.aborted)setBusy(false);}
  }
  return <section className="surface-card" aria-label="Organisation configuration" style={{padding:'1rem',display:'grid',gap:'.8rem'}}>
    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:'.5rem'}}>
      <h2 style={{fontSize:'1.2rem'}}>Organisation {readOnly?'health':'configuration'}</h2>
      <button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={()=>{setOpened(true);setNotice('');load(page);}}>
        {busy?'Loading…':opened?'Refresh organisation':'Open organisation '+(readOnly?'health':'configuration')}
      </button>
    </div>
    {opened&&<>
      {error&&<p role="alert">{error}</p>}
      {notice&&<p role="status">{notice}</p>}
      {data&&<>
        <p style={{color:'var(--text-secondary)'}}>Live snapshot · {data.active_employees} active employees. Coverage compares recorded fields to active catalogue names; it does not assign employee records.</p>
        <ul>{data.catalogue_coverage.map(item=><li key={item.kind}>{labels[item.kind]}: {item.configured_active} configured · {item.recorded_matched} matched · {item.recorded_unmatched} unmatched · {item.missing} missing</li>)}</ul>
        {data.reporting.coverage==='complete'?<p>Reporting links: {data.reporting.valid_links} structurally valid, {data.reporting.invalid_links} invalid, {data.reporting.cycle_members} cycle members, {data.reporting.no_explicit_link} without explicit links.</p>:<p>Reporting health unavailable above validated capacity.</p>}
      </>}
      {!readOnly&&catalogue&&<>
        <h3 style={{fontSize:'1rem'}}>{edit?'Edit catalogue entry':'Add catalogue entry'}</h3>
        <form onSubmit={save} style={{display:'grid',gap:'.6rem'}}>
          {!edit&&<><label>Catalogue type<select className="form-control" value={form.kind} onChange={e=>setForm({...form,kind:e.target.value})}>
            {Object.entries(labels).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select></label>
            <label>Stable code<input className="form-control" required pattern="[A-Z0-9][A-Z0-9_-]*" maxLength={40} value={form.code} onChange={e=>setForm({...form,code:e.target.value.toUpperCase()})}/></label></>}
          <label>Catalogue name<input className="form-control" required maxLength={150} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
          {edit&&<label><input type="checkbox" checked={form.is_active} onChange={e=>setForm({...form,is_active:e.target.checked})}/> Active entry</label>}
          <div style={{display:'flex',gap:'.5rem',flexWrap:'wrap'}}>
            <button className="btn btn-primary btn-sm" disabled={busy} type="submit">{edit?'Save catalogue version':'Create catalogue entry'}</button>
            {edit&&<button type="button" className="btn btn-secondary btn-sm" onClick={()=>{setEdit(null);setForm(empty);}}>Cancel edit</button>}
          </div>
        </form>
        {catalogue.items.length===0?<p>No catalogue entries on this page.</p>:<ul style={{margin:0,padding:0,listStyle:'none',display:'grid',gap:'.5rem'}}>
          {catalogue.items.map(row=><li key={row.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:'.5rem',flexWrap:'wrap'}}>
            <span>{labels[row.kind]} · {row.name} ({row.code}) · {row.is_active?'Active':'Archived'}</span>
            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={()=>{setEdit(row);setForm({...row});}}>Edit {row.code}</button>
          </li>)}
        </ul>}
        <div style={{display:'flex',gap:'.5rem',alignItems:'center'}}>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy||page===0} onClick={()=>load(page-1)}>Previous catalogue page</button>
          <span>Page {page+1}</span>
          <button type="button" className="btn btn-secondary btn-sm" disabled={busy||!catalogue.has_more} onClick={()=>load(page+1)}>Next catalogue page</button>
        </div>
      </>}
    </>}
  </section>;
}
