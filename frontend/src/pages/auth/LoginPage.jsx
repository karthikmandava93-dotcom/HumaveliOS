import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Lock, Moon, Sun } from 'lucide-react';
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
      <div style={{ width: '100%', maxWidth: '420px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.85rem' }}>
        <Link to="/" className="btn btn-ghost btn-sm" style={{ borderRadius: 8, height: 32, padding: '0 0.7rem' }}>
          <ArrowLeft size={14} />
          <span>Back to website</span>
        </Link>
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

      <div className="auth-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
          <HumaveliLogo size={30} />
          <h1 style={{ fontSize: '1.35rem', marginTop: '0.35rem', letterSpacing: '-0.02em' }}>
            {mode === 'login' && 'Sign in to HumaveliOS'}
            {mode === 'forgot-password' && 'Request password reset'}
            {mode === 'reset-password' && 'Set new password'}
            {mode === 'forgot-username' && 'Recover sign-in email'}
          </h1>
          <p style={{ fontSize: '0.88rem', color: 'var(--text-secondary)' }}>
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

            <button type="submit" className="btn btn-primary" style={{ borderRadius: 8, height: 38 }} disabled={loading}>
              <Lock size={14} />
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
  );
}
