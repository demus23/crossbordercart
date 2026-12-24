// pages/api/shipments/new.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import mongoose from "mongoose";
import { dbConnect } from "@/lib/mongoose";
import { Shipment, ShipmentStatus } from "@/lib/models/Shipment";
import PackageModel from "@/lib/models/Package";
import { courierKey, courierSlug, priceForCourier } from "@/lib/rateLookup";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";


type Address = {
  name?: string;
  line1: string;
  line2?: string;
  city: string;
  postalCode?: string;
  country: string;
  phone?: string;
  email?: string;
};

type Body = Partial<{
  from: Address;
  to: Address;
  packageIds: string[];
  packageId: string;
  userId: string;
  parcel: {
    weight?: number;
    length?: number;
    width?: number;
    height?: number;
  };
  weightKg: number;
  dims: {
    L?: number;
    W?: number;
    H?: number;
    length?: number;
    width?: number;
    height?: number;
  };
  speed: string;
  carrier: string;
  carrierSlug: string;
  service: string;
  trackingNumber: string;
  status: ShipmentStatus | string;
  priceAED: number;
  customerEmail: string;
  currency: string;

  // Pricing mode
  pricingMode: "automatic" | "manual";
  courierCostAED: number;
  shippingPriceAED: number;
  handlingFeeAED: number;
  estimatedDelivery: string;

  // Convert a shipping quote into this shipment
  quoteRequestId: string;

  // Payment: "online" = unpaid, pay by link/quote later; otherwise recorded manually as paid
  paymentMethod: "online" | "stripe" | "ziina" | "bank_transfer" | "cash";
  manualPaymentRef: string;
}>;

function generateTrackingNumber() {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  const random = Math.floor(1000 + Math.random() * 9000);
  return `CBC-${y}${m}${d}-${random}`;
}

function isValidObjectId(id: string) {
  return mongoose.Types.ObjectId.isValid(id);
}

function normalizeCountryCode(country?: string) {
  const value = String(country || "").trim().toUpperCase();

  const map: Record<string, string> = {
    KENYA: "KE",
    KE: "KE",
    UGANDA: "UG",
    UG: "UG",
    ETHIOPIA: "ET",
    ET: "ET",
    "SOUTH SUDAN": "SS",
    SS: "SS",
    UAE: "AE",
    "UNITED ARAB EMIRATES": "AE",
    AE: "AE",
  };

  return map[value] || value;
}

async function findPackage(input: string) {
  const value = input.trim();
  if (!value) return null;

  if (isValidObjectId(value)) {
    const byId = await PackageModel.findById(value).lean();
    if (byId) return byId as any;
  }

  return PackageModel.findOne({
    $or: [
      { tracking: value },
      { trackingNumber: value },
      { carrierTrackingNumber: value },
      { courierTrackingNumber: value },
      { trackingNo: value },
    ],
  }).lean() as any;
}

