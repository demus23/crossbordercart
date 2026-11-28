// pages/api/admin/shipping-defaults.ts — admin-configurable shipping defaults.
// GET -> { ok, defaultHandlingFeeAED }    PUT { defaultHandlingFeeAED }
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { getConfig, setConfig } from "@/lib/models/AppConfig";

const KEY = "shipping.defaultHandlingFeeAED";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await requireAdmin(req, res);
  if (!session) return;

  await dbConnect();

  if (req.method === "GET") {
    const fee = Number(await getConfig<number>(KEY, 0)) || 0;
    return res.status(200).json({ ok: true, defaultHandlingFeeAED: fee });
  }

  if (req.method === "PUT") {
    const fee = Number(req.body?.defaultHandlingFeeAED);
    if (!Number.isFinite(fee) || fee < 0 || fee > 10000) {
      return res.status(400).json({ ok: false, error: "Handling fee must be between 0 and 10,000 AED." });
    }
    const value = Number(fee.toFixed(2));
    await setConfig(KEY, value, String(session?.user?.email || "admin"));
    return res.status(200).json({ ok: true, defaultHandlingFeeAED: value });
  }

  res.setHeader("Allow", "GET, PUT");
  return res.status(405).json({ ok: false, error: "Method not allowed" });
}
