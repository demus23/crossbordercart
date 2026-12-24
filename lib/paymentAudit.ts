// lib/paymentAudit.ts — historical reconciliation: every successful Stripe payment in a date
// range, checked against CBC's records and the GA4 purchase ledger.
//
// buildAuditReport()  READ-ONLY. Changes nothing. Classifies each payment and proposes fixes.
// applyAuditAction()  One approved fix for one row from a recent report. Re-checks the
//                     payment live in Stripe and the CBC record first; each fix only moves
//                     something from "missing" to "recorded", so it can never double-count.
//
// Fixes it can propose:
//   mark_paid      Stripe has the money, the CBC invoice/quote/order it references is still unpaid
//   log_unmatched  payment has no CBC reference and isn't in the Unmatched Payments queue yet
//   send_ga4       GA4 never got the purchase AND it was paid < 72 h ago (sent dated to payment time)
// Never proposed: resending GA4 purchases older than 72 h (GA4 would book them on today's date),
// assigning payments without a reference, or touching records already paid.
import type Stripe from "stripe";
import { stripe } from "@/lib/stripe";
import { Payment } from "@/lib/models/Payment";
import { Activity } from "@/lib/models/Activity";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";
import { UnmatchedPayment } from "@/lib/models/UnmatchedPayment";
import { Ga4Purchase } from "@/lib/models/Ga4Purchase";
import { hasCbcReference, logUnmatchedPayment, markInvoicePaidFromStripe } from "@/lib/paymentReconciliation";
import { backfillGa4Purchase, withinBackdateWindow } from "@/lib/ga4Purchases";
import { markQuotePaid } from "@/lib/quotePayments";
import { markBuyForMePaid } from "@/lib/buyForMe";

export const MAX_RANGE_DAYS = 370;
export const MAX_PAYMENTS = 3000;
export const REPORT_FRESH_MS = 24 * 3600 * 1000;

export type RefKind = "invoice" | "quote" | "bfm";
export type CbcState =
  | "recorded" // CBC record is paid
  | "not_marked_paid" // CBC record exists but still unpaid
  | "record_missing" // references a CBC record that doesn't exist
  | "unmatched_open" // no reference; waiting in Unmatched Payments
  | "unmatched_matched" // no reference; admin linked it
  | "unmatched_ignored" // no reference; admin marked not CBC
  | "not_logged"; // no reference and not in the Unmatched queue
export type Ga4State = "delivered" | "can_send" | "too_old" | "not_needed" | "invalid";
export type Action = "mark_paid" | "log_unmatched" | "send_ga4";

export interface AuditRow {
  key: string; // PaymentIntent id
  paidAt: string;
  amount: number;
  currency: string;
  refunded: number;
  livemode: boolean;
  checkoutSessionId?: string | null;
  paymentLink?: string | null;
  reference: { kind: RefKind; ref: string; id: string; found: "payment" | "session" | "cbc_record" } | null;
  cbc: { state: CbcState; recordStatus?: string; recordAmount?: number; note?: string };
  ga4: { state: Ga4State; transactionIds: string[]; status?: string };
  issues: string[];
  actions: Action[];
}

/** What the audit needs from Stripe (swapped for a fake in tests). */
export interface StripeHistory {
  succeededPayments(since: Date, until: Date, cap: number): Promise<{ items: Stripe.PaymentIntent[]; truncated: boolean }>;
  sessions(since: Date, until: Date, cap: number): Promise<Stripe.Checkout.Session[]>;
  retrieve(piId: string): Promise<Stripe.PaymentIntent>;
  sessionForPayment(piId: string): Promise<Stripe.Checkout.Session | null>;
}

const sec = (d: Date) => Math.floor(d.getTime() / 1000);

export const liveStripeHistory: StripeHistory = {
  async succeededPayments(since, until, cap) {
    const items: Stripe.PaymentIntent[] = [];
    for await (const pi of stripe.paymentIntents.list({ created: { gte: sec(since), lt: sec(until) }, limit: 100, expand: ["data.latest_charge"] })) {
      if (pi.status === "succeeded") items.push(pi);
      if (items.length >= cap) return { items, truncated: true };
    }
    return { items, truncated: false };
  },
  async sessions(since, until, cap) {
    const out: Stripe.Checkout.Session[] = [];
    // Sessions can be opened a few days before they're paid.
    for await (const s of stripe.checkout.sessions.list({ created: { gte: sec(since) - 7 * 86400, lt: sec(until) }, limit: 100 })) {
      out.push(s);
      if (out.length >= cap) break;
    }
    return out;
  },
  retrieve: (piId) => stripe.paymentIntents.retrieve(piId, { expand: ["latest_charge"] }),
  async sessionForPayment(piId) {
    const r = await stripe.checkout.sessions.list({ payment_intent: piId, limit: 1 });
    return r.data[0] || null;
  },
};

