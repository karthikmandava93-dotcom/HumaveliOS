export function SectionAura() {
  return (
    <div className="cta-aura" aria-hidden="true">
      <svg viewBox="0 0 900 420" fill="none" className="cta-aura-svg">
        <circle cx="450" cy="210" r="190" stroke="url(#cta_ring_1)" strokeWidth="1.2" strokeOpacity="0.45" />
        <ellipse
          cx="450"
          cy="210"
          rx="290"
          ry="108"
          transform="rotate(-14 450 210)"
          stroke="url(#cta_ring_2)"
          strokeWidth="1.2"
          strokeOpacity="0.45"
        />
        <ellipse
          cx="450"
          cy="210"
          rx="340"
          ry="128"
          transform="rotate(18 450 210)"
          stroke="#E9B85C"
          strokeWidth="1"
          strokeOpacity="0.32"
        />
        <circle cx="716" cy="145" r="7" fill="#E9B85C" fillOpacity="0.85" />
        <circle cx="195" cy="272" r="5" fill="#A794EB" fillOpacity="0.85" />
        <defs>
          <linearGradient id="cta_ring_1" x1="260" y1="20" x2="640" y2="400" gradientUnits="userSpaceOnUse">
            <stop stopColor="#FFFFFF" stopOpacity="0.6" />
            <stop offset="1" stopColor="#7656D8" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="cta_ring_2" x1="160" y1="100" x2="740" y2="320" gradientUnits="userSpaceOnUse">
            <stop stopColor="#A794EB" />
            <stop offset="1" stopColor="#E9B85C" />
          </linearGradient>
        </defs>
      </svg>
    </div>
  );
}
