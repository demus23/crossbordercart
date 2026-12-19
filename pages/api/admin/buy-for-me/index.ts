// pages/api/admin/buy-for-me/index.ts — list Buy For Me orders + status counts
// GET ?status=requested|quoted|paid|purchased|received|shipped|cancelled|expired|all
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";
import { orderTotal, orderUrl } from "@/lib/buyForMe";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  await dbConnect();
  const now = new Date();
  await BuyForMeOrder.updateMany(
    { status: "quoted", "offer.expiresAt": { $lt: now } },
    { $set: { status: "expired" }, $push: { history: { at: now, status: "expired", by: "system" } } }
  );

  const status = String(req.query.status || "all");
  const filter: any = status !== "all" ? { status } : {};
  const [rows, grouped] = await Promise.all([
    BuyForMeOrder.find(filter).sort({ createdAt: -1 }).limit(300).lean(),
    BuyForMeOrder.aggregate([{ $group: { _id: "$status", n: { $sum: 1 } } }]),
  ]);
  const counts: Record<string, number> = {};
  for (const g of grouped) counts[g._id] = g.n;

  return res.status(200).json({
    ok: true,
    counts,
    orders: rows.map((o: any) => {
      const { accessToken, ...rest } = o;
      return { ...rest, _id: String(o._id), total: o.offer ? orderTotal(o) : null, customerUrl: orderUrl(o) };
    }),
  });
}
