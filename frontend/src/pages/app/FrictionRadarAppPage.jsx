import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, Radar, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

const STATUS_CHOICES = [
  { value: 'open', label: 'Open' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'resolved', label: 'Resolved' },
];

export function FrictionRadarAppPage() {
  const { user } = useAuth();
  const isManager = user?.role === 'manager';
  const [payload, setPayload] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saveNotice, setSaveNotice] = useState('');

  const [recruitmentDays, setRecruitmentDays] = useState(14);
  const [goalDays, setGoalDays] = useState(30);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);

  const [draftStatus, setDraftStatus] = useState('open');
  const [draftOwner, setDraftOwner] = useState('');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadFindings = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(
        `/people-friction?recruitment_stale_days=${recruitmentDays}&goal_stale_days=${goalDays}`
      );
      setPayload(res);
      if (res.findings.length > 0 && !res.findings.some((f) => f.id === selectedId)) {
        setSelectedId(res.findings[0].id);
      }
    } catch (err) {
      setError(err.message || 'Could not load Friction Radar findings.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFindings();
  }, []);

  const filtered = useMemo(() => {
    if (!payload?.findings) return [];
    return payload.findings.filter((f) => {
      const catOk = categoryFilter === 'all' || f.category === categoryFilter;
      const stOk = statusFilter === 'all' || f.action.status === statusFilter;
      return catOk && stOk;
    });
  }, [payload, categoryFilter, statusFilter]);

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
    if (!selected || saving || loading) return;
    setSaving(true);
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
        },
      });
      setSaveNotice('Action saved.');
      await loadFindings();
    } catch (err) {
      setError(err.message || 'Could not update friction action.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="app-page-header">
        <div>
          <div className="module-header-kicker">Operational intelligence</div>
          <h1 className="app-page-title">{isManager ? 'Team Friction Signals' : 'Friction Radar'}</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            {isManager
              ? 'Stalled onboarding tasks and overdue or stale goals for your direct reports.'
              : 'Identify stalled onboarding, aging recruitment candidates and overdue goals with evidence.'}
          </p>
        </div>

        <div className="app-toolbar">
          {!isManager && (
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
          <button type="button" className="btn btn-secondary btn-sm" onClick={loadFindings} disabled={loading || saving || !Number.isInteger(recruitmentDays) || recruitmentDays < 1 || recruitmentDays > 180 || !Number.isInteger(goalDays) || goalDays < 1 || goalDays > 365}>
            <RefreshCw size={14} />
            <span>Run Scan</span>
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

      {payload && (
        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">All Findings</div>
            <div className="kpi-tile-value">{payload.summary.total_findings}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Active Critical</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-danger)' }}>
              {payload.summary.critical_findings}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Active High Priority</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-warning)' }}>
              {payload.summary.high_priority}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Overdue Actions</div>
            <div className="kpi-tile-value">{payload.summary.overdue_actions}</div>
          </div>
        </div>
      )}

      <div className="app-toolbar">
        <select
          className="form-select"
          style={{ width: 'auto', minWidth: 190 }}
          aria-label="Filter by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="all">All categories</option>
          <option value="onboarding_delay">Onboarding delays</option>
          {!isManager && <option value="recruitment_bottleneck">Recruitment bottlenecks</option>}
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
      </div>

      {loading ? (
        <div className="surface-card module-loading" style={{ padding: '1.25rem' }} role="status"><span className="module-loading-label">Scanning records for operational friction...</span><div className="workspace-skeleton" aria-hidden="true" /><div className="workspace-skeleton" aria-hidden="true" /></div>
      ) : filtered.length === 0 ? (
        <div className="app-empty-state">
          <Radar size={28} color="var(--brand-primary)" />
          <strong>No matching friction findings</strong>
          <p style={{ maxWidth: '28rem', fontSize: '0.9rem' }}>
            No findings match the current scan results and filters. Try changing the filters or running a new scan.
          </p>
        </div>
      ) : (
        <div className="radar-workbench">
          <div className="radar-body radar-body--two-col">
            <div className="radar-table-pane">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Finding</th>
                    <th>Severity</th>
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
                        <span className={`status-pill ${item.severity === 'Critical' ? 'status-pill--critical' : item.severity === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                          {item.severity}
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
            </div>

            {selected && (
              <form className="radar-detail-pane" onSubmit={handleSaveAction}>
                <div>
                  <span className={`status-pill ${selected.severity === 'Critical' ? 'status-pill--critical' : selected.severity === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                    {selected.severity}
                  </span>
                  <h3 style={{ fontSize: '1.08rem', marginTop: '0.5rem' }}>{selected.title}</h3>
                </div>

                <div className="radar-detail-box">
                  <div className="radar-detail-label">Evidence</div>
                  <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>{selected.evidence}</p>
                </div>

                <div className="radar-detail-box">
                  <div className="radar-detail-label">Recommended Action</div>
                  <p style={{ fontSize: '0.84rem' }}>{selected.recommended_action}</p>
                </div>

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

                <button type="submit" className="btn btn-primary" disabled={saving || loading}>
                  {saving ? 'Saving...' : 'Save Action'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
