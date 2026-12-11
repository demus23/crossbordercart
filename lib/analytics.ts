// lib/analytics.ts — tiny GA4 event helper.
// GA loads lazily (strategy="lazyOnload" in _app.tsx), so a click can happen before
// gtag exists. In that case we queue the event on dataLayer exactly like the official
// gtag stub does; gtag.js sends it once it loads.

type Params = Record<string, string | number | boolean | undefined>;

export function trackEvent(name: string, params: Params = {}) {
  if (typeof window === "undefined") return;
  const w = window as any;
  w.dataLayer = w.dataLayer || [];
  if (typeof w.gtag !== "function") {
    w.gtag = function gtag() {
      // eslint-disable-next-line prefer-rest-params
      w.dataLayer.push(arguments);
    };
  }
  w.gtag("event", name, { page_path: window.location.pathname, ...params });
}

// Site-wide link click tracking (one delegated listener, set up in _app.tsx).
// Event names: signup_click, quote_click, item_request_click, whatsapp_click.
export function trackLinkClick(e: MouseEvent) {
  const a = (e.target as HTMLElement | null)?.closest?.("a") as HTMLAnchorElement | null;
  if (!a) return;
  const href = a.getAttribute("href") || "";
  const label = (a.textContent || "").trim().slice(0, 60);

  let name: string | null = null;
  if (/wa\.me|whatsapp\.com|api\.whatsapp/i.test(href)) name = "whatsapp_click";
  else if (href.startsWith("/signup")) name = "signup_click";
  else if (href.startsWith("/request-quote")) name = "quote_click";
  else if (href.startsWith("/request-item")) name = "item_request_click";
  if (!name) return;

  const country = href.match(/[?&]country=([A-Za-z]{2})/)?.[1];
  trackEvent(name, { link_text: label, link_url: href, ...(country ? { country: country.toUpperCase() } : {}) });
}
