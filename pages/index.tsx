// pages/index.tsx — Cross Border Cart v10 (global shopping + shipping platform,
// Africa kept as a specialist market; non-rated countries go to a custom quote)
// 10 sections: Hero -> Three services -> Calculator -> How CBC works (steps +
// address + consolidation) -> Destinations by region (clickable) -> Shop without
// borders (retailers + sourcing) -> Why CBC -> Reviews -> FAQ -> Final CTA.
// Fraunces stays limited to the hero H1 + final CTA headline only; everything
// else is Inter. Real flag icons (flagcdn.com). No unverified stats/claims.
// Click tracking is global (_app.tsx + lib/analytics.ts); data-cta-location tags the section.
import Link from "next/link";
import React, { useState } from "react";
import Head from "next/head";
import Image from "next/image";
import ReviewsSection from "@/components/ReviewsSection";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import FloatingChatButton from "@/components/FloatingChatButton";
import AIChatbotModal from "@/components/AIChatbotModal";
import LandedCostCalculator from "@/components/LandedCostCalculator";
import TrustpilotWidget from "@/components/TrustpilotWidget";
import RecentBookings from "@/components/RecentBookings";
import { MIN_FOR_HOMEPAGE, recentBookings } from "@/lib/recentBookings";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? "https://crossbordercart.com";

/* ─── brand tokens — deep navy + brass gold, warm ivory paper ─── */
const C = {
  navy: "#0F2340",
  navyDeep: "#081527",
  gold: "#C9A227",
  goldDark: "#A8841A",
  goldText: "#7A5E0F", // AA-contrast gold for small text on white/ivory/goldSoft
  goldSoft: "#F3E7C9",
  ivory: "#FBF8F2",
  bg: "#FFFFFF",
  ink: "#1C2436",
  muted: "#68707F",
  line: "#EAE3D2",
  green: "#1E8E5A",
  greenSoft: "#E7F6EE",
  amber: "#8A5200",
  amberSoft: "#FDF1E0",
};

const shadowSm = "0 2px 10px -4px rgba(15,35,64,0.10)";
const shadowMd = "0 14px 34px -14px rgba(15,35,64,0.20)";

/* ═══ Shared building blocks ═══ */
function NumberBadge({ n }: { n: string }) {
  return (
    <div style={{
      width: 64, height: 64, borderRadius: "50%",
      background: `linear-gradient(155deg, ${C.navy}, ${C.navyDeep})`,
      border: `2px solid ${C.gold}`,
      display: "flex", alignItems: "center", justifyContent: "center",
      fontFamily: "Inter, sans-serif", fontSize: 22, fontWeight: 800, color: C.gold,
      margin: "0 auto", boxShadow: shadowSm, flexShrink: 0,
    }}>{n}</div>
  );
}

function Step({ n, icon, title, desc }: { n: string; icon: string; title: string; desc: string }) {
  return (
    <div className="step" style={{ textAlign: "center", padding: "0 10px", position: "relative" }}>
      <NumberBadge n={n} />
      <div style={{ fontSize: 20, margin: "14px 0 8px" }}>{icon}</div>
      <div style={{ fontFamily: "Inter, sans-serif", fontSize: 16, fontWeight: 800, color: C.navy, marginBottom: 6 }}>{title}</div>
      <p style={{ fontSize: 13, color: C.muted, lineHeight: 1.65 }}>{desc}</p>
    </div>
  );
}

function TrustItem({ icon, title, desc }: { icon: string; title: string; desc: string }) {
  return (
    <div style={{ display: "flex", gap: 16, alignItems: "flex-start" }}>
      <div style={{
        width: 50, height: 50, borderRadius: 14, flexShrink: 0,
        background: `linear-gradient(155deg, ${C.goldSoft}, #fff)`,
        border: `1px solid ${C.gold}55`,
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 21,
        boxShadow: shadowSm,
      }}>{icon}</div>
      <div>
        <div style={{ fontFamily: "Inter, sans-serif", fontSize: 15.5, fontWeight: 800, color: C.navy, marginBottom: 4 }}>{title}</div>
        <div style={{ fontSize: 13, color: C.muted, lineHeight: 1.65 }}>{desc}</div>
      </div>
    </div>
  );
}

function CategoryCard({ icon, name }: { icon: string; name: string }) {
  const [hover, setHover] = useState(false);
  return (
    <div
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      style={{
        background: "#fff", border: `1px solid ${hover ? C.gold : C.line}`,
        borderRadius: 18, padding: "26px 18px",
        display: "flex", flexDirection: "column", alignItems: "center", gap: 12,
        boxShadow: hover ? shadowMd : shadowSm,
        transform: hover ? "translateY(-3px)" : "none",
        transition: "all .22s ease",
      }}
    >
      <div style={{
        width: 58, height: 58, borderRadius: "50%",
        background: `linear-gradient(155deg, ${C.goldSoft}, #fff)`,
        border: `1px solid ${C.gold}66`,
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 25,
      }}>{icon}</div>
      <div style={{ fontFamily: "Inter, sans-serif", fontSize: 13.5, fontWeight: 700, color: C.navy, textAlign: "center" }}>{name}</div>
    </div>
  );
}

