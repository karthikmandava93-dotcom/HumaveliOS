import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, CheckSquare, ClipboardList, Clock, Plus, RefreshCw, Search, Users, Trash2 } from 'lucide-react';
import '../../styles/onboarding-v5.css';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { OnboardingCohortPanel } from './OnboardingCohortPanel';
import { OnboardingJourneyPanel } from './OnboardingJourneyPanel';

const PHASES = [{key:'day_30',title:'Days 1–30',subtitle:'Foundation',target:'target_date_30',due:30},{key:'day_60',title:'Days 31–60',subtitle:'Integration',target:'target_date_60',due:60},{key:'day_90',title:'Days 61–90',subtitle:'Ownership',target:'target_date_90',due:90}];
const completed = plan => plan.status === 'Completed' || plan.progress === 100;
const progress = plan => Math.max(0,Math.min(100,Number(plan.progress)||0));
const dateLabel = value => value ? String(value).slice(0,10) : 'Not recorded';

export function OnboardingPage() {
  const { user } = useAuth();
  const canManage = ['admin', 'hr', 'manager'].includes(user?.role);

  const [plans, setPlans] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [genOpen, setGenOpen] = useState(false);
  const [genForm, setGenForm] = useState({
    employee_id: '',
    experience_level: 'Mid-Level',
    mentor_name: '',
    focus_areas: '',
    custom_notes: '',
  });
  const [saving, setSaving] = useState(false);

  const [taskDrafts, setTaskDrafts] = useState({});
  const [search,setSearch] = useState('');
  const [statusFilter,setStatusFilter] = useState('');
  const [selectedId,setSelectedId] = useState(null);
  const [taskFilter,setTaskFilter] = useState('all');
  const [taskSearch,setTaskSearch] = useState('');
  const [taskPhase,setTaskPhase] = useState('all');
  const [mutationBusy,setMutationBusy] = useState(false);
  const plannedIds = useMemo(()=>new Set(plans.map(plan=>String(plan.employee_id))),[plans]);
  const eligible = employees.filter(emp=>!plannedIds.has(String(emp.id)));
  const filtered = plans.filter(plan=>(!statusFilter || (statusFilter==='completed'?completed(plan):!completed(plan))) && [plan.employee_name,plan.role_title,plan.department,plan.mentor_name].some(value=>String(value||'').toLowerCase().includes(search.trim().toLowerCase())));
  const selected = filtered.find(plan=>plan.id===selectedId) || filtered[0];
  const doneCount = plans.filter(completed).length;
  const allTasks = plans.flatMap(plan=>plan.tasks||[]);
  const taskCount = allTasks.filter(task=>task.is_completed).length;
  const clearTaskFilters=useCallback(()=>{setTaskFilter('all');setTaskSearch('');setTaskPhase('all');},[]);
  useEffect(()=>{clearTaskFilters();},[selected?.id,user?.role,user?.email,clearTaskFilters]);
  const hasStandardPhase=task=>PHASES.some(phase=>phase.key===task.phase);
  const selectedTasks=selected?.tasks||[];
  const term=taskSearch.trim().toLowerCase();
  const visibleTask=task=>(taskFilter==='all'||(taskFilter==='completed'?task.is_completed:!task.is_completed))
    && (taskPhase==='all'||(taskPhase==='other'?!hasStandardPhase(task):task.phase===taskPhase))
    && [task.title,task.category,task.description].some(value=>String(value||'').toLowerCase().includes(term));
  const visibleTaskCount=selectedTasks.filter(visibleTask).length;
  const showGenerate = ()=>{if(!canManage||!eligible.length)return;setGenForm(prev=>({...prev,employee_id:String(eligible[0].id)}));setGenOpen(true);};

  const loadData = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const reqs = [apiRequest('/onboarding',{signal})];
      if (canManage) reqs.push(apiRequest('/employees/search',{signal}));
      const [planList, empList] = await Promise.all(reqs);
      if (signal?.aborted) return;
      if (!Array.isArray(planList) || (canManage && !Array.isArray(empList))) throw new Error('Unexpected onboarding response.');
      setPlans(planList);
      setEmployees(empList || []);
    } catch (err) {
      if (signal?.aborted) return;
      setPlans([]);setEmployees([]);
      setError(err.message || 'Could not load onboarding plans.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  },[canManage]);

  useEffect(() => {
    const controller = new AbortController();
    setPlans([]);setEmployees([]);setSelectedId(null);setGenOpen(false);
    loadData(controller.signal);
    return ()=>controller.abort();
  }, [loadData,user?.role,user?.email]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    if(!canManage || saving || !eligible.some(emp=>String(emp.id)===genForm.employee_id)) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/onboarding/generate', {
        method: 'POST',
        body: {
          employee_id: Number(genForm.employee_id),
          experience_level: genForm.experience_level,
          mentor_name: genForm.mentor_name.trim() || null,
          focus_areas: genForm.focus_areas.trim() || null,
          custom_notes: genForm.custom_notes.trim() || null,
        },
      });
      setGenOpen(false);
      setNotice('Personalized 30-60-90 plan created. Review its tasks below.');
      setSearch('');setStatusFilter('');setSelectedId(null);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not generate onboarding plan.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleTask = async (task) => {
    if(mutationBusy) return;
    setMutationBusy(true);
    setError('');
    try {
      await apiRequest(`/onboarding/tasks/${task.id}`, {
        method: 'PATCH',
        body: { is_completed: !task.is_completed },
      });
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not update task.');
    } finally {setMutationBusy(false);}
  };

  const handleAddTask = async (e, employeeId, phase) => {
    e.preventDefault();
    const key = employeeId + ':' + phase.key;
    const title = (taskDrafts[key] || '').trim();
    if (!canManage || mutationBusy || !title) return;
    setMutationBusy(true);
    setError('');
    try {
      await apiRequest(`/onboarding/${employeeId}/tasks`, {
        method: 'POST',
        body: { phase: phase.key, title, category: 'Technical', due_day: phase.due },
      });
      setTaskDrafts((prev) => ({ ...prev, [key]: '' }));
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not add task.');
    } finally {setMutationBusy(false);}
  };

  const handleDeleteTask = async (task) => {
    if(!canManage || mutationBusy || !window.confirm('Remove this task from the onboarding plan? This cannot be undone.')) return;
    setMutationBusy(true);
    const taskId=task.id;
    setError('');
    try {
      await apiRequest(`/onboarding/tasks/${taskId}`, { method: 'DELETE' });
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not remove task.');
    } finally {setMutationBusy(false);}
  };

  const renderTask = task => {
    const binding=selected?.journey?.tasks?.[String(task.id)];
    const entries=selected?.journey?.tasks||{};
    const completedKeys=new Set(selectedTasks.filter(t=>t.is_completed).map(t=>entries[String(t.id)]?.key));
    const blocked=binding&&(task.is_completed?Object.values(entries).some(b=>completedKeys.has(b.key)&&b.prerequisites.includes(binding.key)):
      binding.prerequisites.some(k=>!completedKeys.has(k)));
    const roleMatch=!binding||binding.can_update===true;
    return <div className="ob-task" key={task.id}><label><input type="checkbox" checked={task.is_completed} disabled={mutationBusy||!roleMatch||!!blocked} onChange={()=>handleToggleTask(task)}/><span><strong className={task.is_completed?'ob-task-done':''}>{task.title}</strong><small>{task.category} · Due day {task.due_day}</small>{task.description&&<small>{task.description}</small>}{binding&&<small>Owner: {binding.owner_role}{binding.prerequisites.length?' · After: '+binding.prerequisites.join(', '):''}{blocked?' · Blocked by dependency':''}</small>}</span></label>{canManage&&!selected?.journey&&<button type="button" className="btn btn-ghost btn-sm" aria-label={'Remove '+task.title} disabled={mutationBusy} onClick={()=>handleDeleteTask(task)}><Trash2 size={15} color="var(--status-danger)"/></button>}</div>;
  };

  return (
    <div className="onboarding-v5">
      <div className="app-page-header ob-heading">
        <div><div className="module-header-kicker">Employee experience</div><h1 className="app-page-title">30-60-90 Day Onboarding</h1><p>Personalized milestones, ownership and task completion.</p></div>
        {canManage && <button type="button" className="btn btn-primary" onClick={showGenerate} disabled={loading||!eligible.length}><Plus size={16}/> Create onboarding plan</button>}
      </div>
      {user?.role==='hr'&&<OnboardingJourneyPanel key={user?.email} eligible={eligible} onAssigned={async id=>{setSelectedId(id);setSearch('');setStatusFilter('');await loadData();}}/>}
      {error&&<div className="app-alert app-alert--error" role="alert"><AlertCircle size={16}/>{error}</div>}
      {notice&&<div className="app-alert app-alert--success" role="status"><CheckCircle2 size={16}/>{notice}</div>}
      {!loading&&!error&&<div className="app-kpi-grid ob-kpis" aria-label="Onboarding metrics">{[[ 'Total plans',plans.length,Users],['Active plans',plans.length-doneCount,Clock],['Completed plans',doneCount,CheckCircle2],['Tasks completed',taskCount+' / '+allTasks.length,ClipboardList]].map(([name,value,Icon])=><div key={name} className="app-kpi-card"><div className="ob-kpi-head"><span className="kpi-tile-label">{name}</span><Icon size={18} aria-hidden="true"/></div><div className="kpi-tile-value">{value}</div></div>)}</div>}
      {canManage&&!loading&&!error&&<OnboardingCohortPanel key={(user?.sub ?? user?.id ?? user?.email)+':'+user?.role} plans={plans} role={user?.role} onPlan={id=>{setSearch('');setStatusFilter('');clearTaskFilters();setSelectedId(id);}}/>}
      {canManage&&!loading&&!error&&!eligible.length&&<p className="ob-note">No employees without a plan are available. Existing plans are preserved; manage their tasks below.</p>}
      {loading?<div className="surface-card module-loading ob-loading" role="status"><span className="module-loading-label">Loading onboarding plans...</span><div className="workspace-skeleton"/><div className="workspace-skeleton"/></div>
      :error&&!plans.length?<div className="app-empty-state"><strong>Onboarding unavailable</strong><button className="btn btn-secondary" onClick={()=>loadData()}>Retry</button></div>
      :!plans.length?<div className="app-empty-state"><CheckSquare size={28}/><strong>No onboarding plans yet</strong><p>{canManage?'Create a personalized onboarding plan for an eligible employee.':'No onboarding plan is assigned to your account.'}</p></div>
      :<div className="ob-workbench">
        <section className="surface-card ob-directory">
          <header className="ob-panel-head"><div><h2>{canManage?'Onboarding plans':'My onboarding plan'}</h2><p>{filtered.length} of {plans.length} plans</p></div><button type="button" className="btn btn-secondary btn-sm" disabled={mutationBusy} onClick={()=>loadData()} aria-label="Refresh onboarding"><RefreshCw size={15}/></button></header>
          <div className="ob-filters"><label className="ob-search"><Search size={16}/><input className="form-input" type="search" aria-label="Search onboarding plans" placeholder="Search plans..." value={search} onChange={e=>setSearch(e.target.value)}/></label><select className="form-select" aria-label="Filter onboarding status" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="">All plans</option><option value="active">Active plans</option><option value="completed">Completed plans</option></select></div>
          {filtered.length? <div className="ob-queue">{filtered.map(plan=><button type="button" className={'ob-plan '+(selected?.id===plan.id?'ob-selected':'')} key={plan.id} aria-pressed={selected?.id===plan.id} aria-label={'View onboarding for '+plan.employee_name} onClick={()=>{setSelectedId(plan.id);clearTaskFilters();}}><strong>{plan.employee_name}</strong><small>{plan.role_title} · {plan.department}</small><div className="ob-plan-meta"><span>{plan.status}</span><span>{progress(plan)}%</span></div><progress value={progress(plan)} max="100" aria-label={'Progress for '+plan.employee_name}/></button>)}</div>:<div className="app-empty-state"><strong>No matching plans</strong><button type="button" className="btn btn-secondary" onClick={()=>{setSearch('');setStatusFilter('');}}>Clear filters</button></div>}
        </section>
        {selected&&<section className="surface-card ob-detail">
          <header className="ob-panel-head"><div><div className="module-header-kicker">Onboarding journey</div><h2>{selected.employee_name}</h2><p>{selected.role_title} · {selected.department}</p></div><span className={'status-pill '+(completed(selected)?'status-pill--resolved':'status-pill--in-progress')}>{selected.status}</span></header>
          <div className="ob-overview"><div><small>Overall progress</small><strong>{progress(selected)}%</strong><progress value={progress(selected)} max="100" aria-label="Overall plan progress"/></div><div><small>Mentor</small><strong>{selected.mentor_name||'Unassigned'}</strong></div><div><small>Experience level</small><strong>{selected.experience_level||'Not recorded'}</strong></div></div>
          {selected.journey&&<p className="ob-note">Managed template: {selected.journey.name} · revision {selected.journey.revision}. Task ownership and prerequisites are enforced by the server.</p>}
          {selected.ai_summary&&<div className="ob-summary"><strong>Personalized plan summary</strong><p>{selected.ai_summary}</p></div>}
          <div className="ob-task-heading"><div><h3>Milestones & tasks</h3><p role="status">{visibleTaskCount} of {selectedTasks.length} tasks shown</p></div><button type="button" className="btn btn-secondary btn-sm" disabled={taskFilter==='all'&&taskPhase==='all'&&!taskSearch} onClick={clearTaskFilters}>Clear task filters</button></div>
          <div className="ob-task-filters" role="group" aria-label="Onboarding task filters"><label className="ob-search"><Search size={16}/><input className="form-input" type="search" maxLength={200} aria-label="Search onboarding tasks" placeholder="Search tasks..." value={taskSearch} onChange={e=>setTaskSearch(e.target.value)}/></label>
            <select className="form-select" aria-label="Filter onboarding tasks" value={taskFilter} onChange={e=>setTaskFilter(e.target.value)}><option value="all">All tasks</option><option value="pending">Pending tasks</option><option value="completed">Completed tasks</option></select>
            <select className="form-select" aria-label="Filter onboarding milestone" value={taskPhase} onChange={e=>setTaskPhase(e.target.value)}><option value="all">All milestones</option>{PHASES.map(phase=><option key={phase.key} value={phase.key}>{phase.title}</option>)}{selectedTasks.some(task=>!hasStandardPhase(task))&&<option value="other">Other tasks</option>}</select>
          </div>
          {PHASES.filter(phase=>taskPhase==='all'||taskPhase===phase.key).map(phase=>{const tasks=selectedTasks.filter(task=>task.phase===phase.key);const count=tasks.filter(task=>task.is_completed).length;const key=selected.employee_id+':'+phase.key;return <section className="ob-phase" key={phase.key}><div className="ob-phase-heading"><div><h3>{phase.title} · {phase.subtitle}</h3><p>Target: {dateLabel(selected[phase.target])}</p></div><span>{count}/{tasks.length} complete</span></div><progress value={tasks.length?count:0} max={tasks.length||1} aria-label={phase.title+' completion'}/><div className="ob-tasks">{tasks.filter(visibleTask).map(renderTask)}{!tasks.filter(visibleTask).length&&<p className="ob-note">No matching tasks in this milestone.</p>}</div>{canManage&&!selected.journey&&<form className="ob-add-task" onSubmit={e=>handleAddTask(e,selected.employee_id,phase)}><input className="form-input" maxLength={255} aria-label={'New task for '+phase.title} placeholder="Add task..." value={taskDrafts[key]||''} onChange={e=>setTaskDrafts(prev=>({...prev,[key]:e.target.value}))}/><button type="submit" className="btn btn-secondary btn-sm" disabled={mutationBusy||!(taskDrafts[key]||'').trim()}><Plus size={14}/> Add</button></form>}</section>;})}
          {(taskPhase==='all'||taskPhase==='other')&&selectedTasks.some(task=>!hasStandardPhase(task))&&<section className="ob-phase"><h3>Other tasks</h3>{selectedTasks.filter(task=>!hasStandardPhase(task)&&visibleTask(task)).map(renderTask)}{!selectedTasks.some(task=>!hasStandardPhase(task)&&visibleTask(task))&&<p className="ob-note">No matching tasks in this milestone.</p>}</section>}
        </section>}
      </div>}
      {genOpen && canManage && (
        <div className="modal-backdrop" onClick={() => setGenOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Generate onboarding plan">
            <h2 style={{ fontSize: '1.3rem', marginBottom: '0.5rem' }}>Create 30-60-90 Onboarding Plan</h2>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              Creates a personalized rule-based plan using role, department and experience. Existing plans are not replaced.
            </p>
            <form onSubmit={handleGenerate} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-field">
                <label className="form-label">Employee *</label>
                <select className="form-select" value={genForm.employee_id} onChange={(e) => setGenForm({ ...genForm, employee_id: e.target.value })}>
                  {eligible.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.full_name} ({emp.designation} · {emp.department})
                    </option>
                  ))}
                </select>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Experience Level</label>
                  <select className="form-select" value={genForm.experience_level} onChange={(e) => setGenForm({ ...genForm, experience_level: e.target.value })}>
                    <option value="Junior">Junior</option>
                    <option value="Mid-Level">Mid-Level</option>
                    <option value="Senior">Senior</option>
                    <option value="Lead / Executive">Lead / Executive</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Mentor Name</label>
                  <input className="form-input" value={genForm.mentor_name} onChange={(e) => setGenForm({ ...genForm, mentor_name: e.target.value })} />
                </div>
              </div>
              <div className="form-field">
                <label className="form-label">Focus Areas</label>
                <input className="form-input" placeholder="API reliability, customer onboarding..." value={genForm.focus_areas} onChange={(e) => setGenForm({ ...genForm, focus_areas: e.target.value })} />
              </div>
              <div className="form-field">
                <label className="form-label">Leadership Notes</label>
                <textarea rows={2} className="form-textarea" value={genForm.custom_notes} onChange={(e) => setGenForm({ ...genForm, custom_notes: e.target.value })} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setGenOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving||!eligible.some(emp=>String(emp.id)===genForm.employee_id)}>{saving ? 'Creating...' : 'Create plan'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