const money = (v: any): number | null => {
  if (v === "" || v == null) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(2)) : NaN;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await getServerSession(req, res, authOptions as any);
  const role = session?.user?.role;

  if (!session?.user?.id || !["admin", "superadmin"].includes(role)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  if (req.method !== "POST") {
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  await dbConnect();

  try {
    const body = req.body as Body;
    const { from, to } = body;
    const adminEmail = String(session.user.email || "admin");

    if (!from || !to) {
      return res.status(400).json({ ok: false, error: "Both from and to addresses are required." });
    }

    let weight: number | undefined;
    let length: number | undefined;
    let width: number | undefined;
    let height: number | undefined;

    if (body.parcel?.weight != null && body.parcel.length != null && body.parcel.width != null && body.parcel.height != null) {
      weight = Number(body.parcel.weight);
      length = Number(body.parcel.length);
      width = Number(body.parcel.width);
      height = Number(body.parcel.height);
    } else if (body.weightKg != null && body.dims) {
      weight = Number(body.weightKg);
      length = Number(body.dims.length ?? body.dims.L);
      width = Number(body.dims.width ?? body.dims.W);
      height = Number(body.dims.height ?? body.dims.H);
    }

    if (!weight || !length || !width || !height) {
      return res.status(400).json({ ok: false, error: "Invalid parcel - weight, length, width, height are required." });
    }

    const currency = (body.currency || "AED").toUpperCase();
    const status = (body.status as ShipmentStatus) || ("draft" as ShipmentStatus);
    const pricingMode = body.pricingMode === "manual" ? "manual" : "automatic";
    const destinationCode = normalizeCountryCode(to.country);
    to.country = destinationCode;

    /* ── Optional: converting a shipping quote ── */
    let quote: any = null;
    if (body.quoteRequestId) {
      if (!isValidObjectId(body.quoteRequestId)) {
        return res.status(400).json({ ok: false, error: "Invalid quote id." });
      }
      quote = await ShippingQuoteRequest.findById(body.quoteRequestId);
      if (!quote) return res.status(404).json({ ok: false, error: "Quote not found." });
      if (quote.shipmentId) {
        return res.status(409).json({ ok: false, error: `Quote ${quote.quoteNo} is already linked to a shipment.` });
      }
      if (!["quoted", "accepted", "paid"].includes(quote.status) || !quote.offer) {
        return res.status(400).json({ ok: false, error: `Quote ${quote.quoteNo} has no accepted price yet (status: ${quote.status}).` });
      }
    }

    /* ── Packages: required, except when converting a quote (packages are optional then) ── */
    const requestedPackageIds = Array.from(
      new Set(
        (Array.isArray(body.packageIds) ? body.packageIds : []).filter(
          (id): id is string => typeof id === "string" && isValidObjectId(id)
        )
      )
    );

    if (requestedPackageIds.length === 0 && !quote) {
      return res.status(400).json({ ok: false, error: "At least one valid package is required." });
    }

    const linkedPackages: any[] = requestedPackageIds.length
      ? await PackageModel.find({ _id: { $in: requestedPackageIds } }).lean()
      : [];

    if (linkedPackages.length !== requestedPackageIds.length) {
      return res.status(400).json({ ok: false, error: "One or more selected packages could not be found." });
    }

    const alreadyShippedPackage = linkedPackages.find((pkg: any) => pkg.shipmentId);
    if (alreadyShippedPackage) {
      return res.status(409).json({
        ok: false,
        error: `Package ${alreadyShippedPackage.tracking || ""} already belongs to a shipment.`,
      });
    }

    const allowedStatuses = ["Pending", "Received", "Processing"];
    const invalidStatusPackage = linkedPackages.find((pkg: any) => !allowedStatuses.includes(pkg.status));
    if (invalidStatusPackage) {
      return res.status(400).json({
        ok: false,
        error: `Package ${invalidStatusPackage.tracking || ""} cannot be shipped because its status is ${invalidStatusPackage.status || "unknown"}.`,
      });
    }

    const packageUserIds = Array.from(new Set(linkedPackages.map((pkg: any) => String(pkg.user || "")).filter(Boolean)));
    if (linkedPackages.length && packageUserIds.length !== 1) {
      return res.status(400).json({ ok: false, error: "Selected packages belong to different customers. Create separate shipments." });
    }

    const finalPackageIds = linkedPackages.map((pkg: any) => pkg._id);
    const firstPackage: any = linkedPackages[0] || null;

    if (quote && firstPackage && quote.userId && String(quote.userId) !== String(firstPackage.user)) {
      return res.status(400).json({ ok: false, error: "Selected packages don't belong to the customer on this quote." });
    }

    const finalUserId = firstPackage?.user || quote?.userId || null;
    const finalCustomerEmail = firstPackage?.userEmail || quote?.email || body.customerEmail || null;
    const finalSuiteId = firstPackage?.suiteId || quote?.suiteId || null;

    // Weight: from packages when they have one recorded (as before). If none of the selected
    // packages has a weight yet, use the weight entered in the form — the price shown to the
    // admin was calculated on it — and save it on the package so the records match.
    let backfillPackageWeight: number | null = null;
    if (linkedPackages.length) {
      const packageWeight = linkedPackages.reduce((t: number, pkg: any) => t + Number(pkg.weightKg || 0), 0);
      if (packageWeight > 0) {
        weight = Number(packageWeight.toFixed(2));
      } else if (Number(weight) > 0) {
        if (linkedPackages.length === 1) backfillPackageWeight = Number(Number(weight).toFixed(2));
      } else {
        return res.status(400).json({
          ok: false,
          error: "The selected package has no weight. Enter the weight in the form, or add it in Admin → Packages.",
        });
      }
    }

    /* ── Pricing ── */
    let courierCostAED: number | null = null;
    let shippingPriceAED: number;
    let handlingFeeAED = 0;
    let finalPriceAED: number;
    let pricingBreakdown: any = null;
    let ratesSnapshot: any[] = [];
    const estimatedDelivery = String(body.estimatedDelivery || "").trim() || null;

    const handlingInput = money(body.handlingFeeAED);
    if (Number.isNaN(handlingInput as number)) {
      return res.status(400).json({ ok: false, error: "Handling fee must be 0 or more." });
    }

    if (pricingMode === "automatic") {
      // Same calculation as before, but the rate must match BOTH the destination and the
      // selected courier — a DHL shipment can never be priced with an Aramex rate.
      if (!courierKey(body.carrier)) {
        return res.status(400).json({ ok: false, error: "Choose a courier." });
      }
      const priced = await priceForCourier(destinationCode, String(body.carrier), weight);
      if (!priced) {
        return res.status(400).json({
          ok: false,
          code: "NO_AUTOMATIC_RATE",
          error: `No active ${body.carrier} rate for ${destinationCode}. Use manual pricing, or add a ${body.carrier} rate in Admin → Pricing.`,
        });
      }
      const rate = priced.rate;
      pricingBreakdown = priced.breakdown;
      courierCostAED = Number((pricingBreakdown.base + pricingBreakdown.fuel).toFixed(2));
      shippingPriceAED = pricingBreakdown.total;
      handlingFeeAED = handlingInput ?? 0;
      finalPriceAED = Number((shippingPriceAED + handlingFeeAED).toFixed(2));
      ratesSnapshot = [{
        mode: "automatic",
        carrier: rate.carrier,
        country: rate.country,
        countryCode: rate.countryCode,
        pricePerKg: rate.pricePerKg,
        fuelPercent: rate.fuelPercent,
        profitPercent: rate.profitPercent,
        stripePercent: rate.stripePercent,
        breakdown: pricingBreakdown,
        handlingFeeAED,
      }];
    } else {
      if (!String(body.carrier || "").trim()) {
        return res.status(400).json({ ok: false, error: "Choose a courier for manual pricing." });
      }
      const cost = money(body.courierCostAED);
      const ship = money(body.shippingPriceAED);
      if (Number.isNaN(cost as number)) return res.status(400).json({ ok: false, error: "Courier cost must be 0 or more." });
      if (ship == null || Number.isNaN(ship) || ship <= 0) {
        return res.status(400).json({ ok: false, error: "Enter the customer shipping price." });
      }
      courierCostAED = cost;
      shippingPriceAED = ship;
      handlingFeeAED = handlingInput ?? 0;
      finalPriceAED = Number((shippingPriceAED + handlingFeeAED).toFixed(2));
      ratesSnapshot = [{
        mode: "manual",
        countryCode: destinationCode,
        carrier: body.carrier,
        courierCostAED,
        shippingPriceAED,
        handlingFeeAED,
        enteredBy: adminEmail,
        at: new Date(),
      }];
    }

    // A paid quote locks the customer total to what was actually charged.
    if (quote?.status === "paid" && quote.totalAED != null && Math.abs(Number(quote.totalAED) - finalPriceAED) > 0.009) {
      return res.status(400).json({
        ok: false,
        error: `Customer already paid AED ${Number(quote.totalAED).toFixed(2)} for quote ${quote.quoteNo}. Shipping + handling must add up to that amount.`,
      });
    }

    /* ── Payment ── */
    const quotePaid = quote?.status === "paid";
    // "online" = not paid yet (Stripe payment link / quote checkout later).
    // stripe | ziina | bank_transfer | cash = already received, recorded by admin.
    const manualMethod = ["stripe", "ziina", "bank_transfer", "cash"].includes(String(body.paymentMethod))
      ? (body.paymentMethod as "stripe" | "ziina" | "bank_transfer" | "cash")
      : null;
    const isPaid = quotePaid || !!manualMethod;
    const paymentMethod = quotePaid ? "stripe" : manualMethod || "online";
    const manualPaymentRef = manualMethod ? String(body.manualPaymentRef || "").trim().slice(0, 200) || null : null;

    // Courier tracking number if the admin has one (AfterShip matches on trackingNumber + carrierSlug);
    // otherwise a CBC placeholder, replaced later when the label is booked.
    const courierTracking = String(body.trackingNumber || "").trim();

    const shipment = await Shipment.create({
      from,
      to,

      speed: body.speed,
      carrier: body.carrier,
      carrierSlug: body.carrierSlug || courierSlug(body.carrier) || null,
      service: body.service,

      trackingNumber: courierTracking || generateTrackingNumber(),
      packageTrackingNumber: linkedPackages.map((pkg: any) => pkg.tracking).filter(Boolean).join(", ") || null,
      status,

      priceAED: finalPriceAED,
      currency,

      pricingMode,
      courierCostAED,
      shippingPriceAED,
      handlingFeeAED,
      estimatedDelivery,
      quoteRequestId: quote?._id || null,

      customerEmail: finalCustomerEmail,
      userEmail: finalCustomerEmail,

      packageIds: finalPackageIds,
      packageId: finalPackageIds[0] || null,
      userId: finalUserId,
      user: finalUserId,
      suiteId: finalSuiteId,

      paymentStatus: isPaid ? "paid" : "unpaid",
      isPaid,
      paidAt: isPaid ? quote?.paidAt || new Date() : undefined,
      paymentMethod,
      manualPaymentRef,

      parcel: { weight, length, width, height },
      weightKg: weight,

      ratesSnapshot,

      events: [],
      activity: [
        {
          at: new Date(),
          type: "created",
          payload: {
            by: adminEmail,
            pricingMode,
            quoteNo: quote?.quoteNo,
            payment: quotePaid ? "paid_via_quote" : manualMethod ? `manual_${manualMethod}` : "pending_online",
          },
        },
      ],
    });

    if (finalPackageIds.length) {
      await PackageModel.updateMany(
        { _id: { $in: finalPackageIds }, $or: [{ shipmentId: { $exists: false } }, { shipmentId: null }] },
        {
          $set: {
            shipmentId: shipment._id,
            shipmentTracking: shipment.trackingNumber,
            shipmentCarrier: shipment.carrier || null,
            status: "Shipped",
            ...(backfillPackageWeight ? { weightKg: backfillPackageWeight } : {}),
            lastNote: "Shipment created",
            lastLocation: shipment.from?.city || "Dubai",
            shippedAt: new Date(),
          },
        }
      );
    }

    if (quote) {
      quote.shipmentId = shipment._id;
      quote.history.push({ at: new Date(), status: quote.status, by: adminEmail, note: `Converted to shipment ${shipment.trackingNumber}` });
      await quote.save();
    }

    return res.status(200).json({
      ok: true,
      id: shipment._id,
      trackingNumber: shipment.trackingNumber,
      priceAED: finalPriceAED,
      pricingMode,
      pricingBreakdown,
      autoPriced: pricingMode === "automatic",
      destinationCode,
      isPaid,
      linkedPackageFound: finalPackageIds.length > 0,
      linkedPackageIds: finalPackageIds.map(String),
      packageCount: finalPackageIds.length,
    });
  } catch (err: any) {
    console.error("Error creating shipment", err);
    return res.status(500).json({ ok: false, error: err?.message ?? "Unknown error" });
  }
}
