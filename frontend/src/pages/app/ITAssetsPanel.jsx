import {useEffect,useRef,useState} from 'react';
import {apiRequest} from '../../lib/api';
const base='/hcm-core/v1/assets';
const categories=['Laptop','Desktop','Monitor','Mobile','Accessory','Other'];
const empty=()=>({tag:'',name:'',category:'Laptop',serial_number:''});
const day=value=>value?String(value).slice(0,10):'—';
const today=()=>new Date().toISOString().slice(0,10);
const envelope=data=>data?.schema_version==='1.0'&&Array.isArray(data.items);
const pager=(page,more,busy,onChange)=><div className="hr-ops-actions"><button className="btn btn-secondary" type="button" disabled={busy||!page} onClick={()=>onChange(page-1)}>Previous page</button><span>Page {page+1}</span><button className="btn btn-secondary" type="button" disabled={busy||!more} onClick={()=>onChange(page+1)}>Next page</button></div>;
function Category({value,onChange}){return <select className="form-select" value={value} onChange={e=>onChange(e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select>;}

function AssetDetails({asset,mutate}){
  const [query,setQuery]=useState(''),[people,setPeople]=useState(null),[employee,setEmployee]=useState(''),[due,setDue]=useState(''),[handover,setHandover]=useState(false);
  const [condition,setCondition]=useState('Good'),[returned,setReturned]=useState(false),[state,setState]=useState(''),[retire,setRetire]=useState(false);
  const [edit,setEdit]=useState(false),[details,setDetails]=useState({name:asset.name,category:asset.category,serial_number:asset.serial_number||''});
  const [history,setHistory]=useState(null),[historyPage,setHistoryPage]=useState(0),[busy,setBusy]=useState(false),[error,setError]=useState('');
  const pending=useRef(null);
  useEffect(()=>()=>pending.current?.abort(),[]);
  const root='/inventory/'+asset.id;
  function update(path,method,body,message){return mutate(root+path,method,{expected_version:asset.version,...body},message);}
  function changeQuery(value){pending.current?.abort();pending.current=null;setBusy(false);setQuery(value);setPeople(null);setEmployee('');setHandover(false);setError('');}
  async function read(path,onData){
    if(pending.current)return;
    const ctl=new AbortController();pending.current=ctl;setBusy(true);setError('');
    try{const result=await apiRequest(base+path,{signal:ctl.signal});if(ctl.signal.aborted)return;if(!envelope(result))throw Error('Asset information unavailable');onData(result);}
    catch(e){if(!ctl.signal.aborted)setError(e.message||'Asset information unavailable');}
    finally{if(pending.current===ctl){pending.current=null;setBusy(false);}}
  }
  function search(event){event.preventDefault();setPeople(null);setEmployee('');setHandover(false);read('/eligible?'+new URLSearchParams({query:query.trim()}),setPeople);}
  function events(next){setHistory(null);read(root+'/events?limit=25&offset='+next*25,r=>{setHistory(r);setHistoryPage(next);});}
  const canAssign=people?.items.some(e=>String(e.id)===employee)&&handover;
  return <section className="surface-card hr-ops-panel" aria-label="Asset details">
    <h2>{asset.tag} · {asset.name}</h2><p>{asset.category} · {asset.status} · Version {asset.version}</p>
    {asset.serial_number&&<p>Serial number: {asset.serial_number}</p>}{error&&<p role="alert">{error}</p>}
    {!asset.integrity_ok&&<p role="alert">Asset custody integrity requires review. Changes are blocked.</p>}
    {asset.integrity_ok&&asset.status==='Available'&&<>
      <h3>Issue asset</h3>
      <form className="hr-ops-form" onSubmit={search}><label>Find employee name or code<input className="form-input" value={query} maxLength={100} onChange={e=>changeQuery(e.target.value)}/></label><button className="btn btn-secondary" disabled={busy||query.trim().length<2}>Search employees</button></form>
      {people&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(canAssign)update('/assign','POST',{employee_id:Number(employee),expected_return_date:due||null,confirmed:true},'Asset custody recorded.');}}>
        {!people.items.length&&<p>No eligible employees found.</p>}{people.has_more&&<p>Refine the search to see additional matches.</p>}
        <label>Custody employee<select className="form-select" required value={employee} onChange={e=>{setEmployee(e.target.value);setHandover(false);}}><option value="">Select employee</option>{people.items.map(e=><option key={e.id} value={e.id}>{e.name} · {e.employee_code}</option>)}</select></label>
        <label>Expected return date (optional)<input className="form-input" type="date" min={today()} value={due} onChange={e=>setDue(e.target.value)}/></label>
        <label className="hcm-asset-check"><input type="checkbox" checked={handover} onChange={e=>setHandover(e.target.checked)}/> I confirm physical handover to the selected employee.</label>
        <button className="btn btn-primary" disabled={busy||!canAssign}>Confirm asset assignment</button>
      </form>}
    </>}
    {asset.custody&&<><h3>Current custody</h3><p>{asset.custody.employee_name||'Employee #'+asset.custody.employee_id} · Issued {day(asset.custody.issued_at)}</p>
      <p>Receipt: {asset.custody.acknowledged_at?'Acknowledged':'Pending'}{asset.custody.expected_return_date?' · Return due '+asset.custody.expected_return_date:''}{asset.custody.overdue?' · Overdue':''}</p>
      {asset.integrity_ok&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(returned)update('/return','POST',{custody_id:asset.custody.id,condition,confirmed:true},'Asset return recorded.');}}>
        <label>Return condition<select className="form-select" value={condition} onChange={e=>setCondition(e.target.value)}>{['Good','Damaged','Missing parts'].map(c=><option key={c}>{c}</option>)}</select></label>
        <label className="hcm-asset-check"><input type="checkbox" checked={returned} onChange={e=>setReturned(e.target.checked)}/> I confirm the asset has physically returned.</label>
        <button className="btn btn-primary" disabled={busy||!returned}>Record asset return</button></form>}
    </>}
    {asset.integrity_ok&&['Available','Maintenance'].includes(asset.status)&&<>
      <form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(state&&(state!=='Retired'||retire))update('/state','POST',{status:state},'Asset state recorded.');}}>
        <h3>Asset state</h3><label>New asset state<select className="form-select" value={state} onChange={e=>{setState(e.target.value);setRetire(false);}}><option value="">Select state</option>{['Available','Maintenance','Retired'].filter(x=>x!==asset.status).map(s=><option key={s}>{s}</option>)}</select></label>
        {state==='Retired'&&<label className="hcm-asset-check"><input type="checkbox" checked={retire} onChange={e=>setRetire(e.target.checked)}/> Retire permanently; keep the history.</label>}
        <button className="btn btn-secondary" disabled={busy||!state||(state==='Retired'&&!retire)}>Apply asset state</button>
      </form>
      <button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>setEdit(v=>!v)}>{edit?'Close correction':'Correct asset details'}</button>
      {edit&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();update('','PATCH',{...details,serial_number:details.serial_number.trim()||null},'Asset details corrected.');}}>
        <label>Corrected asset name<input className="form-input" required maxLength={150} value={details.name} onChange={e=>setDetails({...details,name:e.target.value})}/></label>
        <label>Corrected category<Category value={details.category} onChange={category=>setDetails({...details,category})}/></label>
        <label>Corrected serial number<input className="form-input" value={details.serial_number} maxLength={100} onChange={e=>setDetails({...details,serial_number:e.target.value})}/></label>
        <button className="btn btn-primary" disabled={busy}>Save corrected asset</button></form>}
    </>}
    <section className="hr-ops-comment" aria-label="Asset history"><h3>Asset history</h3><button className="btn btn-secondary" type="button" disabled={busy} onClick={()=>events(0)}>View asset history</button>
      {history&&<>{history.items.map(e=><p key={e.version}>Version {e.version} · {e.action.replaceAll('_',' ')} · {day(e.occurred_at)}</p>)}{pager(historyPage,history.has_more,busy,events)}</>}
    </section>
  </section>;
}

