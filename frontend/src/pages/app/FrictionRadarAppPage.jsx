import { useCallback, useEffect, useMemo, useState } from 'react';
import { Filter, Radar, RefreshCw, ShieldAlert, UserCheck } from 'lucide-react';
import {
  AlertBanner,
  EmptyPanel,
  FilterChip,
  LoadingPanel,
  PageHeader,
  ResetFiltersButton,
  SearchInput,
  StatusBadge,
} from '../../components/workspace/WorkspaceUI';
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
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedId, setSelectedId] = useState(null);

  const [draftStatus, setDraftStatus] = useState('open');
  const [draftOwner, setDraftOwner] = useState('');
  const [draftDueDate, setDraftDueDate] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const loadFindings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest(
        `/people-friction?recruitment_stale_days=${recruitmentDays}&goal_stale_days=${goalDays}`
      );
      setPayload(res);
      setSelectedId((prev) =>
        res.findings.length > 0 && res.findings.some((f) => f.id === prev)
          ? prev
          : res.findings[0]?.id || null
      );
    } catch (err) {
      setError(err.message || 'Could not load Friction Radar findings.');
    } finally {
      setLoading(false);
    }
  }, [goalDays, recruitmentDays]);

  useEffect(() => {
    loadFindings();
  }, [loadFindings]);

  const filtered = useMemo(() => {
    if (!payload?.findings) return [];
    const q = searchQuery.trim().toLowerCase();
    return payload.findings.filter((f) => {
      const catOk = categoryFilter === 'all' || f.category === categoryFilter;
      const stOk = statusFilter === 'all' || f.action.status === statusFilter;
      if (!catOk || !stOk) return false;
      if (!q) return true;
      return (
        (f.title || '').toLowerCase().includes(q) ||
        (f.subject_name || '').toLowerCase().includes(q) ||
        (f.evidence || '').toLowerCase().includes(q) ||
        (f.action?.owner || '').toLowerCase().includes(q)
      );
    });
  }, [payload, categoryFilter, statusFilter, searchQuery]);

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
  }, [selected]);

  const handleSaveAction = async (e) => {
    e.preventDefault();
    if (!selected) return;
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

  const hasFilters = categoryFilter !== 'all' || statusFilter !== 'all' || searchQuery.trim() !== '';

  return (
    <>
      <PageHeader
        title={isManager ? 'Team Friction Signals' : 'Friction Radar'}
        count={payload?.summary?.total_findings ?? undefined}
        subtitle={
          isManager
            ? 'Stalled onboarding tasks and overdue or stale goals for your direct reports.'
            : 'Surface stalled onboarding, aging candidates and overdue goals with accountable owners.'
        }
        actions={
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {!isManager && (
              <label className="ws-filter-chip">
                <span>Hiring stale (d)</span>
                <input
                  type="number"
                  min={1}
                  max={180}
                  style={{ width: 48, border: 'none', background: 'transparent', fontWeight: 600, fontSize: '0.8rem', outline: 'none' }}
                  value={recruitmentDays}
                  onChange={(e) => setRecruitmentDays(Number(e.target.value) || 14)}
                />
              </label>
            )}
            <label className="ws-filter-chip">
              <span>Goal stale (d)</span>
              <input
                type="number"
                min={1}
                max={365}
                style={{ width: 48, border: 'none', background: 'transparent', fontWeight: 600, fontSize: '0.8rem', outline: 'none' }}
                value={goalDays}
                onChange={(e) => setGoalDays(Number(e.target.value) || 30)}
              />
            </label>
            <button type="button" className="btn btn-primary btn-sm" onClick={loadFindings}>
              <RefreshCw size={13} />
              <span>Run Scan</span>
            </button>
          </div>
        }
      />

      <AlertBanner tone="error" message={error} />
      <AlertBanner tone="success" message={saveNotice} />

      {payload && (
        <div className="app-kpi-grid">
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Total Findings</div>
            <div className="kpi-tile-value">{payload.summary.total_findings}</div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">Critical</div>
            <div className="kpi-tile-value" style={{ color: 'var(--status-danger)' }}>
              {payload.summary.critical_findings}
            </div>
          </div>
          <div className="app-kpi-card">
            <div className="kpi-tile-label">High Priority</div>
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

      <div className="ws-controls-bar">
        <div className="ws-filter-bar">
          <FilterChip icon={Filter} label="Category">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
            >
              <option value="all">All</option>
              <option value="onboarding_delay">Onboarding delays</option>
              {!isManager && <option value="recruitment_bottleneck">Recruitment bottlenecks</option>}
              <option value="performance_followup">Performance follow-ups</option>
            </select>
          </FilterChip>

          <FilterChip icon={ShieldAlert} label="Status">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All</option>
              {STATUS_CHOICES.map((s) => (
                <option key={s.value} value={s.value}>{s.label}</option>
              ))}
            </select>
          </FilterChip>

          {hasFilters && (
            <ResetFiltersButton
              onClick={() => {
                setCategoryFilter('all');
                setStatusFilter('all');
                setSearchQuery('');
              }}
            />
          )}
        </div>

        <SearchInput
          value={searchQuery}
          onChange={setSearchQuery}
          placeholder="Search findings or owner..."
        />
      </div>

      {loading ? (
        <LoadingPanel message="Scanning records for operational friction..." />
      ) : filtered.length === 0 ? (
        <EmptyPanel
          icon={Radar}
          title="No active friction findings"
          description={`Under your current thresholds (${recruitmentDays}d hiring, ${goalDays}d goals) and filters, no overdue onboarding tasks, stalled candidates or overdue goals matched.`}
        />
      ) : (
        <div className="radar-workbench" style={{ borderRadius: 10 }}>
          <div className="radar-body radar-body--two-col">
            <div className="radar-table-pane" style={{ overflowX: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Finding</th>
                    <th>Severity</th>
                    <th>Status</th>
                    <th>
                      <span className="ws-th-inner"><UserCheck size={13} /> Owner</span>
                    </th>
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
                        <div style={{ fontWeight: 600 }}>{item.title}</div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {item.subject_name} · {item.elapsed_days}d elapsed
                        </div>
                      </td>
                      <td>
                        <StatusBadge
                          label={item.severity}
                          tone={item.severity === 'Critical' ? 'critical' : item.severity === 'High' ? 'high' : 'info'}
                        />
                      </td>
                      <td>
                        <StatusBadge
                          label={item.action.status.replace('_', ' ')}
                          tone={item.action.status === 'resolved' ? 'resolved' : item.action.status === 'in_progress' ? 'in-progress' : 'open'}
                        />
                      </td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                        {item.action.owner || 'Unassigned'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {selected && (
              <form className="radar-detail-pane" onSubmit={handleSaveAction}>
                <div>
                  <StatusBadge
                    label={selected.severity}
                    tone={selected.severity === 'Critical' ? 'critical' : selected.severity === 'High' ? 'high' : 'info'}
                  />
                  <h3 style={{ fontSize: '1rem', marginTop: '0.45rem', lineHeight: 1.3 }}>{selected.title}</h3>
                </div>

                <div className="radar-detail-box">
                  <div className="radar-detail-label">Evidence</div>
                  <p style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{selected.evidence}</p>
                </div>

                <div className="radar-detail-box">
                  <div className="radar-detail-label">Recommended Action</div>
                  <p style={{ fontSize: '0.82rem' }}>{selected.recommended_action}</p>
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
