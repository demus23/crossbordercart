// pages/dashboard/quotes.tsx — customer view of manual shipping quotes: review, accept & pay, decline.
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useCallback, useEffect, useState } from "react";
import type { GetServerSideProps } from "next";
import { getSession } from "next-auth/react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { countryName, flagUrl } from "@/lib/countries";

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const session = await getSession(ctx);
  if (!session) {
    return { redirect: { destination: "/login?callbackUrl=/dashboard/quotes", permanent: false } };
  }
  return { props: {} };
};

const C = {
  navy: "#0F2340", gold: "#C9A227", goldDark: "#A8841A", goldSoft: "#F3E7C9", ivory: "#FBF8F2",
  ink: "#1C2436", muted: "#68707F", line: "#EAE3D2", green: "#1E8E5A", greenSoft: "#E7F6EE",
  red: "#B42318", redSoft: "#FEF3F2", blue: "#1D4ED8", blueSoft: "#EFF4FF",
};

type Quote = {
  _id: string;
  quoteNo: string;
  status: "pending" | "quoted" | "accepted" | "paid" | "declined" | "expired" | "cancelled";
  destinationCountry: string;
  destinationCity: string;
  packageCount: number;
  weightKg: number;
  dims: { L?: number; W?: number; H?: number } | null;
  contents: string;
  createdAt: string;
  offer: null | {
    courier: string; service: string; shippingPriceAED: number; handlingFeeAED: number;
    insuranceAvailable: boolean; insuranceFeeAED: number; estimatedDelivery: string;
    expiresAt: string; adminNote: string;
  };
  insuranceSelected: boolean;
  totalAED: number | null;
  paidAt: string | null;
};

const STATUS: Record<Quote["status"], { label: string; color: string; bg: string }> = {
  pending: { label: "Preparing quote", color: C.goldDark, bg: C.goldSoft },
  quoted: { label: "Quote ready", color: C.blue, bg: C.blueSoft },
  accepted: { label: "Awaiting payment", color: C.blue, bg: C.blueSoft },
  paid: { label: "Paid", color: C.green, bg: C.greenSoft },
  declined: { label: "Declined", color: C.muted, bg: "#F2F2F2" },
  expired: { label: "Expired", color: C.red, bg: C.redSoft },
  cancelled: { label: "Cancelled", color: C.muted, bg: "#F2F2F2" },
};

const aed = (n: number) => `AED ${Number(n || 0).toFixed(2)}`;
const fmtDate = (d?: string | null) =>
  d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "";

