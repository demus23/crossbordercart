// pages/api/admin/payment-audit/index.ts — historical payment audit (Stripe vs CBC vs GA4). Admin only.
// GET  → recent reports (summary only)
// POST { since: "YYYY-MM-DD", until?: "YYYY-MM-DD" } → run a new READ-ONLY report (Dubai dates)
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { PaymentAuditReport } from "@/lib/models/PaymentAuditReport";
import { Activity } from "@/lib/models/Activity";
import { MAX_RANGE_DAYS, buildAuditReport } from "@/lib/paymentAudit";

export const config = { maxDuration: 60 };

const dubaiDate = (s: unknown) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ""));
  return m ? new Date(`${m[1]}-${m[2]}-${m[3]}T00:00:00+04:00`) : null;
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session: any = await requireAdmin(req, res);
  if (!session) return;
  await dbConnect();

  if (req.method === "GET") {
    const reports: any[] = await PaymentAuditReport.find({}).select("since until createdAt createdBy summary truncated livemode").sort({ createdAt: -1 }).limit(20).lean();
    return res.status(200).json({ ok: true, reports: reports.map((r) => ({ id: String(r._id), since: r.since, until: r.until, createdAt: r.createdAt, createdBy: r.createdBy, summary: r.summary, truncated: r.truncated, livemode: r.livemode })) });
  }

  if (req.method === "POST") {
    const since = dubaiDate(req.body?.since);
    const untilDay = req.body?.until ? dubaiDate(req.body.until) : null;
    const until = untilDay ? new Date(untilDay.getTime() + 86400e3) : new Date(); // "until" date is inclusive
    if (!since || (req.body?.until && !untilDay)) return res.status(400).json({ ok: false, error: "Dates must look like 2026-12-01" });
    if (until <= since) return res.status(400).json({ ok: false, error: "'From' must be before 'to'" });
    if ((until.getTime() - since.getTime()) / 86400e3 > MAX_RANGE_DAYS) return res.status(400).json({ ok: false, error: `Up to ${MAX_RANGE_DAYS} days per report` });
    try {
      const r = await buildAuditReport({ since, until });
      const doc = await PaymentAuditReport.create({
        createdBy: session?.user?.email || null,
        since,
        until,
        livemode: r.livemode,
        truncated: r.truncated,
        summary: r.summary,
        rows: r.rows,
        reverse: r.reverse,
        applied: [],
        createdAt: new Date(),
      });
      await Activity.create({
        action: "payment.audit_report",
        entity: "payment",
        entityId: String(doc._id),
        performedByEmail: session?.user?.email || undefined,
        details: { since, until, payments: r.summary.payments },
        createdAt: new Date(),
      });
      return res.status(201).json({ ok: true, id: String(doc._id) });
    } catch (e: any) {
      console.error("[payment-audit] failed", e);
      return res.status(502).json({ ok: false, error: `Couldn't read Stripe: ${e?.message || "error"}` });
    }
  }

  res.setHeader("Allow", ["GET", "POST"]);
  return res.status(405).json({ ok: false, error: "Method not allowed" });
}
