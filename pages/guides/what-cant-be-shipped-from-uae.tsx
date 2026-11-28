// pages/guides/what-cant-be-shipped-from-uae.tsx

import Link from "next/link";

import GuideLayout, { MidCTA } from "@/components/GuideLayout";

export default function Guide() {
  return (
    <GuideLayout
      slug="what-cant-be-shipped-from-uae"
      category="Shipping Guides"
      categoryHref="/guides"
      title="What Can't Be Shipped Internationally from the UAE?"
      dek="A practical guide to items that may be prohibited or restricted when shipping internationally from the UAE — including batteries, liquids, aerosols, medicines and other regulated products."
      metaDescription="What can't be shipped internationally from the UAE? Learn about commonly prohibited or restricted items including batteries, liquids, aerosols, medicines and more."
    >
      <p>
        Most everyday purchases can be shipped internationally from the UAE,
        but some products are prohibited, restricted or require special
        handling. The rules can depend on the product, carrier, shipping
        method and destination country.
      </p>

      <p>
        If you're using a UAE package forwarding service, it's worth checking
        these restrictions <strong>before you place an online order</strong>.
        A retailer may be able to deliver an item locally in Dubai even when
        that same item cannot be forwarded internationally.
      </p>

      <h2>Prohibited vs restricted items</h2>

      <p>
        A prohibited item generally cannot be accepted for the particular
        international shipment. A restricted item may sometimes be shipped,
        but only when certain carrier, packaging, documentation or destination
        requirements are met.
      </p>

      <p>
        Because these requirements vary, an item being available for purchase
        in the UAE does not automatically mean it can be shipped to another
        country.
      </p>

      <h2>Items commonly restricted when shipping from the UAE</h2>

      <h3>Liquids, perfumes and aerosols</h3>

      <p>
        Perfumes, sprays, aerosols and some other liquids may be subject to
        air-transport or carrier restrictions. Certain products may require
        special handling, while others may not be accepted on a particular
        service.
      </p>

      <h3>Lithium batteries and electronics</h3>

      <p>
        Lithium batteries are subject to transport rules, particularly when
        batteries are shipped separately rather than installed in equipment.
        The rules can also depend on the type and capacity of the battery and
        the carrier being used.
      </p>

      <p>
        If you're buying electronics, check whether the product contains a
        lithium battery before ordering it for international forwarding.
      </p>

      <h3>Flammable or pressurized products</h3>

      <p>
        Products containing flammable substances or pressurized containers
        can face additional transport restrictions. Some cosmetics, sprays,
        paints and similar products can fall into this category.
      </p>

      <h3>Medicines and supplements</h3>

      <p>
        Medicines and some supplements can be subject to import controls in
        the destination country. Depending on the product and destination,
        documentation, approvals or quantity restrictions may apply.
      </p>

      <h3>Food and perishable products</h3>

      <p>
        Perishable foods and products requiring temperature-controlled
        storage can be difficult or unsuitable for ordinary international
        package forwarding. Destination-country food import rules may also
        apply.
      </p>

      <h3>Weapons and weapon-related items</h3>

      <p>
        Weapons and many weapon-related products are heavily regulated and
        may be prohibited by carriers or destination-country laws.
      </p>

      <h3>Counterfeit goods</h3>

      <p>
        Counterfeit or unauthorized replica goods can be detained or seized
        by customs authorities and should not be purchased for international
        forwarding.
      </p>

      <MidCTA />

      <h2>Can I ship perfume from Dubai internationally?</h2>

      <p>
        Perfume often contains alcohol and can be treated as a regulated
        product for air transport. Whether it can be shipped depends on the
        carrier, service and destination.
      </p>

      <p>
        Check before ordering perfume or other fragrance products if you plan
        to forward them internationally from Dubai.
      </p>

      <h2>Can I ship a phone or laptop with a lithium battery?</h2>

      <p>
        Electronics containing lithium batteries may be accepted differently
        from loose or spare batteries. Acceptance depends on the carrier,
        battery specifications, packaging and destination.
      </p>

      <p>
        Don't assume that because a phone, laptop or other electronic device
        can be delivered within the UAE it can automatically be forwarded
        internationally.
      </p>

      <h2>Why shipping restrictions vary by country</h2>

      <p>
        A product that can be shipped to one country may be restricted,
        prohibited or require additional documentation in another.
        Destination customs regulations, import controls and carrier policies
        can all affect whether a shipment is accepted.
      </p>

      <p>
        This is especially important when forwarding packages from Dubai to
        different countries across Africa, because import requirements are
        not identical across destinations.
      </p>

      <h2>How to check before you buy</h2>

      <ol>
        <li>
          Identify the exact product you want to purchase.
        </li>

        <li>
          Check whether it contains a battery, liquid, aerosol, flammable
          material or another regulated component.
        </li>

        <li>
          Confirm the country where you want the package delivered.
        </li>

        <li>
          Check whether the available carrier can accept that product for
          your destination.
        </li>

        <li>
          Only place the order once you're comfortable that the item can be
          forwarded.
        </li>
      </ol>

      <div className="callout">
        Shipping restrictions can depend on the exact product, carrier and
        destination and may change over time. If you're unsure about an item,
        check before sending it to your CBC UAE address.{" "}
        <Link className="inline-link" href="/guides#quote">
          Ask CBC about your item →
        </Link>
      </div>

      <h2>Planning to ship from the UAE?</h2>

      <p>
        Once you've confirmed that your items are eligible for international
        forwarding, you can learn how the full receiving and shipping process
        works.
      </p>

      <p>
        <Link
          className="inline-link"
          href="/guides/how-package-forwarding-works"
        >
          Learn how package forwarding from Dubai works →
        </Link>
      </p>
    </GuideLayout>
  );
}