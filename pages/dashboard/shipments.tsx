// pages/dashboard/shipments.tsx
import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/router";
import { getSession } from "next-auth/react";
import type { GetServerSideProps } from "next";
import { Modal, Button, Form } from "react-bootstrap";
import { countryName, countryOptions } from "@/lib/countries";

// Couriers shared with Admin → Pricing so automatic rates match the selected courier.
import { COURIERS, courierKey, courierName, courierSlug } from "@/lib/couriers";
const COUNTRY_OPTIONS = [{ code: "AE", name: "United Arab Emirates" }, ...countryOptions()];
const aed = (n: number) => `AED ${(Number.isFinite(n) ? n : 0).toFixed(2)}`;


// ✅ Server-side protection
export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const session = await getSession(ctx);

  // Not logged in → go login
  if (!session) {
    return {
      redirect: { destination: "/login", permanent: false },
    };
  }

  // ✅ Only admin allowed
  // change this line if your admin flag is different
  const isAdmin =
    (session.user as any)?.role === "admin" ||
    (session.user as any)?.isAdmin === true;

  if (!isAdmin) {
    return {
      redirect: { destination: "/dashboard", permanent: false },
    };
  }

  return { props: {} };
};

type Address = {
  name?: string;
  line1: string;
  city: string;
  country: string;
};

type Shipment = {
  _id: string;
  from: Address;
  to: Address;
  speed?: string;
  carrier?: string;
  service?: string;
  priceAED?: number;
  currency?: string;
  status?: string;
  trackingNumber?: string;
  carrierSlug?: string;
  createdAt?: string;
  weightKg?: number;
  paymentStatus?: "paid" | "unpaid" | "partial" | "refunded" | null;

};

function normalizeCountryCode(value?: string) {
  const country = String(value || "")
    .trim()
    .toLowerCase();

  const countryMap: Record<string, string> = {
    kenya: "KE",
    uganda: "UG",
    ethiopia: "ET",
    nigeria: "NG",
    ghana: "GH",
    angola: "AO",
    zambia: "ZM",
    rwanda: "RW",
    tanzania: "TZ",
    eritrea: "ER",
    "united arab emirates": "AE",
    uae: "AE",
  };

  if (countryMap[country]) {
    return countryMap[country];
  }

  if (country.length === 2) {
    return country.toUpperCase();
  }

  return country.toUpperCase();
}

