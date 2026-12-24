// lib/paymentLinkNotify.ts — tell the customer their payment link is ready.
//
// • Email: sent automatically (Resend), branded, with a Pay button.
// • WhatsApp: a wa.me link with the message already written, for the admin to send in one tap.
//   Fully automatic WhatsApp needs Meta's WhatsApp Cloud API and an approved template
//   (WhatsApp doesn't allow businesses to start chats with free text). It switches on when
//   these Vercel env vars exist:
//     WHATSAPP_TOKEN, WHATSAPP_PHONE_NUMBER_ID, WHATSAPP_PAYMENT_TEMPLATE (template name),
//     optional WHATSAPP_TEMPLATE_LANG (default "en").
//   Template body should have 3 variables: {{1}} name, {{2}} amount, {{3}} payment link.
// Nothing here throws: a failed email or WhatsApp never blocks creating the link.
import { sendEmail } from "@/lib/email/resend";

export interface PaymentLinkInfo {
  url: string;
  amount: number; // major units, e.g. 160
  currency: string;
  invoiceNo: string;
  customerName?: string | null;
  customerEmail?: string | null;
  customerPhone?: string | null; // any format; normalised below
  phoneCountry?: string | null; // ISO2 of that phone's country if known (helps local numbers)
  trackingNumber?: string | null;
  description?: string | null;
}

const COUNTRY_DIAL: Record<string, string> = {
  AE: "971", SA: "966", QA: "974", KW: "965", BH: "973", OM: "968",
  KE: "254", UG: "256", TZ: "255", RW: "250", ET: "251", ER: "291", SO: "252", SS: "211", SD: "249",
  NG: "234", GH: "233", ZA: "27", EG: "20", MA: "212", DZ: "213", TN: "216", CM: "237", SN: "221",
  CI: "225", ZM: "260", ZW: "263", MW: "265", MZ: "258", AO: "244", CD: "243", DJ: "253",
  IN: "91", PK: "92", GB: "44", US: "1", CA: "1",
};

/** Digits only, with country code, no "+" (what wa.me wants). null if it can't be trusted. */
export function normalisePhone(raw: unknown, country?: string | null): string | null {
  let s = String(raw || "").trim();
  if (!s) return null;
  const plus = s.startsWith("+");
  s = s.replace(/\D/g, "");
  if (!s) return null;
  if (s.startsWith("00")) s = s.slice(2);
  else if (!plus && s.startsWith("0")) {
    const dial = COUNTRY_DIAL[String(country || "").toUpperCase()];
    if (!dial) return null; // local number, unknown country: don't guess
    s = dial + s.slice(1);
  }
  return s.length >= 9 && s.length <= 15 ? s : null;
}

const money = (n: number, c: string) => `${String(c || "AED").toUpperCase()} ${Number(n || 0).toFixed(2)}`;
const firstName = (n?: string | null) => (n ? String(n).trim().split(/\s+/)[0] : "");

export function paymentLinkMessage(i: PaymentLinkInfo): string {
  const hi = firstName(i.customerName) ? `Hi ${firstName(i.customerName)},` : "Hi,";
  const what = i.trackingNumber ? `your shipment ${i.trackingNumber}` : i.description || "your order";
  return [
    `${hi} your Cross Border Cart payment link is ready.`,
    ``,
    `Amount: ${money(i.amount, i.currency)} (invoice ${i.invoiceNo}) for ${what}.`,
    `Pay securely by card here: ${i.url}`,
    ``,
    `Thank you! — Cross Border Cart`,
  ].join("\n");
}

/** wa.me link with the message filled in; without a phone it opens WhatsApp to pick a chat. */
export function whatsappLink(i: PaymentLinkInfo): string {
  const phone = normalisePhone(i.customerPhone, i.phoneCountry);
  return `https://wa.me/${phone || ""}?text=${encodeURIComponent(paymentLinkMessage(i))}`;
}

