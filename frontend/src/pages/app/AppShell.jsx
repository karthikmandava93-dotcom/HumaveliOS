import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Briefcase,
  CheckSquare,
  ChevronRight,
  Command,
  ExternalLink,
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
import { getInitials } from '../../components/workspace/WorkspaceUI';
import { useAuth } from '../../lib/auth';
import { usePageMeta } from '../../lib/seo';
import { useTheme } from '../../lib/theme';

export function AppShell() {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickQuery, setQuickQuery] = useState('');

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
        id: 'general',
        label: 'General',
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
        label: 'People & Operations',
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
        label: 'Insights & Governance',
        items: [
          {
            to: '/app/analytics',
            label: 'Analytics & Lifecycle',
            icon: BarChart3,
            roles: ['admin', 'hr'],
          },
          {
            to: '/app/admin',
            label: 'Users & Audit Logs',
            icon: Shield,
            roles: ['admin'],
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
    return (
      navItems.find((item) => (item.end ? path === item.to : path.startsWith(item.to))) ||
      navItems[0]
    );
  }, [location.pathname, navItems]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setQuickOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setQuickOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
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
    await logout();
    navigate('/login', { replace: true });
  };

  const ActiveIcon = activeNavItem?.icon || LayoutDashboard;

  return (
    <div className="app-shell">
      <aside className={`app-sidebar ${mobileMenuOpen ? 'is-mobile-open' : ''}`} aria-label="Workspace navigation">
        <div className="ws-sidebar-top">
          <div className="ws-sidebar-brand-row">
            <Link to="/app" onClick={() => setMobileMenuOpen(false)} aria-label="HumaveliOS Workspace">
              <HumaveliLogo size={26} />
            </Link>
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

          <nav aria-label="Workspace modules">
            {navGroups.map((group, idx) => (
              <div
                key={group.id}
                className={`app-nav-group ${idx === 0 ? 'app-nav-group--first' : ''}`}
              >
                <div className="app-nav-label">{group.label}</div>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileMenuOpen(false)}
                      className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
                    >
                      <span className="app-nav-link-main">
                        <Icon size={15} aria-hidden="true" style={{ flexShrink: 0 }} />
                        <span>{item.label}</span>
                      </span>
                    </NavLink>
                  );
                })}
              </div>
            ))}
          </nav>
        </div>

        <div className="ws-sidebar-footer">
          <div className="ws-user-chip">
            <span className="ws-avatar" aria-hidden="true">{getInitials(user.email)}</span>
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
                {user.email}
              </div>
              <div style={{ fontSize: '0.71rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                {role} workspace
              </div>
            </div>
          </div>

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
            <span className="status-pill status-pill--info" style={{ textTransform: 'capitalize' }}>
              <span className="ws-status-dot" aria-hidden="true" />
              <span>{role}</span>
            </span>
            <button
              type="button"
              className="ws-icon-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>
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
                placeholder="Jump to module..."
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
