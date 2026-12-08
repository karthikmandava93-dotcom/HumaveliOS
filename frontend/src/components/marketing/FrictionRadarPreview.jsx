import { useMemo, useState } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, Info, Radar, UserCheck } from 'lucide-react';

const INITIAL_FINDINGS = [
  {
    id: 'fr-onboarding-1',
    type: 'Stalled onboarding',
    title: 'Security & compliance sign-off overdue for Aarav Kulkarni',
    severity: 'Critical',
    owner: 'Meera Nair (HR Operations)',
    dueDate: '2026-12-03',
    status: 'Open',
    department: 'Engineering',
    evidence: 'Day 7 compliance task has remained incomplete 6 days past target due date.',
    recommendedAction: 'Follow up with Aarav Kulkarni and Engineering mentor to complete policy acknowledgment.',
  },
  {
    id: 'fr-candidate-2',
    type: 'Candidate waiting',
    title: 'Candidate Rohan Deshmukh stalled in Interview stage',
    severity: 'High',
    owner: 'Kavya Iyer (Talent Acquisition)',
    dueDate: '2026-12-09',
    status: 'In Progress',
    department: 'Product',
    evidence: 'Active candidate in Interview stage has had no recorded pipeline update for 16 days (threshold: 14 days).',
    recommendedAction: 'Confirm panel scorecard with hiring manager and advance or close out application.',
  },
  {
    id: 'fr-goal-overdue-3',
    type: 'Overdue goal',
    title: 'Q4 API reliability check-in past due for Sneha Verma',
    severity: 'High',
    owner: 'Vikram Rao (Engineering Manager)',
    dueDate: '2026-12-01',
    status: 'Open',
    department: 'Engineering',
    evidence: 'Goal is at 65% progress with status In Progress; target due date passed 6 days ago.',
    recommendedAction: 'Schedule check-in with Sneha Verma to update progress or adjust milestone scope.',
  },
  {
    id: 'fr-goal-stale-4',
    type: 'Stale goal',
    title: 'Customer onboarding playbook goal un-updated for 34 days',
    severity: 'Needs Review',
    owner: 'Priya Menon (Operations Lead)',
    dueDate: '2026-12-14',
    status: 'Open',
    department: 'Customer Success',
    evidence: 'Goal status is In Progress at 40%; last recorded progress check-in was 34 days ago (threshold: 30 days).',
    recommendedAction: 'Prompt owner for a brief status check-in or mark blockers.',
  },
  {
    id: 'fr-manager-5',
    type: 'Missing manager',
    title: 'Missing manager assignment for 2 recent Bengaluru joiners',
    severity: 'Needs Review',
    owner: 'Meera Nair (HR Operations)',
    dueDate: '2026-12-10',
    status: 'Resolved',
    department: 'Design',
    evidence: 'Active employee directory profiles contain blank manager fields, blocking manager-scoped goals.',
    recommendedAction: 'Assign reporting manager in Employee 360 profile.',
  },
  {
    id: 'fr-profile-6',
    type: 'Incomplete profile',
    title: 'Incomplete employment metadata on contractor transition',
    severity: 'Needs Review',
    owner: 'HR Admin',
    dueDate: '2026-12-18',
    status: 'Dismissed',
    department: 'Finance',
    evidence: 'Location and employment type were marked pending during initial CSV import.',
    recommendedAction: 'Confirm final office location once relocation letter is signed.',
  },
];

const CATEGORIES = [
  'All findings',
  'Stalled onboarding',
  'Candidate waiting',
  'Overdue goal',
  'Stale goal',
  'Missing manager',
  'Incomplete profile',
];

const STATUS_OPTIONS = ['Open', 'In Progress', 'Resolved', 'Dismissed'];

function statusClass(status) {
  switch (status) {
    case 'Open':
      return 'status-pill--open';
    case 'In Progress':
      return 'status-pill--in-progress';
    case 'Resolved':
      return 'status-pill--resolved';
    default:
      return 'status-pill--dismissed';
  }
}

function severityClass(severity) {
  switch (severity) {
    case 'Critical':
      return 'status-pill--critical';
    case 'High':
      return 'status-pill--high';
    default:
      return 'status-pill--info';
  }
}

