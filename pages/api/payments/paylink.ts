// pages/api/payments/paylink.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "../auth/[...nextauth]";
import { dbConnect } from "@/lib/mongoose"; // keep your original util
import Transaction from "@/lib/models/Transaction";
import { Payment } from "@/lib/models/Payment";
import { acquisitionStripeMeta, customerCheckoutMeta } from "@/lib/acquisition";
import { acquisitionForInvoice } from "@/lib/acquisitionStore";
import User from "@/lib/models/User";
import Stripe from "stripe";
import mongoose from "mongoose";

// Important: omit apiVersion to avoid literal-type mismatch with your installed @types/stripe
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string);

type Ok = { url: string; txId: string };
type Err = { error: string };

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<Ok | Err>
) {
  try {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    // Loosen the type so TS doesn't think session is {}
    const sessionAny = (await getServerSession(req, res, authOptions as any)) as any;
    const sUser = sessionAny?.user as any;
    if (!sUser) return res.status(401).json({ error: "Unauthorized" });

    const {
      txId: rawTxId,
      amount,
      currency: rawCurrency = "AED",
      description = "Payment",
      forUserId,
      forEmail,
      invoiceNo, // required: the CBC invoice this link pays
    } = (req.body as any) || {};

    // Every CBC payment link must belong to a CBC invoice, so the payment is always
    // reconciled automatically (never "unmatched").
    const invNo = String(invoiceNo || "").trim();
    if (!invNo) {
      return res.status(400).json({ error: "invoiceNo is required — create the invoice first, then the payment link" });
    }

    await dbConnect();

    const invoice: any = await Payment.findOne({ invoiceNo: invNo }).lean();
    if (!invoice) return res.status(404).json({ error: "Invoice not found" });
    if (["succeeded", "refunded"].includes(String(invoice.status))) {
      return res.status(409).json({ error: "This invoice is already paid" });
    }

    const isAdmin = ["admin", "superadmin"].includes(String(sUser?.role || "").toLowerCase());

    // Determine paying user
    let userId: string | undefined =
      sUser?.id || sUser?._id ? String(sUser.id || sUser._id) : undefined;

    if ((forUserId || forEmail) && isAdmin) {
      if (forUserId) {
        userId = String(forUserId);
      } else if (forEmail) {
        const u = (await User.findOne({ email: forEmail }, { _id: 1 }).lean()) as
          | { _id?: any }
          | null;
        if (u?._id) userId = String(u._id);
      }
    }

    if (!userId && sUser?.email) {
      const u = (await User.findOne({ email: sUser.email }, { _id: 1 }).lean()) as
        | { _id?: any }
        | null;
      if (u?._id) userId = String(u._id);
    }
    if (!userId) return res.status(400).json({ error: "Could not determine current user id" });

    // Customers can only pay their own invoices; admins can create a link for any invoice.
    const invoiceUserId = invoice.user ? String(invoice.user) : "";
    if (!isAdmin && invoiceUserId && invoiceUserId !== userId) {
      return res.status(403).json({ error: "This invoice belongs to another account" });
    }
    if (invoiceUserId) userId = invoiceUserId;

    // The amount always comes from the invoice, never from the browser.
    const invoiceMinor = Math.round(Number(invoice.amount || 0));
    const amtNum = invoiceMinor / 100;
    if (!Number.isFinite(amtNum) || amtNum <= 0) {
      return res.status(400).json({ error: "Invoice has no payable amount" });
    }
    if (isAdmin && amount != null && Math.round(Number(amount) * 100) !== invoiceMinor) {
      return res.status(400).json({ error: `Amount must match the invoice (${amtNum.toFixed(2)}). Change the invoice instead.` });
    }
    const currency = String(invoice.currency || rawCurrency || "AED").toLowerCase();
    const refMeta: Record<string, string> = {
      txId: "",
      userId,
      invoiceNo: invNo,
      source: "paylink",
      ...(invoice.shipmentId ? { shipmentId: String(invoice.shipmentId) } : {}),
      // Customer paying their own invoice: this visit's source + GA ids. Admin making a link
      // for someone else: the customer's stored source only (never the admin's own cookies).
      ...(isAdmin && (forUserId || forEmail)
        ? acquisitionStripeMeta(await acquisitionForInvoice(invNo))
        : customerCheckoutMeta(req, await acquisitionForInvoice(invNo))),
    };

    // Reuse provided txId or create a new one
    const txId = rawTxId
      ? new mongoose.Types.ObjectId(String(rawTxId))
      : new mongoose.Types.ObjectId();

    // Build absolute URLs for redirects
    const proto = (req.headers["x-forwarded-proto"] as string) || "http";
    const host = req.headers.host || "localhost:3000";
    const base =
      process.env.NEXT_PUBLIC_BASE_URL ||
      process.env.APP_URL ||
      process.env.NEXTAUTH_URL ||
      `${proto}://${host}`;

    const success_url = `${base}/invoices?paid=1&tx=${txId.toString()}&session_id={CHECKOUT_SESSION_ID}`;
    const cancel_url = `${base}/invoices?canceled=1&tx=${txId.toString()}`;

    const cents = invoiceMinor;
    refMeta.txId = txId.toString();

    // Create Checkout Session (no apiVersion specified to avoid TS literal mismatch)
    const checkout = await stripe.checkout.sessions.create(
      {
        mode: "payment",
        success_url,
        cancel_url,
        line_items: [
          {
            price_data: {
              currency,
              product_data: {
                name: invoice.description || description || `Invoice ${invNo}`,
              },
              unit_amount: cents,
            },
            quantity: 1,
          },
        ],
        payment_intent_data: { metadata: refMeta },
        metadata: refMeta,
      },
      { idempotencyKey: `paylink:${txId.toString()}:${invNo}:${invoiceMinor}` }
    );

    // Upsert transaction as pending
    await Transaction.updateOne(
      { _id: txId },
      {
        $set: {
          user: userId,
          amount: amtNum, // major units
          currency: currency.toUpperCase(),
          status: "pending",
          description,
          method: { type: "link" },
          processor: { name: "stripe", checkoutSessionId: checkout.id },
          invoiceNo: invNo,
        },
      },
      { upsert: true }
    );

    return res.status(200).json({ url: checkout.url!, txId: txId.toString() });
  } catch (err: any) {
    console.error("paylink error:", err);
    return res.status(500).json({ error: err?.message || "Internal error" });
  }
}
