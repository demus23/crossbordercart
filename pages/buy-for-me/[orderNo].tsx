// pages/buy-for-me/[orderNo].tsx — customer's Buy For Me order: see the quote, accept the
// terms and pay 100% upfront, then follow progress. Opened from the emailed link
// (?t=<token>). The token is moved to sessionStorage and removed from the address bar so
// it never reaches analytics.
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

const C = {
  navy: "#0F2340", gold: "#C9A227", goldDark: "#A8841A", goldText: "#7A5E0F", goldSoft: "#F3E7C9",
  ivory: "#FBF8F2", ink: "#1C2436", muted: "#68707F", line: "#EAE3D2",
};

type Order = {
  orderNo: string;
  status: "requested" | "quoted" | "paid" | "purchased" | "received" | "shipped" | "cancelled" | "expired";
  name: string;
  country: string;
  description: string;
  productLink: string;
  brandModel: string;
  quantity: number;
  offer: { productCostAED: number; serviceFeeAED: number; shippingDepositAED: number; note: string; expiresAt: string } | null;
  totalAED: number | null;
  paidAt: string | null;
  shippingNote: string;
};

const aed = (n?: number | null) => `AED ${Number(n || 0).toFixed(2)}`;
const date = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

const PROGRESS: Order["status"][] = ["paid", "purchased", "received", "shipped"];
const PROGRESS_LABEL: Record<string, string> = {
  paid: "Paid",
  purchased: "Bought",
  received: "At our Dubai warehouse",
  shipped: "Shipped",
};

