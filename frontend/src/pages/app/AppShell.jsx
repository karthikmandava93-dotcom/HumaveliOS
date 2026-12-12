import { useEffect, useMemo, useState } from 'react';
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

export function AppShell() {
  const { user, loading, isAuthenticated, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const { pathname } = useLocation();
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
      { to: '/app/recruitment', label: 'Recruitment', icon: Briefcase },
      {
        to: '/app/goals',
        label: role === 'employee' ? 'My Goals' : role === 'manager' ? 'Team Goals' : 'Performance & Goals',
        icon: Target,

      },
      { to: '/app/analytics', label: 'Analytics & Lifecycle', icon: BarChart3 },
      { to: '/app/admin', label: 'Users & Audit Logs', icon: Shield },
    ];
    return items.filter((i) => canAccessWorkspace(role, i.to));
  }, [role]);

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
    await logout();
    navigate('/login', { replace: true });
  };

  return (
    <div className="app-shell">
      {mobileMenuOpen && <button type="button" className="workspace-mobile-backdrop" aria-label="Close navigation" onClick={() => setMobileMenuOpen(false)} />}
      <aside className={`app-sidebar ${mobileMenuOpen ? 'is-mobile-open' : ''}`} aria-label="Workspace navigation">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingInline: '0.4rem' }}>
            <Link to="/app" onClick={() => setMobileMenuOpen(false)}>
              <HumaveliLogo size={30} />
            </Link>
            <button
              type="button"
              className="btn btn-ghost btn-sm app-mobile-nav-btn"
              onClick={() => setMobileMenuOpen(false)}
              aria-label="Close sidebar"
            >
              <X size={18} />
            </button>
          </div>

          <div className="app-nav-group">
            <div className="app-nav-label">Workspace · {role.toUpperCase()}</div>
            {navItems.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => `app-nav-link ${isActive ? 'is-active' : ''}`}
                >
                  <Icon size={17} aria-hidden="true" />
                  <span>{item.label}</span>
                </NavLink>
              );
            })}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', paddingTop: '1rem', borderTop: '1px solid var(--border-subtle)' }}>
          <div className="workspace-account">
            <div className="workspace-account-avatar" aria-hidden="true">{(user.email || role).slice(0, 2).toUpperCase()}</div>
            <div className="workspace-account-details">
            <div style={{ fontSize: '0.84rem', fontWeight: 600, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {user.email}
            </div>
            <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
              Role: {role}
            </div>
            </div>
          </div>
          <Link to="/" className="btn btn-ghost btn-sm" style={{ justifyContent: 'flex-start' }}>
            <FileClock size={15} />
            <span>Public Website</span>
          </Link>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            style={{ justifyContent: 'flex-start' }}
            onClick={handleLogout}
          >
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <div className="app-main-wrap">
        <header className="app-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <button
              type="button"
              className="mobile-menu-btn app-mobile-nav-btn"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open workspace navigation"
              aria-expanded={mobileMenuOpen}
            >
              <Menu size={18} />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => setQuickOpen(true)}
              style={{ color: 'var(--text-muted)', fontWeight: 500 }}
            >
              <Search size={14} />
              <span>Quick navigation</span><kbd className="workspace-search-shortcut">Ctrl K</kbd>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span className="status-pill status-pill--info" style={{ textTransform: 'capitalize' }}>
              {role}
            </span>
            <button
              type="button"
              className="theme-toggle-btn"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
          </div>
        </header>

        <main className="app-content">
          {canAccessWorkspace(user?.role, pathname) ? <Outlet /> : (
            <section className="app-empty-state" role="alert">
              <Shield size={28} aria-hidden="true" />
              <h1 className="app-page-title">Access restricted</h1>
              <p>This workspace module is not available for your current role.</p>
              <Link to="/app" className="btn btn-primary">Return to overview</Link>
            </section>
          )}
        </main>
      </div>

      {quickOpen && (
        <div className="modal-backdrop" onClick={() => setQuickOpen(false)}>
          <div className="modal-panel" style={{ maxWidth: 460 }} onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Quick navigation">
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
              {filteredQuick.length === 0 && <p role="status">No matching modules.</p>}
              {filteredQuick.map((item) => {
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
                    <Icon size={16} />
                    <span>{item.label}</span>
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
