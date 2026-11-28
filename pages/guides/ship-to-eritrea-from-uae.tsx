// pages/guides/ship-to-eritrea-from-uae.tsx
// Target searches: "ship to eritrea from dubai", "send parcel to eritrea from uae",
// "courier to asmara from dubai", "eritrea customs duty parcel", "send gifts to eritrea",
// "Eritrean diaspora send package home". Eritrea has no automatic rate — every shipment
// is a custom quote (see /request-quote?country=ER).
import Link from "next/link";
import GuideLayout from "@/components/GuideLayout";

const FAQS = [
  {
    q: "Can I send a parcel from Dubai to Eritrea?",
    a: "Yes. Cross Border Cart ships from the UAE to Eritrea. Because every shipment to Eritrea is priced individually, you request a custom quote: tell us the box size and weight, we compare the available courier options and send you a price. You only pay once you approve it.",
  },
  {
    q: "How much does it cost to ship to Eritrea from the UAE?",
    a: "The price depends on the weight, box size (couriers charge volumetric weight on large, light boxes) and the courier service. Request a quote with your box size and weight and we'll send you the exact price before you pay.",
  },
  {
    q: "Which cities in Eritrea can you deliver to?",
    a: "Asmara is the main destination for international courier deliveries. For other towns such as Massawa, Keren, Mendefera or Assab, tell us the town when you request a quote and we'll confirm whether door delivery or collection applies.",
  },
  {
    q: "Do I have to pay customs duty in Eritrea?",
    a: "Usually, yes. Eritrea generally charges customs duty and sales tax on imported goods, including many personal parcels and gifts, and the amount depends on the item and its value. These charges are separate from the shipping cost and are normally paid by the receiver.",
  },
  {
    q: "What can't I send to Eritrea?",
    a: "Cash, coins, cheques, gold, jewellery and other valuables should not be sent. Medicines, prepared food, used clothing, books, magazines, DVDs and radio equipment can require approval from Eritrean authorities. Ask us before you buy if you're unsure.",
  },
  {
    q: "I live in Europe or the US — can I buy from UAE stores and send to my family in Eritrea?",
    a: "Yes. Sign up for a free CBC UAE address, use it at checkout on UAE online stores, and when your orders arrive we can combine them and ship them to your family in Eritrea.",
  },
  {
    q: "Can I reply on WhatsApp instead of email?",
    a: "Yes. When you request a quote, you can leave just your WhatsApp number and we'll send the quote there.",
  },
];

