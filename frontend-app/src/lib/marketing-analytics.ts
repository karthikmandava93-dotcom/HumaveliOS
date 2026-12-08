export type MarketingAnalyticsEvent = "book_a_demo_click" | "demo_form_submit";

declare global {
  interface Window {
    plausible?: (eventName: string, options?: { props?: Record<string, string | number | boolean> }) => void;
    __HUM_ANALYTICS__?: Array<{ event: string; props?: Record<string, unknown>; at: string }>;
  }
}

export function trackMarketingEvent(
  event: MarketingAnalyticsEvent,
  props?: Record<string, string | number | boolean>
) {
  if (typeof window === "undefined") return;

  if (typeof window.plausible === "function") {
    window.plausible(event, props ? { props } : undefined);
  }

  window.__HUM_ANALYTICS__ = window.__HUM_ANALYTICS__ || [];
  window.__HUM_ANALYTICS__.push({
    event,
    props,
    at: new Date().toISOString(),
  });
}