const piOf = (s: Stripe.Checkout.Session) => (typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id) || null;
const refundedMinor = (pi: Stripe.PaymentIntent) => {
  const ch: any = pi.latest_charge;
  return ch && typeof ch === "object" ? Number(ch.amount_refunded || 0) : 0;
};
const received = (pi: Stripe.PaymentIntent) => Number(pi.amount_received ?? pi.amount ?? 0);

function referenceFromMeta(m: Stripe.Metadata | null | undefined): { kind: RefKind; ref: string; id: string } | null {
  if (!m || !hasCbcReference(m)) return null;
  if (m.purpose === "shipping_quote" && m.quoteRequestId) return { kind: "quote", ref: m.quoteNo || m.quoteRequestId, id: m.quoteRequestId };
  if (m.purpose === "buy_for_me" && m.buyForMeOrderId) return { kind: "bfm", ref: m.orderNo || m.buyForMeOrderId, id: m.buyForMeOrderId };
  return { kind: "invoice", ref: String(m.invoiceNo), id: String(m.invoiceNo) };
}

const gaTxFor = (ref: AuditRow["reference"]) =>
  !ref ? null : ref.kind === "invoice" ? ref.ref : ref.kind === "quote" ? `quote-${ref.id}` : `bfm-${ref.id}`;

const bfmTotalMinor = (o: any) =>
  o?.totalAED ? Math.round(Number(o.totalAED) * 100)
  : o?.offer ? Math.round((Number(o.offer.productCostAED || 0) + Number(o.offer.serviceFeeAED || 0) + Number(o.offer.shippingDepositAED || 0)) * 100) : 0;

