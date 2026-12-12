import { useEffect, useState } from 'react';
import { resolveApiUrl } from '../../lib/api';

function computeInitials(nameOrEmail = '') {
  const clean = String(nameOrEmail || '').trim();
  if (!clean) return '?';
  const base = clean.includes('@') ? clean.split('@')[0].replace(/[._-]+/g, ' ') : clean;
  const parts = base.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  }
  return clean.slice(0, 2).toUpperCase();
}

const SIZE_MAP = {
  xs: 24,
  sm: 28,
  md: 36,
  lg: 52,
  xl: 96,
  '2xl': 116,
};

export function Avatar({
  src,
  name = '',
  email = '',
  size = 'sm',
  ring = false,
  className = '',
}) {
  const px = typeof size === 'number' ? size : SIZE_MAP[size] || 28;
  const resolvedSrc = src ? resolveApiUrl(src) : '';
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [resolvedSrc]);

  const initials = computeInitials(name || email);
  const fontSize = Math.max(10, Math.round(px * 0.36));

  return (
    <span
      className={`hv-avatar ${ring ? 'hv-avatar--ring' : ''} ${className}`.trim()}
      style={{ width: px, height: px, fontSize }}
      aria-label={name || email || 'User avatar'}
    >
      {resolvedSrc && !imgFailed ? (
        <img
          src={resolvedSrc}
          alt={name || email || 'Profile photograph'}
          onError={() => setImgFailed(true)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
            display: 'block',
          }}
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
