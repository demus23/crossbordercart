// pages/api/admin/packages/[id]/bill.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import dbConnect from "@/lib/dbConnect";
import mongoose, { Types } from "mongoose";
import { Payment } from "@/lib/models/Payment";
import { stripe } from "@/lib/stripe";
import { Activity } from "@/lib/models/Activity";
import { acquisitionStripeMeta } from "@/lib/acquisition";
import { notifyPaymentLink } from "@/lib/paymentLinkNotify";
import { UnknownWhatsAppRef, acquisitionForNewInvoice, markWhatsAppRefUsed } from "@/lib/acquisitionStore";

type AdminSession = { user?: { id?: string; role?: string; email?: string } } | null;

const isAdmin = (s: any) => s?.user?.role === "admin" || s?.user?.role === "superadmin";
const isObjectId = (id: string) => Types.ObjectId.isValid(id);

function baseUrlFromReq(req: NextApiRequest) {
  const env = process.env.NEXT_PUBLIC_APP_URL || process.env.APP_URL || process.env.NEXTAUTH_URL;
  if (env) return env.replace(/\/$/, "");
  const proto = (req.headers["x-forwarded-proto"] as string) || "http";
  const host = req.headers.host || "localhost:3000";
  return `${proto}://${host}`;
}

function todayBase() {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `INV-${yyyy}${mm}${dd}`;
}

