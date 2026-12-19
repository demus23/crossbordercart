// pages/api/buy-for-me/[orderNo]/index.ts — customer view of one Buy For Me order.
// GET ?t=<accessToken>
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";
import { toCustomerOrder, tokenMatches } from "@/lib/buyForMe";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  res.setHeader("Cache-Control", "no-store");
  await dbConnect();
  const o: any = await BuyForMeOrder.findOne({ orderNo: String(req.query.orderNo || "") }).lean();
  if (!o || !tokenMatches(o, req.query.t)) return res.status(404).json({ ok: false, error: "Order not found" });
  return res.status(200).json({ ok: true, order: toCustomerOrder(o) });
}
