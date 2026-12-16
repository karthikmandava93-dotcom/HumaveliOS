import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowLeft, CheckCircle2, Lock, Moon, Sun, Eye, EyeOff } from 'lucide-react';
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
  const [mfaCode,setMfaCode]=useState('');
  const [showMfa,setShowMfa]=useState(false);
  const [showPassword,setShowPassword]=useState(false);
  const [confirmPassword,setConfirmPassword]=useState('');
  const passwordValid=newPassword.length>=10&&/[A-Z]/.test(newPassword)&&/[a-z]/.test(newPassword)&&/\d/.test(newPassword)&&/[^A-Za-z0-9]/.test(newPassword);
  const switchMode=next=>{setMode(next);setPassword('');setNewPassword('');setConfirmPassword('');setResetToken('');setMfaCode('');setShowMfa(false);setShowPassword(false);setError('');setNotice('');};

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
      await login(email.trim(), password, mfaCode.trim());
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
      setNotice(res.message || 'If the account is eligible, follow the recovery instructions.');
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
    if (!resetToken.trim() || !passwordValid || newPassword !== confirmPassword) {
      setError('Enter a reset token and matching passwords of at least 10 characters with uppercase, lowercase, number and symbol.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest('/auth/reset-password', {
        method: 'POST',
        auth: false,
        body: { token: resetToken.trim(), new_password: newPassword },
      });
      switchMode('login');
      setNotice(res.message || 'Password updated. You may now sign in.');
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
      setNotice(res.message || 'If a matching active account exists, contact your administrator for sign-in assistance.');
    } catch (err) {
      setError(err.message || 'Lookup failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-page">
      <div style={{ width: '100%', maxWidth: '440px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <Link to="/" className="btn btn-ghost btn-sm">
          <ArrowLeft size={15} />
          <span>Back to website</span>
        </Link>
        <button
          type="button"
          className="theme-toggle-btn"
          onClick={toggleTheme}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
        >
          {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
        </button>
      </div>

      <div className="auth-card">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <HumaveliLogo size={34} />
          <h1 style={{ fontSize: '1.55rem', marginTop: '0.4rem' }}>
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
              <label htmlFor="login-email" className="form-label">Work email or employee ID</label>
              <input
                id="login-email"
                type="text"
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
                type={showPassword?'text':'password'}
                className="form-input"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <button type="button" className="btn btn-secondary btn-sm" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?'Hide password':'Show password'}>{showPassword?<EyeOff size={16}/>:<Eye size={16}/>} {showPassword?'Hide password':'Show password'}</button>
            <button type="button" className="btn btn-ghost btn-sm" aria-expanded={showMfa} onClick={()=>{setShowMfa(v=>!v);setMfaCode('');}}> {showMfa?'Hide authenticator field':'Use authenticator code'}</button>
            {showMfa&&<div className="form-field"><label htmlFor="login-mfa" className="form-label">Authenticator code</label><input id="login-mfa" className="form-input" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={mfaCode} onChange={e=>setMfaCode(e.target.value)} required/></div>}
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
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => switchMode('reset-password')}>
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
              <label htmlFor="rp-pass" className="form-label">New password (min 10 characters)</label>
              <input
                id="rp-pass"
                type={showPassword?'text':'password'}
                autoComplete="new-password"
                minLength={10}
                className="form-input"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                required
              />
            </div>
            <small>Use uppercase, lowercase, a number and a symbol.</small>
            <label htmlFor="rp-confirm" className="form-label">Confirm new password</label>
            <input id="rp-confirm" className="form-input" type={showPassword?'text':'password'} autoComplete="new-password" required value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/>
            <button type="button" className="btn btn-secondary btn-sm" onClick={()=>setShowPassword(v=>!v)}>{showPassword?'Hide password':'Show password'}</button>
            <button type="submit" className="btn btn-primary" disabled={loading||!passwordValid||newPassword!==confirmPassword}>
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
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => { switchMode('login'); }}>
              Back to sign in
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { switchMode('forgot-password'); }}>
                Forgot password?
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => { switchMode('forgot-username'); }}>
                Forgot username?
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
