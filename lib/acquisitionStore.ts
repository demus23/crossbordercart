// lib/acquisitionStore.ts — find the stored visit source for a customer, invoice or order,
// and decide which one an admin-created invoice should carry.
//
// Order of preference for an invoice the admin creates (e.g. a WhatsApp customer):
//   1. the WhatsApp ref the admin typed (the website visit that started the chat)
//   2. the admin's own "came from" choice
//   3. the quote this shipment came from
//   4. the customer's account (recorded at signup)
// Admin requests never read the admin's own browser cookies.
import { Types } from "mongoose";
import UserModel from "@/lib/models/User";
import { Payment } from "@/lib/models/Payment";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { WhatsAppLead } from "@/lib/models/WhatsAppLead";
import { normaliseWhatsAppRef } from "@/lib/whatsappRef";
import { Acquisition, manualAcquisition, pickAcquisition } from "@/lib/acquisition";

export async function acquisitionForUser(userId: unknown): Promise<Acquisition | null> {
  if (!userId || !Types.ObjectId.isValid(String(userId))) return null;
  const u: any = await UserModel.findById(String(userId)).select("acquisition").lean();
  return u?.acquisition ? { ...u.acquisition, via: "account" } : null;
}

export class UnknownWhatsAppRef extends Error {}

/** The visit behind a WhatsApp ref. Throws UnknownWhatsAppRef if the ref doesn't exist. */
export async function acquisitionFromWhatsAppRef(ref: unknown): Promise<Acquisition> {
  const code = normaliseWhatsAppRef(ref);
  if (!code) throw new UnknownWhatsAppRef(`"${String(ref || "")}" isn't a CBC WhatsApp ref (looks like CBC-K7Q3P)`);
  const lead: any = await WhatsAppLead.findOne({ ref: code }).lean();
  if (!lead) throw new UnknownWhatsAppRef(`WhatsApp ref ${code} not found (refs expire after 180 days)`);
  const web: Acquisition | null = lead.acquisition || null;
  const wa = { channel: "WhatsApp", source: "website WhatsApp button", landing: lead.page || undefined };
  return {
    first: web?.first || wa,
    last: wa,
    gaClientId: web?.gaClientId || null,
    gaSessionId: null, // that visit is over; GA4 can't attach a late purchase to it
    via: "whatsapp_ref",
    whatsappRef: code,
    capturedAt: new Date(),
  };
}

/** Note on the lead which invoice used it (audit; never blocks). */
export async function markWhatsAppRefUsed(ref: unknown, kind: string, reference: string) {
  const code = normaliseWhatsAppRef(ref);
  if (!code) return;
  try {
    await WhatsAppLead.updateOne({ ref: code }, { $push: { usedOn: { kind, reference, at: new Date() } } });
  } catch (e) {
    console.warn("[acquisition] could not mark WhatsApp ref used", (e as Error)?.message);
  }
}

/**
 * Source to store on a new admin-created invoice. Call BEFORE creating the invoice:
 * a mistyped WhatsApp ref throws UnknownWhatsAppRef so the admin can fix it.
 */
export async function acquisitionForNewInvoice(opts: {
  userId?: unknown;
  shipmentId?: unknown;
  whatsappRef?: unknown;
  manualChannel?: unknown;
  manualNote?: unknown;
}): Promise<Acquisition | null> {
  const fromRef = String(opts.whatsappRef || "").trim() ? await acquisitionFromWhatsAppRef(opts.whatsappRef) : null;
  const manual = manualAcquisition(opts.manualChannel, opts.manualNote);
  let fromQuote: Acquisition | null = null;
  if (!fromRef && !manual && opts.shipmentId && Types.ObjectId.isValid(String(opts.shipmentId))) {
    const q: any = await ShippingQuoteRequest.findOne({ shipmentId: String(opts.shipmentId) }).select("acquisition").lean();
    fromQuote = q?.acquisition ? { ...q.acquisition, via: "quote" } : null;
  }
  const fromAccount = !fromRef && !manual && !fromQuote ? await acquisitionForUser(opts.userId) : null;
  return pickAcquisition(fromRef, manual, fromQuote, fromAccount);
}

/** Source already stored for an invoice (its own, else the customer's account). */
export async function acquisitionForInvoice(invoiceNo: string): Promise<Acquisition | null> {
  const p: any = await Payment.findOne({ invoiceNo }).select("metadata user").lean();
  return pickAcquisition(p?.metadata?.acquisition, await acquisitionForUser(p?.user));
}
