// pages/api/wa-lead.ts — the site's WhatsApp buttons report the ref they added to the
// message, with this visit's source (read from the visitor's own cookies). No personal data.
import type { NextApiRequest, NextApiResponse } from "next";
import dbConnect from "@/lib/dbConnect";
import { WhatsAppLead } from "@/lib/models/WhatsAppLead";
import { WHATSAPP_REF_RE } from "@/lib/whatsappRef";
import { acquisitionFromRequest, trackingRefused } from "@/lib/acquisition";
import { clientIp, isRateLimited, recordHit } from "@/lib/security";

export const config = { api: { bodyParser: { sizeLimit: "2kb" } } };

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).end();
  }
  let body: any = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      body = {};
    }
  }
  const ref = String(body?.ref || "");
  if (!WHATSAPP_REF_RE.test(ref)) return res.status(400).json({ ok: false });
  if (trackingRefused(req)) return res.status(204).end();

  const ip = clientIp(req);
  if (await isRateLimited("wa-lead", ip, 30, 10 * 60 * 1000)) return res.status(204).end();

  try {
    await dbConnect();
    const page = String(body?.page || "").split(/[?#]/)[0].slice(0, 120);
    await WhatsAppLead.updateOne(
      { ref },
      {
        $setOnInsert: {
          ref,
          page: page.startsWith("/") ? page : null,
          acquisition: acquisitionFromRequest(req, "whatsapp_ref"),
          createdAt: new Date(),
        },
      },
      { upsert: true }
    );
    await recordHit("wa-lead", ip);
  } catch (e) {
    console.warn("[wa-lead] not saved", (e as Error)?.message);
  }
  return res.status(204).end();
}
