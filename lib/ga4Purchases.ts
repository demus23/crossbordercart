// lib/ga4Purchases.ts — "report this payment to GA4 exactly once".
//
// 1. ensure: create the ledger row for the transaction (unique transactionId).
// 2. claim:  atomically take it for sending — only if it isn't delivered/invalid and no
//            other request holds it. Two simultaneous Stripe events → one sends.
// 3. send:   lib/ga4Server.ts (validation + bounded retries).
// 4. finish: store the outcome (delivered / failed / skipped / invalid) and release.
// Never throws. Call it AFTER the payment has been saved in CBC.
import { Ga4Purchase, Ga4Status } from "@/lib/models/Ga4Purchase";
import { Activity } from "@/lib/models/Activity";
import {
  GA4_BACKDATE_LIMIT_MS,
  Ga4SendResult,
  hashedClientId,
  isGaClientId,
  isGaSessionId,
  sendGa4Purchase,
} from "@/lib/ga4Server";

const LOCK_MS = 30_000;
const RETRYABLE: Ga4Status[] = ["pending", "failed", "skipped"];

export interface Ga4PurchaseInput {
  transactionId: string; // invoiceNo | quote-<id> | bfm-<id> | stripe-<paymentIntent>
  amountMinor: number | null | undefined; // Stripe minor units
  currency: string | null | undefined;
  itemName: string;
  clientKey?: string | null; // CBC user id / Stripe customer id — never an email; hashed, never sent raw
  gaClientId?: string | null;
  gaSessionId?: string | null;
  paidAt?: Date;
  source?: "webhook" | "backfill";
}

export interface LedgerRow {
  transactionId: string;
  status: Ga4Status;
  value: number;
  currency: string;
  itemName: string;
  gaClientId?: string | null;
  gaSessionId?: string | null;
  fallbackClientId: string;
  paidAt?: Date | null;
  createdAt?: Date;
}

/** Storage operations — MongoDB in production, an in-memory fake in tests. */
export interface Ga4Store {
  ensure(row: LedgerRow & { source: string; paidAt?: Date | null }): Promise<void>;
  claim(transactionId: string, now: Date, lockUntil: Date): Promise<LedgerRow | null>;
  finish(transactionId: string, result: Ga4SendResult, now: Date): Promise<void>;
}

export const mongoGa4Store: Ga4Store = {
  async ensure(row) {
    try {
      if (await Ga4Purchase.exists({ transactionId: row.transactionId })) return;
      // Sent under the previous logging (Activity "ga4.purchase.sent")? Then it's already in GA4.
      const legacy = await Activity.exists({
        action: "ga4.purchase.sent",
        entity: "payment",
        entityId: row.transactionId,
        "details.delivered": true,
      });
      await Ga4Purchase.updateOne(
        { transactionId: row.transactionId },
        { $setOnInsert: { ...row, status: legacy ? "delivered" : "pending", attempts: 0 } },
        { upsert: true }
      );
    } catch (e: any) {
      if (e?.code !== 11000) throw e; // 11000 = another request created it first: fine
    }
  },
  async claim(transactionId, now, lockUntil) {
    const doc: any = await Ga4Purchase.findOneAndUpdate(
      {
        transactionId,
        status: { $in: RETRYABLE },
        $or: [{ lockedUntil: null }, { lockedUntil: { $lt: now } }],
      },
      { $set: { status: "sending", lockedUntil: lockUntil } },
      { new: true }
    ).lean();
    return doc || null;
  },
  async finish(transactionId, result, now) {
    await Ga4Purchase.updateOne(
      { transactionId },
      {
        $set: {
          status: result.status,
          lockedUntil: null,
          lastAttemptAt: now,
          lastError: result.error || null,
          lastHttpStatus: result.httpStatus ?? null,
          ...(result.status === "delivered" ? { deliveredAt: now } : {}),
        },
        $inc: { attempts: result.attempts },
      }
    );
  },
};

export type RecordOutcome = Ga4SendResult["status"] | "already-handled" | "error";

