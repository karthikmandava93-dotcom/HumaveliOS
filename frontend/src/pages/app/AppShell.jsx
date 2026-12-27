import { UpcomingCapabilities } from './UpcomingCapabilities';
import '../../styles/flagship.css';
import { apiRequest } from '../../lib/api';
import { PanelLeft, ExternalLink, ChevronRight, Plus, RefreshCw, Bell } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Settings } from 'lucide-react';
import { Link, NavLink, Navigate, Outlet, useNavigate, useLocation } from 'react-router-dom';
import {
  BarChart3,
  Briefcase,
  CheckSquare,
  FileClock,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  Radar,
  Search,
  Shield,
  Sun,
  Target,
  Users,
  X,
} from 'lucide-react';
import { HumaveliLogo } from '../../components/brand/HumaveliLogo';
import { useAuth } from '../../lib/auth';
import { usePageMeta } from '../../lib/seo';
import { canAccessWorkspace } from '../../lib/workspaceAccess';
import { useTheme } from '../../lib/theme';

function QuickJumpDialog({query, onQuery, onClose, children}) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    dialog.querySelector('input')?.focus();
    return () => { if (dialog.open) dialog.close(); };
  }, []);
  return <dialog ref={ref} className="modal-panel flagship-jump" aria-label="Quick jump" onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget)onClose();}}>
    <div className="flagship-panel-head"><label className="form-label" htmlFor="quick-jump-input">Jump to module</label><button type="button" className="flagship-icon" aria-label="Close quick jump" onClick={onClose}><X size={18}/></button></div>
    <input id="quick-jump-input" className="form-input" autoFocus value={query} placeholder="Search workspace modules" onChange={e=>onQuery(e.target.value)}/>
    {children}
  </dialog>;
}

