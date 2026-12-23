// lib/acquisition.ts — where a customer came from, on the server.
//
// The browser (lib/attributionClient.ts) keeps a first-party cookie "cbc_attr" with the
// first and the latest non-direct visit source: utm_* tags, referring site (host only),
// landing page (path only), and whether an ad click id was present (never the id itself).
// This file reads it, cleans it, and decides the channel. It is stored on CBC records
// (accounts, quotes, Buy For Me orders, business enquiries, invoices) and a few short,
// non-personal labels go to Stripe metadata.
//
// Nothing here is ever sent to GA4 — GA4 has its own copy of the visit source.
// Names, emails, phone numbers and addresses are never part of it.
import type { NextApiRequest } from "next";
import { gaIdsFromRequest } from "@/lib/gaCookies";

export const ATTR_COOKIE = "cbc_attr";

export interface Touch {
  channel: string;
  source?: string;
  medium?: string;
  campaign?: string;
  term?: string;
  content?: string;
  referrer?: string; // host only, e.g. "chatgpt.com"
  landing?: string; // path only, e.g. "/ship-to/kenya"
  clickIds?: string[]; // which ad click ids were present: "gclid" | "fbclid" | "ttclid" | "msclkid"
  at?: Date;
}

export type AcquisitionVia = "web" | "whatsapp_ref" | "manual" | "quote" | "order" | "account";

export interface Acquisition {
  first?: Touch | null;
  last?: Touch | null;
  gaClientId?: string | null;
  gaSessionId?: string | null;
  via: AcquisitionVia;
  whatsappRef?: string | null;
  note?: string | null;
  capturedAt: Date;
}

export const MANUAL_CHANNELS = [
  "WhatsApp",
  "Instagram",
  "TikTok",
  "Facebook",
  "Google search",
  "AI assistant (ChatGPT etc.)",
  "Friend / referral",
  "Returning customer",
  "Business partner",
  "Other",
] as const;

// ---------------------------------------------------------------- cleaning

const CLEAN = /[^\p{L}\p{N} ._\-/+()&:]/gu;
const looksPersonal = (v: string) => /@/.test(v) || /\d[\d\s-]{7,}\d/.test(v); // emails, phone numbers

/** A short label safe to store and to put in Stripe metadata; personal-looking values are dropped. */
export function cleanLabel(v: unknown, max = 100): string | undefined {
  if (v == null) return undefined;
  let s: string;
  try {
    s = decodeURIComponent(String(v));
  } catch {
    s = String(v);
  }
  if (looksPersonal(s)) return undefined; // check BEFORE cleaning, or "a@b.com" would become "ab.com"
  s = s.replace(CLEAN, "").replace(/\s+/g, " ").trim().slice(0, max);
  if (!s || looksPersonal(s)) return undefined;
  return s;
}

