// lib/paymentReconciliation.ts — Stripe payments ↔ CBC records.
//
// • hasCbcReference / referenceForPaymentIntent: does a Stripe payment belong to a CBC
//   invoice, quote or Buy For Me order?
// • logUnmatchedPayment: record a successful payment with no CBC reference. Never assigns it.
// • matchUnmatchedPayment / ignoreUnmatchedPayment / reopenUnmatchedPayment: the admin's
//   manual decisions, each atomic, audited in Activity, and refusing anything that would
//   count the same money twice.
import type Stripe from "stripe";
import { Types } from "mongoose";
import { stripe } from "@/lib/stripe";
import { Payment } from "@/lib/models/Payment";
import { Shipment } from "@/lib/models/Shipment";
import { Activity } from "@/lib/models/Activity";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";
import UserModel from "@/lib/models/User";
import {
  UnmatchedPayment,
  IgnoreReason,
  IGNORE_REASONS,
  MatchKind,
} from "@/lib/models/UnmatchedPayment";
import { markQuotePaid } from "@/lib/quotePayments";
import { markBuyForMePaid } from "@/lib/buyForMe";
import { sendShipmentNotification } from "@/lib/notifications/sendShipmentNotification";

type Meta = Stripe.Metadata | null | undefined;

/** True when Stripe metadata points at a CBC invoice, quote or Buy For Me order. */
export function hasCbcReference(meta: Meta): boolean {
  if (!meta) return false;
  if (String(meta.invoiceNo || "").trim()) return true;
  if (meta.purpose === "shipping_quote" && meta.quoteRequestId) return true;
  if (meta.purpose === "buy_for_me" && meta.buyForMeOrderId) return true;
  return false;
}

export interface FoundReference {
  invoiceNo?: string;
  shipmentId?: string;
  purpose?: string;
}

/**
 * A payment_intent.succeeded with no CBC metadata may still belong to CBC: some older links
 * put the invoice number only on the Checkout session. Look it up before calling it unmatched.
 * Throws on a Stripe/DB error so the webhook returns 500 and Stripe retries (no false "unmatched").
 */
export async function referenceForPaymentIntent(piId: string): Promise<FoundReference | null> {
  const pay: any = await Payment.findOne({ stripePaymentIntentId: piId }).select("invoiceNo shipmentId").lean();
  if (pay?.invoiceNo) return { invoiceNo: pay.invoiceNo, shipmentId: pay.shipmentId ? String(pay.shipmentId) : undefined };

  const sessions = await stripe.checkout.sessions.list({ payment_intent: piId, limit: 1 });
  const m = sessions.data[0]?.metadata;
  if (!m || !hasCbcReference(m)) return null;
  if (m.purpose === "shipping_quote" || m.purpose === "buy_for_me") return { purpose: m.purpose };
  return { invoiceNo: String(m.invoiceNo), shipmentId: m.shipmentId || undefined };
}

export interface UnmatchedInput {
  eventId: string;
  eventType: string;
  paymentIntentId?: string | null;
  checkoutSessionId?: string | null;
  paymentLinkId?: string | null;
  customerId?: string | null;
  livemode: boolean;
  amountMinor: number;
  currency: string;
  paidAt: Date;
  description?: string | null;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;
  metadata?: Meta;
}

const HINT_KEYS = ["userId", "txId", "source", "quoteNo", "orderNo", "shipmentId", "packageId", "reference", "invoice"];

/**
 * Record (or enrich) one unmatched payment. checkout.session.completed and
 * payment_intent.succeeded for the same payment land on the same row (keyed by PaymentIntent).
 * Throws on DB error: the webhook then returns 500 and Stripe retries.
 */
