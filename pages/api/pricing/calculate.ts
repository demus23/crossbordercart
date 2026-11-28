// pages/api/pricing/calculate.ts — ADMIN ONLY. Automatic price for an exact (country, courier) pair.
// GET ?countryCode=KE&carrier=DHL&weightKg=2
//   200 { ok, available: true, carrier, breakdown }            — rate exists for this courier
//   200 { ok, available: false, couriersWithRates: ["aramex"] } — no rate for this courier
// The breakdown contains internal cost/margin, so this endpoint is never public.
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import dbConnect from "@/lib/dbConnect";
import { couriersWithRates, courierKey, priceForCourier } from "@/lib/rateLookup";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await getServerSession(req, res, authOptions as any);
  if (!session?.user?.id || !["admin", "superadmin"].includes(session.user.role)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  await dbConnect();

  const countryCode = String(req.query.countryCode || "").toUpperCase();
  const carrier = String(req.query.carrier || "");
  const weightKg = Number(req.query.weightKg || 0);

  if (!countryCode || !weightKg || weightKg <= 0) {
    return res.status(400).json({ ok: false, error: "countryCode and valid weightKg are required" });
  }
  if (!courierKey(carrier)) {
    return res.status(400).json({ ok: false, error: "carrier is required" });
  }

  const priced = await priceForCourier(countryCode, carrier, weightKg);

  if (!priced) {
    return res.status(200).json({
      ok: true,
      available: false,
      countryCode,
      carrier: courierKey(carrier),
      couriersWithRates: await couriersWithRates(countryCode),
    });
  }

  return res.status(200).json({
    ok: true,
    available: true,
    country: priced.rate.country,
    countryCode: priced.rate.countryCode,
    carrier: priced.rate.carrier,
    weightKg,
    breakdown: priced.breakdown,
  });
}
