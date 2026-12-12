import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Briefcase,
  Calendar,
  Eye,
  Filter,
  Plus,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  AlertBanner,
  Drawer,
  EmptyPanel,
  FilterChip,
  LoadingPanel,
  Modal,
  PageHeader,
  PersonCell,
  ResetFiltersButton,
  SearchInput,
  StatusBadge,
  ViewTabs,
} from '../../components/workspace/WorkspaceUI';
import { apiRequest } from '../../lib/api';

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

function getStageTone(stage) {
  switch (stage) {
    case 'Hired':
      return 'success';
    case 'Offer':
    case 'Interview':
      return 'info';
    case 'Screening':
      return 'warning';
    case 'Rejected':
    case 'Withdrawn':
      return 'danger';
    default:
      return 'neutral';
  }
}

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

export function RecruitmentPage() {
  const [candidates, setCandidates] = useState([]);
  const [summary, setSummary] = useState(null);
  const [viewMode, setViewMode] = useState('table');
  const [stageFilter, setStageFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_CANDIDATE);
  const [saving, setSaving] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [candSchedule, setCandSchedule] = useState({ interview_date: '', offer_date: '', notes: '' });
  const [scheduleSaving, setScheduleSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (stageFilter !== 'All') params.set('stage', stageFilter);
      const q = params.toString() ? `?${params.toString()}` : '';
      const [list, sum] = await Promise.all([
        apiRequest(`/candidates${q}`),
        apiRequest('/recruitment/summary'),
      ]);
      setCandidates(list);
      setSummary(sum);
      setSelectedCandidate((prev) => {
        const next = prev ? list.find((c) => c.id === prev.id) || null : null;
        if (next) {
          setCandSchedule({
            interview_date: next.interview_date ? String(next.interview_date).slice(0, 10) : '',
            offer_date: next.offer_date ? String(next.offer_date).slice(0, 10) : '',
            notes: next.notes || '',
          });
        }
        return next;
      });
    } catch (err) {
      setError(err.message || 'Could not load recruitment pipeline.');
    } finally {
      setLoading(false);
    }
  }, [stageFilter]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredCandidates = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return candidates;
    return candidates.filter(
      (c) =>
        (c.full_name || '').toLowerCase().includes(q) ||
        (c.candidate_id || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.role || '').toLowerCase().includes(q) ||
        (c.department || '').toLowerCase().includes(q) ||
        (c.source || '').toLowerCase().includes(q)
    );
  }, [candidates, search]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/candidates', {
        method: 'POST',
        body: {
          ...form,
          recruiter: form.recruiter.trim() || null,
          notes: form.notes.trim() || null,
        },
      });
      setModalOpen(false);
      setForm(EMPTY_CANDIDATE);
      setNotice('Candidate added to pipeline.');
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not add candidate.');
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = async (cand, nextStage) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/candidates/${cand.id}`, {
        method: 'PUT',
        body: {
          candidate_id: cand.candidate_id,
          full_name: cand.full_name,
          email: cand.email,
          role: cand.role,
          department: cand.department,
          source: cand.source,
          stage: nextStage,
          applied_date: String(cand.applied_date).slice(0, 10),
          interview_date: cand.interview_date ? String(cand.interview_date).slice(0, 10) : null,
          offer_date: cand.offer_date ? String(cand.offer_date).slice(0, 10) : null,
          hired_date:
            nextStage === 'Hired'
              ? cand.hired_date
                ? String(cand.hired_date).slice(0, 10)
                : new Date().toISOString().slice(0, 10)
              : cand.hired_date
                ? String(cand.hired_date).slice(0, 10)
                : null,
          recruiter: cand.recruiter,
          notes: cand.notes,
        },
      });
      setNotice(`Moved ${cand.full_name} to ${nextStage}.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not update candidate stage.');
    }
  };

  const openCandidateDrawer = (cand) => {
    setSelectedCandidate(cand);
    setCandSchedule({
      interview_date: cand.interview_date ? String(cand.interview_date).slice(0, 10) : '',
      offer_date: cand.offer_date ? String(cand.offer_date).slice(0, 10) : '',
      notes: cand.notes || '',
    });
  };

  const handleSaveSchedule = async (e) => {
    e.preventDefault();
    if (!selectedCandidate) return;
    setScheduleSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/candidates/${selectedCandidate.id}`, {
        method: 'PUT',
        body: {
          candidate_id: selectedCandidate.candidate_id,
          full_name: selectedCandidate.full_name,
          email: selectedCandidate.email,
          role: selectedCandidate.role,
          department: selectedCandidate.department,
          source: selectedCandidate.source,
          stage: selectedCandidate.stage,
          applied_date: String(selectedCandidate.applied_date).slice(0, 10),
          interview_date: candSchedule.interview_date || null,
          offer_date: candSchedule.offer_date || null,
          hired_date: selectedCandidate.hired_date ? String(selectedCandidate.hired_date).slice(0, 10) : null,
          recruiter: selectedCandidate.recruiter,
          notes: candSchedule.notes.trim() || null,
        },
      });
      setNotice(`Saved timeline & notes for ${selectedCandidate.full_name}.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not update candidate schedule.');
    } finally {
      setScheduleSaving(false);
    }
  };

  const handleDelete = async (cand) => {
    if (!window.confirm(`Delete candidate ${cand.full_name}?`)) return;
    try {
      await apiRequest(`/candidates/${cand.id}`, { method: 'DELETE' });
      if (selectedCandidate?.id === cand.id) setSelectedCandidate(null);
      setNotice(`Removed ${cand.full_name}.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not delete candidate.');
    }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length < 2) {
        setError('CSV must include a header row and at least one candidate row.');
        return;
      }
      const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase());
      const rows = lines.slice(1).map((line) => {
        const vals = parseCsvLine(line);
        const obj = {};
        headers.forEach((h, idx) => {
          obj[h] = vals[idx] || '';
        });
        return {
          candidate_id: obj.candidate_id || `CAND-${Math.floor(1000 + Math.random() * 9000)}`,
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
      const res = await apiRequest('/candidates/import', { method: 'POST', body: rows });
      setNotice(
        `Imported ${res.imported} candidate(s); ${res.failed} failed.${res.errors?.length ? ` First error: ${res.errors[0]}` : ''}`
      );
      await loadData();
    } catch (err) {
      setError(err.message || 'CSV import failed.');
    }
  };

  const hasFilters = stageFilter !== 'All' || search.trim() !== '';

  return (
    <>
      <PageHeader
        title="Recruitment & ATS"
        count={filteredCandidates.length}
        subtitle="Track applicant stages, validated CSV imports and hiring funnel conversion."
        actions={
          <>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={13} />
              <span>Import CSV</span>
              <input type="file" accept=".csv" onChange={handleCsvUpload} style={{ display: 'none' }} />
            </label>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
              <Plus size={14} />
              <span>Add Candidate</span>
            </button>
          </>
        }
      />

      <AlertBanner tone="error" message={error} />
      <AlertBanner tone="success" message={notice} />

      {summary && (
        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Total Candidates</div>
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

      <div className="ws-controls-bar">
        <div className="ws-filter-bar">
          <ViewTabs
            value={viewMode}
            onChange={setViewMode}
            options={[
              { id: 'table', label: 'Table' },
              { id: 'board', label: 'Board' },
              { id: 'list', label: 'List' },
            ]}
          />

          <FilterChip icon={Filter} label="Stage">
            <select
              aria-label="Filter by candidate stage"
              value={stageFilter}
              onChange={(e) => setStageFilter(e.target.value)}
            >
              <option value="All">All</option>
              {STAGES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </FilterChip>

          {hasFilters && (
            <ResetFiltersButton
              onClick={() => {
                setStageFilter('All');
                setSearch('');
              }}
            />
          )}
        </div>

        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search candidate, role, source..."
        />
      </div>

      {loading ? (
        <LoadingPanel message="Loading candidates..." />
      ) : filteredCandidates.length === 0 ? (
        <EmptyPanel
          icon={Briefcase}
          title="No candidates recorded"
          description="Add a candidate manually or import a CSV roster."
        />
      ) : viewMode === 'board' ? (
        <div className="ws-board-grid">
          {STAGES.filter((s) => stageFilter === 'All' || stageFilter === s).map((stage) => {
            const items = filteredCandidates.filter((c) => c.stage === stage);
            return (
              <div key={stage} className="ws-board-col">
                <div className="ws-board-col-header">
                  <span>{stage}</span>
                  <span className="ws-header-count" style={{ fontSize: '0.78rem' }}>{items.length}</span>
                </div>
                {items.length === 0 ? (
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', padding: '0.4rem 0.25rem' }}>
                    No candidates
                  </div>
                ) : (
                  items.map((c) => (
                    <div key={c.id} className="ws-board-card">
                      <PersonCell name={c.full_name} subtitle={`${c.role} · ${c.department}`} />
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                        {c.source} · Applied {String(c.applied_date).slice(0, 10)}
                      </div>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', marginTop: '0.2rem' }}>
                        <select
                          className="form-select"
                          style={{ height: 28, fontSize: '0.76rem', padding: '0 0.4rem' }}
                          value={c.stage}
                          onChange={(e) => handleStageChange(c, e.target.value)}
                          aria-label={`Stage for ${c.full_name}`}
                        >
                          {STAGES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                        <button
                          type="button"
                          className="ws-icon-btn ws-icon-btn--ghost"
                          onClick={() => openCandidateDrawer(c)}
                          title="View details"
                        >
                          <Eye size={14} />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            );
          })}
        </div>
      ) : viewMode === 'list' ? (
        <div className="ws-list-stack">
          {filteredCandidates.map((c) => (
            <div key={c.id} className="ws-list-row">
              <PersonCell name={c.full_name} subtitle={`${c.candidate_id} · ${c.email}`} />
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {c.role} · {c.department}
                </span>
                <StatusBadge label={c.stage} tone={getStageTone(c.stage)} />
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  <button
                    type="button"
                    className="ws-icon-btn ws-icon-btn--ghost"
                    onClick={() => openCandidateDrawer(c)}
                    title="View details"
                  >
                    <Eye size={14} />
                  </button>
                  <button
                    type="button"
                    className="ws-icon-btn ws-icon-btn--ghost ws-icon-btn--danger"
                    onClick={() => handleDelete(c)}
                    title="Delete candidate"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th><span className="ws-th-inner"><Users size={13} /> Candidate</span></th>
                <th><span className="ws-th-inner"><Briefcase size={13} /> Role &amp; Dept</span></th>
                <th>Source</th>
                <th>Stage</th>
                <th><span className="ws-th-inner"><Calendar size={13} /> Applied</span></th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredCandidates.map((c) => (
                <tr key={c.id}>
                  <td>
                    <PersonCell name={c.full_name} subtitle={`${c.candidate_id} · ${c.email}`} />
                  </td>
                  <td>
                    <div style={{ fontWeight: 500 }}>{c.role}</div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{c.department}</div>
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{c.source}</td>
                  <td>
                    <select
                      className="form-select"
                      style={{ height: 30, padding: '0 0.5rem', fontSize: '0.8rem', width: 'auto' }}
                      value={c.stage}
                      onChange={(e) => handleStageChange(c, e.target.value)}
                      aria-label={`Stage for ${c.full_name}`}
                    >
                      {STAGES.map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {String(c.applied_date).slice(0, 10)}
                  </td>
                  <td>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.25rem' }}>
                      <button
                        type="button"
                        className="ws-icon-btn ws-icon-btn--ghost"
                        onClick={() => openCandidateDrawer(c)}
                        title="View details"
                        aria-label={`View ${c.full_name}`}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        className="ws-icon-btn ws-icon-btn--ghost ws-icon-btn--danger"
                        onClick={() => handleDelete(c)}
                        title="Delete candidate"
                        aria-label={`Delete ${c.full_name}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Drawer
        open={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidate(null)}
        title={selectedCandidate?.full_name || 'Candidate'}
        subtitle={selectedCandidate ? `${selectedCandidate.candidate_id} · ${selectedCandidate.email}` : ''}
        badges={
          selectedCandidate && (
            <StatusBadge label={selectedCandidate.stage} tone={getStageTone(selectedCandidate.stage)} />
          )
        }
      >
        {selectedCandidate && (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.85rem', fontSize: '0.84rem' }}>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Role</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedCandidate.role}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Department</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedCandidate.department}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Source</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedCandidate.source}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Recruiter</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{selectedCandidate.recruiter || '—'}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Applied Date</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>{String(selectedCandidate.applied_date).slice(0, 10)}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Hired Date</div>
                <div style={{ fontWeight: 600, marginTop: '0.15rem' }}>
                  {selectedCandidate.hired_date ? String(selectedCandidate.hired_date).slice(0, 10) : '—'}
                </div>
              </div>
            </div>

            <div className="form-field">
              <label className="form-label">Update Stage</label>
              <select
                className="form-select"
                value={selectedCandidate.stage}
                onChange={(e) => handleStageChange(selectedCandidate, e.target.value)}
              >
                {STAGES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <form
              onSubmit={handleSaveSchedule}
              style={{
                paddingTop: '0.85rem',
                borderTop: '1px solid var(--border-subtle)',
                display: 'grid',
                gap: '0.8rem',
              }}
            >
              <div style={{ fontSize: '0.74rem', fontWeight: 600, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                Interview &amp; Offer Timeline
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Interview Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={candSchedule.interview_date}
                    onChange={(e) => setCandSchedule((s) => ({ ...s, interview_date: e.target.value }))}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Offer Date</label>
                  <input
                    type="date"
                    className="form-input"
                    value={candSchedule.offer_date}
                    onChange={(e) => setCandSchedule((s) => ({ ...s, offer_date: e.target.value }))}
                  />
                </div>
              </div>
              <div className="form-field">
                <label className="form-label">Evaluation Notes</label>
                <textarea
                  rows={3}
                  className="form-textarea"
                  placeholder="Interview panel feedback, availability, compensation expectations..."
                  value={candSchedule.notes}
                  onChange={(e) => setCandSchedule((s) => ({ ...s, notes: e.target.value }))}
                />
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary btn-sm" disabled={scheduleSaving}>
                  {scheduleSaving ? 'Saving...' : 'Save Timeline & Notes'}
                </button>
              </div>
            </form>
          </>
        )}
      </Drawer>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add Candidate"
        subtitle="Add an applicant to the recruitment pipeline."
      >
        <form onSubmit={handleCreate} style={{ display: 'grid', gap: '0.85rem' }}>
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
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Add Candidate'}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
