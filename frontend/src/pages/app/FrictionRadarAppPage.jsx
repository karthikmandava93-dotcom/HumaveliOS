import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Clock, Flame, Radar, RefreshCw, RotateCcw } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { Avatar, KpiCard, PageHeader } from '../../components/workspace/DesignPrimitives';
import { TableSkeleton } from '../../components/workspace/Skeleton';
import { PaginationBar } from '../../components/workspace/PaginationBar';

const PAGE_SIZE = 25;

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
  const [page, setPage] = useState(0);
  const [selectedId, setSelectedId] = useState(null);

  const [draftStatus, setDraftStatus] = useState('open');
  const [draftOwner, setDraftOwner] = useState('');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadFindings = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(
        `/people-friction?recruitment_stale_days=${recruitmentDays}&goal_stale_days=${goalDays}`,
        { cacheTtlMs: forceRefresh ? 0 : 15000 }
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
  }, [recruitmentDays, goalDays, selectedId]);

  useEffect(() => {
    loadFindings(false);
  }, []);

  const filtered = useMemo(() => {
    if (!payload?.findings) return [];
    return payload.findings.filter((f) => {
      const catOk = categoryFilter === 'all' || f.category === categoryFilter;
      const stOk = statusFilter === 'all' || f.action.status === statusFilter;
      return catOk && stOk;
    });
  }, [payload, categoryFilter, statusFilter]);

  useEffect(() => {
    setPage(0);
  }, [categoryFilter, statusFilter]);

  const pagedFindings = useMemo(
    () => filtered.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [filtered, page]
  );

  const selected = useMemo(() => {
    if (!payload?.findings) return null;
    return payload.findings.find((f) => f.id === selectedId) || filtered[0] || null;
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
    if (!selected) return;
    setSaving(true);
    setSaveNotice('');
    setError('');
    try {
      const updatedAction = await apiRequest(`/people-friction/actions/${encodeURIComponent(selected.id)}`, {
        method: 'PUT',
        body: {
          status: draftStatus,
          owner: draftOwner || null,
          due_date: draftDueDate || null,
          notes: draftNotes || null,
        },
      });
      setPayload((prev) =>
        prev
          ? {
              ...prev,
              findings: prev.findings.map((f) =>
                f.id === selected.id ? { ...f, action: updatedAction } : f
              ),
            }
          : prev
      );
      setSaveNotice('Action saved.');
    } catch (err) {
      setError(err.message || 'Could not update friction action.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <PageHeader
        breadcrumb={['Command', isManager ? 'Team Friction' : 'Friction Radar']}
        kicker="Operational Risk Intelligence"
        title={isManager ? 'Team Friction Radar' : 'People Friction Radar'}
        count={payload?.summary?.total_findings ?? 0}
        description={
          isManager
            ? 'Direct-report onboarding delays and goal follow-ups detected from live team records.'
            : 'Cross-functional onboarding delays, hiring pipeline bottlenecks and stale performance goals with owner triage.'
        }
        actions={
          <div className="app-toolbar">
            {!isManager && (
              <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span>Hiring (d)</span>
                <input
                  type="number"
                  min={1}
                  max={180}
                  className="form-input"
                  style={{ width: 68, padding: '0.42rem 0.55rem' }}
                  value={recruitmentDays}
                  onChange={(e) => setRecruitmentDays(Number(e.target.value) || 14)}
                />
              </label>
            )}
            <label style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span>Goals (d)</span>
              <input
                type="number"
                min={1}
                max={365}
                className="form-input"
                style={{ width: 68, padding: '0.42rem 0.55rem' }}
                value={goalDays}
                onChange={(e) => setGoalDays(Number(e.target.value) || 30)}
              />
            </label>
            <button type="button" className="btn btn-primary btn-sm" onClick={() => loadFindings(true)}>
              <RefreshCw size={14} />
              <span>Run Scan</span>
            </button>
          </div>
        }
      />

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
          <KpiCard
            label="Total Findings"
            value={payload.summary.total_findings}
            sub="Active operational signals"
            icon={Radar}
            tone="brand"
          />
          <KpiCard
            label="Critical Severity"
            value={payload.summary.critical_findings}
            sub="Immediate escalation required"
            icon={Flame}
            tone="danger"
            valueColor="var(--status-danger)"
          />
          <KpiCard
            label="High Priority"
            value={payload.summary.high_priority}
            sub="SLA threshold approaching"
            icon={AlertTriangle}
            tone="amber"
            valueColor="var(--status-warning)"
          />
          <KpiCard
            label="Overdue Actions"
            value={payload.summary.overdue_actions}
            sub="Past assigned action due date"
            icon={Clock}
            tone="danger"
          />
        </div>
      )}

      <div className="app-toolbar-card">
        <div className="app-toolbar">
          <select
            className="form-select"
            style={{ width: 'auto', minWidth: 190, padding: '0.48rem 0.75rem', fontSize: '0.85rem' }}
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
            style={{ width: 'auto', minWidth: 160, padding: '0.48rem 0.75rem', fontSize: '0.85rem' }}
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

          {(categoryFilter !== 'all' || statusFilter !== 'all') && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setCategoryFilter('all');
                setStatusFilter('all');
              }}
            >
              <RotateCcw size={13} />
              <span>Reset</span>
            </button>
          )}
        </div>

        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
          {filtered.length} matching signal(s)
        </span>
      </div>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : filtered.length === 0 ? (
        <div className="app-empty-state">
          <Radar size={28} color="var(--brand-primary)" />
          <strong>No active friction findings</strong>
          <p style={{ maxWidth: '28rem', fontSize: '0.9rem' }}>
            Under your current thresholds ({recruitmentDays}d hiring, {goalDays}d goals), no overdue
            onboarding tasks, stalled candidates or overdue goals were detected.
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
                  {pagedFindings.map((item) => (
                    <tr
                      key={item.id}
                      className={`radar-finding-row ${selected?.id === item.id ? 'is-selected' : ''}`}
                      onClick={() => setSelectedId(item.id)}
                    >
                      <td>
                        <div className="user-cell">
                          <Avatar name={item.subject_name || item.title} size="sm" />
                          <div>
                            <div style={{ fontWeight: 600 }}>{item.title}</div>
                            <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                              {item.subject_name} · {item.elapsed_days}d elapsed
                            </div>
                          </div>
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
              <PaginationBar
                page={page}
                pageSize={PAGE_SIZE}
                totalItems={filtered.length}
                onPageChange={setPage}
              />
            </div>

            {selected && (
              <form className="radar-detail-pane" onSubmit={handleSaveAction}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                  <span className={`status-pill ${selected.severity === 'Critical' ? 'status-pill--critical' : selected.severity === 'High' ? 'status-pill--high' : 'status-pill--info'}`}>
                    {selected.severity}
                  </span>
                  <span className="app-count-badge">{selected.elapsed_days}d elapsed</span>
                </div>
                <h3 style={{ fontSize: '1.08rem' }}>{selected.title}</h3>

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

                <button type="submit" className="btn btn-primary" disabled={saving}>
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
