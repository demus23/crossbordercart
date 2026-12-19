// pages/api/admin/buy-for-me/[id].ts
// PATCH { action: "quote", productCostAED, serviceFeeAED, shippingDepositAED, validDays, note, notify }
//       { action: "status", to: "purchased"|"received"|"shipped", note?, shippingNote? }
//       { action: "cancel", note? }
import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";
import { emailCustomerQuote, emailShipped, orderTotal, orderUrl } from "@/lib/buyForMe";

const money = (v: any) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : NaN;
};
const NEXT: Record<string, string> = { paid: "purchased", purchased: "received", received: "shipped" };

const view = (o: any) => {
  const { accessToken, ...rest } = o.toObject();
  return { ...rest, _id: String(o._id), total: o.offer ? orderTotal(o) : null, customerUrl: orderUrl(o) };
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await requireAdmin(req, res);
  if (!session) return;
  const id = String(req.query.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ ok: false, error: "Invalid id" });

  await dbConnect();
  const o: any = await BuyForMeOrder.findById(id);
  if (!o) return res.status(404).json({ ok: false, error: "Not found" });
  if (req.method === "GET") return res.status(200).json({ ok: true, order: view(o) });
  if (req.method !== "PATCH") {
    res.setHeader("Allow", ["GET", "PATCH"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const b = req.body || {};
  const by = String(session?.user?.email || "admin");

  if (b.action === "quote") {
    if (!["requested", "quoted", "expired"].includes(o.status)) {
      return res.status(400).json({ ok: false, error: `Can't re-quote a ${o.status} order.` });
    }
    const productCostAED = money(b.productCostAED);
    const serviceFeeAED = money(b.serviceFeeAED);
    const shippingDepositAED = money(b.shippingDepositAED ?? 0);
    if (!(productCostAED > 0)) return res.status(400).json({ ok: false, error: "Product price must be above 0." });
    if (Number.isNaN(serviceFeeAED) || Number.isNaN(shippingDepositAED)) {
      return res.status(400).json({ ok: false, error: "Fees must be 0 or more." });
    }
    const validDays = Math.min(Math.max(Number(b.validDays) || 3, 1), 30);
    o.offer = {
      productCostAED,
      serviceFeeAED,
      shippingDepositAED,
      note: String(b.note || "").trim().slice(0, 1000) || undefined,
      expiresAt: new Date(Date.now() + validDays * 24 * 3600 * 1000),
      quotedAt: new Date(),
      quotedBy: by,
    };
    o.status = "quoted";
    o.stripeSessionId = null;
    o.totalAED = orderTotal(o);
    o.history.push({ at: new Date(), status: "quoted", by });
    await o.save();
    if (b.notify !== false) await emailCustomerQuote(o);
    return res.status(200).json({ ok: true, order: view(o) });
  }

  if (b.action === "status") {
    const to = String(b.to || "");
    if (NEXT[o.status] !== to) return res.status(400).json({ ok: false, error: `Can't move a ${o.status} order to ${to}.` });
    o.status = to;
    if (to === "shipped") o.shippingNote = String(b.shippingNote || "").trim().slice(0, 300) || undefined;
    o.history.push({ at: new Date(), status: to, by, note: String(b.note || "").slice(0, 300) || undefined });
    await o.save();
    if (to === "shipped") await emailShipped(o);
    return res.status(200).json({ ok: true, order: view(o) });
  }

  if (b.action === "cancel") {
    if (o.status === "shipped") return res.status(400).json({ ok: false, error: "Shipped orders can't be cancelled." });
    const wasPaid = ["paid", "purchased", "received"].includes(o.status);
    o.status = "cancelled";
    o.history.push({
      at: new Date(),
      status: "cancelled",
      by,
      note: [String(b.note || "").slice(0, 300), wasPaid ? "Was paid — refund in Stripe" : ""].filter(Boolean).join(" · ") || undefined,
    });
    await o.save();
    return res.status(200).json({ ok: true, order: view(o), refundNeeded: wasPaid });
  }

  return res.status(400).json({ ok: false, error: "Unknown action" });
}
