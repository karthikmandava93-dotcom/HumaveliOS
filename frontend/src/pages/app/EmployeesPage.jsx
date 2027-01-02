import { useSearchParams } from 'react-router-dom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Building2, CheckCircle2, ChevronLeft, ChevronRight, Edit3, GitBranch, Plus, RefreshCw, Search, Trash2, UserCheck, UserMinus, Users, X } from 'lucide-react';
import '../../styles/employees-360.css';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { ReportingLineReview } from './ReportingLineReview';
import { managerReferenceReview } from '../../lib/reportingLines';
import { SkillsInventory } from './SkillsInventory';
import { EmployeeRecordReview } from './EmployeeRecordReview';
import { OrganisationPanel } from './OrganisationPanel';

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

const PAGE_SIZE = 12;
const label = (value) => value == null || value === '' ? 'Not recorded' : String(value);
const initials = (name) => String(name || 'Employee').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
const optionsFor = (rows, key) => [...new Set(rows.map(row => row[key]).filter(Boolean))].sort((a,b) => a.localeCompare(b));

function EmployeeProfile({ employee, canEdit, onClose, onEdit, onLifecycle }) {
  const dialog = useRef(null);
  useEffect(() => { const node = dialog.current; node.showModal(); return () => node.close(); }, []);
  return (
    <dialog ref={dialog} className="emp-profile-dialog" aria-labelledby="employee-profile-title" onCancel={(event) => { event.preventDefault(); onClose(); }} onClick={(event) => { if (event.target === dialog.current) onClose(); }}>
      <div className="emp-profile-content">
        <header className="emp-profile-header">
          <span className="emp-avatar emp-avatar-large" aria-hidden="true">{initials(employee.full_name)}</span>
          <div><div className="module-header-kicker">Employee profile</div><h2 id="employee-profile-title">{employee.full_name}</h2><p>{employee.designation} · {employee.employee_id}</p></div>
          <button type="button" className="btn btn-ghost btn-sm" aria-label="Close profile" onClick={onClose}><X size={20}/></button>
        </header>
        <span className={`status-pill ${employee.is_active ? 'status-pill--active' : 'status-pill--neutral'}`}>{label(employee.status)}</span>
        <section className="emp-profile-section"><h3>Employment details</h3><dl>
          {[['Work email',employee.email],['Department',employee.department],['Employment type',employee.employment_type],['Date of joining',employee.date_of_joining?.slice(0,10)],['Location',employee.location],['Reporting manager',employee.manager]].map(([title,value]) => <div key={title}><dt>{title}</dt><dd>{label(value)}</dd></div>)}
        </dl></section>
        <section className="emp-profile-section"><h3>Skills</h3><p>{label(employee.skills)}</p></section>
        <footer className="emp-profile-actions">
          <button type="button" className="btn btn-secondary" onClick={onLifecycle}><GitBranch size={15}/> Lifecycle</button>
          {canEdit && <button type="button" className="btn btn-primary" onClick={onEdit}><Edit3 size={15}/> Edit employee</button>}
        </footer>
      </div>
    </dialog>
  );
}