function QuoteCard({ q, onChanged }: { q: Quote; onChanged: () => void }) {
  const [insurance, setInsurance] = useState(q.insuranceSelected);
  const [busy, setBusy] = useState<"pay" | "decline" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const s = STATUS[q.status];
  const o = q.offer;
  const payable = (q.status === "quoted" || q.status === "accepted") && !!o;
  const total = o ? o.shippingPriceAED + o.handlingFeeAED + (insurance && o.insuranceAvailable ? o.insuranceFeeAED : 0) : 0;

  const pay = async () => {
    setBusy("pay"); setErr(null);
    try {
      const r = await fetch(`/api/quotes/${q._id}/accept`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ insurance }),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn't start payment");
      window.location.href = d.checkoutUrl;
    } catch (e: any) {
      setErr(e?.message || "Couldn't start payment"); setBusy(null); onChanged();
    }
  };

  const decline = async () => {
    if (!window.confirm("Decline this quote?")) return;
    setBusy("decline"); setErr(null);
    try {
      const r = await fetch(`/api/quotes/${q._id}/decline`, { method: "POST" });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn't decline");
      onChanged();
    } catch (e: any) {
      setErr(e?.message || "Couldn't decline");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 18, padding: 22, boxShadow: "0 2px 10px -4px rgba(15,35,64,0.10)" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <img src={flagUrl(q.destinationCountry)} alt="" width={30} height={22} style={{ borderRadius: 4, boxShadow: "0 0 0 1px rgba(0,0,0,0.08)" }} />
          <div>
            <div style={{ fontSize: 16, fontWeight: 800, color: C.navy }}>
              {q.destinationCity ? `${q.destinationCity}, ` : ""}{countryName(q.destinationCountry)}
            </div>
            <div style={{ fontSize: 12.5, color: C.muted }}>
              {q.quoteNo} · {q.packageCount > 1 ? `${q.packageCount} pkgs · ` : ""}{q.weightKg} kg{q.dims?.L ? ` · ${q.dims.L}×${q.dims.W}×${q.dims.H} cm` : ""} · {fmtDate(q.createdAt)}
            </div>
          </div>
        </div>
        <span style={{ fontSize: 12, fontWeight: 700, color: s.color, background: s.bg, borderRadius: 99, padding: "5px 12px", whiteSpace: "nowrap" }}>{s.label}</span>
      </div>

      {q.status === "pending" && (
        <p style={{ fontSize: 13.5, color: C.muted, lineHeight: 1.65, margin: 0 }}>
          Our team is comparing courier options. You'll get an email as soon as your quote is ready — no payment needed until you approve it.
        </p>
      )}

      {o && q.status !== "pending" && (
        <div style={{ background: C.ivory, borderRadius: 12, padding: "14px 16px" }}>
          {[
            ["Courier", `${o.courier}${o.service ? ` · ${o.service}` : ""}`],
            ["Shipping", aed(o.shippingPriceAED)],
            ...(o.handlingFeeAED > 0 ? [["Handling", aed(o.handlingFeeAED)]] : []),
            ...(o.estimatedDelivery ? [["Estimated delivery", o.estimatedDelivery]] : []),
            [q.status === "expired" ? "Expired on" : "Valid until", fmtDate(o.expiresAt)],
          ].map(([k, v]) => (
            <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "4px 0" }}>
              <span style={{ color: C.muted }}>{k}</span><span style={{ fontWeight: 700, color: C.navy }}>{v}</span>
            </div>
          ))}

          {o.insuranceAvailable && (payable ? (
            <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, fontSize: 13.5, padding: "8px 0 2px", cursor: "pointer" }}>
              <span style={{ display: "flex", alignItems: "center", gap: 8, color: C.ink }}>
                <input type="checkbox" checked={insurance} onChange={(e) => setInsurance(e.target.checked)} /> Add shipping insurance
              </span>
              <span style={{ fontWeight: 700, color: C.navy }}>+ {aed(o.insuranceFeeAED)}</span>
            </label>
          ) : q.insuranceSelected ? (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13.5, padding: "4px 0" }}>
              <span style={{ color: C.muted }}>Insurance</span><span style={{ fontWeight: 700, color: C.navy }}>{aed(o.insuranceFeeAED)}</span>
            </div>
          ) : null)}

          <div style={{ display: "flex", justifyContent: "space-between", borderTop: `1px dashed ${C.line}`, marginTop: 8, paddingTop: 10, fontSize: 15 }}>
            <span style={{ fontWeight: 800, color: C.navy }}>Total</span>
            <span style={{ fontWeight: 900, color: C.navy }}>{aed(q.status === "paid" && q.totalAED != null ? q.totalAED : total)}</span>
          </div>
          {o.adminNote && <p style={{ fontSize: 12.5, color: C.muted, lineHeight: 1.6, margin: "10px 0 0" }}>{o.adminNote}</p>}
        </div>
      )}

      {q.status === "paid" && (
        <p style={{ fontSize: 13, color: C.green, margin: "12px 0 0", fontWeight: 600 }}>
          Paid {fmtDate(q.paidAt)}. We'll prepare your shipment and share tracking once it leaves Dubai.
        </p>
      )}

      {q.status === "expired" && (
        <Link href={`/request-quote?country=${q.destinationCountry}`} style={{ display: "inline-block", marginTop: 12, fontSize: 13.5, fontWeight: 700, color: C.goldDark }}>
          Request a new quote →
        </Link>
      )}

      {err && <div style={{ marginTop: 12, background: C.redSoft, color: C.red, borderRadius: 10, padding: "9px 12px", fontSize: 13 }}>{err}</div>}

      {payable && (
        <div style={{ display: "flex", gap: 10, marginTop: 14, flexWrap: "wrap" }}>
          <button onClick={pay} disabled={!!busy} style={{ flex: "1 1 200px", background: "linear-gradient(155deg, #C9A227, #A8841A)", color: "#fff", border: "none", borderRadius: 10, padding: "12px 18px", fontWeight: 700, fontSize: 14, cursor: busy ? "wait" : "pointer", fontFamily: "inherit" }}>
            {busy === "pay" ? "Opening secure payment…" : `Accept & pay ${aed(total)}`}
          </button>
          <button onClick={decline} disabled={!!busy} style={{ background: "#fff", color: C.muted, border: `1px solid ${C.line}`, borderRadius: 10, padding: "12px 18px", fontWeight: 700, fontSize: 14, cursor: busy ? "wait" : "pointer", fontFamily: "inherit" }}>
            {busy === "decline" ? "Declining…" : "Decline"}
          </button>
        </div>
      )}
    </div>
  );
}

