// pages/api/admin/reconciliation/[id].ts — one unmatched Stripe payment. Admin only.
// GET                          → the payment + suggested CBC records (same amount/currency; suggestions only)
// GET  ?kind=&reference=       → preview one CBC record before linking
// POST { action: "match", kind: "invoice"|"quote"|"bfm", reference, allowAmountMismatch?, note? }
// POST { action: "ignore", reason: "not_cbc"|"duplicate"|"test"|"refunded"|"other", note? }
// POST { action: "reopen" }     → undo "ignore"
// Nothing here ever runs automatically: every link is the admin's explicit choice.
import type { NextApiRequest, NextApiResponse } from "next";
import { Types } from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { UnmatchedPayment } from "@/lib/models/UnmatchedPayment";
import {
  ReconcileError,
  findCandidates,
  findTarget,
  ignoreUnmatchedPayment,
  matchUnmatchedPayment,
  reopenUnmatchedPayment,
} from "@/lib/paymentReconciliation";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await requireAdmin(req, res);
  if (!session) return;
  const id = String(req.query.id || "");
  if (!Types.ObjectId.isValid(id)) return res.status(400).json({ ok: false, error: "Invalid id" });
  await dbConnect();
  const admin = { email: session?.user?.email || null, id: session?.user?.id || null };

  try {
    if (req.method === "GET") {
      const u: any = await UnmatchedPayment.findById(id).lean();
      if (!u) return res.status(404).json({ ok: false, error: "Not found" });
      if (req.query.kind && req.query.reference) {
        const t = await findTarget(String(req.query.kind) as any, String(req.query.reference));
        if (!t) return res.status(404).json({ ok: false, error: "No matching CBC record" });
        return res.status(200).json({
          ok: true,
          target: { ...t, amount: t.amountMinor / 100, amountMatches: t.amountMinor === u.amountMinor && t.currency === u.currency },
        });
      }
      const candidates = u.status === "open" ? await findCandidates(u) : [];
      return res.status(200).json({
        ok: true,
        candidates: candidates.map((c) => ({ ...c, amount: c.amountMinor / 100 })),
      });
    }

    if (req.method === "POST") {
      const b = req.body || {};
      const note = typeof b.note === "string" ? b.note.slice(0, 1000) : undefined;
      if (b.action === "match") {
        const r = await matchUnmatchedPayment({ id, kind: b.kind, reference: String(b.reference || ""), allowAmountMismatch: !!b.allowAmountMismatch, note, admin });
        return res.status(200).json(r);
      }
      if (b.action === "ignore") return res.status(200).json(await ignoreUnmatchedPayment({ id, reason: b.reason, note, admin }));
      if (b.action === "reopen") return res.status(200).json(await reopenUnmatchedPayment({ id, admin }));
      return res.status(400).json({ ok: false, error: "Unknown action" });
    }

    res.setHeader("Allow", ["GET", "POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  } catch (e) {
    if (e instanceof ReconcileError) return res.status(e.status).json({ ok: false, error: e.message });
    console.error("[reconciliation] error", e);
    return res.status(500).json({ ok: false, error: "Server error" });
  }
}
