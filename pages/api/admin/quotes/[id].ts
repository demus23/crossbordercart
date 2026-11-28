// pages/api/admin/quotes/[id].ts
// GET   — one quote request
// PATCH — { action: "quote", courier, service, shippingPriceAED, handlingFeeAED,
//           insuranceAvailable, insuranceFeeAED, estimatedDelivery, validDays, adminNote }
//         { action: "cancel", note? }
//         { action: "link_shipment", shipmentId }
import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { emailCustomerQuoted } from "@/lib/quotes";

const money = (v: any) => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : NaN;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await requireAdmin(req, res);
  if (!session) return;

  const id = String(req.query.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ ok: false, error: "Invalid id" });

  await dbConnect();
  const q: any = await ShippingQuoteRequest.findById(id);
  if (!q) return res.status(404).json({ ok: false, error: "Not found" });

  if (req.method === "GET") return res.status(200).json({ ok: true, quote: q.toObject() });

  if (req.method !== "PATCH") {
    res.setHeader("Allow", ["GET", "PATCH"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const b = req.body || {};
  const by = String(session?.user?.email || "admin");

  if (b.action === "quote") {
    if (["paid", "cancelled"].includes(q.status)) {
      return res.status(400).json({ ok: false, error: `Can't quote a ${q.status} request.` });
    }
    if (q.shipmentId) {
      return res.status(400).json({ ok: false, error: "This quote is already linked to a shipment." });
    }
    const courier = String(b.courier || "").trim();
    const shippingPriceAED = money(b.shippingPriceAED);
    const handlingFeeAED = money(b.handlingFeeAED ?? 0);
    const insuranceAvailable = !!b.insuranceAvailable;
    const insuranceFeeAED = insuranceAvailable ? money(b.insuranceFeeAED ?? 0) : 0;
    const validDays = Math.min(Math.max(Number(b.validDays) || 7, 1), 60);

    if (!courier) return res.status(400).json({ ok: false, error: "Courier is required." });
    if (!(shippingPriceAED > 0)) return res.status(400).json({ ok: false, error: "Shipping price must be above 0." });
    if (Number.isNaN(handlingFeeAED) || Number.isNaN(insuranceFeeAED)) {
      return res.status(400).json({ ok: false, error: "Fees must be 0 or more." });
    }

    q.offer = {
      courier,
      service: String(b.service || "").trim() || undefined,
      shippingPriceAED,
      handlingFeeAED,
      insuranceAvailable,
      insuranceFeeAED,
      estimatedDelivery: String(b.estimatedDelivery || "").trim() || undefined,
      expiresAt: new Date(Date.now() + validDays * 24 * 3600 * 1000),
      adminNote: String(b.adminNote || "").trim().slice(0, 1000) || undefined,
      quotedAt: new Date(),
      quotedBy: by,
    };
    q.status = "quoted";
    q.stripeSessionId = null; // any earlier checkout is for an old price
    q.checkoutUrl = null;
    q.totalAED = undefined;
    q.history.push({ at: new Date(), status: "quoted", by });
    await q.save();

    if (b.notify !== false) await emailCustomerQuoted(q);
    return res.status(200).json({ ok: true, quote: q.toObject() });
  }

  if (b.action === "cancel") {
    if (q.status === "paid") return res.status(400).json({ ok: false, error: "Paid quotes can't be cancelled here — refund in Stripe first." });
    q.status = "cancelled";
    q.history.push({ at: new Date(), status: "cancelled", by, note: String(b.note || "").slice(0, 300) || undefined });
    await q.save();
    return res.status(200).json({ ok: true, quote: q.toObject() });
  }

  if (b.action === "link_shipment") {
    const sid = String(b.shipmentId || "");
    if (!mongoose.Types.ObjectId.isValid(sid)) return res.status(400).json({ ok: false, error: "Invalid shipment id" });
    q.shipmentId = new mongoose.Types.ObjectId(sid);
    await q.save();
    return res.status(200).json({ ok: true, quote: q.toObject() });
  }

  return res.status(400).json({ ok: false, error: "Unknown action" });
}
