// pages/api/admin/quotes/index.ts — list shipping quote requests + status counts
// GET ?status=pending|quoted|accepted|paid|declined|expired|cancelled|all
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";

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

  const status = String(req.query.status || "all");
  const filter: any = status && status !== "all" ? { status } : {};

  const [rows, grouped] = await Promise.all([
    ShippingQuoteRequest.find(filter).sort({ createdAt: -1 }).limit(300).lean(),
    ShippingQuoteRequest.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);

  const counts: Record<string, number> = {};
  for (const g of grouped) counts[g._id] = g.n;

  return res.status(200).json({
    ok: true,
    counts,
    quotes: rows.map((q: any) => ({ ...q, _id: String(q._id) })),
  });
}
