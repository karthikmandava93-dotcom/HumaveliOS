import { useEffect } from 'react';
import { ChevronRight, X } from 'lucide-react';

const AVATAR_TONES = [
  { bg: 'rgba(118, 86, 216, 0.16)', color: '#7656D8', border: 'rgba(118, 86, 216, 0.34)' },
  { bg: 'rgba(233, 184, 92, 0.2)', color: '#9E6600', border: 'rgba(233, 184, 92, 0.4)' },
  { bg: 'rgba(22, 121, 79, 0.15)', color: '#16794F', border: 'rgba(22, 121, 79, 0.34)' },
  { bg: 'rgba(17, 19, 47, 0.14)', color: 'var(--text-primary)', border: 'var(--border-strong)' },
];

export function getInitials(nameOrEmail = '') {
  const clean = String(nameOrEmail || '').trim();
  if (!clean) return 'HO';
  const base = clean.includes('@') ? clean.split('@')[0] : clean;
  const parts = base.split(/[\s._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return base.slice(0, 2).toUpperCase();
}

export function Avatar({ name = '', size = 'md' }) {
  const text = String(name || '');
  let hash = 0;
  for (let i = 0; i < text.length; i += 1) {
    hash = (hash * 31 + text.charCodeAt(i)) % AVATAR_TONES.length;
  }
  const palette = AVATAR_TONES[Math.abs(hash) % AVATAR_TONES.length];

  return (
    <span
      className={`avatar-circle avatar-circle--${size}`}
      style={{
        background: palette.bg,
        color: palette.color,
        borderColor: palette.border,
      }}
      aria-hidden="true"
    >
      {getInitials(text)}
    </span>
  );
}

export function PageHeader({ breadcrumb = [], kicker, title, count, description, actions }) {
  return (
    <header className="app-page-header">
      <div style={{ display: 'grid', gap: '0.25rem' }}>
        {breadcrumb.length > 0 && (
          <nav className="app-breadcrumb" aria-label="Breadcrumb">
            {breadcrumb.map((item, idx) => (
              <span key={item} style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                {idx > 0 && <ChevronRight size={13} />}
                {idx === breadcrumb.length - 1 ? <strong>{item}</strong> : <span>{item}</span>}
              </span>
            ))}
          </nav>
        )}
        {kicker && <div className="app-page-kicker">{kicker}</div>}
        <div className="app-page-title-row">
          <h1 className="app-page-title">{title}</h1>
          {count !== undefined && count !== null && (
            <span className="app-count-badge">{count}</span>
          )}
        </div>
        {description && (
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', maxWidth: 680 }}>
            {description}
          </p>
        )}
      </div>
      {actions && <div className="app-toolbar">{actions}</div>}
    </header>
  );
}

export function MiniSparkline({ values = [], color = 'var(--brand-primary)' }) {
  if (!Array.isArray(values) || values.length < 2) return null;
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const range = Math.max(max - min, 1);
  const w = 78;
  const h = 28;

  const points = values
    .map((val, idx) => {
      const x = (idx / (values.length - 1)) * w;
      const y = h - 3 - ((val - min) / range) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden="true" style={{ flexShrink: 0 }}>
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={points}
      />
    </svg>
  );
}

export function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  tone = 'brand',
  trend,
  trendTone = 'info',
  sparkline,
  ringPercent,
  valueColor,
}) {
  const badgeClass =
    tone === 'amber'
      ? 'kpi-icon-badge kpi-icon-badge--amber'
      : tone === 'success'
        ? 'kpi-icon-badge kpi-icon-badge--success'
        : tone === 'danger'
          ? 'kpi-icon-badge kpi-icon-badge--danger'
          : 'kpi-icon-badge';

  const normalizedRing = typeof ringPercent === 'number' ? Math.max(0, Math.min(100, ringPercent)) : null;

  return (
    <div className="app-kpi-card">
      <div className="kpi-top-row">
        <span className="kpi-tile-label">{label}</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
          {trend && <span className={`status-pill status-pill--${trendTone}`}>{trend}</span>}
          {Icon && (
            <span className={badgeClass}>
              <Icon size={16} aria-hidden="true" />
            </span>
          )}
        </div>
      </div>

      <div className="kpi-main-row">
        <div className="kpi-tile-value" style={valueColor ? { color: valueColor } : undefined}>
          {value}
        </div>
        {sparkline && (
          <MiniSparkline
            values={sparkline}
            color={tone === 'amber' ? 'var(--signal-amber)' : tone === 'danger' ? 'var(--status-danger)' : 'var(--brand-primary)'}
          />
        )}
        {normalizedRing !== null && (
          <svg width="36" height="36" viewBox="0 0 36 36" aria-hidden="true" style={{ flexShrink: 0 }}>
            <circle cx="18" cy="18" r="14" fill="none" stroke="var(--bg-surface-subtle)" strokeWidth="4" />
            <circle
              cx="18"
              cy="18"
              r="14"
              fill="none"
              stroke={tone === 'success' ? 'var(--status-success)' : 'var(--brand-primary)'}
              strokeWidth="4"
              strokeDasharray={`${(normalizedRing / 100) * 87.96} 87.96`}
              strokeLinecap="round"
              transform="rotate(-90 18 18)"
            />
          </svg>
        )}
      </div>

      {sub && <div className="kpi-tile-sub">{sub}</div>}
    </div>
  );
}

export function DetailDrawer({ open, onClose, title, subtitle, headerBadge, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const handleKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="drawer-panel"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={title || 'Detail drawer'}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', paddingBottom: '0.9rem', borderBottom: '1px solid var(--border-subtle)' }}>
          <div style={{ display: 'grid', gap: '0.3rem' }}>
            {headerBadge}
            <h2 style={{ fontSize: '1.25rem', lineHeight: 1.25 }}>{title}</h2>
            {subtitle && <p style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>{subtitle}</p>}
          </div>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close drawer">
            <X size={17} />
          </button>
        </div>

        <div style={{ display: 'grid', gap: '1rem', flex: 1, alignContent: 'start' }}>
          {children}
        </div>

        {footer && (
          <div style={{ paddingTop: '0.9rem', borderTop: '1px solid var(--border-subtle)', display: 'flex', justifyContent: 'flex-end', gap: '0.6rem' }}>
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
}
