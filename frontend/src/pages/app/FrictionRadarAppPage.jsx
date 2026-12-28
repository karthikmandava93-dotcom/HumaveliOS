import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Radar, RefreshCw, Search, Users, Clock, AlertTriangle } from 'lucide-react';
import '../../styles/friction-radar.css';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

const STATUS_CHOICES = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
];

// Older production APIs expose rule-based severity, not weighted priority.
function signalLevel(finding) {
  return finding.priority?.level || finding.severity || 'Unknown';
}
function priorityClass(finding) {
  const level = signalLevel(finding);
  return level === 'Critical' ? 'status-pill--critical' : level === 'High' ? 'status-pill--high' : 'status-pill--info';
}
const LEVEL_RANK = { Critical: 4, High: 3, Medium: 2, 'Needs Review': 2, Low: 1, Unknown: 0 };
function DependencyControls({ taskId, onChanged, disabled }) {
  const [tasks, setTasks] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    setTasks(null); setError('');
    apiRequest('/people-friction/dependencies/' + taskId, {signal:controller.signal})
      .then(result => { if (!controller.signal.aborted) setTasks(result.tasks); })
      .catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [taskId]);
  async function toggle(task) {
    setBusy(true); setError('');
    try {
      if (task.linked) await apiRequest('/people-friction/dependencies/' + taskId + '/' + task.id, {method:'DELETE'});
      else await apiRequest('/people-friction/dependencies', {method:'PUT',body:{prerequisite_id:taskId,dependent_id:task.id}});
      const result = await apiRequest('/people-friction/dependencies/' + taskId);
      setTasks(result.tasks);
      await onChanged();
    } catch(err) {setError(err.message || 'Unable to update dependency');}
    finally {setBusy(false);}
  }
  return <section className="radar-detail-box">
    <div className="radar-detail-label">Confirmed task dependencies</div>
    <p>Link only tasks that genuinely require this task to finish first. Changes affect operational priority.</p>
    {error && <p role="alert">{error}</p>}
    {tasks === null && !error && <p role="status">Loading same-plan tasks…</p>}
    {tasks?.length === 0 && <p>No other tasks in this plan.</p>}
    {tasks?.map(task => <div key={task.id} className="intelligence-factor">
      <div><strong>{task.title}</strong><span>{task.completed ? 'Completed' : 'Incomplete'}</span></div>
      <button type="button" className="btn btn-secondary btn-sm" disabled={disabled || busy} onClick={()=>toggle(task)}>{task.linked?'Remove confirmed link':'Confirm dependency'}</button>
    </div>)}
  </section>;
}

