// lib/rateLookup.ts — the ONLY place automatic rates are looked up.
// Rule: an automatic price is only valid for the exact (country, courier) pair.
// Choosing DHL for a country that only has an Aramex rate returns null -> manual pricing.
import { Rate, IRate } from "@/lib/models/Rate";
import { calculateShippingPrice } from "@/lib/pricing";

export { COURIERS, courierKey, courierSlug, courierName } from "@/lib/couriers";
import { courierKey } from "@/lib/couriers";

// One-time per process: legacy rates (no carrier) -> "aramex", and swap the old
// unique {countryCode} index for {countryCode, carrier}.
let migrated: Promise<void> | null = null;
export function ensureRateSchema() {
  if (!migrated) {
    migrated = (async () => {
      try {
        await Rate.updateMany(
          { $or: [{ carrier: { $exists: false } }, { carrier: null }, { carrier: "" }] },
          { $set: { carrier: "aramex" } }
        );
        await Rate.syncIndexes();
      } catch (e) {
        console.error("[rates] migration failed", e);
        migrated = null; // retry on next call
      }
    })();
  }
  return migrated;
}

function price(rate: IRate, weightKg: number) {
  return calculateShippingPrice({
    weightKg,
    pricePerKg: rate.pricePerKg,
    fuelPercent: rate.fuelPercent,
    profitPercent: rate.profitPercent,
    stripePercent: rate.stripePercent,
  });
}

/** Strict: active rate for this country AND this courier, or null. Used for shipment creation. */
export async function findCourierRate(countryCode: string, courier: string) {
  await ensureRateSchema();
  const code = String(countryCode || "").toUpperCase();
  const key = courierKey(courier);
  if (!code || !key) return null;
  return (await Rate.findOne({ countryCode: code, carrier: key, active: true }).lean()) as IRate | null;
}

export async function priceForCourier(countryCode: string, courier: string, weightKg: number) {
  const rate = await findCourierRate(countryCode, courier);
  if (!rate) return null;
  return { rate, breakdown: price(rate, weightKg) };
}

/** Any courier: cheapest active rate for the country. Used only for public estimates. */
export async function cheapestRate(countryCode: string, weightKg: number) {
  await ensureRateSchema();
  const code = String(countryCode || "").toUpperCase();
  if (!code) return null;
  const rates = (await Rate.find({ countryCode: code, active: true }).lean()) as IRate[];
  if (!rates.length) return null;
  const priced = rates.map((rate) => ({ rate, breakdown: price(rate, weightKg) }));
  priced.sort((a, b) => a.breakdown.total - b.breakdown.total);
  return priced[0];
}

/** Couriers that have an active automatic rate for a country (admin UI hint). */
export async function couriersWithRates(countryCode: string) {
  await ensureRateSchema();
  const code = String(countryCode || "").toUpperCase();
  const rates = (await Rate.find({ countryCode: code, active: true }).select("carrier").lean()) as any[];
  return rates.map((r) => String(r.carrier));
}
