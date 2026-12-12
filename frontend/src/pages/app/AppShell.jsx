import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Briefcase,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Command,
  ExternalLink,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plug,
  Radar,
  Search,
  Settings,
  Shield,
  Sun,
  Target,
  User as UserIcon,
  UserPen,
  Users,
  X,
} from 'lucide-react';
import { HumaveliLogo } from '../../components/brand/HumaveliLogo';
import { Avatar } from '../../components/workspace/Avatar';
import { StatusBadge } from '../../components/workspace/WorkspaceUI';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { usePageMeta } from '../../lib/seo';
import { useTheme } from '../../lib/theme';

export function AppShell() {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');

  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [alertsCount, setAlertsCount] = useState(0);
  const [alertsPreview, setAlertsPreview] = useState([]);

  const accountRef = useRef(null);
  const notifRef = useRef(null);

  usePageMeta({
    title: 'Workspace — HumaveliOS',
    description: 'Authenticated HumaveliOS HR Operations Workspace.',
    path: '/app',
    noindex: true,
  });

  const role = user?.role || 'employee';

  const navGroups = useMemo(() => {
    const groups = [
      {
        id: 'overview',
        label: 'Overview',
        items: [
          {
            to: '/app',
            label: role === 'employee' ? 'My Portal' : role === 'manager' ? 'Manager Workspace' : 'Overview',
            icon: LayoutDashboard,
            end: true,
            roles: ['admin', 'hr', 'manager', 'employee'],
          },
          {
            to: '/app/friction-radar',
            label: role === 'manager' ? 'Team Friction' : 'Friction Radar',
            icon: Radar,
            roles: ['admin', 'hr', 'manager'],
          },
        ],
      },
      {
        id: 'people',
        label: 'People & Talent',
        items: [
          {
            to: '/app/employees',
            label: role === 'manager' ? 'My Team' : 'Employees 360',
            icon: Users,
            roles: ['admin', 'hr', 'manager'],
          },
          {
            to: '/app/onboarding',
            label: role === 'employee' ? 'My Onboarding' : role === 'manager' ? 'Team Onboarding' : 'Onboarding',
            icon: CheckSquare,
            roles: ['admin', 'hr', 'manager', 'employee'],
          },
          {
            to: '/app/recruitment',
            label: 'Recruitment & ATS',
            icon: Briefcase,
            roles: ['admin', 'hr'],
          },
          {
            to: '/app/goals',
            label: role === 'employee' ? 'My Goals' : role === 'manager' ? 'Team Goals' : 'Performance & Goals',
            icon: Target,
            roles: ['admin', 'hr', 'manager', 'employee'],
          },
        ],
      },
      {
        id: 'governance',
        label: 'Intelligence & Governance',
        items: [
          {
            to: '/app/analytics',
            label: 'Analytics & Lifecycle',
            icon: BarChart3,
            roles: ['admin', 'hr'],
          },
          {
            to: '/app/reports',
            label: 'Reports',
            icon: FileSpreadsheet,
            roles: ['admin', 'hr', 'manager', 'employee'],
          },
          {
            to: '/app/admin',
            label: 'Users & Audit Logs',
            icon: Shield,
            roles: ['admin'],
          },
        ],
      },
      {
        id: 'workspace',
        label: 'Workspace',
        items: [
          {
            to: '/app/profile',
            label: 'My Profile',
            icon: UserIcon,
            roles: ['admin', 'hr', 'manager', 'employee'],
          },
          {
            to: '/app/integrations',
            label: 'Integrations',
            icon: Plug,
            roles: ['admin', 'hr'],
          },
          {
            to: '/app/settings',
            label: 'Settings',
            icon: Settings,
            roles: ['admin', 'hr', 'manager', 'employee'],
          },
        ],
      },
    ];

    return groups
      .map((g) => ({
        ...g,
        items: g.items.filter((i) => i.roles.includes(role)),
      }))
      .filter((g) => g.items.length > 0);
  }, [role]);

  const navItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);

  const activeNavItem = useMemo(() => {
    const path = location.pathname;
    if (path.startsWith('/app/profile')) {
      return {
        to: '/app/profile',
        label: path.includes('/edit') ? 'Edit Profile' : 'My Profile',
        icon: UserIcon,
      };
    }
    return (
      navItems.find((item) => (item.end ? path === item.to : path.startsWith(item.to))) ||
      navItems[0]
    );
  }, [location.pathname, navItems]);

  useEffect(() => {
    if (!isAuthenticated) return;
    let cancelled = false;
    const loadNotifications = async () => {
      try {
        if (['admin', 'hr', 'manager'].includes(role)) {
          const friction = await apiRequest('/people-friction');
          if (!cancelled && friction?.findings) {
            setAlertsCount(friction.summary?.total_findings ?? friction.findings.length);
            setAlertsPreview(
              friction.findings.slice(0, 4).map((f) => ({
                id: f.id,
                title: f.title,
                meta: `${f.severity} · ${f.subject_name}`,
                to: '/app/friction-radar',
              }))
            );
          }
        } else {
          const goals = await apiRequest('/goals');
          if (!cancelled && Array.isArray(goals)) {
            const open = goals.filter((g) => g.status !== 'Completed');
            setAlertsCount(open.length);
            setAlertsPreview(
              open.slice(0, 4).map((g) => ({
                id: String(g.id),
                title: g.title,
                meta: `Status: ${g.status} · ${g.progress}%`,
                to: '/app/goals',
              }))
            );
          }
        }
      } catch {
        // Non-blocking notification fetch
      }
    };
    loadNotifications();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, role]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setQuickOpen(false);
        setMobileMenuOpen(false);
        setAccountMenuOpen(false);
        setNotifOpen(false);
      }
    };
    const onClickOutside = (e) => {
      if (accountRef.current && !accountRef.current.contains(e.target)) {
        setAccountMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  if (loading) {
    return (
      <div className="auth-page">
        <div className="surface-card" style={{ padding: '1.5rem 2rem', textAlign: 'center', fontSize: '0.9rem' }}>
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
    setAccountMenuOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };

  const ActiveIcon = activeNavItem?.icon || LayoutDashboard;
  const displayName = user.full_name || user.email;
  const displayDesignation = user.designation || `${role.toUpperCase()} Workspace`;

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'is-sidebar-collapsed' : ''}`}>
      <aside className={`app-sidebar ${mobileMenuOpen ? 'is-mobile-open' : ''}`} aria-label="Workspace navigation">
        <div className="ws-sidebar-top">
          <div className="ws-sidebar-brand-row">
            <Link to="/app" onClick={() => setMobileMenuOpen(false)} aria-label="HumaveliOS Workspace">
              <HumaveliLogo size={26} showWordmark={!sidebarCollapsed} />
            </Link>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <button
                type="button"
                className="ws-icon-btn ws-icon-btn--ghost"
                style={{ display: mobileMenuOpen ? 'none' : 'inline-flex' }}
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              </button>
              <button
                type="button"
                className="ws-icon-btn ws-icon-btn--ghost app-mobile-nav-btn"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close sidebar"
                title="Close sidebar"
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {!sidebarCollapsed && (
            <div className="ws-quick-row">
              <button
                type="button"
                className="ws-quick-trigger"
                onClick={() => setQuickOpen(true)}
                title="Quick actions (Ctrl+K)"
              >
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                  <Command size={13} aria-hidden="true" />
                  <span>Quick actions</span>
                </span>
                <span className="ws-quick-kbd">⌘K</span>
              </button>
              <button
                type="button"
                className="ws-icon-btn"
                onClick={() => setQuickOpen(true)}
                aria-label="Search modules"
                title="Search modules (Ctrl+K)"
              >
                <Search size={14} />
              </button>
            </div>
          )}

          <nav aria-label="Workspace modules">
            {navGroups.map((group, idx) => (
              <div
                key={group.id}
                className={`app-nav-group ${idx === 0 ? 'app-nav-group--first' : ''}`}
              >
                {!sidebarCollapsed && <div className="app-nav-label">{group.label}</div>}
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
                      style={sidebarCollapsed ? { justifyContent: 'center', padding: 0 } : undefined}
                    >
                      <span className="app-nav-link-main">
                        <Icon size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                        {!sidebarCollapsed && <span>{item.label}</span>}
                      </span>
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="ws-sidebar-footer">
          <Link
            to="/app/profile"
            onClick={() => setMobileMenuOpen(false)}
            className="ws-user-chip"
            title="View your professional profile"
            style={sidebarCollapsed ? { justifyContent: 'center', padding: '0.35rem' } : undefined}
          >
            <Avatar src={user.photo_url} name={displayName} email={user.email} size="sm" />
            {!sidebarCollapsed && (
              <div style={{ minWidth: 0, flex: 1 }}>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: 'var(--text-primary)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {displayName}
                </div>
                <div
                  style={{
                    fontSize: '0.7rem',
                    color: 'var(--text-muted)',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {displayDesignation}
                </div>
              </div>
            )}
          </Link>

          {!sidebarCollapsed && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Link
                to="/"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1, justifyContent: 'center', fontSize: '0.76rem' }}
                title="Open public HumaveliOS website"
              >
                <ExternalLink size={13} aria-hidden="true" />
                <span>Website</span>
              </Link>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ flex: 1, justifyContent: 'center', fontSize: '0.76rem' }}
                onClick={handleLogout}
                title="Sign out of workspace"
              >
                <LogOut size={13} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </div>
          )}
        </div>
      </aside>

      <div className="app-main-wrap">
        <header className="app-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', minWidth: 0 }}>
            <button
              type="button"
              className="ws-icon-btn app-mobile-nav-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open workspace navigation"
              title="Menu"
            >
              <Menu size={16} />
            </button>

            <nav className="ws-breadcrumbs" aria-label="Breadcrumb">
              <Link to="/app" className="ws-breadcrumb-root">
                HumaveliOS
              </Link>
              <ChevronRight size={13} className="ws-breadcrumb-sep" aria-hidden="true" />
              <span className="ws-breadcrumb-current">
                <ActiveIcon size={14} color="var(--brand-primary)" aria-hidden="true" />
                <span>{activeNavItem?.label || 'Workspace'}</span>
              </span>
            </nav>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              className="ws-icon-btn"
              onClick={() => setQuickOpen(true)}
              aria-label="Global search (Ctrl+K)"
              title="Quick Search (Ctrl+K)"
            >
              <Search size={14} />
            </button>

            <div className="hv-menu-wrap" ref={notifRef}>
              <button
                type="button"
                className="ws-icon-btn"
                onClick={() => {
                  setNotifOpen((p) => !p);
                  setAccountMenuOpen(false);
                }}
                aria-label="Notifications"
                title="Notifications"
                style={{ position: 'relative' }}
              >
                <Bell size={14} />
                {alertsCount > 0 && (
                  <span
                    style={{
                      position: 'absolute',
                      top: 5,
                      right: 5,
                      width: 6,
                      height: 6,
                      borderRadius: '50%',
                      background: 'var(--signal-amber)',
                    }}
                    aria-hidden="true"
                  />
                )}
              </button>

              {notifOpen && (
                <div className="hv-dropdown" role="menu" aria-label="Notifications" style={{ width: 300 }}>
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      padding: '0.35rem 0.55rem 0.5rem',
                      borderBottom: '1px solid var(--border-subtle)',
                    }}
                  >
                    <strong style={{ fontSize: '0.82rem' }}>Workspace Alerts</strong>
                    <StatusBadge label={`${alertsCount} active`} tone={alertsCount > 0 ? 'warning' : 'success'} dot={false} />
                  </div>
                  {alertsPreview.length === 0 ? (
                    <div style={{ padding: '0.8rem 0.55rem', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      You are all caught up.
                    </div>
                  ) : (
                    alertsPreview.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className="hv-dropdown-item"
                        style={{ flexDirection: 'column', alignItems: 'flex-start', gap: '0.15rem' }}
                        onClick={() => {
                          setNotifOpen(false);
                          navigate(item.to);
                        }}
                      >
                        <span style={{ color: 'var(--text-primary)', fontWeight: 600, fontSize: '0.8rem' }}>
                          {item.title}
                        </span>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.73rem' }}>{item.meta}</span>
                      </button>
                    ))
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="ws-icon-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
            </button>

            <div className="hv-menu-wrap" ref={accountRef}>
              <button
                type="button"
                className="hv-account-trigger"
                onClick={() => {
                  setAccountMenuOpen((p) => !p);
                  setNotifOpen(false);
                }}
                aria-expanded={accountMenuOpen}
                aria-label="Open account menu"
              >
                <Avatar src={user.photo_url} name={displayName} email={user.email} size="sm" />
                <span
                  style={{
                    fontSize: '0.79rem',
                    fontWeight: 600,
                    maxWidth: 120,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {displayName}
                </span>
                <ChevronDown size={13} color="var(--text-muted)" />
              </button>

              {accountMenuOpen && (
                <div className="hv-dropdown" role="menu" aria-label="Account menu">
                  <div className="hv-dropdown-profile">
                    <Avatar src={user.photo_url} name={displayName} email={user.email} size="md" />
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontWeight: 600,
                          fontSize: '0.86rem',
                          color: 'var(--text-primary)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {displayName}
                      </div>
                      <div
                        style={{
                          fontSize: '0.74rem',
                          color: 'var(--text-muted)',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {displayDesignation}
                      </div>
                      <div style={{ marginTop: '0.28rem' }}>
                        <StatusBadge label={role.toUpperCase()} tone="info" dot={false} />
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="hv-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigate('/app/profile');
                    }}
                  >
                    <UserIcon size={14} />
                    <span>View Profile</span>
                  </button>

                  <button
                    type="button"
                    className="hv-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigate('/app/profile/edit');
                    }}
                  >
                    <UserPen size={14} />
                    <span>Edit Profile</span>
                  </button>

                  <button
                    type="button"
                    className="hv-dropdown-item"
                    onClick={() => {
                      setAccountMenuOpen(false);
                      navigate('/app/settings');
                    }}
                  >
                    <Settings size={14} />
                    <span>Account Settings</span>
                  </button>

                  <div style={{ height: 1, background: 'var(--border-subtle)', margin: '0.2rem 0' }} />

                  <button
                    type="button"
                    className="hv-dropdown-item hv-dropdown-item--danger"
                    onClick={handleLogout}
                  >
                    <LogOut size={14} />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="app-content">
          <Outlet />
        </main>
      </div>

      {quickOpen && (
        <div className="modal-backdrop" onClick={() => setQuickOpen(false)}>
          <div
            className="modal-panel"
            style={{ maxWidth: 440, padding: '1rem' }}
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-label="Quick navigation"
          >
            <div className="ws-search-wrap" style={{ maxWidth: '100%', width: '100%' }}>
              <Search size={14} className="ws-search-icon" aria-hidden="true" />
              <input
                id="quick-jump-input"
                type="text"
                className="form-input ws-search-input"
                autoFocus
                placeholder="Jump to module or profile..."
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', marginTop: '0.75rem' }}>
              {filteredQuick.length === 0 ? (
                <div style={{ padding: '0.75rem', fontSize: '0.82rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                  No matching modules
                </div>
              ) : (
                filteredQuick.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.to}
                      type="button"
                      className="app-nav-link"
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', width: '100%', textAlign: 'left' }}
                      onClick={() => {
                        setQuickOpen(false);
                        setQuickQuery('');
                        navigate(item.to);
                      }}
                    >
                      <span className="app-nav-link-main">
                        <Icon size={15} aria-hidden="true" />
                        <span>{item.label}</span>
                      </span>
                      <ChevronRight size={13} color="var(--text-muted)" aria-hidden="true" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
