// pages/guides/black-friday-white-friday-uae.tsx
// Target searches: "black friday uae 2026", "white friday uae", "yellow friday noon",
// "ship black friday deals from dubai", "amazon.ae white friday international shipping".
import Link from "next/link";
import GuideLayout, { MidCTA } from "@/components/GuideLayout";

const FAQS = [
  {
    q: "When is Black Friday 2026 in the UAE?",
    a: "Black Friday 2026 is on Friday 27 November and Cyber Monday is on 30 November. In the UAE the sales run longer and under other names: Amazon.ae's White Friday was scheduled from 19 to 30 November 2026, and noon runs Yellow Friday over the same late-November period.",
  },
  {
    q: "What is the difference between Black Friday, White Friday and Yellow Friday?",
    a: "They are the same sale season. White Friday is the name Amazon.ae uses in the region, Yellow Friday is noon's version (named after its yellow logo), and other UAE retailers run their own versions such as DG Friday at Sharaf DG.",
  },
  {
    q: "Can I buy White Friday deals in the UAE if I live outside the UAE?",
    a: "Yes. Many UAE stores only deliver inside the UAE, so you can use a free Cross Border Cart UAE address at checkout. We receive your orders in Dubai, can combine them into one box, and ship them to you internationally.",
  },
  {
    q: "Can I combine orders from Amazon.ae, noon and other stores into one shipment?",
    a: "Yes. Send every order to your CBC UAE address. Once they arrive, eligible packages can be consolidated into one shipment, which is often cheaper than shipping each order separately.",
  },
  {
    q: "Will I pay customs duty on Black Friday purchases?",
    a: "Possibly. Customs duty and taxes are set by the destination country and depend on the item and its declared value. They are separate from the shipping cost. Keep your order invoices, because they help with an accurate customs declaration.",
  },
  {
    q: "Can I ship phones, laptops and power banks bought on White Friday?",
    a: "Devices with built-in lithium batteries can usually be shipped with the right courier service, but loose lithium batteries and power banks are heavily restricted on international air shipments. Check our restricted-items guide before you buy.",
  },
];