/** Classify one Stripe payment. Read-only. */
async function classify(pi: Stripe.PaymentIntent, session: Stripe.Checkout.Session | null, now: number): Promise<AuditRow> {
  const amountMinor = received(pi);
  const refunded = refundedMinor(pi);
  const fullyRefunded = refunded > 0 && refunded >= amountMinor;
  const paidAt = new Date((pi.created || 0) * 1000);
  const row: AuditRow = {
    key: pi.id,
    paidAt: paidAt.toISOString(),
    amount: amountMinor / 100,
    currency: String(pi.currency || "aed").toUpperCase(),
    refunded: refunded / 100,
    livemode: !!pi.livemode,
    checkoutSessionId: session?.id || null,
    paymentLink: (typeof session?.payment_link === "string" ? session.payment_link : session?.payment_link?.id) || null,
    reference: null,
    cbc: { state: "not_logged" },
    ga4: { state: "not_needed", transactionIds: [] },
    issues: [],
    actions: [],
  };

  // 1) Which CBC record is this? PaymentIntent metadata → Checkout session metadata → a CBC payment linked by id.
  const fromPi = referenceFromMeta(pi.metadata);
  const fromSession = fromPi ? null : referenceFromMeta(session?.metadata);
  let linkedPayment: any = null;
  if (fromPi) row.reference = { ...fromPi, found: "payment" };
  else if (fromSession) row.reference = { ...fromSession, found: "session" };
  else {
    linkedPayment = await Payment.findOne({ stripePaymentIntentId: pi.id }).select("invoiceNo status amount metadata").lean();
    if (linkedPayment?.invoiceNo) row.reference = { kind: "invoice", ref: linkedPayment.invoiceNo, id: linkedPayment.invoiceNo, found: "cbc_record" };
  }

  // 2) Is it recorded in CBC?
  const ref = row.reference;
  if (ref?.kind === "invoice") {
    const p: any = linkedPayment || (await Payment.findOne({ invoiceNo: ref.ref }).select("invoiceNo status amount currency metadata").lean());
    if (!p) {
      row.cbc = { state: "record_missing", note: `Invoice ${ref.ref} not found in CBC` };
      row.issues.push("References a CBC invoice that doesn't exist");
    } else {
      row.cbc = { state: ["succeeded", "refunded"].includes(p.status) ? "recorded" : "not_marked_paid", recordStatus: p.status, recordAmount: Number(p.amount || 0) / 100 };
      if (Number(p.amount || 0) !== amountMinor) row.issues.push(`Amount differs: invoice ${(Number(p.amount || 0) / 100).toFixed(2)}, paid ${row.amount.toFixed(2)}`);
      if (p.metadata?.reconciledFromUnmatched) row.ga4.transactionIds.push(`stripe-${pi.id}`); // counted in GA4 before it was linked
    }
  } else if (ref?.kind === "quote") {
    const q: any = await ShippingQuoteRequest.findById(ref.id).select("quoteNo status totalAED").lean().catch(() => null);
    if (!q) {
      row.cbc = { state: "record_missing", note: `Quote ${ref.ref} not found` };
      row.issues.push("References a quote that doesn't exist");
    } else {
      ref.ref = q.quoteNo || ref.ref;
      row.cbc = { state: q.status === "paid" ? "recorded" : "not_marked_paid", recordStatus: q.status, recordAmount: Number(q.totalAED || 0) };
      if (Math.round(Number(q.totalAED || 0) * 100) !== amountMinor) row.issues.push(`Amount differs: quote ${Number(q.totalAED || 0).toFixed(2)}, paid ${row.amount.toFixed(2)}`);
    }
  } else if (ref?.kind === "bfm") {
    const o: any = await BuyForMeOrder.findById(ref.id).select("orderNo status totalAED offer").lean().catch(() => null);
    if (!o) {
      row.cbc = { state: "record_missing", note: `Buy For Me order ${ref.ref} not found` };
      row.issues.push("References a Buy For Me order that doesn't exist");
    } else {
      ref.ref = o.orderNo || ref.ref;
      const paid = ["paid", "purchased", "received", "shipped"].includes(o.status);
      row.cbc = { state: paid ? "recorded" : "not_marked_paid", recordStatus: o.status, recordAmount: bfmTotalMinor(o) / 100 };
      if (!paid && !["quoted", "expired"].includes(o.status)) row.issues.push(`Order is "${o.status}" — check it before marking paid`);
      if (bfmTotalMinor(o) !== amountMinor) row.issues.push(`Amount differs: order ${(bfmTotalMinor(o) / 100).toFixed(2)}, paid ${row.amount.toFixed(2)}`);
    }
  } else {
    const u: any = await UnmatchedPayment.findOne({ key: pi.id }).select("status").lean();
    row.cbc = { state: u ? (u.status === "matched" ? "unmatched_matched" : u.status === "ignored" ? "unmatched_ignored" : "unmatched_open") : "not_logged" };
    if (!u) row.issues.push("No CBC reference and not in Unmatched Payments");
  }
  if (fullyRefunded) row.issues.push("Refunded in full");
  else if (refunded) row.issues.push(`Partly refunded (${row.refunded.toFixed(2)})`);

  // 3) Did GA4 get it? Any of its possible transaction ids delivered counts (never send a 2nd one).
  // First id = the one to use if it has to be sent. stripe-<pi> is always checked too: payments
  // without a reference (or linked later) were counted under it.
  const primary = gaTxFor(ref) || `stripe-${pi.id}`;
  row.ga4.transactionIds = Array.from(new Set([primary, ...row.ga4.transactionIds, `stripe-${pi.id}`]));
  const ledger: any[] = await Ga4Purchase.find({ transactionId: { $in: row.ga4.transactionIds } }).select("transactionId status").lean();
  const legacy = await Activity.exists({ action: "ga4.purchase.sent", entity: "payment", entityId: { $in: row.ga4.transactionIds }, "details.delivered": true });
  const delivered = legacy || ledger.some((l) => l.status === "delivered");
  const invalid = ledger.find((l) => l.status === "invalid");
  row.ga4.status = delivered ? "delivered" : ledger[0]?.status || "not_recorded";
  if (fullyRefunded || row.cbc.state === "unmatched_ignored") row.ga4.state = delivered ? "delivered" : "not_needed";
  else if (delivered) row.ga4.state = "delivered";
  else if (invalid) row.ga4.state = "invalid";
  else row.ga4.state = withinBackdateWindow({ paidAt }, now) ? "can_send" : "too_old";

  // 4) Proposed fixes (nothing happens until an admin applies one).
  const amountOk = !row.issues.some((i) => i.startsWith("Amount differs"));
  if (row.cbc.state === "not_marked_paid" && !fullyRefunded && amountOk && !row.issues.some((i) => i.includes("check it before"))) row.actions.push("mark_paid");
  if (row.cbc.state === "not_logged" && !fullyRefunded) row.actions.push("log_unmatched");
  if (row.ga4.state === "can_send") row.actions.push("send_ga4");
  return row;
}

