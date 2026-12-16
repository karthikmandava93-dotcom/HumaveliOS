import { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Plus, Shield, Trash2, Eye, EyeOff } from 'lucide-react';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';

export function AdminPage() {
  const {user:currentUser}=useAuth();
  const dialogRef=useRef(null);
  const [editing,setEditing]=useState(null);
  const [editMode,setEditMode]=useState('role');
  const [modalError,setModalError]=useState('');
  const [copyNotice,setCopyNotice]=useState('');
  const [rowBusy,setRowBusy]=useState(false);
  const [users, setUsers] = useState([]);
  const [logs, setLogs] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [logSearch, setLogSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({ email: '', password: '', role: 'employee', employee_id: '' });
  const [saving, setSaving] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [lookupError, setLookupError] = useState('');
  const [userSearch, setUserSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupPage, setLookupPage] = useState(0);
  const closeModal = () => {
    setModalOpen(false); setShowPassword(false); setConfirmPassword(''); setEditing(null); setModalError(''); setCopyNotice(''); setEmployees([]);
    setForm({ email: '', password: '', role: 'employee', employee_id: '' });
  };
  const passwordValid = form.password.length >= 10 && /[A-Z]/.test(form.password) && /[a-z]/.test(form.password) && /\d/.test(form.password) && /[^A-Za-z0-9]/.test(form.password);
  const generatePassword = () => {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
    const values = crypto.getRandomValues(new Uint32Array(20));
    const password = 'Aa1!' + Array.from(values, n => chars[n % chars.length]).join('');
    setForm(f => ({ ...f, password })); setConfirmPassword(password);
  };
  const openModal=(account=null,mode='role')=>{
    setEditing(account);setEditMode(mode);setModalError('');setCopyNotice('');setShowPassword(false);setConfirmPassword('');
    setEmployees([]);setEmployeeSearch('');setLookupPage(0);setLookupError('');
    setForm(account?{email:account.email,password:'',role:account.role,employee_id:account.employee_id?String(account.employee_id):''}:{email:'',password:'',role:'employee',employee_id:''});
    setModalOpen(true);
  };
  useEffect(()=>{
    if(!modalOpen)return;
    const dialog=dialogRef.current;
    const previous=document.activeElement;
    dialog.showModal();
    return ()=>{if(dialog.open)dialog.close();if(previous instanceof HTMLElement&&previous.isConnected)previous.focus();};
  },[modalOpen]);
  const copyPassword=async()=>{
    try{await navigator.clipboard.writeText(form.password);setCopyNotice('Password copied. Share securely and clear your clipboard afterward.');}
    catch{setCopyNotice('Clipboard unavailable. Reveal the password to copy manually.');}
  };
  const visibleUsers = users.filter(u => (!roleFilter || u.role === roleFilter) &&
    (u.email + ' ' + (u.employee_name || '')).toLowerCase().includes(userSearch.toLowerCase()));

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const q = logSearch.trim() ? `?search=${encodeURIComponent(logSearch.trim())}&limit=100` : '?limit=100';
      const results = await Promise.allSettled([
        apiRequest('/users'),
        apiRequest(`/audit-logs${q}`),
      ]);
      if (results[0].status === 'fulfilled') setUsers(results[0].value);
      if (results[1].status === 'fulfilled') setLogs(results[1].value);
      const failures = results.flatMap((r, i) => r.status === 'rejected' ? [`${i === 0 ? 'User accounts' : 'Audit logs'}: ${r.reason.message || 'Unavailable'}`] : []);
      setError(failures.join('; '));
    } catch (err) {
      setError(err.message || 'Administrator access required.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (!modalOpen || form.role !== 'employee' || (editing && editMode!=='link')) return;
    const controller = new AbortController();
    setLookupBusy(true); setLookupError('');
    apiRequest(`/users/employee-link-options?limit=100&skip=${lookupPage * 100}&search=${encodeURIComponent(employeeSearch)}`, { signal: controller.signal })
      .then(rows => { if (!controller.signal.aborted) setEmployees(rows); })
      .catch(err => { if (!controller.signal.aborted) { setEmployees([]); setLookupError(err.message || 'Employee lookup unavailable'); } })
      .finally(() => { if (!controller.signal.aborted) setLookupBusy(false); });
    return () => controller.abort();
  }, [modalOpen, form.role, employeeSearch, lookupPage, editing, editMode]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    if ((!editing || editMode==='password') && (!passwordValid || form.password !== confirmPassword)) { setModalError('Use a valid password and matching confirmation.'); return; }
    setModalError('');
    setSaving(true);
    setError('');
    setNotice('');
    try {
      if(editing){
        if(editMode==='role') {
          if(form.role!==editing.role)await apiRequest(`/users/${editing.id}`,{method:'PUT',body:{role:form.role}});
        }else if(editMode==='password'){
          await apiRequest(`/users/${editing.id}`,{method:'PUT',body:{password:form.password}});
        }else{
          await apiRequest(`/users/${editing.id}/employee`,{method:'PUT',body:{employee_id:form.employee_id?Number(form.employee_id):null}});
        }
      }else await apiRequest('/users', {
        method: 'POST',
        body: {
          email: form.email.trim(),
          password: form.password,
          role: form.role,
          employee_id: form.role === 'employee' && form.employee_id ? Number(form.employee_id) : null,
        },
      });
      closeModal();
      setNotice(editing?'User account updated.':'User account created.');
      await loadData();
    } catch (err) {
      setModalError(err.message || 'Could not save user.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u) => {
    setRowBusy(true);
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
    } finally {setRowBusy(false);}
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Delete user ${u.email}?`)) return;
    setRowBusy(true);
    setError('');
    setNotice('');
    try {
      await apiRequest(`/users/${u.id}`, { method: 'DELETE' });
      setNotice(`Deleted user ${u.email}.`);
      await loadData();
    } catch (err) {
      setError(err.message || 'Could not delete user.');
    } finally {setRowBusy(false);}
  };

  return (
    <>
      <div className="app-page-header">
        <div>
          <div className="module-header-kicker">Administration</div>
          <h1 className="app-page-title">Users &amp; Audit Logs</h1>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            Manage user roles, employee links and inspect server-recorded security audit events.
          </p>
        </div>
        <button type="button" className="btn btn-primary btn-sm" onClick={()=>openModal()}>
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
        <div className="surface-card module-loading" style={{ padding: '1.25rem' }} role="status"><span className="module-loading-label">Loading users &amp; audit logs...</span><div className="workspace-skeleton" aria-hidden="true" /><div className="workspace-skeleton" aria-hidden="true" /></div>
      ) : (
        <>
          <section style={{ display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Shield size={17} color="var(--brand-primary)" />
              <span>User Accounts ({users.length})</span>
            </h2>
            <div style={{display:'flex',gap:'0.5rem',flexWrap:'wrap'}}>
              <input className="form-input" aria-label="Search users" placeholder="Search users" value={userSearch} onChange={e=>setUserSearch(e.target.value)}/>
              <select className="form-select" aria-label="Filter user role" value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}>
                <option value="">All roles</option>{['admin','hr','manager','employee'].map(role=><option key={role} value={role}>{role}</option>)}
              </select>
            </div>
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
                  {visibleUsers.length === 0 && <tr><td colSpan={5}>No matching user accounts.</td></tr>}
                  {visibleUsers.map((u) => (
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
                        <div style={{ display: 'flex', gap: '0.4rem',flexWrap:'wrap' }}>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={rowBusy||String(u.id)===String(currentUser?.sub)} onClick={()=>openModal(u,'role')}>Edit role</button>
                          {u.role==='employee'&&<button type="button" className="btn btn-secondary btn-sm" disabled={rowBusy} onClick={()=>openModal(u,'link')}>Link profile</button>}
                          <button type="button" className="btn btn-secondary btn-sm" disabled={rowBusy||String(u.id)===String(currentUser?.sub)} onClick={()=>openModal(u,'password')}>Reset password</button>
                          <button type="button" className="btn btn-secondary btn-sm" disabled={rowBusy||String(u.id)===String(currentUser?.sub)} onClick={() => handleToggleActive(u)}>
                            {u.is_active ? 'Deactivate' : 'Activate'}
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" disabled={rowBusy||String(u.id)===String(currentUser?.sub)} onClick={() => handleDeleteUser(u)} aria-label={`Delete ${u.email}`} title="Delete user">
                            <Trash2 size={14} color="var(--status-danger)" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section style={{ display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
              <h2 style={{ fontSize: '1.2rem' }}>Audit Logs ({logs.length})</h2>
              <form
                style={{ display: 'flex', gap: '0.5rem' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  loadData();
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
            </div>
          </section>
        </>
      )}

      {modalOpen && (
        <dialog ref={dialogRef} className="modal-panel" aria-label={editing?'Edit user':'Create user'} onCancel={e=>{e.preventDefault();if(!saving)closeModal();}} style={{maxHeight:'90vh',overflowY:'auto',margin:'auto'}}>
            <h2 style={{ fontSize: '1.3rem', marginBottom: '1rem' }}>{editing?'Edit User Account':'Create User Account'}</h2>
            {modalError&&<div role="alert" className="app-alert app-alert--error">{modalError}</div>}
            <form onSubmit={handleCreateUser} style={{ display: 'grid', gap: '0.9rem' }}>
              <div className="form-field">
                <label className="form-label" htmlFor="admin-email">Email *</label>
                <input id="admin-email" type="email" readOnly={Boolean(editing)} className="form-input" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              </div>
              {(!editing||editMode==='password')&&<div className="form-field">
                <label className="form-label" htmlFor="temporary-password">Temporary Password (min 10 chars) *</label>
                <div style={{display:'flex',gap:'0.5rem'}}>
                  <input id="temporary-password" type={showPassword?'text':'password'} autoComplete="new-password" className="form-input" required minLength={10} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
                  <button type="button" className="btn btn-secondary" aria-label={showPassword?'Hide password':'Show password'} onClick={()=>setShowPassword(v=>!v)}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>}</button>
                </div>
                <small>At least 10 characters, uppercase, lowercase, number and symbol. {passwordValid?'Format requirements met.':''}</small>
                <div style={{display:'flex',gap:'0.5rem',flexWrap:'wrap'}}><button type="button" className="btn btn-secondary btn-sm" onClick={generatePassword}>Generate password</button>
                <button type="button" className="btn btn-secondary btn-sm" disabled={!form.password} onClick={copyPassword}>Copy password</button></div>
                {copyNotice&&<small role="status">{copyNotice}</small>}
                <label className="form-label" htmlFor="confirm-password">Confirm password *</label>
                <input id="confirm-password" type={showPassword?'text':'password'} autoComplete="new-password" className="form-input" required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/>
              </div>}
              {(!editing||editMode==='role')&&<div className="form-field">
                <label className="form-label" htmlFor="admin-role">Role *</label>
                <select id="admin-role" className="form-select" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, employee_id:'' })}>
                  <option value="employee">Employee</option>
                  <option value="manager">Manager</option>
                  <option value="hr">HR</option>
                  <option value="admin">Admin</option>
                </select>
              </div>}
              {editing&&editMode==='role'&&editing.role==='employee'&&form.role!=='employee'&&<p role="status">Changing role removes the employee link and revokes existing sessions.</p>}
              {form.role === 'employee' && (!editing||editMode==='link') && (
                <div className="form-field">
                  <label className="form-label" htmlFor="employee-link">Link Employee Profile (optional)</label>
                  <input className="form-input" aria-label="Search employee profiles" value={employeeSearch} onChange={e=>{setEmployeeSearch(e.target.value);setLookupPage(0);setForm(f=>({...f,employee_id:''}));}} placeholder="Search name or employee ID"/>
                  {lookupBusy && <small role="status">Loading employee profiles…</small>}
                  {lookupError && <small role="alert">{lookupError}</small>}
                  <div style={{display:'flex',gap:'0.5rem'}}>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={lookupBusy||lookupPage===0} onClick={()=>{setLookupPage(p=>p-1);setForm(f=>({...f,employee_id:''}));}}>Previous</button>
                    <button type="button" className="btn btn-secondary btn-sm" disabled={lookupBusy||employees.length<100} onClick={()=>{setLookupPage(p=>p+1);setForm(f=>({...f,employee_id:''}));}}>Next</button>
                  </div>
                  <select id="employee-link" className="form-select" disabled={lookupBusy} value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value })}>
                    <option value="">Not linked</option>
                    {form.employee_id&&!employees.some(e=>String(e.id)===String(form.employee_id))&&<option value={form.employee_id}>{editing?.employee_name||"Selected employee"}</option>}
                    {employees.map((emp) => (
                      <option key={emp.id} value={emp.id}>{emp.full_name} ({emp.employee_id})</option>
                    ))}
                  </select>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
                <button type="button" className="btn btn-secondary" disabled={saving} onClick={closeModal}>Cancel</button>
                <button type="submit" className="btn btn-primary" disabled={saving || ((!editing||editMode==='password')&&(!passwordValid||form.password!==confirmPassword)) || ((!editing||editMode==='link')&&form.role==='employee'&&lookupBusy)}>{saving?'Saving...':editing?'Save changes':'Create User'}</button>
              </div>
            </form>
        </dialog>
      )}
    </>
  );
}
