// lib/models/Ga4Purchase.ts — one row per purchase we try to report to GA4.
// transactionId is UNIQUE, so the same payment can never be sent twice, even if
// Stripe delivers several events for it at the same moment.
// No personal data is stored: only the hashed fallback client id and GA's own ids.
import mongoose, { Schema } from "mongoose";

export type Ga4Status =
  | "pending" // recorded, not attempted yet
  | "sending" // claimed by one request (lockedUntil)
  | "delivered" // Google accepted it
  | "failed" // network/5xx/4xx after retries — can be retried
  | "skipped" // GA4_API_SECRET not set — can be retried once it is
  | "invalid"; // payload failed validation — needs a code/data fix, never auto-retried

export const GA4_STATUSES: Ga4Status[] = ["pending", "sending", "delivered", "failed", "skipped", "invalid"];

export interface IGa4Purchase {
  transactionId: string;
  status: Ga4Status;
  value: number;
  currency: string;
  itemName: string;
  gaClientId?: string | null; // real GA client id from checkout, when we have it
  gaSessionId?: string | null;
  fallbackClientId: string; // hashed, used when gaClientId is missing
  source: "webhook" | "backfill";
  attempts: number;
  lastError?: string | null;
  lastHttpStatus?: number | null;
  lastAttemptAt?: Date | null;
  deliveredAt?: Date | null;
  lockedUntil?: Date | null;
  paidAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const Ga4PurchaseSchema = new Schema<IGa4Purchase>(
  {
    transactionId: { type: String, required: true, unique: true, trim: true },
    status: { type: String, enum: GA4_STATUSES, default: "pending", index: true },
    value: { type: Number, required: true },
    currency: { type: String, required: true },
    itemName: { type: String, required: true },
    gaClientId: { type: String, default: null },
    gaSessionId: { type: String, default: null },
    fallbackClientId: { type: String, required: true },
    source: { type: String, enum: ["webhook", "backfill"], default: "webhook" },
    attempts: { type: Number, default: 0 },
    lastError: { type: String, default: null },
    lastHttpStatus: { type: Number, default: null },
    lastAttemptAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    lockedUntil: { type: Date, default: null },
    paidAt: { type: Date, default: null },
  },
  { timestamps: true }
);

export const Ga4Purchase =
  (mongoose.models.Ga4Purchase as mongoose.Model<IGa4Purchase>) ||
  mongoose.model<IGa4Purchase>("Ga4Purchase", Ga4PurchaseSchema);