export async function logUnmatchedPayment(i: UnmatchedInput) {
  const key = i.paymentIntentId || `cs:${i.checkoutSessionId}`;
  const hints: Record<string, string> = {};
  for (const k of HINT_KEYS) {
    const v = i.metadata?.[k];
    if (v) hints[k] = String(v).slice(0, 200);
  }
  // Fill blanks only: the first event's data is kept, later events add what was missing.
  const fill = (v: unknown) => (v === undefined || v === null || v === "" ? undefined : v);
  const set: Record<string, unknown> = {};
  for (const [k, v] of Object.entries({
    stripeCheckoutSessionId: fill(i.checkoutSessionId),
    stripePaymentLinkId: fill(i.paymentLinkId),
    stripeCustomerId: fill(i.customerId),
    description: fill(i.description),
    customerName: fill(i.customerName),
    customerEmail: fill(i.customerEmail),
    customerPhone: fill(i.customerPhone),
  })) {
    if (v !== undefined) set[k] = v;
  }

  const existing: any = await UnmatchedPayment.findOne({ key }).lean();
  if (!existing) {
    try {
      await UnmatchedPayment.create({
        key,
        status: "open",
        stripePaymentIntentId: i.paymentIntentId || null,
        livemode: i.livemode,
        amountMinor: i.amountMinor,
        currency: String(i.currency || "aed").toUpperCase(),
        paidAt: i.paidAt,
        hints: Object.keys(hints).length ? hints : null,
        eventIds: [i.eventId],
        eventTypes: [i.eventType],
        ...set,
      });
      await Activity.create({
        action: "payment.unmatched",
        entity: "payment",
        entityId: key,
        details: { amountMinor: i.amountMinor, currency: i.currency, eventType: i.eventType },
        createdAt: new Date(),
      });
      console.warn("[reconciliation] unmatched Stripe payment logged", key);
      return;
    } catch (e: any) {
      if (e?.code !== 11000) throw e; // another event created it a moment ago: enrich below
    }
  }
  const current: any = existing || (await UnmatchedPayment.findOne({ key }).lean());
  const onlyBlanks: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(set)) if (!current?.[k]) onlyBlanks[k] = v;
  await UnmatchedPayment.updateOne(
    { key },
    { $set: onlyBlanks, $addToSet: { eventIds: i.eventId, eventTypes: i.eventType } }
  );
}

/** A refund on an unmatched payment: keep the row accurate for the admin. */
export async function markUnmatchedRefund(paymentIntentId: string, refundedMinor: number) {
  const r = await UnmatchedPayment.updateOne(
    { stripePaymentIntentId: paymentIntentId },
    { $set: { refundedMinor, refundedAt: new Date() } }
  );
  return (r as any).modifiedCount > 0 || (r as any).matchedCount > 0;
}

// ---------------------------------------------------------------- admin decisions

export class ReconcileError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const quoteTotalMinor = (q: any) => Math.round(Number(q?.totalAED || 0) * 100);
const bfmTotalMinor = (o: any) => {
  if (o?.totalAED) return Math.round(Number(o.totalAED) * 100);
  const f = o?.offer;
  return f ? Math.round((Number(f.productCostAED || 0) + Number(f.serviceFeeAED || 0) + Number(f.shippingDepositAED || 0)) * 100) : 0;
};

export interface MatchTarget {
  kind: MatchKind;
  reference: string; // invoiceNo | quoteNo | orderNo
  id: string;
  amountMinor: number;
  currency: string;
  status: string;
  alreadyPaid: boolean;
  email?: string | null;
  label: string;
  createdAt?: Date;
}

/** Look up one CBC record by the reference the admin typed. */
export async function findTarget(kind: MatchKind, reference: string): Promise<MatchTarget | null> {
  const ref = String(reference || "").trim();
  if (!ref) return null;
  if (kind === "invoice") {
    const p: any = await Payment.findOne({ invoiceNo: ref }).lean();
    if (!p) return null;
    return {
      kind, reference: p.invoiceNo, id: String(p._id), amountMinor: Number(p.amount || 0),
      currency: String(p.currency || "AED").toUpperCase(), status: p.status,
      alreadyPaid: ["succeeded", "refunded"].includes(p.status), email: p.email || null,
      label: p.description || `Invoice ${p.invoiceNo}`, createdAt: p.createdAt,
    };
  }
  if (kind === "quote") {
    const q: any = await ShippingQuoteRequest.findOne(Types.ObjectId.isValid(ref) ? { $or: [{ quoteNo: ref }, { _id: ref }] } : { quoteNo: ref }).lean();
    if (!q) return null;
    return {
      kind, reference: q.quoteNo, id: String(q._id), amountMinor: quoteTotalMinor(q), currency: "AED",
      status: q.status, alreadyPaid: q.status === "paid", email: q.email || null,
      label: `Quote ${q.quoteNo} → ${q.destinationCountry}`, createdAt: q.createdAt,
    };
  }
  const o: any = await BuyForMeOrder.findOne(Types.ObjectId.isValid(ref) ? { $or: [{ orderNo: ref }, { _id: ref }] } : { orderNo: ref }).lean();
  if (!o) return null;
  return {
    kind, reference: o.orderNo, id: String(o._id), amountMinor: bfmTotalMinor(o), currency: "AED",
    status: o.status, alreadyPaid: ["paid", "purchased", "received", "shipped"].includes(o.status),
    email: o.email || null, label: `Buy For Me ${o.orderNo}: ${String(o.description || "").slice(0, 60)}`, createdAt: o.createdAt,
  };
}

