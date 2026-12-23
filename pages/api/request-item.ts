// pages/api/request-item.ts — receives the "Buy For Me" request form. Saves a BuyForMeOrder
// (admin quotes it at /admin/buy-for-me) and emails it
// from pages/request-item.tsx and emails it to CBC support, with the optional photo
// attached. Uses Resend (RESEND_API_KEY) if configured, otherwise SMTP (SMTP_*).
// Recipient: SUPPORT_EMAIL env var, falling back to support@crossbordercart.com.
import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import fs from "fs";
import { Resend } from "resend";
import { getTransporter } from "@/lib/email/nodemailer";
import dbConnect from "@/lib/dbConnect";
import { acquisitionFromRequest } from "@/lib/acquisition";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";
import { emailCustomerRequestReceived, generateAccessToken, generateOrderNo } from "@/lib/buyForMe";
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

export const config = { api: { bodyParser: false } };

const MAX_PHOTO_BYTES = 8 * 1024 * 1024; // 8MB
const FIELDS = ["description", "productLink", "brandModel", "budget", "quantity", "country", "name", "email", "phone"] as const;
const LABELS: Record<(typeof FIELDS)[number], string> = {
  description: "Looking for",
  productLink: "Product link",
  brandModel: "Brand / model",
  budget: "Budget",
  quantity: "Quantity",
  country: "Destination country",
  name: "Name",
  email: "Email",
  phone: "WhatsApp",
};

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

type UploadedFile = { filepath?: string; path?: string; mimetype?: string; mime?: string; originalFilename?: string };
type Parsed = { fields: Record<string, unknown>; files: Record<string, unknown> };

// Callback-style parse works across formidable v1–v3 and doesn't depend on its types.
function parseForm(req: NextApiRequest): Promise<Parsed> {
  const form = (formidable as any)({ maxFiles: 1, maxFileSize: MAX_PHOTO_BYTES, allowEmptyFiles: false });
  return new Promise((resolve, reject) => {
    form.parse(req, (err: unknown, fields: Record<string, unknown>, files: Record<string, unknown>) =>
      err ? reject(err) : resolve({ fields, files })
    );
  });
}

