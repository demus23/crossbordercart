// lib/models/ShippingQuoteRequest.ts
// Manual shipping quotes for destinations without an automatic rate (no active
// Rate document for the country). Flow:
// pending -> quoted -> accepted (checkout started) -> paid
// side exits: declined (customer), expired (quote past expiresAt), cancelled (admin)
import mongoose, { Schema, Types } from "mongoose";

export type QuoteStatus =
  | "pending"
  | "quoted"
  | "accepted"
  | "paid"
  | "declined"
  | "expired"
  | "cancelled";

export const QUOTE_STATUSES: QuoteStatus[] = [
  "pending",
  "quoted",
  "accepted",
  "paid",
  "declined",
  "expired",
  "cancelled",
];

export type FollowUpChannel = "email" | "whatsapp" | "call" | "other";

export interface IQuoteOffer {
  courier: string;
  service?: string;
  shippingPriceAED: number;
  handlingFeeAED: number;
  insuranceAvailable: boolean;
  insuranceFeeAED: number;
  estimatedDelivery?: string;
  expiresAt: Date;
  adminNote?: string;
  quotedAt: Date;
  quotedBy?: string;
}

export interface IShippingQuoteRequest {
  _id: Types.ObjectId;
  quoteNo: string;

  userId?: Types.ObjectId | null;
  name: string;
  email: string;
  phone?: string;
  suiteId?: string | null;

  originCountry: string; // always AE for now
  destinationCountry: string; // ISO-2
  destinationCity?: string;
  destinationPostalCode?: string;
  packageCount: number;
  weightKg: number; // total actual weight across all packages
  dims?: { L?: number; W?: number; H?: number };
  contents?: string;
  declaredValueAED?: number;
  customerNote?: string;
  preferredSpeed?: "economy" | "standard" | "express" | null;
  packageIds?: Types.ObjectId[];

  status: QuoteStatus;
  offer?: IQuoteOffer | null;

  insuranceSelected?: boolean;
  totalAED?: number;
  stripeSessionId?: string | null;
  checkoutUrl?: string | null;
  paidAt?: Date | null;
  shipmentId?: Types.ObjectId | null;

  history: { at: Date; status: QuoteStatus; by?: string; note?: string }[];
  /** Where the customer came from (see lib/acquisition.ts). */
  acquisition?: any;

  // Follow-ups on sent quotes (see lib/quoteFollowUps.ts): stage 0-3 = reminders done so far.
  followUpStage?: number;
  nextFollowUpAt?: Date | null;
  followUps?: { at: Date; by?: string; channel: FollowUpChannel; note?: string }[];
  lostReason?: string;

  createdAt: Date;
  updatedAt: Date;
}

const OfferSchema = new Schema<IQuoteOffer>(
  {
    courier: { type: String, required: true, trim: true },
    service: { type: String, trim: true },
    shippingPriceAED: { type: Number, required: true, min: 0 },
    handlingFeeAED: { type: Number, default: 0, min: 0 },
    insuranceAvailable: { type: Boolean, default: false },
    insuranceFeeAED: { type: Number, default: 0, min: 0 },
    estimatedDelivery: { type: String, trim: true },
    expiresAt: { type: Date, required: true },
    adminNote: { type: String, trim: true },
    quotedAt: { type: Date, default: Date.now },
    quotedBy: { type: String, trim: true },
  },
  { _id: false }
);

const ShippingQuoteRequestSchema = new Schema<IShippingQuoteRequest>(
  {
    quoteNo: { type: String, required: true, unique: true, index: true },

    userId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    phone: { type: String, trim: true },
    suiteId: { type: String, trim: true, default: null },

    originCountry: { type: String, default: "AE", uppercase: true, trim: true },
    destinationCountry: { type: String, required: true, uppercase: true, trim: true },
    destinationCity: { type: String, trim: true },
    destinationPostalCode: { type: String, trim: true },
    packageCount: { type: Number, default: 1, min: 1, max: 50 },
    weightKg: { type: Number, required: true, min: 0.01 },
    dims: {
      L: { type: Number, min: 0 },
      W: { type: Number, min: 0 },
      H: { type: Number, min: 0 },
    },
    contents: { type: String, trim: true },
    declaredValueAED: { type: Number, min: 0 },
    customerNote: { type: String, trim: true },
    preferredSpeed: { type: String, enum: ["economy", "standard", "express", null], default: null },
    packageIds: [{ type: Schema.Types.ObjectId, ref: "Package" }],

    status: {
      type: String,
      enum: QUOTE_STATUSES,
      default: "pending",
      index: true,
    },
    offer: { type: OfferSchema, default: null },

    insuranceSelected: { type: Boolean, default: false },
    totalAED: { type: Number, min: 0 },
    stripeSessionId: { type: String, default: null, index: true, sparse: true },
    checkoutUrl: { type: String, default: null },
    paidAt: { type: Date, default: null },
    shipmentId: { type: Schema.Types.ObjectId, ref: "Shipment", default: null },

    acquisition: { type: Schema.Types.Mixed, default: null },
    history: {
      type: [
        {
          at: { type: Date, default: Date.now },
          status: { type: String, enum: QUOTE_STATUSES },
          by: String,
          note: String,
        },
      ],
      default: [],
    },

    followUpStage: { type: Number, default: 0, min: 0, max: 3 },
    nextFollowUpAt: { type: Date, default: null, index: true },
    followUps: {
      type: [
        {
          at: { type: Date, default: Date.now },
          by: String,
          channel: { type: String, enum: ["email", "whatsapp", "call", "other"], default: "other" },
          note: String,
        },
      ],
      default: [],
    },
    lostReason: { type: String, trim: true },
  },
  { timestamps: true }
);

ShippingQuoteRequestSchema.index({ status: 1, createdAt: -1 });

export const ShippingQuoteRequest =
  (mongoose.models.ShippingQuoteRequest as mongoose.Model<IShippingQuoteRequest>) ||
  mongoose.model<IShippingQuoteRequest>("ShippingQuoteRequest", ShippingQuoteRequestSchema);
