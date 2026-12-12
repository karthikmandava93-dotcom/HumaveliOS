import { memo, useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Edit3, GitBranch, Plus, Search, Trash2, Users } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useDebounce } from '../../lib/useDebounce';
import { TableSkeleton } from '../../components/workspace/Skeleton';
import { PaginationBar } from '../../components/workspace/PaginationBar';

const PAGE_SIZE = 50;

const EmployeeRow = memo(function EmployeeRow({ emp, canEdit, onLifecycle, onEdit, onDelete }) {
  return (
    <tr>
      <td>
        <div style={{ fontWeight: 600 }}>{emp.full_name}</div>
        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
          {emp.employee_id} · {emp.email}
        </div>
      </td>
      <td>{emp.department}</td>
      <td>{emp.designation}</td>
      <td>{emp.manager || '—'}</td>
      <td>
        <span className={`status-pill ${emp.is_active ? 'status-pill--active' : 'status-pill--neutral'}`}>
          {emp.status}
        </span>
      </td>
      <td>
        <div style={{ display: 'flex', gap: '0.4rem' }}>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => onLifecycle(emp)} title="Lifecycle">
            <GitBranch size={14} />
          </button>
          {canEdit && (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onEdit(emp)} title="Edit">
                <Edit3 size={14} />
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => onDelete(emp)} title="Delete">
                <Trash2 size={14} color="var(--status-danger)" />
              </button>
            </>
          )}
        </div>
      </td>
    </tr>
  );
});

const EMPTY_EMP = {
  employee_id: '',
  full_name: '',
  email: '',
  department: 'Engineering',
  designation: '',
  employment_type: 'Full-Time',
  date_of_joining: new Date().toISOString().slice(0, 10),
  status: 'Active',
  location: '',
  manager: '',
  performance_score: '',
  skills: '',
  is_active: true,
};

