// pages/api/admin/ga4-backfill.ts — resend purchases that never reached GA4
// (e.g. paid before GA4_API_SECRET was set). Admin only.
// POST { since?: "YYYY-MM-DD" }  (default 2026-12-11, when purchase tracking went live)
// Note: GA4 records resent purchases on the day they're sent, not the original payment
// date — the Measurement Protocol only accepts back-dating by up to 72 hours.
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { Activity } from "@/lib/models/Activity";
import { ga4Configured, sendGa4Purchase } from "@/lib/ga4Server";

const itemFor = (id: string) =>
  id.startsWith("quote-") ? "Shipping quote" : id.startsWith("bfm-") ? "Buy For Me" : id.startsWith("stripe-") ? "Stripe payment" : "Shipment";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  if (!ga4Configured()) {
    return res.status(400).json({ ok: false, error: "GA4_API_SECRET isn't set in Vercel yet. Add it, redeploy, then try again." });
  }

  const sinceRaw = String((req.body || {}).since || "2026-12-11");
  const since = new Date(`${sinceRaw}T00:00:00+04:00`);
  if (Number.isNaN(since.getTime())) return res.status(400).json({ ok: false, error: "Invalid date" });

  await dbConnect();
  const pending: any[] = await Activity.find({
    action: "ga4.purchase.sent",
    entity: "payment",
    createdAt: { $gte: since },
    "details.delivered": { $ne: true },
  })
    .sort({ createdAt: 1 })
    .limit(500)
    .lean();

  let sent = 0, failed = 0, skipped = 0;
  for (const a of pending) {
    const d = a.details || {};
    const value = Number(d.amountMinor || 0) / 100;
    if (!a.entityId || !(value > 0)) { skipped++; continue; }
    const ok = await sendGa4Purchase({
      transactionId: a.entityId,
      value,
      currency: String(d.currency || "aed").toUpperCase(),
      itemName: d.itemName || itemFor(a.entityId),
      gaClientId: d.gaClientId,
      gaSessionId: null, // the original session has ended; GA4 won't attach late events to it
      clientKey: d.clientKey || undefined,
    });
    if (ok) {
      sent++;
      await Activity.updateOne({ _id: a._id }, { $set: { "details.delivered": true, "details.backfilledAt": new Date() } });
    } else failed++;
  }

  return res.status(200).json({ ok: true, found: pending.length, sent, failed, skipped });
}