export function EmployeesPage() {
  const { user } = useAuth();
  const [flagshipParams,setFlagshipParams]=useSearchParams();
  const canEdit = user?.role === 'admin' || user?.role === 'hr';

  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [department, setDepartment] = useState('');
  const [employmentType, setEmploymentType] = useState('');
  const [sort, setSort] = useState('name');
  const [page, setPage] = useState(0);
  const [profileId, setProfileId] = useState(null);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return employees.filter(emp => (!term || [emp.employee_id,emp.full_name,emp.email,emp.designation,emp.skills,emp.manager].some(value => String(value ?? '').toLowerCase().includes(term)))
      && (!statusFilter || (statusFilter === 'active' ? emp.is_active === true : emp.is_active === false))
      && (!department || emp.department === department) && (!employmentType || emp.employment_type === employmentType))
      .sort((a,b) => sort === 'recent' ? String(b.date_of_joining || '').localeCompare(String(a.date_of_joining || '')) || a.id-b.id
        : sort === 'id' ? String(a.employee_id).localeCompare(String(b.employee_id),undefined,{numeric:true}) : String(a.full_name).localeCompare(String(b.full_name)) || a.id-b.id);
  }, [employees, search, statusFilter, department, employmentType, sort]);
  const pageCount = Math.max(1,Math.ceil(filtered.length/PAGE_SIZE));
  const currentPage = Math.min(page,pageCount-1);
  const visible = filtered.slice(currentPage*PAGE_SIZE,(currentPage+1)*PAGE_SIZE);
  const profile = employees.find(emp => emp.id === profileId);
  const departments = optionsFor(employees,'department');
  const active = employees.filter(emp => emp.is_active === true).length;
  const inactive = employees.filter(emp => emp.is_active === false).length;
  const resetFilters = () => { setSearch(''); setStatusFilter(''); setDepartment(''); setEmploymentType(''); setSort('name'); setPage(0); };

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_EMP);
  const managerReference = useMemo(()=>modalOpen&&canEdit?managerReferenceReview(employees,form.manager,editingId):null,[modalOpen,canEdit,employees,form.manager,editingId]);
  const [saving, setSaving] = useState(false);

  const [lifecycleEmp, setLifecycleEmp] = useState(null);
  const [lifecycleForm, setLifecycleForm] = useState({
    lifecycle_status: 'Active',
    exit_date: '',
    exit_reason: '',
    exit_notes: '',
  });

  const loadEmployees = useCallback(async (signal) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest('/employees/search', { signal });
      if (signal?.aborted) return;
      if (!Array.isArray(res)) throw new Error('Unexpected employee directory response.');
      setEmployees(res);
    } catch (err) {
      if (signal?.aborted) return;
      setEmployees([]);
      setError(err.message || 'Could not load employees.');
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setEmployees([]); setProfileId(null); setPage(0);
    loadEmployees(controller.signal);
    return () => controller.abort();
  }, [loadEmployees, user?.role, user?.email]);

  const openCreate = () => {
    if (!canEdit) return;
    setEditingId(null);
    setForm(EMPTY_EMP);
    setModalOpen(true);
  };

  useEffect(() => {
    if (flagshipParams.get('create') !== '1') return;
    if (canEdit) { setEditingId(null); setForm(EMPTY_EMP); setModalOpen(true); }
    const next = new URLSearchParams(flagshipParams); next.delete('create');
    setFlagshipParams(next, { replace: true });
  }, [flagshipParams, setFlagshipParams, canEdit]);

  const openEdit = (emp) => {
    if (!canEdit) return;
    setProfileId(null);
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
    if (!canEdit || saving) return;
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
    if (!canEdit || !window.confirm(`Archive employee ${emp.full_name} (${emp.employee_id})?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/employees/${emp.id}`, { method: 'DELETE' });
      setNotice(`Archived ${emp.full_name}.`);
      setProfileId(null);
      await loadEmployees();
    } catch (err) {
      setError(err.message || 'Could not delete employee.');
    }
  };

  const openLifecycle = async (emp) => {
    setError('');
    try {
      const lc = await apiRequest(`/employees/${emp.id}/lifecycle`);
      setProfileId(null);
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
    if (!canEdit || !lifecycleEmp || saving) return;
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

  return (
    <div className="employees-360">
      <div className="app-page-header emp-page-heading">
        <div>
          <div className="module-header-kicker">People operations</div>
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

      {user?.role === 'hr' && <OrganisationPanel key={user?.email} />}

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

      {!loading && !error && <div className="app-kpi-grid emp-kpis" aria-label="Directory metrics">
        {[[user?.role === 'manager' ? 'Direct reports' : 'Total employees',employees.length,Users],['Active employees',active,UserCheck],['Inactive employees',inactive,UserMinus],['Departments',departments.length,Building2]].map(([title,value,Icon]) => <div className="app-kpi-card" key={title}><div className="emp-kpi-head"><span className="kpi-tile-label">{title}</span><Icon size={19} aria-hidden="true"/></div><div className="kpi-tile-value">{value}</div></div>)}
      </div>}
      {canEdit&&!loading&&!error&&<ReportingLineReview key={"reporting:"+(user?.sub ?? user?.id ?? user?.email)+":"+user?.role} employees={employees} onProfile={setProfileId}/>}
      {canEdit&&!loading&&!error&&<SkillsInventory key={"skills:"+(user?.sub ?? user?.id ?? user?.email)+":"+user?.role} employees={employees} onProfile={setProfileId}/>}
      {canEdit&&!loading&&!error&&<EmployeeRecordReview key={"completeness:"+(user?.sub ?? user?.id ?? user?.email)+":"+user?.role} employees={employees} onProfile={setProfileId}/>}
      <section className="surface-card emp-directory">
        <header className="emp-directory-head"><div><h2>Employee directory</h2><p>{user?.role === 'manager' ? 'Your assigned team only' : 'Manage workforce records and reporting lines'}</p></div><button type="button" className="btn btn-secondary btn-sm" onClick={() => loadEmployees()} disabled={loading}><RefreshCw size={14}/> Refresh</button></header>
        <div className="emp-filters">
          <label className="emp-search"><Search size={17} aria-hidden="true"/><input type="search" className="form-input" aria-label="Search employees" placeholder="Search employees..." value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/></label>
          <select className="form-select" aria-label="Filter employees by department" title={department || "All departments"} value={department} onChange={e=>{setDepartment(e.target.value);setPage(0);}}><option value="">All departments</option>{departments.map(value=><option key={value}>{value}</option>)}</select>
          <select className="form-select" aria-label="Filter employees by status" value={statusFilter} onChange={e=>{setStatusFilter(e.target.value);setPage(0);}}><option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option></select>
          <select className="form-select" aria-label="Filter employees by employment type" title={employmentType || "All employment types"} value={employmentType} onChange={e=>{setEmploymentType(e.target.value);setPage(0);}}><option value="">All employment types</option>{optionsFor(employees,'employment_type').map(value=><option key={value}>{value}</option>)}</select>
          <select className="form-select" aria-label="Sort employees" value={sort} onChange={e=>{setSort(e.target.value);setPage(0);}}><option value="name">Name A–Z</option><option value="recent">Recently joined</option><option value="id">Employee ID</option></select>
          <button type="button" className="btn btn-secondary btn-sm" onClick={resetFilters}>Clear filters</button>
        </div>
        {loading ? <div className="module-loading emp-state" role="status"><span className="module-loading-label">Loading employees...</span><div className="workspace-skeleton" aria-hidden="true"/><div className="workspace-skeleton" aria-hidden="true"/></div>
          : error && employees.length===0 ? <div className="app-empty-state"><strong>Directory unavailable</strong><button type="button" className="btn btn-secondary" onClick={()=>loadEmployees()}>Retry</button></div>
          : !filtered.length ? <div className="app-empty-state"><Users size={28} color="var(--brand-primary)"/><strong>No employees found</strong><p>Try clearing your filters{canEdit ? ' or add an employee record' : ''}.</p><button type="button" className="btn btn-secondary" onClick={resetFilters}>Reset filters</button></div>
          : <><div className="data-table-wrap emp-table-wrap"><table className="data-table emp-table"><thead><tr><th>Employee</th><th>Department & role</th><th>Reporting manager</th><th>Employment</th><th>Status</th><th>Actions</th></tr></thead><tbody>
          {visible.map(emp=><tr key={emp.id}><td><button type="button" className="emp-person" aria-label={`View profile for ${emp.full_name} (${emp.employee_id})`} onClick={()=>setProfileId(emp.id)}><span className="emp-avatar" aria-hidden="true">{initials(emp.full_name)}</span><span><strong>{emp.full_name}</strong><small>{emp.employee_id}</small><small>{emp.email}</small></span></button></td><td><strong>{emp.department}</strong><small>{emp.designation}</small></td><td>{label(emp.manager)}</td><td>{label(emp.employment_type)}<small>{label(emp.location)}</small></td><td><span className={`status-pill ${emp.is_active ? 'status-pill--active' : 'status-pill--neutral'}`}>{emp.status}</span></td><td><div className="emp-row-actions">
          <button type="button" className="btn btn-ghost btn-sm" aria-label={`Lifecycle for ${emp.full_name}`} title="Lifecycle" onClick={()=>openLifecycle(emp)}><GitBranch size={16}/></button>
          {canEdit && <><button type="button" className="btn btn-ghost btn-sm" aria-label={`Edit ${emp.full_name}`} title="Edit" onClick={()=>openEdit(emp)}><Edit3 size={16}/></button><button type="button" className="btn btn-ghost btn-sm" aria-label={`Archive ${emp.full_name}`} title="Archive" onClick={()=>handleDelete(emp)}><Trash2 size={16} color="var(--status-danger)"/></button></>}
          </div></td></tr>)}
          </tbody></table></div><footer className="emp-pagination"><span role="status">{currentPage*PAGE_SIZE+1}–{Math.min((currentPage+1)*PAGE_SIZE,filtered.length)} of {filtered.length} employees{filtered.length!==employees.length ? ` · ${employees.length} in directory` : ''}</span><div><button type="button" className="btn btn-secondary btn-sm" aria-label="Previous employee page" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}><ChevronLeft size={15}/></button><span>Page {currentPage+1} of {pageCount}</span><button type="button" className="btn btn-secondary btn-sm" aria-label="Next employee page" disabled={currentPage>=pageCount-1} onClick={()=>setPage(currentPage+1)}><ChevronRight size={15}/></button></div></footer></>}
      </section>

      {profile && <EmployeeProfile employee={profile} canEdit={canEdit} onClose={()=>setProfileId(null)} onEdit={()=>openEdit(profile)} onLifecycle={()=>openLifecycle(profile)}/>}

      {modalOpen && canEdit && (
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
                  <label className="form-label" htmlFor="employee-manager-reference">Manager</label>
                  <input id="employee-manager-reference" className="form-input" value={form.manager} onChange={(e) => setForm({ ...form, manager: e.target.value })} />
                  <small>Enter a recorded employee ID, name or work email. Prefer a unique employee ID.</small>
                  {managerReference?.state==='ambiguous'&&<small role="status">Multiple directory matches. Choose a unique employee ID to resolve the reporting reference.</small>}
                  {managerReference?.state==='inactive'&&<small role="status">This reference matches an inactive employee.</small>}
                  {managerReference?.state==='self'&&<small role="status">This employee cannot report to their own profile.</small>}
                  {managerReference?.state==='unresolved'&&<small>No exact directory match. Verify an external manager account email before saving.</small>}
                  {managerReference?.suggestions.length>0&&<label className="form-field">Choose a directory reference<select className="form-select" style={{minWidth:0,width:'100%'}} value="" onChange={e=>{if(e.target.value)setForm(previous=>({...previous,manager:e.target.value}));}}><option value="">Select employee ID</option>{managerReference.suggestions.map(employee=><option key={employee.id} value={employee.employee_id}>{employee.full_name} · {employee.employee_id}</option>)}</select>{managerReference.count>10&&<small>Showing 10 matches. Refine the manager search.</small>}</label>}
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
    </div>
  );
}
