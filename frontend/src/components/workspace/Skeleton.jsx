export function SkeletonBlock({ height = 16, width = '100%', radius = 8, style }) {
  return (
    <div
      className="skeleton-block"
      aria-hidden="true"
      style={{
        height,
        width,
        borderRadius: radius,
        ...style,
      }}
    />
  );
}

export function KpiSkeletonGrid({ count = 4 }) {
  return (
    <div className="app-kpi-grid" aria-busy="true" aria-label="Loading metrics">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="app-kpi-card" style={{ display: 'grid', gap: '0.55rem' }}>
          <SkeletonBlock height={12} width="52%" />
          <SkeletonBlock height={28} width="42%" />
          <SkeletonBlock height={12} width="76%" />
        </div>
      ))}
    </div>
  );
}

export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="surface-card" style={{ padding: '1.25rem', display: 'grid', gap: '0.75rem' }} aria-busy="true" aria-label="Loading records">
      <SkeletonBlock height={16} width="32%" />
      {Array.from({ length: rows }).map((_, idx) => (
        <SkeletonBlock key={idx} height={38} width="100%" />
      ))}
    </div>
  );
}

export function WorkspaceSkeleton() {
  return (
    <div style={{ display: 'grid', gap: '1.25rem' }}>
      <div className="app-page-header">
        <div style={{ display: 'grid', gap: '0.45rem', flex: 1, maxWidth: 420 }}>
          <SkeletonBlock height={26} width="55%" />
          <SkeletonBlock height={14} width="85%" />
        </div>
      </div>
      <KpiSkeletonGrid count={4} />
      <TableSkeleton rows={5} />
    </div>
  );
}
