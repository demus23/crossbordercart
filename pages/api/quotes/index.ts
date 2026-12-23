// pages/api/quotes/index.ts
// POST — create a manual shipping quote request (guests allowed; linked to the
//        account when logged in, or later when they log in with the same email)
// GET  — logged-in customer's quote requests
import type { NextApiRequest, NextApiResponse } from "next";
import { acquisitionFromRequest } from "@/lib/acquisition";
import { getServerSession } from "next-auth/next";
import mongoose from "mongoose";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import dbConnect from "@/lib/dbConnect";
import UserModel from "@/lib/models/User";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { COUNTRY_CODES } from "@/lib/countries";
import {
  emailAdminNewRequest,
  emailCustomerReceived,
  generateQuoteNo,
  getAutoRate,
  toCustomerQuote,
} from "@/lib/quotes";
import { markQuotePaid } from "@/lib/quotePayments";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const num = (v: any) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const str = (v: any, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await getServerSession(req, res, authOptions as any);
  await dbConnect();

  if (req.method === "GET") {
    if (!session?.user?.id) return res.status(401).json({ ok: false, error: "Unauthorized" });

    const email = String(session.user.email || "").toLowerCase();
    const or: any[] = [{ userId: new mongoose.Types.ObjectId(String(session.user.id)) }];
    if (email) or.push({ email });

    const quotes: any[] = await ShippingQuoteRequest.find({ $or: or })
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();

    // Fallback for a missed/delayed webhook: confirm any checkout that's in flight.
    const inFlight = quotes.filter((q) => q.status === "accepted" && q.stripeSessionId);
    if (inFlight.length) {
      try {
        const { stripe } = await import("@/lib/stripe");
        for (const q of inFlight) {
          const cs = await stripe.checkout.sessions.retrieve(q.stripeSessionId);
          if (cs.payment_status === "paid") {
            const updated: any = await markQuotePaid(String(q._id), cs.id);
            if (updated) Object.assign(q, updated);
            else q.status = "paid";
          }
        }
      } catch (e) {
        console.error("[quotes] checkout verify failed", e);
      }
    }

    return res.status(200).json({ ok: true, quotes: quotes.map(toCustomerQuote) });
  }

  if (req.method === "POST") {
    const b = req.body || {};
    const destinationCountry = str(b.destinationCountry, 2).toUpperCase();
    const weightKg = num(b.weightKg);

    let name = str(b.name, 120);
    let email = str(b.email, 200).toLowerCase();
    let phone = str(b.phone, 40);
    let suiteId: string | null = null;
    let userId: mongoose.Types.ObjectId | null = null;

    if (session?.user?.id) {
      userId = new mongoose.Types.ObjectId(String(session.user.id));
      const user: any = await UserModel.findById(userId).select("name email phone suiteId").lean();
      name = name || user?.name || session.user.name || "";
      email = String(user?.email || session.user.email || email).toLowerCase();
      phone = phone || user?.phone || "";
      suiteId = user?.suiteId || null;
    }

    if (!(COUNTRY_CODES as readonly string[]).includes(destinationCountry)) {
      return res.status(400).json({ ok: false, error: "Please choose a destination country." });
    }
    if (!weightKg || weightKg > 300) {
      return res.status(400).json({ ok: false, error: "Please enter a package weight between 0.1 and 300 kg." });
    }
    if (!name) return res.status(400).json({ ok: false, error: "Please enter your name." });

    // We must be able to reply: email or WhatsApp (at least one), never neither.
    const phoneDigits = phone.replace(/\D/g, "");
    const phoneOk = phoneDigits.length >= 8 && phoneDigits.length <= 15;
    if (email && !EMAIL_RE.test(email)) {
      return res.status(400).json({ ok: false, error: "Please enter a valid email address." });
    }
    if (phone && !phoneOk) {
      return res.status(400).json({ ok: false, error: "Please enter your WhatsApp number with country code, e.g. +971 50 123 4567." });
    }
    if (!email && !phoneOk) {
      return res.status(400).json({ ok: false, error: "Please give us your email or WhatsApp number so we can send your quote." });
    }

    // Destinations with an automatic rate don't need a manual quote.
    const auto = await getAutoRate(destinationCountry, weightKg);
    if (auto && !b.force) {
      return res.status(409).json({
        ok: false,
        code: "AUTO_RATE_AVAILABLE",
        error: "This destination has an instant rate.",
        breakdown: { total: auto.totalAED },
      });
    }

    // Light abuse guard: max 5 open requests per email in 24h.
    const recent = await ShippingQuoteRequest.countDocuments({
      ...(email ? { email } : { phone }),
      status: "pending",
      createdAt: { $gte: new Date(Date.now() - 24 * 3600 * 1000) },
    });
    if (recent >= 5) {
      return res.status(429).json({
        ok: false,
        error: "You already have several open requests. Our team will reply shortly.",
      });
    }

    const L = num(b.L), W = num(b.W), H = num(b.H);
    const dimsGiven = [L, W, H].filter(Boolean).length;
    if (dimsGiven > 0 && dimsGiven < 3) {
      return res.status(400).json({ ok: false, error: "Please enter length, width and height — or leave all three empty." });
    }
    const packageCount = Math.round(Number(b.packageCount ?? 1));
    if (!Number.isFinite(packageCount) || packageCount < 1 || packageCount > 50) {
      return res.status(400).json({ ok: false, error: "Number of packages must be between 1 and 50." });
    }
    const speed = ["economy", "standard", "express"].includes(b.preferredSpeed) ? b.preferredSpeed : null;
    let quoteNo = generateQuoteNo();
    for (let i = 0; i < 3 && (await ShippingQuoteRequest.exists({ quoteNo })); i++) {
      quoteNo = generateQuoteNo();
    }

    const quote = await ShippingQuoteRequest.create({
      quoteNo,
      userId,
      name,
      email,
      phone: phone || undefined,
      suiteId,
      originCountry: "AE",
      destinationCountry,
      destinationCity: str(b.destinationCity, 120) || undefined,
      destinationPostalCode: str(b.destinationPostalCode, 20) || undefined,
      packageCount,
      preferredSpeed: speed,
      weightKg,
      dims: L && W && H ? { L, W, H } : undefined,
      contents: str(b.contents, 300) || undefined,
      declaredValueAED: num(b.declaredValueAED),
      customerNote: str(b.customerNote, 1000) || undefined,
      status: "pending",
      history: [{ at: new Date(), status: "pending", by: email }],
      acquisition: acquisitionFromRequest(req, "web"),
    });

    await Promise.all([emailAdminNewRequest(quote), emailCustomerReceived(quote)]);

    return res.status(201).json({ ok: true, quote: toCustomerQuote(quote.toObject()), loggedIn: !!userId });
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ ok: false, error: "Method not allowed" });
}