const first = (v: unknown): string => {
  const x = Array.isArray(v) ? v[0] : v;
  return typeof x === "string" ? x.trim().slice(0, 2000) : "";
};

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const ip = clientIp(req);
  if (
    (await isRateLimited("item-request", ip, 3, TEN_MIN)) ||
    (await isRateLimited("item-request-attempt", ip, 20, TEN_MIN))
  ) {
    return res.status(429).json({ ok: false, error: "Too many requests. Please try again in 10 minutes or message us on WhatsApp." });
  }
  await recordHit("item-request-attempt", ip);

  let fields: Record<string, unknown>;
  let files: Record<string, unknown>;
  try {
    ({ fields, files } = await parseForm(req));
  } catch {
    return res.status(400).json({ ok: false, error: "Couldn't read the form. Photos must be under 8MB." });
  }

  const data = Object.fromEntries(FIELDS.map((k) => [k, first(fields[k])])) as Record<(typeof FIELDS)[number], string>;

  if (honeypotFilled(fields[HONEYPOT_FIELD])) {
    return res.status(400).json({ ok: false, error: "Couldn't send your request" });
  }
  if (!(await verifyTurnstile(fields["cf-turnstile-response"], ip))) {
    return res.status(400).json({ ok: false, error: "Security check failed. Please refresh the page and try again." });
  }

  // Validation (mirrors pages/request-item.tsx)
  const qty = Number(data.quantity || "1");
  const invalid =
    data.description.length < 3 ? "Please describe what you're looking for (at least 3 characters)." :
    data.name.length < 3 ? "Please enter your name (at least 3 characters)." :
    !COUNTRY_NAMES.has(data.country) ? "Please choose your destination country from the list." :
    !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(data.email) ? "Please enter a valid email address — we send your quote and payment link there." :
    data.phone && !isEmailOrPhone(data.phone) ? "Please check your WhatsApp number (include the country code)." :
    data.productLink && !/^https?:\/\/\S+\.\S+/i.test(data.productLink) ? "Product link should start with https://" :
    !Number.isInteger(qty) || qty < 1 || qty > 999 ? "Quantity should be between 1 and 999." :
    null;
  if (invalid) return res.status(400).json({ ok: false, error: invalid });

  // Optional photo attachment (images only)
  const photoFile = (Array.isArray(files.photo) ? files.photo[0] : files.photo) as UploadedFile | undefined;
  const photoPath = photoFile?.filepath || photoFile?.path;
  let attachment: { filename: string; content: Buffer } | null = null;
  if (photoFile && photoPath && (photoFile.mimetype || photoFile.mime || "").startsWith("image/")) {
    try {
      attachment = {
        filename: photoFile.originalFilename || "item-photo.jpg",
        content: await fs.promises.readFile(photoPath),
      };
    } catch {
      attachment = null;
    }
  }

  // Save the order first, so it shows up in /admin/buy-for-me even if an email fails.
  let order: any;
  try {
    await dbConnect();
    order = await BuyForMeOrder.create({
      acquisition: acquisitionFromRequest(req, "web"),
      orderNo: generateOrderNo(),
      accessToken: generateAccessToken(),
      name: data.name,
      email: data.email.toLowerCase(),
      phone: data.phone || undefined,
      country: data.country,
      description: data.description,
      productLink: data.productLink || undefined,
      brandModel: data.brandModel || undefined,
      budget: data.budget || undefined,
      quantity: qty,
      hasPhoto: !!attachment,
      history: [{ at: new Date(), status: "requested", by: data.email.toLowerCase() }],
    });
  } catch (e) {
    console.error("[request-item] save failed:", (e as Error).message);
    return res.status(500).json({ ok: false, error: "Couldn't send your request" });
  }

  const rows = FIELDS.filter((k) => data[k])
    .map((k) => `<tr><td style="padding:6px 12px 6px 0;color:#68707F;vertical-align:top">${LABELS[k]}</td><td style="padding:6px 0"><b>${esc(data[k]).replace(/\n/g, "<br/>")}</b></td></tr>`)
    .join("");
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#1C2436">
      <h2 style="margin:0 0 12px">New Buy For Me request ${esc(order.orderNo)}</h2>
      <table style="border-collapse:collapse;font-size:14px">${rows}</table>
      ${attachment ? "<p style='font-size:13px;color:#68707F'>Photo attached.</p>" : ""}
      <p><a href="${process.env.NEXT_PUBLIC_SITE_URL || "https://crossbordercart.com"}/admin/buy-for-me">Quote it in Buy For Me orders →</a></p>
    </div>`;
  const subject = `Buy For Me ${order.orderNo}: ${data.description.slice(0, 60)} → ${data.country}`;
  const to = process.env.SUPPORT_EMAIL || "support@crossbordercart.com";
  const replyTo = data.email;

  try {
    if (process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const { error } = await resend.emails.send({
        from: process.env.EMAIL_FROM || "Cross Border Cart <no-reply@crossbordercart.com>",
        to,
        subject,
        html,
        ...(replyTo ? { replyTo } : {}),
        ...(attachment ? { attachments: [attachment] } : {}),
      });
      if (error) throw new Error(error.message);
    } else {
      const transporter = getTransporter();
      await transporter.sendMail({
        from: process.env.SMTP_FROM || process.env.EMAIL_FROM || '"CrossBorderCart" <no-reply@crossbordercart.com>',
        to,
        subject,
        html,
        ...(replyTo ? { replyTo } : {}),
        ...(attachment ? { attachments: [attachment] } : {}),
      });
    }
    await recordHit("item-request", ip);
    await emailCustomerRequestReceived(order);
    return res.status(200).json({ ok: true, orderNo: order.orderNo });
  } catch (e) {
    // The order is saved, so the admin will still see it; tell the customer it went through.
    console.error("[request-item] admin email failed:", (e as Error).message);
    await recordHit("item-request", ip);
    await emailCustomerRequestReceived(order);
    return res.status(200).json({ ok: true, orderNo: order.orderNo });
  }
}
