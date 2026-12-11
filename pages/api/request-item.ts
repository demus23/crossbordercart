// pages/api/request-item.ts — receives the "Request an Item" (product sourcing) form
// from pages/request-item.tsx and emails it to CBC support, with the optional photo
// attached. Uses Resend (RESEND_API_KEY) if configured, otherwise SMTP (SMTP_*).
// Recipient: SUPPORT_EMAIL env var, falling back to support@crossbordercart.com.
import type { NextApiRequest, NextApiResponse } from "next";
import formidable from "formidable";
import fs from "fs";
import { Resend } from "resend";
import { getTransporter } from "@/lib/email/nodemailer";

export const config = { api: { bodyParser: false } };

const MAX_PHOTO_BYTES = 8 * 1024 * 1024; // 8MB
const FIELDS = ["description", "productLink", "brandModel", "budget", "quantity", "country", "name", "contact"] as const;
const LABELS: Record<(typeof FIELDS)[number], string> = {
  description: "Looking for",
  productLink: "Product link",
  brandModel: "Brand / model",
  budget: "Budget",
  quantity: "Quantity",
  country: "Destination country",
  name: "Name",
  contact: "Contact",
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

  let fields: Record<string, unknown>;
  let files: Record<string, unknown>;
  try {
    ({ fields, files } = await parseForm(req));
  } catch {
    return res.status(400).json({ ok: false, error: "Couldn't read the form. Photos must be under 8MB." });
  }

  const data = Object.fromEntries(FIELDS.map((k) => [k, first(fields[k])])) as Record<(typeof FIELDS)[number], string>;

  if (!data.description || !data.country || !data.name || !data.contact) {
    return res.status(400).json({ ok: false, error: "Description, country, name and contact are required." });
  }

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

  const rows = FIELDS.filter((k) => data[k])
    .map((k) => `<tr><td style="padding:6px 12px 6px 0;color:#68707F;vertical-align:top">${LABELS[k]}</td><td style="padding:6px 0"><b>${esc(data[k]).replace(/\n/g, "<br/>")}</b></td></tr>`)
    .join("");
  const html = `
    <div style="font-family:Arial,sans-serif;line-height:1.5;color:#1C2436">
      <h2 style="margin:0 0 12px">New product sourcing request</h2>
      <table style="border-collapse:collapse;font-size:14px">${rows}</table>
      ${attachment ? "<p style='font-size:13px;color:#68707F'>Photo attached.</p>" : ""}
    </div>`;
  const subject = `Item request: ${data.description.slice(0, 60)} → ${data.country}`;
  const to = process.env.SUPPORT_EMAIL || "support@crossbordercart.com";
  const replyTo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.contact) ? data.contact : undefined;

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
    return res.status(200).json({ ok: true });
  } catch (e) {
    console.error("[request-item] email failed:", (e as Error).message);
    return res.status(500).json({ ok: false, error: "Couldn't send your request" });
  }
}
