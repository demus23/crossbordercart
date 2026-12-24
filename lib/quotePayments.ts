// lib/quotePayments.ts — mark a quote paid exactly once (webhook + success-page verify both call this).
// If the quote was already converted to a shipment (unpaid), that shipment is marked paid too.
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { Shipment } from "@/lib/models/Shipment";
import { emailQuotePaid } from "@/lib/quotes";

export async function markQuotePaid(quoteId: string, stripeSessionId?: string, opts: { notify?: boolean; by?: string } = {}) {
  const updated: any = await ShippingQuoteRequest.findOneAndUpdate(
    { _id: quoteId, status: { $ne: "paid" } },
    {
      $set: {
        status: "paid",
        paidAt: new Date(),
        ...(stripeSessionId ? { stripeSessionId } : {}),
      },
      $push: { history: { at: new Date(), status: "paid", by: opts.by || "stripe" } },
    },
    { new: true }
  ).lean();

  // null = already paid (or not found) -> no duplicate emails
  if (!updated) return null;

  if (updated.shipmentId) {
    try {
      await Shipment.updateOne(
        { _id: updated.shipmentId, isPaid: { $ne: true } },
        {
          $set: { isPaid: true, paymentStatus: "paid", paidAt: new Date(), paymentMethod: "stripe" },
          $push: { activity: { at: new Date(), type: "payment", payload: { source: "quote", quoteNo: updated.quoteNo, stripeSessionId } } },
        }
      );
    } catch (e) {
      console.error("[quotes] failed to mark linked shipment paid", e);
    }
  }

  if (opts.notify !== false) await emailQuotePaid(updated);
  return updated;
}
