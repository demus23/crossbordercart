// lib/models/WhatsAppLead.ts — a WhatsApp chat started from the website, identified only by
// the short ref added to the message ("CBC-K7Q3P"). Holds the visit source and GA ids of
// that visit — no name, phone or message text. Deleted automatically after 180 days.
// When the admin creates a payment link for that customer, they type the ref and the
// invoice inherits this source.
import mongoose, { Schema } from "mongoose";

export interface IWhatsAppLead {
  ref: string;
  page?: string | null;
  acquisition?: any;
  usedOn?: { kind: string; reference: string; at: Date }[];
  createdAt: Date;
}

const WhatsAppLeadSchema = new Schema<IWhatsAppLead>({
  ref: { type: String, required: true, unique: true },
  page: { type: String, default: null },
  acquisition: { type: Schema.Types.Mixed, default: null },
  usedOn: { type: [{ kind: String, reference: String, at: Date }], default: [] },
  createdAt: { type: Date, default: Date.now, expires: 180 * 86400 },
});

export const WhatsAppLead =
  (mongoose.models.WhatsAppLead as mongoose.Model<IWhatsAppLead>) ||
  mongoose.model<IWhatsAppLead>("WhatsAppLead", WhatsAppLeadSchema);

export { WHATSAPP_REF_RE, normaliseWhatsAppRef } from "@/lib/whatsappRef";
