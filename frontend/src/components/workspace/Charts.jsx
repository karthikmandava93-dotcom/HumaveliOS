export function TrendBarChart({ title, subtitle, data = [], accent = 'var(--brand-primary)', emptyLabel = 'No recorded timeline data yet.' }) {
  const safeData = Array.isArray(data) ? data : [];
  const max = Math.max(1, ...safeData.map((d) => Number(d.count) || 0));

  return (
    <section className="chart-card">
      <div className="chart-card-header">
        <div>
          <h2 className="chart-card-title">{title}</h2>
          {subtitle && <p className="chart-card-sub">{subtitle}</p>}
        </div>
        <span className="app-count-badge">
          {safeData.reduce((acc, item) => acc + (Number(item.count) || 0), 0)} total
        </span>
      </div>

      {safeData.length === 0 ? (
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{emptyLabel}</p>
      ) : (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: `repeat(${safeData.length}, minmax(0, 1fr))`,
            gap: '0.45rem',
            alignItems: 'end',
            height: 156,
            paddingTop: '1.25rem',
          }}
        >
          {safeData.map((item) => {
            const count = Number(item.count) || 0;
            const heightPct = count > 0 ? Math.max(10, Math.round((count / max) * 100)) : 4;
            const shortLabel = String(item.label || item.month || '').split(' ')[0];
            return (
              <div
                key={item.month || item.label}
                title={`${item.label || item.month}: ${count}`}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'flex-end',
                  height: '100%',
                  gap: '0.35rem',
                }}
              >
                <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.7rem', color: count > 0 ? 'var(--text-primary)' : 'var(--text-muted)' }}>
                  {count}
                </span>
                <div
                  style={{
                    width: '100%',
                    maxWidth: 28,
                    height: `${heightPct}%`,
                    borderRadius: '6px 6px 3px 3px',
                    background: count > 0 ? accent : 'var(--bg-surface-subtle)',
                    opacity: count > 0 ? 0.92 : 0.65,
                    transition: 'height 320ms var(--ease-editorial)',
                  }}
                />
                <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                  {shortLabel}
                </span>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function DistributionBars({ title, subtitle, data = {}, accent = 'var(--brand-primary)', emptyLabel = 'No recorded data yet.' }) {
  const entries = Object.entries(data || {});
  const total = entries.reduce((sum, [, val]) => sum + (Number(val) || 0), 0);
  const max = Math.max(1, ...entries.map(([, v]) => Number(v) || 0));

  return (
    <section className="chart-card">
      <div className="chart-card-header">
        <div>
          <h2 className="chart-card-title">{title}</h2>
          {subtitle && <p className="chart-card-sub">{subtitle}</p>}
        </div>
        {total > 0 && <span className="app-count-badge">{total}</span>}
      </div>

      {entries.length === 0 ? (
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>{emptyLabel}</p>
      ) : (
        <div style={{ display: 'grid', gap: '0.78rem' }}>
          {entries.map(([label, raw]) => {
            const val = Number(raw) || 0;
            const widthPct = Math.round((val / max) * 100);
            const sharePct = total > 0 ? Math.round((val / total) * 100) : 0;
            return (
              <div key={label} style={{ fontSize: '0.84rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.28rem', gap: '0.5rem' }}>
                  <span style={{ fontWeight: 500 }}>{label}</span>
                  <span style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    <strong>{val}</strong> ({sharePct}%)
                  </span>
                </div>
                <div style={{ height: 7, borderRadius: 99, background: 'var(--bg-surface-subtle)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${widthPct}%`,
                      height: '100%',
                      background: accent,
                      borderRadius: 99,
                      transition: 'width 320ms var(--ease-editorial)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function FunnelChart({ title = 'Hiring Funnel Conversion', subtitle, stageReach = {}, stageConversion = {} }) {
  const stages = Object.entries(stageReach || {});
  const top = Math.max(1, ...stages.map(([, v]) => Number(v) || 0));
  const convEntries = Object.entries(stageConversion || {});

  return (
    <section className="chart-card">
      <div className="chart-card-header">
        <div>
          <h2 className="chart-card-title">{title}</h2>
          {subtitle && <p className="chart-card-sub">{subtitle}</p>}
        </div>
      </div>

      {stages.length === 0 ? (
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>No eligible funnel candidates yet.</p>
      ) : (
        <div style={{ display: 'grid', gap: '0.72rem' }}>
          {stages.map(([stage, raw], idx) => {
            const count = Number(raw) || 0;
            const pct = Math.round((count / top) * 100);
            const conv = idx > 0 && convEntries[idx - 1] ? convEntries[idx - 1][1] : null;
            return (
              <div key={stage} style={{ display: 'grid', gap: '0.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.83rem', alignItems: 'center' }}>
                  <span style={{ fontWeight: 600 }}>{stage}</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {conv !== null && conv !== undefined && (
                      <span className="status-pill status-pill--info" style={{ fontSize: '0.68rem', padding: '0.15rem 0.5rem' }}>
                        {conv}% step
                      </span>
                    )}
                    <span style={{ fontFamily: 'var(--font-mono)', fontWeight: 700 }}>{count}</span>
                  </div>
                </div>
                <div style={{ height: 10, borderRadius: 99, background: 'var(--bg-surface-subtle)', overflow: 'hidden' }}>
                  <div
                    style={{
                      width: `${count > 0 ? Math.max(6, pct) : 0}%`,
                      height: '100%',
                      borderRadius: 99,
                      background:
                        stage === 'Hired'
                          ? 'var(--status-success)'
                          : idx === stages.length - 2
                            ? 'var(--signal-amber)'
                            : 'var(--brand-primary)',
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function DonutChart({ title, subtitle, segments = [], centerValue, centerLabel }) {
  const total = segments.reduce((sum, s) => sum + (Number(s.value) || 0), 0);
  const radius = 44;
  const circumference = 2 * Math.PI * radius;

  let accumulatedOffset = 0;
  const arcs = segments
    .filter((s) => (Number(s.value) || 0) > 0)
    .map((seg) => {
      const fraction = total > 0 ? (Number(seg.value) || 0) / total : 0;
      const strokeLength = fraction * circumference;
      const offset = accumulatedOffset;
      accumulatedOffset += strokeLength;
      return {
        ...seg,
        strokeLength,
        offset,
      };
    });

  return (
    <section className="chart-card">
      <div className="chart-card-header">
        <div>
          <h2 className="chart-card-title">{title}</h2>
          {subtitle && <p className="chart-card-sub">{subtitle}</p>}
        </div>
      </div>

      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1.25rem' }}>
        <div style={{ position: 'relative', width: 116, height: 116, flexShrink: 0 }}>
          <svg width="116" height="116" viewBox="0 0 116 116" aria-hidden="true">
            <circle cx="58" cy="58" r={radius} fill="none" stroke="var(--bg-surface-subtle)" strokeWidth="14" />
            {arcs.map((arc) => (
              <circle
                key={arc.label}
                cx="58"
                cy="58"
                r={radius}
                fill="none"
                stroke={arc.color}
                strokeWidth="14"
                strokeDasharray={`${arc.strokeLength} ${circumference}`}
                strokeDashoffset={-arc.offset}
                transform="rotate(-90 58 58)"
              />
            ))}
          </svg>
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              pointerEvents: 'none',
            }}
          >
            <strong style={{ fontFamily: 'var(--font-display)', fontSize: '1.15rem', lineHeight: 1 }}>
              {centerValue ?? total}
            </strong>
            {centerLabel && (
              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                {centerLabel}
              </span>
            )}
          </div>
        </div>

        <div style={{ display: 'grid', gap: '0.45rem', flex: 1, minWidth: 160 }}>
          {segments.map((seg) => (
            <div key={seg.label} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.83rem' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: seg.color }} />
                <span>{seg.label}</span>
              </span>
              <strong style={{ fontFamily: 'var(--font-mono)' }}>{seg.value}</strong>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
