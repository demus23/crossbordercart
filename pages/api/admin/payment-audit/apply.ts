// pages/api/admin/payment-audit/apply.ts — apply fixes an admin approved from a report.
// POST { reportId, items: [{ key: "pi_…", action: "mark_paid" | "log_unmatched" | "send_ga4" }] }
// Only from a report < 24 h old, only fixes that report proposed, each re-checked live.
import type { NextApiRequest, NextApiResponse } from "next";
import { Types } from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { PaymentAuditReport } from "@/lib/models/PaymentAuditReport";
import { Action, AuditActionError, REPORT_FRESH_MS, applyAuditAction } from "@/lib/paymentAudit";

export const config = { maxDuration: 60 };
const ACTIONS: Action[] = ["mark_paid", "log_unmatched", "send_ga4"];

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "POST") {
    res.setHeader("Allow", ["POST"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const { reportId, items } = req.body || {};
  if (!Types.ObjectId.isValid(String(reportId))) return res.status(400).json({ ok: false, error: "Invalid report" });
  if (!Array.isArray(items) || !items.length || items.length > 50) return res.status(400).json({ ok: false, error: "Choose 1–50 fixes" });

  await dbConnect();
  const report: any = await PaymentAuditReport.findById(String(reportId)).lean();
  if (!report) return res.status(404).json({ ok: false, error: "Report not found" });
  const age = Date.now() - new Date(report.createdAt).getTime();
  if (!(age < REPORT_FRESH_MS)) {
    return res.status(409).json({ ok: false, error: "This report is more than 24 hours old. Run a new one before applying fixes." });
  }

  const admin = session?.user?.email || null;
  const results: { key: string; action: string; ok: boolean; message: string }[] = [];
  const seen = new Set<string>();
  for (const it of items) {
    const key = String(it?.key || "");
    const action = String(it?.action || "") as Action;
    if (seen.has(key + action)) continue;
    seen.add(key + action);
    const row = report.rows.find((r: any) => r.key === key);
    if (!row || !ACTIONS.includes(action)) {
      results.push({ key, action, ok: false, message: "Not in this report" });
      continue;
    }
    try {
      const message = await applyAuditAction({ row, action, admin });
      results.push({ key, action, ok: true, message });
    } catch (e: any) {
      results.push({ key, action, ok: false, message: e instanceof AuditActionError ? e.message : "Error — nothing changed for this payment" });
      if (!(e instanceof AuditActionError)) console.error("[payment-audit] apply failed", key, action, e);
    }
  }
  await PaymentAuditReport.updateOne(
    { _id: report._id },
    { $push: { applied: { $each: results.map((r) => ({ at: new Date(), by: admin, key: r.key, action: r.action, outcome: (r.ok ? "✓ " : "✗ ") + r.message })) } } }
  );
  return res.status(200).json({ ok: true, results, done: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length });
}
