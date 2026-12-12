export function PaginationBar({ page, pageSize, totalItems, hasMore, onPageChange }) {
  const start = totalItems === 0 ? 0 : page * pageSize + 1;
  const end = totalItems !== undefined ? Math.min((page + 1) * pageSize, totalItems) : page * pageSize + pageSize;
  const totalPages = totalItems !== undefined ? Math.max(1, Math.ceil(totalItems / pageSize)) : null;

  if (page === 0 && totalItems !== undefined && totalItems <= pageSize) {
    return null;
  }
  if (page === 0 && hasMore === false) {
    return null;
  }

  return (
    <div className="pagination-bar">
      <span>
        {totalItems !== undefined
          ? `Showing ${start}–${end} of ${totalItems}`
          : `Page ${page + 1}`}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={page === 0}
          onClick={() => onPageChange(Math.max(0, page - 1))}
        >
          Previous
        </button>
        {totalPages !== null && (
          <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', paddingInline: '0.25rem' }}>
            {page + 1} / {totalPages}
          </span>
        )}
        <button
          type="button"
          className="btn btn-secondary btn-sm"
          disabled={totalPages !== null ? page + 1 >= totalPages : !hasMore}
          onClick={() => onPageChange(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
