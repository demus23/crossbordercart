// lib/whatsappRef.ts — the short reference added to WhatsApp messages from the website.
export const WHATSAPP_REF_RE = /^CBC-[A-HJ-NP-Z2-9]{5}$/;

/** Accepts "cbc-k7q3p", "K7Q3P", " CBC-K7Q3P " → "CBC-K7Q3P" (or null). */
export function normaliseWhatsAppRef(v: unknown): string | null {
  const s = String(v || "").trim().toUpperCase().replace(/\s+/g, "");
  const withPrefix = /^CBC-?/.test(s) ? s.replace(/^CBC-?/, "CBC-") : `CBC-${s}`;
  return WHATSAPP_REF_RE.test(withPrefix) ? withPrefix : null;
}