export default function BuyForMeOrderPage() {
  const router = useRouter();
  const orderNo = String(router.query.orderNo || "");
  const [token, setToken] = useState("");
  const [order, setOrder] = useState<Order | null>(null);
  const [error, setError] = useState("");
  const [agree, setAgree] = useState(false);
  const [paying, setPaying] = useState(false);
  const [justPaid, setJustPaid] = useState(false);

  // Read the token once, keep it for this tab, and clean the URL.
  useEffect(() => {
    if (!router.isReady || !orderNo) return;
    const key = `cbc_bfm_${orderNo}`;
    const q = typeof router.query.t === "string" ? router.query.t : "";
    let t = q;
    try {
      if (q) sessionStorage.setItem(key, q);
      else t = sessionStorage.getItem(key) || "";
    } catch {
      /* storage unavailable */
    }
    setToken(t);
    if (router.query.paid === "1") setJustPaid(true);
    if (q || router.query.paid) router.replace(`/buy-for-me/${encodeURIComponent(orderNo)}`, undefined, { shallow: true });
    if (!t) setError("This link is incomplete. Please open the link from your email.");
  }, [router.isReady]); // eslint-disable-line react-hooks/exhaustive-deps

  const load = useCallback(async () => {
    if (!token || !orderNo) return null;
    const r = await fetch(`/api/buy-for-me/${encodeURIComponent(orderNo)}?t=${encodeURIComponent(token)}`);
    const d = await r.json().catch(() => ({}));
    if (!r.ok || !d.ok) {
      setError(d?.error || "We couldn't find this order.");
      return null;
    }
    setOrder(d.order);
    return d.order as Order;
  }, [token, orderNo]);

  useEffect(() => {
    load();
  }, [load]);

  // After Stripe redirects back, wait for the payment confirmation (webhook) to land.
  useEffect(() => {
    if (!justPaid || !order || order.status !== "quoted") return;
    let n = 0;
    const id = setInterval(async () => {
      n++;
      const o = await load();
      if ((o && o.status !== "quoted") || n >= 10) clearInterval(id);
    }, 3000);
    return () => clearInterval(id);
  }, [justPaid, order?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function pay() {
    setPaying(true);
    setError("");
    try {
      const r = await fetch(`/api/buy-for-me/${encodeURIComponent(orderNo)}/pay`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ t: token, agree }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.checkoutUrl) throw new Error(d?.error || "Couldn't start payment. Please try again.");
      window.location.href = d.checkoutUrl;
    } catch (e: any) {
      setError(e?.message || "Couldn't start payment.");
      setPaying(false);
    }
  }

  const card: React.CSSProperties = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 20, padding: "clamp(22px, 4vw, 32px)", boxShadow: "0 14px 34px -14px rgba(15,35,64,0.20)" };
  const rowS: React.CSSProperties = { display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: `1px dashed ${C.line}`, fontSize: 14.5 };

  return (
    <div style={{ background: C.ivory, minHeight: "100vh", fontFamily: "Inter, system-ui, -apple-system, sans-serif", color: C.ink }}>
      <Head>
        <title>{orderNo ? `${orderNo} · Buy For Me` : "Buy For Me"} | Cross Border Cart</title>
        <meta name="robots" content="noindex" />
      </Head>
      <SiteHeader />

      <main style={{ maxWidth: 640, margin: "0 auto", padding: "clamp(32px, 6vw, 56px) clamp(16px, 4vw, 24px) 72px" }}>
        <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "2.5px", color: C.goldText, marginBottom: 8 }}>BUY FOR ME · {orderNo}</div>

        {error && !order && (
          <div style={card}>
            <p style={{ margin: 0, color: C.muted }}>{error}</p>
            <p style={{ marginTop: 12, marginBottom: 0, fontSize: 14 }}>Need help? <a href="https://wa.me/971525350353" style={{ color: C.goldText, fontWeight: 700 }}>WhatsApp us</a>.</p>
          </div>
        )}

        {!order && !error && <div style={{ ...card, color: C.muted }}>Loading your order…</div>}

        {order && (
          <div style={card}>
            <h1 style={{ fontSize: "clamp(1.4rem, 3.5vw, 1.8rem)", fontWeight: 900, color: C.navy, margin: "0 0 6px" }}>
              {order.status === "requested" && "We're checking your item"}
              {order.status === "quoted" && (justPaid ? "Confirming your payment…" : "Your quote is ready")}
              {PROGRESS.includes(order.status) && (order.status === "shipped" ? "Your item is on its way" : "Payment received — thank you")}
              {order.status === "expired" && "This quote has expired"}
              {order.status === "cancelled" && "This order was cancelled"}
            </h1>
            <p style={{ color: C.muted, fontSize: 14.5, lineHeight: 1.6, margin: "0 0 18px" }}>
              {order.description}{order.quantity > 1 ? ` · Qty ${order.quantity}` : ""} → {order.country}
            </p>

            {order.status === "requested" && (
              <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.7, margin: 0 }}>
                We&apos;re checking availability and prices in the UAE. You&apos;ll get an email with your quote soon. Nothing is bought until you&apos;ve seen it and paid.
              </p>
            )}

            {order.offer && ["quoted", "expired"].includes(order.status) && (
              <>
                <div>
                  <div style={rowS}><span style={{ color: C.muted }}>Product price</span><strong>{aed(order.offer.productCostAED)}</strong></div>
                  <div style={rowS}><span style={{ color: C.muted }}>CBC service fee</span><strong>{aed(order.offer.serviceFeeAED)}</strong></div>
                  <div style={rowS}><span style={{ color: C.muted }}>Shipping deposit to {order.country}</span><strong>{aed(order.offer.shippingDepositAED)}</strong></div>
                  <div style={{ ...rowS, borderBottom: "none", fontSize: 17 }}><span style={{ fontWeight: 800, color: C.navy }}>Total to pay</span><strong style={{ color: C.navy }}>{aed(order.totalAED)}</strong></div>
                </div>
                {order.offer.note && <p style={{ background: C.ivory, borderRadius: 12, padding: "12px 14px", fontSize: 14, color: C.ink, lineHeight: 1.6 }}>{order.offer.note}</p>}
                <p style={{ fontSize: 13, color: order.status === "expired" ? "#b42318" : C.muted, margin: "8px 0 16px" }}>
                  {order.status === "expired" ? `Expired on ${date(order.offer.expiresAt)}. Prices change quickly — WhatsApp us for a fresh quote.` : `Valid until ${date(order.offer.expiresAt)}.`}
                </p>
              </>
            )}

            {order.status === "quoted" && !justPaid && (
              <>
                <div style={{ border: `1px solid ${C.line}`, borderRadius: 14, padding: "14px 16px", fontSize: 13.5, color: C.ink, lineHeight: 1.65 }}>
                  <strong style={{ color: C.navy }}>Buy For Me terms</strong>
                  <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                    <li>You pay 100% upfront. We buy the item only after your payment.</li>
                    <li>If the item is unavailable or the price goes up, we ask you first. If you don&apos;t want to continue, we refund you in full.</li>
                    <li>Sourced items can&apos;t be returned or exchanged, unless they arrive damaged or aren&apos;t what you ordered.</li>
                    <li>The shipping deposit is an estimate. After packing and weighing, we refund any difference, or ask you to pay the extra before shipping.</li>
                    <li>Import duties and taxes in your country aren&apos;t included and are paid by the receiver.</li>
                  </ul>
                </div>
                <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14, margin: "14px 0 16px", cursor: "pointer" }}>
                  <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
                  <span>I agree to the Buy For Me terms and the <Link href="/legal/terms" style={{ color: C.goldText }}>Terms of Service</Link>.</span>
                </label>
                <button
                  onClick={pay} disabled={!agree || paying}
                  style={{ width: "100%", background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 800, fontSize: 15.5, padding: 15, borderRadius: 12, border: "none", cursor: !agree || paying ? "not-allowed" : "pointer", opacity: !agree || paying ? 0.6 : 1 }}
                >
                  {paying ? "Opening secure payment…" : `Pay ${aed(order.totalAED)}`}
                </button>
              </>
            )}

            {order.status === "quoted" && justPaid && (
              <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.7 }}>
                We&apos;re waiting for confirmation from our payment provider. This usually takes a few seconds — you&apos;ll also get an email once it&apos;s confirmed.
              </p>
            )}

            {PROGRESS.includes(order.status) && (
              <>
                <div style={{ display: "flex", gap: 8, margin: "4px 0 16px" }}>
                  {PROGRESS.map((s) => {
                    const done = PROGRESS.indexOf(s) <= PROGRESS.indexOf(order.status);
                    return (
                      <div key={s} style={{ flex: 1, textAlign: "center" }}>
                        <div style={{ height: 6, borderRadius: 99, background: done ? C.gold : C.line, marginBottom: 6 }} />
                        <div style={{ fontSize: 12, fontWeight: done ? 700 : 500, color: done ? C.navy : C.muted }}>{PROGRESS_LABEL[s]}</div>
                      </div>
                    );
                  })}
                </div>
                <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.7, margin: 0 }}>
                  {order.status === "paid" && "We're buying your item now."}
                  {order.status === "purchased" && "Your item has been bought and is on its way to our Dubai warehouse."}
                  {order.status === "received" && "Your item is at our warehouse. We're checking, photographing and packing it."}
                  {order.status === "shipped" && (order.shippingNote || "Your item has left Dubai.")}
                </p>
                {order.totalAED != null && <p style={{ fontSize: 13, color: C.muted, marginTop: 12, marginBottom: 0 }}>Paid {aed(order.totalAED)}{order.paidAt ? ` on ${date(order.paidAt)}` : ""}.</p>}
              </>
            )}

            {order.status === "cancelled" && (
              <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.7, margin: 0 }}>If you paid for this order, your refund is being processed. Questions? WhatsApp us.</p>
            )}

            {error && <p style={{ color: "#b42318", fontSize: 13.5, marginTop: 12, marginBottom: 0 }}>{error}</p>}
          </div>
        )}

        <p style={{ fontSize: 13, color: C.muted, textAlign: "center", marginTop: 18 }}>
          Questions about your order? <a href="https://wa.me/971525350353" style={{ color: C.goldText, fontWeight: 700 }}>WhatsApp us</a> with your order number.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
