export function HumaveliLogo({ size = 32, showWordmark = true, inverted = false }) {
  const wordColor = inverted ? '#F3F4ED' : 'var(--text-primary)';
  const subColor = inverted ? 'rgba(243,244,237,0.82)' : 'var(--text-primary)';

  return (
    <span className="humaveli-brand" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.62rem' }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 48 48"
        fill="none"
        aria-hidden="true"
        style={{ flexShrink: 0, display: 'block' }}
      >
        <rect
          width="48"
          height="48"
          rx="11"
          fill="#0E1217"
          stroke={inverted ? 'rgba(243,244,237,0.18)' : 'rgba(14,18,23,0.12)'}
          strokeWidth="1"
        />
        <path
          d="M9 9H16.5V16H31.5V9H39V21.5H16.5V26.5H39V39H31.5V32H16.5V39H9V9Z"
          fill="#F3F4ED"
        />
        <rect x="16.5" y="21.5" width="2.5" height="5" fill="#BFE97A" />
      </svg>
      {showWordmark && (
        <span style={{ display: 'inline-flex', alignItems: 'baseline', gap: '0.06rem', lineHeight: 1 }}>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 700,
              fontSize: '1.16rem',
              letterSpacing: '-0.03em',
              color: wordColor,
            }}
          >
            Humaveli
          </span>
          <span
            style={{
              fontFamily: 'var(--font-display)',
              fontWeight: 300,
              fontSize: '1.16rem',
              letterSpacing: '-0.02em',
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
