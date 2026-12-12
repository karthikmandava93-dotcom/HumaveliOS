import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AtSign,
  Calendar,
  ExternalLink,
  FileClock,
  Plus,
  Shield,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import {
  AlertBanner,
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

export function AdminPage() {
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [activeTab, setActiveTab] = useState('users');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [userSearch, setUserSearch] = useState('');
  const [logSearch, setLogSearch] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ email: '', password: '', role: 'employee', employee_id: '' });
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const q = logSearch.trim() ? `?search=${encodeURIComponent(logSearch.trim())}&limit=100` : '?limit=100';
      const [uList, lList, eList] = await Promise.all([
        apiRequest('/users'),
        apiRequest(`/audit-logs${q}`),
        apiRequest('/employees/search'),
      ]);
      setUsers(uList);
      setLogs(lList);
      setEmployees(eList);
    } catch (err) {
      setError(err.message || 'Administrator access required.');
    } finally {
      setLoading(false);
    }
  }, [logSearch]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter === 'active' && !u.is_active) return false;
      if (statusFilter === 'inactive' && u.is_active) return false;
      if (!q) return true;
      return (
        (u.email || '').toLowerCase().includes(q) ||
        (u.role || '').toLowerCase().includes(q) ||
        (u.employee_name || '').toLowerCase().includes(q)
      );
    });
  }, [users, roleFilter, statusFilter, userSearch]);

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
      await loadData();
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
      await loadData();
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
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not delete user.');
    }
  };

  const hasUserFilters = roleFilter !== 'all' || statusFilter !== 'all' || userSearch.trim() !== '';

  return (
    <>
      <PageHeader
        title="Users & Audit Logs"
        count={activeTab === 'users' ? filteredUsers.length : logs.length}
        subtitle="Manage team member accounts, role permissions and inspect server-recorded security audit events."
        actions={
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setModalOpen(true)}>
            <Plus size={14} />
            <span>Create User</span>
          </button>
        }
      />

      <AlertBanner tone="error" message={error} />
      <AlertBanner tone="success" message={notice} />

      <div className="ws-controls-bar">
        <div className="ws-filter-bar">
          <ViewTabs
            value={activeTab}
            onChange={setActiveTab}
            options={[
              { id: 'users', label: `Users (${users.length})`, icon: Users },
              { id: 'logs', label: `Audit Logs (${logs.length})`, icon: FileClock },
            ]}
          />

          {activeTab === 'users' && (
            <>
              <FilterChip icon={Shield} label="Role">
                <select
                  aria-label="Filter users by role"
                  value={roleFilter}
                  onChange={(e) => setRoleFilter(e.target.value)}
                >
                  <option value="all">All</option>
                  <option value="admin">Admin</option>
                  <option value="hr">HR</option>
                  <option value="manager">Manager</option>
                  <option value="employee">Employee</option>
                </select>
              </FilterChip>

              <FilterChip icon={UserCheck} label="Status">
                <select
                  aria-label="Filter users by status"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                >
                  <option value="all">All</option>
                  <option value="active">Active</option>
                  <option value="inactive">Inactive</option>
                </select>
              </FilterChip>

              {hasUserFilters && (
                <ResetFiltersButton
                  onClick={() => {
                    setRoleFilter('all');
                    setStatusFilter('all');
                    setUserSearch('');
                  }}
                />
              )}
            </>
          )}
        </div>

        {activeTab === 'users' ? (
          <SearchInput
            value={userSearch}
            onChange={setUserSearch}
            placeholder="Search email or employee..."
          />
        ) : (
          <SearchInput
            value={logSearch}
            onChange={setLogSearch}
            placeholder="Search actor, action, details..."
          />
        )}
      </div>

      {loading ? (
        <LoadingPanel message="Loading users & audit logs..." />
      ) : activeTab === 'users' ? (
        filteredUsers.length === 0 ? (
          <EmptyPanel
            icon={Users}
            title="No user accounts match"
            description="Try clearing active role or status filters."
          />
        ) : (
          <div className="data-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th><span className="ws-th-inner"><AtSign size={13} /> User</span></th>
                  <th><span className="ws-th-inner"><Shield size={13} /> Role</span></th>
                  <th>Linked Employee</th>
                  <th>Status</th>
                  <th><span className="ws-th-inner"><Calendar size={13} /> Joined</span></th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((u) => (
                  <tr key={u.id}>
                    <td>
                      <PersonCell
                        name={u.full_name || u.email}
                        subtitle={u.employee_name ? `${u.email} · ${u.employee_name}` : u.email}
                        photoUrl={u.photo_url}
                        email={u.email}
                      />
                    </td>
                    <td style={{ textTransform: 'capitalize', fontWeight: 500 }}>{u.role}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{u.employee_name || '—'}</td>
                    <td>
                      <StatusBadge
                        label={u.is_active ? 'Active' : 'Inactive'}
                        tone={u.is_active ? 'active' : 'danger'}
                      />
                    </td>
                    <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                      {String(u.created_at).slice(0, 10)}
                    </td>
                    <td>
                      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.3rem' }}>
                        <Link
                          to={`/app/profile/users/${u.id}`}
                          className="ws-icon-btn ws-icon-btn--ghost"
                          title="View user profile"
                          aria-label={`View profile for ${u.email}`}
                        >
                          <ExternalLink size={14} />
                        </Link>
                        <button
                          type="button"
                          className="ws-icon-btn ws-icon-btn--ghost"
                          onClick={() => handleToggleActive(u)}
                          title={u.is_active ? 'Deactivate account' : 'Activate account'}
                          aria-label={u.is_active ? `Deactivate ${u.email}` : `Activate ${u.email}`}
                        >
                          {u.is_active ? <UserX size={14} /> : <UserCheck size={14} />}
                        </button>
                        <button
                          type="button"
                          className="ws-icon-btn ws-icon-btn--ghost ws-icon-btn--danger"
                          onClick={() => handleDeleteUser(u)}
                          title="Delete user"
                          aria-label={`Delete ${u.email}`}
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
        )
      ) : logs.length === 0 ? (
        <EmptyPanel
          icon={Activity}
          title="No audit events found"
          description="Try clearing your audit log search query."
        />
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Time</th>
                <th><span className="ws-th-inner"><AtSign size={13} /> Actor</span></th>
                <th>Action</th>
                <th>Module</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {logs.map((l) => (
                <tr key={l.id}>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.77rem', whiteSpace: 'nowrap', color: 'var(--text-secondary)' }}>
                    {String(l.created_at).slice(0, 19).replace('T', ' ')}
                  </td>
                  <td>
                    <PersonCell name={l.actor_email} photoUrl={l.actor_photo_url} email={l.actor_email} />
                  </td>
                  <td>
                    <StatusBadge label={l.action} tone="info" dot={false} />
                  </td>
                  <td style={{ color: 'var(--text-secondary)' }}>{l.module}</td>
                  <td style={{ fontSize: '0.81rem', color: 'var(--text-secondary)' }}>{l.details || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create User Account"
        subtitle="Provision a role-scoped account for Employee, Manager, HR or Admin access."
      >
        <form onSubmit={handleCreateUser} style={{ display: 'grid', gap: '0.85rem' }}>
          <div className="form-field">
            <label className="form-label">Email *</label>
            <input
              type="email"
              className="form-input"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Temporary Password (min 8 chars) *</label>
            <input
              type="password"
              className="form-input"
              required
              minLength={8}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>
          <div className="form-field">
            <label className="form-label">Role *</label>
            <select
              className="form-select"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
            >
              <option value="employee">Employee</option>
              <option value="manager">Manager</option>
              <option value="hr">HR</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          {form.role === 'employee' && employees.length > 0 && (
            <div className="form-field">
              <label className="form-label">Link Employee Profile (optional)</label>
              <select
                className="form-select"
                value={form.employee_id}
                onChange={(e) => setForm({ ...form, employee_id: e.target.value })}
              >
                <option value="">Not linked</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.full_name} ({emp.employee_id})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.25rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Creating...' : 'Create User'}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
