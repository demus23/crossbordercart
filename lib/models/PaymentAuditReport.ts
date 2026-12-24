// lib/models/PaymentAuditReport.ts — a saved run of the historical payment audit
// (Stripe vs CBC records vs GA4). Read-only snapshot: fixes can only be applied from a
// report younger than 24 hours, row by row, and each row is re-checked live first.
// Kept 60 days.
import mongoose, { Schema } from "mongoose";

export interface IPaymentAuditReport {
  createdBy?: string | null;
  since: Date;
  until: Date;
  livemode?: boolean | null;
  truncated: boolean;
  summary: any;
  rows: any[];
  reverse: any[]; // CBC payments marked paid that weren't found in Stripe for this range
  applied: { at: Date; by?: string | null; key: string; action: string; outcome: string }[];
  createdAt: Date;
}

const PaymentAuditReportSchema = new Schema<IPaymentAuditReport>({
  createdBy: { type: String, default: null },
  since: { type: Date, required: true },
  until: { type: Date, required: true },
  livemode: { type: Boolean, default: null },
  truncated: { type: Boolean, default: false },
  summary: { type: Schema.Types.Mixed, default: {} },
  rows: { type: Schema.Types.Mixed, default: [] }, // array of audit rows
  reverse: { type: Schema.Types.Mixed, default: [] },
  applied: { type: [{ at: Date, by: String, key: String, action: String, outcome: String }], default: [] },
  createdAt: { type: Date, default: Date.now, expires: 60 * 86400 },
});

export const PaymentAuditReport =
  (mongoose.models.PaymentAuditReport as mongoose.Model<IPaymentAuditReport>) ||
  mongoose.model<IPaymentAuditReport>("PaymentAuditReport", PaymentAuditReportSchema);
