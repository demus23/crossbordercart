// pages/api/admin/ga4-backfill.ts — retry purchases that didn't reach GA4. Admin only.
//
// GET  → report only, changes nothing: what is waiting, what can still be sent, what is too old.
// POST → retries ONLY purchases paid within GA4's 72-hour back-dating window, dated to the
//        real payment time. Older ones are never resent here (that's the historical
//        reconciliation report, Phase 4). Each transaction can only ever be delivered once.
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { Activity } from "@/lib/models/Activity";
import { Ga4Purchase } from "@/lib/models/Ga4Purchase";
import { ga4Configured } from "@/lib/ga4Server";
import { retryGa4Purchase, withinBackdateWindow } from "@/lib/ga4Purchases";

const RETRYABLE = ["pending", "failed", "skipped"];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "GET" && req.method !== "POST") {
    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  await dbConnect();
  const waiting: any[] = await Ga4Purchase.find({ status: { $in: RETRYABLE } })
    .select("transactionId status value currency paidAt createdAt lastError attempts")
    .sort({ createdAt: 1 })
    .limit(500)
    .lean();
  const sendable = waiting.filter((r) => withinBackdateWindow(r));
  const tooOld = waiting.filter((r) => !withinBackdateWindow(r));
  const invalid = await Ga4Purchase.countDocuments({ status: "invalid" });
  // Purchases logged as undelivered before the ledger existed — reported, never auto-sent.
  const legacyUndelivered = await Activity.countDocuments({
    action: "ga4.purchase.sent",
    entity: "payment",
    "details.delivered": { $ne: true },
  });

  const report = {
    configured: ga4Configured(),
    canSendNow: sendable.length,
    tooOldForGa4: tooOld.length,
    invalid,
    legacyUndelivered,
    items: waiting.map((r) => ({
      transactionId: r.transactionId,
      status: r.status,
      value: r.value,
      currency: r.currency,
      paidAt: r.paidAt || r.createdAt,
      attempts: r.attempts,
      lastError: r.lastError,
      sendable: withinBackdateWindow(r),
    })),
  };

  if (req.method === "GET") return res.status(200).json({ ok: true, ...report });

  if (!ga4Configured()) {
    return res.status(400).json({ ok: false, error: "GA4_API_SECRET isn't set in Vercel yet. Add it, redeploy, then try again." });
  }
  const results: Record<string, number> = {};
  for (const r of sendable) {
    const outcome = await retryGa4Purchase(r.transactionId);
    results[outcome] = (results[outcome] || 0) + 1;
  }
  return res.status(200).json({
    ok: true,
    tried: sendable.length,
    delivered: results.delivered || 0,
    failed: (results.failed || 0) + (results.error || 0),
    invalid: results.invalid || 0,
    alreadyHandled: results["already-handled"] || 0,
    tooOldForGa4: tooOld.length + (results["too-old"] || 0),
    legacyUndelivered,
  });
}