const MANUAL_NEXT = {Open:['Investigating','Actioned','Dismissed'],Investigating:['Actioned','Resolved','Dismissed'],Actioned:['Investigating','Resolved'],Resolved:[],Dismissed:[]};
function ManualSignalPanel() {
  const [rows,setRows]=useState(null);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [draft,setDraft]=useState(null);
  const [form,setForm]=useState({title:'',department:'',summary:'',severity:'Medium'});
  async function load() {
    const result=await apiRequest('/people-friction/workspace');
    setRows(result.manual || []);
  }
  useEffect(()=>{load().catch(err=>setError(err.status === 404 ? 'Manual signal reporting is unavailable on the connected API version.' : err.message));},[]);
  async function create(e) {
    e.preventDefault();setBusy(true);setError('');
    try {
      await apiRequest('/v2/friction-radar',{method:'POST',body:form});
      setForm({title:'',department:'',summary:'',severity:'Medium'});await load();
    } catch(err){setError(err.message);} finally{setBusy(false);}
  }
  async function transition(e) {
    e.preventDefault();setBusy(true);setError('');
    try {
      await apiRequest('/v2/friction-radar/'+draft.id+'/transition',{method:'PATCH',body:{status:draft.status,resolution_note:draft.note||null}});
      setDraft(null);await load();
    }catch(err){setError(err.message);}finally{setBusy(false);}
  }
  return <section className="surface-card automation-briefing">
    <div className="module-header-kicker">HR-only · manually reported signals</div>
    <h2>Manual friction signals</h2><p>Manual reports and automatically detected findings have separate source identities and native lifecycles.</p>
    {error&&<p role="alert">{error}</p>}
    {rows !== null && <form className="automation-form" onSubmit={create}>
      {['title','department','summary'].map(key=><label key={key}>{key}<input className="form-input" required maxLength={key==='summary'?2000:150} value={form[key]} onChange={e=>setForm({...form,[key]:e.target.value})}/></label>)}
      <label>Reported severity<select className="form-select" value={form.severity} onChange={e=>setForm({...form,severity:e.target.value})}>{['Low','Medium','High','Critical'].map(level=><option key={level}>{level}</option>)}</select></label>
      <button className="btn btn-primary" disabled={busy} type="submit">Create manual signal</button>
    </form>}
    <div className="automation-queue">{rows?.map(row=><article className="surface-card automation-item" key={row.key}><div><h3>{row.title}</h3><p>{row.department} · {row.severity} · {row.native_status}</p>{row.resolution_note&&<p>{row.resolution_note}</p>}</div>{MANUAL_NEXT[row.native_status]?.length>0&&<button type="button" disabled={busy} className="btn btn-secondary" onClick={()=>setDraft({id:row.id,from:row.native_status,status:MANUAL_NEXT[row.native_status][0],note:''})}>Review transition</button>}</article>)}</div>
    {rows?.length === 0 && <p>No manually reported signals.</p>}
    {rows === null && !error && <p role="status">Loading manual signals…</p>}
    {rows === null && error && <button type="button" className="btn btn-secondary btn-sm" onClick={()=>{setError('');load().catch(err=>setError(err.status === 404 ? 'Manual signal reporting is unavailable on the connected API version.' : err.message));}}>Retry manual signals</button>}
    {draft&&<form className="automation-form" onSubmit={transition}><label>Next status<select className="form-select" value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}>{MANUAL_NEXT[draft.from].map(status=><option key={status}>{status}</option>)}</select></label><label>Resolution note<textarea className="form-textarea" required={['Resolved','Dismissed'].includes(draft.status)} value={draft.note} onChange={e=>setDraft({...draft,note:e.target.value})}/></label><button type="submit" disabled={busy} className="btn btn-primary">Confirm transition</button><button type="button" disabled={busy} className="btn btn-secondary" onClick={()=>setDraft(null)}>Cancel</button></form>}
  </section>;
}

