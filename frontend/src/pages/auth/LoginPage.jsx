import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Lock, Moon, Radar, ShieldCheck, Sun, Users } from 'lucide-react';
import { HumaveliLogo } from '../../components/brand/HumaveliLogo';
import { apiRequest } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { usePageMeta } from '../../lib/seo';
import { useTheme } from '../../lib/theme';

export function LoginPage() {
  const { isAuthenticated, login } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const [mode, setMode] = useState('login'); // 'login' | 'forgot-password' | 'reset-password' | 'forgot-username'
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [identifier, setIdentifier] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  usePageMeta({
    title: 'Sign in — HumaveliOS',
    description: 'Sign in to your HumaveliOS HR operations workspace.',
    path: '/login',
    noindex: true,
  });

  if (isAuthenticated) {
    return <Navigate to="/app" replace />;
  }

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!email.trim() || !password) {
      setError('Please enter both your email and password.');
      return;
    }
    setLoading(true);
    try {
      await login(email.trim(), password);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err.message || 'Sign in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!email.trim()) {
      setError('Enter your registered email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/auth/forgot-password', {
        method: 'POST',
        auth: false,
        body: { email: email.trim() },
      });
      setNotice(
        res.reset_token
          ? `${res.message} Development reset token: ${res.reset_token}`
          : res.message
      );
    } catch (err) {
      setError(err.message || 'Unable to process password reset request.');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!resetToken.trim() || newPassword.length < 8) {
      setError('Enter your reset token and a new password of at least 8 characters.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { token: resetToken.trim(), new_password: newPassword },
      });
      setNotice(res.message || 'Password updated. You may now sign in.');
      setMode('login');
      setPassword('');
    } catch (err) {
      setError(err.message || 'Could not reset password.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotUsername = async (e) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (!identifier.trim()) {
      setError('Enter your employee ID or email address.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/auth/forgot-username', {
        method: 'POST',
        auth: false,
        body: { identifier: identifier.trim() },
      });
      setNotice(
        res.username
          ? `${res.message} Account email: ${res.username}`
          : 'No active matching account was found.'
      );
    } catch (err) {
      setError(err.message || 'Lookup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <aside className="auth-showcase" aria-hidden="true">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <HumaveliLogo size={34} inverted />
          <span className="status-pill" style={{ background: 'rgba(147, 120, 238, 0.2)', color: '#D4C7FF', border: '1px solid rgba(147, 120, 238, 0.35)' }}>
            Enterprise HRMS
          </span>
        </div>

        <div style={{ display: 'grid', gap: '1.35rem', maxWidth: 460 }}>
          <h2 style={{ fontSize: 'clamp(1.9rem, 3vw, 2.55rem)', color: '#FFFFFF', lineHeight: 1.1 }}>
            People operations, without the friction.
          </h2>
          <p style={{ color: 'rgba(243, 242, 248, 0.74)', fontSize: '0.96rem', lineHeight: 1.65 }}>
            Unified role-scoped command across employee lifecycle, 30-60-90 onboarding, talent acquisition, performance goals and automated friction detection.
          </p>

          <div className="auth-showcase-card">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.86rem' }}>
              <Radar size={16} color="#F0C265" />
              <span>Real-time Friction Radar &amp; SLA triage</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.86rem' }}>
              <Users size={16} color="#C7B8FF" />
              <span>Dedicated Admin, HR, Manager &amp; Employee portals</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '0.86rem' }}>
              <ShieldCheck size={16} color="#45C48B" />
              <span>Server-enforced RBAC &amp; immutable audit logs</span>
            </div>
          </div>
        </div>

        <div style={{ fontSize: '0.78rem', color: 'rgba(243, 242, 248, 0.56)' }}>
          HumaveliOS · Workforce Intelligence Platform
        </div>
      </aside>

      <div className="auth-panel-wrap">
        <div style={{ width: '100%', maxWidth: '430px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
          <Link to="/" className="btn btn-ghost btn-sm">
            <ArrowLeft size={15} />
            <span>Back to website</span>
          </Link>
          <button
            type="button"
            className="topbar-icon-btn"
            onClick={toggleTheme}
            aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          >
            {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
        </div>

        <div className="auth-card">
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <HumaveliLogo size={32} />
            <h1 style={{ fontSize: '1.48rem', marginTop: '0.35rem' }}>
              {mode === 'login' && 'Sign in to HumaveliOS'}
              {mode === 'forgot-password' && 'Request password reset'}
              {mode === 'reset-password' && 'Set new password'}
              {mode === 'forgot-username' && 'Recover sign-in email'}
            </h1>
            <p style={{ fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
              {mode === 'login' && 'Access your role-scoped Employee, Manager, HR or Admin workspace.'}
              {mode === 'forgot-password' && 'Request a single-use reset token for your account.'}
              {mode === 'reset-password' && 'Enter the reset token provided by email or your administrator.'}
              {mode === 'forgot-username' && 'Look up your registered account email using your employee ID.'}
            </p>
          </div>

          {error && (
            <div className="app-alert app-alert--error" role="alert">
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="app-alert app-alert--success" role="status">
              <CheckCircle2 size={16} style={{ flexShrink: 0 }} />
              <span>{notice}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-field">
                <label htmlFor="login-email" className="form-label">Work email</label>
                <input
                  id="login-email"
                  type="email"
                  className="form-input"
                  autoComplete="username"
                  placeholder="name@company.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="form-field">
                <label htmlFor="login-password" className="form-label">Password</label>
                <input
                  id="login-password"
                  type="password"
                  className="form-input"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <button type="submit" className="btn btn-primary btn-lg" disabled={loading}>
                <Lock size={15} />
                <span>{loading ? 'Signing in...' : 'Sign in'}</span>
              </button>
            </form>
          )}

          {mode === 'forgot-password' && (
            <form onSubmit={handleForgotPassword} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-field">
                <label htmlFor="fp-email" className="form-label">Account email</label>
                <input
                  id="fp-email"
                  type="email"
                  className="form-input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Requesting...' : 'Send reset token'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setMode('reset-password')}>
                Already have a reset token?
              </button>
            </form>
          )}

          {mode === 'reset-password' && (
            <form onSubmit={handleResetPassword} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-field">
                <label htmlFor="rp-token" className="form-label">Reset token</label>
                <input
                  id="rp-token"
                  type="text"
                  className="form-input"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="rp-pass" className="form-label">New password (min 8 characters)</label>
                <input
                  id="rp-pass"
                  type="password"
                  className="form-input"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Updating...' : 'Reset password'}
              </button>
            </form>
          )}

          {mode === 'forgot-username' && (
            <form onSubmit={handleForgotUsername} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="form-field">
                <label htmlFor="fu-ident" className="form-label">Employee ID or email</label>
                <input
                  id="fu-ident"
                  type="text"
                  className="form-input"
                  placeholder="EMP-101"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  required
                />
              </div>
              <button type="submit" className="btn btn-primary" disabled={loading}>
                {loading ? 'Checking...' : 'Find account email'}
              </button>
            </form>
          )}

          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-subtle)', fontSize: '0.82rem' }}>
            {mode !== 'login' ? (
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMode('login'); setError(''); setNotice(''); }}>
                Back to sign in
              </button>
            ) : (
              <>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMode('forgot-password'); setError(''); setNotice(''); }}>
                  Forgot password?
                </button>
                <button type="button" className="btn btn-ghost btn-sm" onClick={() => { setMode('forgot-username'); setError(''); setNotice(''); }}>
                  Forgot username?
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