export default function Guide() {
  return (
    <GuideLayout
      slug="ship-to-eritrea-from-uae"
      category="Shipping Guides"
      categoryHref="/guides"
      title="How to Ship to Eritrea from Dubai and the UAE: A Guide for the Eritrean Diaspora"
      dek="Send parcels, gifts and family care packages from the UAE to Asmara and across Eritrea — with a custom courier quote, customs tips and what you can and can't send."
      metaDescription="Ship to Eritrea from Dubai: send parcels, gifts and care packages to Asmara and across Eritrea. Get a custom courier quote, learn Eritrea customs rules and restricted items. Built for the Eritrean diaspora."
      lastUpdated="28 November 2026"
      datePublished="2026-11-28"
      keywords={[
        "ship to eritrea from dubai",
        "send parcel to eritrea from uae",
        "courier to asmara from dubai",
        "send gifts to eritrea",
        "eritrea customs duty parcel",
        "eritrean diaspora send package home",
        "ካብ ዱባይ ናብ ኤርትራ",
      ]}
      faqs={FAQS}
    >
      <p>
        Sending something home to Eritrea shouldn't be complicated. Whether you live in the UAE or anywhere else in
        the world, Cross Border Cart helps the Eritrean diaspora send parcels, gifts and family care packages from
        Dubai to Asmara and other towns in Eritrea — with a clear price before you pay.
      </p>

      <p lang="ti"><strong>ካብ ዱባይ ናብ ኤርትራ</strong> — from Dubai to Eritrea.</p>

      <h2>How shipping to Eritrea works with CBC</h2>
      <p>
        Eritrea isn't a fixed-rate route, so every shipment gets its own quote. That's a good thing: you get the
        best available courier option for your actual box, instead of a generic price.
      </p>
      <ol>
        <li>
          <strong>Request a quote.</strong> Go to{" "}
          <Link className="inline-link" href="/request-quote?country=ER">Get a shipping quote</Link>, choose
          Eritrea, enter the weight and pick a box size (Small, Medium or Large) — no need to measure.
        </li>
        <li>
          <strong>Leave your WhatsApp or email.</strong> We'll send your quote wherever is easiest for you.
        </li>
        <li>
          <strong>We compare couriers.</strong> Our team checks the available options and sends you the price,
          courier and estimated delivery time.
        </li>
        <li>
          <strong>Approve and pay.</strong> No payment is needed until you accept the quote.
        </li>
        <li>
          <strong>We ship and you track.</strong> We send you the tracking number once your parcel leaves Dubai.
        </li>
      </ol>

      <div className="callout">
        Ready to send something home?{" "}
        <Link className="inline-link" href="/request-quote?country=ER">Request your Eritrea shipping quote →</Link>
      </div>

      <h2>Buying from UAE stores and sending to Eritrea</h2>
      <p>
        Many people in the diaspora want to send things that are hard to find in Eritrea — phones, clothes, shoes,
        perfume, baby products, kitchen items. Most UAE online stores don't deliver to Eritrea, but they do deliver
        inside the UAE.
      </p>
      <ul>
        <li>
          <strong>Get a free UAE address.</strong>{" "}
          <Link className="inline-link" href="/signup">Sign up</Link> and use your CBC address at checkout.
        </li>
        <li>
          <strong>Shop from several stores.</strong> We receive every order at our Dubai warehouse.
        </li>
        <li>
          <strong>Combine into one box.</strong> Eligible packages can be consolidated so you pay for one shipment,
          not several.
        </li>
        <li>
          <strong>Send it to your family.</strong> Add their name, address and Eritrean phone number.
        </li>
      </ul>

      <h2>Which couriers deliver to Eritrea?</h2>
      <p>
        International express couriers have offices in Asmara — for example DHL, FedEx, and UPS through its local
        authorised partner. Schedules to Eritrea are less frequent than to many other countries, so allow extra time.
        Your quote shows which courier we recommend and the estimated delivery time.
      </p>

      <h2>Eritrea customs: what to expect</h2>
      <ul>
        <li>
          <strong>Duty and tax usually apply.</strong> Eritrea generally charges customs duty and sales tax on
          imported goods, including many personal parcels and gifts. The amount depends on the item and its value.
        </li>
        <li>
          <strong>The receiver normally pays.</strong> Customs charges are separate from the shipping price and are
          usually paid on arrival in Eritrea.
        </li>
        <li>
          <strong>Declare the real value.</strong> Keep receipts or invoices. An accurate declaration avoids delays.
        </li>
        <li>
          <strong>Use a working Eritrean phone number.</strong> The courier may need to contact the receiver to
          arrange clearance and delivery.
        </li>
      </ul>

      <h2>What you can't (or shouldn't) send to Eritrea</h2>
      <table>
        <thead>
          <tr><th>Item</th><th>Status</th></tr>
        </thead>
        <tbody>
          <tr><td>Cash, coins, cheques, gold, jewellery and other valuables</td><td>Not allowed</td></tr>
          <tr><td>Medicines, prepared food and drinks, used clothing</td><td>Need approval from the Ministry of Health</td></tr>
          <tr><td>Books, magazines, CDs, DVDs and cassettes</td><td>Need approval from the Ministry of Information</td></tr>
          <tr><td>Radios and other radio-communication equipment</td><td>Need approval from the telecommunications authority</td></tr>
          <tr><td>Loose batteries, power banks, aerosols, flammables</td><td>Restricted on international flights</td></tr>
        </tbody>
      </table>
      <p>
        Rules can change at short notice. If you're not sure about an item, message us before you buy. See also our
        general guide to <Link className="inline-link" href="/guides/what-cant-be-shipped-from-uae">what can't be
        shipped from the UAE</Link>.
      </p>

      <h2>Sending gifts for holidays</h2>
      <p>
        Planning ahead for <strong>Lidet</strong> (Orthodox Christmas, 7 January), <strong>Timket</strong>,
        Easter (Fasika) or Eid? Courier networks get busy around the holidays, so ship early. Our{" "}
        <Link className="inline-link" href="/guides/christmas-shopping-uae-ship-gifts-abroad">holiday gift guide</Link>{" "}
        has recommended shipping times.
      </p>

      <h2>Tips for a smooth delivery to Eritrea</h2>
      <ul>
        <li><strong>Pick the right box size.</strong> Couriers charge by size as well as weight. A smaller box can
          cost less. <Link className="inline-link" href="/guides/actual-vs-volumetric-weight">Learn more</Link>.</li>
        <li><strong>Combine family orders.</strong> One larger shipment is usually cheaper per kilo than several
          small ones.</li>
        <li><strong>Write the address clearly.</strong> Include the town, area and a landmark if possible.</li>
        <li><strong>Allow extra time.</strong> Eritrea has fewer courier flights than many routes.</li>
      </ul>

      <div className="callout">
        CBC is a UAE-based shopping and shipping platform, and Africa — including Eritrea — is one of our specialist
        markets. <Link className="inline-link" href="/request-quote?country=ER">Get your Eritrea shipping quote</Link>{" "}
        or <Link className="inline-link" href="/signup">create your free UAE address</Link>.
      </div>
    </GuideLayout>
  );
}
