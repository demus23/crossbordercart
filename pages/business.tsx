// pages/business.tsx — CBC for Business: UAE receiving, storage, consolidation,
// procurement and shipping coordination for forwarders, agents, importers and sellers.
// Enquiries post to /api/business-enquiry (emailed to support).
import Head from "next/head";
import Link from "next/link";
import React, { useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import FloatingChatButton from "@/components/FloatingChatButton";
import AIChatbotModal from "@/components/AIChatbotModal";
import Turnstile, { resetTurnstile } from "@/components/Turnstile";
import { countries } from "@/utils/countries";
import { trackEvent } from "@/lib/analytics";

const C = {
  navy: "#0F2340",
  navyDeep: "#081527",
  gold: "#C9A227",
  goldDark: "#A8841A",
  goldText: "#7A5E0F",
  goldSoft: "#F3E7C9",
  ivory: "#FBF8F2",
  ink: "#1C2436",
  muted: "#68707F",
  line: "#EAE3D2",
};
const shadowSm = "0 4px 14px -6px rgba(15,35,64,0.12)";
const shadowMd = "0 14px 34px -14px rgba(15,35,64,0.20)";

const AUDIENCE = [
  { icon: "🚚", title: "Freight forwarders & couriers", desc: "A receiving and consolidation point in Dubai for your customers' UAE purchases." },
  { icon: "🛍️", title: "Overseas shopping agents", desc: "Your agents buy in the UAE; we receive, check and pack everything in one place." },
  { icon: "🏭", title: "Importers & wholesalers", desc: "Collect goods from several UAE suppliers and ship them together." },
  { icon: "💻", title: "Online sellers", desc: "Store stock in Dubai and send orders to customers abroad." },
];

const SERVICES = [
  { icon: "📍", title: "UAE receiving address", desc: "Suppliers and stores deliver to us. We log every delivery as it arrives." },
  { icon: "📷", title: "Inspection & photos", desc: "We check quantities and condition and send you photos before anything ships." },
  { icon: "📦", title: "Consolidation & repacking", desc: "Combine deliveries and repack them to cut volumetric weight and shipping cost." },
  { icon: "🏬", title: "Short-term storage", desc: "Hold goods while orders from different suppliers come together." },
  { icon: "🔎", title: "Procurement & sourcing", desc: "Find UAE suppliers, compare prices and buy on your behalf." },
  { icon: "✈️", title: "Shipping coordination", desc: "Ship with our courier partners, or hand over to your own forwarder." },
];

const STEPS = [
  ["Tell us your volumes", "Monthly weight, number of suppliers and the services you need."],
  ["Get a written proposal", "A monthly or per-shipment price, with the terms in writing."],
  ["Send goods to CBC", "Your suppliers deliver to our Dubai address under your account."],
  ["We handle the rest", "Receive, check, photograph, consolidate and ship — with updates at each step."],
];

const VOLUMES = ["Under 100 kg / month", "100–500 kg / month", "500–2,000 kg / month", "Over 2,000 kg / month", "Not sure yet"];
const SERVICE_OPTIONS = ["Receiving", "Storage", "Consolidation & repacking", "Procurement / sourcing", "International shipping"];

type Form = {
  company: string; name: string; email: string; phone: string; country: string;
  volume: string; services: string[]; message: string;
};
const initial: Form = { company: "", name: "", email: "", phone: "", country: "", volume: "", services: [], message: "" };

export default function BusinessPage() {
  const [chatOpen, setChatOpen] = useState(false);
  const [form, setForm] = useState<Form>(initial);
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [err, setErr] = useState("");

  const set = (k: keyof Form, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const toggle = (s: string) =>
    set("services", form.services.includes(s) ? form.services.filter((x) => x !== s) : [...form.services, s]);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (form.company.trim().length < 2) return fail("Please enter your company name.");
    if (form.name.trim().length < 3) return fail("Please enter your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(form.email.trim())) return fail("Please enter a valid email address.");
    if (!form.country) return fail("Please choose your country.");
    if (!form.volume) return fail("Please choose your expected monthly volume.");

    const fd = new FormData(e.currentTarget);
    setStatus("sending");
    try {
      const r = await fetch("/api/business-enquiry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          turnstileToken: String(fd.get("cf-turnstile-response") || ""),
          company_website: String(fd.get("company_website") || ""),
        }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.ok) {
        resetTurnstile();
        return fail(d?.error || "Couldn't send your enquiry. Please try again or message us on WhatsApp.");
      }
      trackEvent("generate_lead", { lead_type: "business", volume: form.volume });
      setStatus("sent");
      setForm(initial);
    } catch {
      resetTurnstile();
      fail("Network error. Please try again.");
    }
  }
  function fail(m: string) {
    setStatus("error");
    setErr(m);
  }

  const input: React.CSSProperties = {
    width: "100%", padding: "12px 14px", border: `1.5px solid ${C.line}`, borderRadius: 11,
    fontSize: 14.5, color: C.ink, background: C.ivory, outline: "none", fontFamily: "inherit",
  };
  const label: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: C.navy, marginBottom: 6, display: "block" };
  const h2: React.CSSProperties = { fontSize: "clamp(1.5rem, 3vw, 2.1rem)", fontWeight: 900, letterSpacing: "-0.01em", color: C.navy, marginBottom: 10 };
  const eyebrow: React.CSSProperties = { fontSize: 11, fontWeight: 700, letterSpacing: "2.5px", color: C.goldText, textTransform: "uppercase", marginBottom: 10 };

  return (
    <div style={{ background: "#fff", minHeight: "100vh", fontFamily: "Inter, system-ui, -apple-system, sans-serif", color: C.ink }}>
      <Head>
        <title>CBC for Business — UAE Warehouse, Consolidation &amp; Procurement | Cross Border Cart</title>
        <meta name="description" content="Your warehouse and logistics partner in the UAE. Receiving, inspection, storage, consolidation, procurement and international shipping from Dubai for forwarders, agents, importers and online sellers." />
        <link rel="canonical" href="https://crossbordercart.com/business" />
      </Head>

      <SiteHeader />

      <main>
        {/* HERO */}
        <section style={{ background: `linear-gradient(155deg, ${C.navy}, ${C.navyDeep})`, color: "#fff", padding: "clamp(56px, 8vw, 96px) clamp(16px, 4vw, 40px)" }}>
          <div style={{ maxWidth: 820, margin: "0 auto", textAlign: "center" }}>
            <div style={{ ...eyebrow, color: C.gold }}>CBC for Business</div>
            <h1 style={{ fontSize: "clamp(2rem, 5vw, 3.1rem)", fontWeight: 900, lineHeight: 1.1, letterSpacing: "-0.02em", marginBottom: 18 }}>
              Your warehouse and logistics partner in the UAE.
            </h1>
            <p style={{ fontSize: 17, lineHeight: 1.7, color: "rgba(255,255,255,0.82)", maxWidth: 640, margin: "0 auto 30px" }}>
              Receive, check, store, consolidate and ship your goods from Dubai — without opening your own UAE office.
            </p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
              <a href="#enquiry" style={{ background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 700, fontSize: 15, padding: "15px 28px", borderRadius: 12, textDecoration: "none" }}>
                Request a business proposal
              </a>
              <a href="https://wa.me/971525350353?text=Hi%20CBC%2C%20I%27m%20interested%20in%20your%20business%20services." target="_blank" rel="noreferrer" style={{ background: "rgba(255,255,255,0.08)", color: "#fff", border: "1.5px solid rgba(255,255,255,0.25)", fontWeight: 700, fontSize: 15, padding: "15px 28px", borderRadius: 12, textDecoration: "none" }}>
                Talk to us on WhatsApp
              </a>
            </div>
          </div>
        </section>

        {/* WHO IT'S FOR */}
        <section style={{ padding: "72px clamp(16px, 4vw, 40px)", background: "#fff" }}>
          <div style={{ maxWidth: 1100, margin: "0 auto" }}>
            <div style={{ textAlign: "center", marginBottom: 36 }}>
              <div style={eyebrow}>Who it&apos;s for</div>
              <h2 style={h2}>Built for businesses that buy in the UAE</h2>
            </div>
            <div className="biz-4">
              {AUDIENCE.map((a) => (
                <div key={a.title} style={{ border: `1px solid ${C.line}`, borderRadius: 18, padding: 24, boxShadow: shadowSm }}>
                  <div style={{ fontSize: 26, marginBottom: 12 }}>{a.icon}</div>
                  <h3 style={{ fontSize: 16, fontWeight: 800, color: C.navy, marginBottom: 8 }}>{a.title}</h3>
                  <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.65, margin: 0 }}>{a.desc}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* SERVICES */}
        <section style={{ padding: "72px clamp(16px, 4vw, 40px)", background: C.ivory }}>
          <div style={{ maxWidth: 1100, margin: "0 auto" }}>
            <div style={{ textAlign: "center", marginBottom: 36 }}>
              <div style={eyebrow}>Services</div>
              <h2 style={h2}>Use one service or all of them</h2>
              <p style={{ fontSize: 15, color: C.muted }}>Pay only for what you use.</p>
            </div>
            <div className="biz-3">
              {SERVICES.map((s) => (
                <div key={s.title} style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 18, padding: 24, boxShadow: shadowSm, display: "flex", gap: 14 }}>
                  <div style={{ fontSize: 24, flexShrink: 0 }}>{s.icon}</div>
                  <div>
                    <h3 style={{ fontSize: 16, fontWeight: 800, color: C.navy, marginBottom: 6 }}>{s.title}</h3>
                    <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.65, margin: 0 }}>{s.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* HOW IT WORKS + PRICING */}
        <section style={{ padding: "72px clamp(16px, 4vw, 40px)", background: "#fff" }}>
          <div style={{ maxWidth: 1000, margin: "0 auto" }}>
            <div style={{ textAlign: "center", marginBottom: 36 }}>
              <div style={eyebrow}>How it works</div>
              <h2 style={h2}>Up and running in four steps</h2>
            </div>
            <div className="biz-4">
              {STEPS.map(([t, d], i) => (
                <div key={t} style={{ textAlign: "center", padding: "0 6px" }}>
                  <div style={{ width: 44, height: 44, borderRadius: 99, background: C.goldSoft, color: C.goldText, fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>{i + 1}</div>
                  <h3 style={{ fontSize: 15.5, fontWeight: 800, color: C.navy, marginBottom: 6 }}>{t}</h3>
                  <p style={{ fontSize: 13.5, color: C.muted, lineHeight: 1.6, margin: 0 }}>{d}</p>
                </div>
              ))}
            </div>
            <div style={{ marginTop: 44, background: C.ivory, border: `1px solid ${C.line}`, borderRadius: 18, padding: "24px 26px", textAlign: "center" }}>
              <h3 style={{ fontSize: 17, fontWeight: 800, color: C.navy, marginBottom: 8 }}>Pricing</h3>
              <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.7, margin: 0, maxWidth: 640, marginInline: "auto" }}>
                Monthly plans for regular volumes, or pay per shipment. Your price depends on weight, storage time and the services you use — tell us your volumes and we&apos;ll send a written proposal.
              </p>
            </div>
          </div>
        </section>

        {/* ENQUIRY FORM */}
        <section id="enquiry" style={{ padding: "72px clamp(16px, 4vw, 40px) 88px", background: C.ivory }}>
          <div style={{ maxWidth: 680, margin: "0 auto" }}>
            <div style={{ textAlign: "center", marginBottom: 28 }}>
              <div style={eyebrow}>Get a proposal</div>
              <h2 style={h2}>Tell us about your business</h2>
              <p style={{ fontSize: 14.5, color: C.muted }}>We usually reply within one working day.</p>
            </div>

            <form onSubmit={onSubmit} style={{ position: "relative", background: "#fff", border: `1px solid ${C.line}`, borderRadius: 22, padding: "clamp(22px, 4vw, 34px)", boxShadow: shadowMd, display: "grid", gap: 16 }}>
              <div className="biz-row">
                <div><label style={label}>Company name *</label><input style={input} value={form.company} onChange={(e) => set("company", e.target.value)} autoComplete="organization" /></div>
                <div><label style={label}>Your name *</label><input style={input} value={form.name} onChange={(e) => set("name", e.target.value)} autoComplete="name" /></div>
              </div>
              <div className="biz-row">
                <div><label style={label}>Email *</label><input type="email" style={input} value={form.email} onChange={(e) => set("email", e.target.value)} autoComplete="email" /></div>
                <div><label style={label}>WhatsApp (optional)</label><input style={input} value={form.phone} onChange={(e) => set("phone", e.target.value)} placeholder="+251 …" autoComplete="tel" /></div>
              </div>
              <div className="biz-row">
                <div>
                  <label style={label}>Country *</label>
                  <select style={input} value={form.country} onChange={(e) => set("country", e.target.value)}>
                    <option value="">Select country…</option>
                    {countries.map((c: { code: string; name: string }) => <option key={c.code} value={c.name}>{c.name}</option>)}
                  </select>
                </div>
                <div>
                  <label style={label}>Expected monthly volume *</label>
                  <select style={input} value={form.volume} onChange={(e) => set("volume", e.target.value)}>
                    <option value="">Select…</option>
                    {VOLUMES.map((v) => <option key={v}>{v}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label style={label}>Services you need</label>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {SERVICE_OPTIONS.map((s) => {
                    const on = form.services.includes(s);
                    return (
                      <button
                        type="button" key={s} onClick={() => toggle(s)} aria-pressed={on}
                        style={{ border: `1.5px solid ${on ? C.gold : C.line}`, background: on ? C.goldSoft : "#fff", color: C.navy, fontWeight: 600, fontSize: 13.5, padding: "8px 14px", borderRadius: 99, cursor: "pointer" }}
                      >
                        {on ? "✓ " : ""}{s}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label style={label}>What do you ship, and where? (optional)</label>
                <textarea rows={4} style={{ ...input, resize: "vertical" }} value={form.message} onChange={(e) => set("message", e.target.value)} placeholder="e.g. Cosmetics and clothing from 5 suppliers in Dubai, shipped to Tripoli twice a month." />
              </div>

              {/* Honeypot: hidden from people, bots fill it in. */}
              <input type="text" name="company_website" tabIndex={-1} autoComplete="off" aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0 }} />
              <Turnstile />

              <button
                type="submit" disabled={status === "sending" || status === "sent"}
                style={{ background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 800, fontSize: 15, padding: 15, borderRadius: 12, border: "none", cursor: "pointer", opacity: status === "sending" || status === "sent" ? 0.65 : 1 }}
              >
                {status === "sending" ? "Sending…" : status === "sent" ? "Enquiry sent ✓" : "Request a proposal"}
              </button>
              {status === "sent" && <p style={{ fontSize: 13.5, color: C.goldText, textAlign: "center", margin: 0 }}>Thank you — we&apos;ll be in touch soon.</p>}
              {status === "error" && <p style={{ fontSize: 13.5, color: "#c0392b", textAlign: "center", margin: 0 }}>{err}</p>}
            </form>

            <p style={{ fontSize: 13, color: C.muted, textAlign: "center", marginTop: 18 }}>
              Shopping for yourself? <Link href="/signup" style={{ color: C.goldText, fontWeight: 700 }}>Get your free UAE address →</Link>
            </p>
          </div>
        </section>
      </main>

      <FloatingChatButton isOpen={chatOpen} onOpen={() => setChatOpen(true)} />
      <AIChatbotModal open={chatOpen} onClose={() => setChatOpen(false)} />
      <SiteFooter />

      <style jsx global>{`
        .biz-4 { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
        .biz-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px; }
        .biz-row { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
        @media (max-width: 960px) { .biz-4 { grid-template-columns: repeat(2, 1fr); } .biz-3 { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 600px) { .biz-4, .biz-3, .biz-row { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}
