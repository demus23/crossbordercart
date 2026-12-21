import type { NextApiRequest, NextApiResponse } from "next";
import getRawBody from "raw-body";
import Stripe from "stripe";

import dbConnect from "@/lib/dbConnect";
import { stripe } from "@/lib/stripe";
import { Activity } from "@/lib/models/Activity";
import { Payment } from "@/lib/models/Payment";
import { Shipment } from "@/lib/models/Shipment";

import { sendEmail } from "@/lib/email/resend";
import OrderConfirmationEmail from "@/emails/OrderConfirmation";
import { sendShipmentNotification } from "@/lib/notifications/sendShipmentNotification";
import { markQuotePaid } from "@/lib/quotePayments";
import { markBuyForMePaid } from "@/lib/buyForMe";
import { sendGa4Purchase } from "@/lib/ga4Server";

export const config = {
  api: { bodyParser: false },
};

const fromStripeAmount = (amount: number | null | undefined) =>
  (amount ?? 0) / 100;

async function markShipmentPaid({
  invoiceNo,
  shipmentId,
  stripeCheckoutSessionId,
  stripePaymentIntentId,
}: {
  invoiceNo: string;
  shipmentId?: string;
  stripeCheckoutSessionId?: string;
  stripePaymentIntentId?: string;
}) {
  let resolvedShipmentId = shipmentId;

  if (!resolvedShipmentId) {
    const paymentDoc: any = await Payment.findOne({ invoiceNo }).lean();
    resolvedShipmentId = paymentDoc?.shipmentId?.toString();
  }

  console.log("🔥 Resolved shipmentId:", resolvedShipmentId);

  if (!resolvedShipmentId) {
    console.warn("❌ No shipmentId found for invoice:", invoiceNo);
    return;
  }

  // checkout.session.completed and payment_intent.succeeded can both fire
  // for the same payment, and both call this function — check the paid
  // state *before* updating so we only notify on the actual
  // unpaid -> paid transition, not on every event that lands here.
  const beforeShipment: any = await Shipment.findById(resolvedShipmentId).select("isPaid").lean();
  const wasAlreadyPaid = Boolean(beforeShipment?.isPaid);

  const updatedShipment = await Shipment.findByIdAndUpdate(
    resolvedShipmentId,
    {
      $set: {
        paymentStatus: "paid",
        isPaid: true,
        paidAt: new Date(),
        invoiceNo,
        stripeCheckoutSessionId,
        stripePaymentIntentId,
      },
    },
    { new: true }
  ).exec();

  if (updatedShipment) {
  updatedShipment.activity = updatedShipment.activity || [];

  updatedShipment.activity.push({
    at: new Date(),
    type: "payment_received",
    payload: {
      invoiceNo,
      stripeCheckoutSessionId,
      stripePaymentIntentId,
    },
  });

  await updatedShipment.save();

  if (!wasAlreadyPaid) {
    await sendShipmentNotification("payment_confirmed", {
      userId: updatedShipment.userId,
      context: { trackingNumber: updatedShipment.trackingNumber },
    });
  }
}

  console.log("✅ Shipment auto-paid:", updatedShipment?._id);
}

async function getEmailNameAndItemsFromPI(
  pi: Stripe.PaymentIntent
): Promise<{
  email?: string;
  name?: string;
  items: { name: string; qty: number }[];
}> {
  let email: string | undefined =
    (pi.receipt_email as string | null) || undefined;
  let name: string | undefined;
  let items: { name: string; qty: number }[] = [];

  try {
    const sessions = await stripe.checkout.sessions.list({
      payment_intent: pi.id,
      limit: 1,
    });

    const cs = sessions.data[0];

    if (cs) {
      email =
        email ||
        cs.customer_details?.email ||
        cs.customer_email ||
        undefined;

      name = cs.customer_details?.name || name;

      const li = await stripe.checkout.sessions.listLineItems(cs.id);

      items = li.data.map((d) => ({
        name: d.description || "Item",
        qty: d.quantity || 1,
      }));
    }
  } catch {}

  return { email, name, items };
}

/**
 * GA4 `purchase` once per paid invoice/quote, whichever Stripe event arrives first
 * (checkout.session.completed and payment_intent.succeeded can both fire).
 * Logged as sent ONLY when Google accepted it (details.delivered: true); otherwise it's
 * logged as pending so /api/admin/ga4-backfill can send it later.
 * Never throws — analytics must not affect payment processing.
 */
