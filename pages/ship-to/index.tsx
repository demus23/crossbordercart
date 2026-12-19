// pages/ship-to/index.tsx — hub page linking every /ship-to/[country] page, grouped by
// region, plus quote links for countries without their own page yet. Important for SEO:
// this is how Google discovers every destination page.
import { NextPage } from "next";
import Head from "next/head";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import {
  AFRICA_REGIONS,
  WORLD_REGIONS,
  countryCode,
  getCountriesByRegion,
} from "../../lib/africaShippingData";

const C = {
  navy: "#0F2340", navyDeep: "#081527", gold: "#C9A227", goldDark: "#A8841A", goldText: "#7A5E0F",
  goldSoft: "#F3E7C9", ivory: "#FBF8F2", ink: "#1C2436", muted: "#68707F", line: "#EAE3D2",
};

// Countries we ship to on request that don't have their own page yet.
const MORE: { code: string; name: string }[] = [
  { code: "ER", name: "Eritrea" }, { code: "QA", name: "Qatar" }, { code: "KW", name: "Kuwait" },
  { code: "OM", name: "Oman" }, { code: "BH", name: "Bahrain" }, { code: "PK", name: "Pakistan" },
  { code: "PH", name: "Philippines" }, { code: "DE", name: "Germany" }, { code: "FR", name: "France" },
  { code: "CA", name: "Canada" }, { code: "AU", name: "Australia" }, { code: "NZ", name: "New Zealand" },
];

const flag = (code: string) => `https://flagcdn.com/w40/${code.toLowerCase()}.png`;

function Card({ href, code, name, sub }: { href: string; code: string; name: string; sub?: string }) {
  return (
    <Link href={href} prefetch={false} className="st-card" data-cta-location="destinations_hub">
      <img src={flag(code)} alt="" width={28} height={20} loading="lazy" decoding="async" style={{ borderRadius: 3, flexShrink: 0, boxShadow: "0 0 0 1px rgba(0,0,0,0.06)" }} />
      <span style={{ flex: 1 }}>
        <span style={{ display: "block", fontWeight: 700, color: C.navy }}>{name}</span>
        {sub && <span style={{ display: "block", fontSize: 12, color: C.muted, marginTop: 1 }}>{sub}</span>}
      </span>
      <span style={{ color: C.goldText, fontWeight: 700 }}>→</span>
    </Link>
  );
}

const ShipToIndex: NextPage = () => {
  const byRegion = getCountriesByRegion();
  const h2: React.CSSProperties = { fontSize: 12, fontWeight: 800, letterSpacing: "2px", textTransform: "uppercase", color: C.goldText, margin: "0 0 14px" };

  return (
    <>
      <Head>
        <title>Shipping Destinations from the UAE — Africa &amp; Worldwide | Cross Border Cart</title>
        <meta name="description" content="Ship from the UAE to Africa and worldwide. Specialist African routes with instant estimates, plus personalised courier quotes for Saudi Arabia, India, Japan, the UK, Switzerland, the US and more." />
        <link rel="canonical" href="https://crossbordercart.com/ship-to" />
      </Head>

      <div style={{ background: C.ivory, minHeight: "100vh", fontFamily: "Inter, system-ui, -apple-system, sans-serif", color: C.ink }}>
        <SiteHeader />
        <main>
          <section style={{ background: `linear-gradient(155deg, ${C.navy}, ${C.navyDeep})`, color: "#fff", padding: "clamp(48px, 7vw, 80px) 20px", textAlign: "center" }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "2.5px", color: C.gold, marginBottom: 10 }}>DUBAI TO THE WORLD</div>
            <h1 style={{ fontSize: "clamp(1.9rem, 4.5vw, 2.8rem)", fontWeight: 900, margin: "0 0 12px", letterSpacing: "-0.01em" }}>Where do you want to ship to?</h1>
            <p style={{ fontSize: 16.5, color: "rgba(255,255,255,0.8)", maxWidth: 620, margin: "0 auto", lineHeight: 1.7 }}>
              Tracked delivery from the UAE to Africa — our specialist market — and to destinations worldwide.
            </p>
          </section>

          <div style={{ maxWidth: 1040, margin: "0 auto", padding: "44px 20px 72px" }}>
            <h2 style={{ fontSize: "clamp(1.3rem, 2.6vw, 1.7rem)", fontWeight: 900, color: C.navy, margin: "0 0 4px" }}>Africa — specialist routes</h2>
            <p style={{ fontSize: 14, color: C.muted, margin: "0 0 24px" }}>Instant estimates in our calculator, express and economy options, and local customs guidance.</p>
            {AFRICA_REGIONS.filter((r) => byRegion[r]?.length).map((region) => (
              <section key={region} style={{ marginBottom: 26 }}>
                <h3 style={h2}>{region}</h3>
                <div className="st-grid">
                  {byRegion[region].map((c) => <Card key={c.slug} href={`/ship-to/${c.slug}`} code={countryCode(c)} name={c.name} />)}
                </div>
              </section>
            ))}

            <h2 style={{ fontSize: "clamp(1.3rem, 2.6vw, 1.7rem)", fontWeight: 900, color: C.navy, margin: "40px 0 4px" }}>Worldwide</h2>
            <p style={{ fontSize: 14, color: C.muted, margin: "0 0 24px" }}>We compare courier options for your parcel and send you a personalised quote before anything is booked.</p>
            {WORLD_REGIONS.filter((r) => byRegion[r]?.length).map((region) => (
              <section key={region} style={{ marginBottom: 26 }}>
                <h3 style={h2}>{region}</h3>
                <div className="st-grid">
                  {byRegion[region].map((c) => <Card key={c.slug} href={`/ship-to/${c.slug}`} code={countryCode(c)} name={c.name} sub="Personalised quote" />)}
                </div>
              </section>
            ))}

            <section style={{ marginBottom: 26 }}>
              <h3 style={h2}>More destinations — on request</h3>
              <div className="st-grid">
                {MORE.map((c) => <Card key={c.code} href={`/request-quote?country=${c.code}`} code={c.code} name={c.name} sub="Get a quote" />)}
              </div>
            </section>

            <div style={{ marginTop: 30, background: "#fff", border: `1px solid ${C.line}`, borderRadius: 18, padding: "22px 24px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 300px", fontSize: 14.5, color: C.muted, lineHeight: 1.6 }}>
                <strong style={{ color: C.navy }}>Country not listed?</strong> Request shipping to destinations worldwide, subject to courier availability.
              </div>
              <Link href="/request-quote" prefetch={false} style={{ background: C.navy, color: "#fff", fontWeight: 700, fontSize: 14, padding: "12px 22px", borderRadius: 10, textDecoration: "none", whiteSpace: "nowrap" }}>
                Request a quote →
              </Link>
            </div>
          </div>
        </main>
        <SiteFooter />
      </div>

      <style jsx global>{`
        .st-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: 12px; }
        .st-card {
          display: flex; align-items: center; gap: 12px; background: #fff; border: 1px solid ${C.line};
          border-radius: 14px; padding: 14px 16px; text-decoration: none; font-size: 15px;
          box-shadow: 0 4px 14px -8px rgba(15, 35, 64, 0.14); transition: border-color 0.15s ease, transform 0.15s ease;
        }
        .st-card:hover { border-color: ${C.gold}; transform: translateY(-2px); }
      `}</style>
    </>
  );
};

export default ShipToIndex;
