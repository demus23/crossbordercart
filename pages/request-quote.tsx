// pages/request-quote.tsx — "Get a shipping quote" for any destination (pricing request, not a shipment).
// Destination has an automatic rate (active Rate doc) -> instant estimate.
// No automatic rate -> customer submits a manual quote request (admin prices it).
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSession } from "next-auth/react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import { countryName, countryOptions, flagUrl } from "@/lib/countries";
import { citiesFor } from "@/lib/cities";
import { trackEvent } from "@/lib/analytics";

const C = {
  navy: "#0F2340", navyDeep: "#081527", gold: "#C9A227", goldDark: "#A8841A",
  goldSoft: "#F3E7C9", ivory: "#FBF8F2", ink: "#1C2436", muted: "#68707F",
  line: "#EAE3D2", green: "#1E8E5A", greenSoft: "#E7F6EE", red: "#B42318", redSoft: "#FEF3F2",
};
const shadowMd = "0 14px 34px -14px rgba(15,35,64,0.20)";

type Check =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "auto"; total: number | null; country: string }
  | { state: "manual" }
  | { state: "error"; message: string };

const input: React.CSSProperties = {
  width: "100%", border: `1px solid ${C.line}`, borderRadius: 10, padding: "11px 13px",
  fontSize: 14.5, fontFamily: "inherit", color: C.ink, background: "#fff", outline: "none",
};
// Standard CBC box sizes (L × W × H, cm) — most customers don't know their dimensions.
const BOXES = [
  { key: "small", name: "Small", dims: [23, 14, 4], hint: "Phone, cosmetics, small accessories" },
  { key: "medium", name: "Medium", dims: [35, 20, 15], hint: "Shoes, a few clothes, perfume set" },
  { key: "large", name: "Large", dims: [75, 35, 35], hint: "Bulk clothing, small appliances, mixed items" },
] as const;

const label: React.CSSProperties = { display: "block", fontSize: 12.5, fontWeight: 700, color: C.navy, marginBottom: 6 };

