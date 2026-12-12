import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Lock, Moon, Palette, Shield, Sun, UserPen } from 'lucide-react';
import { Avatar } from '../../components/workspace/Avatar';
import { AlertBanner, PageHeader, StatusBadge } from '../../components/workspace/WorkspaceUI';
import { useAuth } from '../../lib/auth';
import { useTheme } from '../../lib/theme';

const PREFS_KEY = 'humavelios_workspace_prefs_v1';

function loadPrefs() {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {
    // Ignore storage issues
  }
  return { emailDigest: true, frictionAlerts: true, compactTables: false };
}

export function SettingsPage() {
  const { user } = useAuth();
  const { theme, setTheme } = useTheme();
  const [prefs, setPrefs] = useState(loadPrefs);
  const [savedMsg, setSavedMsg] = useState('');

  const handleSavePrefs = () => {
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      setSavedMsg('Workspace preferences saved.');
    } catch {
      setSavedMsg('Preferences updated for current session.');
    }
  };

  return (
    <>
      <PageHeader
        title="Settings"
        subtitle="Configure your visual theme, profile identity, security posture and notification preferences."
      />

      <AlertBanner tone="success" message={savedMsg} />

      <div className="hv-profile-grid">
        <div style={{ display: 'grid', gap: '1rem' }}>
          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '1rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Palette size={16} color="var(--brand-primary)" />
              <h2 style={{ fontSize: '1.02rem', fontWeight: 600 }}>Appearance &amp; Editorial Theme</h2>
            </div>
            <p style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
              HumaveliOS defaults to the dark cinematic charcoal theme. Switch surfaces anytime without affecting data.
            </p>
            <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
              <button
                type="button"
                className={`btn btn-sm ${theme === 'dark' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTheme('dark')}
              >
                <Moon size={14} />
                <span>Dark Cinematic</span>
              </button>
              <button
                type="button"
                className={`btn btn-sm ${theme === 'light' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setTheme('light')}
              >
                <Sun size={14} />
                <span>Light Editorial</span>
              </button>
            </div>
          </section>

          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.85rem' }}>
            <h2 style={{ fontSize: '1.02rem', fontWeight: 600 }}>Notification Preferences</h2>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', fontSize: '0.86rem', cursor: 'pointer' }}>
              <span>Friction Radar &amp; overdue goal alerts</span>
              <input
                type="checkbox"
                checked={prefs.frictionAlerts}
                onChange={(e) => setPrefs((p) => ({ ...p, frictionAlerts: e.target.checked }))}
              />
            </label>
            <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', fontSize: '0.86rem', cursor: 'pointer' }}>
              <span>Weekly people operations summary</span>
              <input
                type="checkbox"
                checked={prefs.emailDigest}
                onChange={(e) => setPrefs((p) => ({ ...p, emailDigest: e.target.checked }))}
              />
            </label>
            <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: '0.35rem' }}>
              <button type="button" className="btn btn-primary btn-sm" onClick={handleSavePrefs}>
                <CheckCircle2 size={14} />
                <span>Save Preferences</span>
              </button>
            </div>
          </section>
        </div>

        <aside style={{ display: 'grid', gap: '1rem' }}>
          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.85rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
              <Avatar src={user?.photo_url} name={user?.full_name || user?.email} email={user?.email} size="lg" ring />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '0.96rem' }}>{user?.full_name || user?.email}</div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{user?.email}</div>
                <div style={{ marginTop: '0.25rem' }}>
                  <StatusBadge label={(user?.role || 'employee').toUpperCase()} tone="info" dot={false} />
                </div>
              </div>
            </div>
            <Link to="/app/profile/edit" className="btn btn-secondary btn-sm" style={{ justifyContent: 'center' }}>
              <UserPen size={14} />
              <span>Edit Profile &amp; Photo</span>
            </Link>
          </section>

          <section className="surface-card" style={{ padding: '1.25rem 1.35rem', display: 'grid', gap: '0.65rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <Shield size={15} color="var(--signal-amber)" />
              <h2 style={{ fontSize: '0.98rem', fontWeight: 600 }}>Security &amp; Access</h2>
            </div>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Lock size={13} color="var(--status-success)" />
                <span>PBKDF2-HMAC-SHA256 credential hashing</span>
              </div>
              <div style={{ marginTop: '0.35rem' }}>
                Role-based permissions are enforced server-side for every API endpoint.
              </div>
            </div>
          </section>
        </aside>
      </div>
    </>
  );
}
