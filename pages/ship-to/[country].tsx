// pages/ship-to/[country].tsx — statically generated destination page (SEO).
// Content comes from lib/africaShippingData.ts. African routes show express/economy with
// instant estimates in the calculator; worldwide routes (quoteOnly) link to a personalised quote.
import { GetStaticPaths, GetStaticProps, NextPage } from "next";
import Head from "next/head";
import Link from "next/link";
import { useState } from "react";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";
import RecentBookings from "@/components/RecentBookings";
import { recentBookings } from "@/lib/recentBookings";
import { countryCode, getAllCountrySlugs, getCountryBySlug, CountryShippingInfo } from "../../lib/africaShippingData";

interface Props {
  country: CountryShippingInfo;
  code: string;
}

const C = {
  navy: "#0F2340", navyDeep: "#081527", gold: "#C9A227", goldDark: "#A8841A", goldText: "#7A5E0F",
  goldSoft: "#F3E7C9", ivory: "#FBF8F2", ink: "#1C2436", muted: "#68707F", line: "#EAE3D2",
};
const WHATSAPP = "971525350353";

const CountryPage: NextPage<Props> = ({ country, code }) => {
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const canonicalUrl = `https://crossbordercart.com/ship-to/${country.slug}`;
  const waLink = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`Hi! I'd like a shipping quote from the UAE to ${country.name}.`)}`;
  const quoteLink = `/request-quote?country=${code}`;
  const quoteOnly = !!country.quoteOnly;

  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Service",
        serviceType: "Package forwarding and courier delivery",
        name: `UAE to ${country.name} Shipping`,
        areaServed: { "@type": "Country", name: country.name },
        provider: { "@type": "Organization", name: "Cross Border Cart", url: "https://crossbordercart.com" },
        description: country.metaDescription,
      },
      {
        "@type": "FAQPage",
        mainEntity: country.faqs.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };

  const h2: React.CSSProperties = { fontSize: "clamp(1.3rem, 2.6vw, 1.6rem)", fontWeight: 900, color: C.navy, margin: "0 0 18px" };
  const section: React.CSSProperties = { maxWidth: 820, margin: "0 auto", padding: "40px 20px 0" };
  const card: React.CSSProperties = { background: "#fff", border: `1px solid ${C.line}`, borderRadius: 18, padding: 24, boxShadow: "0 4px 14px -8px rgba(15,35,64,0.14)" };
  const badge = (bg: string, fg: string): React.CSSProperties => ({ display: "inline-block", fontSize: 11.5, fontWeight: 800, letterSpacing: "1px", textTransform: "uppercase", padding: "5px 12px", borderRadius: 99, background: bg, color: fg, marginBottom: 12 });

  return (
    <>
      <Head>
        <title>{country.metaTitle}</title>
        <meta name="description" content={country.metaDescription} />
        <link rel="canonical" href={canonicalUrl} />
        <meta property="og:title" content={country.metaTitle} />
        <meta property="og:description" content={country.metaDescription} />
        <meta property="og:type" content="website" />
        <meta property="og:url" content={canonicalUrl} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      </Head>

      <div style={{ background: C.ivory, minHeight: "100vh", fontFamily: "Inter, system-ui, -apple-system, sans-serif", color: C.ink }}>
        <SiteHeader />
        <main style={{ paddingBottom: 72 }}>
          {/* HERO */}
          <section style={{ background: `linear-gradient(155deg, ${C.navy}, ${C.navyDeep})`, color: "#fff", padding: "clamp(44px, 7vw, 76px) 20px" }}>
            <div style={{ maxWidth: 820, margin: "0 auto" }}>
              <div style={{ fontSize: 12, fontWeight: 700, letterSpacing: "1.5px", textTransform: "uppercase", color: C.gold, marginBottom: 14 }}>
                <Link href="/ship-to" style={{ color: C.gold, textDecoration: "none" }}>All destinations</Link> / {country.region}
              </div>
              <h1 style={{ fontSize: "clamp(1.9rem, 5vw, 2.9rem)", fontWeight: 900, lineHeight: 1.15, margin: "0 0 14px", display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                {code && <img src={`https://flagcdn.com/w80/${code.toLowerCase()}.png`} alt="" width={44} height={31} style={{ borderRadius: 4 }} />}
                Ship to {country.name} from the UAE
              </h1>
              <p style={{ fontSize: 17, color: "rgba(255,255,255,0.82)", lineHeight: 1.7, maxWidth: 640, margin: "0 0 26px" }}>{country.heroBlurb}</p>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                {quoteOnly ? (
                  <Link href={quoteLink} prefetch={false} data-cta-location="destination_hero" style={{ background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 700, fontSize: 15, padding: "14px 26px", borderRadius: 12, textDecoration: "none" }}>
                    Get a shipping quote
                  </Link>
                ) : (
                  <Link href="/#calculator" data-cta-location="destination_hero" style={{ background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 700, fontSize: 15, padding: "14px 26px", borderRadius: 12, textDecoration: "none" }}>
                    Check your price
                  </Link>
                )}
                <a href={waLink} target="_blank" rel="noopener noreferrer" style={{ background: "rgba(255,255,255,0.08)", color: "#fff", border: "1.5px solid rgba(255,255,255,0.25)", fontWeight: 700, fontSize: 15, padding: "14px 26px", borderRadius: 12, textDecoration: "none" }}>
                  Ask on WhatsApp
                </a>
              </div>
            </div>
          </section>

          {/* SERVICE */}
          <section style={section}>
            <h2 style={h2}>{quoteOnly ? "How shipping works" : "Choose your service"}</h2>
            {quoteOnly ? (
              <div style={card}>
                <span style={badge(C.goldSoft, C.goldText)}>Personalised quote</span>
                <p style={{ fontSize: 15, color: C.ink, lineHeight: 1.7, margin: "0 0 14px" }}>
                  Tell us the weight and size of your parcel. We compare available courier options to {country.name} and send you a price and delivery time before anything is booked.
                </p>
                <Link href={quoteLink} prefetch={false} style={{ color: C.goldText, fontWeight: 800, textDecoration: "none" }}>Request a quote for {country.name} →</Link>
              </div>
            ) : (
              <div className="ct-tiers">
                {[
                  { label: "Express", days: country.express.days, price: country.express.priceFromAED, desc: "Fastest option. Best for urgent documents, business shipments and time-sensitive items.", bg: C.navy, fg: "#fff" },
                  { label: "Economy", days: country.economy.days, price: country.economy.priceFromAED, desc: "Budget-friendly option for non-urgent items.", bg: C.goldSoft, fg: C.goldText },
                ].map((t) => (
                  <div key={t.label} style={card}>
                    <span style={badge(t.bg, t.fg)}>{t.label}</span>
                    <p style={{ fontSize: 15, color: C.muted, margin: "0 0 6px" }}>{t.days}</p>
                    <p style={{ fontSize: 22, fontWeight: 900, color: C.navy, margin: "0 0 10px" }}>
                      {t.price != null ? `From AED ${t.price}` : <Link href="/#calculator" style={{ color: C.navy, textDecoration: "none" }}>Check your price →</Link>}
                    </p>
                    <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.6, margin: 0 }}>{t.desc}</p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* POPULAR ITEMS */}
          <section style={section}>
            <h2 style={h2}>What people commonly ship to {country.name}</h2>
            <ul style={{ display: "flex", flexWrap: "wrap", gap: 10, listStyle: "none", padding: 0, margin: 0 }}>
              {country.popularItems.map((item) => (
                <li key={item} style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 99, padding: "8px 16px", fontSize: 14, color: C.navy, fontWeight: 600 }}>{item}</li>
              ))}
            </ul>
          </section>

          {/* CUSTOMS */}
          <section style={section}>
            <h2 style={h2}>Customs &amp; delivery notes for {country.name}</h2>
            <div style={card}>
              <ul style={{ paddingLeft: 20, margin: 0, lineHeight: 1.75, fontSize: 15 }}>
                {country.customsNotes.map((note, i) => <li key={i} style={{ marginBottom: 6 }}>{note}</li>)}
              </ul>
              <p style={{ marginTop: 14, marginBottom: 0, fontSize: 13, color: C.muted, lineHeight: 1.6 }}>
                Customs rules change often — this is general guidance, not a guarantee of duty-free clearance. We&apos;ll confirm anything specific to your shipment before it ships.
              </p>
            </div>
          </section>

          {/* FAQ */}
          <section style={section}>
            <h2 style={h2}>Frequently asked questions</h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {country.faqs.map((f, i) => (
                <div key={i} style={{ background: "#fff", border: `1px solid ${C.line}`, borderRadius: 14, overflow: "hidden" }}>
                  <button
                    onClick={() => setOpenFaq(openFaq === i ? null : i)}
                    aria-expanded={openFaq === i}
                    style={{ width: "100%", textAlign: "left", background: "transparent", border: "none", padding: "16px 18px", fontSize: 15, fontWeight: 700, color: C.navy, display: "flex", justifyContent: "space-between", gap: 12, cursor: "pointer" }}
                  >
                    {f.q}
                    <span style={{ color: C.goldText, fontSize: 20, lineHeight: 1 }}>{openFaq === i ? "−" : "+"}</span>
                  </button>
                  {openFaq === i && <p style={{ padding: "0 18px 16px", margin: 0, color: C.muted, lineHeight: 1.65, fontSize: 14.5 }}>{f.a}</p>}
                </div>
              ))}
            </div>
          </section>

          {/* RECENT REAL BOOKINGS TO THIS COUNTRY */}
          {code && recentBookings({ code }).length > 0 && (
            <RecentBookings
              bookings={recentBookings({ code, limit: 6 })}
              title={`Recently booked to ${country.name}`}
              subtitle={`Real CBC shipments from the UAE to ${country.name}, and what customers paid.`}
              background="transparent"
            />
          )}

          {/* FINAL CTA */}
          <section style={{ ...section, textAlign: "center", paddingTop: 52 }}>
            <h2 style={{ ...h2, marginBottom: 10 }}>Ready to ship to {country.name}?</h2>
            <p style={{ color: C.muted, fontSize: 15, margin: "0 0 20px" }}>Get your free UAE address for online shopping, or ask us about a parcel.</p>
            <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
              <Link href="/signup" prefetch={false} data-cta-location="destination_final" style={{ background: `linear-gradient(155deg, ${C.gold}, ${C.goldDark})`, color: "#fff", fontWeight: 700, fontSize: 15, padding: "14px 26px", borderRadius: 12, textDecoration: "none" }}>
                Get your free UAE address
              </Link>
              <a href={waLink} target="_blank" rel="noopener noreferrer" style={{ background: "#fff", color: C.navy, border: `1.5px solid ${C.line}`, fontWeight: 700, fontSize: 15, padding: "14px 26px", borderRadius: 12, textDecoration: "none" }}>
                Chat on WhatsApp
              </a>
            </div>
          </section>
        </main>
        <SiteFooter />
      </div>

      <style jsx global>{`
        .ct-tiers { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
        @media (max-width: 640px) { .ct-tiers { grid-template-columns: 1fr; } }
      `}</style>
    </>
  );
};

export const getStaticPaths: GetStaticPaths = async () => ({
  paths: getAllCountrySlugs().map((slug) => ({ params: { country: slug } })),
  fallback: false,
});

export const getStaticProps: GetStaticProps<Props> = async ({ params }) => {
  const country = getCountryBySlug(params?.country as string);
  if (!country) return { notFound: true };
  return { props: { country, code: countryCode(country) } };
};

export default CountryPage;