function MyAsset({item,saving,mutate}){
  const [confirmed,setConfirmed]=useState(false);
  return <article className="hr-ops-comment"><h3>{item.asset_tag} · {item.asset_name}</h3><p>{item.category} · Issued {day(item.issued_at)}</p>
    {item.returned_at?<p>Returned {day(item.returned_at)} · {item.returned_condition}</p>:<p>{item.acknowledged_at?'Receipt acknowledged':'Receipt pending'}{item.expected_return_date?' · Return due '+item.expected_return_date:''}{item.overdue?' · Overdue':''}</p>}
    {!item.returned_at&&!item.acknowledged_at&&Number.isInteger(item.asset_version)&&<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(confirmed)mutate('/assignments/'+item.id+'/acknowledge','POST',{expected_version:item.asset_version,confirmed:true},'Asset receipt acknowledged.');}}>
      <label className="hcm-asset-check"><input type="checkbox" checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> I confirm I received this asset.</label><button className="btn btn-primary" disabled={saving||!confirmed}>Acknowledge asset receipt</button></form>}
  </article>;
}

export function ITAssetsPanel(){
  const [tab,setTab]=useState('inventory'),[page,setPage]=useState(0),[status,setStatus]=useState(''),[tagInput,setTagInput]=useState(''),[tag,setTag]=useState(''),[employeeInput,setEmployeeInput]=useState(''),[employeeFilter,setEmployeeFilter]=useState('');
  const [revision,setRevision]=useState(0),[result,setResult]=useState(null),[selected,setSelected]=useState(null),[form,setForm]=useState(empty);
  const [saving,setSaving]=useState(false),[notice,setNotice]=useState(''),[error,setError]=useState('');
  const locked=useRef(false);
  const key=JSON.stringify([tab,page,status,tag,employeeFilter,revision]);
  const data=result?.key===key?result.data:null;
  useEffect(()=>{
    const ctl=new AbortController(),signal=ctl.signal;
    async function load(){
      try{
        const access=await apiRequest(base+'/access',{signal});
        if(access?.schema_version!=='1.0'||typeof access.can_manage!=='boolean'||typeof access.can_read_own!=='boolean')throw Error('Asset access could not be verified.');
        const mode=access.can_manage&&tab==='inventory'?'inventory':access.can_read_own?'mine':access.can_manage?'inventory':null;
        const params=new URLSearchParams({limit:'25',offset:String(page*25)});
        if(mode==='inventory'&&status)params.set('status',status);
        if(mode==='inventory'&&tag)params.set('tag',tag);
        if(mode==='inventory'&&employeeFilter)params.set('employee_id',employeeFilter);
        const rows=mode?await apiRequest(base+'/'+mode+'?'+params,{signal}):{schema_version:'1.0',items:[],has_more:false};
        if(!envelope(rows))throw Error('Asset records unavailable');
        if(!signal.aborted)setResult({key,data:{access,mode,...rows}});
      }catch(e){if(!signal.aborted)setResult({key,error:e.message||'Asset records unavailable'});}
    }
    load();return()=>ctl.abort();
  },[key,tab,page,status,tag,employeeFilter]);
  async function mutate(path,method,body,message){
    if(locked.current)return;
    locked.current=true;setSaving(true);setNotice('');setError('');
    try{const res=await apiRequest(base+path,{method,body});
      if(path.startsWith('/assignments/')){if(res?.schema_version!=='1.0'||!Number.isInteger(res.custody_id)||!res.acknowledged_at)throw Error('Receipt response unavailable. Refresh assets.');}
      else if(!Number.isInteger(res?.id)||!Number.isInteger(res?.version)||res.integrity_ok!==true)throw Error('Asset response unavailable. Refresh assets.');
      if(path==='/inventory'&&method==='POST'){if(!Number.isInteger(res?.id))throw Error('Asset response unavailable. Refresh the inventory.');setForm(empty());setSelected(res.id);setPage(0);setStatus('');setTag('');setTagInput('');setEmployeeFilter('');setEmployeeInput('');}
      setNotice(message);
    }catch(e){setError(e.message||'Asset operation failed.');}
    finally{locked.current=false;setSaving(false);setRevision(v=>v+1);}
  }
  const asset=data?.mode==='inventory'?data.items.find(item=>item.id===selected):null;
  return <section className="hr-ops-exit hcm-assets" aria-label="IT asset workspace">
    <section className="surface-card hr-ops-panel"><h2>IT Assets</h2><p>Inventory, accountable custody, receipt and physical return records. No device control or access provisioning.</p>
      <button className="btn btn-secondary" disabled={saving} onClick={()=>setRevision(v=>v+1)}>Refresh assets</button>{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
      {result?.key!==key?<p role="status">Loading assets…</p>:result.error?<p role="alert">{result.error}</p>:data&&<>
        <div className="hr-ops-actions">{data.access.can_manage&&<button className="btn btn-secondary" aria-pressed={data.mode==='inventory'} disabled={saving} onClick={()=>{setTab('inventory');setPage(0);setSelected(null);}}>Inventory</button>}
          {data.access.can_read_own&&<button className="btn btn-secondary" aria-pressed={data.mode==='mine'} disabled={saving} onClick={()=>{setTab('mine');setPage(0);setSelected(null);}}>My assets</button>}</div>
        {!data.mode&&<p>No authorized asset access. Contact HR for your active employee link.</p>}
        {data.mode==='inventory'&&<><form className="hr-ops-form" onSubmit={e=>{e.preventDefault();setTag(tagInput.trim());setEmployeeFilter(employeeInput);setPage(0);setSelected(null);}}>
          <label>Asset status<select className="form-select" value={status} onChange={e=>{setStatus(e.target.value);setPage(0);setSelected(null);}}><option value="">All statuses</option>{['Available','Assigned','Maintenance','Retired'].map(x=><option key={x}>{x}</option>)}</select></label>
          <label>Exact asset tag<input className="form-input" maxLength={40} pattern="[A-Z0-9][A-Z0-9_\-]*" value={tagInput} onChange={e=>setTagInput(e.target.value.toUpperCase())}/></label><label>Current custodian employee ID (optional)<input className="form-input" type="number" min={1} step={1} value={employeeInput} onChange={e=>setEmployeeInput(e.target.value)}/></label><button className="btn btn-secondary" disabled={saving}>Find asset</button></form>
        {data.items.map(a=><button className="hr-ops-row" type="button" key={a.id} onClick={()=>setSelected(a.id)} disabled={saving}><span><strong>{a.tag} · {a.name}</strong><small>{a.category}</small></span><span>{a.status}</span></button>)}</>}
        {data.mode==='mine'&&data.items.map(item=><MyAsset key={item.id+':'+item.asset_version} item={item} saving={saving} mutate={mutate}/>)}
        {data.mode&&!data.items.length&&<p>No asset records on this page.</p>}
        {data.mode&&pager(page,data.has_more,saving,next=>{setPage(next);setSelected(null);})}
      </>}
    </section>
    {asset&&!saving&&<AssetDetails key={asset.id+':'+asset.version} asset={asset} mutate={mutate}/>}
    {data?.mode==='inventory'&&<section className="surface-card hr-ops-panel" aria-label="Register asset"><h2>Register asset</h2>
      <form className="hr-ops-form" onSubmit={e=>{e.preventDefault();mutate('/inventory','POST',{...form,serial_number:form.serial_number.trim()||null},'Asset registered.');}}>
        <label>Asset tag<input className="form-input" required maxLength={40} pattern="[A-Z0-9][A-Z0-9_\-]*" value={form.tag} onChange={e=>setForm({...form,tag:e.target.value.toUpperCase()})}/></label>
        <label>Asset name<input className="form-input" required maxLength={150} value={form.name} onChange={e=>setForm({...form,name:e.target.value})}/></label>
        <label>Asset category<Category value={form.category} onChange={category=>setForm({...form,category})}/></label>
        <label>Serial number (optional)<input className="form-input" maxLength={100} value={form.serial_number} onChange={e=>setForm({...form,serial_number:e.target.value})}/></label>
        <button className="btn btn-primary" disabled={saving}>Register asset</button></form>
    </section>}
  </section>;
}
