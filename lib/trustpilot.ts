// lib/trustpilot.ts — Trustpilot review invitations.
//
// How it works: when a shipment is delivered we email the customer a short thank-you
// with a "Review us on Trustpilot" button, and BCC Trustpilot's Automatic Feedback
// Service (AFS) address. Trustpilot reads the structured snippet in the email and sends
// its own verified review invitation. Every delivered customer is invited (Trustpilot
// does not allow inviting only happy customers).
//
// Env:
//   TRUSTPILOT_AFS_BCC                 your unique AFS address, e.g. crossbordercart.com+abc123@invite.trustpilot.com
//                                      (Trustpilot Business → Get reviews → Invitation methods → Automatic Feedback Service)
//   NEXT_PUBLIC_TRUSTPILOT_DOMAIN      domain as listed on Trustpilot (default crossbordercart.com)
//   TRUSTPILOT_INVITES_ENABLED         "false" to switch invitations off without a deploy of code changes
import { sendEmail } from "@/lib/email/resend";
import { Shipment } from "@/lib/models/Shipment";
import UserModel from "@/lib/models/User";

export const TRUSTPILOT_DOMAIN = process.env.NEXT_PUBLIC_TRUSTPILOT_DOMAIN || "crossbordercart.com";
export const TRUSTPILOT_REVIEW_URL = `https://www.trustpilot.com/evaluate/${TRUSTPILOT_DOMAIN}`;
export const TRUSTPILOT_PROFILE_URL = `https://www.trustpilot.com/review/${TRUSTPILOT_DOMAIN}`;

const esc = (s: any) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

function deliveredEmailHtml(opts: { name: string; email: string; trackingNumber: string }) {
  // Trustpilot AFS structured data — tells Trustpilot who to invite and the order reference.
  const afs = JSON.stringify({
    recipientEmail: opts.email,
    recipientName: opts.name || opts.email,
    referenceId: opts.trackingNumber,
  });

  return `<!doctype html><html><head>
  <script type="application/json+trustpilot">${afs}</script>
  </head><body style="margin:0;background:#FBF8F2;font-family:Inter,Arial,sans-serif;color:#1C2436">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px">
    <div style="background:#0F2340;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-weight:800;font-size:16px">Cross Border Cart</div>
    <div style="background:#fff;border:1px solid #EAE3D2;border-top:none;border-radius:0 0 14px 14px;padding:24px 22px">
      <h2 style="margin:0 0 12px;font-size:19px;color:#0F2340">Your shipment has been delivered ✅</h2>
      <p style="font-size:14.5px;line-height:1.7;color:#68707F;margin:0 0 14px">
        Hi ${esc(opts.name || "there")}, your shipment <strong style="color:#0F2340">${esc(opts.trackingNumber)}</strong> has arrived.
        Thank you for shipping with Cross Border Cart.
      </p>
      <p style="font-size:14.5px;line-height:1.7;color:#68707F;margin:0">
        How did we do? Your honest review on Trustpilot helps other shoppers — and helps us improve.
      </p>
      <a href="${TRUSTPILOT_REVIEW_URL}" style="display:inline-block;margin-top:18px;background:#00B67A;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:10px">★ Review us on Trustpilot</a>
    </div>
    <p style="font-size:12px;color:#68707F;text-align:center;margin-top:16px">Questions about your delivery? Reply to this email or WhatsApp +971 52 535 0353.</p>
  </div></body></html>`;
}

/**
 * Send the delivered + review email once per shipment (atomic flag on the shipment).
 * Never throws — a review email must not break a status update.
 */
export async function sendTrustpilotInvite(opts: {
  userId?: any;
  trackingNumber?: string | null;
}) {
  try {
    if (process.env.TRUSTPILOT_INVITES_ENABLED === "false") return;
    const trackingNumber = String(opts.trackingNumber || "");
    if (!trackingNumber) return;

    // Claim the invite atomically so webhook retries / double clicks don't send twice.
    const shipment: any = await Shipment.findOneAndUpdate(
      { trackingNumber, $or: [{ trustpilotInvitedAt: { $exists: false } }, { trustpilotInvitedAt: null }] },
      { $set: { trustpilotInvitedAt: new Date() } },
      { new: true }
    )
      .select("userId customerEmail userEmail to trackingNumber")
      .lean();
    if (!shipment) return; // already invited (or unknown tracking number)

    const user: any = shipment.userId || opts.userId
      ? await UserModel.findById(shipment.userId || opts.userId).select("name email").lean()
      : null;

    const email = String(user?.email || shipment.customerEmail || shipment.userEmail || "").trim();
    if (!email) return;
    const name = String(user?.name || shipment.to?.name || "").trim();

    const bcc = process.env.TRUSTPILOT_AFS_BCC || undefined;

    await sendEmail({
      to: email,
      subject: `Delivered: ${trackingNumber} — how did we do?`,
      html: deliveredEmailHtml({ name, email, trackingNumber }),
      bcc,
    });
  } catch (e) {
    console.error("[trustpilot] invite failed", e);
  }
}
