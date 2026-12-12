import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Briefcase,
  Building2,
  Calendar,
  Edit3,
  ExternalLink,
  Eye,
  GitBranch,
  Plus,
  Trash2,
  UserCheck,
  Users,
} from 'lucide-react';
import { Avatar } from '../../components/workspace/Avatar';
import {
  AlertBanner,
  Drawer,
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
import { useAuth } from '../../lib/auth';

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

  const [viewMode, setViewMode] = useState('table');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_EMP);
  const [saving, setSaving] = useState(false);

  const [detailEmp, setDetailEmp] = useState(null);
  const [lifecycleEmp, setLifecycleEmp] = useState(null);
  const [lifecycleForm, setLifecycleForm] = useState({
    lifecycle_status: 'Active',
    exit_date: '',
    exit_reason: '',
    exit_notes: '',
  });

  const loadEmployees = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (statusFilter) params.set('status', statusFilter);
      const query = params.toString() ? `?${params.toString()}` : '';
      const res = await apiRequest(`/employees/search${query}`);
      setEmployees(res);
    } catch (err) {
      setError(err.message || 'Could not load employees.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    loadEmployees();
  }, [loadEmployees]);

  const departments = useMemo(() => {
    return Array.from(new Set(employees.map((e) => e.department).filter(Boolean))).sort();
  }, [employees]);

  const filteredEmployees = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((emp) => {
      if (deptFilter && emp.department !== deptFilter) return false;
      if (!q) return true;
      return (
        (emp.employee_id || '').toLowerCase().includes(q) ||
        (emp.full_name || '').toLowerCase().includes(q) ||
        (emp.email || '').toLowerCase().includes(q) ||
        (emp.designation || '').toLowerCase().includes(q) ||
        (emp.skills || '').toLowerCase().includes(q) ||
        (emp.manager || '').toLowerCase().includes(q)
      );
    });
  }, [employees, deptFilter, search]);

  const groupedByDepartment = useMemo(() => {
    const map = new Map();
    for (const emp of filteredEmployees) {
      const key = emp.department || 'Unassigned';
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(emp);
    }
    return Array.from(map.entries());
  }, [filteredEmployees]);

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
      await loadEmployees();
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
      if (detailEmp?.id === emp.id) setDetailEmp(null);
      if (lifecycleEmp?.id === emp.id) setLifecycleEmp(null);
      setNotice(`Deleted ${emp.full_name}.`);
      await loadEmployees();
    } catch (err) {
      setError(err.message || 'Could not delete employee.');
    }
  };

  const openLifecycle = async (emp) => {
    setError('');
    try {
      const lc = await apiRequest(`/employees/${emp.id}/lifecycle`);
      setDetailEmp(null);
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
      await loadEmployees();
    } catch (err) {
      setError(err.message || 'Could not update lifecycle.');
    } finally {
      setSaving(false);
    }
  };

  const hasFilters = Boolean(search.trim() || statusFilter || deptFilter);

  return (
    <>
      <PageHeader
        title={user?.role === 'manager' ? 'My Team' : 'Employees 360'}
        count={filteredEmployees.length}
        subtitle={
          user?.role === 'manager'
            ? 'Direct reports assigned to your manager profile.'
            : 'Manage your workforce directory, reporting lines and employee lifecycle.'
        }
        actions={
          canEdit && (
            <button type="button" className="btn btn-primary btn-sm" onClick={openCreate}>
              <Plus size={14} />
              <span>Add Employee</span>
            </button>
          )
        }
      />

      <AlertBanner tone="error" message={error} />
      <AlertBanner tone="success" message={notice} />

      <div className="ws-controls-bar">
        <div className="ws-filter-bar">
          <ViewTabs
            value={viewMode}
            onChange={setViewMode}
            options={[
              { id: 'table', label: 'Table' },
              { id: 'board', label: 'Board' },
              { id: 'list', label: 'List' },
            ]}
          />

          <FilterChip icon={Building2} label="Department">
            <select
              aria-label="Filter by department"
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
            >
              <option value="">All</option>
              {departments.map((d) => (
                <option key={d} value={d}>{d}</option>
              ))}
            </select>
          </FilterChip>

          <FilterChip icon={UserCheck} label="Status">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="">All</option>
              <option value="Active">Active</option>
              <option value="Inactive">Inactive</option>
            </select>
          </FilterChip>

          {hasFilters && (
            <ResetFiltersButton
              onClick={() => {
                setSearch('');
                setStatusFilter('');
                setDeptFilter('');
              }}
            />
          )}
        </div>

        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search name, ID, email, skills..."
        />
      </div>

      {loading ? (
        <LoadingPanel message="Loading employees..." />
      ) : filteredEmployees.length === 0 ? (
        <EmptyPanel
          icon={Users}
          title="No employees found"
          description="Try clearing your search or filters, or add a new employee record."
        />
      ) : viewMode === 'board' ? (
        <div className="ws-board-grid">
          {groupedByDepartment.map(([dept, items]) => (
            <div key={dept} className="ws-board-col">
              <div className="ws-board-col-header">
                <span>{dept}</span>
                <span className="ws-header-count" style={{ fontSize: '0.78rem' }}>{items.length}</span>
              </div>
              {items.map((emp) => (
                <div key={emp.id} className="ws-board-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '0.5rem', alignItems: 'flex-start' }}>
                    <PersonCell name={emp.full_name} subtitle={emp.designation} photoUrl={emp.photo_url} email={emp.email} />
                    <StatusBadge label={emp.status} tone={emp.is_active ? 'active' : 'neutral'} />
                  </div>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {emp.employee_id} · Manager: {emp.manager || '—'}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.25rem', marginTop: '0.25rem' }}>
                    <button type="button" className="ws-icon-btn ws-icon-btn--ghost" onClick={() => setDetailEmp(emp)} title="View details">
                      <Eye size={14} />
                    </button>
                    <button type="button" className="ws-icon-btn ws-icon-btn--ghost" onClick={() => openLifecycle(emp)} title="Lifecycle">
                      <GitBranch size={14} />
                    </button>
                    {canEdit && (
                      <button type="button" className="ws-icon-btn ws-icon-btn--ghost" onClick={() => openEdit(emp)} title="Edit">
                        <Edit3 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      ) : viewMode === 'list' ? (
        <div className="ws-list-stack">
          {filteredEmployees.map((emp) => (
            <div key={emp.id} className="ws-list-row">
              <PersonCell name={emp.full_name} subtitle={`${emp.employee_id} · ${emp.email}`} photoUrl={emp.photo_url} email={emp.email} />
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {emp.designation} · {emp.department}
                </span>
                <StatusBadge label={emp.status} tone={emp.is_active ? 'active' : 'neutral'} />
                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  <button type="button" className="ws-icon-btn ws-icon-btn--ghost" onClick={() => setDetailEmp(emp)} title="View details">
                    <Eye size={14} />
                  </button>
                  <button type="button" className="ws-icon-btn ws-icon-btn--ghost" onClick={() => openLifecycle(emp)} title="Lifecycle">
                    <GitBranch size={14} />
                  </button>
                  {canEdit && (
                    <>
                      <button type="button" className="ws-icon-btn ws-icon-btn--ghost" onClick={() => openEdit(emp)} title="Edit">
                        <Edit3 size={14} />
                      </button>
                      <button type="button" className="ws-icon-btn ws-icon-btn--ghost ws-icon-btn--danger" onClick={() => handleDelete(emp)} title="Delete">
                        <Trash2 size={14} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="data-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>
                  <span className="ws-th-inner"><Users size={13} /> Employee</span>
                </th>
                <th>
                  <span className="ws-th-inner"><Building2 size={13} /> Department</span>
                </th>
                <th>
                  <span className="ws-th-inner"><Briefcase size={13} /> Designation</span>
                </th>
                <th>Manager</th>
                <th>
                  <span className="ws-th-inner"><Calendar size={13} /> Joined</span>
                </th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredEmployees.map((emp) => (
                <tr key={emp.id}>
                  <td>
                    <PersonCell name={emp.full_name} subtitle={`${emp.employee_id} · ${emp.email}`} photoUrl={emp.photo_url} email={emp.email} />
                  </td>
                  <td>{emp.department}</td>
                  <td>{emp.designation}</td>
                  <td style={{ color: 'var(--text-secondary)' }}>{emp.manager || '—'}</td>
                  <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
                    {String(emp.date_of_joining).slice(0, 10)}
                  </td>
                  <td>
                    <StatusBadge label={emp.status} tone={emp.is_active ? 'active' : 'neutral'} />
                  </td>
                  <td>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.25rem' }}>
                      <button
                        type="button"
                        className="ws-icon-btn ws-icon-btn--ghost"
                        onClick={() => setDetailEmp(emp)}
                        title="View details"
                        aria-label={`View ${emp.full_name}`}
                      >
                        <Eye size={14} />
                      </button>
                      <button
                        type="button"
                        className="ws-icon-btn ws-icon-btn--ghost"
                        onClick={() => openLifecycle(emp)}
                        title="Lifecycle & exit tracking"
                        aria-label={`Lifecycle for ${emp.full_name}`}
                      >
                        <GitBranch size={14} />
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            className="ws-icon-btn ws-icon-btn--ghost"
                            onClick={() => openEdit(emp)}
                            title="Edit employee"
                            aria-label={`Edit ${emp.full_name}`}
                          >
                            <Edit3 size={14} />
                          </button>
                          <button
                            type="button"
                            className="ws-icon-btn ws-icon-btn--ghost ws-icon-btn--danger"
                            onClick={() => handleDelete(emp)}
                            title="Delete employee"
                            aria-label={`Delete ${emp.full_name}`}
                          >
                            <Trash2 size={14} />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Employee Details Slide-Over Drawer */}
      <Drawer
        open={Boolean(detailEmp)}
        onClose={() => setDetailEmp(null)}
        title={detailEmp?.full_name || 'Employee'}
        subtitle={detailEmp ? `${detailEmp.employee_id} · ${detailEmp.email}` : ''}
        badges={
          detailEmp && (
            <>
              <StatusBadge label={detailEmp.status} tone={detailEmp.is_active ? 'active' : 'neutral'} />
              <StatusBadge label={detailEmp.employment_type} tone="info" dot={false} />
            </>
          )
        }
        footer={
          detailEmp && (
            <>
              <Link to={`/app/profile/employees/${detailEmp.id}`} className="btn btn-secondary btn-sm">
                <ExternalLink size={13} />
                <span>Full Profile</span>
              </Link>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => openLifecycle(detailEmp)}>
                <GitBranch size={13} />
                <span>Lifecycle</span>
              </button>
              {canEdit && (
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => {
                    const target = detailEmp;
                    setDetailEmp(null);
                    openEdit(target);
                  }}
                >
                  <Edit3 size={13} />
                  <span>Edit Profile</span>
                </button>
              )}
            </>
          )
        }
      >
        {detailEmp && (
          <div style={{ display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem', paddingBottom: '0.85rem', borderBottom: '1px solid var(--border-subtle)' }}>
              <Avatar src={detailEmp.photo_url} name={detailEmp.full_name} email={detailEmp.email} size="lg" ring />
              <div>
                <div style={{ fontWeight: 600, fontSize: '1rem' }}>{detailEmp.full_name}</div>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  {detailEmp.designation} · {detailEmp.department}
                </div>
              </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.9rem', fontSize: '0.84rem' }}>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Department</div>
                <div style={{ fontWeight: 600, marginTop: '0.2rem' }}>{detailEmp.department}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Designation</div>
                <div style={{ fontWeight: 600, marginTop: '0.2rem' }}>{detailEmp.designation}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Manager</div>
                <div style={{ fontWeight: 600, marginTop: '0.2rem' }}>{detailEmp.manager || '—'}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Location</div>
                <div style={{ fontWeight: 600, marginTop: '0.2rem' }}>{detailEmp.location || '—'}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Date Joined</div>
                <div style={{ fontWeight: 600, marginTop: '0.2rem' }}>{String(detailEmp.date_of_joining).slice(0, 10)}</div>
              </div>
              <div>
                <div className="kpi-tile-label" style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Skills</div>
                <div style={{ fontWeight: 500, marginTop: '0.2rem' }}>{detailEmp.skills || '—'}</div>
              </div>
            </div>
          </div>
        )}
      </Drawer>

      {/* Lifecycle Drawer */}
      <Drawer
        open={Boolean(lifecycleEmp)}
        onClose={() => setLifecycleEmp(null)}
        title={lifecycleEmp ? `Lifecycle · ${lifecycleEmp.full_name}` : 'Lifecycle'}
        subtitle={lifecycleEmp ? `${lifecycleEmp.employee_id} · ${lifecycleEmp.department}` : ''}
      >
        {lifecycleEmp && (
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
                    <input
                      type="date"
                      className="form-input"
                      required
                      value={lifecycleForm.exit_date}
                      onChange={(e) => setLifecycleForm({ ...lifecycleForm, exit_date: e.target.value })}
                      disabled={!canEdit}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Exit Reason</label>
                    <select
                      className="form-select"
                      value={lifecycleForm.exit_reason}
                      onChange={(e) => setLifecycleForm({ ...lifecycleForm, exit_reason: e.target.value })}
                      disabled={!canEdit}
                    >
                      <option value="">Select reason</option>
                      {['Resignation', 'Termination', 'Layoff', 'Retirement', 'Contract End', 'Relocation', 'Other'].map((r) => (
                        <option key={r} value={r}>{r}</option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="form-field">
                  <label className="form-label">Exit Notes</label>
                  <textarea
                    rows={3}
                    className="form-textarea"
                    value={lifecycleForm.exit_notes}
                    onChange={(e) => setLifecycleForm({ ...lifecycleForm, exit_notes: e.target.value })}
                    disabled={!canEdit}
                  />
                </div>
              </>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.35rem' }}>
              <button type="button" className="btn btn-secondary" onClick={() => setLifecycleEmp(null)}>Close</button>
              {canEdit && (
                <button type="submit" className="btn btn-primary" disabled={saving}>
                  {saving ? 'Saving...' : 'Update Lifecycle'}
                </button>
              )}
            </div>
          </form>
        )}
      </Drawer>

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? 'Edit Employee' : 'Add Employee'}
        subtitle="Enter core profile, department and reporting details."
      >
        <form onSubmit={handleSave} style={{ display: 'grid', gap: '0.85rem' }}>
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
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.35rem' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>Cancel</button>
            <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving...' : 'Save Employee'}</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