export default function RequestQuotePage() {
  const router = useRouter();
  const { data: session } = useSession();
  const loggedIn = !!session?.user;
  const options = useMemo(() => countryOptions(), []);

  const [country, setCountry] = useState("");
  const [weight, setWeight] = useState("");
  const [L, setL] = useState(""); const [W, setW] = useState(""); const [H, setH] = useState("");
  const [city, setCity] = useState("");
  const [contents, setContents] = useState("");
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [packageCount, setPackageCount] = useState("1");
  const [postal, setPostal] = useState("");
  const [declared, setDeclared] = useState("");
  const [speed, setSpeed] = useState("");
  const [box, setBox] = useState<string>(""); // small | medium | large | custom

  const [check, setCheck] = useState<Check>({ state: "idle" });
  const lastCountry = useRef("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [done, setDone] = useState<{ quoteNo: string } | null>(null);

  // Logged-in: prefill name/email from the account (email is where the quote is sent).
  useEffect(() => {
    const u: any = session?.user;
    if (!u) return;
    setName((v) => v || u.name || "");
    setEmail((v) => v || u.email || "");
  }, [session?.user]);

  // ?country=JP prefill
  useEffect(() => {
    if (!router.isReady) return;
    const c = String(router.query.country || "").toUpperCase();
    if (/^[A-Z]{2}$/.test(c)) setCountry(c);
    const w = Number(router.query.weight);
    if (Number.isFinite(w) && w > 0 && w <= 500) setWeight((cur) => cur || String(w));
  }, [router.isReady, router.query.country, router.query.weight]);

  // Automatic rate or manual quote?
  useEffect(() => {
    if (!country) { setCheck({ state: "idle" }); lastCountry.current = ""; return; }
    const kg = Number(weight);
    const ctrl = new AbortController();
    // Only show "checking…" when the country changes — re-pricing on weight edits
    // keeps the current panel mounted so the form doesn't flicker while typing.
    if (lastCountry.current !== country) setCheck({ state: "loading" });
    lastCountry.current = country;
    const t = setTimeout(async () => {
      try {
        const qs = new URLSearchParams({ countryCode: country, ...(kg > 0 ? { weightKg: String(kg) } : {}) });
        const r = await fetch(`/api/quotes/check?${qs}`, { signal: ctrl.signal });
        const d = await r.json();
        if (!d.ok) throw new Error(d.error || "Couldn't check this destination");
        setCheck(d.auto ? { state: "auto", total: d.breakdown?.total ?? null, country: d.country || countryName(country) } : { state: "manual" });
      } catch (e: any) {
        if (e?.name === "AbortError") return;
        setCheck({ state: "error", message: e?.message || "Something went wrong" });
      }
    }, 300);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [country, weight]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true); setSubmitError(null);
    try {
      const r = await fetch("/api/quotes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destinationCountry: country, destinationCity: city, weightKg: Number(weight),
          L: Number(L) || undefined, W: Number(W) || undefined, H: Number(H) || undefined,
          contents, customerNote: note, name, email, phone,
          packageCount: Number(packageCount) || 1, destinationPostalCode: postal,
          declaredValueAED: Number(declared) || undefined, preferredSpeed: speed || undefined,
        }),
      });
      const d = await r.json();
      if (r.status === 409 && d.code === "AUTO_RATE_AVAILABLE") {
        setCheck({ state: "auto", total: d.breakdown?.total ?? null, country: countryName(country) });
        return;
      }
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn't send your request");
      setDone({ quoteNo: d.quote.quoteNo });
      trackEvent("generate_lead", { lead_type: "shipping_quote", country });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e: any) {
      setSubmitError(e?.message || "Couldn't send your request");
    } finally {
      setSubmitting(false);
    }
  };

  const weightOk = Number(weight) > 0;
  const phoneOk = (() => { const d = phone.replace(/\D/g, ""); return d.length >= 8 && d.length <= 15; })();
  const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
  // Guests must leave a way for us to reply: email or WhatsApp.
  const contactOk = loggedIn || emailOk || phoneOk;
  const dimsCount = [L, W, H].filter((v) => Number(v) > 0).length;
  const dimsComplete = dimsCount === 3;
  const dimsPartial = dimsCount > 0 && !dimsComplete;
  const pkgs = Math.max(1, Math.round(Number(packageCount) || 1));
  // Couriers bill the higher of actual vs volumetric weight (L×W×H / 5000 per package).
  const volKg = dimsComplete ? Number((((Number(L) * Number(W) * Number(H)) / 5000) * pkgs).toFixed(2)) : null;
  const chargeableKg = volKg != null && weightOk ? Math.max(volKg, Number(weight)) : null;
  const manual = check.state === "manual";

  return (
    <div style={{ background: C.ivory, minHeight: "100vh", fontFamily: "Inter, system-ui, sans-serif", color: C.ink }}>
      <Head>
        <title>Get a Shipping Quote from the UAE | Cross Border Cart</title>
        <meta name="description" content="Ship from the UAE to any country. Instant rates for popular routes, and a personalised courier quote for every other destination — no payment until you approve it." />
        <link rel="canonical" href="https://crossbordercart.com/request-quote" />
      </Head>
      <SiteHeader />

      <main style={{ maxWidth: 680, margin: "0 auto", padding: "48px clamp(16px, 4vw, 24px) 80px" }}>
        <div style={{ textAlign: "center", marginBottom: 28 }}>
          <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "2.5px", color: C.goldDark, textTransform: "uppercase", marginBottom: 10 }}>UAE to the world</div>
          <h1 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.7rem, 4vw, 2.3rem)", fontWeight: 900, color: C.navy, margin: "0 0 8px" }}>Get a shipping quote</h1>
          <p style={{ fontSize: 15, color: C.muted, margin: 0 }}>Tell us where it's going. We'll show an instant rate or prepare a custom quote — no commitment.</p>
        </div>

        {done ? (
          <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 20, padding: 32, boxShadow: shadowMd, textAlign: "center" }}>
            <div style={{ fontSize: 38, marginBottom: 8 }}>✅</div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: C.navy, margin: "0 0 8px" }}>Quote request sent</h2>
            <p style={{ fontSize: 14.5, color: C.muted, lineHeight: 1.7, margin: "0 0 6px" }}>
              Reference <strong style={{ color: C.navy }}>{done.quoteNo}</strong>. Our shipping team will compare courier options for {countryName(country)} and send you a quote.
            </p>
            <p style={{ fontSize: 13.5, color: C.muted, margin: "0 0 22px" }}>No payment is required until you approve the quote.</p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
              {loggedIn ? (
                <Link href="/dashboard/quotes" style={btnGold}>View my quotes</Link>
              ) : (
                <>
                  <Link href="/signup" style={btnGold}>Get your free UAE address</Link>
                  <Link href="/login?callbackUrl=/dashboard/quotes" style={btnGhost}>Log in</Link>
                </>
              )}
            </div>
            {!loggedIn && (
              <p style={{ fontSize: 12.5, color: C.muted, marginTop: 16 }}>
                {email
                  ? <>We'll email your quote to <strong>{email}</strong>{phone ? <> and may message you on WhatsApp</> : null}. Sign up or log in with that email to accept and pay online.</>
                  : <>We'll send your quote on WhatsApp to <strong>{phone}</strong>.</>}
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={submit} style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 20, padding: "clamp(20px, 4vw, 30px)", boxShadow: shadowMd }}>
            <div className="rq-grid-2" style={{ marginBottom: 16 }}>
              <div>
                <span style={label}>Shipping from</span>
                <div style={{ ...input, display: "flex", alignItems: "center", gap: 10, background: C.ivory }}>
                  <img src={flagUrl("ae")} alt="" width={22} height={16} style={{ borderRadius: 3 }} /> United Arab Emirates
                </div>
              </div>
              <div>
                <label style={label} htmlFor="rq-country">Destination country</label>
                <select id="rq-country" required value={country} onChange={(e) => setCountry(e.target.value)} style={input}>
                  <option value="">Choose a country</option>
                  {options.map((o) => <option key={o.code} value={o.code}>{o.name}</option>)}
                </select>
              </div>
            </div>

            <div className="rq-grid-2" style={{ marginBottom: 14 }}>
              <div>
                <label style={label} htmlFor="rq-pc">Number of packages</label>
                <input id="rq-pc" required type="number" min="1" max="50" step="1" value={packageCount} onChange={(e) => setPackageCount(e.target.value)} style={input} />
              </div>
              <div>
                <label style={label} htmlFor="rq-w">Total weight (kg)</label>
                <input id="rq-w" required type="number" min="0.1" step="0.1" value={weight} onChange={(e) => setWeight(e.target.value)} style={input} placeholder="1.0" />
              </div>
            </div>

            <span style={label}>Box size{pkgs > 1 ? " — per package" : ""}</span>
            <div className="rq-boxes" role="radiogroup" aria-label="Box size">
              {BOXES.map((b) => {
                const active = box === b.key;
                return (
                  <button
                    key={b.key}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => { setBox(b.key); setL(String(b.dims[0])); setW(String(b.dims[1])); setH(String(b.dims[2])); }}
                    style={{
                      textAlign: "left", cursor: "pointer", fontFamily: "inherit", borderRadius: 12, padding: "11px 12px",
                      border: `1.5px solid ${active ? C.gold : C.line}`, background: active ? C.goldSoft : "#fff",
                    }}
                  >
                    <div style={{ fontSize: 14, fontWeight: 800, color: C.navy }}>📦 {b.name}</div>
                    <div style={{ fontSize: 12.5, fontWeight: 700, color: C.goldDark, margin: "2px 0" }}>{b.dims.join(" × ")} cm</div>
                    <div style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.4 }}>{b.hint}</div>
                  </button>
                );
              })}
              <button
                type="button"
                role="radio"
                aria-checked={box === "custom"}
                onClick={() => { setBox("custom"); setL(""); setW(""); setH(""); }}
                style={{
                  textAlign: "left", cursor: "pointer", fontFamily: "inherit", borderRadius: 12, padding: "11px 12px",
                  border: `1.5px solid ${box === "custom" ? C.gold : C.line}`, background: box === "custom" ? C.goldSoft : "#fff",
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 800, color: C.navy }}>📐 Custom</div>
                <div style={{ fontSize: 11.5, color: C.muted, lineHeight: 1.4, marginTop: 4 }}>I know my exact box size</div>
              </button>
            </div>

            {box === "custom" && (
              <div className="rq-grid-3" style={{ marginTop: 10 }}>
                <input aria-label="Length (cm)" type="number" min="1" value={L} onChange={(e) => setL(e.target.value)} style={input} placeholder="Length (cm)" />
                <input aria-label="Width (cm)" type="number" min="1" value={W} onChange={(e) => setW(e.target.value)} style={input} placeholder="Width (cm)" />
                <input aria-label="Height (cm)" type="number" min="1" value={H} onChange={(e) => setH(e.target.value)} style={input} placeholder="Height (cm)" />
              </div>
            )}
            <p style={{ fontSize: 12.5, color: dimsPartial ? C.red : C.muted, margin: "6px 0 0", lineHeight: 1.6 }}>
              {dimsPartial
                ? "Please enter length, width and height."
                : volKg != null
                ? <>Volumetric weight: <strong style={{ color: C.navy }}>{volKg} kg</strong>{chargeableKg != null && <> · couriers charge for <strong style={{ color: C.navy }}>{chargeableKg} kg</strong> (the higher of actual and volumetric)</>}</>
                : "Pick the closest box — couriers like DHL charge by volumetric weight when a box is large but light."}
            </p>

            {/* ─── Result panel ─── */}
            {check.state === "loading" && <p style={{ fontSize: 13, color: C.muted, margin: "16px 0 0" }}>Checking rates for {countryName(country)}…</p>}
            {check.state === "error" && <p style={{ fontSize: 13, color: C.red, margin: "16px 0 0" }}>{check.message}</p>}

            {check.state === "auto" && (
              <div style={{ marginTop: 18, background: C.greenSoft, border: `1px solid ${C.green}44`, borderRadius: 14, padding: "18px 20px" }}>
                <div style={{ fontSize: 13, fontWeight: 800, color: C.green, marginBottom: 6 }}>✓ Instant rate available for {check.country}</div>
                {weightOk && check.total != null ? (
                  <div style={{ fontSize: 24, fontWeight: 900, color: C.navy }}>AED {check.total.toFixed(2)} <span style={{ fontSize: 13, fontWeight: 600, color: C.muted }}>estimated for {weight} kg</span></div>
                ) : (
                  <div style={{ fontSize: 14, color: C.muted }}>Enter the weight to see your price.</div>
                )}
                <p style={{ fontSize: 12.5, color: C.muted, margin: "8px 0 14px", lineHeight: 1.6 }}>Final price is confirmed once your package is weighed at our Dubai warehouse.</p>
                <Link href={loggedIn ? "/mypackages" : "/signup"} style={btnGold}>{loggedIn ? "Ship my packages" : "Get your free UAE address"}</Link>
              </div>
            )}

            {manual && (
              <>
                <div style={{ marginTop: 18, background: C.goldSoft, border: `1px solid ${C.gold}88`, borderRadius: 14, padding: "18px 20px" }}>
                  <div style={{ fontSize: 14.5, fontWeight: 800, color: C.navy, marginBottom: 4 }}>Custom shipping quote</div>
                  <p style={{ fontSize: 13.5, color: C.ink, lineHeight: 1.65, margin: 0 }}>
                    Our shipping team will compare available courier options for {countryName(country)} and send you a personalised quote.
                    <strong> No payment required until you approve the quote.</strong>
                  </p>
                </div>

                <div className="rq-grid-2" style={{ marginTop: 18 }}>
                  <div><label style={label} htmlFor="rq-city">Destination city</label><input id="rq-city" value={city} onChange={(e) => setCity(e.target.value)} style={input} placeholder={citiesFor(country)[0] ? `e.g. ${citiesFor(country)[0]}` : "e.g. Tokyo"} list="rq-city-options" />
                    <datalist id="rq-city-options">{citiesFor(country).map((c) => <option key={c} value={c} />)}</datalist></div>
                  <div><label style={label} htmlFor="rq-zip">Postal code <span style={{ fontWeight: 500, color: C.muted }}>(where applicable)</span></label><input id="rq-zip" value={postal} onChange={(e) => setPostal(e.target.value)} style={input} placeholder="e.g. 100-0001" /></div>
                  <div><label style={label} htmlFor="rq-c">What's inside?</label><input id="rq-c" value={contents} onChange={(e) => setContents(e.target.value)} style={input} placeholder="e.g. clothes, perfume, phone" /></div>
                  <div><label style={label} htmlFor="rq-v">Declared item value (AED) <span style={{ fontWeight: 500, color: C.muted }}>(recommended)</span></label><input id="rq-v" type="number" min="0" step="1" value={declared} onChange={(e) => setDeclared(e.target.value)} style={input} placeholder="e.g. 850" /></div>
                  <div>
                    <label style={label} htmlFor="rq-s">Preferred shipping speed <span style={{ fontWeight: 500, color: C.muted }}>(optional)</span></label>
                    <select id="rq-s" value={speed} onChange={(e) => setSpeed(e.target.value)} style={input}>
                      <option value="">No preference — show me the best value</option>
                      <option value="economy">Economy — lowest price</option>
                      <option value="standard">Standard</option>
                      <option value="express">Express — fastest</option>
                    </select>
                  </div>
                </div>

                {(
                  <div style={{ marginTop: 18, borderTop: `1px solid ${C.line}`, paddingTop: 16 }}>
                    <div style={{ fontSize: 14, fontWeight: 800, color: C.navy, marginBottom: 2 }}>Where should we send your quote?</div>
                    <div style={{ fontSize: 12.5, color: C.muted, marginBottom: 12 }}>
                      {loggedIn
                        ? "We'll email your quote to your account email and show it under My quotes. Add WhatsApp for a faster reply."
                        : "Enter your WhatsApp number or email — at least one is required."}
                    </div>
                    <div className="rq-grid-contact">
                      <div><label style={label} htmlFor="rq-n">Your name</label><input id="rq-n" required value={name} onChange={(e) => setName(e.target.value)} style={input} /></div>
                      <div><label style={label} htmlFor="rq-p">WhatsApp number</label><input id="rq-p" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} style={{ ...input, borderColor: phone && !phoneOk ? C.red : C.line }} placeholder="+971 50 123 4567" /></div>
                      <div><label style={label} htmlFor="rq-e">Email{loggedIn ? " (account)" : ""}</label><input id="rq-e" type="email" value={email} readOnly={loggedIn} onChange={(e) => setEmail(e.target.value)} style={{ ...input, borderColor: email && !emailOk ? C.red : C.line, background: loggedIn ? C.ivory : "#fff" }} placeholder="you@example.com" /></div>
                    </div>
                    {!contactOk && (
                      <div style={{ fontSize: 12.5, color: C.red, marginTop: 6 }}>
                        {phone && !phoneOk ? "Enter your WhatsApp number with country code, e.g. +971 50 123 4567." : "Add your WhatsApp number or email so we can reply."}
                      </div>
                    )}
                  </div>
                )}

                {!dimsComplete && !dimsPartial && (
                  <div style={{ marginTop: 14, background: C.ivory, border: `1px dashed ${C.gold}`, borderRadius: 10, padding: "10px 14px", fontSize: 13, color: C.ink, lineHeight: 1.6 }}>
                    No box size selected — you can still send the request, but we'll give you a <strong>provisional</strong> quote until we know the box size.
                  </div>
                )}

                <div style={{ marginTop: 14 }}>
                  <label style={label} htmlFor="rq-note">Anything else we should know? (optional)</label>
                  <textarea id="rq-note" rows={3} value={note} onChange={(e) => setNote(e.target.value)} style={{ ...input, resize: "vertical" }} placeholder="Delivery deadline, fragile items, anything special…" />
                </div>

                {submitError && <div style={{ marginTop: 14, background: C.redSoft, color: C.red, borderRadius: 10, padding: "10px 14px", fontSize: 13.5 }}>{submitError}</div>}

                <button type="submit" disabled={submitting || !weightOk || dimsPartial || !contactOk} style={{ ...btnGold, width: "100%", marginTop: 18, border: "none", cursor: submitting || !weightOk || dimsPartial || !contactOk ? "not-allowed" : "pointer", opacity: submitting || !weightOk || dimsPartial || !contactOk ? 0.6 : 1, fontFamily: "inherit" }}>
                  {submitting ? "Sending…" : "Request shipping quote"}
                </button>
              </>
            )}
          </form>
        )}

        <p style={{ fontSize: 12.5, color: C.muted, textAlign: "center", marginTop: 22, lineHeight: 1.7 }}>
          Prefer to chat? Message us on WhatsApp at <a href="https://wa.me/971525350353" style={{ color: C.goldDark, fontWeight: 700 }}>+971 52 535 0353</a>.
        </p>
      </main>

      <SiteFooter />

      <style jsx global>{`
        .rq-grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
        .rq-grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
        .rq-boxes { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
        .rq-grid-contact { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; }
        @media (max-width: 640px) {
          .rq-grid-2 { grid-template-columns: 1fr; }
          .rq-boxes { grid-template-columns: 1fr 1fr; }
          .rq-grid-contact { grid-template-columns: 1fr; }
        }
      `}</style>
    </div>
  );
}

const btnGold: React.CSSProperties = {
  display: "inline-block", background: "linear-gradient(155deg, #C9A227, #A8841A)", color: "#fff",
  fontWeight: 700, fontSize: 14.5, padding: "13px 24px", borderRadius: 12, textDecoration: "none", textAlign: "center",
};
const btnGhost: React.CSSProperties = {
  display: "inline-block", background: "#fff", color: "#0F2340", border: "1.5px solid #EAE3D2",
  fontWeight: 700, fontSize: 14.5, padding: "12px 22px", borderRadius: 12, textDecoration: "none",
};
