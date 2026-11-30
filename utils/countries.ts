// utils/countries.ts — every country for signup / request-item pickers.
// Same { code, name } shape as before; the form still stores the country NAME.
// Source list lives in lib/countries.ts (fixed names, identical on server and client).
import { COUNTRIES } from "@/lib/countries";

export const countries: { code: string; name: string }[] = COUNTRIES.map(([code, name]) => ({ code, name }));

/** Shown first in dropdowns — CBC's main markets and diaspora countries. */
export const POPULAR_COUNTRY_CODES = [
  "ET", "ER", "KE", "NG", "UG", "GH", "TZ", "SO", "RW", "SS", "SD", "DJ",
  "AE", "SA", "QA", "GB", "US", "CA", "DE", "SE", "NL", "IT",
];

export const popularCountries = POPULAR_COUNTRY_CODES
  .map((c) => countries.find((x) => x.code === c))
  .filter(Boolean) as { code: string; name: string }[];

export function countryCodeByName(name?: string | null): string {
  const n = String(name || "").trim().toLowerCase();
  return countries.find((c) => c.name.toLowerCase() === n || c.code.toLowerCase() === n)?.code || "";
}