export function FrictionRadarAppPage() {
  const { user } = useAuth();
  return <FrictionRadarWorkspace key={JSON.stringify([user?.email,user?.role])} user={user}/>;
}
function FrictionRadarWorkspace({user}) {
  const isManager = user?.role === 'manager';
  const canViewRecruitment = user?.role === 'hr';
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');

  const [recruitmentDays, setRecruitmentDays] = useState(14);
  const [goalDays, setGoalDays] = useState(30);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [sortOrder, setSortOrder] = useState('scan');
  const [scanFailed, setScanFailed] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  const [draftStatus, setDraftStatus] = useState('open');
  const [draftOwner, setDraftOwner] = useState('');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const scanRef=useRef(null);
  const mutationRef=useRef(false);

  const loadFindings = async () => {
    scanRef.current?.abort();
    const controller=new AbortController();
    scanRef.current=controller;
    setLoading(true);
    setScanFailed(false);
    setError('');
    try {
      const res = await apiRequest(
        `/people-friction?recruitment_stale_days=${recruitmentDays}&goal_stale_days=${goalDays}`,{signal:controller.signal}
      );
      if(controller.signal.aborted)return;
      if (!Array.isArray(res?.findings) || !res.summary) throw new Error('Unexpected scan response. Please retry or check the connected API.');
      setPayload(res);
      if (res.findings.length > 0 && !res.findings.some((f) => f.id === selectedId)) {
        setSelectedId(res.findings[0].id);
      }
    } catch (err) {
      if(!controller.signal.aborted){
        if(err.status===401||err.status===403){setPayload(null);setSelectedId(null);}
        setScanFailed(true);
        setError(err.message || 'Could not load Friction Radar findings.');
      }
    } finally {
      if(!controller.signal.aborted)setLoading(false);
    }
  };

  useEffect(() => {
    loadFindings();
    return ()=>scanRef.current?.abort();
  }, []);

  const filtered = useMemo(() => {
    if (!payload?.findings) return [];
    const rows = payload.findings.filter((f) => {
      const catOk = categoryFilter === 'all' || f.category === categoryFilter;
      const stOk = statusFilter === 'all' || f.action.status === statusFilter;
      const priorityOk = priorityFilter === 'all' || signalLevel(f) === priorityFilter;
      const searchOk = [f.title, f.department, f.action.owner, f.subject_name, f.evidence].some(value => String(value || '').toLowerCase().includes(query.trim().toLowerCase()));
      return catOk && stOk && priorityOk && searchOk;
    });
    if (sortOrder === 'priority') rows.sort((a,b) => (LEVEL_RANK[signalLevel(b)] ?? 0) - (LEVEL_RANK[signalLevel(a)] ?? 0) || (b.priority?.score ?? -1) - (a.priority?.score ?? -1));
    if (sortOrder === 'elapsed') rows.sort((a,b) => (b.elapsed_days ?? -1) - (a.elapsed_days ?? -1));
    return rows;
  }, [payload, categoryFilter, statusFilter, priorityFilter, query, sortOrder]);

  const active = payload?.findings.filter(f => f.action.status !== 'resolved') || [];
  const hasLegacy = payload?.findings.some(f => !f.priority) || false;
  const activeCount = payload?.summary.active_findings ?? active.length;
  const criticalCount = hasLegacy ? active.filter(f => signalLevel(f) === 'Critical').length : payload?.summary.critical_findings;
  const highCount = hasLegacy ? active.filter(f => signalLevel(f) === 'High').length : payload?.summary.high_priority;
  const hasFilters = !!query.trim() || categoryFilter !== 'all' || statusFilter !== 'all' || priorityFilter !== 'all' || sortOrder !== 'scan';
  const resetFilters = () => { setQuery(''); setCategoryFilter('all'); setStatusFilter('all'); setPriorityFilter('all'); setSortOrder('scan'); };

  const selected = useMemo(() => {
    if (!payload?.findings) return null;
    return filtered.find((f) => f.id === selectedId) || filtered[0] || null;
  }, [payload, filtered, selectedId]);

  useEffect(() => {
    if (!selected) return;
    setDraftStatus(selected.action?.status || 'open');
    setDraftOwner(selected.action?.owner || '');
    setDraftDueDate(selected.action?.due_date || '');
    setDraftNotes(selected.action?.notes || '');
  }, [selected?.id, selected?.action?.updated_at]);

  const handleSaveAction = async (e) => {
    e.preventDefault();
    if (!selected || mutationRef.current || saving || loading || scanFailed) return;
    mutationRef.current=true;setSaving(true);
    setSaveNotice('');
    setError('');
    try {
      await apiRequest(`/people-friction/actions/${encodeURIComponent(selected.id)}`, {
        method: 'PUT',
        body: {
          status: draftStatus,
          owner: draftOwner || null,
          due_date: draftDueDate || null,
          notes: draftNotes || null,
          expected_updated_at: selected.action?.updated_at ?? null,
        },
      });
      setSaveNotice('Action saved.');
      await loadFindings();
    } catch (err) {
      setError(err.message || 'Could not update friction action.');
      setScanFailed(true);
      if(err.status===401||err.status===403){setPayload(null);setSelectedId(null);}
    } finally {
      mutationRef.current=false;setSaving(false);
    }
  };

  return (
    <section className="flagship-radar" aria-label="Friction Radar workspace">
      <div className="app-page-header radar-page-heading">
        <div>
          <div className="module-header-kicker">Operational intelligence</div>
          <h1 className="app-page-title">{isManager ? 'Team Friction Signals' : 'Friction Radar'}</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            {isManager
              ? 'Stalled onboarding tasks and overdue or stale goals for your direct reports.'
              : canViewRecruitment ? 'Prioritize onboarding, recruitment and goal bottlenecks with explainable evidence.' : 'Prioritize onboarding and goal bottlenecks with explainable evidence.'}
          </p>
        </div>

        <div className="app-toolbar radar-scan-controls" aria-label="Scan configuration">
          {canViewRecruitment && (
            <label style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span>Hiring stale (d)</span>
              <input
                type="number"
                min={1}
                max={180}
                className="form-input"
                style={{ width: 72, padding: '0.45rem 0.55rem' }}
                value={recruitmentDays}
                onChange={(e) => setRecruitmentDays(Number(e.target.value) || 14)}
              />
            </label>
          )}
          <label style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span>Goal stale (d)</span>
            <input
              type="number"
              min={1}
              max={365}
              className="form-input"
              style={{ width: 72, padding: '0.45rem 0.55rem' }}
              value={goalDays}
              onChange={(e) => setGoalDays(Number(e.target.value) || 30)}
            />
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={loadFindings} disabled={loading || saving || !Number.isInteger(recruitmentDays) || recruitmentDays < 1 || recruitmentDays > 180 || !Number.isInteger(goalDays) || goalDays < 1 || goalDays > 365}>
            <RefreshCw size={14} />
            <span>{loading ? 'Scanning…' : 'Run Scan'}</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="app-alert app-alert--error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}

      {saveNotice && (
        <div className="app-alert app-alert--success" role="status">
          <CheckCircle2 size={16} />
          <span>{saveNotice}</span>
        </div>
      )}

      {scanFailed && payload && <p className="radar-stale" role="status">Showing the last successful scan. Run a new scan before updating an action.</p>}
      {payload && (
        <div className="app-kpi-grid radar-kpis">
          <div className="app-kpi-card">
            <div className="radar-kpi-head"><div className="kpi-tile-label">Active Signals</div><Radar size={18} strokeWidth={1.5} aria-hidden="true" /></div>
            <div className="kpi-tile-value">{activeCount}</div>
          </div>
          <div className="app-kpi-card">
            <div className="radar-kpi-head"><div className="kpi-tile-label">Active Critical</div><AlertTriangle size={18} strokeWidth={1.5} aria-hidden="true" /></div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-danger)' }}>
              {criticalCount ?? '—'}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="radar-kpi-head"><div className="kpi-tile-label">Active High Priority</div><Users size={18} strokeWidth={1.5} aria-hidden="true" /></div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-warning)' }}>
              {highCount ?? '—'}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="radar-kpi-head"><div className="kpi-tile-label">Overdue Actions</div><Clock size={18} strokeWidth={1.5} aria-hidden="true" /></div>
            <div className="kpi-tile-value">{payload.summary.overdue_actions ?? '—'}</div>
          </div>
        </div>
      )}

      {payload?.generated_at && <p className="radar-scan-meta">Last scan: {new Date(payload.generated_at).toLocaleString()} · Operational priority, not employee ratings</p>}
      {hasLegacy && <p className="radar-scan-meta" role="status">Some findings use rule-based severity from the connected API. Weighted priority scores are unavailable for those findings.</p>}
      <section className="radar-filter-panel surface-card" aria-label="Signal filters">
        <div className="radar-filter-heading"><div><h2>Investigation queue</h2><p>Search, filter and prioritize the current scan.</p></div>{payload && <span role="status">{filtered.length} of {payload.findings.length} findings</span>}</div>
      <div className="app-toolbar radar-filters">
        <div className="radar-search-wrap"><Search size={16} aria-hidden="true" /><input className="form-input radar-search" aria-label="Search signals" placeholder="Search signals, people or evidence" value={query} onChange={e => setQuery(e.target.value)} /></div>
        <select className="form-select" aria-label="Filter by priority" style={{width: "auto"}} value={priorityFilter} onChange={e => setPriorityFilter(e.target.value)}>{["all", "Critical", "High", "Medium", "Low", "Needs Review", "Unknown"].map(level => <option key={level} value={level}>{level === "all" ? "All priorities" : level}</option>)}</select>
        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 190 }}
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">All categories</option>
          <option value="onboarding_delay">Onboarding delays</option>
          {canViewRecruitment && <option value="recruitment_bottleneck">Recruitment bottlenecks</option>}
          <option value="performance_followup">Performance follow-ups</option>
        </select>

        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 160 }}
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="all">All statuses</option>
          {STATUS_CHOICES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
        <select className="form-select" aria-label="Sort findings" value={sortOrder} onChange={e => setSortOrder(e.target.value)}><option value="scan">Scan order</option><option value="priority">Highest priority first</option><option value="elapsed">Longest elapsed first</option></select>
        <button type="button" className="btn btn-secondary btn-sm" disabled={!hasFilters} onClick={resetFilters}>Clear filters</button>
      </div>
      </section>

      {loading ? (
        <div className="surface-card module-loading" style={{ padding: '1.25rem' }} role="status"><span className="module-loading-label">Scanning records for operational friction...</span><div className="workspace-skeleton" aria-hidden="true" /><div className="workspace-skeleton" aria-hidden="true" /></div>
      ) : scanFailed && !payload ? (
        <div className="app-empty-state"><AlertCircle size={28} aria-hidden="true" /><strong>Scan unavailable</strong><p>Try running the scan again to load current findings.</p><button type="button" className="btn btn-secondary" onClick={loadFindings}>Retry scan</button></div>
      ) : filtered.length === 0 ? (
        <div className="app-empty-state">
          <Radar size={28} color="var(--brand-primary)" />
          <strong>{hasFilters ? 'No matching friction findings' : 'No detected friction findings'}</strong>
          <p style={{ maxWidth: '28rem', fontSize: '0.9rem' }}>
            {hasFilters ? 'Adjust the filters to view other findings from this scan.' : 'The current scan returned no findings. Run a new scan to check again.'}
          </p>
          {hasFilters && <button type="button" className="btn btn-secondary" onClick={resetFilters}>Reset filters</button>}
        </div>
      ) : (
        <div className="radar-workbench">
          <div className="radar-body radar-body--two-col">
            <div className="radar-queue-pane"><div className="radar-pane-heading"><h2>Detected signals</h2><p>Select a finding to inspect evidence and manage its action.</p></div>
            <div className="radar-table-pane">
              <table className="data-table" aria-label="Detected friction signals">
                <thead>
                  <tr>
                    <th>Finding</th>
                    <th>Priority</th>
                    <th>Status</th>
                    <th>Owner</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => (
                    <tr
                      key={item.id}
                      className={`radar-finding-row ${selected?.id === item.id ? 'is-selected' : ''}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <td>
                        <button type="button" className="radar-finding-title" aria-pressed={selected?.id === item.id} onClick={() => setSelectedId(item.id)}>{item.title}</button>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                          {item.subject_name} · {item.elapsed_days}d elapsed
                        </div>
                      </td>
                      <td>
                        <span className={`status-pill ${priorityClass(item)}`}>
                          {signalLevel(item)}{item.priority?.score != null ? ` · ${item.priority.score}` : ''}{!item.priority && <span> · severity</span>}
                        </span>
                      </td>
                      <td>
                        <span className={`status-pill status-pill--${item.action.status.replace('_', '-')}`}>
                          {item.action.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.82rem' }}>{item.action.owner || 'Unassigned'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div></div>

            {selected && (
              <form className="radar-detail-pane" aria-label="Finding investigation" onSubmit={handleSaveAction}>
                <div>
                  <span className={`status-pill ${priorityClass(selected)}`}>
                    {signalLevel(selected)}{!selected.priority && ' · severity'}
                  </span>
                  <h2 className="radar-investigation-title">{selected.title}</h2><p className="radar-investigation-meta">{selected.subject_name} · {selected.department || 'Department not recorded'}</p>
                </div>

                <div className="radar-detail-box">
                  <div className="radar-detail-label">Evidence</div>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{selected.evidence}</p>
                </div>

                {!selected.priority && <section className="radar-detail-box"><div className="radar-detail-label">Priority scoring unavailable</div><p>This finding has rule-based severity only. Weighted factors and evidence coverage require a compatible backend.</p></section>}
                {selected.priority && <section className="radar-detail-box intelligence-score">
                  <div className="radar-detail-label">Explainable operational priority</div>
                  <div className="intelligence-score-number">{selected.priority.score ?? '—'}<small> / 100</small></div>
                  <p>Evidence coverage: {selected.priority.evidence_coverage}% of configured weight</p>
                  {selected.priority.factors.map(factor => <div key={factor.key} className="intelligence-factor">
                    <div><strong>{factor.key}</strong><span>{factor.value == null ? 'Unknown' : factor.value + '/100'} · {factor.weight}% weight</span></div>
                    {factor.value != null && <progress value={factor.value} max={100} aria-label={factor.key + ' score'} />}
                    <p>{selected.priority.explanations?.[factor.key]}</p>
                  </div>)}
                </section>}

                <div className="radar-detail-box">
                  <div className="radar-detail-label">Recommended Action</div>
                  <p style={{ fontSize: '0.84rem' }}>{selected.recommended_action}</p>
                  {selected.intervention && <><ol className="intelligence-playbook">{selected.intervention.steps.map(step => <li key={step}>{step}</li>)}</ol><p><strong>Suggested owner:</strong> {selected.intervention.suggested_owner || selected.intervention.suggested_role}</p><p>Suggested review within {selected.intervention.target_business_days} business day(s). Human approval required.</p></>}
                </div>

                {canViewRecruitment && selected.category === 'onboarding_delay' && selected.source_record_id != null && selected.priority && <DependencyControls key={selected.source_record_id} taskId={selected.source_record_id} onChanged={loadFindings} disabled={saving || loading || scanFailed} />}

                <section className="radar-detail-box">
                  <div className="radar-detail-label">Action activity</div>
                  <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>Recorded reopenings: {selected.reopen_count ?? 'Unknown'}</p>
                  {selected.activity?.length ? <ol className="intelligence-playbook">
                    {[...selected.activity].reverse().map((event, index) => <li key={event.at + index}>
                      <strong>{event.before_status || 'Unknown'} → {event.status || 'Unknown'}</strong>
                      {event.owner_changed && <span> · Owner changed</span>}
                      <div style={{ color: 'var(--text-muted)', fontSize: '0.75rem' }}>{new Date(event.at).toLocaleString()}</div>
                    </li>)}
                  </ol> : <p style={{ fontSize: '0.8rem' }}>No recorded action transitions yet.</p>}
                </section>

                <div className="radar-action-heading"><h3>Action ownership &amp; resolution</h3><p>Review and confirm changes before saving.</p></div>
                <div className="form-field">
                  <label htmlFor="fr-status" className="form-label">Action Status</label>
                  <select
                    id="fr-status"
                    className="form-select"
                    value={draftStatus}
                    onChange={(e) => setDraftStatus(e.target.value)}
                  >
                    {STATUS_CHOICES.map((s) => (
                      <option key={s.value} value={s.value}>{s.label}</option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="fr-owner" className="form-label">Owner</label>
                  <select
                    id="fr-owner"
                    className="form-select"
                    value={draftOwner}
                    onChange={(e) => setDraftOwner(e.target.value)}
                  >
                    <option value="">Unassigned</option>
                    {(payload?.available_owners || []).map((o) => (
                      <option key={o.value} value={o.value}>{o.value}</option>
                    ))}
                  </select>
                </div>

                <div className="form-field">
                  <label htmlFor="fr-due" className="form-label">Due Date</label>
                  <input
                    id="fr-due"
                    type="date"
                    className="form-input"
                    value={draftDueDate}
                    onChange={(e) => setDraftDueDate(e.target.value)}
                  />
                </div>

                <div className="form-field">
                  <label htmlFor="fr-notes" className="form-label">Resolution Notes</label>
                  <textarea
                    id="fr-notes"
                    rows={3}
                    className="form-textarea"
                    value={draftNotes}
                    onChange={(e) => setDraftNotes(e.target.value)}
                  />
                </div>

                <button type="submit" className="btn btn-primary" disabled={saving || loading || scanFailed}>
                  {saving ? 'Saving...' : 'Confirm & Save Action'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
      {canViewRecruitment && <ManualSignalPanel />}
    </section>
  );
}
