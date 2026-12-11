// lib/ga4Server.ts — send GA4 events from the server (Measurement Protocol).
// Used by the Stripe webhook to record `purchase` for every paid shipment/quote,
// whichever payment page the customer used. Needs GA4_API_SECRET in Vercel:
// GA4 → Admin → Data streams → (web stream) → Measurement Protocol API secrets → Create.
// Without it, this is a silent no-op. Never throws: analytics must not break payments.
import { createHash } from "crypto";

const MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_ID || "G-3H0471HBRN";

export async function sendGa4Purchase(opts: {
  transactionId: string; // invoiceNo or quote id — GA4 dedupes purchases on this
  value: number;
  currency: string;
  itemName: string;
  clientKey?: string; // e.g. userId or Stripe customer id; hashed before sending
}) {
  const secret = process.env.GA4_API_SECRET;
  if (!secret || !opts.transactionId || !(opts.value > 0)) return;

  // GA4 needs a client_id. A stable hash keeps one customer's purchases together
  // without sending any personal data to Google.
  const h = createHash("sha256").update(opts.clientKey || opts.transactionId).digest("hex");
  const clientId = `${parseInt(h.slice(0, 8), 16)}.${parseInt(h.slice(8, 16), 16)}`;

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
          items: [{ item_name: opts.itemName, price: opts.value, quantity: 1 }],
          engagement_time_msec: 1,
        },
      },
    ],
  };

  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 3000);
    await fetch(
      `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(MEASUREMENT_ID)}&api_secret=${encodeURIComponent(secret)}`,
      { method: "POST", body: JSON.stringify(body), signal: ctrl.signal }
    );
    clearTimeout(t);
  } catch (e) {
    console.warn("[ga4] purchase event failed:", (e as Error).message);
  }
}
