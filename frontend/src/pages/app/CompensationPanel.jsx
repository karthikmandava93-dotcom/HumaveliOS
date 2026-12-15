import { useEffect, useState } from 'react';
import { apiRequest } from '../../lib/api';

const base='/payroll/compensation';
const emptyLine=()=>({component_id:'',amount:''});
const cash=value=> '₹'+value;
function Preview({preview}){
  return <dl className="payroll-kpis">{[['Monthly gross','monthly_gross'],['Configured deductions','monthly_deductions'],['Employer contributions','monthly_employer_contributions'],['Estimated monthly net','estimated_monthly_net'],['Annual configured CTC','annual_configured_ctc']].map(([label,key])=><div key={key}><dt>{label}</dt><dd><strong>{cash(preview[key])}</strong></dd></div>)}</dl>;
}
function localPreview(lines,components){
  const sums={Earning:0n,Deduction:0n,EmployerContribution:0n};
  const ids=new Set();
  for(const line of lines){
    const c=components.find(x=>String(x.id)===line.component_id);
    if(!c||ids.has(c.id)||!/^\d{1,10}(\.\d{1,2})?$/.test(line.amount))return null;
    ids.add(c.id);
    const [whole,fraction='']=line.amount.split('.');
    sums[c.kind]+=BigInt(whole)*100n+BigInt(fraction.padEnd(2,'0'));
  }
  const g=sums.Earning,d=sums.Deduction,e=sums.EmployerContribution;
  if(g<=0n||d>g)return null;
  const fmt=n=>(n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0');
  return {monthly_gross:fmt(g),monthly_deductions:fmt(d),monthly_employer_contributions:fmt(e),estimated_monthly_net:fmt(g-d),annual_configured_ctc:fmt((g+e)*12n)};
}

export function CompensationPanel({canManage}){
  const [components,setComponents]=useState([]);
  const [structures,setStructures]=useState([]);
  const [employees,setEmployees]=useState([]);
  const [history,setHistory]=useState([]);
  const [employee,setEmployee]=useState('');
  const [assignment,setAssignment]=useState('');
  const [effective,setEffective]=useState('');
  const [code,setCode]=useState('');
  const [name,setName]=useState('');
  const [kind,setKind]=useState('Earning');
  const [structureCode,setStructureCode]=useState('');
  const [structureName,setStructureName]=useState('');
  const [version,setVersion]=useState(0);
  const [lines,setLines]=useState([emptyLine()]);
  const [selected,setSelected]=useState('');
  const [loading,setLoading]=useState(true);
  const [historyLoading,setHistoryLoading]=useState(false);
  const [saving,setSaving]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const [denied,setDenied]=useState(false);
  function fail(e){if(e.status===401||e.status===403){setDenied(true);setComponents([]);setStructures([]);setEmployees([]);setHistory([]);setLines([emptyLine()]);}setError(e.message||'Compensation request failed.');}
  useEffect(()=>{
    const controller=new AbortController();
    async function load(){
      setLoading(true);setError('');
      try{
        const [c,s,e]=await Promise.all(['/components','/structures','/employees'].map(path=>apiRequest(base+path,{signal:controller.signal})));
        if(!controller.signal.aborted){setComponents(c);setStructures(s);setEmployees(e);}
      }catch(e){if(!controller.signal.aborted){setComponents([]);setStructures([]);setEmployees([]);setHistory([]);if(e.status===401||e.status===403)setDenied(true);setError(e.message);}}
      finally{if(!controller.signal.aborted)setLoading(false);}
    }
    load();return ()=>controller.abort();
  },[revision]);
  useEffect(()=>{
    const controller=new AbortController();
    setHistory([]);setHistoryLoading(Boolean(employee));
    if(employee&&!denied)apiRequest(base+'/employees/'+employee+'/history',{signal:controller.signal}).then(rows=>{if(!controller.signal.aborted)setHistory(rows);}).catch(e=>{if(!controller.signal.aborted){setError(e.message);if(e.status===401||e.status===403)setDenied(true);}}).finally(()=>{if(!controller.signal.aborted)setHistoryLoading(false);});
    return ()=>controller.abort();
  },[employee,revision,denied]);
  async function mutate(path,body,message,reset){
    setSaving(true);setError('');setNotice('');
    try{await apiRequest(base+path,{method:'POST',body});reset?.();setNotice(message);setRevision(v=>v+1);}
    catch(e){fail(e);}
    finally{setSaving(false);}
  }
  function loadVersion(id){
    setSelected(id);
    const s=structures.find(x=>String(x.id)===id);
    if(s){setStructureCode(s.code);setStructureName(s.name);setVersion(Math.max(...structures.filter(x=>x.code===s.code).map(x=>x.version)));setLines(s.lines.map(l=>({component_id:String(l.component_id),amount:l.amount})));}
  }
  const preview=localPreview(lines,components);
  const selectedStructure=structures.find(s=>String(s.id)===selected);
  if(denied)return <section className="surface-card payroll-panel"><h2>Compensation access restricted</h2><p role="alert">Authorization changed. Refresh the payroll workspace to request access again.</p></section>;
  return <section className="surface-card payroll-panel compensation-panel">
    <div className="payroll-heading"><h2>Salary structures &amp; compensation</h2><button type="button" className="btn btn-secondary" disabled={loading||saving} onClick={()=>setRevision(v=>v+1)}>Refresh compensation</button></div>
    <p>Fixed monthly INR configuration. Estimates exclude unconfigured taxes, statutory rules and payroll adjustments.</p>
    {loading&&<p role="status">Loading compensation…</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {!loading&&<>
      <h3>Salary components</h3>
      {canManage&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate('/components',{code,name,kind},'Salary component created.',()=>{setCode('');setName('');});}}>
        <label>Component code<input className="form-input" required maxLength={40} pattern="[A-Z][A-Z0-9_]*" value={code} onChange={e=>setCode(e.target.value.toUpperCase())}/></label>
        <label>Component name<input className="form-input" required maxLength={100} value={name} onChange={e=>setName(e.target.value)}/></label>
        <label>Component kind<select aria-label="Component kind" className="form-select" value={kind} onChange={e=>setKind(e.target.value)}><option>Earning</option><option>Deduction</option><option>EmployerContribution</option></select></label>
        <button className="btn btn-primary" disabled={saving}>Create component</button>
      </form>}
      {components.length===0?<p>No salary components configured.</p>:<ul className="payroll-list">{components.map(c=><li key={c.id}><div><strong>{c.name}</strong><small>{c.code} · {c.kind}</small></div></li>)}</ul>}
      <h3>Salary structure versions</h3>
      <label>Inspect structure version<select aria-label="Inspect structure version" className="form-select" value={selected} onChange={e=>loadVersion(e.target.value)}><option value="">Select version</option>{structures.map(s=><option key={s.id} value={s.id}>{s.name} ({s.code} · v{s.version})</option>)}</select></label>
      {selectedStructure&&<><ul className="payroll-list">{selectedStructure.lines.map(l=><li key={l.component_id}>{l.name}<strong>{cash(l.amount)}</strong></li>)}</ul><Preview preview={selectedStructure.preview}/></>}
      {canManage&&<form className="compensation-builder" onSubmit={e=>{e.preventDefault();mutate('/structures',{code:structureCode,name:structureName,expected_version:version,lines:lines.map(l=>({component_id:Number(l.component_id),amount:l.amount}))},'Salary structure published.',()=>{setStructureCode('');setStructureName('');setVersion(0);setLines([emptyLine()]);setSelected('');});}}>
        <h3>Publish salary structure</h3>
        <div className="payroll-form"><label>Structure code<input className="form-input" required maxLength={40} pattern="[A-Z][A-Z0-9_]*" value={structureCode} onChange={e=>{setStructureCode(e.target.value.toUpperCase());setVersion(Math.max(0,...structures.filter(s=>s.code===e.target.value.toUpperCase()).map(s=>s.version)));}}/></label>
        <label>Structure name<input className="form-input" required maxLength={100} value={structureName} onChange={e=>setStructureName(e.target.value)}/></label></div>
        <p>Publishing version {version+1}. Previous versions remain unchanged.</p>
        {lines.map((line,i)=><div className="payroll-form" key={i}><label>Salary component {i+1}<select aria-label={"Salary component "+(i+1)} className="form-select" required value={line.component_id} onChange={e=>setLines(old=>old.map((l,j)=>j===i?{...l,component_id:e.target.value}:l))}><option value="">Select component</option>{components.map(c=><option key={c.id} value={c.id}>{c.name} ({c.kind})</option>)}</select></label><label>Monthly amount {i+1}<input className="form-input" inputMode="decimal" required pattern="[0-9]{1,10}(\.[0-9]{1,2})?" value={line.amount} onChange={e=>setLines(old=>old.map((l,j)=>j===i?{...l,amount:e.target.value}:l))}/></label><button className="btn btn-secondary" type="button" disabled={saving||lines.length===1} onClick={()=>setLines(old=>old.filter((_,j)=>j!==i))}>Remove line {i+1}</button></div>)}
        <button className="btn btn-secondary" type="button" disabled={saving||lines.length>=100} onClick={()=>setLines(old=>[...old,emptyLine()])}>Add salary line</button>
        {preview?<Preview preview={preview}/>:<p>Enter unique components and valid amounts with positive gross and nonnegative estimated net.</p>}
        <button className="btn btn-primary" disabled={saving||!preview}>Publish structure</button>
      </form>}
      <h3>Employee compensation &amp; revision history</h3>
      <label>Employee<select aria-label="Employee" className="form-select" value={employee} onChange={e=>{setEmployee(e.target.value);setHistory([]);}}><option value="">Select employee</option>{employees.map(e=><option key={e.id} value={e.id}>{e.name} ({e.employee_id})</option>)}</select></label>
      {employee&&canManage&&<form className="payroll-form" onSubmit={e=>{e.preventDefault();mutate('/employees/'+employee+'/history',{structure_id:Number(assignment),effective_from:effective},'Compensation revision recorded.');}}><label>Assignment structure<select aria-label="Assignment structure" className="form-select" required value={assignment} onChange={e=>setAssignment(e.target.value)}><option value="">Select structure</option>{structures.map(s=><option key={s.id} value={s.id}>{s.name} v{s.version}</option>)}</select></label><label>Effective from<input className="form-input" type="date" required value={effective} onChange={e=>setEffective(e.target.value)}/></label><button className="btn btn-primary" disabled={saving}>Assign compensation</button></form>}
      {historyLoading&&<p role="status">Loading revision history…</p>}
      {employee&&!historyLoading&&(history.length===0?<p>No compensation revisions recorded.</p>:history.map(h=><article className="payroll-revision" key={h.id}><h4>{h.structure.name} · v{h.structure.version}</h4><p>Effective {h.effective_from} · {h.effective_until_exclusive?'Until '+h.effective_until_exclusive+' (exclusive)':'No subsequent revision'}</p><Preview preview={h.structure.preview}/></article>))}
    </>}
  </section>;
}