function FlagImg({ code, size = 22 }: { code: string; size?: number }) {
  return (
    <img
      src={`https://flagcdn.com/w40/${code}.png`}
      alt=""
      loading="lazy"
      decoding="async"
      width={size} height={Math.round(size * 0.73)}
      style={{ borderRadius: 3, boxShadow: "0 0 0 1px rgba(0,0,0,0.08)", objectFit: "cover", display: "block" }}
    />
  );
}

function FlagPill({ d }: { d: Dest }) {
  const href = d.page ? `/ship-to/${d.page}` : `/request-quote?country=${d.code.toUpperCase()}`;
  return (
    <Link
      href={href}
      prefetch={false}
      data-cta-location="destinations"
      title={d.page ? `Shipping to ${d.name}` : `Get a shipping quote for ${d.name}`}
      style={{
        display: "flex", alignItems: "center", gap: 9, textDecoration: "none",
        background: d.instant ? `linear-gradient(155deg, ${C.goldSoft}, #fff)` : "#fff",
        border: `1.5px solid ${d.instant ? C.gold : C.line}`,
        borderRadius: 99, padding: "8px 16px 8px 9px",
        fontWeight: 600, fontSize: 14, color: C.navy, boxShadow: shadowSm,
      }}
    >
      <FlagImg code={d.code} />
      {d.name}
      {d.instant && <span aria-label="instant rates" style={{ color: C.goldText, fontSize: 12 }}>★</span>}
    </Link>
  );
}

function FAQItem({ q, a, defaultOpen }: { q: string; a: string; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  return (
    <div
      onClick={() => setOpen(!open)}
      style={{
        background: "#fff", border: `1px solid ${C.line}`,
        borderLeftWidth: 3, borderLeftColor: open ? C.gold : C.line,
        borderRadius: 14, overflow: "hidden", cursor: "pointer",
        boxShadow: open ? shadowMd : shadowSm, transition: "all .2s",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 22px", gap: 12 }}>
        <span style={{ fontFamily: "Inter, sans-serif", fontSize: 14.5, fontWeight: 700, color: C.navy, flex: 1 }}>{q}</span>
        <span style={{
          width: 26, height: 26, borderRadius: "50%", flexShrink: 0,
          background: open ? C.gold : C.ivory, color: open ? "#fff" : C.muted,
          display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14,
          transform: open ? "rotate(180deg)" : "none", transition: "all .25s",
        }}>⌄</span>
      </div>
      {open && <p style={{ fontSize: 13.5, color: C.muted, lineHeight: 1.75, padding: "0 22px 20px", margin: 0 }}>{a}</p>}
    </div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 10, marginBottom: 10 }}>
      <span style={{ width: 22, height: 1, background: C.gold }} />
      <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "2.5px", color: C.goldText, textTransform: "uppercase" }}>{children}</span>
      <span style={{ width: 22, height: 1, background: C.gold }} />
    </div>
  );
}

/* ═══ Sample address card. Values are an illustrative example, not a real
   assigned address — so there is deliberately NO copy button (a copied
   example address could be pasted at a real checkout and lose a parcel). ═══ */
function AddressCard() {
  return (
    <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 20, boxShadow: shadowMd, overflow: "hidden", maxWidth: 400, margin: "0 auto", width: "100%" }}>
      <div style={{ background: `linear-gradient(155deg, ${C.navy}, ${C.navyDeep})`, padding: "14px 20px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <span style={{ color: "#fff", fontWeight: 800, fontSize: 13.5 }}>Your CBC Dubai address</span>
        <img src="https://flagcdn.com/w40/ae.png" alt="" width={22} height={16} loading="lazy" decoding="async" style={{ borderRadius: 3 }} />
      </div>
      <div style={{ padding: 22 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: "1.5px", color: C.goldText, background: C.goldSoft, borderRadius: 99, padding: "4px 10px", display: "inline-block", marginBottom: 8 }}>EXAMPLE ONLY</div>
        {[
          ["Name", "Amina W. (CBC-10482)"],
          ["Address", "CBC Receiving Centre"],
          ["City", "Dubai"],
          ["Country", "United Arab Emirates"],
          ["Phone", "Provided after signup"],
        ].map(([k, v], i, arr) => (
          <div key={k} style={{ display: "flex", justifyContent: "space-between", padding: "9px 0", borderBottom: i < arr.length - 1 ? `1px dashed ${C.line}` : "none", fontSize: 13.5 }}>
            <span style={{ color: C.muted }}>{k}</span>
            <span style={{ fontWeight: 700, color: C.navy, textAlign: "right" }}>{v}</span>
          </div>
        ))}
        <Link
          href="/signup"
          prefetch={false}
          data-cta-location="address_card"
          style={{
            display: "block", width: "100%", marginTop: 16, textAlign: "center",
            background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff",
            borderRadius: 10, padding: 12, fontWeight: 700, fontSize: 13.5, textDecoration: "none",
          }}
        >
          Get my real UAE address →
        </Link>
        <p style={{ fontSize: 11, color: C.muted, textAlign: "center", marginTop: 12, marginBottom: 0 }}>
          Your own address and suite ID are created when you sign up. Don&apos;t use this example at checkout.
        </p>
      </div>
    </div>
  );
}

