/**
 * Lightweight Web Vitals & API timing recorder using native PerformanceObserver.
 * Records FCP, LCP, CLS, INP, and TTFB in memory without external dependencies.
 */
export function initPerfMonitoring() {
  if (typeof window === 'undefined' || typeof PerformanceObserver === 'undefined') {
    return;
  }

  const metrics = {
    fcpMs: null,
    lcpMs: null,
    cls: 0,
    inpMs: null,
    ttfbMs: null,
  };
  window.__humaveliosPerf = metrics;

  try {
    const navEntries = performance.getEntriesByType?.('navigation');
    if (navEntries && navEntries[0]) {
      metrics.ttfbMs = Math.round(navEntries[0].responseStart);
    }
  } catch {
    // Ignore unsupported performance API
  }

  const observeType = (type, handler) => {
    try {
      const supported = PerformanceObserver.supportedEntryTypes || [];
      if (!supported.includes(type)) return;
      const observer = new PerformanceObserver((list) => {
        handler(list.getEntries());
      });
      observer.observe({ type, buffered: true });
    } catch {
      // Ignore browser-specific PerformanceObserver errors
    }
  };

  observeType('paint', (entries) => {
    for (const entry of entries) {
      if (entry.name === 'first-contentful-paint') {
        metrics.fcpMs = Math.round(entry.startTime);
      }
    }
  });

  observeType('largest-contentful-paint', (entries) => {
    const last = entries[entries.length - 1];
    if (last) {
      metrics.lcpMs = Math.round(last.startTime);
    }
  });

  observeType('layout-shift', (entries) => {
    for (const entry of entries) {
      if (!entry.hadRecentInput) {
        metrics.cls = Number((metrics.cls + entry.value).toFixed(4));
      }
    }
  });

  observeType('event', (entries) => {
    for (const entry of entries) {
      if (entry.interactionId && (metrics.inpMs === null || entry.duration > metrics.inpMs)) {
        metrics.inpMs = Math.round(entry.duration);
      }
    }
  });
}
