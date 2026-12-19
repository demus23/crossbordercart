// pages/api/track.ts
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { Shipment } from "@/lib/models/Shipment";
import PackageModel from "@/lib/models/Package";
import TrackingEvent from "@/lib/models/TrackingEvent";

type RawEvent = {
  time?: string;
  status?: string;
  location?: string | null;
  message?: string | null;
  trackingNo?: string;
  createdAt?: string;
};

type TrackResponse = {
  ok: boolean;
  tracking: string;
  shipment: any | null;
  package: any | null;
  events: RawEvent[];
  error?: string;
};

// Public endpoint: anyone with a tracking number can call it, so it returns a whitelist only —
// never customer name/email/phone/street address, suite ID, prices, internal costs or admin identities.
function publicPlace(a: any) {
  if (!a) return null;
  return { city: a.city || null, country: a.country || null };
}

function publicShipment(s: any) {
  if (!s) return null;
  return {
    _id: String(s._id),
    trackingNumber: s.trackingNumber,
    packageTrackingNumber: s.packageTrackingNumber || null,
    status: s.status,
    carrier: s.carrier || null,
    carrierSlug: s.carrierSlug || null,
    service: s.service || null,
    speed: s.speed || null,
    estimatedDelivery: s.estimatedDelivery || null,
    weightKg: s.weightKg ?? null,
    paymentStatus: s.paymentStatus || null,
    isPaid: !!s.isPaid,
    from: publicPlace(s.from),
    to: publicPlace(s.to),
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
    events: (Array.isArray(s.events) ? s.events : []).map((e: any) => ({
      code: e.code || null,
      status: e.status,
      description: e.description || null,
      location: e.location || null,
      createdAt: e.createdAt,
      time: e.time || e.createdAt,
    })),
    // Status changes only — activity payloads can contain admin emails and payment details.
    activity: (Array.isArray(s.activity) ? s.activity : [])
      .filter((a: any) => a?.type === "status_changed")
      .map((a: any) => ({ at: a.at, type: a.type, payload: { from: a.payload?.from, to: a.payload?.to } })),
  };
}

function publicPackage(p: any) {
  if (!p) return null;
  return {
    _id: String(p._id),
    tracking: p.tracking,
    courier: p.courier || null,
    status: p.status,
    weightKg: p.weightKg ?? null,
    lastLocation: p.lastLocation || null,
    lastNote: p.lastNote || null,
    shipmentTracking: p.shipmentTracking || null,
    createdAt: p.createdAt,
    updatedAt: p.updatedAt,
  };
}

export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse<TrackResponse | { error: string }>
) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: `Method ${req.method} Not Allowed` });
  }

  const { trackingNo, tracking, limit } = req.query;

  // Customers paste numbers with spaces or in lower case: normalise before looking up.
  const trackingNumber = String(
    (Array.isArray(trackingNo) ? trackingNo[0] : trackingNo) ||
    (Array.isArray(tracking) ? tracking[0] : tracking) ||
    ""
  )
    .trim()
    .replace(/\s+/g, "")
    .slice(0, 64);

  if (!trackingNumber || !trackingNumber.toString().trim()) {
    return res.status(400).json({ error: "Missing tracking parameter" });
  }

  const maxLimit =
    typeof limit === "string" ? Math.min(parseInt(limit, 10) || 50, 100) : 50;

  await dbConnect();

  let shipmentDoc: any | null = null;
  let packageDoc: any | null = null;

  // Exact match first (uses the index), then a case-insensitive exact match.
  const ci = new RegExp(`^${trackingNumber.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, "i");
  const findOne = async (model: any, fields: string[]) => {
    for (const val of [trackingNumber, ci]) {
      const doc = await model
        .findOne({ $or: fields.map((f) => ({ [f]: val })) })
        .lean()
        .catch(() => null);
      if (doc) return doc;
    }
    return null;
  };

  // 1) Try shipment (CBC tracking number, or the original package's tracking number)
  shipmentDoc = await findOne(Shipment, ["trackingNumber", "packageTrackingNumber"]);

  // 2) Try package if no shipment
  if (!shipmentDoc) {
    packageDoc = await findOne(PackageModel, ["tracking"]);
  }

  // Events are stored under the exact number on the document we found.
  const eventKey: string =
    shipmentDoc?.trackingNumber || packageDoc?.tracking || trackingNumber;

  // 3) Pull events from TrackingEvent collection
  const tevents = await TrackingEvent.find({ trackingNo: { $in: Array.from(new Set([eventKey, trackingNumber])) } })
    .sort({ createdAt: -1 })
    .limit(maxLimit)
    .lean()
    .catch(() => []);

  const events: RawEvent[] = (tevents || []).map((e: any) => ({
    time: e.createdAt ? new Date(e.createdAt).toISOString() : undefined,
    createdAt: e.createdAt ? new Date(e.createdAt).toISOString() : undefined,
    status: e.status,
    location: e.location ?? null,
    message: e.note ?? null, // map note -> message so UI shows it
    trackingNo: e.trackingNo,
  }));

  // After `const events: RawEvent[] = ...`

const latest = events[0]; // because we sorted createdAt desc

// If we found a package, override its live status/location/updatedAt for display
if (packageDoc && latest) {
  packageDoc.status = latest.status || packageDoc.status;
  packageDoc.lastLocation = latest.location || packageDoc.lastLocation;
  packageDoc.lastNote = latest.message || packageDoc.lastNote;
  packageDoc.updatedAt = latest.time || packageDoc.updatedAt;
}


  // 4) If we found nothing at all
  if (!shipmentDoc && !packageDoc) {
    return res.status(200).json({
      ok: false,
      tracking: trackingNumber.toString(),
      shipment: null,
      package: null,
      events: [],
      error: "Shipment not found",
    });
  }

  // 5) Optional: if no tracking events exist yet, synthesize one from package/shipment status
  if (events.length === 0) {
    const doc: any = shipmentDoc || packageDoc;
    const at = doc?.updatedAt || doc?.createdAt ? new Date(doc.updatedAt || doc.createdAt) : new Date();
    events.push({
      time: at.toISOString(),
      createdAt: at.toISOString(),
      status: doc?.status || "Pending",
      location: doc?.lastLocation ?? doc?.location ?? null,
      message: doc?.lastNote ?? null,
      trackingNo: trackingNumber.toString(),
    });
  }

  return res.status(200).json({
    ok: true,
    tracking: trackingNumber.toString(),
    shipment: publicShipment(shipmentDoc),
    package: publicPackage(packageDoc),
    events,
  });
}
