export function HumaveliLogo({ size = 32, showWordmark = true, inverted = false }) {
  const wordColor = inverted ? '#FFFFFF' : 'var(--text-primary)';
  const subColor = inverted ? 'rgba(255,255,255,0.68)' : 'var(--brand-primary)';

  return (
    <span className="humaveli-brand" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.68rem' }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <rect
          width="48"
          height="48"
          rx="14"
          fill={inverted ? 'rgba(255,255,255,0.12)' : '#11132F'}
          stroke={inverted ? 'rgba(255,255,255,0.22)' : 'rgba(118,86,216,0.25)'}
          strokeWidth="1.2"
        />
        <circle
          cx="24"
          cy="24"
          r="13.5"
          stroke="url(#humaveli_mark_grad)"
          strokeWidth="2.4"
        />
        <ellipse
          cx="24"
          cy="24"
          rx="16.5"
          ry="7.4"
          transform="rotate(-28 24 24)"
          stroke="#A794EB"
          strokeWidth="1.5"
          strokeOpacity="0.78"
        />
        <circle cx="24" cy="24" r="4.6" fill="#FFFFFF" />
        <circle cx="35.5" cy="15.5" r="3.3" fill="#E9B85C" />
        <defs>
          <linearGradient id="humaveli_mark_grad" x1="10" y1="10" x2="38" y2="38" gradientUnits="userSpaceOnUse">
            <stop stopColor="#A68FF5" />
            <stop offset="1" stopColor="#7656D8" />
          </linearGradient>
        </defs>
      </svg>
      {showWordmark && (
        <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '0.12rem', lineHeight: 1 }}>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: '1.18rem',
              letterSpacing: '-0.03em',
              color: wordColor,
            }}
          >
            Humaveli
          </span>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 800,
              fontSize: '1.18rem',
              letterSpacing: '-0.03em',
              color: subColor,
            }}
          >
            OS
          </span>
        </span>
      )}
    </span>
  );
}
