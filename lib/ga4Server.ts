// lib/ga4Server.ts — send GA4 events from the server (Measurement Protocol).
// Used by the Stripe webhook to record `purchase` for every paid shipment/quote,
// whichever payment page the customer used. Needs GA4_API_SECRET in Vercel:
// GA4 → Admin → Data streams → (web stream) → Measurement Protocol API secrets → Create.
// Returns true only when the event was actually sent and Google accepted the request.
// Never throws: analytics must not break payments.
import { createHash } from "crypto";

const MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_ID || "G-3H0471HBRN";

export function ga4Configured() {
  return !!process.env.GA4_API_SECRET;
}

export async function sendGa4Purchase(opts: {
  transactionId: string; // invoiceNo, quote-<id>, bfm-<id> or stripe-<pi> — GA4 dedupes on this
  value: number;
  currency: string;
  itemName: string;
  gaClientId?: string | null; // visitor's real GA client id (from the _ga cookie at checkout)
  gaSessionId?: string | null; // visitor's GA session id — credits the sale to the right source
  clientKey?: string; // fallback when no gaClientId: userId / email / Stripe customer, hashed
}): Promise<boolean> {
  const secret = process.env.GA4_API_SECRET;
  if (!secret || !opts.transactionId || !(opts.value > 0)) return false;

  // Real GA client id if we captured it; otherwise a stable hash (no personal data sent).
  let clientId = /^\d+\.\d+$/.test(String(opts.gaClientId || "")) ? String(opts.gaClientId) : "";
  if (!clientId) {
    const h = createHash("sha256").update(opts.clientKey || opts.transactionId).digest("hex");
    clientId = `${parseInt(h.slice(0, 8), 16)}.${parseInt(h.slice(8, 16), 16)}`;
  }
  const sessionId = /^\d+$/.test(String(opts.gaSessionId || "")) ? Number(opts.gaSessionId) : undefined;

  const body = {
    client_id: clientId,
    non_personalized_ads: true,
    events: [
      {
        name: "purchase",
        params: {
          transaction_id: opts.transactionId,
          value: Math.round(opts.value * 100) / 100,
          currency: (opts.currency || "AED").toUpperCase(),
          items: [{ item_name: opts.itemName, price: Math.round(opts.value * 100) / 100, quantity: 1 }],
          engagement_time_msec: 1,
          ...(sessionId ? { session_id: sessionId } : {}),
        },
      },
    ],
  };

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(
      `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(MEASUREMENT_ID)}&api_secret=${encodeURIComponent(secret)}`,
      { method: "POST", body: JSON.stringify(body), signal: ctrl.signal }
    );
    clearTimeout(t);
    if (!r.ok) console.warn("[ga4] purchase not accepted:", r.status, opts.transactionId);
    return r.ok;
  } catch (e) {
    console.warn("[ga4] purchase event failed:", (e as Error).message);
    return false;
  }
}