const cleanHost = (v: unknown) => {
  const s = String(v || "").toLowerCase().trim();
  const m = /^(?:https?:\/\/)?([a-z0-9.-]+\.[a-z]{2,})(?::\d+)?(?:[/?#].*)?$/.exec(s);
  return m ? m[1].replace(/^www\./, "").slice(0, 100) : undefined;
};

const cleanPath = (v: unknown) => {
  const s = String(v || "");
  if (!s.startsWith("/")) return undefined;
  const p = s.split(/[?#]/)[0].slice(0, 120);
  // Paths that can carry personal tokens (pay links, verify links) are reduced to their section.
  if (/^\/(buy-for-me|verify-email|reset-password|pay|track)\//.test(p)) return "/" + p.split("/")[1];
  return looksPersonal(p) ? undefined : p;
};

const CLICK_IDS = ["gclid", "fbclid", "ttclid", "msclkid"];

// ---------------------------------------------------------------- channel

const AI = ["chatgpt", "openai", "perplexity", "claude.ai", "anthropic", "gemini.google", "bard.google", "copilot", "you.com", "deepseek", "meta.ai", "grok"];
const SEARCH = ["google.", "bing.", "yahoo.", "duckduckgo.", "yandex.", "baidu.", "ecosia.", "brave.com", "search."];
const SOCIAL: Record<string, string> = {
  "facebook.": "Facebook", "fb.": "Facebook", "m.facebook": "Facebook", "l.facebook": "Facebook",
  "instagram.": "Instagram", "l.instagram": "Instagram",
  "tiktok.": "TikTok", "linkedin.": "LinkedIn", "lnkd.in": "LinkedIn",
  "t.co": "X / Twitter", "twitter.": "X / Twitter", "x.com": "X / Twitter",
  "youtube.": "YouTube", "youtu.be": "YouTube", "snapchat.": "Snapchat", "pinterest.": "Pinterest", "reddit.": "Reddit",
};
const WHATSAPP = ["whatsapp", "wa.me", "l.wl.co"];

export function channelOf(t: Omit<Touch, "channel">): string {
  const src = (t.source || "").toLowerCase();
  const med = (t.medium || "").toLowerCase();
  const ref = (t.referrer || "").toLowerCase();
  const hay = `${src} ${ref}`;
  const ids = t.clickIds || [];

  if (AI.some((k) => hay.includes(k))) return "AI assistants";
  if (WHATSAPP.some((k) => hay.includes(k))) return "WhatsApp";
  if (ids.includes("gclid") || (/(cpc|ppc|paid|ads?)$/.test(med) && /google/.test(src))) return "Google Ads";
  if (ids.includes("ttclid") || (/(cpc|ppc|paid)/.test(med) && /tiktok/.test(src))) return "TikTok Ads";
  if (ids.includes("fbclid") && /(cpc|ppc|paid)/.test(med)) return "Meta Ads";
  if (/(cpc|ppc|paid|display|cpm)/.test(med)) return "Paid (other)";
  if (/e-?mail|newsletter/.test(med) || /mail\./.test(ref)) return "Email";
  for (const [k, name] of Object.entries(SOCIAL)) if (hay.includes(k)) return `Social: ${name}`;
  if (ids.includes("fbclid")) return "Social: Facebook";
  if (SEARCH.some((k) => ref.includes(k)) || /organic/.test(med)) return "Organic search";
  if (src || med) return "Campaign (other)";
  if (ref) return "Referral";
  return "Direct";
}

// ---------------------------------------------------------------- reading the cookie

function cleanTouch(raw: any): Touch | null {
  if (!raw || typeof raw !== "object") return null;
  const t: Omit<Touch, "channel"> = {
    source: cleanLabel(raw.s),
    medium: cleanLabel(raw.m),
    campaign: cleanLabel(raw.c),
    term: cleanLabel(raw.t),
    content: cleanLabel(raw.ct),
    referrer: cleanHost(raw.r),
    landing: cleanPath(raw.lp),
    clickIds: Array.isArray(raw.k) ? raw.k.filter((k: unknown) => CLICK_IDS.includes(String(k))) : undefined,
    at: Number.isFinite(Number(raw.ts)) && Number(raw.ts) > 1.6e9 && Number(raw.ts) < Date.now() / 1000 + 86400 ? new Date(Number(raw.ts) * 1000) : undefined,
  };
  for (const k of Object.keys(t) as (keyof typeof t)[]) {
    const v = t[k];
    if (v === undefined || (Array.isArray(v) && !v.length)) delete t[k];
  }
  return { channel: channelOf(t), ...t };
}

/** Parse the raw "cbc_attr" cookie value. Never throws. */
export function parseAttributionCookie(value: string | undefined | null): { first: Touch | null; last: Touch | null } | null {
  if (!value || value.length > 3000) return null;
  try {
    let json = value;
    try {
      json = decodeURIComponent(value);
    } catch {}
    const o = JSON.parse(json);
    const first = cleanTouch(o?.f);
    const last = cleanTouch(o?.l) || first;
    if (!first && !last) return null;
    return { first: first || last, last };
  } catch {
    return null;
  }
}

/** Privacy signals the browser sent with this request. */
export function trackingRefused(req: Pick<NextApiRequest, "headers" | "cookies">) {
  return req.headers?.["sec-gpc"] === "1" || req.cookies?.cbc_consent === "denied";
}

/** Visit source + GA ids from this request (only when the visitor allows it). */
export function acquisitionFromRequest(
  req: Pick<NextApiRequest, "headers" | "cookies">,
  via: AcquisitionVia = "web"
): Acquisition | null {
  if (trackingRefused(req)) return null;
  const parsed = parseAttributionCookie(req.cookies?.[ATTR_COOKIE]);
  const ga = gaIdsFromRequest(req as NextApiRequest);
  if (!parsed && !ga.ga_client_id) return null;
  return {
    first: parsed?.first || null,
    last: parsed?.last || null,
    gaClientId: ga.ga_client_id || null,
    gaSessionId: ga.ga_session_id || null,
    via,
    capturedAt: new Date(),
  };
}

/** An admin's own answer to "how did this customer find us?" (e.g. a WhatsApp-only customer). */
export function manualAcquisition(channel: unknown, note?: unknown): Acquisition | null {
  const c = cleanLabel(channel, 60);
  if (!c) return null;
  const t: Touch = { channel: c, source: "manual" };
  return { first: t, last: t, via: "manual", note: cleanLabel(note, 200) || null, capturedAt: new Date() };
}

/** First record that has a source wins: e.g. invoice's own → quote's → customer account's. */
export function pickAcquisition(...cands: (Acquisition | null | undefined)[]): Acquisition | null {
  return cands.find((a) => a && (a.first || a.last || a.gaClientId)) || null;
}

/**
 * Short, non-personal labels for Stripe metadata (shown in the Stripe dashboard, read back
 * by the webhook). GA ids are included so the GA4 purchase joins the visitor's journey;
 * a session id only when the visit is current (otherwise GA4 can't attach it anyway).
 */
export function acquisitionStripeMeta(a: Acquisition | null | undefined, opts: { includeSession?: boolean } = {}): Record<string, string> {
  if (!a) return {};
  const out: Record<string, string> = {};
  const put = (k: string, v?: string | null) => {
    const s = cleanLabel(v, 100);
    if (s) out[k] = s;
  };
  put("acq_channel", a.first?.channel);
  put("acq_source", a.first?.source || a.first?.referrer);
  put("acq_medium", a.first?.medium);
  put("acq_campaign", a.first?.campaign || a.last?.campaign);
  put("acq_landing", a.first?.landing);
  if (a.last && a.last.channel !== a.first?.channel) put("acq_last_channel", a.last.channel);
  put("acq_via", a.via);
  if (a.whatsappRef) put("acq_wa_ref", a.whatsappRef);
  if (a.gaClientId && /^\d{1,20}\.\d{1,20}$/.test(a.gaClientId)) out.ga_client_id = a.gaClientId;
  if (opts.includeSession && a.gaSessionId && /^\d{6,20}$/.test(a.gaSessionId)) out.ga_session_id = a.gaSessionId;
  return out;
}

/**
 * Stripe metadata for a checkout the CUSTOMER is starting right now: source labels from the
 * stored record (or this visit), GA ids from this live visit (with session) — else the stored
 * client id without a session.
 */
export function customerCheckoutMeta(
  req: Pick<NextApiRequest, "headers" | "cookies">,
  stored?: Acquisition | null
): Record<string, string> {
  const live = acquisitionFromRequest(req, "web");
  const meta = acquisitionStripeMeta(pickAcquisition(stored, live));
  delete meta.ga_client_id;
  delete meta.ga_session_id;
  const ga = live?.gaClientId ? live : stored;
  if (ga?.gaClientId && /^\d{1,20}\.\d{1,20}$/.test(ga.gaClientId)) meta.ga_client_id = ga.gaClientId;
  if (ga === live && live?.gaSessionId && /^\d{6,20}$/.test(live.gaSessionId)) meta.ga_session_id = live.gaSessionId;
  return meta;
}

/** Short label for dashboards: "AI assistants", "Direct", "Not recorded" … */
export const channelLabel = (a: Acquisition | null | undefined) => a?.first?.channel || "Not recorded";