/** Unpaid CBC records with the same amount and currency — suggestions only, never applied. */
export async function findCandidates(u: { amountMinor: number; currency: string; paidAt: Date; customerEmail?: string | null }) {
  const since = new Date(new Date(u.paidAt).getTime() - 90 * 86400e3);
  const out: (MatchTarget & { emailMatches: boolean })[] = [];
  const email = (u.customerEmail || "").toLowerCase();
  const push = (t: MatchTarget | null) => t && out.push({ ...t, emailMatches: !!email && (t.email || "").toLowerCase() === email });

  const pays: any[] = await Payment.find({
    status: { $in: ["pending", "failed"] },
    currency: u.currency,
    amount: u.amountMinor,
    createdAt: { $gte: since },
  }).sort({ createdAt: -1 }).limit(10).lean();
  for (const p of pays) push(await findTarget("invoice", p.invoiceNo));

  if (u.currency === "AED") {
    const aed = u.amountMinor / 100;
    const quotes: any[] = await ShippingQuoteRequest.find({ status: { $in: ["quoted", "accepted", "expired"] }, totalAED: aed, createdAt: { $gte: since } })
      .sort({ createdAt: -1 }).limit(10).lean();
    for (const q of quotes) push(await findTarget("quote", q.quoteNo));
    const orders: any[] = await BuyForMeOrder.find({ status: { $in: ["quoted", "expired"] }, createdAt: { $gte: since } })
      .sort({ createdAt: -1 }).limit(50).lean();
    for (const o of orders) if (bfmTotalMinor(o) === u.amountMinor) push(await findTarget("bfm", o.orderNo));
  }
  // Same email first, then newest.
  return out.sort((a, b) => Number(b.emailMatches) - Number(a.emailMatches)).slice(0, 15);
}

const STALE_LOCK_MS = 2 * 60 * 1000;

async function claim(id: string) {
  const doc: any = await UnmatchedPayment.findOneAndUpdate(
    {
      _id: id,
      $or: [{ status: "open" }, { status: "matching", lockedAt: { $lt: new Date(Date.now() - STALE_LOCK_MS) } }],
    },
    { $set: { status: "matching", lockedAt: new Date() } },
    { new: true }
  ).lean();
  return doc;
}
const release = (id: string) => UnmatchedPayment.updateOne({ _id: id, status: "matching" }, { $set: { status: "open", lockedAt: null } });

/**
 * Mark a CBC invoice (and its shipment) paid from a confirmed Stripe payment. Only moves an
 * unpaid invoice to paid — never touches one already paid/refunded, so it can't double-count.
 */
export async function markInvoicePaidFromStripe(
  invoiceNo: string,
  u: { paidAt?: Date; stripePaymentIntentId?: string | null; stripeCheckoutSessionId?: string | null; _id?: unknown },
  opts: { notify?: boolean; tag?: string } = {}
) {
  const now = new Date();
  const r: any = await Payment.updateOne(
    { invoiceNo, status: { $nin: ["succeeded", "refunded"] } },
    {
      $set: {
        status: "succeeded",
        paidAt: u.paidAt || now,
        stripePaymentIntentId: u.stripePaymentIntentId || undefined,
        stripeCheckoutSessionId: u.stripeCheckoutSessionId || undefined,
        [`metadata.${opts.tag || "reconciledFromUnmatched"}`]: String(u._id ?? true),
      },
    }
  );
  if (!r.modifiedCount) return false;
  const pay: any = await Payment.findOne({ invoiceNo }).select("shipmentId").lean();
  if (pay?.shipmentId) {
    const before: any = await Shipment.findById(pay.shipmentId).select("isPaid userId trackingNumber").lean();
    await Shipment.updateOne(
      { _id: pay.shipmentId },
      {
        $set: { paymentStatus: "paid", isPaid: true, paidAt: u.paidAt || now, invoiceNo, stripePaymentIntentId: u.stripePaymentIntentId || undefined },
        $push: { activity: { at: now, type: "payment_received", payload: { invoiceNo, reconciled: opts.tag || true, stripePaymentIntentId: u.stripePaymentIntentId } } },
      }
    );
    if (before && !before.isPaid && opts.notify !== false) {
      try {
        await sendShipmentNotification("payment_confirmed", { userId: before.userId, context: { trackingNumber: before.trackingNumber } });
      } catch (e) {
        console.warn("[reconciliation] payment notification failed", (e as Error).message);
      }
    }
  }
  return true;
}