const esc = (s: unknown) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const safeUrl = (u: string) => (/^https:\/\//.test(u) ? esc(u) : "#");

export function paymentLinkEmailHtml(i: PaymentLinkInfo): string {
  const name = firstName(i.customerName);
  const what = i.trackingNumber ? `shipment <strong>${esc(i.trackingNumber)}</strong>` : esc(i.description || "your order");
  return `<!doctype html><html><body style="margin:0;background:#FBF8F2;font-family:Inter,Arial,sans-serif;color:#1C2436">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px">
    <div style="background:#0F2340;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-weight:800;font-size:16px">Cross Border Cart</div>
    <div style="background:#fff;border:1px solid #EAE3D2;border-top:none;border-radius:0 0 14px 14px;padding:24px 22px">
      <h2 style="margin:0 0 14px;font-size:19px;color:#0F2340">Your payment link is ready</h2>
      <p style="font-size:14px;line-height:1.7;color:#68707F;margin:0 0 12px">${name ? `Hi ${esc(name)}, h` : "H"}ere is your secure payment link for ${what}.</p>
      <table style="width:100%;border-collapse:collapse">
        <tr><td style="padding:6px 0;color:#68707F;font-size:14px">Invoice</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${esc(i.invoiceNo)}</td></tr>
        <tr><td style="padding:6px 0;color:#68707F;font-size:14px">Amount</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${esc(money(i.amount, i.currency))}</td></tr>
      </table>
      <a href="${safeUrl(i.url)}" style="display:inline-block;margin-top:18px;background:#C9A227;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:10px">Pay ${esc(money(i.amount, i.currency))}</a>
      <p style="font-size:12px;line-height:1.6;color:#68707F;margin:16px 0 0">Card payment is handled by Stripe. If the button doesn't work, copy this link: ${safeUrl(i.url)}</p>
    </div>
    <p style="font-size:12px;color:#68707F;text-align:center;margin-top:16px">Questions? Reply to this email or WhatsApp +971 52 535 0353.</p>
  </div></body></html>`;
}

export async function emailPaymentLink(i: PaymentLinkInfo): Promise<{ sent: boolean; to?: string; error?: string }> {
  const to = String(i.customerEmail || "").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return { sent: false, error: "no valid email" };
  if (!process.env.RESEND_API_KEY) return { sent: false, to, error: "email not configured (RESEND_API_KEY)" };
  try {
    await sendEmail({ to, subject: `Payment link — ${money(i.amount, i.currency)} (${i.invoiceNo})`, html: paymentLinkEmailHtml(i) });
    return { sent: true, to };
  } catch (e: any) {
    console.warn("[payment-link] email failed:", e?.message || e);
    return { sent: false, to, error: "email failed" };
  }
}

export const whatsappAutoConfigured = () =>
  !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_PAYMENT_TEMPLATE);

/** Automatic WhatsApp via Meta Cloud API (approved template). Only when configured. */
export async function whatsappAutoSend(i: PaymentLinkInfo): Promise<{ sent: boolean; error?: string }> {
  if (!whatsappAutoConfigured()) return { sent: false, error: "not configured" };
  const to = normalisePhone(i.customerPhone, i.phoneCountry);
  if (!to) return { sent: false, error: "no usable phone number" };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 5000);
  try {
    const r = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(String(process.env.WHATSAPP_PHONE_NUMBER_ID))}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to,
        type: "template",
        template: {
          name: process.env.WHATSAPP_PAYMENT_TEMPLATE,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG || "en" },
          components: [
            {
              type: "body",
              parameters: [
                { type: "text", text: firstName(i.customerName) || "there" },
                { type: "text", text: money(i.amount, i.currency) },
                { type: "text", text: i.url },
              ],
            },
          ],
        },
      }),
      signal: ctrl.signal,
    });
    if (!r.ok) {
      console.warn("[payment-link] WhatsApp API", r.status, (await r.text().catch(() => "")).slice(0, 300));
      return { sent: false, error: `WhatsApp API ${r.status}` };
    }
    return { sent: true };
  } catch (e: any) {
    return { sent: false, error: e?.name === "AbortError" ? "WhatsApp timeout" : "WhatsApp failed" };
  } finally {
    clearTimeout(timer);
  }
}

export interface NotifyResult {
  email: { sent: boolean; to?: string; error?: string };
  whatsapp: { autoSent: boolean; error?: string; link: string; phone: string | null };
}

/** Email + WhatsApp for a new payment link. Never throws. */
export async function notifyPaymentLink(i: PaymentLinkInfo, opts: { email?: boolean; whatsapp?: boolean } = {}): Promise<NotifyResult> {
  const [email, wa] = await Promise.all([
    opts.email === false ? Promise.resolve({ sent: false, error: "skipped" }) : emailPaymentLink(i),
    opts.whatsapp === false ? Promise.resolve({ sent: false, error: "skipped" }) : whatsappAutoSend(i),
  ]);
  return {
    email,
    whatsapp: { autoSent: wa.sent, error: wa.sent ? undefined : wa.error, link: whatsappLink(i), phone: normalisePhone(i.customerPhone, i.phoneCountry) },
  };
}
