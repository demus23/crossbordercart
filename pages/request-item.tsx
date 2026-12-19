// pages/request-item.tsx — CBC "Buy For Me": customer sends a link/photo, CBC quotes
// product + fee + shipping deposit, customer pays 100% upfront, CBC buys, checks and ships.
// Posts to /api/request-item, which saves a BuyForMeOrder (admin: /admin/buy-for-me) and
// emails support (with the optional photo) and the customer.
import Link from "next/link";
import React, { useState } from "react";
import Head from "next/head";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import FloatingChatButton from "@/components/FloatingChatButton";
import AIChatbotModal from "@/components/AIChatbotModal";
import { countries } from "@/utils/countries";
import { trackEvent } from "@/lib/analytics";
import Turnstile, { resetTurnstile } from "@/components/Turnstile";

// Kept in sync with isEmailOrPhone() in lib/security.ts (server re-checks).
function isEmailOrPhone(contact: string) {
  const c = contact.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c)) return true;
  return /^\+?\d{7,15}$/.test(c.replace(/[\s\-().]/g, ""));
}

function validate(f: FormState): string | null {
  if (f.description.trim().length < 3) return "Please describe what you're looking for (at least 3 characters).";
  if (f.name.trim().length < 3) return "Please enter your name (at least 3 characters).";
  if (!f.country) return "Please choose your destination country.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) return "Please enter a valid email address — we send your quote there.";
  if (f.phone.trim() && !isEmailOrPhone(f.phone)) return "Please check your WhatsApp number (include the country code).";
  if (f.productLink.trim() && !/^https?:\/\/\S+\.\S+/i.test(f.productLink.trim())) return "Product link should start with https://";
  if (f.brandModel.trim() && f.brandModel.trim().length < 2) return "Brand / model looks too short.";
  const q = Number(f.quantity);
  if (!Number.isInteger(q) || q < 1 || q > 999) return "Quantity should be between 1 and 999.";
  return null;
}

const C = {
  navy: "#0F2340",
  navyDeep: "#081527",
  gold: "#C9A227",
  goldDark: "#A8841A",
  goldSoft: "#F3E7C9",
  ivory: "#FBF8F2",
  bg: "#FFFFFF",
  ink: "#1C2436",
  muted: "#68707F",
  line: "#EAE3D2",
};

const shadowMd = "0 14px 34px -14px rgba(15,35,64,0.20)";

type FormState = {
  description: string;
  productLink: string;
  brandModel: string;
  budget: string;
  quantity: string;
  country: string;
  name: string;
  email: string;
  phone: string;
};

const initialForm: FormState = {
  description: "", productLink: "", brandModel: "", budget: "",
  quantity: "1", country: "", name: "", email: "", phone: "",
};

