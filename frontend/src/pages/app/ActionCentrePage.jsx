import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../lib/api';

export function ActionCentrePage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('');
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  async function load() {
    setLoading(true); setError('');
    try { setData(await apiRequest('/people-friction/action-centre')); }
    catch (err) { setError(err.message || 'Unable to load action centre'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(); }, []);
  const actions = data?.actions || [];
  const departments = [...new Set(actions.map(row => row.department).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const search = query.trim().toLowerCase();
  const rows = actions.filter(row => {
    const queueMatch = filter === 'all' || (filter === 'escalations' ? row.escalation_required : filter === 'unassigned' ? !row.action.owner : filter === 'upcoming' ? ['due_today','due_soon'].includes(row.deadline) : row.deadline === filter);
    const departmentMatch = department === '' || row.department === department;
    const searchMatch = !search || [row.title, row.action.owner, row.department].some(value => String(value || '').toLowerCase().includes(search));
    return queueMatch && departmentMatch && searchMatch;
  });
  function review(row) {
    setNotice('');
    setDraft({ id: row.id, title: row.title, owner: row.action.owner || '', due_date: row.action.due_date || '', notes: row.action.notes || '', status: row.action.status || 'open', recommendation: row.intervention });
  }
  async function confirm(e) {
    e.preventDefault();
    if (!draft || saving || loading) return;
    setSaving(true); setError('');
    try {
      await apiRequest('/people-friction/actions/' + encodeURIComponent(draft.id), {method:'PUT', body:{owner:draft.owner || null,due_date:draft.due_date || null,notes:draft.notes || null,status:draft.status}});
      setDraft(null); setNotice('Reviewed action saved.'); await load();
    } catch(err) { setError(err.message || 'Unable to save action'); }
    finally { setSaving(false); }
  }
  return <>
    <div className="app-page-header"><div><div className="module-header-kicker">Human-supervised automation</div><h1 className="app-page-title">HR Action Centre</h1><p>Know what needs attention next. Review recommended interventions and monitor deadlines.</p></div><button type="button" className="btn btn-secondary" disabled={loading || saving} onClick={load}>Refresh briefing</button></div>
    {error && <div role="alert" className="app-alert app-alert--error">{error}</div>}
    {notice && <div role="status" className="app-alert app-alert--success">{notice}</div>}
    {loading && <div role="status" className="surface-card module-loading" style={{padding:'1rem'}}>Reviewing operational actions…</div>}
    {data && <>
      <div className="app-kpi-grid">{[['Active issues','active'],['Unassigned','unassigned'],['Overdue','overdue'],['Due soon','due_soon'],['Escalations','escalations']].map(([label,key])=><div key={key} className="app-kpi-card"><div className="kpi-tile-label">{label}</div><div className="kpi-tile-value">{data.summary[key]}</div></div>)}</div>
      <section className="surface-card automation-briefing"><div className="module-header-kicker">Operational briefing · {data.as_of}</div><h2>What needs attention</h2><ul>{data.briefing.map(line=><li key={line}>{line}</li>)}</ul><p>In-app review flags only. No messages or employment decisions are sent automatically.</p></section>
      <div className="app-toolbar"><label htmlFor="action-filter">Action queue</label><select id="action-filter" className="form-select" value={filter} onChange={e=>setFilter(e.target.value)}>{[['all','All active'],['escalations','Escalation review'],['unassigned','Unassigned'],['overdue','Overdue'],['upcoming','Due within 3 days'],['unscheduled','No deadline']].map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><Link to="/app/friction-radar" className="btn btn-secondary">Open Friction Radar</Link></div>
      <div className="app-toolbar">
        <label htmlFor="action-search">Search actions</label><input id="action-search" className="form-input" type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Title, owner or department"/>
        <label htmlFor="action-department">Department</label><select id="action-department" className="form-select" value={department} onChange={e=>setDepartment(e.target.value)}><option value="">All departments</option>{departments.map(name=><option key={name} value={name}>{name}</option>)}{department !== '' && !departments.includes(department) && <option value={department}>{department}</option>}</select>
        <button className="btn btn-secondary" type="button" onClick={()=>{setFilter('all');setQuery('');setDepartment('');}}>Clear action filters</button>
      </div>
      <p role="status">{rows.length} of {actions.length} active actions</p>
      <div className="automation-queue">{rows.map(row=><article className="surface-card automation-item" key={row.id}><div><span className="module-header-kicker">{row.priority?.level || 'Unknown'} · {row.priority?.score ?? '—'}/100</span><h3>{row.title}</h3><p>{row.action.owner || 'Unassigned'} · {row.department || 'Department unspecified'}</p><p>Deadline: {row.deadline.replaceAll('_',' ')} {row.action.due_date || ''}</p>{row.escalation_required && <p className="automation-escalation">{row.escalation_reason}</p>}</div><button className="btn btn-secondary" type="button" disabled={loading || saving} onClick={()=>review(row)}>Review action</button></article>)}</div>
      {!rows.length && !loading && <div className="app-empty-state">No active issues match this filter.</div>}
    </>}
    {draft && <section className="surface-card automation-briefing" aria-label="Review intervention"><h2>Review intervention</h2><p>{draft.title}</p>{draft.recommendation && <><p>Suggested owner: {draft.recommendation.suggested_owner || draft.recommendation.suggested_role}</p><ol className="intelligence-playbook">{draft.recommendation.steps.map(step=><li key={step}>{step}</li>)}</ol></>}
      <form onSubmit={confirm} className="automation-form"><label>Confirmed owner<input className="form-input" maxLength={150} value={draft.owner} onChange={e=>setDraft({...draft,owner:e.target.value})}/></label><label>Action deadline<input type="date" className="form-input" value={draft.due_date} onChange={e=>setDraft({...draft,due_date:e.target.value})}/></label><label>Status<select className="form-select" value={draft.status} onChange={e=>setDraft({...draft,status:e.target.value})}><option value="open">Open</option><option value="in_progress">In progress</option><option value="resolved">Resolved</option></select></label><label>Review notes<textarea className="form-textarea" value={draft.notes} onChange={e=>setDraft({...draft,notes:e.target.value})}/></label><div className="app-toolbar"><button className="btn btn-primary" disabled={saving || loading} type="submit">Confirm and save</button><button type="button" className="btn btn-secondary" disabled={saving} onClick={()=>setDraft(null)}>Cancel</button></div></form>
    </section>}
  </>;
}
