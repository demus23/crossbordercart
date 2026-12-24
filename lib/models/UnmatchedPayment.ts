// lib/models/UnmatchedPayment.ts — successful Stripe payments that carry no CBC reference
// (no invoice number, quote or Buy For Me order). Typically a Payment Link made in the
// Stripe dashboard. Linked automatically only when certain (payer email + exact amount on
// that customer's only unpaid record, see autoMatchUnmatchedPayment); otherwise an admin
// reviews it in /admin/reconciliation and links it or marks it as not CBC revenue.
//
// Customer contact details from Stripe are kept here (CBC's own database, admin-only) so
// the admin can recognise who paid. They are never sent to GA4.
import mongoose, { Schema } from "mongoose";

export type UnmatchedStatus = "open" | "matching" | "matched" | "ignored";
export const UNMATCHED_STATUSES: UnmatchedStatus[] = ["open", "matching", "matched", "ignored"];

export type MatchKind = "invoice" | "quote" | "bfm";
export type IgnoreReason = "not_cbc" | "duplicate" | "test" | "refunded" | "other";
export const IGNORE_REASONS: IgnoreReason[] = ["not_cbc", "duplicate", "test", "refunded", "other"];

export interface IUnmatchedPayment {
  key: string; // stripe PaymentIntent id, or "cs:<checkout session id>" when there is none
  status: UnmatchedStatus;

  stripePaymentIntentId?: string | null;
  stripeCheckoutSessionId?: string | null;
  stripePaymentLinkId?: string | null;
  stripeCustomerId?: string | null;
  livemode: boolean;

  amountMinor: number;
  currency: string; // upper-case ISO
  paidAt: Date;
  description?: string | null;

  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null;

  /** Anything in Stripe metadata that might help the admin (e.g. a userId with no invoice). */
  hints?: Record<string, string> | null;
  eventIds: string[];
  eventTypes: string[];

  refundedMinor?: number | null;
  refundedAt?: Date | null;

  matchedTo?: { kind: MatchKind; reference: string; id: string } | null;
  ignoreReason?: IgnoreReason | null;
  note?: string | null;
  resolvedBy?: string | null;
  resolvedAt?: Date | null;
  lockedAt?: Date | null;

  createdAt: Date;
  updatedAt: Date;
}

const UnmatchedPaymentSchema = new Schema<IUnmatchedPayment>(
  {
    key: { type: String, required: true, unique: true },
    status: { type: String, enum: UNMATCHED_STATUSES, default: "open", index: true },

    stripePaymentIntentId: { type: String, default: null, index: true },
    stripeCheckoutSessionId: { type: String, default: null },
    stripePaymentLinkId: { type: String, default: null },
    stripeCustomerId: { type: String, default: null },
    livemode: { type: Boolean, default: true },

    amountMinor: { type: Number, required: true },
    currency: { type: String, required: true, uppercase: true },
    paidAt: { type: Date, required: true },
    description: { type: String, default: null },

    customerName: { type: String, default: null },
    customerEmail: { type: String, default: null, lowercase: true, trim: true },
    customerPhone: { type: String, default: null },

    hints: { type: Schema.Types.Mixed, default: null },
    eventIds: { type: [String], default: [] },
    eventTypes: { type: [String], default: [] },

    refundedMinor: { type: Number, default: null },
    refundedAt: { type: Date, default: null },

    matchedTo: {
      type: new Schema({ kind: String, reference: String, id: String }, { _id: false }),
      default: null,
    },
    ignoreReason: { type: String, enum: [...IGNORE_REASONS, null], default: null },
    note: { type: String, default: null, trim: true, maxlength: 1000 },
    resolvedBy: { type: String, default: null },
    resolvedAt: { type: Date, default: null },
    lockedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

UnmatchedPaymentSchema.index({ status: 1, paidAt: -1 });

export const UnmatchedPayment =
  (mongoose.models.UnmatchedPayment as mongoose.Model<IUnmatchedPayment>) ||
  mongoose.model<IUnmatchedPayment>("UnmatchedPayment", UnmatchedPaymentSchema);
