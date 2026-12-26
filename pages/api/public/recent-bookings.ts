// pages/api/public/recent-bookings.ts — anonymised real bookings (country, weight, price,
// month, status). No customer data exists in this list, so nothing personal can leak.
// GET ?country=KE&limit=6
import type { NextApiRequest, NextApiResponse } from "next";
import { recentBookings } from "@/lib/recentBookings";

export default function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ ok: false });
  }
  const code = typeof req.query.country === "string" && /^[A-Za-z]{2}$/.test(req.query.country) ? req.query.country : undefined;
  const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 10));
  const bookings = recentBookings({ code, limit }).map(({ code, country, kg, priceAED, month, service, status, note }) => ({
    countryCode: code, country, chargeableKg: kg, priceAED, currency: "AED", month, service, status, note: note || null,
  }));
  res.setHeader("Cache-Control", "public, s-maxage=600, stale-while-revalidate=3600");
  return res.status(200).json({
    ok: true,
    bookings,
    disclaimer: "Actual previous bookings. Shipping rates vary by parcel weight and size, destination and service.",
  });
}