export default function DashboardShipmentsPage() {
  const [shipments, setShipments] = useState<Shipment[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  type WarehousePackage = {
  _id: string;
  tracking: string;
  courier: string;
  value: number;
  weightKg: number;

  suiteId: string;
  userEmail: string;

  userId: string;
  status: string;

  customer?: {
    id: string;
    name: string;
    email: string;
    phone?: string;
    suiteId: string;

    address?: {
      label?: string;
      line1: string;
      city?: string;
      country?: string;
      postalCode?: string;
    } | null;
  };
};

const [availablePackages, setAvailablePackages] = useState<WarehousePackage[]>([]);
const [selectedPackages, setSelectedPackages] = useState<string[]>([]);
useEffect(() => {
  if (selectedPackages.length === 0) return;

  const totalWeight = availablePackages
    .filter((p) => selectedPackages.includes(p._id))
    .reduce((sum, p) => sum + (Number(p.weightKg) || 0), 0);

  setWeight(Number(totalWeight.toFixed(2)));
}, [selectedPackages, availablePackages]);

  // Form state
  const [fromName, setFromName] = useState("Warehouse 1");
  const [fromLine1, setFromLine1] = useState("Dock 5");
  const [fromCity, setFromCity] = useState("Dubai");
  const [fromCountry, setFromCountry] = useState("AE");

  const [toName, setToName] = useState("John Doe");
  const [toLine1, setToLine1] = useState("Street 1");
  const [toCity, setToCity] = useState("Sharjah");
  const [toCountry, setToCountry] = useState("AE");

  const [weight, setWeight] = useState(0.8);
  const [length, setLength] = useState(20);
  const [width, setWidth] = useState(15);
  const [height, setHeight] = useState(10);

  const [speed, setSpeed] = useState("express");
  const [carrier, setCarrier] = useState("Aramex");
  const [service, setService] = useState("Express");
  const [priceAED, setPriceAED] = useState(0);
  const [currency, setCurrency] = useState("AED");
  
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [paymentFilter, setPaymentFilter] = useState<string>("all");
  const [showReviewModal, setShowReviewModal] = useState(false);
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [comment, setComment] = useState<string>("");
  const [submittingReview, setSubmittingReview] = useState(false);
  const [carrierSlug, setCarrierSlug] = useState("aramex"); // aftership slug style
  const [trackingNumber, setTrackingNumber] = useState("");
  const router = useRouter();
  const [pricingLoading, setPricingLoading] = useState(false);
  const [pricingError, setPricingError] = useState<string | null>(null);
  const [pricingBreakdown, setPricingBreakdown] = useState<any>(null);
  const [selectedCustomerEmail, setSelectedCustomerEmail] = useState("");
  const [selectedSuiteId, setSelectedSuiteId] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerSelectionError, setCustomerSelectionError] =
  useState<string | null>(null);

  // Pricing mode + manual pricing
  const [pricingMode, setPricingMode] = useState<"automatic" | "manual">("automatic");
  const [noAutoRate, setNoAutoRate] = useState(false);
  // null = unknown yet; true/false = an automatic rate exists for (country, courier)
  const [autoAvailable, setAutoAvailable] = useState<boolean | null>(null);
  const [couriersWithRates, setCouriersWithRates] = useState<string[]>([]);
  const [modeNotice, setModeNotice] = useState<string | null>(null);
  const [handlingTouched, setHandlingTouched] = useState(false);
  const [defaultHandling, setDefaultHandling] = useState(0);
  const [pkgSearch, setPkgSearch] = useState("");
  const [courierCost, setCourierCost] = useState("");
  const [handlingFee, setHandlingFee] = useState("0");
  const [manualShipPrice, setManualShipPrice] = useState("");
  const [estimatedDelivery, setEstimatedDelivery] = useState("");

  // Payment
  const [paymentMethod, setPaymentMethod] = useState<"online" | "stripe" | "ziina" | "bank_transfer" | "cash">("online");
  const [manualPaymentRef, setManualPaymentRef] = useState("");

  // Quote being converted (?quote=<id>)
  const [quote, setQuote] = useState<any>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);



  // Load recent shipments
  const loadShipments = async () => {
    setLoadingList(true);
    setError(null);
    try {
      const res = await fetch("/api/shipments/list");
      const data = await res.json();
      if (!data.ok) {
        throw new Error(data.error || "Failed to load shipments");
      }
      setShipments(data.shipments || []);
    } catch (err: any) {
      console.error(err);
      setError(err.message ?? "Failed to load shipments");
    } finally {
      setLoadingList(false);
    }
  };

  const loadAvailablePackages = async () => {
  try {
    const res = await fetch("/api/admin/packages/unshipped");
    const data = await res.json();

    if (data.ok) {
      setAvailablePackages(data.packages || []);
    }
  } catch (err) {
    console.error(err);
  }
};

  const filteredShipments = shipments.filter((s) => {
  // status filter
  if (statusFilter !== "all" && s.status !== statusFilter) return false;

  // payment filter
  if (paymentFilter === "paid" && s.paymentStatus !== "paid") return false;
  if (paymentFilter === "unpaid" && s.paymentStatus !== "unpaid") return false;

  return true;
});


  useEffect(() => {
    loadShipments();
    loadAvailablePackages();
  }, []);

  const handleCreateShipment = async (e: FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setMessage(null);
    setError(null);

    try {
      const body = {
        from: {
          name: fromName,
          line1: fromLine1,
          city: fromCity,
          country: fromCountry,
        },
        to: {
          name: toName,
          line1: toLine1,
          city: toCity,
          country: toCountry,
        },
        parcel: {
          weight,
          length,
          width,
          height,
        },
        weightKg: weight,
        dims: {
          L: length,
          W: width,
          H: height,
        },
        speed,
        carrier,
        carrierSlug: carrierSlug || undefined,
        trackingNumber: trackingNumber || undefined,

        service,
        priceAED,
        currency,
        packageIds: selectedPackages,

        pricingMode,
        courierCostAED: courierCost === "" ? undefined : Number(courierCost),
        handlingFeeAED: Number(handlingFee) || 0,
        shippingPriceAED: pricingMode === "manual" ? Number(manualShipPrice) : undefined,
        estimatedDelivery,
        quoteRequestId: quote?._id || undefined,
        customerEmail: selectedCustomerEmail || undefined,
        paymentMethod: quote?.status === "paid" ? "online" : paymentMethod,
        manualPaymentRef,
      };

      const res = await fetch("/api/shipments/new", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });

      const data = await res.json();

      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Failed to create shipment");
      }

      setMessage(
        `Shipment created: ${data.trackingNumber || data.id} · ${aed(Number(data.priceAED))} · ${data.isPaid ? "paid" : "awaiting payment"}`
      );
      if (quote) {
        setQuote(null);
        router.replace("/dashboard/shipments", undefined, { shallow: true });
      }
      loadShipments();
    } catch (err: any) {
      console.error(err);
      setError(err.message ?? "Failed to create shipment");
    } finally {
      setCreating(false);
    }
  };

   const openReviewModal = (shipment: Shipment) => {
    setSelectedShipment(shipment);
    setRating(5);
    setComment("");
    setShowReviewModal(true);
  };

  const closeReviewModal = () => {
    setShowReviewModal(false);
    setSelectedShipment(null);
  };

  const submitReview = async () => {
    if (!selectedShipment) return;

    setSubmittingReview(true);
    try {
      const res = await fetch("/api/reviews", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          shipmentId: selectedShipment._id,
          rating,
          comment,
          // Optional: you can pass logged-in user details here later
          // customerName: session?.user?.name,
          // customerEmail: session?.user?.email,
        }),
      });

      if (!res.ok) {
        const error = await res.json().catch(() => null);
        throw new Error(error?.message || "Failed to save review");
      }

      closeReviewModal();
      alert("Thanks for your review! 🙏");
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Could not save review. Please try again.");
    } finally {
      setSubmittingReview(false);
    }
  };

  const handleExportCsv = () => {
  // simplest: just go to the API URL → browser downloads file
  window.location.href = "/api/admin/shipments/export";
};

