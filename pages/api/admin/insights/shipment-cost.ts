// pages/api/admin/insights/shipment-cost.ts — record what a shipment really cost CBC.
// PATCH { id, courierCostAED?, courierAdjustmentAED?, packagingCostAED?, costNote? }
// Each value: a number, or null/"" to clear. courierAdjustmentAED may be negative (a refund).
import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { Shipment } from "@/lib/models/Shipment";

function num(v: unknown, allowNegative = false): number | null | undefined {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const n = Number(v);
  if (!Number.isFinite(n) || (!allowNegative && n < 0)) return undefined;
  return Math.round(n * 100) / 100;
}

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "PATCH") {
    res.setHeader("Allow", ["PATCH"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const b = req.body || {};
  const id = String(b.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ ok: false, error: "Invalid shipment" });

  const set: Record<string, any> = {};
  const fields: [string, boolean][] = [["courierCostAED", false], ["courierAdjustmentAED", true], ["packagingCostAED", false]];
  for (const [f, neg] of fields) {
    const v = num(b[f], neg);
    if (v === undefined && b[f] !== undefined) return res.status(400).json({ ok: false, error: `Invalid ${f}` });
    if (v !== undefined) set[f] = v;
  }
  if (b.costNote !== undefined) set.costNote = String(b.costNote || "").slice(0, 300) || null;
  if (!Object.keys(set).length) return res.status(400).json({ ok: false, error: "Nothing to update" });

  await dbConnect();
  const updated: any = await Shipment.findByIdAndUpdate(
    id,
    {
      $set: set,
      $push: { activity: { at: new Date(), type: "costs_updated", payload: { by: String(session?.user?.email || "admin") } } },
    },
    { new: true }
  )
    .select("+courierCostAED +courierAdjustmentAED +packagingCostAED +costNote priceAED")
    .lean();
  if (!updated) return res.status(404).json({ ok: false, error: "Shipment not found" });
  return res.status(200).json({ ok: true });
}