export interface AuditSummary {
  payments: number;
  byCurrency: Record<string, { received: number; refunded: number; recordedInCbc: number; notInCbc: number; ga4Delivered: number; ga4CanSend: number; ga4TooOld: number }>;
  cbc: Record<CbcState, number>;
  ga4: Record<Ga4State, number>;
  actions: Record<Action, number>;
  withIssues: number;
  paidInCbcNotInStripe: number;
}

/** Build the report. Changes nothing anywhere. */
export async function buildAuditReport(opts: { since: Date; until: Date; source?: StripeHistory; now?: number }) {
  const src = opts.source || liveStripeHistory;
  const now = opts.now ?? Date.now();
  const { items, truncated } = await src.succeededPayments(opts.since, opts.until, MAX_PAYMENTS);
  const sessions = await src.sessions(opts.since, opts.until, MAX_PAYMENTS * 2);
  const sessionByPi = new Map<string, Stripe.Checkout.Session>();
  for (const s of sessions) {
    const id = piOf(s);
    if (id && (!sessionByPi.has(id) || s.payment_status === "paid")) sessionByPi.set(id, s);
  }

  const rows: AuditRow[] = [];
  for (const pi of items) rows.push(await classify(pi, sessionByPi.get(pi.id) || null, now));
  rows.sort((a, b) => b.paidAt.localeCompare(a.paidAt));

  // Reverse check: CBC invoices marked paid via Stripe in this range that Stripe doesn't show as succeeded.
  const seen = new Set(items.map((p) => p.id));
  const cbcPaid: any[] = await Payment.find({
    status: "succeeded",
    paidAt: { $gte: opts.since, $lt: opts.until },
    stripePaymentIntentId: { $nin: [null, ""] },
  }).select("invoiceNo amount currency paidAt stripePaymentIntentId").limit(MAX_PAYMENTS).lean();
  const reverse = truncated ? [] : cbcPaid
    .filter((p) => !seen.has(p.stripePaymentIntentId))
    .map((p) => ({ invoiceNo: p.invoiceNo, amount: Number(p.amount || 0) / 100, currency: p.currency, paidAt: p.paidAt, stripePaymentIntentId: p.stripePaymentIntentId }));

  const zero = <K extends string>(keys: K[]) => Object.fromEntries(keys.map((k) => [k, 0])) as Record<K, number>;
  const summary: AuditSummary = {
    payments: rows.length,
    byCurrency: {},
    cbc: zero<CbcState>(["recorded", "not_marked_paid", "record_missing", "unmatched_open", "unmatched_matched", "unmatched_ignored", "not_logged"]),
    ga4: zero<Ga4State>(["delivered", "can_send", "too_old", "not_needed", "invalid"]),
    actions: zero<Action>(["mark_paid", "log_unmatched", "send_ga4"]),
    withIssues: rows.filter((r) => r.issues.length).length,
    paidInCbcNotInStripe: reverse.length,
  };
  const r2 = (n: number) => Math.round(n * 100) / 100;
  for (const r of rows) {
    summary.cbc[r.cbc.state]++;
    summary.ga4[r.ga4.state]++;
    for (const a of r.actions) summary.actions[a]++;
    const c = (summary.byCurrency[r.currency] ||= { received: 0, refunded: 0, recordedInCbc: 0, notInCbc: 0, ga4Delivered: 0, ga4CanSend: 0, ga4TooOld: 0 });
    c.received = r2(c.received + r.amount);
    c.refunded = r2(c.refunded + r.refunded);
    if (r.cbc.state === "recorded" || r.cbc.state === "unmatched_matched") c.recordedInCbc = r2(c.recordedInCbc + r.amount);
    else if (r.cbc.state !== "unmatched_ignored") c.notInCbc = r2(c.notInCbc + r.amount);
    if (r.ga4.state === "delivered") c.ga4Delivered = r2(c.ga4Delivered + r.amount);
    if (r.ga4.state === "can_send") c.ga4CanSend = r2(c.ga4CanSend + r.amount);
    if (r.ga4.state === "too_old") c.ga4TooOld = r2(c.ga4TooOld + r.amount);
  }
  const livemode = items.length ? !!items[0].livemode : null;
  return { rows, reverse, summary, truncated, livemode };
}

