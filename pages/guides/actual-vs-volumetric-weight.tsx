// pages/guides/actual-vs-volumetric-weight.tsx

import Link from "next/link";

import GuideLayout, { MidCTA } from "@/components/GuideLayout";

export default function Guide() {
  return (
    <GuideLayout
      slug="actual-vs-volumetric-weight"
      category="Shipping Guides"
      categoryHref="/guides"
      title="Actual Weight vs Volumetric Weight: Why Your Shipping Price Can Change"
      dek="Learn the difference between actual and volumetric weight, how dimensional weight is calculated, and why a light but bulky package can cost more to ship."
      metaDescription="Actual weight vs volumetric weight explained: learn the dimensional weight formula, how carriers calculate chargeable weight and how package size affects shipping cost."
    >
      <p>
        International shipping prices are not always based only on what your
        package weighs on a scale. The size of the box can matter too.
      </p>

      <p>
        This is why a large, lightweight package can sometimes cost more to
        ship than a smaller package that weighs more. The difference comes
        down to <strong>actual weight</strong>,{" "}
        <strong>volumetric weight</strong> and the weight used by the carrier
        to calculate the shipping charge.
      </p>

      <h2>What is actual weight?</h2>

      <p>
        Actual weight is the physical weight of your packaged shipment when
        placed on a scale. For example, if your parcel weighs 4 kg on the
        scale, its actual weight is 4 kg.
      </p>

      <h2>What is volumetric weight?</h2>

      <p>
        Volumetric weight, also called dimensional weight, is calculated from
        the amount of space a package occupies rather than only its physical
        weight.
      </p>

      <p>
        Carriers use this calculation because cargo space is limited. A large
        box can take up significant space in an aircraft or delivery vehicle
        even when the contents are relatively lightweight.
      </p>

      <h2>How is volumetric weight calculated?</h2>

      <p>
        A common dimensional-weight calculation uses the package's length,
        width and height:
      </p>

      <div className="callout">
        <strong>Volumetric weight (kg)</strong> = Length × Width × Height (cm)
        ÷ dimensional divisor
      </div>

      <p>
        The divisor is determined by the carrier and shipping service. Values
        such as 5,000 or 6,000 are commonly used in international shipping,
        but you should use the divisor applicable to the actual carrier and
        service quoting your shipment.
      </p>

      <h2>Volumetric weight example</h2>

      <p>
        Imagine a package measuring <strong>50 × 40 × 30 cm</strong>.
        Using a divisor of 5,000:
      </p>

      <div className="callout">
        50 × 40 × 30 = 60,000 cm³
        <br />
        60,000 ÷ 5,000 = <strong>12 kg volumetric weight</strong>
      </div>

      <p>
        If that package physically weighs only 6 kg, its volumetric weight in
        this example is 12 kg. The carrier may therefore calculate the
        shipping charge using 12 kg rather than the 6 kg scale weight.
      </p>

      <MidCTA />

      <h2>Actual weight vs volumetric weight: which one is charged?</h2>

      <p>
        For services that use dimensional pricing, carriers generally compare
        the package's actual weight with its calculated volumetric weight.
        The higher figure becomes the basis for the chargeable weight,
        subject to the carrier's own pricing and rounding rules.
      </p>

      <p>
        For example:
      </p>

      <ul>
        <li>
          <strong>Actual weight: 6 kg</strong>
        </li>
        <li>
          <strong>Volumetric weight: 12 kg</strong>
        </li>
        <li>
          The shipment may therefore be priced using a{" "}
          <strong>12 kg chargeable weight</strong>.
        </li>
      </ul>

      <h2>Why can a lightweight package be expensive to ship?</h2>

      <p>
        Bulky items can occupy a large amount of cargo space even when they
        weigh very little. This can make products such as large toys, pillows
        and other oversized lightweight goods more expensive to ship than
        their scale weight might suggest.
      </p>

      <p>
        Compact products generally use less cargo space relative to their
        physical weight, although the final shipping price still depends on
        the carrier, destination and service.
      </p>

      <h2>Does package consolidation reduce volumetric weight?</h2>

      <p>
        Package consolidation combines eligible orders before international
        shipping. It can make several separate purchases easier to manage,
        but it does <strong>not automatically guarantee a lower chargeable
        weight or shipping price</strong>.
      </p>

      <p>
        The final shipment still needs to be measured and weighed. Its actual
        and volumetric weight can then be used when determining the applicable
        shipping charge.
      </p>

      <p>
        <Link className="inline-link" href="/consolidation">
          Learn how package consolidation works →
        </Link>
      </p>

      <h2>How to estimate shipping weight before ordering</h2>

      <ol>
        <li>
          Find the approximate packaged dimensions of the item if available.
        </li>

        <li>
          Estimate the packaged actual weight.
        </li>

        <li>
          Calculate the volumetric weight using the divisor applicable to the
          carrier or service.
        </li>

        <li>
          Compare the actual and volumetric figures.
        </li>

        <li>
          Remember that the warehouse's final measurements may differ from
          retailer estimates.
        </li>
      </ol>

      <h2>Why warehouse measurements matter</h2>

      <p>
        Product dimensions shown on a retailer's website may describe the
        product itself rather than the final shipping box. Once a package
        arrives at the forwarding warehouse, its actual packaged weight and
        dimensions provide a better basis for calculating international
        shipping.
      </p>

      <div className="callout">
        Want an estimate before shipping?{" "}
        <Link className="inline-link" href="/#calculator">
          Use CBC's shipping calculator →
        </Link>{" "}
        with your package weight and dimensions. Final charges can still
        depend on warehouse measurements, carrier pricing and the selected
        shipping service.
      </div>

      <h2>Learn how package forwarding works</h2>

      <p>
        Weight is only one part of international package forwarding. You can
        also learn how your UAE address, warehouse receiving, consolidation
        and onward international shipping work together.
      </p>

      <p>
        <Link
          className="inline-link"
          href="/guides/how-package-forwarding-works"
        >
          How package forwarding from Dubai works →
        </Link>
      </p>
    </GuideLayout>
  );
}