import { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, ChevronDown, Menu, Moon, Sun, X } from 'lucide-react';
import { HumaveliLogo } from '../brand/HumaveliLogo';
import { useTheme } from '../../lib/theme';
import { useAuth } from '../../lib/auth';

const NAV_MENUS = [
  {
    key: 'platform',
    label: 'Platform',
    to: '/platform',
    items: [
      {
        title: 'Platform Overview',
        desc: 'Unified employee records, onboarding, hiring, goals and lifecycle.',
        to: '/platform',
      },
      {
        title: 'Employees 360 & Lifecycle',
        desc: 'Structured directory, organizational metadata and exits.',
        to: '/platform#employees',
      },
      {
        title: 'Onboarding & Goals',
        desc: '30-60-90 day roadmaps and goal ownership tracking.',
        to: '/platform#onboarding',
      },
      {
        title: 'Recruitment & People Analytics',
        desc: 'Candidate pipelines, hiring funnel and workforce insights.',
        to: '/platform#recruitment',
      },
    ],
  },
  {
    key: 'solutions',
    label: 'Solutions',
    to: '/solutions',
    items: [
      {
        title: 'Growing Businesses (20–500)',
        desc: 'Purpose-built HR operations for scaling teams starting in India.',
        to: '/solutions',
      },
      {
        title: 'For HR Leaders & Founders',
        desc: 'Operational visibility without fragmented spreadsheets.',
        to: '/solutions#hr-leaders',
      },
      {
        title: 'For Managers & Employees',
        desc: 'Role-scoped workspaces with server-enforced boundaries.',
        to: '/solutions#managers',
      },
    ],
  },
  {
    key: 'intelligence',
    label: 'Intelligence',
    to: '/friction-radar',
    items: [
      {
        title: 'Friction Radar',
        desc: 'Detect overdue goals, stalled onboarding and candidate bottlenecks.',
        to: '/friction-radar',
      },
      {
        title: 'AI-Assisted Onboarding',
        desc: 'Human-approved 30-60-90 day plans with strict AI guardrails.',
        to: '/platform#ai-workflows',
      },
    ],
  },
  {
    key: 'resources',
    label: 'Resources',
    to: '/security',
    items: [
      {
        title: 'Security & Access Control',
        desc: 'Role-based permissions, audit logging and session controls.',
        to: '/security',
      },
      {
        title: 'Request a Demo',
        desc: 'Book a guided walkthrough with your HR operations workflow.',
        to: '/demo',
      },
      {
        title: 'Privacy & Terms',
        desc: 'Data handling transparency and service terms.',
        to: '/privacy',
      },
    ],
  },
];

