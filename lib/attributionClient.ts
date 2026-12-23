// lib/attributionClient.ts — browser side of visit-source tracking (set up once in _app.tsx).
//
// 1. captureVisitSource(): keeps a first-party cookie "cbc_attr" with the FIRST visit source
//    and the LATEST non-direct one: utm_* tags, the referring site (host only), the landing
//    page (path only), and which ad click ids were present (never the id values).
// 2. handleWhatsAppClick(): adds a short reference ("Ref: CBC-K7Q3P") to WhatsApp messages
//    started from the site and tells the server which visit it came from. When the customer
//    later pays through a link the admin creates, the admin types that ref and the sale is
//    credited to the right source.
//
// No names, emails or phone numbers are read or stored. If the visitor's browser sends
// Global Privacy Control, or a consent banner sets cbc_consent=denied, nothing is recorded.

const COOKIE = "cbc_attr";
const MAX_AGE_DAYS = 180;
const UTM = { s: "utm_source", m: "utm_medium", c: "utm_campaign", t: "utm_term", ct: "utm_content" } as const;
const CLICK_IDS = ["gclid", "fbclid", "ttclid", "msclkid"];
const OWN_HOSTS = /(^|\.)crossbordercart\.com$/i;

type RawTouch = { s?: string; m?: string; c?: string; t?: string; ct?: string; r?: string; lp?: string; k?: string[]; ts: number };

function readCookie(name: string): string | null {
  const m = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return m ? m[1] : null;
}

function writeCookie(value: string, days = MAX_AGE_DAYS) {
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${COOKIE}=${value}; Max-Age=${days * 86400}; Path=/; SameSite=Lax${secure}`;
}

export function trackingAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if ((navigator as any).globalPrivacyControl === true) return false;
  if (readCookie("cbc_consent") === "denied") return false;
  return true;
}

const short = (v: string | null, max = 100) => (v ? v.slice(0, max) : undefined);
const personal = (v?: string) => !!v && (/@/.test(v) || /\d[\d\s-]{7,}\d/.test(v));

/** Source of the page view happening now, or null for a plain internal/direct view. */
function currentTouch(): RawTouch | null {
  const q = new URLSearchParams(location.search);
  const t: RawTouch = { ts: Math.floor(Date.now() / 1000), lp: location.pathname.slice(0, 120) };
  for (const [k, param] of Object.entries(UTM)) {
    const v = short(q.get(param));
    if (v && !personal(v)) (t as any)[k] = v;
  }
  const ids = CLICK_IDS.filter((k) => q.has(k));
  if (ids.length) t.k = ids;
  let refHost = "";
  try {
    refHost = document.referrer ? new URL(document.referrer).hostname.replace(/^www\./, "") : "";
  } catch {}
  if (refHost && !OWN_HOSTS.test(refHost) && refHost !== location.hostname) t.r = refHost.slice(0, 100);
  const hasSource = !!(t.s || t.m || t.c || t.k || t.r);
  return hasSource ? t : null;
}

export function captureVisitSource() {
  try {
    if (!trackingAllowed()) {
      if (readCookie(COOKIE)) writeCookie("", 0); // forget an earlier one
      return;
    }
    let saved: { f?: RawTouch; l?: RawTouch } = {};
    const raw = readCookie(COOKIE);
    if (raw) {
      try {
        saved = JSON.parse(decodeURIComponent(raw)) || {};
      } catch {}
    }
    const now = currentTouch();
    if (!now && saved.f) return; // internal page view: keep what we have
    const touch = now || { ts: Math.floor(Date.now() / 1000), lp: location.pathname.slice(0, 120) }; // first visit, direct
    const next = { f: saved.f || touch, l: now || saved.l || touch };
    writeCookie(encodeURIComponent(JSON.stringify(next)));
  } catch {
    // never break the page for analytics
  }
}

// ---------------------------------------------------------------- WhatsApp reference

const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L

export function newWhatsAppRef(): string {
  const bytes = new Uint8Array(5);
  crypto.getRandomValues(bytes);
  return "CBC-" + Array.from(bytes, (b) => REF_ALPHABET[b % REF_ALPHABET.length]).join("");
}

const isWhatsAppHost = (h: string) => h === "wa.me" || h === "whatsapp.com" || h.endsWith(".whatsapp.com");

/** Capture-phase click listener: rewrites the WhatsApp link with a ref just before it opens. */
export function handleWhatsAppClick(e: MouseEvent) {
  try {
    if (!trackingAllowed()) return;
    const target = e.target;
    if (!(target instanceof Element)) return;
    const a = target.closest("a");
    if (!a) return;
    const url = new URL(a.getAttribute("href") || "", location.origin);
    if (!isWhatsAppHost(url.hostname.toLowerCase())) return;

    const text = url.searchParams.get("text") || "";
    const existing = /Ref: (CBC-[A-Z2-9]{5})/.exec(text);
    const ref = existing ? existing[1] : newWhatsAppRef();
    if (!existing) {
      url.searchParams.set("text", `${text || "Hi Cross Border Cart!"}\n\n(Ref: ${ref})`);
      a.setAttribute("href", url.toString());
    }

    const body = JSON.stringify({ ref, page: location.pathname.slice(0, 120) });
    const sent = typeof navigator.sendBeacon === "function" && navigator.sendBeacon("/api/wa-lead", new Blob([body], { type: "application/json" }));
    if (!sent) fetch("/api/wa-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).catch(() => {});
  } catch {
    // the link still opens normally
  }
}