async function nextInvoiceNo(db: mongoose.mongo.Db): Promise<string> {
  const base = todayBase();
  const start = `${base}-0000`, end = `${base}-9999`;
  const doc = await db
    .collection<{ invoiceNo: string }>("payments")
    .find({ invoiceNo: { $gte: start, $lte: end } }, { projection: { invoiceNo: 1 } })
    .sort({ invoiceNo: -1 })
    .limit(1)
    .next();

  const last = doc?.invoiceNo?.match(/-(\d{4})$/)?.[1];
  const n = last ? parseInt(last, 10) + 1 : 1;
  return `${base}-${String(n).padStart(4, "0")}`;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = (await getServerSession(req, res, authOptions as any)) as AdminSession;
  if (!session || !isAdmin(session)) return res.status(403).json({ ok: false, error: "Forbidden" });
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: `Method ${req.method} Not Allowed` });
  }

  const id = String(req.query.id || "");
  if (!isObjectId(id)) return res.status(400).json({ ok: false, error: "Invalid id" });

  const { amount, currency = "AED", description = "Shipment charge", whatsappRef, acquisitionChannel, acquisitionNote, email: bodyEmail } = (req.body as any) || {};
  const amt = Number(amount);
  if (!Number.isFinite(amt) || amt <= 0) return res.status(400).json({ ok: false, error: "Amount must be > 0" });

  try {
    await dbConnect();
    const db = mongoose.connection.db!;
    const _id = new Types.ObjectId(id);

    // Load the package (we use raw collection to avoid model-path issues)
    const pkg = await db.collection("packages").findOne<{ user?: any; userEmail?: string; suiteId?: string }>(
      { _id },
      { projection: { user: 1, userEmail: 1, suiteId: 1 } }
    );
    if (!pkg) return res.status(404).json({ ok: false, error: "Package not found" });

    // Resolve user id/email
    let userId: Types.ObjectId | undefined;
    let email: string | undefined;

    if (pkg.user && Types.ObjectId.isValid(String(pkg.user))) {
      userId = new Types.ObjectId(String(pkg.user));
      const u = await db.collection("users").findOne<{ email?: string }>({ _id: userId }, { projection: { email: 1 } });
      email = u?.email || pkg.userEmail;
    } else if (pkg.userEmail) {
      email = String(pkg.userEmail);
      const u = await db.collection("users").findOne<{ _id: Types.ObjectId }>({ email });
      if (u?._id) userId = u._id;
    }

    // Package without a linked customer: use the email the admin entered.
    if (!userId && !email && typeof bodyEmail === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(bodyEmail.trim())) {
      email = bodyEmail.trim().toLowerCase();
      const u = await db.collection("users").findOne<{ _id: Types.ObjectId }>({ email });
      if (u?._id) userId = u._id;
    }

    // If still no user, create a shell user by email (optional)
    if (!userId && email) {
      const ins = await db.collection("users").insertOne({
        email,
        name: email.split("@")[0],
        emailVerified: null,
        createdAt: new Date(),
      } as any);
      userId = ins.insertedId as Types.ObjectId;
    }

    if (!userId) return res.status(400).json({ ok: false, error: "Could not resolve user for this package" });

    // Where this customer came from (WhatsApp ref / admin's choice / quote / account).
    let acquisition = null;
    try {
      acquisition = await acquisitionForNewInvoice({ userId, shipmentId: undefined, whatsappRef, manualChannel: acquisitionChannel, manualNote: acquisitionNote });
    } catch (e) {
      if (e instanceof UnknownWhatsAppRef) return res.status(400).json({ ok: false, error: e.message });
      console.warn("[bill] source lookup failed:", (e as Error)?.message);
    }
    const acqMeta = acquisitionStripeMeta(acquisition);

    const invoiceNo = await nextInvoiceNo(db);
    const amountMinor = Math.round(amt * 100);
    const appBase = baseUrlFromReq(req);

    // Create a Stripe Checkout Session (pay link)
    const cs = await stripe.checkout.sessions.create({
      mode: "payment",
      customer_email: email,
      success_url: `${appBase}/pay/return?paid=1&inv=${encodeURIComponent(invoiceNo)}`,
      cancel_url: `${appBase}/pay/return?canceled=1&inv=${encodeURIComponent(invoiceNo)}`,
      metadata: { invoiceNo, packageId: id, ...acqMeta },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: currency.toLowerCase(),
            unit_amount: amountMinor,
            product_data: { name: description },
          },
        },
      ],
      payment_intent_data: { metadata: { invoiceNo, packageId: id, ...acqMeta } },
    });

    // Create/Upsert the Payment row as pending
    await Payment.updateOne(
      { invoiceNo },
      {
        $set: {
          invoiceNo,
          user: userId,
          amount: amountMinor,
          currency: currency.toUpperCase(),
          description,
          status: "pending",
          method: { type: "card", label: "Checkout link" },
          stripeCheckoutSessionId: cs.id,
          ...(acquisition ? { "metadata.acquisition": acquisition } : {}),
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
    if (whatsappRef) await markWhatsAppRefUsed(whatsappRef, "invoice", invoiceNo);

    // Activity log
    try {
      await Activity.create({
        action: "charge.created",
        entity: "payment",
        entityId: invoiceNo,
        performedBy: new Types.ObjectId(String(session.user?.id)),
        performedByEmail: session.user?.email,
        details: { packageId: id, amount: amountMinor, currency, description },
        createdAt: new Date(),
      });
    } catch {}

    // Email the customer (+ WhatsApp automatically if configured); admin gets a WhatsApp link.
    let notified = null;
    if (cs.url && (req.body as any)?.notifyCustomer !== false) {
      const cust: any = userId
        ? await db.collection("users").findOne({ _id: userId }, { projection: { name: 1, phone: 1, country: 1 } })
        : null;
      notified = await notifyPaymentLink({
        url: cs.url,
        amount: amt,
        currency,
        invoiceNo,
        customerName: cust?.name || null,
        customerEmail: email || null,
        customerPhone: cust?.phone || null,
        phoneCountry: cust?.country || null,
        description,
      });
    }

    return res.status(200).json({
      ok: true,
      invoiceNo,
      checkoutUrl: cs.url,
      emailSent: !!notified?.email.sent,
      emailTo: notified?.email.to || null,
      whatsappUrl: notified?.whatsapp.link || null,
      whatsappAutoSent: !!notified?.whatsapp.autoSent,
    });
  } catch (err: any) {
    console.error("[packages/bill] error:", err);
    return res.status(500).json({ ok: false, error: err?.message || "Server error" });
  }
}
