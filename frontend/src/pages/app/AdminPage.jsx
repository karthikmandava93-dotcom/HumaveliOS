import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Shield, Trash2 } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useDebounce } from '../../lib/useDebounce';
import { TableSkeleton } from '../../components/workspace/Skeleton';
import { PaginationBar } from '../../components/workspace/PaginationBar';

const LOG_PAGE_SIZE = 50;

export function AdminPage() {
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [logSearch, setLogSearch] = useState('');
  const debouncedLogSearch = useDebounce(logSearch, 250);
  const [logPage, setLogPage] = useState(0);
  const [hasMoreLogs, setHasMoreLogs] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ email: '', password: '', role: 'employee', employee_id: '' });
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async (forceRefresh = false, targetPage = logPage) => {
    setLoading(true);
    setError('');
    try {
      const cacheTtlMs = forceRefresh ? 0 : 15000;
      const params = new URLSearchParams();
      if (debouncedLogSearch.trim()) params.set('search', debouncedLogSearch.trim());
      params.set('skip', String(targetPage * LOG_PAGE_SIZE));
      params.set('limit', String(LOG_PAGE_SIZE + 1));
      const [uList, lList] = await Promise.all([
        apiRequest('/users', { cacheTtlMs }),
        apiRequest(`/audit-logs?${params.toString()}`, { cacheTtlMs }),
      ]);
      setUsers(uList);
      setHasMoreLogs(lList.length > LOG_PAGE_SIZE);
      setLogs(lList.slice(0, LOG_PAGE_SIZE));
    } catch (err) {
      setError(err.message || 'Administrator access required.');
    } finally {
      setLoading(false);
    }
  }, [debouncedLogSearch, logPage]);

  useEffect(() => {
    setLogPage(0);
  }, [debouncedLogSearch]);

  useEffect(() => {
    loadData(false, logPage);
  }, [loadData, logPage]);

  const openCreateModal = async () => {
    setModalOpen(true);
    if (employees.length === 0) {
      try {
        const eList = await apiRequest('/employees/search?limit=200', { cacheTtlMs: 30000 });
        setEmployees(eList);
      } catch {
        // Non-blocking optional link list
      }
    }
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest('/users', {
        method: 'POST',
        body: {
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          employee_id: form.role === 'employee' && form.employee_id ? Number(form.employee_id) : null,
        },
      });
      setModalOpen(false);
      setForm({ email: '', password: '', role: 'employee', employee_id: '' });
      setNotice('User account created.');
      await loadData(true, logPage);
    } catch (err) {
      setError(err.message || 'Could not create user.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u) => {
    setError('');
    setNotice('');
    try {
      await apiRequest(`/users/${u.id}`, {
        method: 'PUT',
        body: { is_active: !u.is_active },
      });
      setNotice(`Updated status for ${u.email}.`);
      await loadData(true, logPage);
    } catch (err) {
      setError(err.message || 'Could not update user.');
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Delete user ${u.email}?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/users/${u.id}`, { method: 'DELETE' });
      setNotice(`Deleted user ${u.email}.`);
      await loadData(true, logPage);
    } catch (err) {
      setError(err.message || 'Could not delete user.');
    }
  };

  return (
    <>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">Users &amp; Audit Logs</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            Manage user roles, employee links and inspect server-recorded security audit events.
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={openCreateModal}>
          <Plus size={14} />
          <span>Create User</span>
        </button>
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

      {loading ? (
        <TableSkeleton rows={6} />
      ) : (
        <>
          <section style={{ display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Shield size={17} color="var(--brand-primary)" />
              <span>User Accounts ({users.length})</span>
            </h2>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Email</th>
                    <th>Role</th>
                    <th>Linked Employee</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td><strong>{u.email}</strong></td>
                      <td style={{ textTransform: 'capitalize' }}>{u.role}</td>
                      <td>{u.employee_name || '—'}</td>
                      <td>
                        <span className={`status-pill ${u.is_active ? 'status-pill--active' : 'status-pill--neutral'}`}>
                          {u.is_active ? 'Active' : 'Inactive'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          <button type="button" className="btn btn-secondary btn-sm" onClick={() => handleToggleActive(u)}>
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" onClick={() => handleDeleteUser(u)} title="Delete user">
                            <Trash2 size={14} color="var(--status-danger)" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <PaginationBar
                page={logPage}
                pageSize={LOG_PAGE_SIZE}
                hasMore={hasMoreLogs}
                onPageChange={setLogPage}
              />
            </div>
          </section>

          <section style={{ display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
              <h2 style={{ fontSize: '1.2rem' }}>Audit Logs ({logs.length})</h2>
              <form
                style={{ display: 'flex', gap: '0.5rem' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  loadData(true, logPage);
                }}
              >
                <input
                  className="form-input"
                  style={{ width: 240, padding: '0.45rem 0.7rem' }}
                  placeholder="Search actor, details..."
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                />
                <button type="submit" className="btn btn-secondary btn-sm">Filter</button>
              </form>
            </div>
            <div className="data-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Module</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', whiteSpace: 'nowrap' }}>
                        {String(l.created_at).slice(0, 19).replace('T', ' ')}
                      </td>
                      <td>{l.actor_email}</td>
                      <td><span className="status-pill status-pill--info">{l.action}</span></td>
                      <td>{l.module}</td>
                      <td style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>{l.details || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <PaginationBar
                page={logPage}
                pageSize={LOG_PAGE_SIZE}
                hasMore={hasMoreLogs}
                onPageChange={setLogPage}
              />
            </div>
          </section>
        </>
      )}

      {modalOpen && (
        <div className="modal-backdrop" onClick={() => setModalOpen(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Create user">
            <h2 style={{ fontSize: '1.3rem', marginBottom: '1rem' }}>Create User Account</h2>
            <form onSubmit={handleCreateUser} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-field">
                <label className="form-label">Email *</label>
                <input type="email" className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              <div className="form-field">
                <label className="form-label">Temporary Password (min 8 chars) *</label>
                <input type="password" className="form-input" required minLength={8} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              </div>
              <div className="form-field">
                <label className="form-label">Role *</label>
                <select className="form-select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="employee">Employee</option>
                  <option value="manager">Manager</option>
                  <option value="hr">HR</option>
                  <option value="admin">Admin</option>
                </select>
              </div>
              {form.role === 'employee' && employees.length > 0 && (
                <div className="form-field">
                  <label className="form-label">Link Employee Profile (optional)</label>
                  <select className="form-select" value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>
                    <option value="">Not linked</option>
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.full_name} ({emp.employee_id})</option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create User'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
