// pages/api/quotes/[id]/decline.ts — customer declines a quote
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import mongoose from "mongoose";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import dbConnect from "@/lib/dbConnect";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }

  const session: any = await getServerSession(req, res, authOptions as any);
  if (!session?.user?.id) return res.status(401).json({ ok: false, error: "Unauthorized" });

  const id = String(req.query.id || "");
  if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ ok: false, error: "Invalid quote" });

  await dbConnect();
  const q: any = await ShippingQuoteRequest.findById(id);
  if (!q) return res.status(404).json({ ok: false, error: "Quote not found" });

  const email = String(session.user.email || "").toLowerCase();
  const owns = (q.userId && String(q.userId) === String(session.user.id)) || (!!email && q.email === email);
  if (!owns) return res.status(403).json({ ok: false, error: "Forbidden" });

  if (!["pending", "quoted", "accepted"].includes(q.status)) {
    return res.status(400).json({ ok: false, error: "This quote can't be declined." });
  }

  q.status = "declined";
  q.history.push({ at: new Date(), status: "declined", by: email, note: String(req.body?.reason || "").slice(0, 300) || undefined });
  await q.save();

  return res.status(200).json({ ok: true });
}
