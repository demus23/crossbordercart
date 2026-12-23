// pages/api/admin/reconciliation/index.ts — list Stripe payments with no CBC reference. Admin only.
// GET ?status=open|matched|ignored|all (default open)
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { UnmatchedPayment } from "@/lib/models/UnmatchedPayment";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  await dbConnect();

  const status = String(req.query.status || "open");
  const filter: any =
    status === "all" ? {} : status === "open" ? { status: { $in: ["open", "matching"] } } : { status };

  const [items, grouped] = await Promise.all([
    UnmatchedPayment.find(filter).sort({ paidAt: -1 }).limit(300).lean(),
    UnmatchedPayment.aggregate([
      { $group: { _id: { status: "$status", currency: "$currency" }, n: { $sum: 1 }, amountMinor: { $sum: "$amountMinor" } } },
    ]),
  ]);

  const counts: Record<string, number> = { open: 0, matched: 0, ignored: 0 };
  const openTotals: Record<string, number> = {};
  for (const g of grouped as any[]) {
    const s = g._id.status === "matching" ? "open" : g._id.status;
    counts[s] = (counts[s] || 0) + g.n;
    if (s === "open") openTotals[g._id.currency] = (openTotals[g._id.currency] || 0) + g.amountMinor / 100;
  }

  return res.status(200).json({
    ok: true,
    counts,
    openTotals,
    items: (items as any[]).map((u) => ({
      id: String(u._id),
      status: u.status === "matching" ? "open" : u.status,
      amount: u.amountMinor / 100,
      currency: u.currency,
      paidAt: u.paidAt,
      description: u.description,
      customerName: u.customerName,
      customerEmail: u.customerEmail,
      customerPhone: u.customerPhone,
      paymentIntentId: u.stripePaymentIntentId,
      checkoutSessionId: u.stripeCheckoutSessionId,
      paymentLinkId: u.stripePaymentLinkId,
      livemode: u.livemode,
      refunded: u.refundedMinor ? u.refundedMinor / 100 : null,
      hints: u.hints,
      matchedTo: u.matchedTo,
      ignoreReason: u.ignoreReason,
      note: u.note,
      resolvedBy: u.resolvedBy,
      resolvedAt: u.resolvedAt,
    })),
  });
}
