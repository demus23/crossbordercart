// pages/pricing.tsx
import React from "react";
import Head from "next/head";
import Link from "next/link";
import SiteHeader from "@/components/SiteHeader";
import SiteFooter from "@/components/SiteFooter";

const pageShell: React.CSSProperties = {
  background: "#f5f7fb",
  minHeight: "100vh",
  fontFamily: "Inter, system-ui, -apple-system, BlinkMacSystemFont, sans-serif",
};

const heroSection: React.CSSProperties = {
  maxWidth: 1100,
  margin: "0 auto",
  padding: "36px 20px 10px",
  textAlign: "center",
};

const badgeStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 8,
  padding: "8px 14px",
  borderRadius: 999,
  background: "#ecfeff",
  border: "1px solid #ccfbf1",
  color: "#0f766e",
  fontSize: 13,
  fontWeight: 700,
  marginBottom: 16,
};

const heading: React.CSSProperties = {
  fontSize: 32,
  fontWeight: 800,
  color: "#0f172a",
  marginBottom: 8,
  lineHeight: 1.2,
};

const subheading: React.CSSProperties = {
  fontSize: 15,
  color: "#64748b",
  marginBottom: 24,
  lineHeight: 1.7,
  maxWidth: 760,
  marginLeft: "auto",
  marginRight: "auto",
};

const mainStyle: React.CSSProperties = {
  maxWidth: 1100,
  margin: "0 auto",
  padding: "0 20px 50px",
};

const pricingIntro: React.CSSProperties = {
  background: "#ffffff",
  borderRadius: 20,
  padding: "20px 20px",
  border: "1px solid #e5e7eb",
  boxShadow: "0 10px 26px rgba(15,23,42,0.04)",
  marginBottom: 24,
};

const introTitle: React.CSSProperties = {
  fontSize: 18,
  fontWeight: 700,
  color: "#0f172a",
  marginBottom: 8,
};

const introText: React.CSSProperties = {
  fontSize: 14,
  color: "#64748b",
  lineHeight: 1.8,
  marginBottom: 0,
};

const grid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
  gap: 18,
};

const cardBase: React.CSSProperties = {
  borderRadius: 20,
  background: "#ffffff",
  padding: "20px 20px 22px",
  boxShadow: "0 12px 32px rgba(15,23,42,0.08)",
  border: "1px solid #e5e7eb",
  display: "flex",
  flexDirection: "column",
  gap: 10,
};

const badge: React.CSSProperties = {
  alignSelf: "flex-start",
  padding: "4px 10px",
  borderRadius: 999,
  fontSize: 11,
  fontWeight: 700,
};

const planName: React.CSSProperties = {
  fontSize: 14,
  fontWeight: 700,
  color: "#0f172a",
};

const price: React.CSSProperties = {
  fontSize: 26,
  fontWeight: 800,
  color: "#0f172a",
};

const priceNote: React.CSSProperties = {
  fontSize: 12,
  color: "#6b7280",
};

const desc: React.CSSProperties = {
  fontSize: 13,
  color: "#6b7280",
  marginBottom: 4,
  lineHeight: 1.7,
};

const featuresList: React.CSSProperties = {
  listStyle: "none",
  paddingLeft: 0,
  margin: "8px 0 0",
  fontSize: 13,
  color: "#4b5563",
};

const li: React.CSSProperties = {
  display: "flex",
  alignItems: "flex-start",
  gap: 6,
  marginBottom: 6,
  lineHeight: 1.7,
};

const bullet: React.CSSProperties = {
  marginTop: 2,
};

const button: React.CSSProperties = {
  marginTop: 10,
  padding: "10px 16px",
  borderRadius: 999,
  border: "none",
  fontSize: 14,
  fontWeight: 700,
  cursor: "pointer",
  textDecoration: "none",
  textAlign: "center",
};

const sharedSection: React.CSSProperties = {
  marginTop: 28,
  borderRadius: 20,
  background: "#ecfdf5",
  padding: "20px 20px",
  border: "1px solid #bbf7d0",
};

const sharedTitle: React.CSSProperties = {
  fontSize: 18,
  fontWeight: 700,
  color: "#065f46",
  marginBottom: 10,
};

const sharedGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: 10,
  listStyle: "none",
  paddingLeft: 0,
  margin: 0,
  fontSize: 13,
  color: "#064e3b",
  lineHeight: 1.7,
};

const noteBox: React.CSSProperties = {
  marginTop: 24,
  background: "#ffffff",
  borderRadius: 18,
  padding: "18px 18px",
  border: "1px solid #e5e7eb",
  boxShadow: "0 10px 26px rgba(15,23,42,0.04)",
};

