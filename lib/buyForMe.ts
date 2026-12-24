// lib/buyForMe.ts — server helpers for Buy For Me orders (numbers, totals, emails, payment).
import crypto from "crypto";
import { sendEmail } from "@/lib/email/resend";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";

export const ADMIN_EMAIL = process.env.ADMIN_NOTIFY_EMAIL || "support@crossbordercart.com";
const SITE = process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "https://crossbordercart.com";

/** Suggested CBC fee: 7% of the product cost, minimum AED 30. Admin can override. */
export const suggestedServiceFee = (productCostAED: number) =>
  Math.max(30, Math.round(productCostAED * 0.07 * 100) / 100);

export function generateOrderNo() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  return `BFM-${ymd}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
}
export const generateAccessToken = () => crypto.randomBytes(24).toString("hex");

export function orderTotal(o: { offer?: any }) {
  const f = o.offer;
  if (!f) return 0;
  return Number((Number(f.productCostAED || 0) + Number(f.serviceFeeAED || 0) + Number(f.shippingDepositAED || 0)).toFixed(2));
}

export const orderUrl = (o: { orderNo: string; accessToken: string }) =>
  `${SITE}/buy-for-me/${encodeURIComponent(o.orderNo)}?t=${o.accessToken}`;

/** Timing-safe token check. */
export function tokenMatches(o: { accessToken?: string }, t: unknown) {
  const a = Buffer.from(String(o.accessToken || ""));
  const b = Buffer.from(String(t || ""));
  return a.length > 0 && a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function isOfferExpired(o: { status: string; offer?: any }) {
  return o.status === "quoted" && !!o.offer?.expiresAt && new Date(o.offer.expiresAt).getTime() < Date.now();
}

/** Safe shape for the customer page — no token, history or admin fields. */
export function toCustomerOrder(o: any) {
  return {
    orderNo: o.orderNo,
    status: isOfferExpired(o) ? "expired" : o.status,
    name: o.name,
    country: o.country,
    description: o.description,
    productLink: o.productLink || "",
    brandModel: o.brandModel || "",
    quantity: o.quantity || 1,
    offer: o.offer
      ? {
          productCostAED: o.offer.productCostAED,
          serviceFeeAED: o.offer.serviceFeeAED,
          shippingDepositAED: o.offer.shippingDepositAED,
          note: o.offer.note || "",
          expiresAt: o.offer.expiresAt,
        }
      : null,
    totalAED: o.offer ? orderTotal(o) : null,
    paidAt: o.paidAt || null,
    shippingNote: o.status === "shipped" ? o.shippingNote || "" : "",
    createdAt: o.createdAt,
  };
}

/* ─── emails (never throw) ─── */
const esc = (s: any) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));
const aed = (n: any) => `AED ${Number(n || 0).toFixed(2)}`;
function wrap(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#FBF8F2;font-family:Inter,Arial,sans-serif;color:#1C2436">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px">
    <div style="background:#0F2340;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-weight:800;font-size:16px">Cross Border Cart · Buy For Me</div>
    <div style="background:#fff;border:1px solid #EAE3D2;border-top:none;border-radius:0 0 14px 14px;padding:24px 22px">
      <h2 style="margin:0 0 14px;font-size:19px;color:#0F2340">${title}</h2>${body}
    </div>
    <p style="font-size:12px;color:#68707F;text-align:center;margin-top:16px">Questions? Reply to this email or WhatsApp +971 52 535 0353.</p>
  </div></body></html>`;
}
const row = (k: string, v: string) =>
  `<tr><td style="padding:6px 0;color:#68707F;font-size:14px">${k}</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${v}</td></tr>`;
const btn = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;margin-top:18px;background:#C9A227;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:10px">${label}</a>`;
const p = (t: string) => `<p style="font-size:14px;line-height:1.7;color:#68707F;margin:0 0 12px">${t}</p>`;

async function safeSend(to: string, subject: string, html: string) {
  try {
    await sendEmail({ to, subject, html });
  } catch (e) {
    console.error("[buy-for-me] email failed:", subject, e);
  }
}

export async function emailCustomerRequestReceived(o: any) {
  await safeSend(
    o.email,
    `We received your Buy For Me request (${o.orderNo})`,
    wrap(
      "We're checking your item",
      p(`Hi ${esc(o.name)}, thanks for your request. We'll check availability and prices in the UAE and send you a full quote — product, our service fee and estimated shipping to <strong style="color:#0F2340">${esc(o.country)}</strong>.`) +
        p("Nothing is bought until you've seen the quote and paid.")
    )
  );
}

export async function emailCustomerQuote(o: any) {
  const f = o.offer;
  await safeSend(
    o.email,
    `Your Buy For Me quote is ready (${o.orderNo})`,
    wrap(
      "Your quote is ready",
      `<table style="width:100%;border-collapse:collapse">
        ${row("Item", esc(o.description.slice(0, 80)))}
        ${row("Product price", aed(f.productCostAED))}
        ${row("CBC service fee", aed(f.serviceFeeAED))}
        ${row("Shipping deposit", aed(f.shippingDepositAED))}
        ${row("Total to pay", aed(orderTotal(o)))}
        ${row("Valid until", new Date(f.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }))}
      </table>
      ${f.note ? p(esc(f.note)) : ""}
      ${btn(orderUrl(o), "Review and pay")}`
    )
  );
}

export async function emailPaid(o: any) {
  await safeSend(
    o.email,
    `Payment received — ${o.orderNo}`,
    wrap("Payment received, thank you", p(`We'll buy your item now and let you know when it arrives at our Dubai warehouse.`) + btn(orderUrl(o), "View your order"))
  );
  await safeSend(
    ADMIN_EMAIL,
    `Buy For Me PAID ${o.orderNo} — buy the item`,
    wrap(
      "Buy For Me order paid",
      `<table style="width:100%;border-collapse:collapse">
        ${row("Order", esc(o.orderNo))}
        ${row("Customer", `${esc(o.name)} &lt;${esc(o.email)}&gt;${o.phone ? " · " + esc(o.phone) : ""}`)}
        ${row("Item", esc(o.description.slice(0, 80)))}
        ${row("Paid", aed(o.totalAED ?? orderTotal(o)))}
      </table>${btn(`${SITE}/admin/buy-for-me`, "Open Buy For Me orders")}`
    )
  );
}

export async function emailShipped(o: any) {
  await safeSend(
    o.email,
    `Your item is on its way (${o.orderNo})`,
    wrap("Your item has shipped", p(`Your order to ${esc(o.country)} has left Dubai.`) + (o.shippingNote ? p(`<strong style="color:#0F2340">${esc(o.shippingNote)}</strong>`) : "") + btn(orderUrl(o), "View your order"))
  );
}

/** Mark paid exactly once (webhook). Returns the order if this call changed it. */
export async function markBuyForMePaid(orderId: string, stripeSessionId: string, amountAED?: number, opts: { notify?: boolean; by?: string } = {}) {
  const updated: any = await BuyForMeOrder.findOneAndUpdate(
    // "expired" too: they may have opened checkout just before the quote ran out.
    { _id: orderId, status: { $in: ["quoted", "expired"] } },
    {
      $set: { status: "paid", paidAt: new Date(), stripeSessionId, ...(amountAED ? { totalAED: amountAED } : {}) },
      $push: { history: { at: new Date(), status: "paid", by: opts.by || "stripe" } },
    },
    { new: true }
  ).lean();
  if (updated && opts.notify !== false) await emailPaid(updated);
  return updated;
}
