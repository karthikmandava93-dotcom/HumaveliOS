import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Briefcase,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Radar,
  Search,
  Settings,
  Shield,
  Sun,
  Target,
  Users,
  X,
} from 'lucide-react';
import { HumaveliLogo } from '../../components/brand/HumaveliLogo';
import { Avatar } from '../../components/workspace/DesignPrimitives';
import { WorkspaceSkeleton } from '../../components/workspace/Skeleton';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { prefetchRoute } from '../../lib/routePrefetch';
import { usePageMeta } from '../../lib/seo';
import { useTheme } from '../../lib/theme';

export function AppShell() {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [notifications, setNotifications] = useState({ count: 0, items: [] });

  const notifRef = useRef(null);
  const accountRef = useRef(null);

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
        label: 'Command',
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
        label: 'Workforce & Talent',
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
        ],
      },
      {
        label: 'Performance & Insights',
        items: [
          {
            to: '/app/goals',
            label: role === 'employee' ? 'My Goals' : role === 'manager' ? 'Team Goals' : 'Performance & Goals',
            icon: Target,
            roles: ['admin', 'hr', 'manager', 'employee'],
          },
          {
            to: '/app/analytics',
            label: 'Analytics & Lifecycle',
            icon: BarChart3,
            roles: ['admin', 'hr'],
          },
        ],
      },
      {
        label: 'Administration',
        items: [
          {
            to: '/app/admin',
            label: 'Users & Audit Logs',
            icon: Shield,
            roles: ['admin'],
          },
          {
            to: '/app/settings',
            label: 'Profile & Settings',
            icon: Settings,
            roles: ['admin', 'hr', 'manager', 'employee'],
          },
        ],
      },
    ];

    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((i) => i.roles.includes(role)),
      }))
      .filter((group) => group.items.length > 0);
  }, [role]);

  const flatNavItems = useMemo(() => navGroups.flatMap((g) => g.items), [navGroups]);

  const activeNav = useMemo(
    () => flatNavItems.find((item) => (item.end ? pathname === item.to : pathname.startsWith(item.to))) || flatNavItems[0],
    [flatNavItems, pathname]
  );

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setQuickOpen(false);
        setMobileMenuOpen(false);
        setNotifOpen(false);
        setAccountOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onOutsideClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
      if (accountRef.current && !accountRef.current.contains(e.target)) {
        setAccountOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    let active = true;
    if (['admin', 'hr', 'manager'].includes(role)) {
      apiRequest('/people-friction?limit=4&include_owners=false', { cacheTtlMs: 30000 })
        .then((res) => {
          if (!active || !res) return;
          setNotifications({
            count: res.summary?.total_findings ?? 0,
            items: (res.findings || []).map((f) => ({
              id: f.id,
              title: f.title,
              meta: `${f.severity} · ${f.elapsed_days}d elapsed`,
              to: '/app/friction-radar',
            })),
          });
        })
        .catch(() => {});
    } else {
      apiRequest('/goals/summary', { cacheTtlMs: 30000 })
        .then((res) => {
          if (!active || !res) return;
          const openCount = Math.max(0, (res.total_goals || 0) - (res.completed_goals || 0));
          setNotifications({
            count: openCount,
            items: openCount
              ? [
                  {
                    id: 'emp-goals',
                    title: `${openCount} active performance goal(s) assigned`,
                    meta: `${res.completed_goals || 0} completed · ${res.average_progress || 0}% avg`,
                    to: '/app/goals',
                  },
                ]
              : [],
          });
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [isAuthenticated, role]);

  if (loading) {
    return (
      <div className="auth-panel-wrap" style={{ minHeight: '100svh' }}>
        <div className="surface-card" style={{ padding: '2rem', minWidth: 300 }}>
          <WorkspaceSkeleton />
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  const filteredQuick = flatNavItems.filter((i) =>
    i.label.toLowerCase().includes(quickQuery.trim().toLowerCase())
  );

  const handleLogout = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className={`app-shell ${sidebarCollapsed ? 'is-collapsed' : ''}`}>
      <aside className={`app-sidebar ${mobileMenuOpen ? 'is-mobile-open' : ''}`} aria-label="Workspace navigation">
        <div>
          <div className="app-sidebar-header">
            <Link to="/app" onClick={() => setMobileMenuOpen(false)} style={{ display: 'inline-flex', alignItems: 'center' }}>
              <HumaveliLogo size={30} inverted showWordmark={!sidebarCollapsed} />
            </Link>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
              <button
                type="button"
                className="sidebar-collapse-btn"
                onClick={() => setSidebarCollapsed((prev) => !prev)}
                aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              >
                {sidebarCollapsed ? <PanelLeftOpen size={15} /> : <PanelLeftClose size={15} />}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm app-mobile-nav-btn"
                style={{ color: '#F3F2F8' }}
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close sidebar"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {navGroups.map((group) => (
            <div key={group.label} className="app-nav-section">
              <div className="app-nav-label">{group.label}</div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    title={sidebarCollapsed ? item.label : undefined}
                    onMouseEnter={() => prefetchRoute(item.to)}
                    onFocus={() => prefetchRoute(item.to)}
                    onClick={() => setMobileMenuOpen(false)}
                    className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
                  >
                    <Icon size={17} aria-hidden="true" style={{ flexShrink: 0 }} />
                    <span className="app-nav-link-text">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </div>

        <div className="app-sidebar-footer">
          <div className="sidebar-user-card">
            <Avatar name={user.email} size="sm" />
            <div className="sidebar-user-meta" style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 600, color: '#FFFFFF', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user.email}
              </div>
              <div style={{ fontSize: '0.7rem', color: 'var(--sidebar-muted)', textTransform: 'capitalize' }}>
                {role} workspace
              </div>
            </div>
          </div>

          <Link
            to="/"
            className="app-nav-link"
            title="Public Website"
          >
            <ExternalLink size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span className="app-nav-link-text">Public Website</span>
          </Link>
          <button
            type="button"
            className="app-nav-link"
            style={{ background: 'transparent', cursor: 'pointer', width: '100%', textAlign: 'left' }}
            onClick={handleLogout}
            title="Sign out"
          >
            <LogOut size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span className="app-nav-link-text">Sign out</span>
          </button>
        </div>
      </aside>

      <div className="app-main-wrap">
        <header className="app-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
            <button
              type="button"
              className="topbar-icon-btn app-mobile-nav-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open workspace navigation"
            >
              <Menu size={17} />
            </button>

            <nav className="app-breadcrumb" aria-label="Workspace path">
              <span>HumaveliOS</span>
              <ChevronRight size={13} />
              <strong>{activeNav?.label || 'Workspace'}</strong>
            </nav>

            <button
              type="button"
              className="topbar-search-btn"
              onClick={() => setQuickOpen(true)}
            >
              <Search size={13} />
              <span>Quick jump</span>
              <span className="topbar-kbd">Ctrl+K</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
            <div style={{ position: 'relative' }} ref={notifRef}>
              <button
                type="button"
                className="topbar-icon-btn"
                onClick={() => {
                  setNotifOpen((prev) => !prev);
                  setAccountOpen(false);
                }}
                aria-label="Notifications"
                aria-expanded={notifOpen}
              >
                <Bell size={16} />
                {notifications.count > 0 && <span className="topbar-badge-dot" />}
              </button>

              {notifOpen && (
                <div className="topbar-popover" role="region" aria-label="Notification center">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <strong style={{ fontSize: '0.88rem' }}>Notifications</strong>
                    <span className="app-count-badge">{notifications.count}</span>
                  </div>
                  {notifications.items.length === 0 ? (
                    <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                      No active operational alerts right now.
                    </p>
                  ) : (
                    <div style={{ display: 'grid', gap: '0.45rem' }}>
                      {notifications.items.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          onClick={() => {
                            setNotifOpen(false);
                            navigate(n.to);
                          }}
                          style={{
                            textAlign: 'left',
                            padding: '0.55rem 0.65rem',
                            borderRadius: 'var(--radius-xs)',
                            border: '1px solid var(--border-subtle)',
                            background: 'var(--bg-page)',
                            cursor: 'pointer',
                            display: 'grid',
                            gap: '0.15rem',
                          }}
                        >
                          <span style={{ fontSize: '0.81rem', fontWeight: 600, color: 'var(--text-primary)' }}>{n.title}</span>
                          <span style={{ fontSize: '0.73rem', color: 'var(--text-muted)' }}>{n.meta}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              className="topbar-icon-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>

            <div style={{ position: 'relative' }} ref={accountRef}>
              <button
                type="button"
                className="topbar-account-btn"
                onClick={() => {
                  setAccountOpen((prev) => !prev);
                  setNotifOpen(false);
                }}
                aria-label="Account menu"
                aria-expanded={accountOpen}
              >
                <Avatar name={user.email} size="sm" />
                <span className="status-pill status-pill--info" style={{ textTransform: 'capitalize', padding: '0.18rem 0.5rem', fontSize: '0.7rem' }}>
                  {role}
                </span>
                <ChevronDown size={13} color="var(--text-muted)" />
              </button>

              {accountOpen && (
                <div className="topbar-popover" style={{ width: 255 }} role="menu">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', paddingBottom: '0.6rem', borderBottom: '1px solid var(--border-subtle)' }}>
                    <Avatar name={user.email} size="md" />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: '0.83rem', fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        {user.email}
                      </div>
                      <div style={{ fontSize: '0.73rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                        Role: {role}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={() => {
                      setAccountOpen(false);
                      navigate('/app/settings');
                    }}
                  >
                    <Settings size={14} />
                    <span>Profile &amp; Settings</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={toggleTheme}
                  >
                    {theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
                    <span>{theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}</span>
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    style={{ justifyContent: 'flex-start' }}
                    onClick={handleLogout}
                  >
                    <LogOut size={14} />
                    <span>Sign out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="app-content">
          <Suspense fallback={<WorkspaceSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>

      {quickOpen && (
        <div className="modal-backdrop" onClick={() => setQuickOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Quick navigation">
            <div className="form-field">
              <label htmlFor="quick-jump-input" className="form-label">Jump to module</label>
              <input
                id="quick-jump-input"
                type="text"
                className="form-input"
                autoFocus
                placeholder="Type module name..."
                value={quickQuery}
                onChange={(e) => setQuickQuery(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginTop: '1rem' }}>
              {filteredQuick.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.to}
                    type="button"
                    className="btn btn-ghost"
                    style={{ justifyContent: 'space-between', width: '100%', paddingInline: '0.75rem' }}
                    onMouseEnter={() => prefetchRoute(item.to)}
                    onFocus={() => prefetchRoute(item.to)}
                    onClick={() => {
                      setQuickOpen(false);
                      setQuickQuery('');
                      navigate(item.to);
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.6rem' }}>
                      <Icon size={16} />
                      <span>{item.label}</span>
                    </span>
                    <ChevronRight size={14} color="var(--text-muted)" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