/* ═══ Three core services ═══ */
type Service = { icon: string; title: string; lines: string[]; cta: string; href: string };
/* Homepage FAQ — also published as FAQPage structured data, so keep text identical. */
const HOME_FAQS: { q: string; a: string }[] = [
  { q: "Is it really free to create an account?", a: "Yes. Opening a CBC account and receiving your UAE address is free. International shipping, handling, storage and optional services such as consolidation may have separate charges where applicable. All CBC charges are confirmed before you pay." },
  { q: "Which countries can I ship to?", a: "We ship from the UAE to destinations worldwide. Popular routes such as Ethiopia, Kenya, Nigeria, Uganda and Ghana have instant rates. For other countries, we compare available couriers and send you a custom quote before you pay." },
  { q: "Can I send a parcel without shopping online?", a: "Yes. If you're in the UAE and need to send something abroad, request a quote with the destination and package details. We'll check available courier options and come back to you with a price before anything is booked." },
  { q: "What can I ship?", a: "Clothing, shoes, toys and most home items ship without issue. Phones, laptops, cosmetics and anything with batteries can face airline, carrier, customs or destination-country restrictions, so check before you buy. See our prohibited items page, or ask us on WhatsApp about a specific item." },
  { q: "Can I see photos of my packages?", a: "Yes. We photograph every parcel that arrives at our warehouse so you can check contents and condition before you choose to ship." },
  { q: "Can I combine multiple orders?", a: "Yes. Eligible packages can be consolidated into one shipment before international shipping. Final shipping cost depends on the combined package's weight, dimensions, destination and available carrier options." },
  { q: "Who pays customs duty?", a: "Import duty and taxes are set by the destination country. Use the calculator above for an estimate; the final amount is decided by customs. Ask us if you're unsure how duty works for your route." },
  { q: "How long does shipping take?", a: "Delivery time depends on your destination and the shipping option you choose. Use the calculator above for an estimate for your specific route, or ask us on WhatsApp." },
];

const SERVICES: Service[] = [
  { icon: "🛍️", title: "Shop & Ship", lines: ["Shop from UAE stores", "Get your free UAE address", "Consolidate eligible purchases"], cta: "Get Free Address", href: "/signup" },
  { icon: "📦", title: "International Shipping", lines: ["Need to send something abroad?", "We check available courier options", "Get a personalised quote"], cta: "Request a Quote", href: "/request-quote" },
  { icon: "🔎", title: "Buy For Me", lines: ["Send us a link or a photo", "We buy it in the UAE for you", "One quote: product, fee and shipping"], cta: "Request an Item", href: "/request-item" },
];
function ServiceCard({ s }: { s: Service }) {
  return (
    <div style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 20, padding: "28px 26px", boxShadow: shadowSm, display: "flex", flexDirection: "column" }}>
      <div style={{
        width: 54, height: 54, borderRadius: 16, marginBottom: 16,
        background: `linear-gradient(155deg, ${C.goldSoft}, #fff)`, border: `1px solid ${C.gold}66`,
        display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24,
      }}>{s.icon}</div>
      <h3 style={{ fontFamily: "Inter, sans-serif", fontSize: 18, fontWeight: 800, color: C.navy, marginBottom: 12 }}>{s.title}</h3>
      <ul style={{ listStyle: "none", padding: 0, margin: "0 0 22px", display: "flex", flexDirection: "column", gap: 8, flex: 1 }}>
        {s.lines.map((l) => (
          <li key={l} style={{ fontSize: 14, color: C.muted, display: "flex", gap: 8 }}>
            <span style={{ color: C.goldText, fontWeight: 900 }}>✓</span>{l}
          </li>
        ))}
      </ul>
      <Link
        href={s.href}
        prefetch={false}
        data-cta-location="service_cards"
        style={{
          background: s.href === "/signup" ? `linear-gradient(155deg, ${C.gold}, ${C.goldDark})` : C.navy,
          color: "#fff", fontWeight: 700, fontSize: 14, padding: "13px 18px", borderRadius: 11,
          textAlign: "center", textDecoration: "none",
        }}
      >
        {s.cta} →
      </Link>
    </div>
  );
}