useEffect(() => {
  if (!router.isReady) return;
  if (availablePackages.length === 0) return;

  const raw = router.query.packages;

  if (typeof raw !== "string" || !raw.trim()) return;

  const ids = raw
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);

  setSelectedPackages(ids);

  const selected = availablePackages.filter((p) =>
    ids.includes(p._id)
  );

  const totalWeight = selected.reduce(
    (sum, p) => sum + (Number(p.weightKg) || 0),
    0
  );

  setWeight(Number(totalWeight.toFixed(2)));
}, [router.isReady, router.query.packages, availablePackages]);

useEffect(() => {
  const selected = availablePackages.filter((pkg) =>
    selectedPackages.includes(pkg._id)
  );

  if (selected.length === 0) {
    setCustomerSelectionError(null);
    return;
  }

  // Make sure all selected packages belong to one customer
  const customerIds = [
    ...new Set(
      selected.map((pkg) => pkg.customer?.id).filter(Boolean)
    ),
  ];

  if (customerIds.length > 1) {
    setCustomerSelectionError(
      "Please select packages from only one customer."
    );
    return;
  }

  setCustomerSelectionError(null);

  const customer = selected[0].customer;

  if (!customer) return;

  setToName(customer.name || "");
  setSelectedCustomerEmail(customer.email || "");
  setSelectedSuiteId(customer.suiteId || "");
  setCustomerPhone(customer.phone || "");

  if (customer.address) {
    setToLine1(customer.address.line1 || "");
    setToCity(customer.address.city || "");
    setToCountry(
  normalizeCountryCode(customer.address.country)
);
  }
}, [selectedPackages, availablePackages]);


// Automatic rate lookup for the exact (country, courier) pair.
// Runs in both modes so we always know whether an automatic rate exists.
// No rate -> switch to manual automatically (never fall back to another courier's rate).
useEffect(() => {
  const countryCode = toCountry.trim().toUpperCase();
  const key = courierKey(carrier);

  if (!countryCode || !key || weight <= 0) {
    setAutoAvailable(null);
    setPriceAED(0);
    setPricingBreakdown(null);
    setPricingError(null);
    return;
  }

  const controller = new AbortController();

  const lookup = async () => {
    setPricingLoading(true);
    setPricingError(null);
    try {
      const params = new URLSearchParams({ countryCode, carrier: key, weightKg: String(weight) });
      const res = await fetch(`/api/pricing/calculate?${params.toString()}`, { signal: controller.signal });
      const data = await res.json();
      if (!res.ok || !data?.ok) throw new Error(data?.error || "Unable to calculate shipping price");

      if (!data.available) {
        setAutoAvailable(false);
        setNoAutoRate(true);
        setCouriersWithRates(data.couriersWithRates || []);
        setPriceAED(0);
        setPricingBreakdown(null);
        setPricingMode((mode) => {
          if (mode === "automatic") {
            setModeNotice(
              `No automatic ${courierName(key)} rate for ${countryName(countryCode)} — switched to manual pricing.`
            );
          }
          return "manual";
        });
        return;
      }

      setAutoAvailable(true);
      setNoAutoRate(false);
      setCouriersWithRates([]);
      setPriceAED(Number(data.breakdown?.total || 0));
      setPricingBreakdown(data.breakdown);
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      setAutoAvailable(null);
      setPriceAED(0);
      setPricingBreakdown(null);
      setPricingError(err?.message || "Unable to calculate shipping price");
    } finally {
      setPricingLoading(false);
    }
  };

  const timer = setTimeout(lookup, 300);
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
}, [weight, toCountry, carrier]);

// Default handling fee (Admin → Pricing). Applied until the admin edits the field.
useEffect(() => {
  fetch("/api/admin/shipping-defaults")
    .then((r) => r.json())
    .then((d) => {
      if (!d?.ok) return;
      const v = Number(d.defaultHandlingFeeAED) || 0;
      setDefaultHandling(v);
      // Don't override a quote's handling fee (/dashboard/shipments?quote=…).
      if (new URLSearchParams(window.location.search).get("quote")) return;
      setHandlingFee((cur) => (cur === "" || cur === "0" ? String(v) : cur));
    })
    .catch(() => {});
}, []);

// ── Convert a quote: /dashboard/shipments?quote=<id> pre-fills everything ──
useEffect(() => {
  if (!router.isReady) return;
  const id = typeof router.query.quote === "string" ? router.query.quote : "";
  if (!id) return;

  (async () => {
    try {
      const r = await fetch(`/api/admin/quotes/${id}`);
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Couldn't load quote");
      const q = d.quote;
      if (q.shipmentId) throw new Error(`Quote ${q.quoteNo} is already linked to a shipment.`);
      if (!q.offer) throw new Error(`Quote ${q.quoteNo} hasn't been priced yet.`);

      setQuote(q);
      setPricingMode("manual");
      setToName(q.name || "");
      setSelectedCustomerEmail(q.email || "");
      setSelectedSuiteId(q.suiteId || "");
      setCustomerPhone(q.phone || "");
      setToCity(q.destinationCity || "");
      setToCountry(q.destinationCountry);
      setToLine1("");
      setWeight(Number(q.weightKg) || 0);
      if (q.dims?.L) { setLength(q.dims.L); setWidth(q.dims.W); setHeight(q.dims.H); }

      const match = COURIERS.find((c) => c.name.toLowerCase() === String(q.offer.courier).toLowerCase());
      setCarrier(match?.name || q.offer.courier);
      setCarrierSlug(match?.slug || courierSlug(q.offer.courier));
      setHandlingTouched(true);
      setService(q.offer.service || "Standard");
      setManualShipPrice(String(q.offer.shippingPriceAED));
      const insurance = q.insuranceSelected && q.offer.insuranceAvailable ? Number(q.offer.insuranceFeeAED || 0) : 0;
      setHandlingFee(String(Number((Number(q.offer.handlingFeeAED || 0) + insurance).toFixed(2))));
      setEstimatedDelivery(q.offer.estimatedDelivery || "");
      setPaymentMethod("online");
    } catch (e: any) {
      setQuoteError(e?.message || "Couldn't load quote");
    }
  })();
}, [router.isReady, router.query.quote]);

