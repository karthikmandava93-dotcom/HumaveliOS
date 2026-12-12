import { useState } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';
import { AlertBanner, PageHeader, StatusBadge } from '../../components/workspace/WorkspaceUI';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

function toCsv(rows) {
  if (!Array.isArray(rows) || rows.length === 0) return '';
  const keys = Object.keys(rows[0]);
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return `"${s.replace(/"/g, '""')}"`;
  };
  return [keys.join(','), ...rows.map((r) => keys.map((k) => esc(r[k])).join(','))].join('\n');
}

function triggerDownload(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export function ReportsPage() {
  const { user } = useAuth();
  const role = user?.role || 'employee';
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const availableReports = [
    {
      id: 'goals',
      title: role === 'employee' ? 'My Goals Export' : 'Performance & Goals Report',
      desc: 'All authorized goal records with cycle, progress, priority and status.',
      endpoint: '/goals',
      roles: ['admin', 'hr', 'manager', 'employee'],
      filename: 'humavelios-goals-report',
    },
    {
      id: 'employees',
      title: role === 'manager' ? 'Direct Reports Directory' : 'Employees 360 Roster',
      desc: 'Authorized employee records including department, designation, manager and status.',
      endpoint: '/employees/search',
      roles: ['admin', 'hr', 'manager'],
      filename: 'humavelios-employees-report',
    },
    {
      id: 'onboarding',
      title: role === 'employee' ? 'My Onboarding Summary' : 'Onboarding Progress Report',
      desc: '30-60-90 day onboarding plans, completion percentages and milestone statuses.',
      endpoint: '/onboarding',
      roles: ['admin', 'hr', 'manager', 'employee'],
      filename: 'humavelios-onboarding-report',
    },
    {
      id: 'candidates',
      title: 'Recruitment Pipeline Report',
      desc: 'Applicant tracking records across Applied, Screening, Interview, Offer and Hired stages.',
      endpoint: '/candidates',
      roles: ['admin', 'hr'],
      filename: 'humavelios-recruitment-report',
    },
    {
      id: 'audit',
      title: 'Security & Audit Trail',
      desc: 'Server-recorded activity log across authentication, profile, goal and user actions.',
      endpoint: '/audit-logs?limit=250',
      roles: ['admin'],
      filename: 'humavelios-audit-logs',
    },
  ].filter((r) => r.roles.includes(role));

  const handleExport = async (report, format) => {
    setBusyId(`${report.id}-${format}`);
    setError('');
    setNotice('');
    try {
      const data = await apiRequest(report.endpoint);
      const stamp = new Date().toISOString().slice(0, 10);
      if (format === 'json') {
        triggerDownload(JSON.stringify(data, null, 2), `${report.filename}-${stamp}.json`, 'application/json');
      } else {
        const csv = toCsv(Array.isArray(data) ? data : [data]);
        if (!csv) {
          setNotice(`No records available to export for ${report.title}.`);
          return;
        }
        triggerDownload(csv, `${report.filename}-${stamp}.csv`, 'text/csv;charset=utf-8;');
      }
      setNotice(`Exported ${report.title} (${format.toUpperCase()}).`);
    } catch (err) {
      setError(err.message || `Could not export ${report.title}.`);
    } finally {
      setBusyId('');
    }
  };

  return (
    <>
      <PageHeader
        title="Reports"
        count={availableReports.length}
        subtitle="Generate and download role-scoped operational exports directly from live database records."
      />

      <AlertBanner tone="error" message={error} />
      <AlertBanner tone="success" message={notice} />

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1rem' }}>
        {availableReports.map((r) => (
          <div key={r.id} className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: '1rem' }}>
            <div style={{ display: 'grid', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontWeight: 600, fontSize: '0.96rem' }}>
                  <FileSpreadsheet size={16} color="var(--brand-primary)" />
                  <span>{r.title}</span>
                </span>
                <StatusBadge label={role.toUpperCase()} tone="info" dot={false} />
              </div>
              <p style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>{r.desc}</p>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem' }}>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                disabled={Boolean(busyId)}
                onClick={() => handleExport(r, 'csv')}
              >
                <Download size={13} />
                <span>{busyId === `${r.id}-csv` ? 'Exporting...' : 'Export CSV'}</span>
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={Boolean(busyId)}
                onClick={() => handleExport(r, 'json')}
              >
                <FileText size={13} />
                <span>JSON</span>
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
