// pages/api/admin/quotes/index.ts — list shipping quote requests + status counts
// GET ?status=pending|quoted|accepted|paid|declined|expired|cancelled|all|due  (due = follow-up due now)
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { whatsAppReminderText } from "@/lib/quoteFollowUps";

const OPEN = ["quoted", "accepted"];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  await dbConnect();
  const now = new Date();

  // Quoted offers past their expiry are reported as "expired".
  await ShippingQuoteRequest.updateMany(
    { status: "quoted", "offer.expiresAt": { $lt: now } },
    { $set: { status: "expired" }, $push: { history: { at: now, status: "expired", by: "system" } } }
  );

  // Quotes sent before follow-ups existed: start their schedule (1 day after quoting).
  await ShippingQuoteRequest.updateMany(
    { status: { $in: OPEN }, nextFollowUpAt: { $exists: false }, "offer.quotedAt": { $exists: true } },
    [{ $set: { followUpStage: 0, nextFollowUpAt: { $add: ["$offer.quotedAt", 24 * 3600 * 1000] } } }]
  );

  const dueFilter = { status: { $in: OPEN }, nextFollowUpAt: { $ne: null, $lte: now } };
  const status = String(req.query.status || "all");
  const filter: any = status === "due" ? dueFilter : status && status !== "all" ? { status } : {};
  const sort: any = status === "due" ? { nextFollowUpAt: 1 } : { createdAt: -1 };

  const [rows, grouped, due] = await Promise.all([
    ShippingQuoteRequest.find(filter).sort(sort).limit(300).lean(),
    ShippingQuoteRequest.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
    ShippingQuoteRequest.countDocuments(dueFilter),
  ]);

  const counts: Record<string, number> = { due };
  for (const g of grouped) counts[g._id] = g.n;

  return res.status(200).json({
    ok: true,
    counts,
    quotes: rows.map((q: any) => ({
      ...q,
      _id: String(q._id),
      waReminder: q.phone && q.offer && OPEN.includes(q.status) ? whatsAppReminderText(q) : null,
    })),
  });
}
