// pages/api/admin/payment-audit/[id].ts — one saved audit report. ?format=csv downloads it. Admin only.
import type { NextApiRequest, NextApiResponse } from "next";
import { Types } from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { PaymentAuditReport } from "@/lib/models/PaymentAuditReport";
import { REPORT_FRESH_MS } from "@/lib/paymentAudit";

// Spreadsheet-safe cell: quotes escaped, formula-like values neutralised.
const cell = (v: unknown) => {
  let s = v == null ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  const id = String(req.query.id || "");
  if (!Types.ObjectId.isValid(id)) return res.status(400).json({ ok: false, error: "Invalid id" });
  await dbConnect();
  const r: any = await PaymentAuditReport.findById(id).lean();
  if (!r) return res.status(404).json({ ok: false, error: "Report not found (reports are kept 60 days)" });

  if (req.query.format === "csv") {
    const head = ["Paid (UTC)", "Amount", "Currency", "Refunded", "Stripe payment", "Reference type", "Reference", "Found via", "CBC status", "CBC record status", "GA4", "Issues", "Proposed fix"];
    const lines = [head.map(cell).join(",")];
    for (const x of r.rows) {
      lines.push([x.paidAt, x.amount, x.currency, x.refunded, x.key, x.reference?.kind || "", x.reference?.ref || "", x.reference?.found || "", x.cbc?.state, x.cbc?.recordStatus || "", x.ga4?.state, (x.issues || []).join("; "), (x.actions || []).join(", ")].map(cell).join(","));
    }
    if (r.reverse?.length) {
      lines.push("", cell("Paid in CBC but not found in Stripe for this range"));
      for (const p of r.reverse) lines.push([p.paidAt, p.amount, p.currency, "", p.stripePaymentIntentId, "invoice", p.invoiceNo].map(cell).join(","));
    }
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="cbc-payment-audit-${new Date(r.createdAt).toISOString().slice(0, 10)}.csv"`);
    return res.status(200).send("\uFEFF" + lines.join("\r\n"));
  }

  return res.status(200).json({
    ok: true,
    report: {
      id: String(r._id),
      since: r.since,
      until: r.until,
      createdAt: r.createdAt,
      createdBy: r.createdBy,
      livemode: r.livemode,
      truncated: r.truncated,
      summary: r.summary,
      rows: r.rows,
      reverse: r.reverse,
      applied: r.applied,
      canApply: Date.now() - new Date(r.createdAt).getTime() < REPORT_FRESH_MS, // false if date missing
    },
  });
}
