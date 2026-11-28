// lib/couriers.ts — client-safe courier list. `key` is what Rate.carrier stores;
// `slug` is the AfterShip tracking slug (blank = no automatic tracking).
export const COURIERS: { key: string; name: string; slug: string }[] = [
  { key: "aramex", name: "Aramex", slug: "aramex" },
  { key: "dhl", name: "DHL", slug: "dhl" },
  { key: "ups", name: "UPS", slug: "ups" },
  { key: "fedex", name: "FedEx", slug: "fedex" },
  { key: "wasla", name: "Wasla", slug: "" },
];

/** "DHL Express" / "dhl" / "DHL" -> "dhl". Unknown couriers become a slug of their name. */
export function courierKey(input?: string | null): string {
  const v = String(input || "").trim().toLowerCase();
  if (!v) return "";
  for (const c of COURIERS) {
    if (v === c.key || v.startsWith(c.key + " ") || v.startsWith(c.key + "-")) return c.key;
  }
  return v.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

/** AfterShip-style tracking slug for a courier (blank when unknown). */
export function courierSlug(input?: string | null): string {
  const k = courierKey(input);
  return COURIERS.find((c) => c.key === k)?.slug || "";
}

export function courierName(key?: string | null): string {
  const k = courierKey(key);
  return COURIERS.find((c) => c.key === k)?.name || String(key || "");
}