export default function Guide() {
  return (
    <GuideLayout
      slug="black-friday-white-friday-uae"
      category="Deals & Sales"
      categoryHref="/guides"
      title="Black Friday, White Friday & Yellow Friday UAE 2026: Dates and How to Ship Your Deals Abroad"
      dek="The UAE's biggest sale season explained — Amazon.ae White Friday, noon Yellow Friday and Black Friday — plus how to buy the deals from abroad and ship them home."
      metaDescription="Black Friday UAE 2026 guide: White Friday (Amazon.ae) and Yellow Friday (noon) dates, what to buy, and how to ship UAE Black Friday deals worldwide with a free UAE address."
      lastUpdated="28 November 2026"
      datePublished="2026-11-28"
      keywords={[
        "black friday uae 2026",
        "white friday uae",
        "yellow friday noon",
        "amazon.ae white friday international shipping",
        "ship black friday deals from dubai",
        "cyber monday uae",
      ]}
      faqs={FAQS}
    >
      <p>
        November is the biggest shopping month of the year in the UAE. Prices drop on electronics, perfume,
        fashion, home appliances and beauty — and many of the best deals are on UAE websites that only deliver
        inside the UAE. With a UAE shopping address you can buy those deals from anywhere and have them shipped
        to you.
      </p>

      <h2>Black Friday 2026 dates in the UAE</h2>

      <table>
        <thead>
          <tr><th>Sale</th><th>Store</th><th>2026 dates</th></tr>
        </thead>
        <tbody>
          <tr><td>Black Friday</td><td>Global</td><td>Friday 27 November</td></tr>
          <tr><td>Cyber Monday</td><td>Global</td><td>Monday 30 November</td></tr>
          <tr><td>White Friday</td><td>Amazon.ae</td><td>19 – 30 November (as announced)</td></tr>
          <tr><td>Yellow Friday</td><td>noon</td><td>Late November, overlapping White Friday</td></tr>
          <tr><td>DG Friday</td><td>Sharaf DG</td><td>Late November</td></tr>
        </tbody>
      </table>

      <p>
        Retailers set their own dates and sometimes extend sales, so always check the store before you buy. The
        season continues straight into <Link className="inline-link" href="/guides/best-times-to-shop-uae-sales">UAE
        National Day offers</Link> in early December and the{" "}
        <Link className="inline-link" href="/guides/dubai-shopping-festival-guide">Dubai Shopping Festival</Link>.
      </p>

      <h2>White Friday vs Yellow Friday: what's the difference?</h2>
      <p>
        Nothing, really — they're the same sale season with different names. <strong>White Friday</strong> is
        Amazon.ae's name for Black Friday in the region. <strong>Yellow Friday</strong> is noon's version, named
        after its yellow logo. Other UAE stores run their own campaigns at the same time. CBC isn't affiliated with
        any of these retailers.
      </p>

      <h2>What's worth buying in the UAE during Black Friday?</h2>
      <ul>
        <li><strong>Electronics</strong> — phones, laptops, headphones, smartwatches and gaming accessories.</li>
        <li><strong>Perfume and oud</strong> — Arabian and international fragrances are a UAE speciality.</li>
        <li><strong>Fashion and shoes</strong> — big discounts on brands sold through UAE fashion sites.</li>
        <li><strong>Beauty and skincare</strong> — often bundled or discounted during the sale.</li>
        <li><strong>Small home appliances</strong> — coffee machines, air fryers and kitchen gadgets.</li>
      </ul>

      <h2>How to buy UAE Black Friday deals from abroad</h2>
      <ol>
        <li>
          <strong>Get your free UAE address.</strong>{" "}
          <Link className="inline-link" href="/signup">Sign up to Cross Border Cart</Link> and you'll get a personal
          UAE delivery address with your suite number.
        </li>
        <li>
          <strong>Shop the deals.</strong> At checkout on Amazon.ae, noon or any UAE store, enter your CBC address as
          the delivery address.
        </li>
        <li>
          <strong>We receive your orders.</strong> Packages arrive at our Dubai warehouse and appear in your account.
        </li>
        <li>
          <strong>Combine your orders.</strong> If you bought from several stores, eligible packages can be
          consolidated into one box.
        </li>
        <li>
          <strong>Ship worldwide.</strong> Pay for international shipping and track your parcel to your door.
        </li>
      </ol>

      <MidCTA />

      <h2>5 tips to keep shipping costs low</h2>
      <ul>
        <li>
          <strong>Consolidate.</strong> One box is usually cheaper than several. Wait until your Black Friday orders
          have arrived, then ship them together.
        </li>
        <li>
          <strong>Watch volumetric weight.</strong> Large, light boxes (like pillows or shoe boxes) can be charged
          by size rather than weight. <Link className="inline-link" href="/guides/actual-vs-volumetric-weight">Learn
          how volumetric weight works</Link>.
        </li>
        <li>
          <strong>Check restricted items first.</strong> Power banks, loose batteries, aerosols and some liquids are
          restricted on international flights.{" "}
          <Link className="inline-link" href="/guides/what-cant-be-shipped-from-uae">See what can't be shipped</Link>.
        </li>
        <li>
          <strong>Keep your invoices.</strong> Order confirmations help with an accurate customs declaration.
        </li>
        <li>
          <strong>Check return windows.</strong> International returns are harder than local ones, so confirm
          sizes and specifications before you order.
        </li>
      </ul>

      <h2>Where can we ship your Black Friday orders?</h2>
      <p>
        Cross Border Cart ships from the UAE to destinations worldwide. Popular routes have instant rates; for any
        other country, we compare courier options and send you a custom quote before you pay. Africa is one of our
        specialist markets, including{" "}
        <Link className="inline-link" href="/guides/shop-uae-ship-to-ethiopia">Ethiopia</Link>,{" "}
        <Link className="inline-link" href="/guides/shop-uae-ship-to-nigeria">Nigeria</Link> and{" "}
        <Link className="inline-link" href="/guides/ship-to-eritrea-from-uae">Eritrea</Link>.
      </p>

      <div className="callout">
        Not sure what your Black Friday haul will cost to ship?{" "}
        <Link className="inline-link" href="/request-quote">Get a shipping quote</Link> — choose a box size and
        destination and we'll show an instant rate or send you a custom quote.
      </div>
    </GuideLayout>
  );
}