async function recordGa4Purchase(opts: {
  transactionId: string;
  amountMinor: number | null | undefined;
  currency: string | null | undefined;
  itemName: string;
  clientKey?: string;
  meta?: Stripe.Metadata | null; // carries ga_client_id / ga_session_id from checkout
}) {
  try {
    const sent = await Activity.exists({
      action: "ga4.purchase.sent",
      entity: "payment",
      entityId: opts.transactionId,
      "details.delivered": true,
    });
    if (sent) return;
    const delivered = await sendGa4Purchase({
      transactionId: opts.transactionId,
      value: fromStripeAmount(opts.amountMinor),
      currency: (opts.currency || "aed").toUpperCase(),
      itemName: opts.itemName,
      gaClientId: opts.meta?.ga_client_id,
      gaSessionId: opts.meta?.ga_session_id,
      clientKey: opts.clientKey,
    });
    await Activity.updateOne(
      { action: "ga4.purchase.sent", entity: "payment", entityId: opts.transactionId },
      {
        $set: {
          details: {
            amountMinor: opts.amountMinor,
            currency: opts.currency,
            itemName: opts.itemName,
            clientKey: opts.clientKey || null,
            gaClientId: opts.meta?.ga_client_id || null,
            gaSessionId: opts.meta?.ga_session_id || null,
            delivered,
          },
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
  } catch (e) {
    console.warn("[stripe webhook] GA4 purchase skipped:", (e as Error).message);
  }
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse
) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).send("Method Not Allowed");
  }

  const sig = req.headers["stripe-signature"] as string | undefined;
  if (!sig) return res.status(400).send("Missing Stripe-Signature");

  const endpointSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!endpointSecret) {
    return res.status(500).send("Missing STRIPE_WEBHOOK_SECRET");
  }

  let event: Stripe.Event;

  try {
    const buf = await getRawBody(req);
    event = stripe.webhooks.constructEvent(buf, sig, endpointSecret);
  } catch (err: any) {
    console.error("Webhook signature failed:", err?.message);
    return res.status(400).send("Invalid signature");
  }

  await dbConnect();

  try {
    console.log("🔥 STRIPE WEBHOOK RECEIVED:", event.type);

    const alreadyProcessed = await Activity.exists({
      action: "stripe.event.processed",
      entity: "stripe",
      entityId: event.id,
    });

    if (alreadyProcessed) {
      return res.status(200).json({ received: true, duplicate: true });
    }

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const cs = event.data.object as Stripe.Checkout.Session;

        // Manual shipping quotes (pages/api/quotes/[id]/accept.ts) — separate flow.
        if (cs.metadata?.purpose === "shipping_quote" && cs.metadata?.quoteRequestId) {
          if (cs.payment_status === "paid") {
            await markQuotePaid(cs.metadata.quoteRequestId, cs.id);
            await recordGa4Purchase({
              transactionId: `quote-${cs.metadata.quoteRequestId}`,
              amountMinor: cs.amount_total,
              currency: cs.currency,
              itemName: "Shipping quote",
              clientKey: cs.metadata?.userId || cs.customer_details?.email || undefined,
              meta: cs.metadata,
            });
          }
          break;
        }

        // Buy For Me orders (pages/api/buy-for-me/[orderNo]/pay.ts) — separate flow.
        if (cs.metadata?.purpose === "buy_for_me" && cs.metadata?.buyForMeOrderId) {
          if (cs.payment_status === "paid") {
            await markBuyForMePaid(
              cs.metadata.buyForMeOrderId,
              cs.id,
              cs.amount_total != null ? fromStripeAmount(cs.amount_total) : undefined
            );
            await recordGa4Purchase({
              transactionId: `bfm-${cs.metadata.buyForMeOrderId}`,
              amountMinor: cs.amount_total,
              currency: cs.currency,
              itemName: "Buy For Me",
              clientKey: cs.customer_details?.email || undefined,
              meta: cs.metadata,
            });
          }
          break;
        }

        const invoiceNo = cs.metadata?.invoiceNo;
        const shipmentId = cs.metadata?.shipmentId;

        console.log("🔥 CHECKOUT METADATA:", cs.metadata);

        if (!invoiceNo) {
          // Not a CBC invoice (e.g. a Payment Link made in the Stripe dashboard): still count
          // the revenue in GA4. Keyed on the PaymentIntent so payment_intent.succeeded can't double it.
          console.warn("Checkout session without invoiceNo:", cs.id);
          if (cs.mode === "payment" && cs.payment_status === "paid" && (cs.amount_total || 0) > 0) {
            const piId = typeof cs.payment_intent === "string" ? cs.payment_intent : cs.payment_intent?.id;
            await recordGa4Purchase({
              transactionId: `stripe-${piId || cs.id}`,
              amountMinor: cs.amount_total,
              currency: cs.currency,
              itemName: cs.payment_link ? "Stripe payment link" : "Stripe payment",
              clientKey: cs.customer_details?.email || undefined,
              meta: cs.metadata,
            });
          }
          break;
        }

        const paymentIntentId =
          typeof cs.payment_intent === "string"
            ? cs.payment_intent
            : undefined;

        await Payment.updateOne(
          { invoiceNo },
          {
            $set: {
              status: "succeeded",
              stripeCheckoutSessionId: cs.id,
              stripePaymentIntentId: paymentIntentId,
              paidAt: new Date(),
            },
          }
        ).exec();

        await markShipmentPaid({
          invoiceNo,
          shipmentId,
          stripeCheckoutSessionId: cs.id,
          stripePaymentIntentId: paymentIntentId,
        });

        if (cs.payment_status === "paid") {
          await recordGa4Purchase({
            transactionId: invoiceNo,
            amountMinor: cs.amount_total,
            currency: cs.currency,
            itemName: "Shipment",
            clientKey: cs.metadata?.userId || cs.customer_details?.email || undefined,
            meta: cs.metadata,
          });
        }

        await Activity.create({
          action: "checkout.completed",
          entity: "payment",
          entityId: invoiceNo,
          details: {
            checkoutSessionId: cs.id,
            paymentIntentId,
            shipmentId,
          },
          createdAt: new Date(),
        });

        break;
      }

      case "payment_intent.succeeded": {
        const pi = event.data.object as Stripe.PaymentIntent;

        // Quote payments are handled on checkout.session.completed.
        if (pi.metadata?.purpose === "shipping_quote" || pi.metadata?.purpose === "buy_for_me") break;

        const invoiceNo = pi.metadata?.invoiceNo;
        const shipmentId = pi.metadata?.shipmentId;

        console.log("🔥 PI METADATA:", pi.metadata);

        if (!invoiceNo) {
          // Not a CBC invoice: still count the revenue in GA4 (same key as the checkout branch).
          console.warn("payment_intent.succeeded without invoiceNo:", pi.id);
          await recordGa4Purchase({
            transactionId: `stripe-${pi.id}`,
            amountMinor: pi.amount_received ?? pi.amount,
            currency: pi.currency,
            itemName: "Stripe payment",
            clientKey: pi.receipt_email || (typeof pi.customer === "string" ? pi.customer : undefined),
            meta: pi.metadata,
          });
          break;
        }

        let receiptUrl: string | undefined;
        let brand: string | undefined;
        let last4: string | undefined;

        if (pi.latest_charge) {
          const chargeId =
            typeof pi.latest_charge === "string"
              ? pi.latest_charge
              : pi.latest_charge.id;

          const ch = await stripe.charges.retrieve(chargeId);
          receiptUrl = ch.receipt_url || undefined;

          const pmCard = ch.payment_method_details?.card;
          brand = pmCard?.brand || undefined;
          last4 = pmCard?.last4 || undefined;
        }

        await Payment.updateOne(
          { invoiceNo },
          {
            $set: {
              status: "succeeded",
              amountPaid: fromStripeAmount(pi.amount_received ?? pi.amount),
              currency: (pi.currency || "aed").toUpperCase(),
              method: { type: "card", brand, last4 },
              stripePaymentIntentId: pi.id,
              receiptUrl,
              paidAt: new Date(),
            },
          }
        ).exec();

        await markShipmentPaid({
          invoiceNo,
          shipmentId,
          stripePaymentIntentId: pi.id,
        });

        await recordGa4Purchase({
          transactionId: invoiceNo,
          amountMinor: pi.amount_received ?? pi.amount,
          currency: pi.currency,
          itemName: "Shipment",
          clientKey: pi.metadata?.userId || (typeof pi.customer === "string" ? pi.customer : undefined),
          meta: pi.metadata,
        });

        await Activity.create({
          action: "payment.succeeded",
          entity: "payment",
          entityId: invoiceNo,
          details: {
            paymentIntentId: pi.id,
            receiptUrl,
            shipmentId,
          },
          createdAt: new Date(),
        });

        const orderId = invoiceNo;
        const { email, name, items } = await getEmailNameAndItemsFromPI(pi);

        const alreadySent = await Activity.exists({
          action: "email.order_confirmation.sent",
          entity: "payment",
          entityId: orderId,
        });

        if (!alreadySent && email) {
          const appUrl = process.env.APP_URL || "http://localhost:3000";
          const trackUrl = `${appUrl}/track?invoiceNo=${encodeURIComponent(
            invoiceNo
          )}`;

          try {
            await sendEmail({
              to: email,
              subject: `Order #${orderId} confirmed`,
              from: "Cross Border Cart <no-reply@crossbordercart.com>",
              react: OrderConfirmationEmail({
                customerName: name,
                orderId,
                amount: fromStripeAmount(pi.amount_received ?? pi.amount),
                currency: (pi.currency || "AED").toUpperCase(),
                items,
                trackUrl,
                brandName: "Cross Border Cart",
                brandUrl: "https://crossbordercart.com",
                supportEmail: "support@crossbordercart.com",
              }),
            });

            await Activity.create({
              action: "email.order_confirmation.sent",
              entity: "payment",
              entityId: orderId,
              details: { to: email, paymentIntentId: pi.id },
              createdAt: new Date(),
            });
          } catch (err) {
            console.error("[stripe webhook] email failed:", err);
          }
        }

        break;
      }

      case "payment_intent.payment_failed": {
        const pi = event.data.object as Stripe.PaymentIntent;
        const invoiceNo = pi.metadata?.invoiceNo;

        if (!invoiceNo) {
          console.warn("❌ payment_intent.payment_failed missing invoiceNo:", pi.id);
          break;
        }

        await Payment.updateOne(
          { invoiceNo, status: { $ne: "succeeded" } },
          { $set: { status: "failed" } }
        ).exec();

        await Activity.create({
          action: "payment.failed",
          entity: "payment",
          entityId: invoiceNo,
          details: { paymentIntentId: pi.id },
          createdAt: new Date(),
        });

        break;
      }

      case "charge.refunded":
      case "refund.created":
      case "refund.updated": {
        const obj = event.data.object as any;

        let invoiceNo: string | undefined = obj?.metadata?.invoiceNo;

        if (!invoiceNo && obj?.payment_intent) {
          try {
            const pi = await stripe.paymentIntents.retrieve(obj.payment_intent);
            invoiceNo = pi.metadata?.invoiceNo;
          } catch {}
        }

        if (!invoiceNo) {
          console.warn("❌ Refund event missing invoiceNo:", event.type);
          break;
        }

        const paymentDoc: any = await Payment.findOne({ invoiceNo }).lean();
        if (!paymentDoc) {
          console.warn("❌ Payment not found for refund invoice:", invoiceNo);
          break;
        }

        let refundedAmount = 0;
        let paymentStatus: "refunded" | "partially_refunded" = "refunded";

        if (event.type === "charge.refunded") {
          refundedAmount = fromStripeAmount(obj.amount_refunded || 0);

          const originalAmountMinor = Number(obj.amount || 0);
          const refundedAmountMinor = Number(obj.amount_refunded || 0);

          if (
            refundedAmountMinor > 0 &&
            refundedAmountMinor < originalAmountMinor
          ) {
            paymentStatus = "partially_refunded";
          } else {
            paymentStatus = "refunded";
          }
        } else {
          refundedAmount = fromStripeAmount(obj.amount || 0);
        }

        await Payment.updateOne(
          {
            invoiceNo,
            status: { $in: ["succeeded", "partially_refunded", "refunded"] },
          },
          {
            $set: {
              status: paymentStatus,
              refundedAmount,
              refundedAt: new Date(),
              stripeRefundId: obj.id,
            },
          }
        ).exec();

        if (paymentDoc.shipmentId) {
          await Shipment.findByIdAndUpdate(paymentDoc.shipmentId, {
            $set: {
              isPaid: paymentStatus === "partially_refunded",
              paymentStatus:
                paymentStatus === "partially_refunded"
                  ? "paid"
                  : "refunded",
            },
          }).exec();

          await Activity.create({
            action: "shipping.refunded",
            entity: "shipping",
            entityId: String(paymentDoc.shipmentId),
            details: {
              invoiceNo,
              refundId: obj.id,
              status: paymentStatus,
            },
            createdAt: new Date(),
          });
        }

        await Activity.create({
          action: "refund.webhook",
          entity: "payment",
          entityId: invoiceNo,
          details: {
            refundId: obj.id,
            refundedAmount,
            status: paymentStatus,
          },
          createdAt: new Date(),
        });

        break;
      }

      default:
        console.log("Unhandled Stripe event:", event.type);
        break;
    }

    await Activity.create({
      action: "stripe.event.processed",
      entity: "stripe",
      entityId: event.id,
      details: { type: event.type },
      createdAt: new Date(),
    });

    return res.status(200).json({ received: true });
  } catch (err: any) {
    console.error("Webhook handler error:", err);
    return res.status(500).json({
      received: false,
      error: err?.message || "Webhook handler failed",
    });
  }
}