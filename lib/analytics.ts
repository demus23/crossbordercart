// lib/analytics.ts — GA4 helpers for the browser.
// GA loads lazily (strategy="lazyOnload" in _app.tsx), so an event can fire before
// gtag exists. In that case it's queued on dataLayer exactly like the official gtag
// stub does, and gtag.js sends it once it loads.
//
// Click events (intent):   signup_click, quote_click, item_request_click, whatsapp_click,
//                          calculator_click, destination_click, consolidation_click
// Completed events:        sign_up, generate_lead, item_request_submitted,
//                          calculator_use, calculator_result  (fired in the pages)
//                          purchase  (server-side, from the Stripe webhook)
// Add data-cta-location="hero" (etc.) to a link to record which section it was in.

type Params = Record<string, string | number | boolean | undefined>;

type AnalyticsWindow = Window & {
  dataLayer?: unknown[];
  gtag?: (...args: unknown[]) => void;
};

export function trackEvent(name: string, params: Params = {}) {
  if (typeof window === "undefined") return;
  const w = window as AnalyticsWindow;
  w.dataLayer = w.dataLayer || [];
  if (typeof w.gtag !== "function") {
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer?.push(arguments);
    };
  }
  w.gtag("event", name, { page_path: window.location.pathname, ...params });
}

// One delegated listener for the whole site (set up in _app.tsx).
export function trackLinkClick(e: MouseEvent) {
  const target = e.target;
  if (!(target instanceof Element)) return;
  const a = target.closest("a");
  if (!a) return;

  const href = a.getAttribute("href") || "";
  if (!href || href.startsWith("#")) return;

  let url: URL;
  try {
    url = new URL(href, window.location.origin);
  } catch {
    return;
  }

  const path = url.pathname.replace(/\/+$/, "") || "/";
  const host = url.hostname.toLowerCase();
  const isWhatsApp = host === "wa.me" || host === "whatsapp.com" || host.endsWith(".whatsapp.com");
  const isInternal =
    url.origin === window.location.origin || host === "crossbordercart.com" || host === "www.crossbordercart.com";

  let name: string | null = null;
  if (isWhatsApp) name = "whatsapp_click";
  else if (isInternal) {
    if (path === "/signup") name = "signup_click";
    else if (path === "/request-quote") name = "quote_click";
    else if (path === "/request-item") name = "item_request_click";
    else if (path === "/shipping-calculator") name = "calculator_click";
    else if (path.startsWith("/ship-to/")) name = "destination_click";
    else if (path === "/consolidation") name = "consolidation_click";
  }
  if (!name) return;

  const country = url.searchParams.get("country");
  const destination = path.startsWith("/ship-to/") ? path.split("/")[2] : undefined;
  const placement = a.getAttribute("data-cta-location");

  trackEvent(name, {
    link_path: isWhatsApp ? "whatsapp" : path, // never send full WhatsApp URLs
    ...(country && /^[A-Za-z]{2}$/.test(country) ? { country: country.toUpperCase() } : {}),
    ...(destination ? { destination } : {}),
    ...(placement ? { cta_location: placement } : {}),
  });
}
