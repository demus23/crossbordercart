import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import dbConnect from "@/lib/dbConnect";
import { Rate } from "@/lib/models/Rate";
import { courierKey, ensureRateSchema } from "@/lib/rateLookup";

// GET    — all rates
// POST   — upsert one rate per (countryCode, carrier)
// DELETE — ?id=<rateId>
export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await getServerSession(req, res, authOptions as any);

  if (!session?.user?.id || !["admin", "superadmin"].includes(session.user.role)) {
    return res.status(401).json({ ok: false, error: "Unauthorized" });
  }

  await dbConnect();
  await ensureRateSchema();

  if (req.method === "GET") {
    const rates = await Rate.find({}).sort({ country: 1, carrier: 1 }).lean();
    return res.status(200).json({ ok: true, rates });
  }

  if (req.method === "POST") {
    const {
      country,
      countryCode,
      carrier,
      pricePerKg,
      fuelPercent = 10,
      profitPercent = 20,
      stripePercent = 3,
      active = true,
    } = req.body || {};

    const key = courierKey(carrier);
    if (!country || !countryCode || !pricePerKg || !key) {
      return res.status(400).json({
        ok: false,
        error: "country, countryCode, courier and pricePerKg are required",
      });
    }

    const code = String(countryCode).toUpperCase();
    const rate = await Rate.findOneAndUpdate(
      { countryCode: code, carrier: key },
      {
        $set: {
          country,
          countryCode: code,
          carrier: key,
          pricePerKg: Number(pricePerKg),
          fuelPercent: Number(fuelPercent),
          profitPercent: Number(profitPercent),
          stripePercent: Number(stripePercent),
          active: Boolean(active),
        },
      },
      { new: true, upsert: true }
    );

    return res.status(201).json({ ok: true, rate });
  }

  if (req.method === "DELETE") {
    const id = String(req.query.id || "");
    if (!id) return res.status(400).json({ ok: false, error: "id is required" });
    await Rate.deleteOne({ _id: id });
    return res.status(200).json({ ok: true });
  }

  res.setHeader("Allow", "GET, POST, DELETE");
  return res.status(405).json({ ok: false, error: "Method not allowed" });
}