// Customer search over unshipped warehouse packages, grouped by customer.
const packageMatches = (() => {
  const q = pkgSearch.trim().toLowerCase();
  if (q.length < 2) return [] as { key: string; name: string; email: string; suiteId: string; packages: WarehousePackage[] }[];
  const groups = new Map<string, { key: string; name: string; email: string; suiteId: string; packages: WarehousePackage[] }>();
  for (const p of availablePackages) {
    const hay = [p.customer?.name, p.customer?.email, p.userEmail, p.suiteId, p.customer?.suiteId, p.tracking]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (!hay.includes(q)) continue;
    const key = p.customer?.id || p.userEmail || p._id;
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name: p.customer?.name || "",
        email: p.customer?.email || p.userEmail || "",
        suiteId: p.customer?.suiteId || p.suiteId || "",
        packages: [],
      });
    }
    groups.get(key)!.packages.push(p);
  }
  return Array.from(groups.values()).slice(0, 20);
})();

const handlingNum = Number(handlingFee) || 0;
const courierCostNum = courierCost === "" ? null : Number(courierCost) || 0;
const shippingLine = pricingMode === "manual" ? Number(manualShipPrice) || 0 : autoAvailable === true ? priceAED : 0;
const customerPays = Number((shippingLine + handlingNum).toFixed(2));
const estCourierCost =
  pricingMode === "manual"
    ? courierCostNum
    : pricingBreakdown
    ? Number((Number(pricingBreakdown.base || 0) + Number(pricingBreakdown.fuel || 0)).toFixed(2))
    : null;
const grossProfit = estCourierCost == null ? null : Number((customerPays - estCourierCost).toFixed(2));
const quotePaidLocked = quote?.status === "paid";
const quotePaidMismatch =
  quotePaidLocked && quote?.totalAED != null && Math.abs(Number(quote.totalAED) - customerPays) > 0.009;
const needsPackages = !quote;
const canSubmit =
  !creating &&
  !customerSelectionError &&
  (!needsPackages || selectedPackages.length > 0) &&
  weight > 0 &&
  customerPays > 0 &&
  !quotePaidMismatch &&
  (pricingMode === "manual"
    ? Number(manualShipPrice) > 0 && !!carrier.trim()
    : !pricingLoading && autoAvailable === true && priceAED > 0);

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: "2rem 1rem" }}>
      <h1 style={{ fontSize: "1.8rem", marginBottom: "1rem" }}>
        Shipments
      </h1>


<div className="d-flex justify-content-between align-items-center mb-3">
  <h1 className="h3 mb-0">Shipments</h1>

  <button
    className="btn btn-outline-secondary btn-sm"
    onClick={() => {
      // simple open; later we can pass filters
      window.open("/api/admin/shipments/export", "_blank");
    }}
  >
    Export CSV
  </button>
</div>


      {/* STATUS MESSAGES */}
      {message && (
        <div
          style={{
            padding: "0.75rem 1rem",
            marginBottom: "1rem",
            borderRadius: 8,
            background: "#e6ffed",
            border: "1px solid #16a34a",
            color: "#166534",
          }}
        >
          {message}
        </div>
      )}
      {error && (
        <div
          style={{
            padding: "0.75rem 1rem",
            marginBottom: "1rem",
            borderRadius: 8,
            background: "#fef2f2",
            border: "1px solid #dc2626",
            color: "#b91c1c",
          }}
        >
          {error}
        </div>
      )}
<div className="d-flex flex-wrap align-items-center mb-3 gap-2">
  <div>
    <label className="form-label me-2 mb-0 small text-muted">Status</label>
    <select
      className="form-select form-select-sm"
      style={{ minWidth: 160 }}
      value={statusFilter}
      onChange={(e) => setStatusFilter(e.target.value)}
    >
      <option value="all">All statuses</option>
      <option value="draft">Draft</option>
      <option value="rated">Rated</option>
      <option value="label_purchased">Label purchased</option>
      <option value="in_transit">In transit</option>
      <option value="out_for_delivery">Out for delivery</option>
      <option value="delivered">Delivered</option>
      <option value="exception">Exception</option>
      <option value="return_to_sender">Return to sender</option>
      <option value="cancelled">Cancelled</option>
    </select>
  </div>

  <div>
    <label className="form-label me-2 mb-0 small text-muted">Payment</label>
    <select
      className="form-select form-select-sm"
      style={{ minWidth: 160 }}
      value={paymentFilter}
      onChange={(e) => setPaymentFilter(e.target.value)}
    >
      <option value="all">All</option>
      <option value="paid">Paid only</option>
      <option value="unpaid">Unpaid only</option>
    </select>
  </div>
