// lib/security.ts — anti-spam helpers shared by signup and the sourcing form.
//  • canonicalEmail / sameMailboxRegex: treat name+tag@ (and Gmail dots) as one mailbox
//  • rate limiting by IP, stored in MongoDB so it works across Vercel instances
//  • honeypot check
//  • Cloudflare Turnstile verification (skipped while TURNSTILE_SECRET_KEY is unset)
import type { NextApiRequest } from "next";
import crypto from "crypto";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";

/* ───────── Email ───────── */

const GMAIL_DOMAINS = new Set(["gmail.com", "googlemail.com"]);

/** "Jo.Hn+shop@GoogleMail.com" -> "john@gmail.com"; "amina+1@yahoo.com" -> "amina@yahoo.com" */
export function canonicalEmail(email: string): string {
  const [rawLocal = "", rawDomain = ""] = email.trim().toLowerCase().split("@");
  let local = rawLocal.split("+")[0];
  let domain = rawDomain;
  if (GMAIL_DOMAINS.has(domain)) {
    domain = "gmail.com";
    local = local.replace(/\./g, "");
  }
  return `${local}@${domain}`;
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Regex matching every stored address that is the same mailbox as `email`. */
export function sameMailboxRegex(email: string): RegExp {
  const canon = canonicalEmail(email);
  const [local, domain] = canon.split("@");
  if (domain === "gmail.com") {
    const dotted = local.split("").map(esc).join("\\.?");
    return new RegExp(`^${dotted}(\\+[^@]*)?@(gmail\\.com|googlemail\\.com)$`, "i");
  }
  return new RegExp(`^${esc(local)}(\\+[^@]*)?@${esc(domain)}$`, "i");
}

/* ───────── Request helpers ───────── */

export function clientIp(req: NextApiRequest): string {
  const xff = req.headers["x-forwarded-for"];
  const first = (Array.isArray(xff) ? xff[0] : xff || "").split(",")[0].trim();
  const real = req.headers["x-real-ip"];
  return first || (Array.isArray(real) ? real[0] : real) || req.socket?.remoteAddress || "unknown";
}

/** Name of the hidden field real visitors never fill in. */
export const HONEYPOT_FIELD = "company_website";

export function honeypotFilled(value: unknown): boolean {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" && v.trim().length > 0;
}

/* ───────── Rate limiting ───────── */

const RateHitSchema = new mongoose.Schema({
  key: { type: String, index: true },
  createdAt: { type: Date, default: Date.now, expires: 60 * 60 }, // auto-deleted after 1h
});
const RateHit =
  (mongoose.models.RateHit as mongoose.Model<any>) || mongoose.model("RateHit", RateHitSchema);

// Fallback if MongoDB is unreachable (per-instance only, better than nothing).
const memHits = new Map<string, number[]>();

const hashKey = (scope: string, ip: string) =>
  `${scope}:${crypto.createHash("sha256").update(ip).digest("hex").slice(0, 32)}`; // no raw IPs stored

/**
 * Returns true if this IP has already used `limit` hits for `scope` in the window.
 * Call recordHit() separately for the actions you want to count.
 */
export async function isRateLimited(scope: string, ip: string, limit: number, windowMs: number) {
  const key = hashKey(scope, ip);
  try {
    await dbConnect();
    const n = await RateHit.countDocuments({ key, createdAt: { $gte: new Date(Date.now() - windowMs) } });
    return n >= limit;
  } catch {
    const now = Date.now();
    const recent = (memHits.get(key) || []).filter((t) => now - t < windowMs);
    memHits.set(key, recent);
    return recent.length >= limit;
  }
}

export async function recordHit(scope: string, ip: string) {
  const key = hashKey(scope, ip);
  try {
    await dbConnect();
    await RateHit.create({ key });
  } catch {
    memHits.set(key, [...(memHits.get(key) || []), Date.now()]);
  }
}

/* ───────── Cloudflare Turnstile ───────── */

/** true = human (or Turnstile not configured yet). */
export async function verifyTurnstile(token: unknown, ip?: string): Promise<boolean> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) return true; // not set up yet — don't block real customers
  const t = Array.isArray(token) ? token[0] : token;
  if (typeof t !== "string" || !t) return false;
  try {
    const body = new URLSearchParams({ secret, response: t });
    if (ip && ip !== "unknown") body.set("remoteip", ip);
    const r = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body,
    });
    const d = (await r.json()) as { success?: boolean };
    return !!d.success;
  } catch {
    return false;
  }
}

/* ───────── Sourcing form validation (shared by page + API) ───────── */

export function isEmailOrPhone(contact: string): boolean {
  const c = contact.trim();
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(c)) return true;
  const digits = c.replace(/[\s\-().]/g, "");
  return /^\+?\d{7,15}$/.test(digits);
}
