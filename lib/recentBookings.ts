// lib/recentBookings.ts — "Recently booked with CBC": REAL, delivered CBC shipments,
// shown anonymously as social proof. Only country, charged weight, price paid, month,
// service and status. Never names, cities, addresses, phone numbers or tracking numbers.
//
// How to add one: copy a line, use the charged weight DHL billed (the higher of actual and
// volumetric), the AED the customer actually paid, and the month it shipped.
// Only add shipments that were really booked, paid and shipped. Remove any customer who
// asks not to be included.
export interface RecentBooking {
  code: string; // ISO-2 destination
  country: string;
  slug?: string; // /ship-to/<slug> page, if there is one
  kg: number; // charged weight
  priceAED: number; // what the customer paid
  month: string; // e.g. "Dec 2026" — month only, never the exact date
  service: string;
  status: "Delivered" | "Booked";
  note?: string; // e.g. "document"
}

// Source: DHL Express shipments export, 26 Dec 2026 (all delivered). Newest first.
export const RECENT_BOOKINGS: RecentBooking[] = [
  { code: "US", country: "United States", slug: "united-states", kg: 1, priceAED: 116, month: "Dec 2026", service: "DHL Express", status: "Delivered" },
  { code: "EG", country: "Egypt", slug: "egypt", kg: 4.5, priceAED: 244, month: "Dec 2026", service: "DHL Express", status: "Delivered" },
  { code: "CH", country: "Switzerland", slug: "switzerland", kg: 0.5, priceAED: 112, month: "Dec 2026", service: "DHL Express", status: "Delivered" },
  { code: "CH", country: "Switzerland", slug: "switzerland", kg: 0.5, priceAED: 101, month: "Dec 2026", service: "DHL Express", status: "Delivered" },
  { code: "ET", country: "Ethiopia", slug: "ethiopia", kg: 0.5, priceAED: 143, month: "Nov 2026", service: "DHL Express", status: "Delivered", note: "document, duties paid" },
  { code: "JP", country: "Japan", slug: "japan", kg: 2.5, priceAED: 193, month: "Nov 2026", service: "DHL Express", status: "Delivered" },
  { code: "US", country: "United States", slug: "united-states", kg: 1, priceAED: 172, month: "Nov 2026", service: "DHL Express", status: "Delivered" },
];

/** The homepage strip only appears once there are enough real bookings to be convincing. */
export const MIN_FOR_HOMEPAGE = 5;

/**
 * Re-order so the same country never appears twice in a row — including last → first,
 * because the strip loops. Keeps newest-first as far as possible.
 */
export function spreadByCountry(list: RecentBooking[]): RecentBooking[] {
  const left = [...list];
  const out: RecentBooking[] = [];
  const remaining = (code: string) => left.filter((x) => x.code === code).length;
  // Greedy: never repeat the previous country; prefer the country with most cards left
  // (so it can still be spread out), then the newest booking.
  while (left.length) {
    const prev = out[out.length - 1]?.code;
    let best = -1;
    for (let i = 0; i < left.length; i++) {
      if (left[i].code === prev) continue;
      if (best < 0 || remaining(left[i].code) > remaining(left[best].code)) best = i;
    }
    out.push(left.splice(best < 0 ? 0 : best, 1)[0]); // best < 0: only one country left
  }
  // The strip loops, so the last card also touches the first: move it if they match.
  const n = out.length;
  if (n > 2 && out[n - 1].code === out[0].code) {
    const x = out[n - 1];
    for (let k = 1; k < n - 1; k++) {
      if (out[k - 1].code !== x.code && out[k].code !== x.code) {
        out.splice(n - 1, 1);
        out.splice(k, 0, x);
        break;
      }
    }
  }
  return out;
}

export function recentBookings(opts: { code?: string; limit?: number } = {}): RecentBooking[] {
  const list = opts.code ? RECENT_BOOKINGS.filter((b) => b.code === opts.code!.toUpperCase()) : RECENT_BOOKINGS;
  const limited = list.slice(0, opts.limit ?? 10);
  return opts.code ? limited : spreadByCountry(limited);
}