</div>

{selectedPackages.length > 0 && (
  <div className="card mb-3">
    <div className="card-body">
      <h5 className="card-title">
        Consolidated Packages ({selectedPackages.length})
      </h5>

      {availablePackages
        .filter((pkg) => selectedPackages.includes(pkg._id))
        .map((pkg) => (
          <div
            key={pkg._id}
            className="d-flex justify-content-between border-bottom py-2"
          >
            <div>
              <strong>{pkg.tracking}</strong>
              <div className="text-muted small">
                {pkg.courier} · {pkg.userEmail || "No email"}
              </div>
            </div>

            <div>{pkg.weightKg || 0} kg</div>
          </div>
        ))}
    </div>
  </div>
)}

{selectedPackages.length > 0 && !customerSelectionError && (
  <div className="card mb-3">
    <div className="card-body">
      <h5 className="card-title">Customer Information</h5>

      <div>
        <strong>{toName || "Unknown Customer"}</strong>
      </div>

      <div className="text-muted">
        {selectedCustomerEmail}
      </div>

      <div className="text-muted">
        📦 Suite: {selectedSuiteId}
      </div>

      {customerPhone && (
        <div className="text-muted">
          📞 {customerPhone}
        </div>
      )}

      <div className="mt-2">
        {toLine1}
        {toCity ? `, ${toCity}` : ""}
        {toCountry ? `, ${toCountry}` : ""}
      </div>
    </div>
  </div>
)}

