// pages/api/quotes/[id]/accept.ts — customer accepts a quote -> Stripe Checkout URL
// POST { insurance?: boolean }
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import mongoose from "mongoose";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import dbConnect from "@/lib/dbConnect";
import { customerCheckoutMeta } from "@/lib/acquisition";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { isExpired, quoteTotal } from "@/lib/quotes";
import { countryName } from "@/lib/countries";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const session: any = await getServerSession(req, res, authOptions as any);
  if (!session?.user?.id) return res.status(401).json({ ok: false, error: "Please log in to accept this quote." });

  const id = String(req.query.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ ok: false, error: "Invalid quote" });

  await dbConnect();
  const q: any = await ShippingQuoteRequest.findById(id);
  if (!q) return res.status(404).json({ ok: false, error: "Quote not found" });

  const email = String(session.user.email || "").toLowerCase();
  const owns = (q.userId && String(q.userId) === String(session.user.id)) || (!!email && q.email === email);
  if (!owns) return res.status(403).json({ ok: false, error: "Forbidden" });

  if (q.status === "paid") return res.status(400).json({ ok: false, error: "This quote is already paid." });
  if (!["quoted", "accepted"].includes(q.status) || !q.offer) {
    return res.status(400).json({ ok: false, error: "This quote isn't ready for payment yet." });
  }
  if (isExpired(q) || new Date(q.offer.expiresAt).getTime() < Date.now()) {
    if (q.status === "quoted") {
      q.status = "expired";
      q.history.push({ at: new Date(), status: "expired", by: "system" });
      await q.save();
    }
    return res.status(400).json({ ok: false, error: "This quote has expired. Please request a new one." });
  }

  const insurance = !!req.body?.insurance && !!q.offer.insuranceAvailable;
  const total = quoteTotal(q, insurance);
  if (!(total > 0)) return res.status(400).json({ ok: false, error: "Quote total is invalid. Please contact support." });

  const { stripe, getOrigin, toStripeAmount } = await import("@/lib/stripe");
  const origin = getOrigin(req);

  const cs = await stripe.checkout.sessions.create({
    mode: "payment",
    customer_email: q.email,
    success_url: `${origin}/dashboard/quotes?paid=${id}&session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/dashboard/quotes`,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "aed",
          product_data: {
            name: `Shipping to ${countryName(q.destinationCountry)} — ${q.offer.courier}`,
            description: `Quote ${q.quoteNo} · ${q.weightKg} kg${insurance ? " · insured" : ""}`,
          },
          unit_amount: toStripeAmount(total),
        },
      },
    ],
    metadata: {
      purpose: "shipping_quote",
      quoteRequestId: id,
      quoteNo: q.quoteNo,
      userId: String(session.user.id),
      ...customerCheckoutMeta(req, q.acquisition), // visit source + GA ids (credits the sale in GA4)
    },
    payment_intent_data: {
      metadata: { purpose: "shipping_quote", quoteRequestId: id, quoteNo: q.quoteNo },
    },
  });

  q.status = "accepted";
  q.insuranceSelected = insurance;
  q.totalAED = total;
  q.stripeSessionId = cs.id;
  q.checkoutUrl = cs.url;
  if (!q.userId) q.userId = new mongoose.Types.ObjectId(String(session.user.id));
  q.history.push({ at: new Date(), status: "accepted", by: email, note: insurance ? "with insurance" : undefined });
  await q.save();

  return res.status(200).json({ ok: true, checkoutUrl: cs.url });
}
