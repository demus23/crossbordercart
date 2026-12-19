// lib/quoteFollowUps.ts — follow-ups for quotes that were sent but not paid.
// Schedule (from when the quote was sent): 1 day, 3 days, 6 days. The last one lands
// the day before a standard 7-day quote expires. After stage 3 nothing more is scheduled.
// The daily cron (pages/api/cron/quote-followups.ts) emails customers who gave an email;
// quotes with only a WhatsApp number stay in the admin "Follow-up due" list.
import { sendEmail } from "@/lib/email/resend";
import { countryName } from "@/lib/countries";

export const FOLLOW_UP_OFFSETS_H = [24, 72, 144]; // stage 0 -> 1 -> 2 -> 3
export const MAX_FOLLOW_UP_STAGE = FOLLOW_UP_OFFSETS_H.length;

export const LOST_REASONS = [
  "Price too high",
  "Chose another courier",
  "No response",
  "Changed plans",
  "Item not allowed",
  "Other",
] as const;

const SITE =
  process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "https://crossbordercart.com";

/** When the next follow-up is due for a quote at `stage`, or null if none is left. */
export function nextFollowUpDate(quotedAt: Date | string | undefined | null, stage: number): Date | null {
  if (!quotedAt || stage >= MAX_FOLLOW_UP_STAGE) return null;
  const t = new Date(quotedAt).getTime() + FOLLOW_UP_OFFSETS_H[stage] * 3600 * 1000;
  // Never schedule into the past by more than a moment (e.g. after a late manual follow-up).
  return new Date(Math.max(t, Date.now() + 60 * 1000));
}

const esc = (s: any) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

function totalOf(q: any) {
  const o = q.offer || {};
  return Number(q.totalAED ?? Number(o.shippingPriceAED || 0) + Number(o.handlingFeeAED || 0)).toFixed(2);
}

function copyFor(stage: number, q: any) {
  const dest = countryName(q.destinationCountry);
  const until = q.offer?.expiresAt
    ? new Date(q.offer.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })
    : "";
  if (stage === 0)
    return {
      subject: `Your shipping quote to ${dest} — any questions? (${q.quoteNo})`,
      title: "Did you get a chance to look at your quote?",
      body: `Hi ${esc(q.name)}, just checking you received your quote to ship to <strong>${esc(dest)}</strong>. If anything is unclear — the courier, delivery time or customs — reply to this email or message us on WhatsApp and we'll help.`,
    };
  if (stage === 1)
    return {
      subject: `Still planning to ship to ${dest}? (${q.quoteNo})`,
      title: "Your quote is still available",
      body: `Hi ${esc(q.name)}, your quote to <strong>${esc(dest)}</strong> is still valid${until ? ` until ${esc(until)}` : ""}. If the price or timing doesn't work for you, tell us — we can often suggest another courier option.`,
    };
  return {
    subject: `Last reminder: your quote expires soon (${q.quoteNo})`,
    title: "Your quote expires soon",
    body: `Hi ${esc(q.name)}, this is a final reminder that your quote to <strong>${esc(dest)}</strong>${until ? ` expires on ${esc(until)}` : " expires soon"}. After that we'll need to re-check courier prices. Pay now to lock in this price, or reply if you need a new quote.`,
  };
}

/** Customer reminder email. Returns true if sent. Never throws. */
export async function emailQuoteReminder(q: any, stage: number): Promise<boolean> {
  if (!q.email) return false;
  const c = copyFor(stage, q);
  const html = `<!doctype html><html><body style="margin:0;background:#FBF8F2;font-family:Inter,Arial,sans-serif;color:#1C2436">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px">
    <div style="background:#0F2340;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-weight:800;font-size:16px">Cross Border Cart</div>
    <div style="background:#fff;border:1px solid #EAE3D2;border-top:none;border-radius:0 0 14px 14px;padding:24px 22px">
      <h2 style="margin:0 0 14px;font-size:19px;color:#0F2340">${c.title}</h2>
      <p style="font-size:14px;line-height:1.7;color:#68707F;margin:0 0 14px">${c.body}</p>
      <table style="width:100%;border-collapse:collapse">
        <tr><td style="padding:6px 0;color:#68707F;font-size:14px">Quote</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${esc(q.quoteNo)}</td></tr>
        <tr><td style="padding:6px 0;color:#68707F;font-size:14px">Courier</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${esc(q.offer?.courier || "")}</td></tr>
        <tr><td style="padding:6px 0;color:#68707F;font-size:14px">Total</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">AED ${totalOf(q)}</td></tr>
      </table>
      <a href="${SITE}/dashboard/quotes" style="display:inline-block;margin-top:18px;background:#C9A227;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:10px">Review and pay</a>
    </div>
    <p style="font-size:12px;color:#68707F;text-align:center;margin-top:16px">Questions? Reply to this email or WhatsApp +971 52 535 0353.</p>
  </div></body></html>`;
  try {
    await sendEmail({ to: q.email, subject: c.subject, html });
    return true;
  } catch (e) {
    console.error("[followups] reminder email failed", q.quoteNo, e);
    return false;
  }
}

/** Prefilled WhatsApp reminder for the admin to send by hand. */
export function whatsAppReminderText(q: any) {
  const dest = countryName(q.destinationCountry);
  const stage = Number(q.followUpStage || 0);
  const opener =
    stage === 0
      ? `Hi ${q.name}, just checking you received your Cross Border Cart quote to ship to ${dest} (${q.quoteNo}).`
      : stage === 1
      ? `Hi ${q.name}, your quote to ${dest} (${q.quoteNo}) is still available.`
      : `Hi ${q.name}, a quick reminder that your quote to ${dest} (${q.quoteNo}) expires soon.`;
  return [
    opener,
    `Total: AED ${totalOf(q)} with ${q.offer?.courier || "our courier"}.`,
    ``,
    `Any questions, or would you like a different courier option? Happy to help.`,
    q.email ? `You can pay here: ${SITE}/dashboard/quotes` : `Reply YES and we'll send you a secure payment link.`,
  ].join("\n");
}