/* ═══ Worldwide destinations. `page` = an existing /ship-to/<slug> page
   (lib/africaShippingData.ts — Africa plus worldwide). No page → quote form, prefilled.
   `instant` = routes with instant rates. Don't add a `page` slug that
   doesn't exist in africaShippingData (getStaticPaths uses fallback:false). ═══ */
type Dest = { code: string; name: string; page?: string; instant?: boolean };
const REGIONS: { name: string; countries: Dest[] }[] = [
  { name: "Africa · specialist routes", countries: [
    { code: "et", name: "Ethiopia", page: "ethiopia", instant: true },
    { code: "ke", name: "Kenya", page: "kenya", instant: true },
    { code: "ng", name: "Nigeria", page: "nigeria", instant: true },
    { code: "ug", name: "Uganda", page: "uganda", instant: true },
    { code: "gh", name: "Ghana", page: "ghana", instant: true },
    { code: "er", name: "Eritrea" },
    { code: "tz", name: "Tanzania", page: "tanzania" },
    { code: "rw", name: "Rwanda", page: "rwanda" },
    { code: "zm", name: "Zambia", page: "zambia" },
    { code: "so", name: "Somalia", page: "somalia" },
    { code: "za", name: "South Africa", page: "south-africa" },
    { code: "eg", name: "Egypt", page: "egypt" },
    { code: "ma", name: "Morocco", page: "morocco" },
  ]},
  { name: "Middle East", countries: [
    { code: "sa", name: "Saudi Arabia", page: "saudi-arabia" }, { code: "qa", name: "Qatar" }, { code: "kw", name: "Kuwait" },
    { code: "om", name: "Oman" }, { code: "bh", name: "Bahrain" },
  ]},
  { name: "Asia", countries: [
    { code: "in", name: "India", page: "india" }, { code: "pk", name: "Pakistan" }, { code: "ph", name: "Philippines" }, { code: "jp", name: "Japan", page: "japan" },
  ]},
  { name: "Europe", countries: [
    { code: "gb", name: "United Kingdom", page: "united-kingdom" }, { code: "de", name: "Germany" }, { code: "fr", name: "France" }, { code: "ch", name: "Switzerland", page: "switzerland" },
  ]},
  { name: "Americas & Oceania", countries: [
    { code: "us", name: "United States", page: "united-states" }, { code: "ca", name: "Canada" }, { code: "au", name: "Australia" }, { code: "nz", name: "New Zealand" },
  ]},
];

