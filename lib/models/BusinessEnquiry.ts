// lib/models/BusinessEnquiry.ts — B2B leads from /business. Pipeline:
// new -> contacted -> proposal_sent -> won | lost
import mongoose, { Schema, Types } from "mongoose";

export type EnquiryStatus = "new" | "contacted" | "proposal_sent" | "won" | "lost";
export const ENQUIRY_STATUSES: EnquiryStatus[] = ["new", "contacted", "proposal_sent", "won", "lost"];

export interface IBusinessEnquiry {
  _id: Types.ObjectId;
  company: string;
  name: string;
  email: string;
  phone?: string;
  country: string;
  volume: string;
  services: string[];
  message?: string;
  status: EnquiryStatus;
  monthlyValueAED?: number | null; // expected or agreed monthly revenue
  notes?: string;
  nextActionAt?: Date | null;
  history: { at: Date; status: EnquiryStatus; by?: string; note?: string }[];
  /** Where the customer came from (see lib/acquisition.ts). */
  acquisition?: any;
  createdAt: Date;
  updatedAt: Date;
}

const BusinessEnquirySchema = new Schema<IBusinessEnquiry>(
  {
    company: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    country: { type: String, required: true, trim: true },
    volume: { type: String, trim: true },
    services: { type: [String], default: [] },
    message: { type: String, trim: true },
    status: { type: String, enum: ENQUIRY_STATUSES, default: "new", index: true },
    monthlyValueAED: { type: Number, min: 0, default: null },
    notes: { type: String, trim: true },
    nextActionAt: { type: Date, default: null },
    acquisition: { type: Schema.Types.Mixed, default: null },
    history: {
      type: [{ at: { type: Date, default: Date.now }, status: { type: String, enum: ENQUIRY_STATUSES }, by: String, note: String }],
      default: [],
    },
  },
  { timestamps: true }
);

BusinessEnquirySchema.index({ status: 1, createdAt: -1 });

export const BusinessEnquiry =
  (mongoose.models.BusinessEnquiry as mongoose.Model<IBusinessEnquiry>) ||
  mongoose.model<IBusinessEnquiry>("BusinessEnquiry", BusinessEnquirySchema);