// ---------------------------------------------------------------- applying one approved fix

export class AuditActionError extends Error {}

const itemName = (ref: AuditRow["reference"]) =>
  !ref ? "Stripe payment" : ref.kind === "invoice" ? "Shipment" : ref.kind === "quote" ? "Shipping quote" : "Buy For Me";

/**
 * Apply one fix that a report proposed. Re-reads the payment from Stripe and re-classifies it
 * against CBC right now; refuses if the fix is no longer valid. Returns a short outcome.
 */
export async function applyAuditAction(opts: { row: AuditRow; action: Action; admin?: string | null; source?: StripeHistory }): Promise<string> {
  const src = opts.source || liveStripeHistory;
  if (!opts.row.actions.includes(opts.action)) throw new AuditActionError("This fix wasn't proposed for this payment in the report");
  const pi = await src.retrieve(opts.row.key);
  if (pi.status !== "succeeded") throw new AuditActionError(`Stripe now shows this payment as "${pi.status}"`);
  if (received(pi) / 100 !== opts.row.amount) throw new AuditActionError("Amount in Stripe changed since the report");
  const session = opts.row.checkoutSessionId ? await src.sessionForPayment(pi.id) : null;
  const live = await classify(pi, session, Date.now());
  if (!live.actions.includes(opts.action)) throw new AuditActionError("No longer needed — already fixed (or the payment changed since the report)");

  const paidAt = new Date((pi.created || 0) * 1000);
  let outcome = "";
  if (opts.action === "mark_paid") {
    const ref = live.reference!;
    const tag = "historicalAudit";
    const ok =
      ref.kind === "invoice"
        ? await markInvoicePaidFromStripe(ref.ref, { paidAt, stripePaymentIntentId: pi.id, stripeCheckoutSessionId: session?.id || null, _id: opts.row.key }, { notify: false, tag })
        : ref.kind === "quote"
        ? !!(await markQuotePaid(ref.id, session?.id || undefined, { notify: false, by: "payment audit" }))
        : !!(await markBuyForMePaid(ref.id, session?.id || pi.id, received(pi) / 100, { notify: false, by: "payment audit" }));
    if (!ok) throw new AuditActionError("CBC record could not be marked paid (it changed in the meantime)");
    outcome = `${ref.kind} ${ref.ref} marked paid (no customer email sent)`;
  } else if (opts.action === "log_unmatched") {
    await logUnmatchedPayment({
      eventId: `audit:${new Date().toISOString().slice(0, 10)}`,
      eventType: "historical_audit",
      paymentIntentId: pi.id,
      checkoutSessionId: session?.id || null,
      paymentLinkId: (typeof session?.payment_link === "string" ? session.payment_link : session?.payment_link?.id) || null,
      customerId: (typeof pi.customer === "string" ? pi.customer : pi.customer?.id) || null,
      livemode: !!pi.livemode,
      amountMinor: received(pi),
      currency: pi.currency || "aed",
      paidAt,
      description: pi.description || null,
      customerName: session?.customer_details?.name || null,
      customerEmail: session?.customer_details?.email || pi.receipt_email || null,
      customerPhone: session?.customer_details?.phone || null,
      metadata: { ...(session?.metadata || {}), ...(pi.metadata || {}) },
    });
    outcome = "added to Unmatched Payments for review";
  } else {
    const meta = { ...(session?.metadata || {}), ...(pi.metadata || {}) };
    const r = await backfillGa4Purchase({
      transactionId: live.ga4.transactionIds[0],
      amountMinor: received(pi),
      currency: pi.currency,
      itemName: itemName(live.reference),
      clientKey: meta.userId || (typeof pi.customer === "string" ? pi.customer : pi.customer?.id) || pi.id,
      gaClientId: meta.ga_client_id,
      paidAt,
    });
    if (r !== "delivered") throw new AuditActionError(r === "too-old" ? "Now older than GA4's 72-hour limit — not sent" : `GA4 send ${r}`);
    outcome = `sent to GA4 as ${live.ga4.transactionIds[0]}, dated ${paidAt.toISOString()}`;
  }

  await Activity.create({
    action: "payment.audit_fix",
    entity: "payment",
    entityId: opts.row.key,
    performedByEmail: opts.admin || undefined,
    details: { action: opts.action, outcome, amount: opts.row.amount, currency: opts.row.currency },
    createdAt: new Date(),
  });
  return outcome;
}
