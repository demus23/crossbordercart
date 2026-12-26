// lib/notifications/shipmentStatusEmail.ts — email the customer when their shipment's status
// changes (status buttons in admin, "Mark delivered", or AfterShip updates).
// • Only customer-facing statuses: label_purchased, in_transit, out_for_delivery, delivered, exception.
// • Once per shipment per status (logged in shipment.activity as "status_email").
// • Never throws: a failed email never blocks the status change.
import { sendEmail } from "@/lib/email/resend";
import { Shipment } from "@/lib/models/Shipment";
import UserModel from "@/lib/models/User";

const COPY: Record<string, { subject: (t: string) => string; title: string; body: string }> = {
  label_purchased: {
    subject: (t) => `Your shipment ${t} is being prepared`,
    title: "Your shipment is being prepared",
    body: "We've booked your shipment with the courier. You'll get another update when it's on the way.",
  },
  in_transit: {
    subject: (t) => `Your shipment ${t} is on the way`,
    title: "Your shipment is on the way ✈️",
    body: "Your shipment has left our Dubai warehouse and is travelling to you.",
  },
  out_for_delivery: {
    subject: (t) => `Out for delivery today — ${t}`,
    title: "Your shipment is out for delivery 🚚",
    body: "The courier has your parcel and is delivering it today. Please keep your phone close.",
  },
  delivered: {
    subject: (t) => `Delivered — ${t}`,
    title: "Your shipment has been delivered ✅",
    body: "Your parcel has been delivered. Thank you for shipping with Cross Border Cart!",
  },
  exception: {
    subject: (t) => `Update on your shipment ${t}`,
    title: "There's an update on your shipment",
    body: "The courier reported a delay or issue with your shipment. We're on it and will update you — reply to this email or WhatsApp us if you have questions.",
  },
};

export const EMAILED_STATUSES = Object.keys(COPY);

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const baseUrl = () => (process.env.NEXT_PUBLIC_BASE_URL || "https://crossbordercart.com").replace(/\/$/, "");

export function shipmentStatusEmailHtml(opts: { status: string; trackingNumber: string; carrier?: string | null; name?: string | null; location?: string | null; note?: string | null }) {
  const c = COPY[opts.status];
  const url = `${baseUrl()}/track/${encodeURIComponent(opts.trackingNumber)}`;
  const first = opts.name ? String(opts.name).trim().split(/\s+/)[0] : "";
  return `<!doctype html><html><body style="margin:0;background:#FBF8F2;font-family:Inter,Arial,sans-serif;color:#1C2436">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px">
    <div style="background:#0F2340;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-weight:800;font-size:16px">Cross Border Cart</div>
    <div style="background:#fff;border:1px solid #EAE3D2;border-top:none;border-radius:0 0 14px 14px;padding:24px 22px">
      <h2 style="margin:0 0 14px;font-size:19px;color:#0F2340">${esc(c.title)}</h2>
      <p style="font-size:14px;line-height:1.7;color:#68707F;margin:0 0 12px">${first ? `Hi ${esc(first)}, ` : ""}${esc(c.body)}</p>
      <table style="width:100%;border-collapse:collapse">
        <tr><td style="padding:6px 0;color:#68707F;font-size:14px">Tracking</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${esc(opts.trackingNumber)}</td></tr>
        ${opts.carrier ? `<tr><td style="padding:6px 0;color:#68707F;font-size:14px">Courier</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${esc(opts.carrier)}</td></tr>` : ""}
        ${opts.location ? `<tr><td style="padding:6px 0;color:#68707F;font-size:14px">Location</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${esc(opts.location)}</td></tr>` : ""}
      </table>
      ${opts.note ? `<p style="font-size:13px;line-height:1.6;color:#68707F;margin:12px 0 0">${esc(opts.note)}</p>` : ""}
      <a href="${esc(url)}" style="display:inline-block;margin-top:18px;background:#C9A227;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:10px">Track your shipment</a>
    </div>
    <p style="font-size:12px;color:#68707F;text-align:center;margin-top:16px">Questions? Reply to this email or WhatsApp +971 52 535 0353.</p>
  </div></body></html>`;
}

/**
 * Email the customer about a status change. Returns what happened; never throws.
 * Pass toEmail to override the recipient (e.g. admin typed one).
 */
export async function emailShipmentStatus(
  shipmentId: unknown,
  status: string,
  opts: { toEmail?: string | null; location?: string | null; note?: string | null; force?: boolean } = {}
): Promise<{ sent: boolean; to?: string; reason?: string }> {
  try {
    if (!COPY[status]) return { sent: false, reason: "status not emailed" };
    if (!process.env.RESEND_API_KEY) return { sent: false, reason: "email not configured" };
    const sh: any = await Shipment.findById(shipmentId).select("trackingNumber carrier customerEmail userEmail userId to activity").lean();
    if (!sh) return { sent: false, reason: "shipment not found" };
    if (!opts.force && (sh.activity || []).some((a: any) => a?.type === "status_email" && a?.payload?.status === status)) {
      return { sent: false, reason: "already emailed for this status" };
    }
    let to = String(opts.toEmail || sh.customerEmail || sh.userEmail || sh.to?.email || "").trim();
    let name: string | null = sh.to?.name || null;
    if ((!to || !name) && sh.userId) {
      const u: any = await UserModel.findById(sh.userId).select("email name").lean();
      to = to || String(u?.email || "");
      name = name || u?.name || null;
    }
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { sent: false, reason: "no customer email" };

    const tracking = String(sh.trackingNumber || "");
    await sendEmail({
      to,
      subject: COPY[status].subject(tracking),
      html: shipmentStatusEmailHtml({ status, trackingNumber: tracking, carrier: sh.carrier, name, location: opts.location, note: opts.note }),
    });
    await Shipment.updateOne({ _id: sh._id }, { $push: { activity: { at: new Date(), type: "status_email", payload: { status, to } } } });
    return { sent: true, to };
  } catch (e: any) {
    console.warn("[status-email] failed", status, e?.message || e);
    return { sent: false, reason: "email failed" };
  }
}