const noteTitle: React.CSSProperties = {
  fontSize: 16,
  fontWeight: 700,
  color: "#0f172a",
  marginBottom: 8,
};

const noteText: React.CSSProperties = {
  fontSize: 14,
  color: "#64748b",
  lineHeight: 1.8,
  marginBottom: 0,
};

export default function PricingPage() {
  return (
    <div style={pageShell}>
     <Head>
  <title>
    International Shipping Rates from Dubai | Cross Border Cart
  </title>

  <meta
    name="description"
    content="Estimate international shipping costs from Dubai to Africa and other supported destinations. Free UAE forwarding address, parcel consolidation and flexible shipping options."
  />

  <meta name="robots" content="index, follow" />

  <link
    rel="canonical"
    href="https://crossbordercart.com/pricing"
  />

  <meta
    property="og:title"
    content="International Shipping Rates from Dubai | CBC"
  />

  <meta
    property="og:description"
    content="Understand UAE package forwarding costs, estimate shipping charges and request a personalized international shipping quote."
  />

  <meta
    property="og:url"
    content="https://crossbordercart.com/pricing"
  />

  <meta property="og:type" content="website" />
</Head>

      <SiteHeader />

      <section style={heroSection}>
  <div style={badgeStyle}>
    Transparent Shipping Costs
  </div>

  <h1 style={heading}>
    International Shipping Rates from Dubai
  </h1>

  <p style={subheading}>
    Find out how much it costs to ship packages from the UAE
    to Africa and other supported international destinations.
    Get a free UAE forwarding address with no sign-up fee
    or long-term contract. Shipping charges depend on your
    package weight, dimensions, destination and selected service.
  </p>

  <div
    style={{
      display: "flex",
      justifyContent: "center",
      flexWrap: "wrap",
      gap: 12,
      marginBottom: 24,
    }}
  >
    <Link
      href="/shipping-calculator"
      style={{
        ...button,
        background: "#0f172a",
        color: "#ffffff",
      }}
    >
      Calculate Shipping Cost
    </Link>

    <Link
      href="/request-quote"
      style={{
        ...button,
        background: "#ffffff",
        color: "#0f172a",
        border: "1px solid #d1d5db",
      }}
    >
      Request a Shipping Quote
    </Link>
  </div>
</section>

      <main style={mainStyle}>
        <div style={pricingIntro}>
          <h2 style={introTitle}>How pricing works</h2>
          <p style={introText}>
            Cross Border Cart is a parcel forwarding service. We do not sell the
            products customers buy. Final shipping charges usually depend on
            package weight, dimensions, destination country, shipping speed,
            consolidation choices, and optional services such as protection or
            special handling. Customers can review the applicable charges before
            confirming shipment.
          </p>
        </div>

        <section style={pricingIntro}>
  <h2 style={introTitle}>
    How Much Does International Shipping from Dubai Cost?
  </h2>

  <p style={introText}>
    International shipping costs from Dubai vary depending on
    the destination, package size, actual weight, volumetric
    weight and available carrier services.
  </p>

  <h3 style={{ ...noteTitle, marginTop: 20 }}>
    What determines your shipping cost?
  </h3>

  <ul style={{ ...introText, paddingLeft: 20 }}>
    <li>Destination country and delivery location.</li>
    <li>Actual package weight.</li>
    <li>Package dimensions and volumetric weight.</li>
    <li>Available carriers and shipping speed.</li>
    <li>Handling and optional service charges.</li>
    <li>Applicable customs duties and import taxes.</li>
  </ul>

  <p style={{ ...introText, marginTop: 16 }}>
    A lightweight but bulky package may cost more to ship
    than a smaller, heavier package because carriers may
    calculate charges using volumetric weight.
  </p>

  <p style={{ marginTop: 12 }}>
    <Link href="/guides/actual-vs-volumetric-weight">
      Learn how actual and volumetric weight affect shipping costs →
    </Link>
  </p>

  <Link
    href="/shipping-calculator"
    style={{
      ...button,
      display: "inline-block",
      background: "#0f766e",
      color: "#ffffff",
    }}
  >
    Estimate My Shipping Cost
  </Link>
</section>

        <section>
          <div style={grid}>
            <div style={cardBase}>
              <span style={planName}>Personal</span>
              <div>
                <span style={price}>Free</span>{" "}
                <span style={priceNote}>+ shipment charges</span>
              </div>
              <p style={desc}>
                For individual shoppers who want a UAE address for personal
                online orders.
              </p>
              <ul style={featuresList}>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Personal UAE forwarding address</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Suitable for occasional shopping shipments</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Basic shipment handling and visibility</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Email support during business hours</span>
                </li>
              </ul>
              <Link
                href="/signup"
                style={{
                  ...button,
                  background: "#0f172a",
                  color: "#f9fafb",
                }}
              >
                Start free
              </Link>
            </div>

            <div
              style={{
                ...cardBase,
                border: "2px solid #22c55e",
                boxShadow: "0 18px 40px rgba(34,197,94,0.18)",
              }}
            >
              <span style={{ ...badge, background: "#dcfce7", color: "#166534" }}>
                Most popular
              </span>
              <span style={planName}>Reseller</span>
              <div>
                <span style={price}>Better rates</span>{" "}
                <span style={priceNote}>with regular volume</span>
              </div>
              <p style={desc}>
                For customers shipping regularly from the UAE — to Africa, Europe,
                Asia and beyond — for family orders, sourcing, or small business resale.
              </p>
              <ul style={featuresList}>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Better pricing potential on repeat shipments</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>More flexible consolidation support</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Priority warehouse handling where available</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Email and customer support assistance</span>
                </li>
              </ul>
              <Link
                href="/signup"
                style={{
                  ...button,
                  background: "#22c55e",
                  color: "#022c22",
                }}
              >
                Get started as reseller
              </Link>
            </div>

            <div style={cardBase}>
              <span style={planName}>Pro / Business</span>
              <div>
                <span style={price}>Custom</span>{" "}
                <span style={priceNote}>for larger volume</span>
              </div>
              <p style={desc}>
                For exporters, businesses, and partners that need dedicated
                pricing, support, and higher shipping capacity.
              </p>
              <ul style={featuresList}>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Custom pricing based on route and volume</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>More tailored operational support</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Workflow and integration discussions where needed</span>
                </li>
                <li style={li}>
                  <span style={bullet}>✅</span>
                  <span>Business-focused account handling</span>
                </li>
              </ul>
              <Link
                href="/contact"
                style={{
                  ...button,
                  background: "#ffffff",
                  color: "#0f172a",
                  border: "1px solid #d1d5db",
                }}
              >
                Talk to us about Pro
              </Link>
            </div>
          </div>
        </section>

        <section style={sharedSection}>
          <h2 style={sharedTitle}>Every plan includes</h2>
          <ul style={sharedGrid}>
            <li>Transparent shipment pricing with clear charge visibility</li>
            <li>Tracking visibility from warehouse dispatch to destination</li>
            <li>Support for standard forwarding workflows</li>
          </ul>
        </section>

        <section style={noteBox}>
  <h2 style={introTitle}>
    Shipping Cost Frequently Asked Questions
  </h2>

  {[
    {
      q: "How much does it cost to ship from Dubai to Africa?",
      a: "Shipping costs depend on the destination country, package weight, dimensions and available carrier services. Use the CBC shipping calculator for an estimate.",
    },
    {
      q: "Is a UAE forwarding address free?",
      a: "Yes. You can create a free Cross Border Cart account and receive a personal UAE forwarding address. Shipment and applicable service charges are separate.",
    },
    {
      q: "Does CBC charge a monthly membership fee?",
      a: "There is no monthly membership fee for a standard personal account. You mainly pay when arranging a shipment and selecting applicable services.",
    },
    {
      q: "Why is my shipping cost higher than expected?",
      a: "Carriers may use volumetric weight when a package occupies more cargo space relative to its physical weight. Final warehouse measurements can also differ from initial estimates.",
    },
    {
      q: "Can consolidation reduce my shipping costs?",
      a: "Consolidation combines eligible packages into one shipment. Potential savings depend on the final package dimensions, weight, carrier and destination.",
    },
    {
      q: "Are customs duties included in shipping prices?",
      a: "Customs duties and import taxes may be charged separately depending on the destination country and selected shipping service. Confirm the applicable charges before shipping.",
    },
    {
      q: "Does CBC offer rates for resellers and businesses?",
      a: "Customers with regular or larger shipment volumes can contact CBC to discuss available shipping options and potential volume-based pricing.",
    },
  ].map(({ q, a }) => (
    <div
      key={q}
      style={{
        padding: "16px 0",
        borderBottom: "1px solid #e5e7eb",
      }}
    >
      <h3 style={noteTitle}>{q}</h3>
      <p style={noteText}>{a}</p>
    </div>
  ))}
</section>

        <div style={noteBox}>
          <h3 style={noteTitle}>Important pricing note</h3>
          <p style={noteText}>
            Shipping estimates are for general guidance only and do not
replace the final shipment quote shown during booking or
confirmation.
          </p>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
}