{customerSelectionError && (
  <div className="alert alert-danger">
    {customerSelectionError}
  </div>
)}

      {quoteError && <div className="alert alert-danger">{quoteError}</div>}
      {quote && (
        <div className="alert alert-info d-flex justify-content-between align-items-center flex-wrap gap-2">
          <div>
            Converting quote <strong>{quote.quoteNo}</strong> for {quote.name} ({quote.email}) →{" "}
            {countryName(quote.destinationCountry)}.{" "}
            {quotePaidLocked
              ? <>Customer paid <strong>{aed(Number(quote.totalAED))}</strong> online — payment will be recorded automatically.</>
              : <>Status: {quote.status}. Not paid yet.</>}
            {" "}Selecting warehouse packages is optional.
          </div>
          <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => { setQuote(null); router.replace("/dashboard/shipments", undefined, { shallow: true }); }}>
            Cancel conversion
          </button>
        </div>
      )}

      {/* CREATE SHIPMENT FORM */}
      <section
        style={{
          marginBottom: "2.5rem",
          padding: "1.25rem 1rem",
          borderRadius: 12,
          border: "1px solid #e5e7eb",
        }}
      >
        <h2 style={{ fontSize: "1.2rem", marginBottom: "0.75rem" }}>
          {quote ? `Create shipment from quote ${quote.quoteNo}` : "Create shipment"}
        </h2>
        <form
          onSubmit={handleCreateShipment}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: "0.75rem 1.5rem",
            alignItems: "flex-end",
          }}
        >
          {/* From */}
          <div>
            <label>From Name</label>
            <input value={fromName} onChange={(e) => setFromName(e.target.value)} required />
          </div>
          <div>
            <label>From Address</label>
            <input value={fromLine1} onChange={(e) => setFromLine1(e.target.value)} required />
          </div>
          <div>
            <label>From City</label>
            <input value={fromCity} onChange={(e) => setFromCity(e.target.value)} required />
          </div>
          <div>
            <label>From Country</label>
            <input value={fromCountry} onChange={(e) => setFromCountry(e.target.value)} required />
          </div>

          {/* To */}
          <div>
            <label>To Name</label>
            <input value={toName} onChange={(e) => setToName(e.target.value)} required />
          </div>
          <div>
            <label>To Address</label>
            <input value={toLine1} onChange={(e) => setToLine1(e.target.value)} required />
          </div>
          <div>
            <label>To City</label>
            <input value={toCity} onChange={(e) => setToCity(e.target.value)} required />
          </div>
          <div>
            <label>To Country</label>
            <select value={toCountry} onChange={(e) => setToCountry(e.target.value)} required>
              {!COUNTRY_OPTIONS.some((c) => c.code === toCountry) && toCountry && <option value={toCountry}>{toCountry}</option>}
              {COUNTRY_OPTIONS.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </div>

          {/* Parcel */}
          <div>
            <label>Weight (kg)</label>
           <input
  type="number"
  value={Number.isFinite(weight) ? weight : ""}
  onChange={(e) => setWeight(e.target.value === "" ? 0 : Number(e.target.value))}
/>
          </div>
          <div>
            <label>Length (cm)</label>
            <input type="number" value={length}
              onChange={(e) => setLength(parseFloat(e.target.value))} required />
          </div>
          <div>
            <label>Width (cm)</label>
            <input type="number" value={width}
              onChange={(e) => setWidth(parseFloat(e.target.value))} required />
          </div>
          <div>
            <label>Height (cm)</label>
            <input type="number" value={height}
              onChange={(e) => setHeight(parseFloat(e.target.value))} required />
          </div>

<div style={{ gridColumn: "1 / -1" }}>
  <label>Warehouse packages — search by customer name, email, suite ID or package tracking</label>
  <input
    value={pkgSearch}
    onChange={(e) => setPkgSearch(e.target.value)}
    placeholder="e.g. Abebe, abebe@gmail.com, CBC-1042"
  />
  {pkgSearch.trim().length >= 2 && (
    <div style={{ border: "1px solid #e5e7eb", borderRadius: 8, marginTop: 6, maxHeight: 260, overflowY: "auto" }}>
      {packageMatches.length === 0 && <div className="small text-muted p-2">No unshipped packages match.</div>}
      {packageMatches.map((group) => (
        <div key={group.key} style={{ borderBottom: "1px solid #f1f5f9", padding: "6px 10px" }}>
          <div className="d-flex justify-content-between align-items-center">
            <div className="small">
              <strong>{group.name || "Unknown customer"}</strong>{" "}
              <span className="text-muted">{group.email}{group.suiteId ? ` · ${group.suiteId}` : ""}</span>
            </div>
            <button
              type="button"
              className="btn btn-link btn-sm p-0"
              onClick={() => setSelectedPackages(group.packages.map((p) => p._id))}
            >
              Select all ({group.packages.length})
            </button>
          </div>
          {group.packages.map((p) => {
            const checked = selectedPackages.includes(p._id);
            return (
              <label key={p._id} className="d-flex align-items-center gap-2 small" style={{ cursor: "pointer", margin: "2px 0" }}>
                <input
                  type="checkbox"
                  style={{ width: "auto" }}
                  checked={checked}
                  onChange={() =>
                    setSelectedPackages((cur) => {
                      if (checked) return cur.filter((x) => x !== p._id);
                      // Selecting from a different customer starts a new selection.
                      const sameCustomer = cur.every((x) => {
                        const other = availablePackages.find((a) => a._id === x);
                        return !other || (other.customer?.id || other.userEmail) === (p.customer?.id || p.userEmail);
                      });
                      return sameCustomer ? [...cur, p._id] : [p._id];
                    })
                  }
                />
                <span>{p.tracking || p._id}</span>
                <span className="text-muted">· {p.courier || "—"} · {p.weightKg || 0} kg · {p.status}</span>
              </label>
            );
          })}
        </div>
      ))}
    </div>
  )}
</div>

          {/* Meta */}
          <div>
            <label>Speed</label>
            <input value={speed} onChange={(e) => setSpeed(e.target.value)} required />
          </div>
          <div>
            <label>Courier</label>
            <select
              value={COURIERS.some((c) => c.name === carrier) ? carrier : "__other"}
              onChange={(e) => {
                const c = COURIERS.find((x) => x.name === e.target.value);
                setCarrier(c ? c.name : "");
                setCarrierSlug(c ? c.slug : "");
              }}
            >
              {COURIERS.map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              <option value="__other">Other…</option>
            </select>
            {!COURIERS.some((c) => c.name === carrier) && (
              <input style={{ marginTop: 4 }} value={carrier} onChange={(e) => setCarrier(e.target.value)} placeholder="Courier name" required />
            )}
          </div>
          <div>
            <label>Service</label>
            <input value={service} onChange={(e) => setService(e.target.value)} required />
          </div>
          <div>
  <label>Tracking slug (auto)</label>
  <input
    value={carrierSlug}
    onChange={(e) => setCarrierSlug(e.target.value)}
    readOnly={COURIERS.some((c) => c.name === carrier)}
    placeholder={COURIERS.some((c) => c.name === carrier) ? "No automatic tracking for this courier" : "aftership slug, e.g. smsa-express"}
  />
</div>

<div>
  <label>Courier tracking number</label>
  <input
    value={trackingNumber}
    onChange={(e) => setTrackingNumber(e.target.value)}
    placeholder="Optional — can be added later on the shipment page"
  />
</div>
<div>
  <label>Estimated delivery</label>
  <input value={estimatedDelivery} onChange={(e) => setEstimatedDelivery(e.target.value)} placeholder="e.g. 3–5 business days" />
</div>

          <div>
            <label>Currency</label>
            <input value={currency} onChange={(e) => setCurrency(e.target.value)} required />
          </div>
                   


          {/* ── Pricing method ── */}
          <div style={{ gridColumn: "1 / -1", borderTop: "1px solid #e5e7eb", paddingTop: "0.9rem", marginTop: "0.25rem" }}>
            <label>Pricing method</label>
            <div className="btn-group" role="group" aria-label="Pricing method">
              <button
                type="button"
                className={`btn btn-sm ${pricingMode === "automatic" ? "btn-dark" : "btn-outline-secondary"}`}
                disabled={!!quote || autoAvailable === false}
                title={autoAvailable === false ? `No ${carrier} rate for ${countryName(toCountry)}` : undefined}
                onClick={() => { setPricingMode("automatic"); setModeNotice(null); }}
              >
                Automatic shipping rate
              </button>
              <button type="button" className={`btn btn-sm ${pricingMode === "manual" ? "btn-dark" : "btn-outline-secondary"}`} onClick={() => { setPricingMode("manual"); setModeNotice(null); }}>
                Manual shipping rate
              </button>
            </div>
            {modeNotice && <div className="small text-warning-emphasis mt-1">⚠ {modeNotice}</div>}
            {autoAvailable === false && couriersWithRates.length > 0 && (
              <div className="small text-muted mt-1">
                Automatic rates exist for {countryName(toCountry)} with: {couriersWithRates.map((k) => courierName(k)).join(", ")}.
              </div>
            )}
            {pricingMode === "manual" && autoAvailable === true && !quote && (
              <div className="small text-muted mt-1">An automatic {carrier} rate exists for this destination — you can switch back.</div>
            )}
          </div>

          {pricingMode === "automatic" ? (
            <div>
              <label>Automatic shipping price (AED)</label>
              <input
                value={
                  pricingLoading
                    ? "Calculating…"
                    : autoAvailable === true && priceAED > 0
                    ? priceAED.toFixed(2)
                    : weight > 0
                    ? "Rate unavailable"
                    : "Enter weight"
                }
                readOnly
                style={autoAvailable === false ? { color: "#b91c1c" } : undefined}
              />
              {pricingLoading && <div className="small text-muted mt-1">Calculating price...</div>}
              {pricingError && <div className="small text-danger mt-1">{pricingError}</div>}
            </div>
          ) : (
            <>
              <div>
                <label>Courier cost (AED) — internal</label>
                <input type="number" min="0" step="0.01" value={courierCost} onChange={(e) => setCourierCost(e.target.value)} placeholder="What CBC pays the courier" />
              </div>
              <div>
                <label>Customer shipping price (AED)</label>
                <input type="number" min="0.01" step="0.01" value={manualShipPrice} onChange={(e) => setManualShipPrice(e.target.value)} required readOnly={quotePaidLocked} />
              </div>
            </>
          )}
          <div>
            <label>CBC handling fee (AED)</label>
            <input type="number" min="0" step="0.01" value={handlingFee} onChange={(e) => { setHandlingFee(e.target.value); setHandlingTouched(true); }} readOnly={quotePaidLocked} />
            {!handlingTouched && !quote && <div className="small text-muted mt-1">Default: AED {defaultHandling.toFixed(2)} (Admin → Pricing)</div>}
            {quote?.insuranceSelected && <div className="small text-muted mt-1">Includes the customer's selected insurance.</div>}
          </div>

          {/* ── Payment ── */}
          <div>
            <label>Customer payment</label>
            {quotePaidLocked ? (
              <input value={`Paid online (quote ${quote.quoteNo})`} readOnly />
            ) : (
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value as any)}>
                <option value="online">Not paid yet — send Stripe payment link</option>
                <option value="stripe">Paid — Stripe</option>
                <option value="ziina">Paid — Ziina</option>
                <option value="bank_transfer">Paid — bank transfer</option>
                <option value="cash">Paid — cash</option>
              </select>
            )}
          </div>
          {paymentMethod !== "online" && !quotePaidLocked && (
            <div>
              <label>Payment reference</label>
              <input value={manualPaymentRef} onChange={(e) => setManualPaymentRef(e.target.value)} placeholder={paymentMethod === "stripe" ? "Stripe payment ID (pi_…)" : paymentMethod === "ziina" ? "Ziina payment reference" : paymentMethod === "bank_transfer" ? "Transfer reference" : "Receipt number"} />
            </div>
          )}

          {/* ── Internal financial summary ── */}
          <div style={{ gridColumn: "1 / -1", padding: "1rem", border: "1px solid #d1d5db", borderRadius: 10, background: "#f9fafb" }}>
            <strong>Internal financial summary</strong>
            <div className="small text-muted mb-2">{pricingMode === "automatic" ? "Automatic rate" : "Manual rate"} · {carrier || "No courier"} · {countryName(toCountry) || toCountry}</div>
            <div className="d-flex justify-content-between"><span>Courier cost{pricingMode === "automatic" ? " (est. base + fuel)" : ""}</span><span>{estCourierCost == null ? "—" : aed(estCourierCost)}</span></div>
            <div className="d-flex justify-content-between"><span>Customer shipping price</span><span>{aed(shippingLine)}</span></div>
            <div className="d-flex justify-content-between"><span>Handling fee</span><span>{aed(handlingNum)}</span></div>
            <div className="d-flex justify-content-between mt-2 pt-2" style={{ borderTop: "1px dashed #d1d5db", fontWeight: 700 }}><span>Customer pays</span><span>{aed(customerPays)}</span></div>
            <div className="d-flex justify-content-between" style={{ fontWeight: 700, color: grossProfit != null && grossProfit < 0 ? "#b91c1c" : "#166534" }}>
              <span>Estimated gross profit</span><span>{grossProfit == null ? "Enter courier cost" : aed(grossProfit)}</span>
            </div>
            <div className="small text-muted mt-1">Before taxes, payment fees and other expenses.</div>
            {quotePaidMismatch && (
              <div className="small text-danger mt-2">Customer already paid {aed(Number(quote.totalAED))} — shipping + handling must match.</div>
            )}
          </div>

          <div style={{ marginTop: "0.75rem" }}>
            <button
              type="submit"
              disabled={!canSubmit}
              style={{
                padding: "0.5rem 1.2rem",
                borderRadius: 999,
                border: "none",
                fontWeight: 600,
                cursor: canSubmit ? "pointer" : "not-allowed",
                background: canSubmit ? "#0f766e" : "#9ca3af",
                color: "white",
              }}
            >
              {creating ? "Creating..." : pricingMode === "automatic" && pricingLoading ? "Calculating..." : "Create shipment"}
            </button>
            {needsPackages && selectedPackages.length === 0 && (
              <div className="small text-muted mt-1">Select warehouse packages (Packages page → create shipment) or convert a quote.</div>
            )}
          </div>
        </form>
      </section>

      {/* SHIPMENTS TABLE */}
      <section>
        <div style={{ display: "flex", justifyContent: "space-between", marginBottom: "0.75rem" }}>
          <h2 style={{ fontSize: "1.2rem" }}>Recent Shipments</h2>
          <button
            onClick={loadShipments}
            disabled={loadingList}
            style={{
              padding: "0.3rem 0.8rem",
              borderRadius: 999,
              border: "1px solid #d4d4d8",
              background: "#f9fafb",
              cursor: loadingList ? "default" : "pointer",
            }}
          >
            {loadingList ? "Refreshing..." : "Refresh"}
          </button>
        </div>

        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}>
            <thead>
              <tr>
                <th>ID</th>
                <th>Created</th>
                <th>From → To</th>
                <th>Carrier</th>
                <th>Weight</th>
                <th>Price</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {shipments.length === 0 && (
                <tr>
                  <td colSpan={7} style={{ padding: "0.75rem", textAlign: "center" }}>
                    No shipments yet.
                  </td>
                </tr>
              )}
              {filteredShipments.map((s) => (
                <tr key={s._id}>
                  <td style={{ padding: "0.4rem 0.5rem" }}>
                    <Link
                      href={`/dashboard/shipments/${s._id}`}
                      style={{ color: "#0f766e", textDecoration: "none", fontWeight: 500 }}
                    >
                      {s._id.slice(-6)}
                    </Link>
                  </td>
                  <td style={{ padding: "0.4rem 0.5rem" }}>
                    {s.createdAt ? new Date(s.createdAt).toLocaleString() : "—"}
                  </td>
                  <td style={{ padding: "0.4rem 0.5rem" }}>
                    {(s.from?.city || "?") + " → " + (s.to?.city || "?")}
                  </td>
                  <td style={{ padding: "0.4rem 0.5rem" }}>
                    {s.carrier || "—"} {s.service ? `(${s.service})` : ""}
                  </td>
                  <td style={{ padding: "0.4rem 0.5rem" }}>
                    {s.weightKg != null ? `${s.weightKg} kg` : "—"}
                  </td>
                  <td style={{ padding: "0.4rem 0.5rem" }}>
                    {s.priceAED != null
                      ? `${s.priceAED.toFixed(2)} ${s.currency || "AED"}`
                      : "—"}
                  </td>
                  <td style={{ padding: "0.4rem 0.5rem" }}>
                    {s.status || "created"}
                  </td>
                </tr>
                
              ))}
              

            </tbody>
          </table>
        </div>
      </section>

      <Modal show={showReviewModal} onHide={closeReviewModal} centered>
  <Modal.Header closeButton>
    <Modal.Title>Rate your shipment</Modal.Title>
  </Modal.Header>
  <Modal.Body>
    <p className="small text-muted mb-3">
      Tracking: <strong>{selectedShipment?.trackingNumber}</strong>
    </p>

    <Form.Group className="mb-3">
      <Form.Label>Rating</Form.Label>
      <div>
        {Array.from({ length: 5 }).map((_, index) => {
          const starValue = index + 1;
          const isActive = starValue <= rating;

          return (
            <Button
              key={starValue}
              type="button"
              className="me-1 mb-2"
              size="sm"
              variant={isActive ? "warning" : "outline-secondary"}
              onClick={() => setRating(starValue)}
            >
              ★
            </Button>
          );
        })}
      </div>
    </Form.Group>

    <Form.Group className="mb-3">
      <Form.Label>Comment (optional)</Form.Label>
      <Form.Control
        as="textarea"
        rows={3}
        placeholder="Tell us how the delivery went…"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
    </Form.Group>
  </Modal.Body>
  <Modal.Footer>
    <Button variant="secondary" onClick={closeReviewModal}>
      Cancel
    </Button>
    <Button variant="primary" onClick={submitReview} disabled={submittingReview}>
      {submittingReview ? "Saving…" : "Submit review"}
    </Button>
  </Modal.Footer>
</Modal>


      <style jsx>{`
        label { display: block; font-size: 0.8rem; color: #4b5563; margin-bottom: 0.15rem; }
        input, select { width: 100%; border-radius: 0.5rem; border: 1px solid #d1d5db; padding: 0.35rem 0.5rem; font-size: 0.9rem; background: #fff; }
        th { text-align: left; padding: 0.4rem 0.5rem; border-bottom: 1px solid #e5e7eb; background: #f9fafb; font-weight: 600; white-space: nowrap; }
        td { border-bottom: 1px solid #f3f4f6; }
        tr:nth-child(even) td { background: #fafafa; }
      `}</style>
    </div>
  );
}
