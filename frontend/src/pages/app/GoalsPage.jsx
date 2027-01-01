import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { PerformanceCheckInsPanel } from './PerformanceCheckInsPanel';
import { ReviewEnginePanel } from './ReviewEnginePanel';
import { DEADLINE_FILTERS, goalDeadlineReview, deadlineLabel } from '../../lib/goalDeadlines';
import '../../styles/goals-v7.css';

const GOAL_STATUSES = [
  'Not Started',
  'In Progress',
  'Under Review',
  'Completed',
  'On Hold',
];

const GOAL_PRIORITIES = ['Low', 'Medium', 'High'];

function getStatusPillClass(status) {
  switch (status) {
    case 'Completed':
      return 'status-pill--success';
    case 'In Progress':
      return 'status-pill--info';
    case 'Under Review':
      return 'status-pill--warning';
    case 'On Hold':
      return 'status-pill--danger';
    case 'Not Started':
    default:
      return 'status-pill--neutral';
  }
}

function formatDateValue(value, fallback = '—') {
  if (!value) return fallback;
  return String(value).slice(0, 10);
}

function formatDateTimeValue(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16).replace('T', ' ');
  return d.toLocaleString();
}

function parseHistoryDetails(details) {
  if (!details) return null;
  try {
    const parsed = JSON.parse(details);
    if (parsed && typeof parsed === 'object' && ('previous_status' in parsed || 'new_status' in parsed)) {
      return parsed;
    }
  } catch {
    // Plain text audit details
  }
  return null;
}

