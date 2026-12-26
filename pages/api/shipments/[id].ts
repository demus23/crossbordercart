// pages/api/shipments/[id].ts
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import dbConnect from "@/lib/db";
import PackageModel from "@/lib/models/Package";
import { courierSlug } from "@/lib/rateLookup";
import { Shipment } from "@/lib/models/Shipment";
import FxRate from "@/lib/models/FxRate";
import { registerAfterShipTracking } from "@/lib/aftership";
import { emailShipmentStatus } from "@/lib/notifications/shipmentStatusEmail";

type Sessionish = { user?: { id?: string; role?: string | null } } | null;

const FALLBACK_RATES: Record<string, number> = { USD: 0.2723, GBP: 0.2139 };

// Only allow these shipment fields to be updated
const allowed = [
  "status",
  "paymentStatus",
  "trackingNumber",
  "carrier",
  "carrierSlug",
  "service",
  "speed",
  "from",
  "to",
  "weightKg",
  "dims",
  "priceAED",
  "currency",
  "estimatedDelivery",
  "courierCostAED",
] as const;
type Allowed = (typeof allowed)[number];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  // Admin only: this endpoint returns internal pricing (courier cost, rate snapshot)
  // and can change price/payment/tracking. It was previously unauthenticated.
  const session = (await getServerSession(req, res, authOptions as any)) as Sessionish;
  if (!session?.user?.id || !["admin", "superadmin"].includes(String(session.user.role || ""))) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  await dbConnect();

  const { id } = req.query as { id: string };

  if (req.method === "GET") {
    // Optional currency display: ?currency=USD|GBP|AED (default AED)
    const displayCurrency = String(req.query.currency || "AED").toUpperCase();

    const sh = await Shipment.findById(id)
  .select("+courierCostAED +ratesSnapshot")
  .populate({
    path: "packageIds",
    select:
      "tracking courier weightKg value status shipmentTracking shipmentId",
  })
  .populate({
    path: "userId",
    select:
      "name email phone suiteId addresses",
  })
  .lean();
  
    if (!sh) return res.status(404).json({ ok: false, error: "Shipment not found" });

    // Load FX (AED base)
    let rates: Record<string, number> = { ...FALLBACK_RATES };
    const fx = await FxRate.findOne({ base: "AED" }).lean();
    if (fx && typeof fx === "object" && "rates" in fx && fx.rates) {
      rates = { ...rates, ...(fx.rates as Record<string, number>) };
    }

    const priceAED = (sh as any).priceAED ?? 0;
    const convert = (amt: number, cur: string): number => {
      if (cur === "AED") return amt;
      const r = rates[cur];
      if (!r || !Number.isFinite(r)) return amt; // fallback to AED if missing
      return Math.round(amt * r * 100) / 100;
    };

    const price = {
      AED: priceAED,
      [displayCurrency]: convert(priceAED, displayCurrency),
    };

    const shipment: any = sh;

return res.json({
  ok: true,

  shipment,

  customer: shipment.userId || null,

  packages: shipment.packageIds || [],

  totals: {
    packageCount:
      shipment.packageIds?.length || 0,

    totalWeight:
      shipment.weightKg || 0,

    shippingPriceAED:
      shipment.priceAED || 0,

    paymentStatus:
      shipment.paymentStatus || "unpaid",

    shipmentStatus:
      shipment.status,
  },

  price,

  displayCurrency,
});
  }

  if (req.method === "PATCH") {
    // Build a $set object only with allowed keys
    const body = (req.body ?? {}) as Record<string, unknown>;
    const $set: Partial<Record<Allowed, unknown>> = {};
    for (const k of allowed) {
      if (Object.prototype.hasOwnProperty.call(body, k)) {
        $set[k] = body[k];
      }
    }

    const existing = await Shipment.findById(id);

if (!existing) {
  return res.status(404).json({
    ok: false,
    error: "Shipment not found",
  });
}



    // Tracking added/changed after creation: fill the AfterShip slug, log it, sync packages.
    const trackingChanged =
      ("trackingNumber" in $set && String($set.trackingNumber || "").trim() !== String(existing.trackingNumber || "")) ||
      ("carrier" in $set && String($set.carrier || "") !== String(existing.carrier || ""));
    if ("trackingNumber" in $set) $set.trackingNumber = String($set.trackingNumber || "").trim() || existing.trackingNumber;
    if (trackingChanged && !body.carrierSlug) {
      $set.carrierSlug = courierSlug(String($set.carrier ?? existing.carrier ?? "")) || null;
    }

    const update: any = { $set };
    const activity: any[] = [];
    if (body.status && body.status !== existing.status) {
      activity.push({ at: new Date(), type: "status_changed", payload: { from: existing.status, to: body.status } });
    }
    if (trackingChanged) {
      activity.push({
        at: new Date(),
        type: "tracking",
        payload: {
          by: session.user?.id,
          from: existing.trackingNumber,
          to: $set.trackingNumber ?? existing.trackingNumber,
          carrier: $set.carrier ?? existing.carrier,
        },
      });
    }
    if (activity.length) update.$push = { activity: { $each: activity } };

    const sh = await Shipment.findByIdAndUpdate(id, update, { new: true })
      .select("+courierCostAED")
      .lean();
    if (!sh) return res.status(404).json({ ok: false, error: "Shipment not found" });

    if (body.status === "delivered" && existing.status !== "delivered") {
      const { sendTrustpilotInvite } = await import("@/lib/trustpilot");
      await sendTrustpilotInvite({ userId: (sh as any).userId, trackingNumber: (sh as any).trackingNumber });
    }

    if (trackingChanged) {
      await PackageModel.updateMany(
        { shipmentId: (sh as any)._id },
        { $set: { shipmentTracking: (sh as any).trackingNumber, shipmentCarrier: (sh as any).carrier || null } }
      );
    }

    // Courier tracking saved → ask AfterShip to follow it, so status updates itself.
    let aftership: { registered: boolean; already?: boolean; error?: string } | null = null;
    if (trackingChanged) {
      aftership = await registerAfterShipTracking({
        trackingNumber: String((sh as any).trackingNumber || ""),
        slug: (sh as any).carrierSlug || null,
        shipmentId: String((sh as any)._id),
        title: `CBC shipment ${(sh as any).trackingNumber}`,
      });
    }

    // Status changed here → tell the customer (once per status).
    let emailed = null;
    if (body.status && body.status !== existing.status) {
      emailed = await emailShipmentStatus((sh as any)._id, String(body.status));
    }

    return res.json({ ok: true, shipment: sh, aftership, emailed });
  }

  return res.status(405).json({ ok: false, error: "Method not allowed" });
}
