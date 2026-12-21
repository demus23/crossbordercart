// lib/ga4Server.ts — send GA4 `purchase` events from the server (Measurement Protocol).
//
// • Validates the payload first: Google's live endpoint answers 2xx even for bad data,
//   so invalid events would otherwise disappear silently.
// • Retries only temporary failures (network, timeout, 429, 5xx), with a hard time cap,
//   because it runs inside the Stripe webhook.
// • Returns a result instead of throwing — analytics must never break a payment.
// • Never sends personal data: client_id is GA's own id, or a one-way hash.
//
// Needs GA4_API_SECRET in Vercel (GA4 → Admin → Data streams → web stream →
// Measurement Protocol API secrets). Optional: GA4_VALIDATE=1 also checks each event
// against Google's validation endpoint first (slower; for debugging).
import { createHash } from "crypto";

const MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_ID || "G-3H0471HBRN";
const MAX_ATTEMPTS = 3;
const ATTEMPT_TIMEOUT_MS = 2500;
const TOTAL_DEADLINE_MS = 7000;
const BACKOFF_MS = [250, 750];

export type Ga4SendStatus = "delivered" | "failed" | "skipped" | "invalid";
export interface Ga4SendResult {
  status: Ga4SendStatus;
  attempts: number;
  httpStatus?: number;
  error?: string;
}

export interface Ga4PurchaseEvent {
  transactionId: string;
  value: number;
  currency: string;
  itemName: string;
  clientId: string; // GA client id, or hashedClientId(...)
  sessionId?: string | null;
  /** Original payment time, for a late retry. GA4 accepts at most 72 hours back. */
  timestampMicros?: number | null;
}

export const GA4_BACKDATE_LIMIT_MS = 72 * 3600 * 1000;

export const ga4Configured = () => !!process.env.GA4_API_SECRET;

/** Stable, non-reversible GA-style client id from any key (user id, Stripe customer…). */
export function hashedClientId(key: string): string {
  const h = createHash("sha256").update(key).digest("hex");
  return `${parseInt(h.slice(0, 8), 16)}.${parseInt(h.slice(8, 16), 16)}`;
}

export const isGaClientId = (v: unknown) => /^\d{1,20}\.\d{1,20}$/.test(String(v || ""));
export const isGaSessionId = (v: unknown) => /^\d{6,20}$/.test(String(v || ""));

const LOOKS_LIKE_EMAIL = /@/; // ids and item names must never carry an email

/** Returns a list of problems; empty = valid. Mirrors GA4 Measurement Protocol limits. */
export function validatePurchaseEvent(e: Ga4PurchaseEvent): string[] {
  const errs: string[] = [];
  if (!e.transactionId || typeof e.transactionId !== "string") errs.push("transaction_id missing");
  else if (e.transactionId.length > 100) errs.push("transaction_id longer than 100 characters");
  if (!Number.isFinite(e.value) || e.value <= 0) errs.push("value must be a positive number");
  else if (e.value > 10_000_000) errs.push("value unrealistically large");
  if (!/^[A-Z]{3}$/.test(String(e.currency || ""))) errs.push("currency must be a 3-letter ISO code");
  if (!e.itemName || e.itemName.length > 100) errs.push("item_name missing or longer than 100 characters");
  if (!isGaClientId(e.clientId)) errs.push("client_id is not a GA client id");
  if (e.sessionId != null && e.sessionId !== "" && !isGaSessionId(e.sessionId)) errs.push("session_id is not numeric");
  if (e.timestampMicros != null) {
    const ms = e.timestampMicros / 1000;
    if (!Number.isFinite(ms) || ms > Date.now() + 60_000) errs.push("timestamp is in the future");
    else if (Date.now() - ms > GA4_BACKDATE_LIMIT_MS) errs.push("timestamp older than GA4's 72-hour limit");
  }
  for (const [k, v] of [["transaction_id", e.transactionId], ["item_name", e.itemName]] as const) {
    if (LOOKS_LIKE_EMAIL.test(String(v || ""))) errs.push(`${k} looks like an email address`);
  }
  return errs;
}

