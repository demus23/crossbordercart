// lib/models/BuyForMeOrder.ts — "Buy For Me": CBC buys an item in the UAE for a customer.
// Flow: requested -> quoted -> paid (100% upfront via Stripe) -> purchased -> received -> shipped
// side exits: cancelled (admin), expired (quote past expiresAt)
// The customer views and pays through /buy-for-me/<orderNo>?t=<accessToken> — no login needed.
import mongoose, { Schema, Types } from "mongoose";

export type BfmStatus = "requested" | "quoted" | "paid" | "purchased" | "received" | "shipped" | "cancelled" | "expired";
export const BFM_STATUSES: BfmStatus[] = ["requested", "quoted", "paid", "purchased", "received", "shipped", "cancelled", "expired"];

export interface IBfmOffer {
  productCostAED: number; // total for the requested quantity
  serviceFeeAED: number;
  shippingDepositAED: number; // estimate; settled after packing and weighing
  note?: string;
  expiresAt: Date;
  quotedAt: Date;
  quotedBy?: string;
}

export interface IBuyForMeOrder {
  _id: Types.ObjectId;
  orderNo: string;
  accessToken: string;
  name: string;
  email: string;
  phone?: string;
  country: string; // destination country name
  description: string;
  productLink?: string;
  brandModel?: string;
  budget?: string;
  quantity: number;
  hasPhoto?: boolean;
  status: BfmStatus;
  offer?: IBfmOffer | null;
  totalAED?: number;
  stripeSessionId?: string | null;
  paidAt?: Date | null;
  shippingNote?: string; // e.g. courier + tracking number
  history: { at: Date; status: BfmStatus; by?: string; note?: string }[];
  /** Where the customer came from (see lib/acquisition.ts). */
  acquisition?: any;
  createdAt: Date;
  updatedAt: Date;
}

const OfferSchema = new Schema<IBfmOffer>(
  {
    productCostAED: { type: Number, required: true, min: 0 },
    serviceFeeAED: { type: Number, required: true, min: 0 },
    shippingDepositAED: { type: Number, default: 0, min: 0 },
    note: { type: String, trim: true },
    expiresAt: { type: Date, required: true },
    quotedAt: { type: Date, default: Date.now },
    quotedBy: { type: String, trim: true },
  },
  { _id: false }
);

const BuyForMeOrderSchema = new Schema<IBuyForMeOrder>(
  {
    orderNo: { type: String, required: true, unique: true, index: true },
    accessToken: { type: String, required: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true, index: true },
    phone: { type: String, trim: true },
    country: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    productLink: { type: String, trim: true },
    brandModel: { type: String, trim: true },
    budget: { type: String, trim: true },
    quantity: { type: Number, default: 1, min: 1, max: 999 },
    hasPhoto: { type: Boolean, default: false },
    status: { type: String, enum: BFM_STATUSES, default: "requested", index: true },
    offer: { type: OfferSchema, default: null },
    totalAED: { type: Number, min: 0 },
    stripeSessionId: { type: String, default: null },
    paidAt: { type: Date, default: null },
    shippingNote: { type: String, trim: true },
    acquisition: { type: Schema.Types.Mixed, default: null },
    history: {
      type: [{ at: { type: Date, default: Date.now }, status: { type: String, enum: BFM_STATUSES }, by: String, note: String }],
      default: [],
    },
  },
  { timestamps: true }
);

BuyForMeOrderSchema.index({ status: 1, createdAt: -1 });

export const BuyForMeOrder =
  (mongoose.models.BuyForMeOrder as mongoose.Model<IBuyForMeOrder>) ||
  mongoose.model<IBuyForMeOrder>("BuyForMeOrder", BuyForMeOrderSchema);
