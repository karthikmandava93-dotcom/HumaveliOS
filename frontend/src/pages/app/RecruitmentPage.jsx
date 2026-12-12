import { memo, useCallback, useEffect, useState } from 'react';
import { AlertCircle, Briefcase, CheckCircle2, Plus, Trash2, Upload } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useDebounce } from '../../lib/useDebounce';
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

const CandidateRow = memo(function CandidateRow({ c, onStageChange, onDelete }) {
  return (
    <tr>
      <td>
        <div style={{ fontWeight: 600 }}>{c.full_name}</div>
        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>{c.candidate_id} · {c.email}</div>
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
          onChange={(e) => onStageChange(c, e.target.value)}
        >
          {STAGES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
      </td>
      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{String(c.applied_date).slice(0, 10)}</td>
      <td>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDelete(c)} title="Delete">
          <Trash2 size={14} color="var(--status-danger)" />
        </button>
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
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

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

  const handleStageChange = async (cand, nextStage) => {
    setError('');
    setNotice('');
    const previousCandidates = candidates;
    setCandidates((prev) => prev.map((item) => (item.id === cand.id ? { ...item, stage: nextStage } : item)));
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
      const sum = await apiRequest('/recruitment/summary', { cacheTtlMs: 0 });
      setSummary(sum);
    } catch (err) {
      setCandidates(previousCandidates);
      setError(err.message || 'Could not update candidate stage.');
    }
  };

  const handleDelete = async (cand) => {
    if (!window.confirm(`Delete candidate ${cand.full_name}?`)) return;
    try {
      await apiRequest(`/candidates/${cand.id}`, { method: 'DELETE' });
      setNotice(`Removed ${cand.full_name}.`);
      await loadData(true, page);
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
      await loadData(true, page);
    } catch (err) {
      setError(err.message || 'CSV import failed.');
    }
  };

  return (
    <>
      <div className="app-page-header">
        <div>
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
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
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
          style={{ maxWidth: 280 }}
          placeholder="Search candidates, role, source..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select className="form-select" style={{ width: 'auto' }} value={stageFilter} onChange={(e) => setStageFilter(e.target.value)}>
          <option value="All">All stages</option>
          {STAGES.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <button type="submit" className="btn btn-secondary btn-sm">Filter</button>
      </form>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : candidates.length === 0 ? (
        <div className="app-empty-state">
          <Briefcase size={28} color="var(--brand-primary)" />
          <strong>No candidates recorded</strong>
          <p style={{ fontSize: '0.9rem' }}>Add a candidate manually or import a CSV roster.</p>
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
