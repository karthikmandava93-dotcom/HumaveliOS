import { Link } from 'react-router-dom';
import { HumaveliLogo } from '../brand/HumaveliLogo';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container">
        <div className="footer-grid">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <Link to="/" aria-label="HumaveliOS home">
              <HumaveliLogo size={32} />
            </Link>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.92rem', maxWidth: '22rem', lineHeight: 1.65 }}>
              People operations, recruitment and workforce intelligence in one workspace — built for growing
              companies with clarity on what needs attention next.
            </p>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              Domain: <a href="https://humavelios.cv" style={{ textDecoration: 'underline' }}>humavelios.cv</a>
            </p>
          </div>

          <div>
            <h3 className="footer-col-title">Product</h3>
            <ul className="footer-link-list">
              <li><Link to="/platform" className="footer-link">Platform</Link></li>
              <li><Link to="/platform#employees" className="footer-link">Employees</Link></li>
              <li><Link to="/platform#onboarding" className="footer-link">Onboarding</Link></li>
              <li><Link to="/platform#recruitment" className="footer-link">Recruitment</Link></li>
              <li><Link to="/friction-radar" className="footer-link">Friction Radar</Link></li>
              <li><Link to="/platform#analytics" className="footer-link">Analytics</Link></li>
              <li><Link to="/pricing" className="footer-link">Pricing</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">Company</h3>
            <ul className="footer-link-list">
              <li><Link to="/about" className="footer-link">About</Link></li>
              <li><Link to="/demo" className="footer-link">Contact &amp; Demo</Link></li>
              <li><Link to="/solutions" className="footer-link">Solutions</Link></li>
              <li><Link to="/login" className="footer-link">Workspace Sign in</Link></li>
            </ul>
          </div>

          <div>
            <h3 className="footer-col-title">Legal</h3>
            <ul className="footer-link-list">
              <li><Link to="/privacy" className="footer-link">Privacy Policy</Link></li>
              <li><Link to="/terms" className="footer-link">Terms of Service</Link></li>
              <li><Link to="/security" className="footer-link">Security</Link></li>
            </ul>
          </div>
        </div>

        <div className="footer-bottom">
          <span>&copy; {new Date().getFullYear()} HumaveliOS. All rights reserved.</span>
          <span>Illustrative interface previews use sample demonstration data only.</span>
        </div>
      </div>
    </footer>
  );
}
