// pages/api/quotes/check.ts — does this destination have an automatic rate?
// GET ?countryCode=KE&weightKg=2  ->  { ok, auto: true, breakdown } | { ok, auto: false }
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { getAutoRate } from "@/lib/quotes";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const countryCode = String(req.query.countryCode || "").toUpperCase();
  const weightKg = Number(req.query.weightKg || 0);

  if (!/^[A-Z]{2}$/.test(countryCode)) {
    return res.status(400).json({ ok: false, error: "Valid countryCode is required" });
  }

  await dbConnect();
  const auto = await getAutoRate(countryCode, weightKg > 0 ? weightKg : 1);

  if (!auto) return res.status(200).json({ ok: true, auto: false, countryCode });

  return res.status(200).json({
    ok: true,
    auto: true,
    countryCode,
    country: auto.country,
    weightKg: weightKg > 0 ? weightKg : null,
    // Customer-safe: total only — never base/fuel/profit.
    breakdown: weightKg > 0 ? { total: auto.totalAED } : null,
  });
}