export function buildPurchaseBody(e: Ga4PurchaseEvent) {
  const value = Math.round(e.value * 100) / 100;
  return {
    client_id: e.clientId,
    non_personalized_ads: true,
    ...(e.timestampMicros ? { timestamp_micros: Math.round(e.timestampMicros) } : {}),
    events: [
      {
        name: "purchase",
        params: {
          transaction_id: e.transactionId,
          value,
          currency: e.currency,
          items: [{ item_name: e.itemName, price: value, quantity: 1 }],
          engagement_time_msec: 1,
          ...(e.sessionId && isGaSessionId(e.sessionId) ? { session_id: Number(e.sessionId) } : {}),
        },
      },
    ],
  };
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const retryable = (status: number) => status === 429 || status >= 500;

async function post(url: string, body: string, timeoutMs: number) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { method: "POST", body, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

/** Sends one purchase. Never throws. */
export async function sendGa4Purchase(e: Ga4PurchaseEvent): Promise<Ga4SendResult> {
  const secret = process.env.GA4_API_SECRET;
  if (!secret) return { status: "skipped", attempts: 0, error: "GA4_API_SECRET not set" };

  const problems = validatePurchaseEvent(e);
  if (problems.length) {
    console.error("[ga4] invalid purchase payload", e.transactionId, problems);
    return { status: "invalid", attempts: 0, error: problems.join("; ") };
  }

  const body = JSON.stringify(buildPurchaseBody(e));
  const qs = `measurement_id=${encodeURIComponent(MEASUREMENT_ID)}&api_secret=${encodeURIComponent(secret)}`;
  const started = Date.now();

  // Optional: Google's validation endpoint (debug only — it never records data).
  if (process.env.GA4_VALIDATE === "1") {
    try {
      const r = await post(`https://www.google-analytics.com/debug/mp/collect?${qs}`, body, ATTEMPT_TIMEOUT_MS);
      const d: any = await r.json().catch(() => ({}));
      const msgs = Array.isArray(d?.validationMessages) ? d.validationMessages : [];
      if (msgs.length) {
        const err = msgs.map((m: any) => m?.description || m?.validationCode).join("; ");
        console.error("[ga4] Google rejected payload", e.transactionId, err);
        return { status: "invalid", attempts: 0, error: `Google validation: ${err}` };
      }
    } catch (err) {
      console.warn("[ga4] validation endpoint unreachable — sending anyway", (err as Error).message);
    }
  }

  let attempts = 0;
  let last: Ga4SendResult = { status: "failed", attempts: 0 };
  while (attempts < MAX_ATTEMPTS) {
    const remaining = TOTAL_DEADLINE_MS - (Date.now() - started);
    if (remaining <= 200) break;
    attempts++;
    try {
      const r = await post(`https://www.google-analytics.com/mp/collect?${qs}`, body, Math.min(ATTEMPT_TIMEOUT_MS, remaining));
      if (r.ok) return { status: "delivered", attempts, httpStatus: r.status };
      last = { status: "failed", attempts, httpStatus: r.status, error: `HTTP ${r.status}` };
      console.warn("[ga4] purchase not accepted", { tx: e.transactionId, attempt: attempts, status: r.status });
      if (!retryable(r.status)) break;
    } catch (err) {
      const msg = (err as Error)?.name === "AbortError" ? "timeout" : (err as Error)?.message || "network error";
      last = { status: "failed", attempts, error: msg };
      console.warn("[ga4] purchase request failed", { tx: e.transactionId, attempt: attempts, error: msg });
    }
    const wait = BACKOFF_MS[attempts - 1];
    if (attempts < MAX_ATTEMPTS && wait && Date.now() - started + wait < TOTAL_DEADLINE_MS) await sleep(wait);
  }
  return { ...last, attempts };
}