/* ═══════════════════════════════════════════
   MAIN PAGE
═══════════════════════════════════════════ */
export default function HomePage() {
  // Real store names shown as plain text with a neutral icon — deliberately
  // NOT using each brand's actual logo or trademarked colors, since that could
  // read as an official partnership. Paired with an explicit disclaimer below
  // the grid. Swap/expand this list as you confirm which retailers you want
  // to highlight; these are simply well-known examples.
  const CATEGORIES = [
    { emoji: "📦", name: "Amazon.ae" },
    { emoji: "✨", name: "Noon" },
    { emoji: "👗", name: "SHEIN" },
    { emoji: "👖", name: "Zara" },
    { emoji: "🛍️", name: "Namshi" },
    { emoji: "🛋️", name: "IKEA" },
    { emoji: "👟", name: "Adidas" },
    { emoji: "💄", name: "Sephora" },
  ];



  const [chatOpen, setChatOpen] = useState(false);

  return (
    <div style={{ background: C.bg, minHeight: "100vh", overflowX: "hidden", fontFamily: "Inter, system-ui, -apple-system, sans-serif", color: C.ink }}>
      <Head>
  <title>UAE Package Forwarding &amp; Worldwide Shipping | Cross Border Cart</title>

  <meta
    name="description"
    content="Get a free UAE shopping address, consolidate packages and ship internationally from Dubai with Cross Border Cart. Instant rates on selected routes and personalised shipping quotes for destinations worldwide."
  />

  <meta name="robots" content="index, follow" />

  <link rel="canonical" href="https://crossbordercart.com/" />

  <meta
    property="og:title"
    content="Cross Border Cart | Shop Anywhere. Ship from the UAE."
  />
  <meta
    property="og:description"
    content="Get your free UAE shopping address, shop UAE stores and ship your packages internationally from Dubai."
  />
  <meta property="og:type" content="website" />
  <meta property="og:url" content="https://crossbordercart.com/" />
  <meta
    property="og:image"
    content={`${SITE_URL}/og-cross-border-cart.png`}
  />

  <meta name="twitter:card" content="summary_large_image" />
  <meta
    name="twitter:title"
    content="Cross Border Cart | Shop Anywhere. Ship from the UAE."
  />
  <meta
    name="twitter:description"
    content="Get your free UAE shopping address, shop UAE stores and ship your packages internationally from Dubai."
  />
  <meta
    name="twitter:image"
    content={`${SITE_URL}/og-cross-border-cart.png`}
  />

  {/* Structured data: who CBC is, the site, and the FAQ (for Google and AI search) */}
  <script
    type="application/ld+json"
    dangerouslySetInnerHTML={{
      __html: JSON.stringify({
        "@context": "https://schema.org",
        "@graph": [
          {
            "@type": "Organization",
            "@id": `${SITE_URL}/#organization`,
            name: "Cross Border Cart",
            alternateName: "CBC",
            url: `${SITE_URL}/`,
            image: `${SITE_URL}/og-cross-border-cart.png`,
            description:
              "UAE package forwarding and international shipping from Dubai: a free UAE shopping address, package consolidation, Buy For Me purchasing and shipping to destinations worldwide, with specialist routes to Africa.",
            address: { "@type": "PostalAddress", addressLocality: "Dubai", addressCountry: "AE" },
            areaServed: "Worldwide",
            contactPoint: [
              { "@type": "ContactPoint", contactType: "customer service", telephone: "+971525350353", email: "support@crossbordercart.com", availableLanguage: ["English"] },
            ],
          },
          {
            "@type": "WebSite",
            "@id": `${SITE_URL}/#website`,
            url: `${SITE_URL}/`,
            name: "Cross Border Cart",
            publisher: { "@id": `${SITE_URL}/#organization` },
          },
          {
            "@type": "FAQPage",
            "@id": `${SITE_URL}/#faq`,
            mainEntity: HOME_FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
          },
        ],
      }),
    }}
  />

</Head>

      <SiteHeader />

      <main>

      {/* ═══ 1. HERO ═══ */}
      <section style={{ background: `linear-gradient(180deg, ${C.ivory} 0%, #fff 100%)`, padding: "clamp(40px, 6vw, 64px) clamp(16px, 4vw, 40px) 0" }}>
        <div className="hero-grid" style={{ maxWidth: 1160, margin: "0 auto", alignItems: "center" }}>
          <div>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 8, background: C.goldSoft, border: `1px solid ${C.gold}`, color: C.goldText, fontSize: 12, fontWeight: 700, letterSpacing: "1.5px", padding: "7px 15px", borderRadius: 99, marginBottom: 22 }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: C.gold, display: "inline-block" }} />
              YOUR UAE GATEWAY TO THE WORLD
            </span>
            <h1
  style={{
    fontFamily: "'Fraunces', serif",
    fontSize: "clamp(2.3rem, 5.5vw, 3.7rem)",
    fontWeight: 600,
    lineHeight: 1.1,
    letterSpacing: "-0.01em",
    marginBottom: 20,
    color: C.navy,
  }}
>
  Shop anywhere.<br />
  Ship from <span style={{ color: C.goldDark, fontStyle: "italic" }}>
    the UAE.
  </span>
