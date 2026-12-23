// pages/api/buy-for-me/[orderNo]/pay.ts — customer accepts the terms -> Stripe Checkout (100% upfront).
// POST { t: accessToken, agree: true }
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { customerCheckoutMeta } from "@/lib/acquisition";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";
import { isOfferExpired, orderTotal, tokenMatches } from "@/lib/buyForMe";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const { t, agree } = (req.body || {}) as { t?: string; agree?: boolean };
  if (agree !== true) return res.status(400).json({ ok: false, error: "Please accept the Buy For Me terms to continue." });

  await dbConnect();
  const o: any = await BuyForMeOrder.findOne({ orderNo: String(req.query.orderNo || "") });
  if (!o || !tokenMatches(o, t)) return res.status(404).json({ ok: false, error: "Order not found" });

  if (o.status !== "quoted" || !o.offer) {
    return res.status(400).json({ ok: false, error: o.status === "requested" ? "Your quote isn't ready yet." : "This order can't be paid right now." });
  }
  if (isOfferExpired(o)) {
    o.status = "expired";
    o.history.push({ at: new Date(), status: "expired", by: "system" });
    await o.save();
    return res.status(400).json({ ok: false, error: "This quote has expired — prices change quickly. Reply to our email or WhatsApp us for a fresh quote." });
  }

  const total = orderTotal(o);
  if (!(total > 0)) return res.status(400).json({ ok: false, error: "Quote total is invalid. Please contact support." });

  const { stripe, getOrigin, toStripeAmount } = await import("@/lib/stripe");
  const origin = getOrigin(req);
  const back = `${origin}/buy-for-me/${encodeURIComponent(o.orderNo)}?t=${o.accessToken}`;
  const f = o.offer;
  const line = (name: string, amount: number, description?: string) =>
    amount > 0
      ? [{ quantity: 1, price_data: { currency: "aed", product_data: { name, ...(description ? { description } : {}) }, unit_amount: toStripeAmount(amount) } }]
      : [];

  const meta = { purpose: "buy_for_me", buyForMeOrderId: String(o._id), orderNo: o.orderNo, ...customerCheckoutMeta(req, o.acquisition) };
  const cs = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: o.email,
    success_url: `${back}&paid=1`,
    cancel_url: back,
    line_items: [
      ...line(`Product: ${o.description.slice(0, 80)}`, Number(f.productCostAED), `Qty ${o.quantity || 1} · ${o.orderNo}`),
      ...line("CBC Buy For Me service fee", Number(f.serviceFeeAED)),
      ...line(`Shipping deposit to ${o.country}`, Number(f.shippingDepositAED), "Settled after packing and weighing"),
    ],
    metadata: meta,
    payment_intent_data: { metadata: meta },
  });

  o.totalAED = total;
  o.stripeSessionId = cs.id;
  o.history.push({ at: new Date(), status: "quoted", by: o.email, note: "Accepted terms, checkout started" });
  await o.save();

  return res.status(200).json({ ok: true, checkoutUrl: cs.url });
}