export interface Admin {
  email?: string | null;
  id?: string | null;
}

/**
 * Link an unmatched Stripe payment to a CBC record, as decided by an admin.
 * Refuses: already-resolved rows, records already paid, currency mismatch, and amount
 * mismatch unless allowAmountMismatch is set with a note.
 */
export async function matchUnmatchedPayment(opts: {
  id: string;
  kind: MatchKind;
  reference: string;
  allowAmountMismatch?: boolean;
  note?: string;
  admin: Admin;
}) {
  if (!["invoice", "quote", "bfm"].includes(opts.kind)) throw new ReconcileError(400, "Choose invoice, quote or Buy For Me");
  const target = await findTarget(opts.kind, opts.reference);
  if (!target) throw new ReconcileError(404, `No ${opts.kind === "bfm" ? "Buy For Me order" : opts.kind} "${opts.reference}" found`);
  if (target.alreadyPaid) throw new ReconcileError(409, `${target.reference} is already paid — linking would count this money twice`);

  const u = await claim(opts.id);
  if (!u) throw new ReconcileError(409, "This payment was already resolved (or is being resolved by someone else)");
  try {
    if (target.currency !== u.currency) throw new ReconcileError(400, `Currency differs: payment is ${u.currency}, ${target.reference} is ${target.currency}`);
    if (target.amountMinor !== u.amountMinor) {
      if (!opts.allowAmountMismatch || !String(opts.note || "").trim()) {
        throw new ReconcileError(400, `Amount differs: paid ${(u.amountMinor / 100).toFixed(2)}, ${target.reference} is ${(target.amountMinor / 100).toFixed(2)}. Tick "amount differs" and add a note to link anyway.`);
      }
    }

    let applied = false;
    if (target.kind === "invoice") applied = await markInvoicePaidFromStripe(target.reference, u);
    else if (target.kind === "quote") applied = !!(await markQuotePaid(target.id, u.stripeCheckoutSessionId || undefined));
    else applied = !!(await markBuyForMePaid(target.id, u.stripeCheckoutSessionId || u.stripePaymentIntentId || "", u.amountMinor / 100));
    if (!applied) throw new ReconcileError(409, `${target.reference} could not be marked paid (it may have just been paid, or its status doesn't allow it)`);

    await UnmatchedPayment.updateOne(
      { _id: u._id },
      {
        $set: {
          status: "matched",
          matchedTo: { kind: target.kind, reference: target.reference, id: target.id },
          note: opts.note?.trim() || null,
          resolvedBy: opts.admin.email || opts.admin.id || "admin",
          resolvedAt: new Date(),
          lockedAt: null,
        },
      }
    );
    await Activity.create({
      action: "payment.reconciled",
      entity: "payment",
      entityId: u.key,
      performedByEmail: opts.admin.email || undefined,
      details: {
        matchedTo: { kind: target.kind, reference: target.reference },
        amountMinor: u.amountMinor,
        currency: u.currency,
        targetAmountMinor: target.amountMinor,
        amountMismatch: target.amountMinor !== u.amountMinor,
        note: opts.note || null,
      },
      createdAt: new Date(),
    });
    return { ok: true as const, matchedTo: { kind: target.kind, reference: target.reference } };
  } catch (e) {
    await release(String(u._id));
    throw e;
  }
}

