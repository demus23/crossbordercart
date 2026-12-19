// pages/api/admin/business-enquiries/[id].ts
// PATCH { status?, notes?, monthlyValueAED?, nextActionAt? (ISO date or null), note? (history note) }
import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { BusinessEnquiry, ENQUIRY_STATUSES } from "@/lib/models/BusinessEnquiry";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "PATCH") {
    res.setHeader("Allow", ["PATCH"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const id = String(req.query.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ ok: false, error: "Invalid id" });

  await dbConnect();
  const e: any = await BusinessEnquiry.findById(id);
  if (!e) return res.status(404).json({ ok: false, error: "Not found" });

  const b = req.body || {};
  const by = String(session?.user?.email || "admin");

  if (b.status !== undefined) {
    if (!ENQUIRY_STATUSES.includes(b.status)) return res.status(400).json({ ok: false, error: "Invalid status" });
    if (b.status !== e.status) {
      e.status = b.status;
      e.history.push({ at: new Date(), status: b.status, by, note: String(b.note || "").slice(0, 300) || undefined });
    }
  }
  if (b.notes !== undefined) e.notes = String(b.notes || "").slice(0, 5000);
  if (b.monthlyValueAED !== undefined) {
    const n = Number(b.monthlyValueAED);
    e.monthlyValueAED = b.monthlyValueAED === null || b.monthlyValueAED === "" ? null : Number.isFinite(n) && n >= 0 ? n : e.monthlyValueAED;
  }
  if (b.nextActionAt !== undefined) {
    const d = b.nextActionAt ? new Date(b.nextActionAt) : null;
    e.nextActionAt = d && !Number.isNaN(d.getTime()) ? d : null;
  }
  await e.save();
  return res.status(200).json({ ok: true, enquiry: { ...e.toObject(), _id: String(e._id) } });
}
