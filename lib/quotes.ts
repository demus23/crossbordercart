// lib/quotes.ts — server helpers for the hybrid shipping-rate system.
// "Automatic rate" = an active Rate document for the destination country
// (same source /api/pricing/calculate and admin shipment creation use).
// No Rate -> customer gets a manual quote request instead.
import { cheapestRate } from "@/lib/rateLookup";
import { IShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { sendEmail } from "@/lib/email/resend";
import { countryName } from "@/lib/countries";

export const ADMIN_QUOTE_EMAIL =
  process.env.ADMIN_NOTIFY_EMAIL || "support@crossbordercart.com";

const SITE =
  process.env.NEXT_PUBLIC_SITE_URL ||
  process.env.NEXT_PUBLIC_APP_URL ||
  "https://crossbordercart.com";

/** Public estimate: cheapest courier with an active rate. Returns the customer total ONLY. */
export async function getAutoRate(countryCode: string, weightKg: number) {
  const code = String(countryCode || "").toUpperCase();
  if (!code || !(weightKg > 0)) return null;
  const best = await cheapestRate(code, weightKg);
  if (!best) return null;
  return {
    country: best.rate.country,
    countryCode: best.rate.countryCode,
    totalAED: best.breakdown.total,
  };
}

/** Courier volumetric weight (DHL/UPS/Aramex express standard: L×W×H cm / 5000). */
export const VOLUMETRIC_DIVISOR = 5000;
export function volumetricKg(dims?: { L?: number; W?: number; H?: number } | null, packageCount = 1) {
  if (!dims?.L || !dims?.W || !dims?.H) return null;
  return Number((((dims.L * dims.W * dims.H) / VOLUMETRIC_DIVISOR) * Math.max(1, packageCount)).toFixed(2));
}

export function generateQuoteNo() {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `Q-${ymd}-${rnd}`;
}

export function quoteTotal(q: Pick<IShippingQuoteRequest, "offer">, withInsurance: boolean) {
  const o = q.offer;
  if (!o) return 0;
  const t =
    Number(o.shippingPriceAED || 0) +
    Number(o.handlingFeeAED || 0) +
    (withInsurance && o.insuranceAvailable ? Number(o.insuranceFeeAED || 0) : 0);
  return Number(t.toFixed(2));
}

export function isExpired(q: Pick<IShippingQuoteRequest, "offer" | "status">) {
  return (
    q.status === "quoted" &&
    !!q.offer?.expiresAt &&
    new Date(q.offer.expiresAt).getTime() < Date.now()
  );
}

/** Safe shape for the customer — no internal history/admin fields. */
export function toCustomerQuote(q: any) {
  const status = isExpired(q) ? "expired" : q.status;
  return {
    _id: String(q._id),
    quoteNo: q.quoteNo,
    status,
    destinationCountry: q.destinationCountry,
    destinationCity: q.destinationCity || "",
    destinationPostalCode: q.destinationPostalCode || "",
    packageCount: q.packageCount || 1,
    preferredSpeed: q.preferredSpeed || null,
    declaredValueAED: q.declaredValueAED ?? null,
    weightKg: q.weightKg,
    dims: q.dims || null,
    contents: q.contents || "",
    createdAt: q.createdAt,
    offer: q.offer
      ? {
          courier: q.offer.courier,
          service: q.offer.service || "",
          shippingPriceAED: q.offer.shippingPriceAED,
          handlingFeeAED: q.offer.handlingFeeAED,
          insuranceAvailable: q.offer.insuranceAvailable,
          insuranceFeeAED: q.offer.insuranceFeeAED,
          estimatedDelivery: q.offer.estimatedDelivery || "",
          expiresAt: q.offer.expiresAt,
          adminNote: q.offer.adminNote || "",
        }
      : null,
    insuranceSelected: !!q.insuranceSelected,
    totalAED: q.totalAED ?? null,
    paidAt: q.paidAt || null,
  };
}

/* ─── emails (never throw — a failed email must not break the flow) ─── */
function wrap(title: string, body: string) {
  return `<!doctype html><html><body style="margin:0;background:#FBF8F2;font-family:Inter,Arial,sans-serif;color:#1C2436">
  <div style="max-width:560px;margin:0 auto;padding:28px 18px">
    <div style="background:#0F2340;color:#fff;border-radius:14px 14px 0 0;padding:18px 22px;font-weight:800;font-size:16px">Cross Border Cart</div>
    <div style="background:#fff;border:1px solid #EAE3D2;border-top:none;border-radius:0 0 14px 14px;padding:24px 22px">
      <h2 style="margin:0 0 14px;font-size:19px;color:#0F2340">${title}</h2>
      ${body}
    </div>
    <p style="font-size:12px;color:#68707F;text-align:center;margin-top:16px">Questions? Reply to this email or WhatsApp +971 52 535 0353.</p>
  </div></body></html>`;
}
function row(k: string, v: string) {
  return `<tr><td style="padding:6px 0;color:#68707F;font-size:14px">${k}</td><td style="padding:6px 0;text-align:right;font-weight:700;font-size:14px">${v}</td></tr>`;
}
function btn(href: string, label: string) {
  return `<a href="${href}" style="display:inline-block;margin-top:18px;background:#C9A227;color:#fff;text-decoration:none;font-weight:700;padding:13px 24px;border-radius:10px">${label}</a>`;
}
const esc = (s: any) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c] as string));

