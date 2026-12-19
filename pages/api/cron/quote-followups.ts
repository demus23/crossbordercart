// pages/api/cron/quote-followups.ts — runs daily (vercel.json "crons").
// 1) Emails a reminder to every customer whose quote follow-up is due (1 / 3 / 6 days).
// 2) Emails CBC support a list of quotes due today with WhatsApp links — WhatsApp
//    converts better than email, and WhatsApp-only customers can't get the email.
// Protected by CRON_SECRET: Vercel sends "Authorization: Bearer <CRON_SECRET>".
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import {
  emailQuoteReminder,
  MAX_FOLLOW_UP_STAGE,
  nextFollowUpDate,
  whatsAppReminderText,
} from "@/lib/quoteFollowUps";
import { sendEmail } from "@/lib/email/resend";
import { ADMIN_QUOTE_EMAIL } from "@/lib/quotes";
import { countryName } from "@/lib/countries";

const SITE =
  process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "https://crossbordercart.com";

const esc = (s: any) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(500).json({ ok: false, error: "CRON_SECRET is not set" });
  if (req.headers.authorization !== `Bearer ${secret}`) return res.status(401).json({ ok: false, error: "Unauthorized" });

  await dbConnect();
  const now = new Date();

  // Quotes sent before follow-ups existed: start their schedule (1 day after quoting).
  await ShippingQuoteRequest.updateMany(
    { status: { $in: ["quoted", "accepted"] }, nextFollowUpAt: { $exists: false }, "offer.quotedAt": { $exists: true } },
    [{ $set: { followUpStage: 0, nextFollowUpAt: { $add: ["$offer.quotedAt", 24 * 3600 * 1000] } } }]
  );

  const due: any[] = await ShippingQuoteRequest.find({
    status: { $in: ["quoted", "accepted"] },
    nextFollowUpAt: { $ne: null, $lte: now },
    followUpStage: { $lt: MAX_FOLLOW_UP_STAGE },
    "offer.expiresAt": { $gt: now },
  })
    .sort({ nextFollowUpAt: 1 })
    .limit(200);

  let emailed = 0;
  const whatsappList: any[] = [];

  for (const q of due) {
    const stage = Number(q.followUpStage || 0);
    if (q.phone) whatsappList.push({ q, text: whatsAppReminderText(q) }); // written for this stage
    const sent = await emailQuoteReminder(q, stage);
    if (sent) {
      emailed++;
      q.followUps = q.followUps || [];
      q.followUps.push({ at: new Date(), by: "auto", channel: "email", note: `Reminder ${stage + 1} of ${MAX_FOLLOW_UP_STAGE}` });
      q.followUpStage = stage + 1;
      q.nextFollowUpAt = nextFollowUpDate(q.offer?.quotedAt, q.followUpStage);
      await q.save();
    }
  }

  if (whatsappList.length) {
    const rows = whatsappList
      .map(({ q, text }) => {
        const wa = `https://wa.me/${String(q.phone).replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
        return `<tr>
          <td style="padding:8px 0;font-size:14px"><strong>${esc(q.name)}</strong><br/><span style="color:#68707F">${esc(q.quoteNo)} · ${esc(countryName(q.destinationCountry))}</span></td>
          <td style="padding:8px 0;text-align:right"><a href="${wa}" style="background:#25D366;color:#fff;text-decoration:none;font-weight:700;padding:8px 14px;border-radius:8px;font-size:13px">WhatsApp</a></td>
        </tr>`;
      })
      .join("");
    try {
      await sendEmail({
        to: ADMIN_QUOTE_EMAIL,
        subject: `${whatsappList.length} quote follow-up${whatsappList.length > 1 ? "s" : ""} due today`,
        html: `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:20px;color:#1C2436">
          <h2 style="font-size:18px;color:#0F2340">Quotes to follow up on WhatsApp</h2>
          <p style="font-size:14px;color:#68707F">${emailed} customer${emailed === 1 ? " was" : "s were"} sent an automatic email reminder. A short WhatsApp message usually gets a faster answer:</p>
          <table style="width:100%;border-collapse:collapse">${rows}</table>
          <p style="font-size:13px;color:#68707F;margin-top:16px">After messaging, mark it done in <a href="${SITE}/admin/quotes">Quote Requests → Follow-up due</a>.</p>
        </div>`,
      });
    } catch (e) {
      console.error("[cron] admin follow-up digest failed", e);
    }
  }

  return res.status(200).json({ ok: true, due: due.length, emailed, whatsapp: whatsappList.length });
}
