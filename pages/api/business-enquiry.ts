// pages/api/business-enquiry.ts — B2B enquiries from /business: saved (admin: /admin/business-enquiries)
// and emailed to CBC support.
import type { NextApiRequest, NextApiResponse } from "next";
import { sendEmail } from "@/lib/email/resend";
import dbConnect from "@/lib/dbConnect";
import { acquisitionFromRequest } from "@/lib/acquisition";
import { BusinessEnquiry } from "@/lib/models/BusinessEnquiry";
import { countries } from "@/utils/countries";
import {
  clientIp,
  honeypotFilled,
  HONEYPOT_FIELD,
  isEmailOrPhone,
  isRateLimited,
  recordHit,
  verifyTurnstile,
} from "@/lib/security";

const TEN_MIN = 10 * 60 * 1000;
const COUNTRY_NAMES = new Set((countries as { name: string }[]).map((c) => c.name));
const TO = process.env.SUPPORT_EMAIL || "support@crossbordercart.com";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const str = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const ip = clientIp(req);
  if (
    (await isRateLimited("business-enquiry", ip, 3, TEN_MIN)) ||
    (await isRateLimited("business-enquiry-attempt", ip, 20, TEN_MIN))
  ) {
    return res.status(429).json({ ok: false, error: "Too many enquiries. Please try again in 10 minutes or message us on WhatsApp." });
  }
  await recordHit("business-enquiry-attempt", ip);

  const b = (req.body || {}) as Record<string, unknown>;
  if (honeypotFilled(b[HONEYPOT_FIELD])) return res.status(400).json({ ok: false, error: "Couldn't send your enquiry" });
  if (!(await verifyTurnstile(b.turnstileToken, ip))) {
    return res.status(400).json({ ok: false, error: "Security check failed. Please refresh the page and try again." });
  }

  const d = {
    company: str(b.company, 120),
    name: str(b.name, 120),
    email: str(b.email, 160).toLowerCase(),
    phone: str(b.phone, 40),
    country: str(b.country, 80),
    volume: str(b.volume, 60),
    services: Array.isArray(b.services) ? (b.services as unknown[]).map((s) => str(s, 60)).filter(Boolean).slice(0, 10) : [],
    message: str(b.message, 3000),
  };

  const invalid =
    d.company.length < 2 ? "Please enter your company name." :
    d.name.length < 3 ? "Please enter your name." :
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email) ? "Please enter a valid email address." :
    d.phone && !isEmailOrPhone(d.phone) ? "Please check your WhatsApp number (include the country code)." :
    !COUNTRY_NAMES.has(d.country) ? "Please choose your country from the list." :
    !d.volume ? "Please choose your expected monthly volume." :
    null;
  if (invalid) return res.status(400).json({ ok: false, error: invalid });

  // Save first, so a failed email never loses the lead.
  try {
    await dbConnect();
    await BusinessEnquiry.create({
      ...d,
      acquisition: acquisitionFromRequest(req, "web"),
      phone: d.phone || undefined,
      message: d.message || undefined,
      history: [{ at: new Date(), status: "new", by: d.email }],
    });
  } catch (e) {
    console.error("[business-enquiry] save failed:", (e as Error).message);
    return res.status(500).json({ ok: false, error: "Couldn't send your enquiry. Please try again or message us on WhatsApp." });
  }

  const rows: [string, string][] = [
    ["Company", d.company],
    ["Name", d.name],
    ["Email", d.email],
    ["WhatsApp", d.phone],
    ["Country", d.country],
    ["Monthly volume", d.volume],
    ["Services", d.services.join(", ")],
    ["Message", d.message],
  ];
  const table = rows
    .filter(([, v]) => v)
    .map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#68707F;vertical-align:top">${k}</td><td style="padding:6px 0"><b>${esc(v).replace(/\n/g, "<br/>")}</b></td></tr>`)
    .join("");
  const wa = d.phone ? `<p><a href="https://wa.me/${d.phone.replace(/\D/g, "")}">Reply on WhatsApp</a></p>` : "";

  try {
    await sendEmail({
      to: TO,
      subject: `Business enquiry: ${d.company} (${d.country}, ${d.volume})`,
      html: `<div style="font-family:Arial,sans-serif;line-height:1.5;color:#1C2436"><h2 style="margin:0 0 12px">New business enquiry</h2><table style="border-collapse:collapse;font-size:14px">${table}</table>${wa}<p style="font-size:13px;color:#68707F">Reply to this email to answer ${esc(d.name)} directly. Track it in <a href="${process.env.NEXT_PUBLIC_SITE_URL || "https://crossbordercart.com"}/admin/business-enquiries">Business Enquiries</a>.</p></div>`,
      replyTo: d.email,
    });
    await recordHit("business-enquiry", ip);
    return res.status(200).json({ ok: true });
  } catch (e) {
    // Saved already — the admin will see it even though the email failed.
    console.error("[business-enquiry] email failed:", (e as Error).message);
    await recordHit("business-enquiry", ip);
    return res.status(200).json({ ok: true });
  }
}