export default function RequestItemPage() {
  const [chatOpen, setChatOpen] = useState(false);
  const [form, setForm] = useState<FormState>(initialForm);
  const [photo, setPhoto] = useState<File | null>(null);
  const [status, setStatus] = useState<"idle" | "submitting" | "success" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState("");
  const [orderNo, setOrderNo] = useState("");

  function onChange(e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) {
    setForm((f) => ({ ...f, [e.target.name]: e.target.value }));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const problem = validate(form);
    if (problem) {
      setStatus("error");
      setErrorMsg(problem);
      return;
    }
    // Anti-spam fields that live outside React state.
    const fd = new FormData(e.currentTarget);
    setStatus("submitting");
    try {
      const body = new FormData();
      Object.entries(form).forEach(([k, v]) => body.append(k, v));
      if (photo) body.append("photo", photo);
      body.append("cf-turnstile-response", String(fd.get("cf-turnstile-response") || ""));
      body.append("company_website", String(fd.get("company_website") || ""));

      const res = await fetch("/api/request-item", { method: "POST", body });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        resetTurnstile(); // tokens are single-use
        setStatus("error");
        setErrorMsg(d?.error || "Something went wrong submitting your request. Please try again, or reach us on WhatsApp instead.");
        return;
      }
      const ok = await res.json().catch(() => ({}));
      setOrderNo(ok?.orderNo || "");
      trackEvent("item_request_submitted", { country: form.country });
      setStatus("success");
      setForm(initialForm);
      setPhoto(null);
    } catch {
      resetTurnstile();
      setStatus("error");
      setErrorMsg("Something went wrong submitting your request. Please try again, or reach us on WhatsApp instead.");
    }
  }

  const inputStyle: React.CSSProperties = {
    width: "100%", padding: "13px 16px", border: `1.5px solid ${C.line}`, borderRadius: 12,
    fontSize: 14.5, color: C.ink, background: C.ivory, outline: "none", fontFamily: "inherit",
  };
  const labelStyle: React.CSSProperties = { fontSize: 13, fontWeight: 700, color: C.navy, marginBottom: 7, display: "block" };

  return (
    <div style={{ background: C.bg, minHeight: "100vh", fontFamily: "Inter, system-ui, -apple-system, sans-serif", color: C.ink }}>
      <Head>
        <title>Buy For Me — We Buy in the UAE and Ship to You | Cross Border Cart</title>
        <meta name="description" content="Send us a link or photo of what you want from the UAE. We send one quote for the product, our fee and shipping, then buy it, check it and ship it to you." />
        <link rel="canonical" href="https://crossbordercart.com/request-item" />
      </Head>

      <SiteHeader />

      <section style={{ background: `linear-gradient(180deg, ${C.ivory} 0%, #fff 100%)`, padding: "clamp(40px, 6vw, 60px) clamp(16px, 4vw, 40px) 50px" }}>
        <div style={{ maxWidth: 640, margin: "0 auto", textAlign: "center" }}>
          <span style={{ fontSize: 36, display: "block", marginBottom: 12 }}>🔎</span>
          <h1 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.8rem, 4vw, 2.4rem)", fontWeight: 900, letterSpacing: "-0.01em", color: C.navy, marginBottom: 12 }}>
            Buy For Me
          </h1>
          <p style={{ fontSize: 15, color: C.muted, lineHeight: 1.7 }}>
            Send us a link or photo of what you want from the UAE. We send you one quote — product, our service fee and estimated shipping. Once you pay, we buy it, check it and ship it to you.
          </p>
        </div>
        <div className="bfm-steps" style={{ maxWidth: 760, margin: "28px auto 0" }}>
          {[
            ["1", "Send your request", "A link, photo or description"],
            ["2", "Get one quote", "Product + fee + shipping"],
            ["3", "Pay upfront", "Secure card payment"],
            ["4", "We buy & ship", "Checked and photographed first"],
          ].map(([n, t, d]) => (
            <div key={n} style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 14, padding: "14px 12px", textAlign: "center" }}>
              <div style={{ width: 30, height: 30, borderRadius: 99, background: C.goldSoft, color: "#7A5E0F", fontWeight: 900, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 8px", fontSize: 14 }}>{n}</div>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: C.navy }}>{t}</div>
              <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{d}</div>
            </div>
          ))}
        </div>
        <p style={{ fontSize: 12.5, color: C.muted, textAlign: "center", maxWidth: 620, margin: "16px auto 0", lineHeight: 1.6 }}>
          Our service fee starts from AED 30 and is shown in your quote. Nothing is bought until you&apos;ve paid. Import duties in your country aren&apos;t included.
        </p>
      </section>

      <section style={{ padding: "0 clamp(16px, 4vw, 40px) 70px" }}>
        <div style={{ maxWidth: 620, margin: "0 auto" }}>
          <form onSubmit={onSubmit} style={{ position: "relative", background: "#fff", border: `1px solid ${C.line}`, borderRadius: 22, padding: "clamp(24px, 4vw, 36px)", boxShadow: shadowMd, display: "grid", gap: 18 }}>

            <div>
              <label style={labelStyle}>What are you looking for? <span style={{ color: C.goldDark }}>*</span></label>
              <textarea
                name="description" value={form.description} onChange={onChange} required
                placeholder="Describe the product — as much detail as you can give helps us find the right options."
                rows={4}
                style={{ ...inputStyle, resize: "vertical", fontFamily: "inherit" }}
              />
            </div>

            <div>
              <label style={labelStyle}>Product link (optional)</label>
              <input type="url" name="productLink" value={form.productLink} onChange={onChange} placeholder="https://..." style={inputStyle} />
            </div>

            <div>
              <label style={labelStyle}>Photo (optional)</label>
              <input
                type="file" accept="image/*"
                onChange={(e) => setPhoto(e.target.files?.[0] ?? null)}
                style={{ ...inputStyle, padding: "10px 14px" }}
              />
            </div>

            <div className="req-row">
              <div>
                <label style={labelStyle}>Preferred brand / model (optional)</label>
                <input name="brandModel" value={form.brandModel} onChange={onChange} placeholder="e.g. Samsung, specific model" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Budget (optional)</label>
                <input name="budget" value={form.budget} onChange={onChange} placeholder="e.g. AED 500" style={inputStyle} />
              </div>
            </div>

            <div className="req-row">
              <div>
                <label style={labelStyle}>Quantity</label>
                <input type="number" min={1} name="quantity" value={form.quantity} onChange={onChange} style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Destination country <span style={{ color: C.goldDark }}>*</span></label>
                <select name="country" value={form.country} onChange={onChange} required style={inputStyle}>
                  <option value="">Select country…</option>
                  {countries.map((c: { code: string; name: string }) => (
                    <option key={c.code} value={c.name}>{c.name}</option>
                  ))}
                </select>
              </div>
            </div>

            <div className="req-row">
              <div>
                <label style={labelStyle}>Name <span style={{ color: C.goldDark }}>*</span></label>
                <input name="name" value={form.name} onChange={onChange} required placeholder="Your name" style={inputStyle} />
              </div>
              <div>
                <label style={labelStyle}>Email <span style={{ color: C.goldDark }}>*</span></label>
                <input type="email" name="email" value={form.email} onChange={onChange} required placeholder="We send your quote here" autoComplete="email" style={inputStyle} />
              </div>
            </div>

            <div>
              <label style={labelStyle}>WhatsApp (optional)</label>
              <input name="phone" value={form.phone} onChange={onChange} placeholder="+251 … — for quick questions about your item" autoComplete="tel" style={inputStyle} />
            </div>

            {/* Honeypot: hidden from people, bots fill it in. */}
            <input
              type="text"
              name="company_website"
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              style={{ position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0 }}
            />

            <Turnstile />

            <button
              type="submit"
              disabled={status === "submitting" || status === "success"}
              style={{
                background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff",
                fontWeight: 800, fontSize: 15, padding: "15px", borderRadius: 12, border: "none",
                cursor: status === "submitting" || status === "success" ? "not-allowed" : "pointer",
                opacity: status === "submitting" || status === "success" ? 0.65 : 1,
                marginTop: 4,
              }}
            >
              {status === "submitting" ? "Sending…" : status === "success" ? "Request sent ✓" : "Get my quote"}
            </button>

            {status === "success" && (
              <p style={{ fontSize: 13, color: C.goldDark, textAlign: "center", margin: 0 }}>
                Thanks{orderNo ? ` — your request number is ${orderNo}` : ""}. We&apos;ve emailed you a confirmation and will send your quote soon.
              </p>
            )}
            {status === "error" && (
              <p style={{ fontSize: 13, color: "#c0392b", textAlign: "center", margin: 0 }}>{errorMsg}</p>
            )}
          </form>

          <p style={{ fontSize: 12.5, color: C.muted, textAlign: "center", marginTop: 20 }}>
            Prefer WhatsApp? <Link href="/" style={{ color: C.goldDark, fontWeight: 700, textDecoration: "none" }}>Message us directly →</Link>
          </p>
        </div>
      </section>

      <FloatingChatButton isOpen={chatOpen} onOpen={() => setChatOpen(true)} />
      <AIChatbotModal open={chatOpen} onClose={() => setChatOpen(false)} />
      <SiteFooter />

      <style jsx global>{`
        .req-row { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        .bfm-steps { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        @media (max-width: 640px) { .bfm-steps { grid-template-columns: repeat(2, 1fr); } }
        @media (max-width: 560px) { .req-row { grid-template-columns: 1fr; } }
      `}</style>
    </div>
  );
}