export async function ignoreUnmatchedPayment(opts: { id: string; reason: IgnoreReason; note?: string; admin: Admin }) {
  if (!IGNORE_REASONS.includes(opts.reason)) throw new ReconcileError(400, "Choose a reason");
  if (opts.reason === "other" && !String(opts.note || "").trim()) throw new ReconcileError(400, "Add a note for 'other'");
  const u = await claim(opts.id);
  if (!u) throw new ReconcileError(409, "This payment was already resolved");
  await UnmatchedPayment.updateOne(
    { _id: u._id },
    { $set: { status: "ignored", ignoreReason: opts.reason, note: opts.note?.trim() || null, resolvedBy: opts.admin.email || "admin", resolvedAt: new Date(), lockedAt: null } }
  );
  await Activity.create({
    action: "payment.unmatched_ignored",
    entity: "payment",
    entityId: u.key,
    performedByEmail: opts.admin.email || undefined,
    details: { reason: opts.reason, note: opts.note || null, amountMinor: u.amountMinor, currency: u.currency },
    createdAt: new Date(),
  });
  return { ok: true as const };
}

/** Undo an "ignored" decision. Matched payments can't be reopened (the CBC record is already paid). */
export async function reopenUnmatchedPayment(opts: { id: string; admin: Admin }) {
  const r: any = await UnmatchedPayment.findOneAndUpdate(
    { _id: opts.id, status: "ignored" },
    { $set: { status: "open", ignoreReason: null, resolvedBy: null, resolvedAt: null } },
    { new: true }
  ).lean();
  if (!r) throw new ReconcileError(409, "Only payments marked 'not CBC' can be reopened");
  await Activity.create({
    action: "payment.unmatched_reopened",
    entity: "payment",
    entityId: r.key,
    performedByEmail: opts.admin.email || undefined,
    createdAt: new Date(),
  });
  return { ok: true as const };
}

// ---------------------------------------------------------------- automatic matching

/**
 * Link an unmatched Stripe payment automatically ONLY when there is no doubt:
 *   • Stripe has the payer's email, and
 *   • that customer has exactly ONE unpaid CBC invoice / quote / Buy For Me order
 *     with exactly the same amount and currency.
 * Anything else (no email, no match, two possible matches, refunds) stays in
 * Unmatched Payments for an admin. Uses the same checks as a manual link (never
 * double-counts). Never throws.
 */
export async function autoMatchUnmatchedPayment(key: string): Promise<{ matched: boolean; reason: string; reference?: string }> {
  try {
    const u: any = await UnmatchedPayment.findOne({ key }).lean();
    if (!u || u.status !== "open") return { matched: false, reason: "not open" };
    if (u.refundedMinor) return { matched: false, reason: "refunded" };
    const email = String(u.customerEmail || "").trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { matched: false, reason: "no payer email" };

    const user: any = await UserModel.findOne({ email }).select("_id").lean();
    const cands: { kind: MatchKind; reference: string }[] = [];

    const pays: any[] = await Payment.find({
      status: { $in: ["pending", "failed"] },
      currency: u.currency,
      amount: u.amountMinor,
      $or: user ? [{ email }, { user: user._id }] : [{ email }],
    }).select("invoiceNo").limit(3).lean();
    for (const p of pays) cands.push({ kind: "invoice", reference: p.invoiceNo });

    if (u.currency === "AED") {
      const quotes: any[] = await ShippingQuoteRequest.find({
        status: { $in: ["quoted", "accepted"] },
        totalAED: u.amountMinor / 100,
        $or: user ? [{ email }, { userId: user._id }] : [{ email }],
      }).select("quoteNo").limit(3).lean();
      for (const q of quotes) cands.push({ kind: "quote", reference: q.quoteNo });
      const orders: any[] = await BuyForMeOrder.find({ status: "quoted", email }).select("orderNo totalAED offer").limit(20).lean();
      for (const o of orders) if (bfmTotalMinor(o) === u.amountMinor) cands.push({ kind: "bfm", reference: o.orderNo });
    }

    if (cands.length !== 1) return { matched: false, reason: cands.length ? `${cands.length} possible matches — needs a person` : "no unpaid record with this email and amount" };
    const c = cands[0];
    await matchUnmatchedPayment({
      id: String(u._id),
      kind: c.kind,
      reference: c.reference,
      note: `Auto-matched: payer email ${email} and exact amount; it was this customer's only unpaid record with that amount.`,
      admin: { email: "auto-match" },
    });
    console.log("[reconciliation] auto-matched", key, "→", c.kind, c.reference);
    return { matched: true, reason: "auto-matched", reference: c.reference };
  } catch (e) {
    const msg = e instanceof ReconcileError ? e.message : (e as Error)?.message;
    console.warn("[reconciliation] auto-match skipped", key, msg);
    return { matched: false, reason: msg || "error" };
  }
}
