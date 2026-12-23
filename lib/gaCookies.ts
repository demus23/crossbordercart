// lib/gaCookies.ts — read the visitor's Google Analytics ids from their cookies when they
// start a checkout, so the Stripe webhook can credit the purchase to the right traffic
// source (ChatGPT, Google, TikTok…). Only use on requests the CUSTOMER makes — never on
// admin-created links, or the sale would be credited to the admin's own visit.
import type { NextApiRequest } from "next";

const MEASUREMENT_ID = process.env.NEXT_PUBLIC_GA_ID || "G-3H0471HBRN";

/** Returns Stripe-metadata-ready { ga_client_id, ga_session_id } (only the ones found). */
export function gaIdsFromRequest(req: Pick<NextApiRequest, "headers" | "cookies">): Record<string, string> {
  const out: Record<string, string> = {};
  const cookies = req.cookies || {};
  // Respect the visitor's privacy choice: Global Privacy Control, or a future consent banner.
  if (req.headers?.["sec-gpc"] === "1" || cookies.cbc_consent === "denied") return out;

  // _ga = "GA1.1.123456789.1700000000" -> client id "123456789.1700000000"
  const ga = String(cookies._ga || "");
  const parts = ga.split(".");
  if (parts.length >= 4) {
    const id = parts.slice(-2).join(".");
    if (/^\d+\.\d+$/.test(id)) out.ga_client_id = id;
  }

  // _ga_<ID> = "GS1.1.1734000000.5.1..." (old) or "GS2.1.s1734000000$o5$g1..." (new)
  const sess = String(cookies[`_ga_${MEASUREMENT_ID.replace(/^G-/, "")}`] || "");
  const m = /^GS\d\.\d\.s?(\d{9,})/.exec(sess);
  if (m) out.ga_session_id = m[1];

  return out;
}