function buildRow(input: Ga4PurchaseInput): LedgerRow & { source: string; paidAt?: Date | null } {
  return {
    transactionId: String(input.transactionId || "").slice(0, 100),
    status: "pending",
    value: Math.round(Number(input.amountMinor || 0)) / 100,
    currency: String(input.currency || "aed").toUpperCase(),
    itemName: input.itemName,
    gaClientId: isGaClientId(input.gaClientId) ? String(input.gaClientId) : null,
    gaSessionId: isGaSessionId(input.gaSessionId) ? String(input.gaSessionId) : null,
    fallbackClientId: hashedClientId(String(input.clientKey || input.transactionId || "unknown")),
    source: input.source || "webhook",
    paidAt: input.paidAt || null,
  };
}

/** Report one purchase to GA4 at most once. Never throws. */
export async function recordGa4Purchase(input: Ga4PurchaseInput, store: Ga4Store = mongoGa4Store): Promise<RecordOutcome> {
  try {
    const row = buildRow(input);
    if (!row.transactionId) return "invalid";

    await store.ensure(row);
    const now = new Date();
    const claimed = await store.claim(row.transactionId, now, new Date(now.getTime() + LOCK_MS));
    if (!claimed) return "already-handled"; // delivered, invalid, or being sent right now

    return await sendClaimed(claimed, store);
  } catch (e) {
    console.error("[ga4] recordGa4Purchase error (payment unaffected):", (e as Error).message);
    return "error";
  }
}

/**
 * Historical audit: record a purchase that never reached GA4 and send it dated to when it
 * was paid — only while GA4 still accepts that date (72 h). Older ones return "too-old"
 * and are left unsent, so GA4 never gets old revenue on today's date. Never throws.
 */
export async function backfillGa4Purchase(input: Ga4PurchaseInput & { paidAt: Date }, store: Ga4Store = mongoGa4Store): Promise<RecordOutcome | "too-old"> {
  try {
    if (!withinBackdateWindow({ paidAt: input.paidAt })) return "too-old";
    const row = buildRow({ ...input, source: "backfill", gaSessionId: null });
    if (!row.transactionId) return "invalid";
    await store.ensure(row);
    return await retryGa4Purchase(row.transactionId, store);
  } catch (e) {
    console.error("[ga4] backfillGa4Purchase error:", (e as Error)?.message);
    return "error";
  }
}

async function sendClaimed(row: LedgerRow, store: Ga4Store, timestampMicros?: number): Promise<Ga4SendResult["status"]> {
  const result = await sendGa4Purchase({
    transactionId: row.transactionId,
    value: row.value,
    currency: row.currency,
    itemName: row.itemName,
    clientId: row.gaClientId || row.fallbackClientId,
    // A late retry can't join the original visit, so it carries no session id.
    sessionId: timestampMicros ? null : row.gaSessionId,
    timestampMicros,
  });
  await store.finish(row.transactionId, result, new Date());
  return result.status;
}

/** When the payment happened (paidAt, else when it was first logged). */
export const paymentTime = (row: { paidAt?: Date | null; createdAt?: Date }) =>
  new Date(row.paidAt || row.createdAt || Date.now());

/** True while GA4 can still record the purchase on its real date (72 h, minus a safety margin). */
export const withinBackdateWindow = (row: { paidAt?: Date | null; createdAt?: Date }, now = Date.now()) =>
  now - paymentTime(row).getTime() < GA4_BACKDATE_LIMIT_MS - 10 * 60 * 1000;

/**
 * Admin retry of one undelivered purchase, dated to when it was paid.
 * Refuses anything outside GA4's 72-hour window — those go to the historical report instead.
 */
export async function retryGa4Purchase(transactionId: string, store: Ga4Store = mongoGa4Store): Promise<RecordOutcome | "too-old"> {
  try {
    const now = new Date();
    const claimed = await store.claim(transactionId, now, new Date(now.getTime() + LOCK_MS));
    if (!claimed) return "already-handled";
    if (!withinBackdateWindow(claimed)) {
      await store.finish(transactionId, { status: "failed", attempts: 0, error: "older than GA4's 72-hour window — not resent" }, now);
      return "too-old";
    }
    return await sendClaimed(claimed, store, paymentTime(claimed).getTime() * 1000);
  } catch (e) {
    console.error("[ga4] retryGa4Purchase error:", (e as Error)?.message);
    return "error";
  }
}
