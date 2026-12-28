import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import '../../styles/hr-operations.css';

const BASE = '/attendance-leave';
const PAGE = 50;
const today = () => new Date().toISOString().slice(0, 10);
const utc = value => value ? new Date(value).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : '—';
const minutes = value => value == null ? '—' : Math.floor(value / 60) + 'h ' + value % 60 + 'm';
const query = (path, params) => BASE + path + '?' + new URLSearchParams(params).toString();

function Pagination({label, offset, length, disabled, onChange, size=PAGE, hasMore}) {
  return <div className="hr-ops-actions" aria-label={label + ' pagination'}>
    <button type="button" className="btn btn-secondary" disabled={disabled || offset===0} onClick={()=>onChange(Math.max(0,offset-size))}>Previous {label}</button>
    <span>Page {Math.floor(offset/size)+1}</span>
    <button type="button" className="btn btn-secondary" disabled={disabled || !(hasMore??length>=size)} onClick={()=>onChange(offset+size)}>Next {label}</button>
  </div>;
}

function Panel({title, children}) {
  return <section className="surface-card hr-ops-panel" aria-label={title}><h2>{title}</h2>{children}</section>;
}

function Workspace({role}) {
  const [tab,setTab]=useState('Attendance');
  const [revision,setRevision]=useState(0);
  const [attendanceOffset,setAttendanceOffset]=useState(0);
  const [attendanceStatus,setAttendanceStatus]=useState('');
  const [requestOffset,setRequestOffset]=useState(0);
  const [balanceOffset,setBalanceOffset]=useState(0);
  const [directoryOffset,setDirectoryOffset]=useState(0);
  const [year,setYear]=useState(String(new Date().getUTCFullYear()));
  const [range,setRange]=useState(()=>({start:today().slice(0,8)+'01',end:today()}));
  const [leaveStatus,setLeaveStatus]=useState('');
  const [result,setResult]=useState(null);
  const [saving,setSaving]=useState(false);
  const mutationInFlight=useRef(false);
  const [notice,setNotice]=useState('');
  const [mutationError,setMutationError]=useState('');
  const [leave,setLeave]=useState({leave_type_id:'',start_date:today(),end_date:today()});
  const [preview,setPreview]=useState(null);
  const [type,setType]=useState({code:'',label:''});
  const [allocation,setAllocation]=useState({employee_id:'',leave_type_id:'',year:String(new Date().getUTCFullYear()),allocated_days:''});
  const [reporting,setReporting]=useState({employee_id:'',manager_user_id:''});
  const key=JSON.stringify([revision,attendanceOffset,attendanceStatus,requestOffset,balanceOffset,directoryOffset,year,leaveStatus,role,range.start,range.end]);
  const ready=result?.key===key;
  const data=ready?result.data:null;
  useEffect(()=>{
    const controller=new AbortController();
    const signal=controller.signal;
    const get=(path)=>apiRequest(path,{signal});
    async function load(){
      try {
        const access=await get(BASE+'/access');
        if(access?.role!==role)throw Error('Unable to verify attendance access.');
        const own=access.own_employee_id;
        const hr=access.configure===true&&role==='hr';
        const [summary,attendance,requests,types,balances,personal,directory,managers]=await Promise.all([
          get(query('/summary',range)),
          get(query('/attendance',{limit:PAGE+1,offset:attendanceOffset,...range,...(attendanceStatus?{status:attendanceStatus}:{})})),
          get(query('/requests',{limit:PAGE,offset:requestOffset,...(leaveStatus?{status:leaveStatus}:{})})),
          get(BASE+'/leave-types'),
          get(query('/allocations',{limit:PAGE,offset:balanceOffset,year})),
          own!=null?get(query('/attendance',{limit:1,employee_id:own})):Promise.resolve([]),
          (hr||role==='manager')?get(query('/directory',{limit:100,offset:directoryOffset})):Promise.resolve([]),
          hr?get(BASE+'/managers'):Promise.resolve([]),
        ]);
        if(!summary||![attendance,requests,types,balances,personal,directory,managers].every(Array.isArray))throw Error('Attendance data unavailable.');
        if(!signal.aborted)setResult({key,data:{access,summary,attendance,requests,types,balances,personal,directory,managers}});
      }catch(e){if(!signal.aborted)setResult({key,error:e.message||'Unable to load attendance and leave.'});}
    }
    load();return()=>controller.abort();
  },[key,revision,attendanceOffset,attendanceStatus,requestOffset,balanceOffset,directoryOffset,year,leaveStatus,role,range]);
  const refresh=()=>setRevision(v=>v+1);
  async function mutate(path,method,body,message,onDone){
    if(mutationInFlight.current)return;
    mutationInFlight.current=true;setSaving(true);setNotice('');setMutationError('');
    try {
      await apiRequest(BASE+path,{method,...(body===undefined?{}:{body})});
      onDone?.();setNotice(message);refresh();
    }catch(e){setMutationError(e.message||'Operation failed.');refresh();}
    finally{mutationInFlight.current=false;setSaving(false);}
  }
  const own=data?.access.own_employee_id;
  const hr=role==='hr'&&data?.access.configure===true;
  const isReviewer=data?.access.team_review===true;
  const disabled=saving||!ready;
  const ownRecord=data?.personal[0];
  const openRecord=ownRecord?.status==='Checked In';
  const canCheckIn=!openRecord&&ownRecord?.work_date!==today();
  const employeeName=id=>id===own?'You':data?.directory.find(e=>e.id===id)?.full_name||'Employee record '+id;
  const typeName=id=>data?.types.find(t=>t.id===id)?.label||'Leave type '+id;
  const scopeLabel={all:'All employee records',assigned_and_own:'Your record and explicitly assigned reports',own:'Your linked employee record',aggregate:'Organization totals; personal records only'};
  const selectEmployee=(value,onChange)=><select required className="form-select" value={value} onChange={e=>onChange(e.target.value)}><option value="">Select employee</option>{data?.directory.map(e=><option key={e.id} value={e.id}>{e.full_name} · {e.employee_id}</option>)}</select>;
  const activeTypes=data?.types.filter(t=>t.active)??[];
  const validLeaveType=activeTypes.some(t=>String(t.id)===leave.leave_type_id);
  const validLeaveDates=Boolean(leave.start_date&&leave.end_date&&leave.start_date>=today()&&leave.end_date>=leave.start_date&&leave.start_date.slice(0,4)===leave.end_date.slice(0,4)&&Number(leave.start_date.slice(0,4))<=2100);
  const previewKey=tab==='Leave requests'&&own!=null&&validLeaveType&&validLeaveDates?JSON.stringify([own,revision,leave.leave_type_id,leave.start_date,leave.end_date]):'';
  useEffect(()=>{
    if(!previewKey)return;
    const controller=new AbortController();
    apiRequest(query('/requests/preview',{leave_type_id:leave.leave_type_id,start_date:leave.start_date,end_date:leave.end_date}),{signal:controller.signal})
      .then(value=>{if(!controller.signal.aborted)setPreview({key:previewKey,value});})
      .catch(()=>{if(!controller.signal.aborted)setPreview({key:previewKey,error:true});});
    return ()=>controller.abort();
  },[previewKey,leave.leave_type_id,leave.start_date,leave.end_date]);
  const currentPreview=preview?.key===previewKey?preview:null;
  const selectType=(value,onChange,accessibleName)=><select required disabled={!activeTypes.length} aria-label={accessibleName} className="form-select" value={value} onChange={e=>onChange(e.target.value)}><option value="">{activeTypes.length?'Select leave type':'No leave types configured'}</option>{activeTypes.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select>;
  const decision=(row,status)=>{
    if(!window.confirm(status==='Cancelled'?'Cancel this pending leave request?':status==='Approved'?'Approve this leave request?':'Reject this leave request?'))return;
    mutate('/requests/'+row.id,'PATCH',{status,expected_version:row.version},'Leave request updated.');
  };

  return <div className="hr-ops attendance-leave">
    <header className="app-page-header"><div><h1 className="app-page-title">Attendance &amp; Leave</h1><p>Time records, leave balances and human-reviewed approvals.</p></div><button type="button" className="btn btn-secondary" disabled={disabled} onClick={refresh}>Refresh</button></header>
    {notice&&<p role="status">{notice}</p>}
    {mutationError&&<div role="alert" className="app-alert app-alert--error">{mutationError}</div>}
    {!ready?<p role="status">Loading attendance and leave…</p>:result.error?<div role="alert" className="app-alert app-alert--error">{result.error}<div><button type="button" className="btn btn-secondary" onClick={refresh}>Retry</button></div></div>:data&&<>
      <p className="hr-ops-scope">{scopeLabel[data.summary.scope]||'Authorized records'} · {data.summary.start} to {data.summary.end} · UTC</p>
      <form className="hr-ops-filters surface-card hr-ops-panel" aria-label="Report range" onSubmit={e=>{e.preventDefault();const form=e.currentTarget.elements;const next={start:form.reportStart.value,end:form.reportEnd.value};if(next.end<next.start||(Date.parse(next.end)-Date.parse(next.start))/86400000>366){setMutationError('Select a valid range of at most 367 calendar days.');return;}setMutationError('');setRange(next);setAttendanceOffset(0);}}>
        <label>Report from<input required name="reportStart" type="date" className="form-input" defaultValue={range.start}/></label>
        <label>Report to<input required name="reportEnd" type="date" className="form-input" defaultValue={range.end}/></label>
        <button className="btn btn-secondary" disabled={disabled}>Apply report dates</button>
      </form>
      <div className="hr-ops-kpis">{[['Attendance records',data.summary.attendance_records],['Completed records',data.summary.completed_records],['Open clock records',data.summary.open_records],['Pending leave requests',data.summary.leave_requests_by_status?.Pending??0]].map(([label,value])=><div className="app-kpi-card" key={label}><span className="kpi-tile-label">{label}</span><strong className="kpi-tile-value">{value??'—'}</strong></div>)}</div>
      <nav className="hr-ops-actions" aria-label="Attendance and leave sections">{['Attendance','Leave requests','Leave balances',...(hr?['HR setup']:[])].map(item=><button type="button" key={item} className={'btn '+(tab===item?'btn-primary':'btn-secondary')} aria-pressed={tab===item} disabled={saving} onClick={()=>setTab(item)}>{item}</button>)}</nav>
      {tab==='Attendance'&&<>
        {own!=null?<Panel title="My attendance"><div className="hr-ops-row"><span><strong>{openRecord?'Checked in':ownRecord?.work_date===today()?'Completed today':'Not checked in today'}</strong><small>{openRecord?'Started '+utc(ownRecord.check_in_at):'One server-recorded check-in and check-out per UTC date.'}</small></span></div><div className="hr-ops-actions"><button className="btn btn-primary" type="button" disabled={disabled||!canCheckIn} onClick={()=>mutate('/clock/in','POST',undefined,'Checked in successfully.')}>Check in</button><button className="btn btn-secondary" type="button" disabled={disabled||!openRecord} onClick={()=>mutate('/clock/out','POST',undefined,'Checked out successfully.')}>Check out</button></div></Panel>:<Panel title="My attendance"><p>No active linked employee record. Ask HR to link your account for personal attendance and leave.</p></Panel>}
        <Panel title="Daily attendance activity">
          <p>Recorded activity only; no shift, absence rate or holiday assumptions.</p>
          {!data.summary.daily_attendance?.length?<p>No recorded activity in the selected range.</p>:data.summary.daily_attendance.map(day=><article className="hr-ops-row" key={day.date}><span><strong>{day.date}</strong><small>{day.recorded} recorded · {day.completed} completed</small></span><span>{day.open} open</span></article>)}
        </Panel>
        <Panel title="Attendance history">
          <label className="form-group">History status<select aria-label="Attendance history status" className="form-select" value={attendanceStatus} disabled={saving} onChange={e=>{setAttendanceStatus(e.target.value);setAttendanceOffset(0);}}><option value="">All records</option><option value="Checked In">Checked in (open)</option><option value="Completed">Completed</option></select></label>
          {!data.attendance.length?<p>{attendanceStatus?'No matching attendance records in the selected range.':'No attendance records in your scope.'}</p>:data.attendance.slice(0,PAGE).map(row=><article key={row.id} className="hr-ops-row"><span><strong>{employeeName(row.employee_id)} · {row.work_date}</strong><small>In: {utc(row.check_in_at)}</small><small>Out: {utc(row.check_out_at)}</small></span><span className="hr-ops-row-status"><span className="status-pill">{row.status}</span><small>{minutes(row.worked_minutes)}</small></span></article>)}
          <Pagination label="attendance" offset={attendanceOffset} length={Math.min(PAGE,data.attendance.length)} hasMore={data.attendance.length>PAGE} disabled={disabled} onChange={setAttendanceOffset}/>
        </Panel>
      </>}
      {tab==='Leave requests'&&<>
        {own!=null&&<Panel title="Request leave">
          <p>Whole calendar days within one year; pending requests reserve the allocated balance. No entitlement is automatically granted.</p>
          <p>HR must allocate leave for your employee record and selected year before you submit a request. <button type="button" className="btn btn-secondary" onClick={()=>setTab('Leave balances')}>View leave balances</button></p>
          {!activeTypes.length&&<p role="status">No leave types have been configured. Contact HR to create leave types and assign your leave allocation.</p>}
          <form className="hr-ops-form" onSubmit={e=>{e.preventDefault();if(!validLeaveType||!validLeaveDates)return;mutate('/requests','POST',{...leave,leave_type_id:Number(leave.leave_type_id)},'Leave request submitted.',()=>setRequestOffset(0));}}>
            <label>Leave type{selectType(leave.leave_type_id,v=>setLeave(p=>({...p,leave_type_id:v})),'Leave type')}</label>
            <label>Start date<input required className="form-input" type="date" min={today()} value={leave.start_date} onChange={e=>setLeave(p=>({...p,start_date:e.target.value,end_date:!p.end_date||p.end_date<e.target.value||p.end_date.slice(0,4)!==e.target.value.slice(0,4)?e.target.value:p.end_date}))}/></label>
            <label>End date<input required className="form-input" type="date" min={leave.start_date} max={leave.start_date?leave.start_date.slice(0,4)+'-12-31':undefined} value={leave.end_date} onChange={e=>setLeave(p=>({...p,end_date:e.target.value}))}/></label>
            {!validLeaveDates&&<p role="alert">Choose current or future dates in the same calendar year. End date must not precede start date.</p>}
            {previewKey&&<section className="hr-ops-controls" aria-label="Leave request preview"><h3>Leave request preview</h3>{!currentPreview?<p role="status">Checking your recorded leave balance…</p>:currentPreview.error||!Number.isInteger(currentPreview.value?.requested_days)?<p>Balance preview unavailable. The server will validate your request when submitted.</p>:<><p>{currentPreview.value.requested_days} calendar day(s) requested · {currentPreview.value.year}</p>{currentPreview.value.balance?<p>Allocated: {currentPreview.value.balance.allocated_days} · Approved: {currentPreview.value.balance.approved_days} · Reserved: {currentPreview.value.balance.pending_days} · Available: {currentPreview.value.balance.available_days}</p>:<p>No allocation recorded for this leave type and year.</p>}{currentPreview.value.overlap&&<p>Overlaps an existing pending or approved leave request.</p>}{currentPreview.value.balance&&currentPreview.value.balance.available_days<currentPreview.value.requested_days&&<p>Insufficient recorded available days.</p>}{currentPreview.value.can_submit&&<p>Current recorded balance and dates appear eligible for submission.</p>}<small>This is a read-only estimate, not a reservation or approval. Submission rechecks availability and overlap.</small></>}</section>}
            <button className="btn btn-primary" disabled={disabled||!validLeaveType||!validLeaveDates}>Submit leave request</button>
          </form>
        </Panel>}
        <Panel title="Leave request history">
          <label className="hr-ops-form">Filter status<select className="form-select" value={leaveStatus} onChange={e=>{setLeaveStatus(e.target.value);setRequestOffset(0);}}><option value="">All statuses</option>{['Pending','Approved','Rejected','Cancelled'].map(s=><option key={s}>{s}</option>)}</select></label>
          {!data.requests.length?<p>No leave requests in your scope.</p>:data.requests.map(row=><article key={row.id} className="hr-ops-controls"><div className="hr-ops-row"><span><strong>{employeeName(row.employee_id)} · {typeName(row.leave_type_id)}</strong><small>{row.start_date} – {row.end_date} · {row.days} calendar days</small></span><span className="status-pill">{row.status}</span></div>{row.status==='Pending'&&<div className="hr-ops-actions">{row.employee_id===own?<button type="button" className="btn btn-secondary" disabled={disabled} onClick={()=>decision(row,'Cancelled')}>Cancel request</button>:isReviewer&&<><button type="button" className="btn btn-primary" disabled={disabled} onClick={()=>decision(row,'Approved')}>Approve leave</button><button type="button" className="btn btn-secondary" disabled={disabled} onClick={()=>decision(row,'Rejected')}>Reject leave</button></>}</div>}</article>)}
          <Pagination label="requests" offset={requestOffset} length={data.requests.length} disabled={disabled} onChange={setRequestOffset}/>
        </Panel>
      </>}
      {tab==='Leave balances'&&<Panel title="Leave balances"><form className="hr-ops-filters" onSubmit={e=>{e.preventDefault();const value=e.currentTarget.elements.balanceYear.value;setYear(value);setBalanceOffset(0);}}><label>Balance year<input className="form-input" name="balanceYear" type="number" min="2000" max="2100" required defaultValue={year}/></label><button className="btn btn-secondary" disabled={disabled}>View year</button></form><p>Balances are based on HR-configured allocations, approved leave and pending reservations.</p>{!data.balances.length?<p>No leave allocations for this year in your scope.</p>:data.balances.map(row=><article className="hr-ops-controls" key={row.employee_id+'-'+row.leave_type_id+'-'+row.year}><strong>{employeeName(row.employee_id)} · {typeName(row.leave_type_id)}</strong><div className="hr-ops-kpis">{[['Allocated',row.allocated_days],['Approved',row.approved_days],['Reserved',row.pending_days],['Available',row.available_days]].map(([label,value])=><div className="hr-ops-metric" key={label}><small>{label}</small><strong>{value}</strong></div>)}</div></article>)}<Pagination label="balances" offset={balanceOffset} length={data.balances.length} disabled={disabled} onChange={setBalanceOffset}/></Panel>}
      {tab==='HR setup'&&hr&&<>
        <Panel title="Leave types"><p>Create the leave categories approved by your organization's HR policy, then assign annual calendar-day allocations below. No balances are granted automatically.</p>{!activeTypes.length&&<p role="status">No active leave types yet. Create a leave type to enable employee requests.</p>}<form className="hr-ops-form" onSubmit={e=>{e.preventDefault();mutate('/leave-types','POST',type,'Leave type created.',()=>setType({code:'',label:''}));}}><label>Leave code<input className="form-input" required maxLength={32} pattern="[A-Z0-9_]+" placeholder="ANNUAL" value={type.code} onChange={e=>setType(p=>({...p,code:e.target.value.toUpperCase()}))}/></label><label>Leave label<input className="form-input" required maxLength={100} value={type.label} onChange={e=>setType(p=>({...p,label:e.target.value}))}/></label><button className="btn btn-primary" disabled={disabled}>Create leave type</button></form>{data.types.map(t=><div key={t.id} className="hr-ops-row"><strong>{t.label}</strong><span>{t.code} · {t.active?'Active':'Retired'}</span><button type="button" className="btn btn-secondary" disabled={disabled} onClick={()=>{const next=!t.active;if(window.confirm(next?'Reactivate this leave type for new requests and allocations? No balances will be granted automatically.':'Retire this leave type? New requests and allocations will be blocked. Existing balances, requests and historical records remain unchanged.'))mutate('/leave-types/'+t.id,'PATCH',{active:next,expected_active:t.active},next?'Leave type reactivated.':'Leave type retired.');}}>{t.active?'Retire':'Reactivate'} {t.code}</button></div>)}</Panel>
        <Panel title="Employee directory"><p>Select employees for the two setup forms below. No reporting relationship is inferred from names.</p>{data.directory.map(row=><div className="hr-ops-row" key={row.id}><span><strong>{row.full_name}</strong><small>{row.employee_id}</small></span><span>{data.managers.find(m=>m.user_id===row.manager_user_id)?.full_name||(row.manager_user_id?'Assigned manager':'Unassigned')}</span></div>)}<Pagination label="employees" offset={directoryOffset} length={data.directory.length} size={100} disabled={disabled} onChange={v=>{setDirectoryOffset(v);setAllocation(p=>({...p,employee_id:''}));setReporting({employee_id:'',manager_user_id:''});}}/></Panel>
        <Panel title="Configure leave allocation"><form className="hr-ops-form" onSubmit={e=>{e.preventDefault();mutate('/allocations','PUT',Object.fromEntries(Object.entries(allocation).map(([k,v])=>[k,Number(v)])),'Leave allocation saved.');}}><label>Allocation employee{selectEmployee(allocation.employee_id,v=>setAllocation(p=>({...p,employee_id:v})))}</label><label>Allocation leave type{selectType(allocation.leave_type_id,v=>setAllocation(p=>({...p,leave_type_id:v})),'Allocation leave type')}</label><label>Allocation year<input className="form-input" required type="number" min="2000" max="2100" value={allocation.year} onChange={e=>setAllocation(p=>({...p,year:e.target.value}))}/></label><label>Allocated calendar days<input className="form-input" required type="number" min="0" max="366" value={allocation.allocated_days} onChange={e=>setAllocation(p=>({...p,allocated_days:e.target.value}))}/></label><button className="btn btn-primary" disabled={disabled||!activeTypes.some(t=>String(t.id)===allocation.leave_type_id)}>Save allocation</button></form></Panel>
        <Panel title="Reporting links"><form className="hr-ops-form" onSubmit={e=>{e.preventDefault();mutate('/reporting','PUT',{employee_id:Number(reporting.employee_id),manager_user_id:reporting.manager_user_id?Number(reporting.manager_user_id):null},'Reporting link updated.');}}><label>Reporting employee{selectEmployee(reporting.employee_id,v=>setReporting({employee_id:v,manager_user_id:String(data.directory.find(x=>x.id===Number(v))?.manager_user_id||'')}))}</label><label>Assigned manager<select className="form-select" value={reporting.manager_user_id} onChange={e=>setReporting(p=>({...p,manager_user_id:e.target.value}))}><option value="">Unassigned</option>{data.managers.map(m=><option key={m.user_id} value={m.user_id}>{m.full_name}</option>)}</select></label><button className="btn btn-primary" disabled={disabled}>Save reporting link</button></form></Panel>
      </>}
    </>}
  </div>;
}
export function AttendanceLeavePage(){
  const {user}=useAuth();
  return <Workspace key={String(user?.sub??user?.email??'')+'-'+String(user?.role??'')} role={user?.role}/>;
}
