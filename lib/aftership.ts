// lib/aftership.ts — register a courier tracking number with AfterShip so the shipment's
// status updates itself (AfterShip then calls /api/webhooks/aftership on every scan).
//
// Needs AFTERSHIP_API_KEY in Vercel (AfterShip → Settings → API keys).
// The webhook side needs AFTERSHIP_WEBHOOK_SECRET and the webhook URL set in AfterShip
// (Settings → Notifications → Webhooks → https://crossbordercart.com/api/webhooks/aftership).
// Never throws.
const API = "https://api.aftership.com/tracking/2026-07/trackings";

export const afterShipConfigured = () => !!process.env.AFTERSHIP_API_KEY;

export async function registerAfterShipTracking(opts: {
  trackingNumber: string;
  slug?: string | null;
  shipmentId?: string;
  title?: string;
}): Promise<{ registered: boolean; already?: boolean; error?: string }> {
  const key = process.env.AFTERSHIP_API_KEY;
  if (!key) return { registered: false, error: "AFTERSHIP_API_KEY not set" };
  const tn = String(opts.trackingNumber || "").trim();
  if (!tn || /^CBC-/i.test(tn)) return { registered: false, error: "no courier tracking number" };

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6000);
  try {
    const r = await fetch(API, {
      method: "POST",
      headers: { "as-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        tracking_number: tn,
        ...(opts.slug ? { slug: opts.slug } : {}),
        ...(opts.title ? { title: opts.title.slice(0, 200) } : {}),
        ...(opts.shipmentId ? { order_id: opts.shipmentId } : {}),
      }),
      signal: ctrl.signal,
    });
    const body: any = await r.json().catch(() => ({}));
    if (r.ok) return { registered: true };
    // 4003 = AfterShip already tracks this number: fine.
    if (body?.meta?.code === 4003 || /already exist/i.test(String(body?.meta?.message || ""))) return { registered: true, already: true };
    const msg = `AfterShip ${r.status}${body?.meta?.message ? `: ${body.meta.message}` : ""}`;
    console.warn("[aftership] register failed", tn, msg);
    return { registered: false, error: msg };
  } catch (e: any) {
    return { registered: false, error: e?.name === "AbortError" ? "AfterShip timeout" : "AfterShip unreachable" };
  } finally {
    clearTimeout(timer);
  }
}