function GoalsWorkspace({user}) {
  const role = user?.role || 'employee';
  const isEmployee = role === 'employee';
  const isHrOrAdmin = role === 'hr' || role === 'admin';
  const canCreate = ['admin', 'hr', 'manager'].includes(role);
  const canEditGoal = ['admin', 'hr', 'manager'].includes(role);

  const [storedGoals, setGoals] = useState([]);
  const [loadedFilterKey,setLoadedFilterKey]=useState(null);
  const [deadlineFilter,setDeadlineFilter]=useState('all');
  const [view, setView] = useState('Overview');
  const [storedIntelligence,setIntelligence]=useState(null);
  const [storedAlignment,setAlignment]=useState(null);
  const [insightFilterKey,setInsightFilterKey]=useState(null);
  const [okrForm,setOkrForm]=useState({title:'',cycle:String(new Date().getFullYear()),department:'',parent_id:'',objective_id:'',goal_id:'',metric:'',target:'100',actual:'0'});
  const [okrDraft,setOkrDraft]=useState({});
  const [okrBusy,setOkrBusy]=useState(false);
  const [okrError,setOkrError]=useState('');
  const [archived, setArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [cycle, setCycle] = useState('');
  const [priority, setPriority] = useState('');
  const [drafts, setDrafts] = useState({});
  const [editing, setEditing] = useState(null);
  const [storedSummary, setSummary] = useState(null);
  const [employees, setEmployees] = useState([]);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    employee_id: '',
    title: '',
    description: '',
    category: 'General',
    cycle: String(new Date().getFullYear()),
    due_date: '',
    progress: 0,
    status: 'Not Started',
    priority: 'Medium',
  });
  const [saving, setSaving] = useState(false);

  const [storedSelectedGoal, setSelectedGoal] = useState(null);
  const [draftStatus, setDraftStatus] = useState('Not Started');
  const [statusSaving, setStatusSaving] = useState(false);
  const [modalError, setModalError] = useState('');
  const [goalHistory, setGoalHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const listRequest = useRef(null);
  const insightRequest = useRef(null);
  const historyRequest = useRef(null);
  const filterKey = JSON.stringify([canCreate,selectedEmployeeId,statusFilter,archived,search,cycle,priority]);
  const latestFilter = useRef(filterKey);
  const hasCurrentData=loadedFilterKey===filterKey;
  const goals=hasCurrentData?storedGoals:[];
  const summary=hasCurrentData?storedSummary:null;
  const selectedGoal=hasCurrentData?storedSelectedGoal:null;
  const intelligence=insightFilterKey===filterKey?storedIntelligence:null;
  const alignment=insightFilterKey===filterKey?storedAlignment:null;

  const employeeMap = useMemo(() => {
    const map = new Map();
    for (const emp of employees) {
      map.set(emp.id, emp);
    }
    return map;
  }, [employees]);

  const loadData = useCallback(async () => {
    if(latestFilter.current!==filterKey)return;
    listRequest.current?.abort();
    const controller=new AbortController();
    listRequest.current=controller;
    const {signal}=controller;
    setLoading(true);
    setError('');
    try {
      const goalParams = new URLSearchParams();
      if (statusFilter !== 'All') goalParams.set('status', statusFilter);
      if (canCreate && selectedEmployeeId !== 'All') {
        goalParams.set('employee_id', selectedEmployeeId);
      }

      if (archived) goalParams.set('archived', 'true');
      if (search.trim()) goalParams.set('search', search.trim());
      if (cycle.trim()) goalParams.set('cycle', cycle.trim());
      if (priority) goalParams.set('priority', priority);
      const summaryParams = new URLSearchParams(goalParams);
      if (cycle.trim()) summaryParams.set('cycle', cycle.trim());
      if (canCreate && selectedEmployeeId !== 'All') {
        summaryParams.set('employee_id', selectedEmployeeId);
      }

      const goalQuery = goalParams.toString() ? `?${goalParams.toString()}` : '';
      const summaryQuery = summaryParams.toString() ? `?${summaryParams.toString()}` : '';

      const reqs = [
        apiRequest(`/goals${goalQuery}`,{signal}),
        apiRequest(`/goals/summary${summaryQuery}`,{signal}),
      ];
      if (canCreate) reqs.push(apiRequest('/employees/search',{signal}));

      const [gList, gSum, empList] = await Promise.all(reqs);
      if(signal.aborted||latestFilter.current!==filterKey)return;
      if(!Array.isArray(gList)||!gSum||typeof gSum!=='object'||Array.isArray(gSum)||(canCreate&&!Array.isArray(empList)))throw Error('Unexpected performance goals response.');
      setGoals(gList);
      setDrafts({});
      setSummary(gSum);
      setLoadedFilterKey(filterKey);

      if (empList) {
        setEmployees(empList);
        if (empList.length > 0) {
          setForm((prev) => (prev.employee_id ? prev : { ...prev, employee_id: String(empList[0].id) }));
        }
      }

      setSelectedGoal((prev) => (prev ? gList.find((item) => item.id === prev.id) || null : null));
    } catch (err) {
      if(!signal.aborted&&latestFilter.current===filterKey)setError(err.message || 'Could not load performance goals.');
    } finally {
      if(!signal.aborted&&latestFilter.current===filterKey)setLoading(false);
    }
  }, [canCreate, selectedEmployeeId, statusFilter, archived, search, cycle, priority,filterKey]);

  useEffect(() => {
    latestFilter.current=filterKey;
    setSelectedGoal(null);
    historyRequest.current?.abort();
    loadData();
    return()=>listRequest.current?.abort();
  }, [loadData,filterKey]);

  const loadIntelligence = useCallback(async()=>{
    if(latestFilter.current!==filterKey)return;
    insightRequest.current?.abort();
    const controller=new AbortController();
    insightRequest.current=controller;
    const {signal}=controller;
    const params=new URLSearchParams();
    if(cycle.trim())params.set('cycle',cycle.trim());
    if(search.trim())params.set('search',search.trim());
    if(priority)params.set('priority',priority);
    if(statusFilter!=='All')params.set('status',statusFilter);
    if(canCreate && selectedEmployeeId!=='All')params.set('employee_id',selectedEmployeeId);
    const query=params.toString()?'?'+params.toString():'';
    const alignmentQuery=cycle.trim()?'?cycle='+encodeURIComponent(cycle.trim()):'';
    setOkrError('');
    try {
      const [insights,aligned]=await Promise.all([apiRequest('/goals/intelligence'+query,{signal}),apiRequest('/goals/alignment'+alignmentQuery,{signal})]);
      if(!signal.aborted&&latestFilter.current===filterKey){setIntelligence(insights);setAlignment(aligned);setInsightFilterKey(filterKey);setOkrDraft({});}
    } catch(err){if(!signal.aborted&&latestFilter.current===filterKey){setIntelligence(null);setAlignment(null);setOkrError(err.message || 'Unable to load alignment');}}
  },[cycle,search,priority,statusFilter,canCreate,selectedEmployeeId,filterKey]);
  useEffect(()=>{if(['Overview','Analytics','Alignment'].includes(view)&&!archived)loadIntelligence();return()=>insightRequest.current?.abort();},[view,archived,loadIntelligence]);
  const saveOkr=async(path,body,method='POST')=>{
    setOkrBusy(true);setOkrError('');
    try{await apiRequest('/goals/alignment/'+path,{method,body});await loadIntelligence();}
    catch(err){setOkrError(err.message || 'Unable to save alignment');}
    finally{setOkrBusy(false);}
  };
  const loadGoalHistory = useCallback(
    async (goalId) => {
      if (!isHrOrAdmin) {
        setGoalHistory([]);
        return;
      }
      historyRequest.current?.abort();
      const controller=new AbortController();
      historyRequest.current=controller;
      const {signal}=controller;
      setGoalHistory([]);
      setHistoryLoading(true);
      try {
        const items = await apiRequest(`/goals/${goalId}/history`,{signal});
        if(!signal.aborted)setGoalHistory(items || []);
      } catch {
        if(!signal.aborted)setGoalHistory([]);
      } finally {
        if(!signal.aborted)setHistoryLoading(false);
      }
    },
    [isHrOrAdmin]
  );

  useEffect(()=>()=>historyRequest.current?.abort(),[]);
  const openGoalDetails = async (goal) => {
    setSelectedGoal(goal);
    setDraftStatus(goal.status);
    setModalError('');
    await loadGoalHistory(goal.id);
  };

  const closeGoalDetails = () => {
    historyRequest.current?.abort();
    setHistoryLoading(false);
    setSelectedGoal(null);
    setModalError('');
    setGoalHistory([]);
  };

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!canCreate) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(editing ? `/goals/${editing.id}?expected_updated_at=${encodeURIComponent(editing.updated_at)}` : '/goals', {
        method: editing ? 'PUT' : 'POST',
        body: {
          employee_id: Number(form.employee_id),
          title: form.title,
          description: form.description.trim() || null,
          category: form.category,
          cycle: form.cycle,
          due_date: form.due_date || null,
          progress: Number(form.progress),
          status: form.status,
          priority: form.priority,
        },
      });
      setModalOpen(false);
      setForm((prev) => ({
        ...prev,
        title: '',
        description: '',
        due_date: '',
        progress: 0,
        status: 'Not Started',
      }));
      setNotice(editing ? 'Goal updated.' : 'Goal created.');
      setEditing(null);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not create goal.');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateProgress = async (goal, nextProgress, nextStatus) => {
    if (!canEditGoal || archived) return;
    setError('');
    setNotice('');
    const resolvedStatus = nextProgress === 100 ? 'Completed' : nextStatus;
    try {
      await apiRequest(`/goals/${goal.id}?expected_updated_at=${encodeURIComponent(goal.updated_at)}`, {
        method: 'PUT',
        body: { progress: nextProgress, status: resolvedStatus },
      });
      setNotice(`Updated "${goal.title}".`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not update goal.');
    }
  };

  const handleSaveStatus = async (e) => {
    e.preventDefault();
    if (!isHrOrAdmin || !selectedGoal || archived) return;
    setStatusSaving(true);
    setModalError('');
    setError('');
    setNotice('');
    try {
      const updated = await apiRequest(`/goals/${selectedGoal.id}/status?expected_updated_at=${encodeURIComponent(selectedGoal.updated_at)}`, {
        method: 'PATCH',
        body: { status: draftStatus },
      });
      setGoals((prev) => prev.map((g) => (g.id === updated.id ? updated : g)));
      setSelectedGoal(updated);
      setDraftStatus(updated.status);
      setNotice(`Goal status for "${updated.title}" updated to ${updated.status}.`);
      await Promise.all([loadData(), loadGoalHistory(updated.id)]);
    } catch (err) {
      setModalError(err.message || 'Could not update goal status.');
    } finally {
      setStatusSaving(false);
    }
  };

  const handleDelete = async (goal) => {
    if (!canCreate) return;
    if (!archived && !window.confirm(`Archive goal "${goal.title}"?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/goals/${goal.id}${archived ? '/restore' : ''}`, { method: archived ? 'POST' : 'DELETE' });
      if (selectedGoal?.id === goal.id) {
        closeGoalDetails();
      }
      setNotice(archived ? 'Goal restored.' : 'Goal archived.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not delete goal.');
    }
  };

  const resolveEmployeeLabel = (goal) => {
    if (goal.employee_name) {
      return goal.employee_code ? `${goal.employee_name} (${goal.employee_code})` : goal.employee_name;
    }
    const emp = employeeMap.get(goal.employee_id);
    if (emp) {
      return emp.employee_id ? `${emp.full_name} (${emp.employee_id})` : emp.full_name;
    }
    return `Employee #${goal.employee_id}`;
  };

  const openEdit = (g) => { setEditing(g); setForm({...g, employee_id:String(g.employee_id), description:g.description || '', due_date:formatDateValue(g.due_date, '')}); setModalOpen(true); };
  const openNew = () => { setEditing(null); setForm({employee_id:String(employees[0]?.id || ''),title:'',description:'',category:'General',cycle:String(new Date().getFullYear()),due_date:'',progress:0,status:'Not Started',priority:'Medium'}); setModalOpen(true); };
  const today = new Date().toISOString().slice(0,10);
  const overdue = (g) => g.status !== 'Completed' && g.due_date && String(g.due_date).slice(0,10) < today;
  const inconsistent = (g) => (g.progress > 0 && g.status === 'Not Started') || (g.progress === 100 && g.status !== 'Completed') || (g.status === 'Completed' && g.progress !== 100);
  const dateLabel = (value) => value ? new Date(String(value).slice(0,10)+'T00:00:00Z').toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}) : 'No due date';
  const deadlineReview=useMemo(()=>goalDeadlineReview(goals,new Date(today+'T00:00:00Z')),[goals,today]);
  const dueSoon=deadlineReview.buckets.soon;
  const deadlineRows=deadlineReview.rows.filter(row=>deadlineFilter==='all'||row.state===deadlineFilter);
  const inconsistencies=goals.filter(inconsistent).length;
  return (
    <div className="goals-v7 goals-v71">
      <div className="app-page-header">
        <div>
          <div className="module-header-kicker">Performance</div>
          <h1 className="app-page-title">
            {isEmployee ? 'My Goals' : role === 'manager' ? 'Team Goals' : 'Performance & Goals'}
          </h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            {isEmployee
              ? 'View your assigned performance goals, timelines and current status.'
              : 'Manage employee performance goals, review progress and update goal statuses.'}
          </p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadData} disabled={loading}>
            <RefreshCw size={14} />
            <span>Refresh</span>
          </button>
          {canCreate && employees.length > 0 && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openNew}>
              <Plus size={14} />
              <span>New Goal</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="app-alert app-alert--error" role="alert">
          <AlertCircle size={16} />
          <span>{error}{hasCurrentData?' Showing the last successfully loaded goals for these filters.':''}</span>
        </div>
      )}
      {notice && (
        <div className="app-alert app-alert--success" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {summary && (
        <div className="app-kpi-grid goals-kpis">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Total Goals</div>
            <div className="kpi-tile-value">{summary.total_goals}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">In Progress</div>
            <div className="kpi-tile-value">{summary.in_progress_goals}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Under Review</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-warning)' }}>
              {summary.under_review_goals ?? 0}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Completed</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-success)' }}>
              {summary.completed_goals}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Average Progress</div>
            <div className="kpi-tile-value">{summary.average_progress}%</div>
          </div>
        </div>
      )}

      <div className="goals-tabs" aria-label="Performance views">{['Overview','Goals','Board','Alignment','Check-ins','360 Reviews','Timeline','Analytics'].map(t=><button type="button" key={t} className={`btn btn-sm ${view===t?'btn-primary':'btn-secondary'}`} aria-pressed={view===t} onClick={()=>setView(t)}>{t}</button>)}{canCreate && <button type="button" className="btn btn-secondary btn-sm" onClick={()=>{setArchived(!archived);setSelectedGoal(null);}}>{archived?'Active goals':'Archived goals'}</button>}</div>
      <div className="app-toolbar">
        <input className="form-input" aria-label="Search goals" placeholder="Search goal title" value={search} onChange={e=>setSearch(e.target.value)}/>
        <input className="form-input" aria-label="Filter by cycle" placeholder="Cycle" value={cycle} onChange={e=>setCycle(e.target.value)}/>
        <select className="form-select" aria-label="Filter by priority" value={priority} onChange={e=>setPriority(e.target.value)}><option value="">All priorities</option>{GOAL_PRIORITIES.map(p=><option key={p}>{p}</option>)}</select>
        {canCreate && (
          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 220 }}
            aria-label="Filter by employee"
            value={selectedEmployeeId}
            onChange={(e) => setSelectedEmployeeId(e.target.value)}
          >
            <option value="All">All employees</option>
            {employees.map((emp) => (
              <option key={emp.id} value={String(emp.id)}>
                {emp.full_name} ({emp.employee_id})
              </option>
            ))}
          </select>
        )}

        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 170 }}
          aria-label="Filter by goal status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="All">All statuses</option>
          {GOAL_STATUSES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </div>

      {!loading && hasCurrentData && view==='Overview' && !archived && <div className="goals-insights surface-card"><h2>Deadline intelligence</h2><div className="goals-deadline-stats"><div><strong>{summary?.overdue_goals ?? goals.filter(overdue).length}</strong><span>Overdue goals</span></div><div><strong>{dueSoon}</strong><span>Due within 7 days</span></div><div><strong>{inconsistencies}</strong><span>Records to review</span></div></div><button type="button" className="btn btn-secondary btn-sm" onClick={()=>setView('Timeline')}>Review deadlines</button></div>}
      {!loading && hasCurrentData && view==='Analytics' && <div className="goals-insights surface-card"><h2>Goal progress by status</h2>{GOAL_STATUSES.map(status=>{const list=goals.filter(g=>g.status===status);return <div key={status} className="goals-metric"><span>{status} · {list.length}</span><progress max="100" value={list.length?list.reduce((a,g)=>a+g.progress,0)/list.length:0}/></div>})}<small>Based on the displayed goals; not an employee performance rating.</small></div>}
      {!loading && hasCurrentData && view==='Board' && <div className="goals-board">{GOAL_STATUSES.map(status=><section key={status} className="surface-card"><h3>{status}</h3>{goals.filter(g=>g.status===status).map(g=><button type="button" className="goals-board-card" key={g.id} onClick={()=>openGoalDetails(g)}><strong>{g.title}</strong><small>{resolveEmployeeLabel(g)} · {g.progress}%</small><progress max="100" value={g.progress}/></button>)}</section>)}</div>}
      {!loading && view==='Timeline' && hasCurrentData && <section className="goals-insights surface-card goals-deadline-review" aria-label="Goal deadlines"><h2>Goal deadlines</h2>
        <small>{archived?'Archived':'Authorized'} goals matching the current portfolio filters. Deadline windows use UTC calendar days.</small>
        <div className="goals-deadline-filters" role="group" aria-label="Deadline categories">
          <button type="button" className={'btn '+(deadlineFilter==='all'?'btn-primary':'btn-secondary')} aria-pressed={deadlineFilter==='all'} onClick={()=>setDeadlineFilter('all')}>All goals ({goals.length})</button>
          {DEADLINE_FILTERS.map(([key,label])=><button type="button" key={key} className={'btn '+(deadlineFilter===key?'btn-primary':'btn-secondary')} aria-pressed={deadlineFilter===key} onClick={()=>setDeadlineFilter(key)}>{label} ({deadlineReview.buckets[key]})</button>)}
        </div>
        <p role="status">{deadlineRows.length} of {goals.length} goals shown</p>
        {!deadlineRows.length&&<p>No goals match this deadline category.</p>}
        {deadlineRows.map(row=><div className="goals-deadline-row" key={row.goal.id}><div><button type="button" className="goals-title-link" onClick={()=>openGoalDetails(row.goal)}>{row.goal.title}</button><small>{!isEmployee?resolveEmployeeLabel(row.goal)+' · ':''}{row.goal.priority} priority · {row.goal.status}</small></div><div><strong className={row.state==='overdue'?'goals-overdue':''}>{deadlineLabel(row)}</strong><small>{row.target?dateLabel(row.target):'Target not recorded'} · {row.goal.progress}% progress</small></div></div>)}
      </section>}
      {!archived && ['Overview','Analytics','Alignment'].includes(view) && okrError && <div role="alert" className="app-alert app-alert--error">{okrError}</div>}
      {!archived && ['Overview','Analytics'].includes(view) && intelligence && <section className="goals-insights surface-card"><h2>Department intelligence</h2><small>Authorized active goals matching the current filters. Not employee ratings.</small>{intelligence.departments.map(d=><div className="goals-department" key={d.department}><div><strong>{d.department}</strong><small>{d.completed}/{d.total} completed · {d.overdue} overdue · {d.due_soon} due soon</small></div><div><strong>{d.average_progress}%</strong><progress aria-label={d.department+' average progress'} max="100" value={d.average_progress}/></div></div>)}</section>}
      {!archived && view==='Check-ins' && <PerformanceCheckInsPanel key={cycle} cycle={cycle}/>}
      {!archived && view==='360 Reviews' && <ReviewEnginePanel role={role}/>}
      {!archived && view==='Alignment' && <section className="goals-insights surface-card"><h2>Objective alignment</h2><small>Measured outcomes are independent of manually recorded goal progress.</small>
      {alignment?.objectives.map(o=><div key={o.id} className="surface-card" style={{padding:12,marginLeft:o.parent_id?12:0}}><strong>{o.title}</strong><p>{o.department || 'Company'} · {o.cycle}{o.parent_id?' · Parent: '+(alignment.objectives.find(p=>p.id===o.parent_id)?.title || 'Objective'):''}</p>{alignment.key_results.filter(k=>k.objective_id===o.id).map(k=><div key={k.id} className="goals-metric"><span>{k.goal_title} · {k.metric}</span><progress max={k.target} value={Math.min(k.actual,k.target)}/><span>{k.actual} / {k.target}</span>{canEditGoal && <><input type="number" min="0" max="1000000000" aria-label={'Actual for '+k.metric} className="form-input" value={okrDraft[k.id]??k.actual} onChange={e=>setOkrDraft(p=>({...p,[k.id]:e.target.value}))}/><button disabled={okrBusy} className="btn btn-secondary btn-sm" onClick={()=>saveOkr('key-results/'+k.id,{actual:Number(okrDraft[k.id]??k.actual),expected_updated_at:k.updated_at},'PATCH')}>Save result</button></>}</div>)}</div>)}
      {alignment && !alignment.objectives.length && <p>No aligned objectives in this scope.</p>}
      {isHrOrAdmin && alignment && <><form className="goals-insights" onSubmit={e=>{e.preventDefault();saveOkr('objectives',{title:okrForm.title,cycle:okrForm.cycle,department:okrForm.department||null,parent_id:okrForm.parent_id?Number(okrForm.parent_id):null});}}><h3>Create objective</h3><input required maxLength={200} aria-label="Objective title" placeholder="Objective title" className="form-input" value={okrForm.title} onChange={e=>setOkrForm(p=>({...p,title:e.target.value}))}/><input required aria-label="Objective cycle" className="form-input" value={okrForm.cycle} onChange={e=>setOkrForm(p=>({...p,cycle:e.target.value}))}/><input aria-label="Objective department" placeholder="Department (optional)" className="form-input" value={okrForm.department} onChange={e=>setOkrForm(p=>({...p,department:e.target.value}))}/><select aria-label="Parent objective" className="form-select" value={okrForm.parent_id} onChange={e=>setOkrForm(p=>({...p,parent_id:e.target.value}))}><option value="">Root objective</option>{alignment.objectives.filter(o=>!o.parent_id&&o.cycle===okrForm.cycle).map(o=><option key={o.id} value={o.id}>{o.title}</option>)}</select><button disabled={okrBusy} className="btn btn-primary">Create objective</button></form>
      <form className="goals-insights" onSubmit={e=>{e.preventDefault();saveOkr('key-results',{objective_id:Number(okrForm.objective_id),goal_id:Number(okrForm.goal_id),metric:okrForm.metric,target:Number(okrForm.target),actual:Number(okrForm.actual)});}}><h3>Connect key result</h3><select required aria-label="Result objective" className="form-select" value={okrForm.objective_id} onChange={e=>setOkrForm(p=>({...p,objective_id:e.target.value}))}><option value="">Select objective</option>{alignment.objectives.map(o=><option key={o.id} value={o.id}>{o.title}</option>)}</select><select required aria-label="Result goal" className="form-select" value={okrForm.goal_id} onChange={e=>setOkrForm(p=>({...p,goal_id:e.target.value}))}><option value="">Select existing goal</option>{goals.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}</select><input required aria-label="Result metric" placeholder="Metric" className="form-input" value={okrForm.metric} onChange={e=>setOkrForm(p=>({...p,metric:e.target.value}))}/><input required type="number" min="1" aria-label="Result target" className="form-input" value={okrForm.target} onChange={e=>setOkrForm(p=>({...p,target:e.target.value}))}/><input required type="number" min="0" aria-label="Result actual" className="form-input" value={okrForm.actual} onChange={e=>setOkrForm(p=>({...p,actual:e.target.value}))}/><button disabled={okrBusy} className="btn btn-primary">Connect key result</button></form></>}
      </section>}
      {inconsistencies>0 && !loading && !archived && <div className="goals-quality" role="status"><AlertCircle size={16}/><span>{inconsistencies} goal record{inconsistencies===1?'':'s'} have inconsistent status and progress. Review and correct explicitly; stored values have not been changed.</span></div>}
      {loading ? (
        <div className="surface-card" style={{ padding: '2rem', color: 'var(--text-secondary)' }}>
          Loading {isEmployee ? 'your goals' : 'performance goals'}...
        </div>
      ) : !hasCurrentData && error ? (
        <div className="app-empty-state"><strong>Unable to load matching goals</strong><button type="button" className="btn btn-secondary" onClick={loadData}>Retry goals</button></div>
      ) : goals.length === 0 ? (
        <div className="app-empty-state">
          <Target size={28} color="var(--brand-primary)" />
          <strong>{isEmployee ? 'No goals assigned yet' : 'No goals found'}</strong>
          <p style={{ fontSize: '0.9rem', maxWidth: 420 }}>
            {isEmployee
              ? statusFilter !== 'All'
                ? 'No assigned goals match the selected status filter.'
                : 'Goals assigned to your employee account by HR or your manager will appear here.'
              : 'Assign a new goal or clear your active employee/status filters.'}
          </p>
        </div>
      ) : (
        <div className="data-table-wrap goals-portfolio">
          <div className="goals-portfolio-heading"><h2>Goal portfolio</h2><small>{goals.length} {archived?'archived':'matching'} goals</small></div>
          <table className="data-table goals-table">
            <thead>
              <tr>
                <th>Goal</th>
                {!isEmployee && <th>Employee</th>}
                <th>Priority</th>
                <th>Assigned &amp; Target Date</th>
                <th>Progress</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {goals.map((g) => (
                <tr key={g.id}>
                  <td data-label="Goal">
                    <button type="button" className="goals-title-link" onClick={()=>openGoalDetails(g)}>{g.title}</button>
                    <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                      {g.category} · Cycle {g.cycle}
                    </div>
                    {g.description && (
                      <div
                        style={{
                          fontSize: '0.78rem',
                          color: 'var(--text-secondary)',
                          marginTop: '0.2rem',
                          maxWidth: 340,
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {g.description}
                      </div>
                    )}
                  </td>

                  {!isEmployee && (
                    <td data-label="Employee" style={{ fontSize: '0.84rem', fontWeight: 500 }}>
                      <div className="goals-person"><span className="goals-avatar" aria-hidden="true">{(g.employee_name || employeeMap.get(g.employee_id)?.full_name || "?").slice(0,1).toUpperCase()}</span><div><strong>{g.employee_name || employeeMap.get(g.employee_id)?.full_name || `Employee #${g.employee_id}`}</strong><small>{g.employee_code || employeeMap.get(g.employee_id)?.employee_id || ""}</small></div></div>
                    </td>
                  )}

                  <td data-label="Priority">
                    <span className={`status-pill ${g.priority === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                      {g.priority}
                    </span>
                  </td>

                  <td data-label="Dates" className="goals-dates">
                    <div><small>Assigned</small> {dateLabel(g.created_at)}</div>
                    <div className={overdue(g)?'goals-overdue':''}><small>Target</small> {dateLabel(g.due_date)}</div>
                  </td>

                  <td data-label="Progress">
                    {isEmployee || archived ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', minWidth: 120 }}>
                        <div
                          style={{
                            flex: 1,
                            height: 7,
                            borderRadius: 999,
                            background: 'var(--bg-surface-subtle)',
                            overflow: 'hidden',
                          }}
                          aria-hidden="true"
                        >
                          <div
                            style={{
                              width: `${Math.max(0, Math.min(100, g.progress))}%`,
                              height: '100%',
                              background: g.status === 'Completed' ? 'var(--status-success)' : 'var(--brand-primary)',
                            }}
                          />
                        </div>
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', minWidth: 36 }}>
                          {g.progress}%
                        </span>
                      </div>
                    ) : (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={5}
                          value={drafts[g.id] ?? g.progress}
                          aria-label={`Progress for ${g.title}`}
                          onChange={(e)=>setDrafts(prev=>({...prev,[g.id]:Number(e.target.value)}))}
                        />
                        <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', minWidth: 36 }}>
                          {drafts[g.id] ?? g.progress}%
                        </span>{drafts[g.id] !== undefined && <button className="btn btn-secondary btn-sm" onClick={()=>handleUpdateProgress(g,drafts[g.id],g.status==='Not Started'?'In Progress':g.status==='Completed' && drafts[g.id]<100?'In Progress':g.status)}>Save</button>}
                      </div>
                    )}
                  </td>

                  <td data-label="Status">
                    {role === 'manager' && !archived ? (
                      <select
                        className="form-select"
                        style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem', width: 'auto' }}
                        aria-label={`Status for ${g.title}`}
                        value={g.status}
                        onChange={(e) =>
                          handleUpdateProgress(
                            g,
                            e.target.value === 'Completed' ? 100 : g.progress,
                            e.target.value
                          )
                        }
                      >
                        {GOAL_STATUSES.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                    ) : (
                      <span className={`status-pill ${getStatusPillClass(g.status)}`}>
                        {g.status}
                      </span>
                    )}
                  </td>

                  <td data-label="Actions">
                    <div className="goals-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openGoalDetails(g)}
                      >
                        {isHrOrAdmin ? <SlidersHorizontal size={13} /> : <Eye size={13} />}
                        <span>Details</span>
                      </button>
                      {canCreate && !archived && <button className="btn btn-secondary btn-sm" aria-label={`Edit ${g.title}`} onClick={()=>openEdit(g)}>Edit</button>}
                      {canCreate && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          onClick={() => handleDelete(g)}
                          title={archived?"Restore goal":"Archive goal"}
                          aria-label={`${archived?"Restore":"Archive"} ${g.title}`}
                        >
                          {archived ? "Restore" : <Trash2 size={14} color="var(--status-danger)" />}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedGoal && (
        <div className="modal-backdrop" onClick={closeGoalDetails}>
          <div
            className="modal-panel goals-detail-panel"
            style={{ maxWidth: 680, display: 'grid', gap: '1rem' }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Goal details"
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem' }}>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
                  <span className={`status-pill ${getStatusPillClass(selectedGoal.status)}`}>
                    {selectedGoal.status}
                  </span>
                  <span className={`status-pill ${selectedGoal.priority === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                    {selectedGoal.priority} Priority
                  </span>
                </div>
                <div className="goals-detail-kicker">GOAL 360</div><h2 style={{ fontSize: '1.28rem', lineHeight: 1.3 }}>{selectedGoal.title}</h2>{inconsistent(selectedGoal) && <p className="goals-quality">Status and progress differ. Review before saving.</p>}{overdue(selectedGoal) && <p className="goals-overdue">Past target date</p>}
                {!isEmployee && (
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                    Assigned to: {resolveEmployeeLabel(selectedGoal)}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={closeGoalDetails}
                aria-label="Close goal details"
              >
                <X size={16} />
              </button>
            </div>

            {modalError && (
              <div className="app-alert app-alert--error" role="alert">
                <AlertCircle size={15} />
                <span>{modalError}</span>
              </div>
            )}

            <div
              style={{
                padding: '0.9rem 1rem',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--bg-page)',
                border: '1px solid var(--border-subtle)',
                fontSize: '0.9rem',
                color: 'var(--text-secondary)',
                lineHeight: 1.55,
              }}
            >
              {selectedGoal.description || 'No description provided for this goal.'}
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
                gap: '0.75rem',
                fontSize: '0.84rem',
              }}
            >
              <div>
                <div className="kpi-tile-label">Category</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedGoal.category}</div>
              </div>
              <div>
                <div className="kpi-tile-label">Cycle</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedGoal.cycle}</div>
              </div>
              <div>
                <div className="kpi-tile-label">Assigned Date</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Calendar size={13} />
                  <span>{formatDateValue(selectedGoal.created_at)}</span>
                </div>
              </div>
              <div>
                <div className="kpi-tile-label">Target Date</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Clock size={13} />
                  <span>{formatDateValue(selectedGoal.due_date, 'No due date')}</span>
                </div>
              </div>
            </div>

            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.84rem', marginBottom: '0.35rem' }}>
                <span className="kpi-tile-label">Progress</span>
                <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{selectedGoal.progress}%</span>
              </div>
              <div
                style={{
                  height: 8,
                  borderRadius: 999,
                  background: 'var(--bg-surface-subtle)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${Math.max(0, Math.min(100, selectedGoal.progress))}%`,
                    height: '100%',
                    background: selectedGoal.status === 'Completed' ? 'var(--status-success)' : 'var(--brand-primary)',
                  }}
                />
              </div>
            </div>

            {isHrOrAdmin && !archived && (
              <form
                onSubmit={handleSaveStatus}
                style={{
                  paddingTop: '0.9rem',
                  borderTop: '1px solid var(--border-subtle)',
                  display: 'grid',
                  gap: '0.75rem',
                }}
              >
                <div className="form-field">
                  <label htmlFor="hr-goal-status-select" className="form-label">
                    Update Goal Status
                  </label>
                  <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
                    <select
                      id="hr-goal-status-select"
                      className="form-select"
                      style={{ flex: 1, minWidth: 180 }}
                      value={draftStatus}
                      onChange={(e) => setDraftStatus(e.target.value)}
                    >
                      {GOAL_STATUSES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="btn btn-primary"
                      disabled={statusSaving || draftStatus === selectedGoal.status}
                    >
                      {statusSaving ? 'Saving...' : 'Save Status'}
                    </button>
                  </div>
                </div>

                <div style={{ display: 'grid', gap: '0.4rem' }}>
                  <div className="kpi-tile-label">Status Audit History</div>
                  {historyLoading ? (
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Loading audit history...</div>
                  ) : goalHistory.length === 0 ? (
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>No status changes recorded yet.</div>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.35rem', maxHeight: 150, overflowY: 'auto' }}>
                      {goalHistory.map((item) => {
                        const parsed = parseHistoryDetails(item.details);
                        return (
                          <div
                            key={item.id}
                            style={{
                              padding: '0.5rem 0.65rem',
                              borderRadius: 'var(--radius-xs)',
                              background: 'var(--bg-page)',
                              border: '1px solid var(--border-subtle)',
                              fontSize: '0.78rem',
                            }}
                          >
                            <div style={{ fontWeight: 600 }}>
                              {parsed
                                ? `${parsed.previous_status} → ${parsed.new_status}`
                                : item.details || item.action}
                            </div>
                            <div style={{ color: 'var(--text-muted)', marginTop: '0.1rem' }}>
                              By {item.actor_email} · {formatDateTimeValue(item.created_at)}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </form>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-secondary" onClick={closeGoalDetails}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && canCreate && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Create goal">
            <h2 style={{ fontSize: '1.3rem', marginBottom: '1rem' }}>{editing?'Edit Performance Goal':'Create Performance Goal'}</h2>
            <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-field">
                <label className="form-label">Employee *</label>
                <select
                  className="form-select"
                  value={form.employee_id}
                  onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
                >
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-field">
                <label className="form-label">Goal Title *</label>
                <input
                  className="form-input"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                />
              </div>
              <div className="form-field">
                <label className="form-label">Description</label>
                <textarea
                  className="form-textarea"
                  rows={3}
                  placeholder="Describe expected outcomes and success criteria..."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                />
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Category</label>
                  <input
                    className="form-input"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Cycle</label>
                  <input
                    className="form-input"
                    value={form.cycle}
                    onChange={(e) => setForm({ ...form, cycle: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Due Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={form.due_date}
                    onChange={(e) => setForm({ ...form, due_date: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Priority</label>
                  <select
                    className="form-select"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value })}
                  >
                    {GOAL_PRIORITIES.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : editing ? 'Save Goal' : 'Create Goal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export function GoalsPage(){
  const {user}=useAuth();
  return <GoalsWorkspace key={String(user?.sub??user?.email??'')+':'+String(user?.role??'')} user={user}/>;
}