export async function emailAdminNewRequest(q: any) {
  try {
    await sendEmail({
      to: ADMIN_QUOTE_EMAIL,
      subject: `New shipping quote request ${q.quoteNo} — ${countryName(q.destinationCountry)}`,
      html: wrap(
        "New shipping quote request",
        `<table style="width:100%;border-collapse:collapse">
          ${row("Quote", esc(q.quoteNo))}
          ${row("Customer", esc(q.name))}
          ${q.email ? row("Email", esc(q.email)) : row("Email", "Not given — reply on WhatsApp")}
          ${q.phone ? row("WhatsApp", `<a href="https://wa.me/${String(q.phone).replace(/\D/g, "")}">${esc(q.phone)}</a>`) : ""}
          ${row("Destination", `${esc(q.destinationCity ? q.destinationCity + ", " : "")}${esc(countryName(q.destinationCountry))}${q.destinationPostalCode ? " " + esc(q.destinationPostalCode) : ""}`)}
          ${row("Packages", esc(q.packageCount || 1))}
          ${row("Total weight", `${esc(q.weightKg)} kg`)}
          ${q.dims?.L ? row("Dimensions (each)", `${esc(q.dims.L)} × ${esc(q.dims.W)} × ${esc(q.dims.H)} cm`) : row("Dimensions", "Not provided — quote is provisional")}
          ${volumetricKg(q.dims, q.packageCount) != null ? row("Volumetric weight", `${volumetricKg(q.dims, q.packageCount)} kg`) : ""}
          ${q.declaredValueAED ? row("Declared value", `AED ${esc(q.declaredValueAED)}`) : ""}
          ${q.preferredSpeed ? row("Preferred speed", esc(q.preferredSpeed)) : ""}
          ${q.contents ? row("Contents", esc(q.contents)) : ""}
        </table>
        ${btn(`${SITE}/admin/quotes`, "Open quote requests")}`
      ),
    });
  } catch (e) {
    console.error("[quotes] admin email failed", e);
  }
}

export async function emailCustomerReceived(q: any) {
  if (!q.email) return; // WhatsApp-only request — admin replies on WhatsApp
  try {
    await sendEmail({
      to: q.email,
      subject: `We received your shipping quote request (${q.quoteNo})`,
      html: wrap(
        "We're preparing your quote",
        `<p style="font-size:14px;line-height:1.7;color:#68707F;margin:0">
          Hi ${esc(q.name)}, thanks for your request to ship ${esc(q.weightKg)} kg to
          <strong style="color:#0F2340">${esc(countryName(q.destinationCountry))}</strong>.
          Our shipping team will compare available courier options and send you a personalised quote.
          No payment is needed until you approve it.
        </p>
        ${btn(`${SITE}/dashboard/quotes`, "View my quotes")}`
      ),
    });
  } catch (e) {
    console.error("[quotes] customer received email failed", e);
  }
}

export async function emailCustomerQuoted(q: any) {
  if (!q.email) return;
  try {
    const o = q.offer;
    await sendEmail({
      to: q.email,
      subject: `Your shipping quote to ${countryName(q.destinationCountry)} is ready (${q.quoteNo})`,
      html: wrap(
        "Your shipping quote is ready",
        `<table style="width:100%;border-collapse:collapse">
          ${row("Destination", esc(countryName(q.destinationCountry)))}
          ${row("Courier", `${esc(o.courier)}${o.service ? " · " + esc(o.service) : ""}`)}
          ${row("Shipping", `AED ${Number(o.shippingPriceAED).toFixed(2)}`)}
          ${Number(o.handlingFeeAED) > 0 ? row("Handling", `AED ${Number(o.handlingFeeAED).toFixed(2)}`) : ""}
          ${o.insuranceAvailable ? row("Optional insurance", `AED ${Number(o.insuranceFeeAED).toFixed(2)}`) : ""}
          ${o.estimatedDelivery ? row("Estimated delivery", esc(o.estimatedDelivery)) : ""}
          ${row("Valid until", new Date(o.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }))}
        </table>
        ${o.adminNote ? `<p style="font-size:13.5px;color:#68707F;line-height:1.7;margin-top:14px">${esc(o.adminNote)}</p>` : ""}
        ${btn(`${SITE}/dashboard/quotes`, "Review and pay")}`
      ),
    });
  } catch (e) {
    console.error("[quotes] customer quoted email failed", e);
  }
}

export async function emailQuotePaid(q: any) {
  const body = (forAdmin: boolean) =>
    `<table style="width:100%;border-collapse:collapse">
      ${row("Quote", esc(q.quoteNo))}
      ${forAdmin ? row("Customer", `${esc(q.name)}${q.email ? ` &lt;${esc(q.email)}&gt;` : ""}${q.phone ? ` · ${esc(q.phone)}` : ""}`) : ""}
      ${row("Destination", esc(countryName(q.destinationCountry)))}
      ${row("Courier", esc(q.offer?.courier || ""))}
      ${row("Paid", `AED ${Number(q.totalAED || 0).toFixed(2)}`)}
    </table>
    ${forAdmin ? btn(`${SITE}/admin/quotes`, "Create the shipment") : `<p style="font-size:14px;color:#68707F;line-height:1.7;margin-top:14px">We'll prepare your shipment and send tracking details as soon as it leaves Dubai.</p>`}`;
  if (q.email) try {
    await sendEmail({ to: q.email, subject: `Payment received — ${q.quoteNo}`, html: wrap("Payment received, thank you", body(false)) });
  } catch (e) {
    console.error("[quotes] customer paid email failed", e);
  }
  try {
    await sendEmail({ to: ADMIN_QUOTE_EMAIL, subject: `Quote paid ${q.quoteNo} — ready to ship`, html: wrap("Quote paid", body(true)) });
  } catch (e) {
    console.error("[quotes] admin paid email failed", e);
  }
}