export function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [openMenu, setOpenMenu] = useState(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const navRef = useRef(null);
  const location = useLocation();
  const { theme, toggleTheme } = useTheme();
  const { isAuthenticated } = useAuth();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 18);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [location.pathname, location.hash]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setOpenMenu(null);
        setMobileOpen(false);
      }
    };
    const onClickOutside = (e) => {
      if (navRef.current && !navRef.current.contains(e.target)) {
        setOpenMenu(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onClickOutside);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onClickOutside);
    };
  }, []);

  return (
    <header
      ref={navRef}
      className={`site-nav ${scrolled || mobileOpen ? 'site-nav--scrolled' : ''}`}
    >
      <div className="container site-nav-inner">
        <Link to="/" aria-label="HumaveliOS home">
          <HumaveliLogo size={34} />
        </Link>

        <nav className="site-nav-links" aria-label="Primary navigation">
          {NAV_MENUS.slice(0, 3).map((menu) => {
            const isOpen = openMenu === menu.key;
            const isActive = location.pathname === menu.to;
            return (
              <div
                key={menu.key}
                className="nav-item"
                onMouseEnter={() => setOpenMenu(menu.key)}
                onMouseLeave={() => setOpenMenu(null)}
              >
                <button
                  type="button"
                  className={`nav-trigger ${isActive ? 'nav-link-active' : ''}`}
                  aria-expanded={isOpen}
                  aria-haspopup="true"
                  onClick={() => setOpenMenu(isOpen ? null : menu.key)}
                >
                  <span>{menu.label}</span>
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                {isOpen && (
                  <div className="nav-dropdown" role="menu">
                    {menu.items.map((item) => (
                      <Link
                        key={item.to + item.title}
                        to={item.to}
                        role="menuitem"
                        className="nav-dropdown-item"
                        onClick={() => setOpenMenu(null)}
                      >
                        <span className="nav-dropdown-title">{item.title}</span>
                        <span className="nav-dropdown-desc">{item.desc}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <Link
            to="/pricing"
            className={`nav-trigger ${location.pathname === '/pricing' ? 'nav-link-active' : ''}`}
          >
            Pricing
          </Link>
          {NAV_MENUS.slice(3).map((menu) => {
            const isOpen = openMenu === menu.key;
            const isActive = location.pathname === menu.to;
            return (
              <div
                key={menu.key}
                className="nav-item"
                onMouseEnter={() => setOpenMenu(menu.key)}
                onMouseLeave={() => setOpenMenu(null)}
              >
                <button
                  type="button"
                  className={`nav-trigger ${isActive ? 'nav-link-active' : ''}`}
                  aria-expanded={isOpen}
                  aria-haspopup="true"
                  onClick={() => setOpenMenu(isOpen ? null : menu.key)}
                >
                  <span>{menu.label}</span>
                  <ChevronDown size={15} aria-hidden="true" />
                </button>
                {isOpen && (
                  <div className="nav-dropdown" role="menu">
                    {menu.items.map((item) => (
                      <Link
                        key={item.to + item.title}
                        to={item.to}
                        role="menuitem"
                        className="nav-dropdown-item"
                        onClick={() => setOpenMenu(null)}
                      >
                        <span className="nav-dropdown-title">{item.title}</span>
                        <span className="nav-dropdown-desc">{item.desc}</span>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
          <Link
            to="/about"
            className={`nav-trigger ${location.pathname === '/about' ? 'nav-link-active' : ''}`}
          >
            About
          </Link>
        </nav>

        <div className="site-nav-actions">
          <button
            type="button"
            className="theme-toggle-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
            title={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          <Link
            to={isAuthenticated ? '/app' : '/login'}
            className="btn btn-ghost btn-sm site-nav-desktop-cta"
          >
            {isAuthenticated ? 'Workspace' : 'Sign in'}
          </Link>

          <Link to="/demo" className="btn btn-primary btn-sm site-nav-desktop-cta">
            <span>Request a Demo</span>
            <ArrowRight size={15} aria-hidden="true" />
          </Link>

          <button
            type="button"
            className="mobile-menu-btn"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
          >
            {mobileOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="mobile-drawer" role="dialog" aria-label="Mobile navigation">
          {NAV_MENUS.map((menu) => (
            <div key={menu.key} className="mobile-nav-group">
              <div className="mobile-nav-heading">{menu.label}</div>
              {menu.items.map((item) => (
                <Link
                  key={item.to + item.title}
                  to={item.to}
                  className="mobile-nav-link"
                  onClick={() => setMobileOpen(false)}
                >
                  <span>{item.title}</span>
                  <ArrowRight size={15} aria-hidden="true" />
                </Link>
              ))}
            </div>
          ))}
          <div className="mobile-nav-group">
            <div className="mobile-nav-heading">Plans &amp; Company</div>
            <Link to="/pricing" className="mobile-nav-link" onClick={() => setMobileOpen(false)}>
              <span>Pricing</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link to="/about" className="mobile-nav-link" onClick={() => setMobileOpen(false)}>
              <span>About HumaveliOS</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <Link
              to="/demo"
              className="btn btn-primary"
              onClick={() => setMobileOpen(false)}
            >
              Request a Demo
            </Link>
            <Link
              to={isAuthenticated ? '/app' : '/login'}
              className="btn btn-secondary"
              onClick={() => setMobileOpen(false)}
            >
              {isAuthenticated ? 'Open Workspace' : 'Sign in'}
            </Link>
          </div>
        </div>
      )}
    </header>
  );
}
