import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Briefcase,
  CheckCircle2,
  Eye,
  Kanban,
  List,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useDebounce } from '../../lib/useDebounce';
import { Avatar, DetailDrawer, KpiCard, PageHeader } from '../../components/workspace/DesignPrimitives';
import { FunnelChart, TrendBarChart } from '../../components/workspace/Charts';
import { TableSkeleton } from '../../components/workspace/Skeleton';
import { PaginationBar } from '../../components/workspace/PaginationBar';

const PAGE_SIZE = 50;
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

function getStagePillClass(stage) {
  switch (stage) {
    case 'Hired':
      return 'status-pill--success';
    case 'Offer':
      return 'status-pill--warning';
    case 'Rejected':
    case 'Withdrawn':
      return 'status-pill--danger';
    default:
      return 'status-pill--info';
  }
}

const CandidateRow = memo(function CandidateRow({ c, onInspect, onStageChange, onDelete }) {
  return (
    <tr>
      <td>
        <div className="user-cell">
          <Avatar name={c.full_name} size="sm" />
          <div>
            <div style={{ fontWeight: 600 }}>{c.full_name}</div>
            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{c.candidate_id} · {c.email}</div>
          </div>
        </div>
      </td>
      <td>
        <div style={{ fontWeight: 500 }}>{c.role}</div>
        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{c.department}</div>
      </td>
      <td>{c.source}</td>
      <td>
        <select
          className="form-select"
          style={{ padding: '0.35rem 0.55rem', fontSize: '0.82rem', width: 'auto' }}
          value={c.stage}
          onChange={(e) => onStageChange(c, e.target.value)}
        >
          {STAGES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </td>
      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{String(c.applied_date).slice(0, 10)}</td>
      <td>
        <div style={{ display: 'flex', gap: '0.3rem' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onInspect(c)} title="Inspect candidate dossier">
            <Eye size={14} />
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDelete(c)} title="Delete candidate">
            <Trash2 size={14} color="var(--status-danger)" />
          </button>
        </div>
      </td>
    </tr>
  );
});

export function RecruitmentPage() {
  const [candidates, setCandidates] = useState([]);
  const [summary, setSummary] = useState(null);
  const [stageFilter, setStageFilter] = useState('All');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [viewMode, setViewMode] = useState('table');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedCandidate, setSelectedCandidate] = useState(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_CANDIDATE);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async (forceRefresh = false, targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const cacheTtlMs = forceRefresh ? 0 : 15000;
      const params = new URLSearchParams();
      if (stageFilter !== 'All') params.set('stage', stageFilter);
      if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
      params.set('skip', String(targetPage * PAGE_SIZE));
      params.set('limit', String(PAGE_SIZE + 1));
      const [list, sum] = await Promise.all([
        apiRequest(`/candidates?${params.toString()}`, { cacheTtlMs }),
        apiRequest('/recruitment/summary', { cacheTtlMs }),
      ]);
      setHasMore(list.length > PAGE_SIZE);
      setCandidates(list.slice(0, PAGE_SIZE));
      setSummary(sum);
    } catch (err) {
      setError(err.message || 'Could not load recruitment pipeline.');
    } finally {
      setLoading(false);
    }
  }, [stageFilter, debouncedSearch, page]);

  useEffect(() => {
    setPage(0);
  }, [stageFilter, debouncedSearch]);

  useEffect(() => {
    loadData(false, page);
  }, [loadData, page]);

  const candidatesByStage = useMemo(() => {
    const grouped = {};
    for (const st of STAGES) grouped[st] = [];
    for (const c of candidates) {
      if (grouped[c.stage]) grouped[c.stage].push(c);
      else grouped.Applied.push(c);
    }
    return grouped;
  }, [candidates]);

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
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'Could not add candidate.');
    } finally {
      setSaving(false);
    }
  };

  const handleStageChange = useCallback(async (cand, nextStage) => {
    setError('');
    setNotice('');
    const previousCandidates = candidates;
    setCandidates((prev) => prev.map((item) => (item.id === cand.id ? { ...item, stage: nextStage } : item)));
    setSelectedCandidate((prev) => (prev && prev.id === cand.id ? { ...prev, stage: nextStage } : prev));
    try {
      const updated = await apiRequest(`/candidates/${cand.id}`, {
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
      setSelectedCandidate((prev) => (prev && prev.id === updated.id ? updated : prev));
      setNotice(`Moved ${cand.full_name} to ${nextStage}.`);
      const sum = await apiRequest('/recruitment/summary', { cacheTtlMs: 0 });
      setSummary(sum);
    } catch (err) {
      setCandidates(previousCandidates);
      setError(err.message || 'Could not update candidate stage.');
    }
  }, [candidates]);

  const handleDelete = useCallback(async (cand) => {
    if (!window.confirm(`Delete candidate ${cand.full_name}?`)) return;
    try {
      await apiRequest(`/candidates/${cand.id}`, { method: 'DELETE' });
      if (selectedCandidate?.id === cand.id) setSelectedCandidate(null);
      setNotice(`Removed ${cand.full_name}.`);
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'Could not delete candidate.');
    }
  }, [loadData, page, selectedCandidate?.id]);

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
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'CSV import failed.');
    }
  };

  return (
    <>
      <PageHeader
        breadcrumb={['Workforce & Talent', 'Recruitment & ATS']}
        kicker="Talent Acquisition"
        title="Recruitment & ATS"
        count={summary?.total_candidates ?? candidates.length}
        description="Hiring pipeline conversion, candidate dossiers, stage progression and validated CSV imports."
        actions={
          <>
            <label className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
              <Upload size={14} />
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

      {summary && (
        <>
          <div className="app-kpi-grid">
            <KpiCard
              label="Total Candidates"
              value={summary.total_candidates}
              sub="All recorded applicants"
              icon={Users}
              tone="brand"
            />
            <KpiCard
              label="Open Pipeline"
              value={summary.open_pipeline}
              sub="Applied · Screening · Interview · Offer"
              icon={Briefcase}
              tone="amber"
            />
            <KpiCard
              label="Hired Candidates"
              value={summary.hired_candidates}
              sub={summary.average_time_to_hire_days !== null ? `Avg ${summary.average_time_to_hire_days}d to hire` : 'Time-to-hire pending'}
              icon={UserCheck}
              tone="success"
              valueColor="var(--status-success)"
            />
            <KpiCard
              label="Hire Conversion"
              value={`${summary.hire_conversion_rate}%`}
              sub={`${summary.recent_hires_90_days ?? 0} hired in last 90d`}
              icon={TrendingUp}
              tone="brand"
              ringPercent={summary.hire_conversion_rate}
            />
          </div>

          <div className="editorial-split-grid">
            <FunnelChart
              title="Stage Reach & Conversion"
              subtitle="Live pipeline throughput from Applied to Hired"
              stageReach={summary.funnel_intelligence?.stage_reach || {}}
              stageConversion={summary.funnel_intelligence?.stage_conversion || {}}
            />
            <TrendBarChart
              title="Monthly Applications"
              subtitle="Candidate inflow over the past 6 months"
              data={summary.monthly_applications || []}
              accent="var(--signal-amber)"
            />
          </div>
        </>
      )}

      <div className="app-toolbar-card">
        <form
          className="app-toolbar"
          onSubmit={(e) => {
            e.preventDefault();
            loadData(true, page);
          }}
        >
          <input
            type="search"
            className="form-input"
            style={{ width: 255, padding: '0.48rem 0.75rem', fontSize: '0.86rem' }}
            placeholder="Search candidates, role, source..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="form-select"
            style={{ width: 'auto', padding: '0.48rem 0.75rem', fontSize: '0.86rem' }}
            value={stageFilter}
            onChange={(e) => setStageFilter(e.target.value)}
          >
            <option value="All">All stages</option>
            {STAGES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
          <button type="submit" className="btn btn-secondary btn-sm">Filter</button>
          {(search || stageFilter !== 'All') && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearch('');
                setStageFilter('All');
              }}
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          )}
        </form>

        <div className="segmented-control" role="group" aria-label="View mode">
          <button
            type="button"
            className={`segmented-btn ${viewMode === 'table' ? 'is-active' : ''}`}
            onClick={() => setViewMode('table')}
          >
            <List size={14} />
            <span>Table</span>
          </button>
          <button
            type="button"
            className={`segmented-btn ${viewMode === 'board' ? 'is-active' : ''}`}
            onClick={() => setViewMode('board')}
          >
            <Kanban size={14} />
            <span>Pipeline Board</span>
          </button>
        </div>
      </div>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : candidates.length === 0 ? (
        <div className="app-empty-state">
          <Briefcase size={28} color="var(--brand-primary)" />
          <strong>No candidates recorded</strong>
          <p style={{ fontSize: '0.9rem' }}>Add a candidate manually or import a CSV roster.</p>
        </div>
      ) : viewMode === 'board' ? (
        <div className="kanban-board">
          {STAGES.slice(0, 5).map((stage) => (
            <div key={stage} className="kanban-col">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem' }}>
                <strong style={{ fontSize: '0.84rem' }}>{stage}</strong>
                <span className="app-count-badge">{candidatesByStage[stage]?.length ?? 0}</span>
              </div>
              {(candidatesByStage[stage] || []).map((c) => (
                <div key={c.id} className="kanban-card">
                  <div className="user-cell">
                    <Avatar name={c.full_name} size="sm" />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.full_name}</div>
                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>{c.role}</div>
                    </div>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                    <span>{c.department}</span>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => setSelectedCandidate(c)} style={{ padding: '0.2rem 0.45rem' }}>
                      Details
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ))}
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
                <CandidateRow
                  key={c.id}
                  c={c}
                  onInspect={setSelectedCandidate}
                  onStageChange={handleStageChange}
                  onDelete={handleDelete}
                />
              ))}
            </tbody>
          </table>
          <PaginationBar
            page={page}
            pageSize={PAGE_SIZE}
            hasMore={hasMore}
            onPageChange={setPage}
          />
        </div>
      )}

      <DetailDrawer
        open={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidate(null)}
        title={selectedCandidate?.full_name || ''}
        subtitle={selectedCandidate ? `${selectedCandidate.role} · ${selectedCandidate.department}` : ''}
        headerBadge={
          selectedCandidate && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Avatar name={selectedCandidate.full_name} size="md" />
              <span className={`status-pill ${getStagePillClass(selectedCandidate.stage)}`}>
                {selectedCandidate.stage}
              </span>
              <span className="app-count-badge">{selectedCandidate.candidate_id}</span>
            </div>
          )
        }
      >
        {selectedCandidate && (
          <>
            <div className="radar-detail-box" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem', fontSize: '0.84rem' }}>
              <div>
                <div className="radar-detail-label">Email</div>
                <div style={{ wordBreak: 'break-word' }}>{selectedCandidate.email}</div>
              </div>
              <div>
                <div className="radar-detail-label">Source</div>
                <div>{selectedCandidate.source}</div>
              </div>
              <div>
                <div className="radar-detail-label">Recruiter</div>
                <div>{selectedCandidate.recruiter || 'Unassigned'}</div>
              </div>
              <div>
                <div className="radar-detail-label">Applied Date</div>
                <div>{String(selectedCandidate.applied_date).slice(0, 10)}</div>
              </div>
            </div>

            <div className="radar-detail-box">
              <div className="radar-detail-label">Recruitment Timeline</div>
              <div style={{ display: 'grid', gap: '0.4rem', fontSize: '0.82rem' }}>
                <div><strong>Applied:</strong> {String(selectedCandidate.applied_date).slice(0, 10)}</div>
                <div><strong>Interview:</strong> {selectedCandidate.interview_date ? String(selectedCandidate.interview_date).slice(0, 10) : 'Not scheduled'}</div>
                <div><strong>Offer:</strong> {selectedCandidate.offer_date ? String(selectedCandidate.offer_date).slice(0, 10) : 'Pending'}</div>
                <div><strong>Hired:</strong> {selectedCandidate.hired_date ? String(selectedCandidate.hired_date).slice(0, 10) : '—'}</div>
              </div>
            </div>

            {selectedCandidate.notes && (
              <div className="radar-detail-box">
                <div className="radar-detail-label">Recruiter Notes</div>
                <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{selectedCandidate.notes}</p>
              </div>
            )}

            <div className="form-field">
              <label className="form-label">Update Pipeline Stage</label>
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
          </>
        )}
      </DetailDrawer>

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Add candidate">
            <h2 style={{ fontSize: '1.3rem', marginBottom: '1rem' }}>Add Candidate</h2>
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
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Add Candidate'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