function FlagshipAccountSettings({user, role, theme, setTheme, onClose, onLogout}) {
  const dialogRef = useRef(null);
  const [copyStatus,setCopyStatus] = useState('');
  const [linkStatus,setLinkStatus] = useState('Checking…');
  useEffect(()=>{
    const controller=new AbortController();
    apiRequest('/attendance-leave/access',{signal:controller.signal}).then(access=>{
      if(!controller.signal.aborted)setLinkStatus(access?.role===role&&Object.prototype.hasOwnProperty.call(access,'own_employee_id')?(access.own_employee_id==null?'Not linked to an active employee record':'Linked to an active employee record'):'Unable to verify');
    }).catch(()=>{if(!controller.signal.aborted)setLinkStatus('Unable to verify');});
    return ()=>controller.abort();
  },[role,user.email]);
  const [signingOut,setSigningOut] = useState(false);
  const roleLabel = {hr:'HR',admin:'Administrator',manager:'Manager',employee:'Employee'}[role] || role;
  const name = user.full_name || user.name || '';
  const initials = (name || user.email || roleLabel).split(/[\s._@-]+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('') || 'HR';
  useEffect(() => {
    const dialog = dialogRef.current;
    const previous = document.activeElement;
    dialog.showModal();
    return () => { if (dialog.open) dialog.close(); if(previous instanceof HTMLElement&&previous.isConnected)previous.focus(); };
  }, []);
  async function copyEmail(){
    try { await navigator.clipboard.writeText(user.email); setCopyStatus('Email copied.'); }
    catch { setCopyStatus('Clipboard unavailable. Select the email to copy it manually.'); }
  }
  async function signOut(){
    if(signingOut)return;
    setSigningOut(true);
    try { await onLogout(); } finally { setSigningOut(false); }
  }
  return <dialog ref={dialogRef} className="flagship-settings" aria-labelledby="flagship-settings-title" onCancel={e=>{e.preventDefault();onClose();}}>
    <div className="flagship-panel-head"><h2 id="flagship-settings-title">Profile &amp; Settings</h2><button type="button" className="flagship-icon" aria-label="Close settings" onClick={onClose} autoFocus><X size={18}/></button></div>
    <div className="flagship-settings-account"><span aria-hidden="true" className="flagship-avatar">{initials}</span><div><strong>{name||'Your account'}</strong><small>{roleLabel} workspace</small></div></div>
    <dl><div><dt>Email</dt><dd>{user.email || 'Unavailable'}</dd></div><div><dt>Workspace role</dt><dd>{roleLabel}</dd></div><div><dt>Employee profile</dt><dd>{linkStatus}</dd></div></dl>
    {user.email&&<button type="button" className="btn btn-secondary" onClick={copyEmail}>Copy account email</button>}
    {copyStatus&&<p role="status" className="flagship-settings-note">{copyStatus}</p>}
    <section className="flagship-settings-controls" aria-label="Appearance"><h3>Appearance</h3><div className="flagship-settings-theme">
      <button type="button" className={'btn '+(theme==='light'?'btn-primary':'btn-secondary')} aria-pressed={theme==='light'} onClick={()=>setTheme('light')}><Sun size={17} aria-hidden="true"/> Light</button>
      <button type="button" className={'btn '+(theme==='dark'?'btn-primary':'btn-secondary')} aria-pressed={theme==='dark'} onClick={()=>setTheme('dark')}><Moon size={17} aria-hidden="true"/> Dark</button>
    </div><p>Applies to this browser. Your preference is saved here.</p></section>
    <section className="flagship-settings-controls" aria-label="Account and session"><h3>Account and session</h3><p>Account identity and role are read-only. Contact your administrator for changes to your account or employee link.</p><button type="button" className="btn btn-secondary" disabled={signingOut} onClick={signOut}><LogOut size={17} aria-hidden="true"/> {signingOut?'Signing out…':'Sign out of this session'}</button></section>
  </dialog>;
}

export function AppShell() {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme, setTheme } = useTheme();
  const navigate = useNavigate();
  const { pathname: rawPathname } = useLocation();
  const pathname = rawPathname.replace(/\/+$/, '') || '/';
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const mobileTrigger = useRef(null);
  const sidebarRef = useRef(null);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const sidebar = sidebarRef.current;
    const trigger = mobileTrigger.current;
    const media = window.matchMedia('(max-width: 960px)');
    if (!media.matches || !sidebar) { setMobileMenuOpen(false); return; }
    const closeOnResize = e => { if (!e.matches) setMobileMenuOpen(false); };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    sidebar.querySelector('[aria-label="Close sidebar"]')?.focus();
    const trap = e => {
      if (e.key !== 'Tab') return;
      const nodes = Array.from(sidebar.querySelectorAll('a[href],button:not([disabled])')).filter(el => el.getClientRects().length);
      if (!nodes.length) return;
      const first = nodes[0], last = nodes[nodes.length - 1];
      if (!sidebar.contains(document.activeElement) || (e.shiftKey && document.activeElement === first) || (!e.shiftKey && document.activeElement === last)) {
        e.preventDefault(); (e.shiftKey ? last : first).focus();
      }
    };
    media.addEventListener('change', closeOnResize);
    document.addEventListener('keydown', trap);
    return () => {
      media.removeEventListener('change', closeOnResize);
      document.removeEventListener('keydown', trap);
      document.body.style.overflow = previousOverflow;
      if (media.matches) trigger?.focus();
    };
  }, [mobileMenuOpen]);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const closeQuick = () => { setQuickOpen(false); setQuickQuery(''); };
  const [flagshipCollapsed,setFlagshipCollapsed]=useState(false);
  const [noticeOpen,setNoticeOpen]=useState(false);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [notices,setNotices]=useState(null);

  usePageMeta({
    title: 'Workspace — HumaveliOS',
    description: 'Authenticated HumaveliOS HR Operations Workspace.',
    path: '/app',
    noindex: true,
  });

  const role = user?.role || 'employee';

  const navItems = useMemo(() => {
    const items = [
      {
        to: '/app',
        label: role === 'employee' ? 'My Portal' : role === 'manager' ? 'Manager Workspace' : 'Overview',
        icon: LayoutDashboard,
        end: true,

      },
      {
        to: '/app/friction-radar',
        label: role === 'manager' ? 'Team Friction' : 'Friction Radar',
        icon: Radar,

      },
      {
        to: '/app/employees',
        label: role === 'manager' ? 'My Team' : 'Employees 360',
        icon: Users,

      },
      {
        to: '/app/onboarding',
        label: role === 'employee' ? 'My Onboarding' : role === 'manager' ? 'Team Onboarding' : 'Onboarding',
        icon: CheckSquare,

      },
      { to: '/app/impact', label: 'Business Impact', icon: BarChart3 },
      { to: '/app/action-centre', label: 'Action Centre', icon: FileClock },
      { to: '/app/recruitment', label: 'Recruitment & ATS', icon: Briefcase },
      {
        to: '/app/goals',
        label: role === 'employee' ? 'My Goals' : role === 'manager' ? 'Team Goals' : 'Performance & Goals',
        icon: Target,

      },
      { to: '/app/hr-operations', label: 'HR Operations', icon: Briefcase },
      { to: '/app/payroll', label: 'Payroll & Compensation', icon: Briefcase },
      { to: '/app/attendance-leave', label: 'Attendance & Leave', icon: FileClock },
      { to: '/app/compliance', label: 'Compliance & Policies', icon: Shield },
      { to: '/app/pulse', label: 'Pulse & Surveys', icon: BarChart3 },
      { to: '/app/analytics', label: 'Analytics & Lifecycle', icon: BarChart3 },
      { to: '/app/admin', label: 'Users & Audit Logs', icon: Shield },
    ];
    return items.filter((i) => canAccessWorkspace(role, i.to));
  }, [role]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setMobileMenuOpen(false);
        setQuickOpen((prev) => !prev);
        setQuickQuery('');
      } else if (e.key === 'Escape') {
        setQuickOpen(false);
        setQuickQuery('');
        setMobileMenuOpen(false);
        setNoticeOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  if (loading) {
    return (
      <div className="auth-page">
        <div className="surface-card" style={{ padding: '2rem', textAlign: 'center' }}>
          Loading HumaveliOS workspace...
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const filteredQuick = navItems.filter((i) =>
    i.label.toLowerCase().includes(quickQuery.trim().toLowerCase())
  );

  const handleLogout = async () => {
    try { await logout(); } catch { window.alert('Sign out could not be confirmed. Check your connection and try again.'); return; }
    navigate('/login', { replace: true });
  };


    const groups=[['COMMAND',['/app','/app/friction-radar','/app/action-centre']],['WORKFORCE & TALENT',['/app/employees','/app/onboarding','/app/recruitment']],['PERFORMANCE & INSIGHTS',['/app/goals','/app/pulse','/app/analytics','/app/impact']],['OPERATIONS',['/app/hr-operations','/app/payroll','/app/attendance-leave']],['COMPLIANCE',['/app/compliance']],['ADMINISTRATION',['/app/admin','/app/settings','/app/profile']]];
    const covered=groups.flatMap(g=>g[1]);
    const extra=navItems.filter(i=>!covered.includes(i.to));
    if(extra.length)groups.push(['MORE',extra.map(i=>i.to)]);
    const activeLabel=navItems.find(i=>i.to===pathname)?.label || 'Workspace';
    const canEdit=role==='admin'||role==='hr';
    const initials=(user.full_name||user.name||user.email||role).split(/[\s._@-]+/).filter(Boolean).slice(0,2).map(x=>x[0].toUpperCase()).join('') || 'HR';
  return (
    <div className={`app-shell flagship-workspace ${flagshipCollapsed ? 'flagship-collapsed' : ''}`}>
      <a className="flagship-skip" tabIndex={mobileMenuOpen ? -1 : undefined} href="#workspace-main" onClick={e=>{e.preventDefault();document.getElementById('workspace-main')?.focus();}}>Skip to workspace content</a>
      {mobileMenuOpen && <button className="flagship-backdrop" tabIndex={-1} aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} />}
      <aside ref={sidebarRef} id="workspace-navigation" role={mobileMenuOpen ? "dialog" : undefined} aria-modal={mobileMenuOpen ? true : undefined} className={`app-sidebar ${mobileMenuOpen ? 'is-mobile-open' : ''}`} aria-label="Workspace navigation">
        <div className="flagship-side-main">
          <div className="flagship-brand"><Link to="/app" aria-label="HumaveliOS overview" onClick={() => setMobileMenuOpen(false)}><HumaveliLogo size={32} showWordmark={!flagshipCollapsed || mobileMenuOpen} /></Link><button className="flagship-icon flagship-collapse" aria-label={flagshipCollapsed ? 'Expand sidebar' : 'Collapse sidebar'} aria-expanded={!flagshipCollapsed} onClick={() => setFlagshipCollapsed(v => !v)}><PanelLeft size={18} strokeWidth={1.5}/></button><button className="flagship-icon app-mobile-nav-btn" aria-label="Close sidebar" onClick={() => setMobileMenuOpen(false)}><X size={18}/></button></div>
          {groups.map(([heading, paths]) => { const items = navItems.filter(item => paths.includes(item.to)); return items.length || heading==='ADMINISTRATION' ? <div className="app-nav-group" key={heading}><div className="app-nav-label">{heading}</div>{items.sort((a,b) => paths.indexOf(a.to)-paths.indexOf(b.to)).map(item => <NavLink key={item.to} to={item.to} end={item.end} title={item.label} aria-label={item.label} onClick={() => setMobileMenuOpen(false)} className={({isActive})=>`app-nav-link ${isActive?'is-active':''}`}><item.icon size={19} strokeWidth={1.5} aria-hidden="true"/><span>{item.label}</span></NavLink>)}{heading==='ADMINISTRATION' && <button type="button" className="app-nav-link" title="Profile & Settings" aria-label="Profile & Settings" onClick={()=>{setMobileMenuOpen(false);setSettingsOpen(true);}}><Settings size={19} strokeWidth={1.5} aria-hidden="true"/><span>Profile &amp; Settings</span></button>}</div> : null; })}
        </div>
        <div className="flagship-footer"><div className="flagship-user"><span className="flagship-avatar">{initials}</span><div className="flagship-user-text"><strong title={user.email}>{user.email}</strong><small>{role === 'hr' ? 'Hr Workspace' : `${role} Workspace`}</small></div></div><Link className="app-nav-link" to="/" title="Public Website" aria-label="Public Website"><ExternalLink size={18} strokeWidth={1.5}/><span>Public Website</span></Link><button className="app-nav-link" onClick={handleLogout} title="Sign out" aria-label="Sign out"><LogOut size={18} strokeWidth={1.5}/><span>Sign out</span></button></div>
      </aside>
      <div className="app-main-wrap" inert={mobileMenuOpen ? true : undefined}><header className="app-topbar flagship-topbar">
        <div className="flagship-crumb"><button className="flagship-icon app-mobile-nav-btn" ref={mobileTrigger} aria-label="Open workspace navigation" aria-controls="workspace-navigation" aria-expanded={mobileMenuOpen} onClick={() => setMobileMenuOpen(true)}><Menu size={19}/></button><span>HumaveliOS</span><ChevronRight size={14}/><strong>{activeLabel}</strong></div>
        <button className="flagship-quick" onClick={() => setQuickOpen(true)}><Search size={17} strokeWidth={1.5}/><span>Quick jump</span><kbd>Ctrl K</kbd></button>
        <div className="flagship-tools">{canEdit && canAccessWorkspace(role, '/app/employees') && <Link className="btn btn-primary btn-sm" to="/app/employees?create=1" aria-label="Add Employee" title="Add Employee"><Plus size={16}/><span>Add Employee</span></Link>}{navItems.some(i=>i.to==='/app/employees') && <Link className="btn btn-secondary btn-sm" to="/app/employees" aria-label="Directory" title="Directory"><Users size={16}/><span>Directory</span></Link>}<button className="flagship-icon" title="Refresh workspace" aria-label="Refresh workspace" onClick={()=>window.location.reload()}><RefreshCw size={17}/></button><button className="flagship-icon" aria-label="Operational notifications" aria-expanded={noticeOpen} onClick={async()=>{if(noticeOpen){setNoticeOpen(false);return;}setNoticeOpen(true);setNotices(null);if(!canEdit){setNotices({restricted:true});return;}const results=await Promise.allSettled([apiRequest('/onboarding/summary'),apiRequest('/people-friction')]);setNotices({onboarding:results[0].status==='fulfilled'?results[0].value:null,friction:results[1].status==='fulfilled'?results[1].value:null});}}><Bell size={18} strokeWidth={1.5}/></button><button className="flagship-icon" aria-label={`Switch to ${theme==='dark'?'light':'dark'} theme`} onClick={toggleTheme}>{theme==='dark'?<Sun size={18}/>:<Moon size={18}/>}</button></div>
        {noticeOpen && <section className="flagship-notices" aria-label="Operational notifications"><div className="flagship-panel-head"><strong>Operational alerts</strong><button className="flagship-icon" aria-label="Close alerts" onClick={()=>setNoticeOpen(false)}><X size={16}/></button></div>{!notices?<p role="status">Loading alerts…</p>:notices.restricted?<p>Open your assigned modules to review work.</p>:<><Link to="/app/onboarding" onClick={()=>setNoticeOpen(false)}>Onboarding needing attention: {notices.onboarding?.needs_attention_count ?? 'Unavailable'}</Link><Link to="/app/friction-radar" onClick={()=>setNoticeOpen(false)}>Critical friction: {notices.friction?.summary?.critical_findings ?? 'Unavailable'}</Link><small>Current operational counts, not a notification history.</small></>}</section>}
      </header><main className="app-content" id="workspace-main" tabIndex={-1}>{canAccessWorkspace(user?.role, pathname) ? <><Outlet /><UpcomingCapabilities pathname={pathname} role={role}/></> : <section className="app-empty-state" role="alert"><Shield size={28}/><h1 className="app-page-title">Access restricted</h1><p>This workspace module is not available for your current role.</p><Link to="/app">Return to overview</Link></section>}</main></div>
      {settingsOpen && <FlagshipAccountSettings user={user} role={role} theme={theme} setTheme={setTheme} onClose={()=>setSettingsOpen(false)} onLogout={handleLogout}/>}
      {quickOpen && <QuickJumpDialog query={quickQuery} onQuery={setQuickQuery} onClose={closeQuick}>{filteredQuick.length===0 && !'profile & settings'.includes(quickQuery.trim().toLowerCase()) && <p>No matching modules.</p>}{'profile & settings'.includes(quickQuery.trim().toLowerCase()) && <button type="button" className="app-nav-link" onClick={()=>{setQuickOpen(false);setQuickQuery('');setSettingsOpen(true);}}><Settings size={18}/><span>Profile &amp; Settings</span></button>}{filteredQuick.map(item=><button className="app-nav-link" key={item.to} onClick={()=>{setQuickOpen(false);setQuickQuery('');navigate(item.to);}}><item.icon size={18}/><span>{item.label}</span></button>)}</QuickJumpDialog>}
    </div>
  );
}