export function FrictionRadarPreview() {
  const [findings, setFindings] = useState(INITIAL_FINDINGS);
  const [activeCategory, setActiveCategory] = useState('All findings');
  const [activeStatus, setActiveStatus] = useState('All');
  const [selectedId, setSelectedId] = useState(INITIAL_FINDINGS[0].id);

  const filtered = useMemo(() => {
    return findings.filter((item) => {
      const matchCat = activeCategory === 'All findings' || item.type === activeCategory;
      const matchStatus = activeStatus === 'All' || item.status === activeStatus;
      return matchCat && matchStatus;
    });
  }, [findings, activeCategory, activeStatus]);

  const selected = useMemo(() => {
    return findings.find((f) => f.id === selectedId) || filtered[0] || findings[0];
  }, [findings, filtered, selectedId]);

  const handleStatusChange = (id, nextStatus) => {
    setFindings((prev) => prev.map((item) => (item.id === id ? { ...item, status: nextStatus } : item)));
  };

  return (
    <div className="radar-workbench" role="region" aria-label="Friction Radar interactive preview">
      <div className="radar-chrome">
        <div className="radar-chrome-left">
          <div className="chrome-dots" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.88rem' }}>
            <Radar size={16} color="var(--brand-primary)" />
            <span>HumaveliOS · Friction Radar</span>
          </div>
        </div>
        <div className="demo-data-badge">
          <Info size={13} aria-hidden="true" />
          <span>Illustrative Demonstration Data · Sample Names</span>
        </div>
      </div>

      <div className="radar-body">
        {/* Sidebar Filters */}
        <aside className="radar-sidebar" aria-label="Friction Radar filters">
          <div className="radar-filter-group">
            <div className="radar-filter-label">Signal Rules</div>
            {CATEGORIES.map((cat) => {
              const count =
                cat === 'All findings'
                  ? findings.length
                  : findings.filter((f) => f.type === cat).length;
              return (
                <button
                  key={cat}
                  type="button"
                  className={`radar-filter-btn ${activeCategory === cat ? 'is-active' : ''}`}
                  onClick={() => setActiveCategory(cat)}
                >
                  <span>{cat}</span>
                  <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>{count}</span>
                </button>
              );
            })}
          </div>

          <div className="radar-filter-group">
            <div className="radar-filter-label">Status</div>
            {['All', ...STATUS_OPTIONS].map((st) => (
              <button
                key={st}
                type="button"
                className={`radar-filter-btn ${activeStatus === st ? 'is-active' : ''}`}
                onClick={() => setActiveStatus(st)}
              >
                <span>{st}</span>
                <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>
                  {st === 'All' ? findings.length : findings.filter((f) => f.status === st).length}
                </span>
              </button>
            ))}
          </div>
        </aside>

        {/* Findings Table */}
        <div className="radar-table-pane">
          <table className="data-table">
            <thead>
              <tr>
                <th>Finding</th>
                <th>Severity</th>
                <th>Owner</th>
                <th>Due</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                    No demonstration findings match this filter.
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr
                    key={item.id}
                    className={`radar-finding-row ${selected?.id === item.id ? 'is-selected' : ''}`}
                    onClick={() => setSelectedId(item.id)}
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(item.id);
                      }
                    }}
                  >
                    <td>
                      <div style={{ fontWeight: 600, fontSize: '0.86rem', color: 'var(--text-primary)' }}>
                        {item.title}
                      </div>
                      <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>
                        {item.type} · {item.department}
                      </div>
                    </td>
                    <td>
                      <span className={`status-pill ${severityClass(item.severity)}`}>{item.severity}</span>
                    </td>
                    <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{item.owner}</td>
                    <td style={{ fontSize: '0.8rem', fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' }}>
                      {item.dueDate}
                    </td>
                    <td>
                      <span className={`status-pill ${statusClass(item.status)}`}>{item.status}</span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Detail Panel */}
        {selected && (
          <div className="radar-detail-pane" aria-live="polite">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
              <span className={`status-pill ${severityClass(selected.severity)}`}>
                <AlertTriangle size={12} aria-hidden="true" />
                {selected.severity}
              </span>
              <span className={`status-pill ${statusClass(selected.status)}`}>{selected.status}</span>
            </div>

            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--brand-primary)' }}>
                {selected.type} · {selected.department}
              </div>
              <h3 style={{ fontSize: '1.05rem', marginTop: '0.3rem', lineHeight: 1.35 }}>
                {selected.title}
              </h3>
            </div>

            <div className="radar-detail-box">
              <div className="radar-detail-label">Evidence</div>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                {selected.evidence}
              </p>
            </div>

            <div className="radar-detail-box">
              <div className="radar-detail-label">Recommended Action</div>
              <p style={{ fontSize: '0.84rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                {selected.recommendedAction}
              </p>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', fontSize: '0.82rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-secondary)' }}>
                <UserCheck size={15} color="var(--brand-primary)" />
                <span>
                  Owner: <strong style={{ color: 'var(--text-primary)' }}>{selected.owner}</strong>
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', color: 'var(--text-secondary)' }}>
                <Calendar size={15} color="var(--brand-primary)" />
                <span>
                  Target due: <strong style={{ color: 'var(--text-primary)' }}>{selected.dueDate}</strong>
                </span>
              </div>
            </div>

            <div className="form-field" style={{ marginTop: 'auto' }}>
              <label htmlFor="radar-demo-status" className="radar-detail-label">
                Preview Action Status
              </label>
              <select
                id="radar-demo-status"
                className="form-select"
                style={{ padding: '0.5rem 0.7rem', fontSize: '0.85rem' }}
                value={selected.status}
                onChange={(e) => handleStatusChange(selected.id, e.target.value)}
              >
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <span style={{ fontSize: '0.74rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <CheckCircle2 size={12} /> Interactive demo state (resets on reload)
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