</h1>
            <p style={{ fontSize: 17, color: C.muted, lineHeight: 1.7, maxWidth: 480, marginBottom: 30 }}>
              Shop UAE stores, or international retailers that deliver to the UAE, with your free UAE address. We handle parcel forwarding, product sourcing and international shipping from Dubai.
            </p>
            <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 28 }}>
              <Link href="/signup" prefetch={false} data-cta-location="hero" style={{ background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 700, fontSize: 15, padding: "15px 28px", borderRadius: 12, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8, boxShadow: "0 10px 24px -10px rgba(169,132,26,0.55)" }}>
                Get your free UAE address
              </Link>
              <Link href="/request-quote" data-cta-location="hero" style={{ background: "#fff", color: C.navy, border: `1.5px solid ${C.line}`, fontWeight: 700, fontSize: 15, padding: "15px 24px", borderRadius: 12, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}>
                Get a shipping quote
              </Link>
            </div>
            <div style={{ display: "flex", gap: 22, flexWrap: "wrap" }}>
              {["UAE shopping address", "International shipping", "Multiple couriers"].map((t) => (
                <span key={t} style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 13, color: C.muted }}>
                  <span style={{ color: C.goldText }}>✓</span>{t}
                </span>
              ))}
            </div>
          </div>

          <div style={{
            position: "relative", borderRadius: 22, overflow: "hidden",
            aspectRatio: "4 / 5", border: `1px solid ${C.line}`,
            boxShadow: "0 30px 60px -24px rgba(15,35,64,0.35)",
          }}>
            <Image
              src="/images/hero-shopper.jpg"
              alt="Shopper in Dubai with CBC packages ready to ship worldwide"
              fill
              priority
              sizes="(max-width: 860px) 100vw, 540px"
              quality={70}
              style={{ objectFit: "cover" }}
            />
            <div style={{ position: "absolute", inset: 0, background: "linear-gradient(0deg, rgba(8,21,39,0.35) 0%, transparent 30%)" }} />
          </div>
        </div>
      </section>

      {/* ═══ 2. THREE CORE SERVICES ═══ */}
      <section style={{ padding: "64px clamp(16px, 4vw, 40px) 56px", background: "#fff" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 36 }}>
            <Eyebrow>What we do</Eyebrow>
            <h2 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.6rem, 3.2vw, 2.3rem)", fontWeight: 900, letterSpacing: "-0.01em", color: C.navy, marginBottom: 8 }}>How can CBC help you?</h2>
            <p style={{ fontSize: 15, color: C.muted }}>
              Pick what you need. All three start from Dubai.{" "}
              <Link href="/business" data-cta-location="service_cards" style={{ color: C.goldText, fontWeight: 700, textDecoration: "none" }}>Shipping for a business? →</Link>
            </p>
          </div>
          <div className="svc-3-grid">
            {SERVICES.map((s) => <ServiceCard key={s.title} s={s} />)}
          </div>
        </div>
      </section>

      {/* ═══ 3. SHIPPING CALCULATOR ═══ */}
      <div id="calculator">
        <LandedCostCalculator />
      </div>

      {/* ═══ 3b. RECENTLY BOOKED WITH CBC (real, anonymised bookings) ═══ */}
      {recentBookings().length >= MIN_FOR_HOMEPAGE && <RecentBookings bookings={recentBookings({ limit: 10 })} background={C.ivory} />}

      {/* ═══ 4. HOW CBC WORKS (address + steps + consolidation) ═══ */}
      <section style={{ padding: "80px clamp(16px, 4vw, 40px) 64px", background: "#fff" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 48 }}>
            <Eyebrow>Simple &amp; Secure</Eyebrow>
            <h2 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.7rem, 3.5vw, 2.5rem)", fontWeight: 900, letterSpacing: "-0.01em", color: C.navy, marginBottom: 8 }}>From Online Shopping to Your Door</h2>
            <p style={{ fontSize: 15, color: C.muted }}>Shop online. Getting it from your CBC UAE address to your destination is the part we handle.</p>
          </div>
          <div style={{ position: "relative" }}>
            <div className="steps-connector" style={{ position: "absolute", top: 32, left: "10%", right: "10%", height: 1, background: `linear-gradient(90deg, transparent, ${C.gold}88 15%, ${C.gold}88 85%, transparent)` }} />
            <div className="steps-5-grid">
              <Step n="1" icon="🛍️" title="Shop" desc="Shop from eligible online stores that deliver to your CBC UAE address." />
              <Step n="2" icon="📍" title="Send to CBC" desc="Use your personal CBC UAE address at checkout." />
              <Step n="3" icon="📷" title="We Receive" desc="Your purchases arrive at our Dubai warehouse and are photographed." />
              <Step n="4" icon="📦" title="Consolidate & Ship" desc="Combine eligible packages into one shipment and choose a courier option." />
              <Step n="5" icon="🏠" title="Delivered" desc="Track your shipment until it reaches your door." />
            </div>
          </div>

          <div className="addr-grid" style={{ alignItems: "center", marginTop: 64 }}>
            <div>
              <h3 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.3rem, 2.6vw, 1.7rem)", fontWeight: 900, color: C.navy, marginBottom: 12 }}>
                Your shopping address in Dubai
              </h3>
              <p style={{ fontSize: 15, color: C.muted, lineHeight: 1.75, marginBottom: 18 }}>
                Create a free CBC account and you get a personal Dubai address. Use it at checkout on any store that ships within the UAE. Once your packages arrive, you see their weight, size and photos in your dashboard and decide what happens next.
              </p>
              <ul style={{ listStyle: "none", padding: 0, margin: "0 0 18px", display: "flex", flexDirection: "column", gap: 9 }}>
                {["One address for every order", "Photos of every package on arrival", "Ship, consolidate or hold from your dashboard"].map((t) => (
                  <li key={t} style={{ fontSize: 13.5, color: C.ink, display: "flex", alignItems: "center", gap: 9 }}>
                    <span style={{ color: C.goldText, fontWeight: 900 }}>✓</span>{t}
                  </li>
                ))}
              </ul>
              <Link href="/consolidation" style={{ fontSize: 13.5, fontWeight: 700, color: C.goldText, textDecoration: "none", borderBottom: `1px solid ${C.gold}88`, paddingBottom: 2 }}>
                How consolidation works →
              </Link>
            </div>
            <AddressCard />
          </div>
        </div>
      </section>

      {/* ═══ 5. WORLDWIDE DESTINATIONS (by region, clickable) ═══ */}
      <section style={{ padding: "72px clamp(16px, 4vw, 40px)", background: C.ivory }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 34 }}>
            <Eyebrow>Dubai to the World</Eyebrow>
            <h2 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.6rem, 3.2vw, 2.2rem)", fontWeight: 900, letterSpacing: "-0.01em", color: C.navy, marginBottom: 10 }}>Where We Deliver</h2>
            <p style={{ fontSize: 14, color: C.muted, maxWidth: 580, margin: "0 auto", lineHeight: 1.7 }}>
              Africa is our specialist market. Routes marked ★ have instant estimates in the calculator above. For other countries, tap the flag and we&apos;ll compare courier options and send you a quote before you pay.
            </p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 26 }}>
            {REGIONS.map((r) => (
              <div key={r.name}>
                <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "2px", color: C.goldText, textTransform: "uppercase", marginBottom: 12 }}>{r.name}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  {r.countries.map((d) => <FlagPill key={d.name} d={d} />)}
                </div>
              </div>
            ))}
          </div>
          <div style={{ marginTop: 30, background: "#fff", border: `1px solid ${C.line}`, borderRadius: 18, padding: "20px 24px", boxShadow: shadowSm, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
            <div style={{ flex: "1 1 300px", fontSize: 14, color: C.muted, lineHeight: 1.6 }}>
              <strong style={{ color: C.navy }}>Country not listed?</strong> Request shipping to destinations worldwide, subject to courier availability. Tell us the destination and package size and we&apos;ll send you a quote.
            </div>
            <Link href="/request-quote" data-cta-location="destinations" style={{ background: C.navy, color: "#fff", fontWeight: 700, fontSize: 14, padding: "12px 22px", borderRadius: 10, textDecoration: "none", whiteSpace: "nowrap" }}>
              Request a quote →
            </Link>
          </div>
        </div>
      </section>

      {/* ═══ 6. SHOP WITHOUT BORDERS (retailers + product sourcing) ═══ */}
      <section style={{ padding: "72px clamp(16px, 4vw, 40px)", background: "#fff" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 36 }}>
            <Eyebrow>Shop Without Borders</Eyebrow>
            <h2 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.5rem, 3vw, 2.1rem)", fontWeight: 900, letterSpacing: "-0.01em", color: C.navy, marginBottom: 8 }}>Shop Online. We&apos;ll Handle the Rest.</h2>
            <p style={{ fontSize: 14, color: C.muted, maxWidth: 560, margin: "0 auto" }}>
              Shop from eligible online stores that can deliver to your CBC Dubai address. From fashion and electronics to beauty, home and more — send your purchases to CBC and we&apos;ll handle the next step.
            </p>
          </div>
          <div className="cats-4-grid">
            {CATEGORIES.map((s) => <CategoryCard key={s.name} icon={s.emoji} name={s.name} />)}
          </div>
          <p style={{ fontSize: 11.5, color: C.muted, textAlign: "center", maxWidth: 620, margin: "20px auto 0", lineHeight: 1.7 }}>
            Popular examples — not an exhaustive list. Retailer names shown are for reference only; CBC is not affiliated with or endorsed by these retailers, and delivery availability can vary or change.
          </p>
          <div style={{
            marginTop: 34, background: `linear-gradient(155deg, ${C.navy}, ${C.navyDeep})`,
            borderRadius: 20, padding: "clamp(24px, 4vw, 36px)", color: "#fff",
            display: "flex", alignItems: "center", justifyContent: "space-between", gap: 20, flexWrap: "wrap",
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 16, flex: "1 1 320px" }}>
              <span style={{ fontSize: 30, flexShrink: 0 }}>🔎</span>
              <div>
                <div style={{ fontSize: 16.5, fontWeight: 800, marginBottom: 4 }}>Can&apos;t find what you&apos;re looking for?</div>
                <div style={{ fontSize: 13.5, color: "rgba(255,255,255,0.78)", lineHeight: 1.6 }}>Send us a link or photo. We buy it in the UAE and ship it to you — one quote, paid upfront.</div>
              </div>
            </div>
            <Link href="/request-item" data-cta-location="shop_section" style={{ background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 700, fontSize: 14, padding: "13px 24px", borderRadius: 10, textDecoration: "none", whiteSpace: "nowrap", flexShrink: 0 }}>
              Request an Item →
            </Link>
          </div>
        </div>
      </section>

      {/* ═══ 7. WHY CBC ═══ */}
      <section style={{ padding: "64px clamp(16px, 4vw, 40px)", background: C.ivory }}>
        <div style={{ maxWidth: 1000, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 36 }}>
            <Eyebrow>Why CBC</Eyebrow>
            <h2 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.5rem, 3vw, 2.1rem)", fontWeight: 900, letterSpacing: "-0.01em", color: C.navy }}>You stay in control of every package</h2>
          </div>
          <div className="trust-3-grid">
            <TrustItem icon="📷" title="Photos of every package" desc="We photograph every parcel at our Dubai warehouse, so you see what arrived before you ship it." />
            <TrustItem icon="📍" title="Track without login" desc="Follow your shipment step by step — and share the tracking link with family back home." />
            <TrustItem icon="💬" title="Real WhatsApp support" desc="Talk to real people who know your route, in your language." />
          </div>
        </div>
      </section>

      {/* ═══ 8. REAL CUSTOMER REVIEWS ═══ */}
      <section style={{ padding: "72px clamp(16px, 4vw, 40px)", background: "#fff" }}>
        <div style={{ maxWidth: 1100, margin: "0 auto" }}>
          <ReviewsSection />
          {/* Free-plan TrustBox. Hidden until NEXT_PUBLIC_TRUSTPILOT_BUSINESS_UNIT_ID is set. */}
          <TrustpilotWidget variant="reviewCollector" style={{ marginTop: 28 }} />
        </div>
      </section>

      {/* ═══ 9. FAQ ═══ */}
      <section style={{ padding: "72px clamp(16px, 4vw, 40px)", background: C.ivory }}>
        <div style={{ maxWidth: 740, margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: 40 }}>
            <Eyebrow>FAQ</Eyebrow>
            <h2 style={{ fontFamily: "Inter, sans-serif", fontSize: "clamp(1.7rem, 3.5vw, 2.4rem)", fontWeight: 900, letterSpacing: "-0.01em", color: C.navy, marginBottom: 8 }}>Common questions</h2>
            <p style={{ fontSize: 14, color: C.muted }}>Everything you need to know before you start shipping.</p>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {HOME_FAQS.map((f, i) => (
              <FAQItem key={f.q} defaultOpen={i === 0} q={f.q} a={f.a} />
            ))}
          </div>
        </div>
      </section>

      {/* ═══ 10. FINAL CTA ═══ */}
      <section style={{ margin: "0 clamp(16px, 4vw, 40px) 80px" }}>
        <div style={{
          maxWidth: 1100, margin: "0 auto",
          background: `linear-gradient(155deg, ${C.navy}, ${C.navyDeep})`,
          borderRadius: 28, padding: "clamp(36px, 6vw, 60px) clamp(20px, 4vw, 48px)",
          color: "#fff", textAlign: "center", position: "relative", overflow: "hidden",
          boxShadow: shadowMd,
        }}>
          <div style={{ position: "absolute", inset: 0, background: `radial-gradient(ellipse at 30% -10%, ${C.gold}22, transparent 55%)`, pointerEvents: "none" }} />
          <div style={{ position: "relative" }}>
            <h2 style={{ fontFamily: "'Fraunces', serif", fontSize: "clamp(1.7rem, 3.5vw, 2.4rem)", fontWeight: 600, marginBottom: 12 }}>Your UAE shopping address starts here</h2>
            <p style={{ fontSize: 15, color: "rgba(255,255,255,0.78)", lineHeight: 1.7, marginBottom: 28, maxWidth: 480, marginLeft: "auto", marginRight: "auto" }}>
              Create your free CBC account and your UAE address is ready right away — no credit card needed.
            </p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
              <Link href="/signup" prefetch={false} data-cta-location="final_cta" style={{ background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 700, fontSize: 15, padding: "15px 30px", borderRadius: 12, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}>
                Get My UAE Address
              </Link>
              <Link href="/track" style={{ background: "rgba(255,255,255,0.08)", color: "#fff", border: "1.5px solid rgba(255,255,255,0.3)", fontWeight: 700, fontSize: 15, padding: "15px 26px", borderRadius: 12, textDecoration: "none", display: "inline-flex", alignItems: "center", gap: 8 }}>
                Track a Shipment
              </Link>
            </div>
          </div>
        </div>
      </section>

      </main>

      <FloatingChatButton isOpen={chatOpen} onOpen={() => setChatOpen(true)} />
      <AIChatbotModal open={chatOpen} onClose={() => setChatOpen(false)} />
      <SiteFooter />

      <style jsx global>{`
        html { scroll-behavior: smooth; }
        body { background: #ffffff !important; }

        .hero-grid      { display: grid; grid-template-columns: 1.05fr 0.95fr; gap: 56px; }
        .addr-grid      { display: grid; grid-template-columns: 1fr 0.85fr; gap: 48px; }
        .svc-3-grid     { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; }
        .steps-5-grid   { display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px; position: relative; }
        .cats-4-grid    { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
        .trust-3-grid   { display: grid; grid-template-columns: repeat(3, 1fr); gap: 30px; }

        @media (max-width: 860px) {
          .hero-grid { grid-template-columns: 1fr; gap: 40px; }
          .addr-grid { grid-template-columns: 1fr; gap: 32px; }
          .svc-3-grid { grid-template-columns: 1fr; gap: 16px; }
        }
        @media (max-width: 640px) {
          .steps-5-grid    { grid-template-columns: 1fr; gap: 32px; }
          .steps-connector { display: none !important; }
          .cats-4-grid     { grid-template-columns: repeat(2, 1fr); }
          .trust-3-grid    { grid-template-columns: 1fr; gap: 22px; }
          h1, h2, h3 { word-break: keep-all; hyphens: none; }
        }
        @media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation: none !important; transition: none !important; } }
      `}</style>
    </div>
  );
}