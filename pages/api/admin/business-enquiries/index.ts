// pages/api/admin/business-enquiries/index.ts — list B2B enquiries + status counts
// GET ?status=new|contacted|proposal_sent|won|lost|all
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { BusinessEnquiry } from "@/lib/models/BusinessEnquiry";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  await dbConnect();
  const status = String(req.query.status || "all");
  const filter: any = status !== "all" ? { status } : {};
  const [rows, grouped] = await Promise.all([
    BusinessEnquiry.find(filter).sort({ createdAt: -1 }).limit(300).lean(),
    BusinessEnquiry.aggregate([{ $group: { _id: "$status", n: { $sum: 1 }, value: { $sum: { $ifNull: ["$monthlyValueAED", 0] } } } }]),
  ]);
  const counts: Record<string, number> = {};
  const values: Record<string, number> = {};
  for (const g of grouped) {
    counts[g._id] = g.n;
    values[g._id] = g.value;
  }
  return res.status(200).json({ ok: true, counts, values, enquiries: rows.map((e: any) => ({ ...e, _id: String(e._id) })) });
}
