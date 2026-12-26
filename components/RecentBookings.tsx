// components/RecentBookings.tsx — "Recently booked with CBC" strip: real, anonymised bookings
// (country, weight, price, month). Data is passed in at build/render time, so there is no
// fetch, no layout shift and no effect on page speed. The strip scrolls slowly; it pauses on
// hover/focus and stops moving for visitors who prefer reduced motion (then it's swipeable).
import Link from "next/link";
import type { RecentBooking } from "@/lib/recentBookings";

const C = {
  navy: "#0F2340", gold: "#C9A227", goldText: "#7A5E0F", ivory: "#FBF8F2",
  ink: "#1C2436", muted: "#68707F", line: "#EAE3D2", green: "#1E8E5A", greenSoft: "#E7F6EE",
};

function Card({ b, dup }: { b: RecentBooking; dup?: boolean }) {
  // Opens the quote form with this destination and weight filled in.
  const href = `/request-quote?country=${b.code}&weight=${b.kg}`;
  return (
    <li className={dup ? "rb-card rb-dup" : "rb-card"} aria-hidden={dup || undefined}>
      <Link
        href={href}
        prefetch={false}
        tabIndex={dup ? -1 : undefined}
        data-cta-location="recent_booking_card"
        aria-label={`Get a quote to ${b.country} for ${b.kg} kg (a customer paid AED ${b.priceAED})`}
        className="rb-link"
      >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <img src={`https://flagcdn.com/w40/${b.code.toLowerCase()}.png`} alt="" width={22} height={16} loading="lazy" decoding="async" style={{ borderRadius: 3 }} />
        <span style={{ fontSize: 13, color: C.muted, fontWeight: 600 }}>UAE → {b.country}</span>
      </div>
      <div style={{ fontSize: 11, fontWeight: 700, color: C.muted, textTransform: "uppercase", letterSpacing: "0.06em" }}>Total paid</div>
      <div style={{ fontSize: 22, fontWeight: 900, color: C.navy, lineHeight: 1.1 }}>AED {b.priceAED.toLocaleString("en-US")}</div>
      <div style={{ fontSize: 13, color: C.ink, marginTop: 4 }}>
        {b.kg} kg · {b.service}
        {b.note ? <span style={{ color: C.muted }}> · {b.note}</span> : null}
      </div>
      <div style={{ marginTop: 10, display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: C.green, background: C.greenSoft, padding: "3px 9px", borderRadius: 999 }}>
        <span aria-hidden style={{ width: 6, height: 6, borderRadius: 99, background: C.green }} />
        {b.status} · {b.month}
      </div>
      <div className="rb-cta">Quote this route →</div>
      </Link>
    </li>
  );
}

export default function RecentBookings({
  bookings,
  title = "Real shipments. Real prices.",
  subtitle = "See what our customers actually paid to ship from the UAE.",
  background = "#fff",
  showQuoteLink = true,
}: {
  bookings: RecentBooking[];
  title?: string;
  subtitle?: string;
  background?: string;
  showQuoteLink?: boolean;
}) {
  if (!bookings.length) return null;
  const animate = bookings.length >= 4; // a short list just sits still
  const seconds = Math.max(24, bookings.length * 6);

  return (
    <section aria-labelledby="recent-bookings-title" style={{ padding: "56px 0 48px", background }}>
      <div style={{ maxWidth: 1160, margin: "0 auto", padding: "0 clamp(16px, 4vw, 40px)" }}>
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: "0.14em", color: C.goldText, textTransform: "uppercase", marginBottom: 8 }}>Real bookings</div>
        <h2 id="recent-bookings-title" style={{ fontSize: "clamp(1.4rem, 2.8vw, 1.9rem)", fontWeight: 900, color: C.navy, margin: "0 0 6px" }}>{title}</h2>
        <p style={{ color: C.muted, margin: "0 0 22px", fontSize: 15 }}>{subtitle}</p>
      </div>

      <div className={`rb-viewport${animate ? " rb-animate" : ""}`}>
        <ul className="rb-track" style={animate ? ({ ["--rb-duration" as any]: `${seconds}s` } as React.CSSProperties) : undefined}>
          {bookings.map((b, i) => <Card key={`a${i}`} b={b} />)}
          {/* second copy makes the loop seamless; hidden from screen readers */}
          {animate && bookings.map((b, i) => <Card key={`b${i}`} b={b} dup />)}
        </ul>
      </div>

      <div style={{ maxWidth: 1160, margin: "0 auto", padding: "0 clamp(16px, 4vw, 40px)" }}>
        <p style={{ fontSize: 12.5, color: C.muted, margin: "14px 0 0", lineHeight: 1.6 }}>
          Actual previous bookings, shown without customer details. &quot;Total paid&quot; is everything the customer paid CBC for that shipment (shipping and CBC handling). Rates vary by parcel weight and size, destination and service.
          {showQuoteLink && (
            <>
              {" "}
              <Link href="/request-quote" prefetch={false} data-cta-location="recent_bookings" style={{ color: C.goldText, fontWeight: 700 }}>
                Get your own quote →
              </Link>
            </>
          )}
        </p>
      </div>

      <style jsx global>{`
        .rb-viewport { overflow: hidden; padding: 4px 0 8px; }
        .rb-track { display: flex; gap: 14px; list-style: none; margin: 0; padding: 0 clamp(16px, 4vw, 40px); width: max-content; }
        .rb-card { flex: 0 0 auto; width: 220px; background: #fff; border: 1px solid ${C.line}; border-radius: 14px; padding: 16px 16px 14px; box-shadow: 0 2px 10px -4px rgba(15,35,64,0.10); }
        .rb-link { display: block; color: inherit; text-decoration: none; }
        .rb-cta { margin-top: 12px; font-size: 12.5px; font-weight: 700; color: ${C.goldText}; }
        .rb-card { transition: border-color .15s, box-shadow .15s, transform .15s; }
        .rb-card:hover, .rb-card:focus-within { border-color: ${C.gold}; box-shadow: 0 14px 34px -14px rgba(15,35,64,0.20); transform: translateY(-2px); }
        .rb-link:focus-visible { outline: 2px solid ${C.gold}; outline-offset: 4px; border-radius: 10px; }
        .rb-animate .rb-track { animation: rb-scroll var(--rb-duration, 40s) linear infinite; }
        .rb-animate:hover .rb-track, .rb-animate:focus-within .rb-track { animation-play-state: paused; }
        @keyframes rb-scroll { from { transform: translateX(0); } to { transform: translateX(calc(-50% - 7px)); } }
        .rb-viewport:not(.rb-animate) { overflow-x: auto; }
        @media (prefers-reduced-motion: reduce) {
          .rb-animate .rb-track { animation: none; }
          .rb-viewport { overflow-x: auto; scroll-snap-type: x mandatory; }
          .rb-card { scroll-snap-align: start; }
          .rb-dup { display: none; }
        }
      `}</style>
    </section>
  );
}
