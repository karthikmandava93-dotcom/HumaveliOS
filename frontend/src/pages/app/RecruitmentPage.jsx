import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, Briefcase, CheckCircle2, Plus, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../lib/auth';
import { apiRequest } from '../../lib/api';
import '../../styles/recruitment-v6.css';
import InterviewScorecardsPanel from './InterviewScorecardsPanel';
import {parseCandidateCsv} from '../../lib/candidateCsv';


const STAGES = ['Applied', 'Screening', 'Interview', 'Offer', 'Hired', 'Rejected', 'Withdrawn'];

const EMPTY_CANDIDATE = {
  candidate_id: '',
  full_name: '',
  email: '',
  role: '',
  department: 'Engineering',
  source: 'Direct',
  stage: 'Applied',
  applied_date: new Date().toISOString().slice(0, 10),
  recruiter: '',
  notes: '',
};

export function RecruitmentPage() {
  const {user} = useAuth();
  return <RecruitmentWorkspace key={JSON.stringify([user?.email,user?.role])}/>;
}
function RecruitmentWorkspace() {
  const [candidates, setCandidates] = useState([]);
  const [summary, setSummary] = useState(null);
  const [stageFilter, setStageFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({department:'',role:'',source:'',recruiter:''});
  const [view, setView] = useState('Table');
  const isInterviews = view === 'Interviews';
  const [interviewWindow, setInterviewWindow] = useState('all');
  const [agendaHasMore, setAgendaHasMore] = useState(false);
  const requestSequence = useRef(0);
  const csvUploadSequence=useRef(0);
  const [archived, setArchived] = useState(false);
  const [followUpDays,setFollowUpDays]=useState('');
  const followUpActive=Boolean(followUpDays)&&!archived&&!isInterviews&&view!=='Analytics';
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState(null);
  const [editing, setEditing] = useState(null);
  const [csvRows, setCsvRows] = useState(null);
  const [csvIgnored,setCsvIgnored]=useState([]);
  const [pending, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const [loadedKey, setLoadedKey] = useState(null);
  const [loadError, setLoadError] = useState('');
  const filterKey = JSON.stringify([stageFilter,search,archived,page,filters,view,interviewWindow,followUpActive,followUpDays]);
  const dataKey = JSON.stringify([filterKey,revision]);
  const loading = pending || loadedKey !== dataKey;
  const mutationRef = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_CANDIDATE);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    const requestId = ++requestSequence.current;
    setLoading(true);
    setLoadError('');
    setCandidates([]); setSummary(null); setAgendaHasMore(false); setSelected(null);
    try {
      const params = new URLSearchParams({skip: String(page * 100), limit: '101', archived: String(archived)});
      if (isInterviews) {
        params.set('stage', 'Interview');
        params.set('interview_window', interviewWindow);
      } else if (stageFilter !== 'All') params.set('stage', stageFilter);
      if (followUpActive) params.set('last_update_days',followUpDays);
      if (search.trim()) params.set('search', search.trim());
      Object.entries(filters).forEach(([key,value])=>{if(value.trim()) params.set(key,value.trim());});
      const q = params.toString() ? `?${params.toString()}` : '';
      const [list, sum] = await Promise.all([
        apiRequest(`/candidates${q}`),
        apiRequest('/recruitment/summary'),
      ]);
      if (requestId !== requestSequence.current) return;
      if (!Array.isArray(list) || !sum || typeof sum.total_candidates !== 'number') throw Error('Recruitment response unavailable.');
      setAgendaHasMore(list.length > 100);
      setCandidates(list.slice(0,100));
      setSummary(sum);
    } catch (err) {
      if (requestId === requestSequence.current) {
        setCandidates([]);
        setAgendaHasMore(false);
        setSummary(null);
        setLoadError(err.message || 'Could not load recruitment pipeline.');
      }
    } finally {
      if (requestId === requestSequence.current) { setLoadedKey(dataKey); setLoading(false); }
    }
  }, [stageFilter, search, archived, page, filters, isInterviews, interviewWindow, followUpActive, followUpDays, dataKey]);

  useEffect(() => {
    loadData();
    return () => { requestSequence.current++; };
  }, [loadData]);
  useEffect(() => { setSelected(null); setEditing(null); setModalOpen(false); }, [filterKey]);
  const refresh = () => setRevision(v => v+1);
  const versionQuery = (candidate, prefix='?') => candidate?.updated_at ? `${prefix}expected_updated_at=${encodeURIComponent(candidate.updated_at)}` : '';

  const handleCreate = async (e) => {
    e.preventDefault();
    if(mutationRef.current) return;
    mutationRef.current=true;setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(editing ? `/candidates/${editing}${versionQuery(form)}` : '/candidates', {
        method: editing ? 'PUT' : 'POST',
        body: {
          ...form,
          recruiter: (form.recruiter || '').trim() || null,
          notes: (form.notes || '').trim() || null,
        },
      });
      setModalOpen(false);
      setForm(EMPTY_CANDIDATE);
      setNotice(editing ? 'Candidate updated.' : 'Candidate added to pipeline.');
      setEditing(null); setSelected(null);
      refresh();
    } catch (err) {
      setError(err.message || 'Could not add candidate.');
    } finally {
      mutationRef.current=false;setSaving(false);
    }
  };

  const handleStageChange = async (cand, nextStage) => {
    if(mutationRef.current || loading || loadError) return;
    mutationRef.current=true; setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/candidates/${cand.id}/stage?stage=${encodeURIComponent(nextStage)}${versionQuery(cand,'&')}`, { method: 'PATCH' });
      setNotice(`Moved ${cand.full_name} to ${nextStage}.`);
      refresh();
    } catch (err) {
      setError(err.message || 'Could not update candidate stage.'); refresh();
    } finally { mutationRef.current=false; setSaving(false); }
  };

  const handleDelete = async (cand) => {
    if (mutationRef.current || loading || loadError) return;
    if (!window.confirm(`Archive candidate ${cand.full_name}? You can restore this record.`)) return;
    mutationRef.current=true; setSaving(true);
    try {
      await apiRequest(`/candidates/${cand.id}${versionQuery(cand)}`, { method: 'DELETE' });
      setNotice(`Archived ${cand.full_name}.`);
      refresh();
    } catch (err) {
      setError(err.message || 'Could not delete candidate.'); refresh();
    } finally { mutationRef.current=false;setSaving(false); }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const uploadId=++csvUploadSequence.current;
    setError('');
    setNotice('');
    try {
      setCsvRows(null);setCsvIgnored([]);
      if(file.size>5*1024*1024)throw Error('CSV file exceeds 5 MiB. Split the file into smaller uploads.');
      const text=await file.text();
      if(uploadId!==csvUploadSequence.current)return;
      const {records,ignored}=parseCandidateCsv(text);
      const rows=records.map(obj=>{
        return {
          candidate_id: obj.candidate_id || `CAND-${crypto.randomUUID().slice(0, 12)}`,
          full_name: obj.full_name || '',
          email: obj.email || '',
          role: obj.role || '',
          department: obj.department || '',
          source: obj.source || 'CSV Import',
          stage: obj.stage || 'Applied',
          applied_date: obj.applied_date || new Date().toISOString().slice(0, 10),
          recruiter: obj.recruiter || null,
          notes: obj.notes || null,
        };
      });
      setCsvIgnored(ignored);
      setCsvRows(rows);
    } catch (err) { if(uploadId===csvUploadSequence.current)setError(err.message || 'CSV preview failed.'); }
  };

  const confirmImport = async () => {
    if(mutationRef.current) return;
    mutationRef.current=true;setSaving(true);
    try {
      const res = await apiRequest('/candidates/import', { method: 'POST', body: csvRows });
      setCsvRows(null);
      setNotice(
        `Imported ${res.imported} candidate(s); ${res.failed} failed.${res.errors?.length ? ` First error: ${res.errors[0]}` : ''}`
      );
      refresh();
    } catch (err) {
      setError(err.message || 'CSV import failed.');
    } finally { mutationRef.current=false;setSaving(false); }
  };

  const restore = async (c) => {
    if(mutationRef.current || loading || loadError) return;
    mutationRef.current=true;setSaving(true);
    try { await apiRequest(`/candidates/${c.id}/restore${versionQuery(c)}`, {method:'POST'}); setSelected(null); refresh(); setNotice('Candidate restored.'); }
    catch (err) { setError(err.message); refresh(); }
    finally { mutationRef.current=false;setSaving(false); }
  };
  const edit = (c) => { setForm({...c, recruiter:c.recruiter || '', notes:c.notes || ''}); setEditing(c.id); setSelected(null); setModalOpen(true); };
  return (
    <div className="recruitment-v6">
      <div className="app-page-header">
        <div>
          <div className="module-header-kicker">Talent acquisition</div>
          <h1 className="app-page-title">Recruitment &amp; ATS</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            Candidate stages, validated CSV imports and hiring funnel metrics.
          </p>
        </div>
        <div className="app-toolbar">
          <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
            <Upload size={14} />
            <span>Import CSV</span>
            <input type="file" accept=".csv" onChange={handleCsvUpload} style={{ display: 'none' }} />
          </label>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => { setEditing(null); setForm({...EMPTY_CANDIDATE, applied_date:new Date().toISOString().slice(0,10)}); setModalOpen(true); }}>
            <Plus size={14} />
            <span>Add Candidate</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="app-alert app-alert--error" role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="app-alert app-alert--success" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
        </div>
      )}

      {!loading && !loadError && summary && (
        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Total active candidates (all filters)</div>
            <div className="kpi-tile-value">{summary.total_candidates}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Open Pipeline</div>
            <div className="kpi-tile-value">{summary.open_pipeline}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Hired</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-success)' }}>{summary.hired_candidates}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Hire Conversion</div>
            <div className="kpi-tile-value">{summary.hire_conversion_rate}%</div>
          </div>
        </div>
      )}

      <form
        className="app-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          refresh();
        }}
      >
        <input
          type="search"
          className="form-input"
          style={{ maxWidth: 280 }}
          placeholder="Search candidates, role, source..."
          value={search}
          onChange={(e) => { setPage(0); setSearch(e.target.value); }}
        />
        <select className="form-select" style={{ width: 'auto' }} aria-label="Candidate stage filter" disabled={isInterviews} value={isInterviews?'Interview':stageFilter} onChange={(e) => { setPage(0); setStageFilter(e.target.value); }}>
          <option value="All">All stages</option>
          {STAGES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        {Object.keys(filters).map(key=><input key={key} aria-label={'Filter by '+key} placeholder={key[0].toUpperCase()+key.slice(1)} className="form-input ats-filter" value={filters[key]} onChange={e=>{setPage(0);setFilters(old=>({...old,[key]:e.target.value}));}}/>)}
        {!archived&&!isInterviews&&view!=='Analytics'&&<label className="form-label">Follow-up review<select aria-label="Follow-up review" className="form-select" value={followUpDays} onChange={e=>{setPage(0);setStageFilter('All');setFollowUpDays(e.target.value);}}><option value="">All candidates</option><option value="7">No recorded update for 7+ days</option><option value="14">No recorded update for 14+ days</option><option value="30">No recorded update for 30+ days</option></select></label>}
        <button type="submit" className="btn btn-secondary btn-sm">Filter</button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={()=>{setPage(0);setSearch('');setStageFilter('All');setInterviewWindow('all');setFollowUpDays('');setFilters({department:'',role:'',source:'',recruiter:''});}}>Clear filters</button>
      </form>

      <div className="ats-tabs" aria-label="Recruitment views">
        {['Table','Pipeline','Interviews','Analytics'].map(v => <button key={v} type="button" className={view === v ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'} aria-pressed={view===v} onClick={()=>{if(v!==view && (v==='Interviews'||isInterviews)){setPage(0);setLoading(true);if(v==='Interviews')setArchived(false);}if(v==='Interviews'||v==='Analytics'){setPage(0);setFollowUpDays('');}setView(v);}} disabled={view===v && loading}>{v}</button>)}
        <button type="button" className="btn btn-secondary btn-sm" aria-pressed={archived} onClick={()=>{setPage(0);setFollowUpDays('');setArchived(!archived);setView('Table');}}>{archived?'Show active':'Archived candidates'}</button>
      </div>
      {followUpActive&&<section className="surface-card" aria-label="Candidate follow-up review" style={{padding:'1rem',marginBottom:'1rem',minWidth:0}}><h3>Candidate follow-up review</h3><p>Active candidates with no recorded update for at least {followUpDays} elapsed days, oldest update first. This is not proof of missed contact, interview attendance or time in stage.</p></section>}
      {isInterviews && <section aria-label="Interview agenda" className="surface-card" style={{padding:'1rem',marginBottom:'1rem',minWidth:0}}>
        <h3>Interview agenda</h3>
        <p>Active Interview-stage candidates only. Dates are recorded calendar dates (UTC); past dates do not imply that an interview occurred or was missed.</p>
        <label className="form-label">Interview date filter
          <select className="form-select" value={interviewWindow} onChange={e=>{setLoading(true);setPage(0);setInterviewWindow(e.target.value);}}>
            <option value="all">All interview candidates</option>
            <option value="today">Today</option>
            <option value="upcoming">Today and upcoming</option>
            <option value="past">Past scheduled dates</option>
            <option value="unscheduled">No interview date</option>
          </select>
        </label>
        <small>Ordered by earliest recorded interview date, with unscheduled candidates last.</small>
      </section>}
      {!loading && loadError ? <div className="surface-card" role="alert"><p>{loadError}</p><button type="button" className="btn btn-secondary btn-sm" onClick={refresh}>Retry recruitment</button></div> : !loading && view === 'Analytics' && summary ? <div className="ats-analytics">
        { [['Stage distribution',summary.stage_breakdown],['Candidate sources',summary.source_breakdown],['Departments',summary.department_breakdown]].map(([label,values])=><section className="surface-card" key={label}><h3>{label}</h3>{Object.entries(values||{}).map(([name,n])=><div className="ats-metric" key={name}><span>{name}</span><progress max={Math.max(1,summary.total_candidates)} value={n}/><strong>{n}</strong></div>)}</section>)}
        <section className="surface-card"><h3>Average time to hire</h3><strong>{summary.average_time_to_hire_days ?? 'Not available'} {summary.average_time_to_hire_days != null ? 'days' : ''}</strong><p>Based on recorded application and hire dates.</p></section>
      </div> : loading ? (
        <div className="surface-card module-loading" style={{ padding: '1.25rem' }} role="status"><span className="module-loading-label">Loading candidates...</span><div className="workspace-skeleton" aria-hidden="true" /><div className="workspace-skeleton" aria-hidden="true" /></div>
      ) : candidates.length === 0 ? (
        <div className="app-empty-state">
          <Briefcase size={28} color="var(--brand-primary)" />
          <strong>{isInterviews?'No interviews match these filters':followUpActive?'No candidates match this follow-up review':'No candidates recorded'}</strong>
          <p style={{ fontSize: '0.9rem' }}>{isInterviews?'Change the date filter or candidate search.':followUpActive?'Change the follow-up age or other filters.':'Add a candidate manually or import a CSV roster.'}</p>
        </div>
      ) : view === 'Pipeline' || view === 'Interviews' ? (
        <div className="ats-board">
          {(view==='Interviews'?['Interview']:STAGES).map(stage=><section key={stage} className="ats-column"><h3>{stage} <small>{candidates.filter(c=>c.stage===stage).length}</small></h3>
            {candidates.filter(c=>c.stage===stage).map(c=><article className="ats-candidate" key={c.id}><button className="ats-name" onClick={()=>setSelected(c)}>{c.full_name}</button><span>{c.role}</span><small>{c.department} · {c.recruiter || 'Unassigned'}</small>{followUpActive&&<small>Last recorded update: {c.updated_at?String(c.updated_at).slice(0,10):'Not recorded'}</small>}{c.interview_date ? <small>Interview: {isInterviews ? String(c.interview_date).slice(0,10) : c.interview_date}</small> : isInterviews ? <small>Interview date not recorded</small> : null}<select aria-label={'Stage for '+c.full_name} className="form-select" value={c.stage} disabled={archived||saving} onChange={e=>handleStageChange(c,e.target.value)}>{STAGES.map(s=><option key={s}>{s}</option>)}</select></article>)}
          </section>)}
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Candidate</th>
                <th>Role &amp; Dept</th>
                <th>Source</th>
                <th>Stage</th>
                <th>Applied</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {candidates.map((c) => (
                <tr key={c.id}>
                  <td>
                    <button className="ats-name" onClick={()=>setSelected(c)}>{c.full_name}</button>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{c.candidate_id} · {c.email}</div>{followUpActive&&<small>Last recorded update: {c.updated_at?String(c.updated_at).slice(0,10):'Not recorded'}</small>}
                  </td>
                  <td>
                    <div>{c.role}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{c.department}</div>
                  </td>
                  <td>{c.source}</td>
                  <td>
                    <select
                      className="form-select"
                      style={{ padding: '0.35rem 0.5rem', fontSize: '0.82rem', width: 'auto' }}
                      value={c.stage}
                      disabled={archived||saving}
                      onChange={(e) => handleStageChange(c, e.target.value)}
                    >
                      {STAGES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{String(c.applied_date).slice(0, 10)}</td>
                  <td>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={saving} onClick={() => archived ? restore(c) : handleDelete(c)} title={archived ? "Restore" : "Archive"}>
                      {archived ? "Restore" : <Trash2 size={14} color="var(--status-danger)" />}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {view !== 'Analytics' && <div className="ats-tabs"><button className="btn btn-secondary btn-sm" disabled={page===0 || loading} onClick={()=>setPage(p=>p-1)}>Previous</button><span>Page {page+1}</span><button className="btn btn-secondary btn-sm" disabled={!agendaHasMore || loading || Boolean(loadError)} onClick={()=>setPage(p=>p+1)}>Next</button></div>}
      {!loading && !loadError && selected && <div className="modal-backdrop" onClick={()=>setSelected(null)}><section className="modal-panel ats-profile" role="dialog" aria-label="Candidate 360" onClick={e=>e.stopPropagation()}><h2>{selected.full_name}</h2><p>Candidate 360 · {selected.candidate_id}</p>{['email','role','department','source','stage','recruiter','applied_date','interview_date','offer_date','hired_date','notes'].map(k=><div className="ats-metric" key={k}><strong>{k.replaceAll('_',' ')}</strong><span>{selected[k] || 'Not recorded'}</span></div>)}{!archived && <InterviewScorecardsPanel key={selected.id} candidateId={selected.id} />}<div className="ats-tabs"><button className="btn btn-secondary" onClick={()=>setSelected(null)}>Close</button><button className="btn btn-primary" disabled={saving} onClick={()=>archived?restore(selected):edit(selected)}>{archived?'Restore':'Edit candidate'}</button></div></section></div>}
      {csvRows && <div className="modal-backdrop"><section className="modal-panel" role="dialog" aria-label="CSV import preview"><h2>Review CSV import</h2><p>{csvRows.length} candidate rows. Existing IDs and emails will be validated by the server.</p>{csvIgnored.length>0&&<p>Columns not imported: {csvIgnored.join(', ')}.</p>}<div className="ats-preview">{csvRows.slice(0,20).map((c,i)=><div key={i}>{i+1}. {c.full_name || 'Missing name'} · {c.email || 'Missing email'} · {c.role}</div>)}</div><div className="ats-tabs"><button className="btn btn-secondary" disabled={saving} onClick={()=>setCsvRows(null)}>Cancel</button><button className="btn btn-primary" disabled={saving} onClick={confirmImport}>Confirm import</button></div></section></div>}
      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={editing ? "Edit candidate" : "Add candidate"}>
            <h2 style={{ fontSize: '1.3rem', marginBottom: '1rem' }}>{editing ? "Edit Candidate" : "Add Candidate"}</h2>
            <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Candidate ID *</label>
                  <input className="form-input" required value={form.candidate_id} onChange={(e) => setForm({ ...form, candidate_id: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Full name *</label>
                  <input className="form-input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Email *</label>
                  <input type="email" className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Applied Date *</label>
                  <input type="date" className="form-input" required value={form.applied_date} onChange={(e) => setForm({ ...form, applied_date: e.target.value })} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Role *</label>
                  <input className="form-input" required value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Department *</label>
                  <input className="form-input" required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Source</label>
                  <input className="form-input" value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Recruiter</label>
                  <input className="form-input" value={form.recruiter} onChange={(e) => setForm({ ...form, recruiter: e.target.value })} />
                </div>
              </div>

              <div className="form-grid-2">{['interview_date','offer_date','hired_date'].map(k=><label key={k} className="form-field">{k.replaceAll('_',' ')}<input type="date" className="form-input" value={form[k] || ''} onChange={e=>setForm({...form,[k]:e.target.value || null})}/></label>)}</div>
              <label className="form-field">Notes<textarea className="form-input" value={form.notes || ''} onChange={e=>setForm({...form,notes:e.target.value})}/></label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : editing ? 'Save changes' : 'Add Candidate'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