export function EmployeesPage() {
  const { user } = useAuth();
  const canEdit = user?.role === 'admin' || user?.role === 'hr';

  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const debouncedSearch = useDebounce(search, 250);
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_EMP);
  const [saving, setSaving] = useState(false);

  const [lifecycleEmp, setLifecycleEmp] = useState(null);
  const [lifecycleForm, setLifecycleForm] = useState({
    lifecycle_status: 'Active',
    exit_date: '',
    exit_reason: '',
    exit_notes: '',
  });

  const loadEmployees = useCallback(async (forceRefresh = false, targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (debouncedSearch.trim()) params.set('search', debouncedSearch.trim());
      if (statusFilter) params.set('status', statusFilter);
      params.set('skip', String(targetPage * PAGE_SIZE));
      params.set('limit', String(PAGE_SIZE + 1));
      const query = params.toString() ? `?${params.toString()}` : '';
      const res = await apiRequest(`/employees/search${query}`, { cacheTtlMs: forceRefresh ? 0 : 15000 });
      setHasMore(res.length > PAGE_SIZE);
      setEmployees(res.slice(0, PAGE_SIZE));
    } catch (err) {
      setError(err.message || 'Could not load employees.');
    } finally {
      setLoading(false);
    }
  }, [debouncedSearch, statusFilter, page]);

  useEffect(() => {
    setPage(0);
  }, [debouncedSearch, statusFilter]);

  useEffect(() => {
    loadEmployees(false, page);
  }, [loadEmployees, page]);

  const openCreate = () => {
    setEditingId(null);
    setForm(EMPTY_EMP);
    setModalOpen(true);
  };

  const openEdit = (emp) => {
    setEditingId(emp.id);
    setForm({
      employee_id: emp.employee_id,
      full_name: emp.full_name,
      email: emp.email,
      department: emp.department,
      designation: emp.designation,
      employment_type: emp.employment_type,
      date_of_joining: String(emp.date_of_joining).slice(0, 10),
      status: emp.status,
      location: emp.location || '',
      manager: emp.manager || '',
      performance_score: emp.performance_score ?? '',
      skills: emp.skills || '',
      is_active: emp.is_active,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');
    const payload = {
      ...form,
      location: form.location.trim() || null,
      manager: form.manager.trim() || null,
      skills: form.skills.trim() || null,
      performance_score:
        form.performance_score === '' || form.performance_score === null
          ? null
          : Number(form.performance_score),
    };
    try {
      if (editingId) {
        await apiRequest(`/employees/${editingId}`, { method: 'PUT', body: payload });
        setNotice(`Updated employee ${form.full_name}.`);
      } else {
        await apiRequest('/employees', { method: 'POST', body: payload });
        setNotice(`Added employee ${form.full_name}.`);
      }
      setModalOpen(false);
      await loadEmployees(true, page);
    } catch (err) {
      setError(err.message || 'Failed to save employee.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (emp) => {
    if (!window.confirm(`Delete employee ${emp.full_name} (${emp.employee_id})?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/employees/${emp.id}`, { method: 'DELETE' });
      setNotice(`Deleted ${emp.full_name}.`);
      await loadEmployees(true, page);
    } catch (err) {
      setError(err.message || 'Could not delete employee.');
    }
  };

  const openLifecycle = async (emp) => {
    setError('');
    try {
      const lc = await apiRequest(`/employees/${emp.id}/lifecycle`);
      setLifecycleEmp(emp);
      setLifecycleForm({
        lifecycle_status: lc.lifecycle_status || 'Active',
        exit_date: lc.exit_date ? String(lc.exit_date).slice(0, 10) : '',
        exit_reason: lc.exit_reason || '',
        exit_notes: lc.exit_notes || '',
      });
    } catch (err) {
      setError(err.message || 'Could not load lifecycle record.');
    }
  };

  const handleLifecycleSave = async (e) => {
    e.preventDefault();
    if (!lifecycleEmp) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/employees/${lifecycleEmp.id}/lifecycle`, {
        method: 'PUT',
        body: {
          lifecycle_status: lifecycleForm.lifecycle_status,
          exit_date: lifecycleForm.lifecycle_status === 'Exited' ? lifecycleForm.exit_date || null : null,
          exit_reason: lifecycleForm.lifecycle_status === 'Exited' ? lifecycleForm.exit_reason || null : null,
          exit_notes: lifecycleForm.lifecycle_status === 'Exited' ? lifecycleForm.exit_notes || null : null,
        },
      });
      setNotice(`Updated lifecycle status for ${lifecycleEmp.full_name}.`);
      setLifecycleEmp(null);
      await loadEmployees(true, page);
    } catch (err) {
      setError(err.message || 'Could not update lifecycle.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="app-page-header">
        <div>
          <h1 className="app-page-title">{user?.role === 'manager' ? 'My Team' : 'Employees 360'}</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            {user?.role === 'manager'
              ? 'Direct reports assigned to your manager profile (server-scoped).'
              : 'Centralized employee directory, reporting lines and lifecycle status.'}
          </p>
        </div>
        {canEdit && (
          <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
            <Plus size={15} />
            <span>Add Employee</span>
          </button>
        )}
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

      <form
        className="app-toolbar"
        onSubmit={(e) => {
          e.preventDefault();
          loadEmployees(true, page);
        }}
      >
        <input
          type="search"
          className="form-input"
          style={{ maxWidth: 320 }}
          placeholder="Search ID, name, email, skills..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="form-select"
          style={{ width: 'auto' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="">All statuses</option>
          <option value="Active">Active</option>
          <option value="Inactive">Inactive</option>
        </select>
        <button type="submit" className="btn btn-secondary btn-sm">
          <Search size={14} />
          <span>Search</span>
        </button>
      </form>

      {loading ? (
        <TableSkeleton rows={6} />
      ) : employees.length === 0 ? (
        <div className="app-empty-state">
          <Users size={28} color="var(--brand-primary)" />
          <strong>No employees found</strong>
          <p style={{ fontSize: '0.9rem' }}>Try clearing search filters or add your first employee record.</p>
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>Employee</th>
                <th>Department</th>
                <th>Designation</th>
                <th>Manager</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {employees.map((emp) => (
                <EmployeeRow
                  key={emp.id}
                  emp={emp}
                  canEdit={canEdit}
                  onLifecycle={openLifecycle}
                  onEdit={openEdit}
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
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={editingId ? 'Edit employee' : 'Add employee'}>
            <h2 style={{ fontSize: '1.3rem', marginBottom: '1rem' }}>
              {editingId ? 'Edit Employee' : 'Add Employee'}
            </h2>
            <form onSubmit={handleSave} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Employee ID *</label>
                  <input className="form-input" required value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Full name *</label>
                  <input className="form-input" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Work email *</label>
                  <input type="email" className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Date of joining *</label>
                  <input type="date" className="form-input" required value={form.date_of_joining} onChange={(e) => setForm({ ...form, date_of_joining: e.target.value })} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Department *</label>
                  <input className="form-input" required value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Designation *</label>
                  <input className="form-input" required value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Employment type *</label>
                  <select className="form-select" value={form.employment_type} onChange={(e) => setForm({ ...form, employment_type: e.target.value })}>
                    <option value="Full-Time">Full-Time</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Contract">Contract</option>
                    <option value="Intern">Intern</option>
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Manager</label>
                  <input className="form-input" value={form.manager} onChange={(e) => setForm({ ...form, manager: e.target.value })} />
                </div>
              </div>
              <div className="form-grid-2">
                <div className="form-field">
                  <label className="form-label">Location</label>
                  <input className="form-input" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
                </div>
                <div className="form-field">
                  <label className="form-label">Skills</label>
                  <input className="form-input" placeholder="React, Python, SQL" value={form.skills} onChange={(e) => setForm({ ...form, skills: e.target.value })} />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.5rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Employee'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {lifecycleEmp && (
        <div className="modal-backdrop" onClick={() => setLifecycleEmp(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Employee lifecycle">
            <h2 style={{ fontSize: '1.25rem', marginBottom: '0.75rem' }}>
              Lifecycle · {lifecycleEmp.full_name}
            </h2>
            <form onSubmit={handleLifecycleSave} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-field">
                <label className="form-label">Lifecycle Status</label>
                <select
                  className="form-select"
                  value={lifecycleForm.lifecycle_status}
                  onChange={(e) => setLifecycleForm({ ...lifecycleForm, lifecycle_status: e.target.value })}
                  disabled={!canEdit}
                >
                  {['Onboarding', 'Active', 'On Leave', 'Offboarding', 'Exited'].map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              {lifecycleForm.lifecycle_status === 'Exited' && (
                <>
                  <div className="form-grid-2">
                    <div className="form-field">
                      <label className="form-label">Exit Date *</label>
                      <input type="date" className="form-input" required value={lifecycleForm.exit_date} onChange={(e) => setLifecycleForm({ ...lifecycleForm, exit_date: e.target.value })} disabled={!canEdit} />
                    </div>
                    <div className="form-field">
                      <label className="form-label">Exit Reason</label>
                      <select className="form-select" value={lifecycleForm.exit_reason} onChange={(e) => setLifecycleForm({ ...lifecycleForm, exit_reason: e.target.value })} disabled={!canEdit}>
                        <option value="">Select reason</option>
                        {['Resignation', 'Termination', 'Layoff', 'Retirement', 'Contract End', 'Relocation', 'Other'].map((r) => (
                          <option key={r} value={r}>{r}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Exit Notes</label>
                    <textarea rows={3} className="form-textarea" value={lifecycleForm.exit_notes} onChange={(e) => setLifecycleForm({ ...lifecycleForm, exit_notes: e.target.value })} disabled={!canEdit} />
                  </div>
                </>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" onClick={() => setLifecycleEmp(null)}>Close</button>
                {canEdit && (
                  <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Update Lifecycle'}</button>
                )}
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
