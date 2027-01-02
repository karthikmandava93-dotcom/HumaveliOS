import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '../../lib/api';

const labels = {
  inactive_account_session_rows: 'Unexpired session rows for inactive accounts',
  privileged_concurrent_sessions: 'Administrator accounts with 3+ unexpired sessions',
  repeated_failed_identifiers: 'Identifiers with 5+ failed logins in 24 hours',
  multiple_concurrent_sessions: 'Accounts with 4+ unexpired sessions',
  missing_active_employee_link: 'Employees or managers without an active explicit profile link',
};

export function IdentityHealthPanel() {
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);
  async function refresh() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true); setResult(null); setError('');
    try {
      const data = await apiRequest('/hcm-core/v1/identity/health', { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (data?.schema_version !== '1.0' || data.mode !== 'rules_v1' ||
          !Number.isInteger(data.active_accounts) || !Number.isInteger(data.unexpired_sessions) ||
          !Number.isInteger(data.failed_logins_24h) || !Array.isArray(data.signals) ||
          data.signals.length !== Object.keys(labels).length ||
          new Set(data.signals.map(s => s.code)).size !== Object.keys(labels).length ||
          data.signals.some(s => !Object.hasOwn(labels, s.code) || !Number.isInteger(s.count) || s.count < 0)) {
        throw Error('Identity health response unavailable');
      }
      setResult(data);
    } catch (err) {
      if (!controller.signal.aborted) setError(err.message || 'Identity health unavailable');
    } finally {
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  return <section className="surface-card" aria-label="Identity health" style={{ padding: '1rem', display: 'grid', gap: '.75rem' }}>
    <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '.5rem' }}>
      <h2 style={{ fontSize: '1.2rem' }}>Identity health</h2>
      <button type="button" className="btn btn-secondary btn-sm" onClick={refresh} disabled={busy}>{busy ? 'Checking…' : result ? 'Refresh identity health' : 'Run identity health check'}</button>
    </div>
    <p style={{ color: 'var(--text-secondary)', fontSize: '.9rem' }}>Review session and access anomalies from live server records. These are rule-based attention signals, not proof of compromise. No accounts are automatically blocked.</p>
    {busy && <p role="status">Checking identity health…</p>}
    {error && <p role="alert">{error}</p>}
    {result && <div style={{ display: 'grid', gap: '.6rem' }}>
      <p style={{ color: 'var(--text-secondary)', fontSize: '.85rem' }}>Snapshot: {new Date(result.as_of).toLocaleString()} · Rules only</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1.25rem' }}>
        <span><strong>{result.active_accounts}</strong> active accounts</span>
        <span><strong>{result.unexpired_sessions}</strong> unexpired sessions</span>
        <span><strong>{result.failed_logins_24h}</strong> failed logins (24h)</span>
      </div>
      <ul style={{ margin: 0, paddingInlineStart: '1.25rem' }}>
        {result.signals.map(signal => <li key={signal.code} style={{ marginBlock: '.35rem' }}><strong>{signal.count}</strong> — {labels[signal.code]}</li>)}
      </ul>
      <p style={{ color: 'var(--text-secondary)', fontSize: '.85rem' }}>Unexpired sessions may be idle. Failed identifiers can be mistyped or spoofed. Profile-link gaps do not automatically indicate improper access.</p>
    </div>}
  </section>;
}