export default function MyQuotesPage() {
  const router = useRouter();
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const r = await fetch("/api/quotes");
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn't load quotes");
      setQuotes(d.quotes || []);
    } catch (e: any) {
      setError(e?.message || "Couldn't load quotes");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const justPaid = typeof router.query.paid === "string";

  return (
    <div style={{ background: C.ivory, minHeight: "100vh", fontFamily: "Inter, system-ui, sans-serif", color: C.ink }}>
      <Head><title>My Shipping Quotes | Cross Border Cart</title><meta name="robots" content="noindex" /></Head>
      <SiteHeader />
      <main style={{ maxWidth: 760, margin: "0 auto", padding: "40px clamp(16px, 4vw, 24px) 80px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap", marginBottom: 22 }}>
          <div>
            <h1 style={{ fontSize: "clamp(1.5rem, 3.5vw, 2rem)", fontWeight: 900, color: C.navy, margin: 0 }}>My shipping quotes</h1>
            <p style={{ fontSize: 14, color: C.muted, margin: "4px 0 0" }}>Custom quotes for destinations without an instant rate.</p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <Link href="/dashboard" style={{ fontSize: 13.5, fontWeight: 700, color: C.navy, border: `1px solid ${C.line}`, background: "#fff", borderRadius: 10, padding: "10px 16px", textDecoration: "none" }}>Dashboard</Link>
            <Link href="/request-quote" style={{ fontSize: 13.5, fontWeight: 700, color: "#fff", background: C.navy, borderRadius: 10, padding: "10px 16px", textDecoration: "none" }}>New quote</Link>
          </div>
        </div>

        {justPaid && (
          <div style={{ background: C.greenSoft, border: `1px solid ${C.green}55`, color: C.green, borderRadius: 12, padding: "12px 16px", fontSize: 14, fontWeight: 600, marginBottom: 18 }}>
            ✓ Payment received. Thank you — we'll prepare your shipment and email you tracking details.
          </div>
        )}

        {loading && <p style={{ color: C.muted }}>Loading…</p>}
        {error && <div style={{ background: C.redSoft, color: C.red, borderRadius: 12, padding: "12px 16px", fontSize: 14 }}>{error}</div>}

        {!loading && !error && quotes.length === 0 && (
          <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 18, padding: 32, textAlign: "center" }}>
            <div style={{ fontSize: 32, marginBottom: 6 }}>🌍</div>
            <div style={{ fontSize: 16, fontWeight: 800, color: C.navy, marginBottom: 6 }}>No quotes yet</div>
            <p style={{ fontSize: 14, color: C.muted, margin: "0 0 16px" }}>Shipping somewhere without an instant rate? Request a custom quote.</p>
            <Link href="/request-quote" style={{ display: "inline-block", background: "linear-gradient(155deg, #C9A227, #A8841A)", color: "#fff", fontWeight: 700, padding: "12px 22px", borderRadius: 10, textDecoration: "none" }}>Request a quote</Link>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {quotes.map((q) => <QuoteCard key={q._id + q.status} q={q} onChanged={load} />)}
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
