import {
  AlertCircle,
  CheckCircle2,
  Columns3,
  Info,
  List,
  RotateCcw,
  Search,
  Table2,
  X,
} from 'lucide-react';
import { Avatar } from './Avatar';

export function getInitials(nameOrEmail = '') {
  const clean = String(nameOrEmail).trim();
  if (!clean) return '?';
  const base = clean.includes('@') ? clean.split('@')[0].replace(/[._-]+/g, ' ') : clean;
  const parts = base.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

export function PageHeader({ title, count, subtitle, actions }) {
  return (
    <div className="app-page-header">
      <div>
        <div className="ws-header-title-row">
          <h1 className="app-page-title">{title}</h1>
          {count !== undefined && count !== null && (
            <span className="ws-header-count">{count}</span>
          )}
        </div>
        {subtitle && <p className="ws-header-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="ws-header-actions">{actions}</div>}
    </div>
  );
}

const VIEW_ICONS = {
  table: Table2,
  board: Columns3,
  list: List,
};

export function ViewTabs({ value, onChange, options }) {
  return (
    <div className="ws-view-tabs" role="tablist" aria-label="View mode">
      {options.map((opt) => {
        const Icon = opt.icon || VIEW_ICONS[opt.id] || Table2;
        const active = value === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            role="tab"
            aria-selected={active}
            className={`ws-view-tab ${active ? 'is-active' : ''}`}
            onClick={() => onChange(opt.id)}
          >
            <Icon size={14} aria-hidden="true" />
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export function SearchInput({ value, onChange, placeholder = 'Search...', ariaLabel }) {
  return (
    <div className="ws-search-wrap">
      <Search size={14} className="ws-search-icon" aria-hidden="true" />
      <input
        type="search"
        className="form-input ws-search-input"
        placeholder={placeholder}
        aria-label={ariaLabel || placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

export function FilterChip({ icon: Icon, label, children }) {
  return (
    <label className="ws-filter-chip">
      {Icon && <Icon size={13} aria-hidden="true" />}
      {label && <span style={{ color: 'var(--text-muted)' }}>{label}</span>}
      {children}
    </label>
  );
}

export function ResetFiltersButton({ onClick, label = 'Reset' }) {
  return (
    <button type="button" className="btn btn-ghost btn-sm" onClick={onClick} title="Reset active filters">
      <RotateCcw size={13} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

const TONE_MAP = {
  success: 'status-pill--success',
  active: 'status-pill--active',
  resolved: 'status-pill--resolved',
  info: 'status-pill--info',
  warning: 'status-pill--warning',
  high: 'status-pill--high',
  'in-progress': 'status-pill--in-progress',
  danger: 'status-pill--danger',
  critical: 'status-pill--critical',
  open: 'status-pill--open',
  neutral: 'status-pill--neutral',
};

export function StatusBadge({ label, tone = 'neutral', dot = true }) {
  const cls = TONE_MAP[tone] || 'status-pill--neutral';
  return (
    <span className={`status-pill ${cls}`}>
      {dot && <span className="ws-status-dot" aria-hidden="true" />}
      <span>{label}</span>
    </span>
  );
}

export function PersonCell({ name, subtitle, photoUrl, email }) {
  return (
    <div className="ws-person-cell">
      <Avatar src={photoUrl} name={name} email={email || subtitle} size="sm" />
      <div style={{ minWidth: 0 }}>
        <div className="ws-person-name">{name}</div>
        {subtitle && <div className="ws-person-meta">{subtitle}</div>}
      </div>
    </div>
  );
}

export function AlertBanner({ tone = 'error', message }) {
  if (!message) return null;
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;
  const cls =
    tone === 'success'
      ? 'app-alert--success'
      : tone === 'info'
        ? 'app-alert--info'
        : 'app-alert--error';
  return (
    <div className={`app-alert ${cls}`} role={tone === 'error' ? 'alert' : 'status'}>
      <Icon size={15} style={{ flexShrink: 0 }} />
      <span>{message}</span>
    </div>
  );
}

export function LoadingPanel({ message = 'Loading...' }) {
  return (
    <div className="surface-card" style={{ padding: '1.5rem', fontSize: '0.86rem', color: 'var(--text-secondary)' }}>
      {message}
    </div>
  );
}

export function EmptyPanel({ icon: Icon, title, description, action }) {
  return (
    <div className="app-empty-state">
      {Icon && <Icon size={26} color="var(--brand-primary)" aria-hidden="true" />}
      <strong style={{ fontSize: '0.95rem', color: 'var(--text-primary)' }}>{title}</strong>
      {description && (
        <p style={{ fontSize: '0.84rem', maxWidth: 420, color: 'var(--text-secondary)' }}>{description}</p>
      )}
      {action}
    </div>
  );
}

export function Drawer({ open, onClose, title, subtitle, badges, footer, children }) {
  if (!open) return null;
  return (
    <div className="ws-drawer-backdrop" onClick={onClose}>
      <aside
        className="ws-drawer"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="ws-drawer-header">
          <div style={{ minWidth: 0 }}>
            {badges && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.4rem' }}>
                {badges}
              </div>
            )}
            <h2 style={{ fontSize: '1.14rem', lineHeight: 1.3 }}>{title}</h2>
            {subtitle && (
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.2rem' }}>{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            className="ws-icon-btn ws-icon-btn--ghost"
            onClick={onClose}
            aria-label="Close panel"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        <div className="ws-drawer-body">{children}</div>

        {footer && <div className="ws-drawer-footer">{footer}</div>}
      </aside>
    </div>
  );
}

export function Modal({ open, onClose, title, subtitle, children }) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-panel" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={title}>
        <div className="ws-modal-header">
          <div>
            <h2 style={{ fontSize: '1.12rem', lineHeight: 1.25 }}>{title}</h2>
            {subtitle && (
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.2rem' }}>{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            className="ws-icon-btn ws-icon-btn--ghost"
            onClick={onClose}
            aria-label="Close dialog"
            title="Close"
          >
            <X size={16} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
