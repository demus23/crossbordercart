// components/Turnstile.tsx — Cloudflare Turnstile (free, privacy-friendly CAPTCHA).
// Renders nothing until NEXT_PUBLIC_TURNSTILE_SITE_KEY is set. Place it INSIDE a <form>:
// Turnstile adds a hidden "cf-turnstile-response" input that the form submits.
// appearance "interaction-only" keeps it invisible unless Cloudflare needs a click.
import { useEffect, useRef } from "react";

const SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY || "";
const SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string;
  reset: (id?: string) => void;
  remove: (id: string) => void;
};
const api = () => (typeof window !== "undefined" ? ((window as any).turnstile as TurnstileApi | undefined) : undefined);

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (api()) return Promise.resolve();
  if (loading) return loading;
  loading = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.defer = true;
    s.onload = () => resolve();
    s.onerror = () => {
      loading = null;
      reject(new Error("Turnstile failed to load"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** Call after a failed submit: each Turnstile token can only be used once. */
export function resetTurnstile() {
  try {
    api()?.reset();
  } catch {
    /* ignore */
  }
}

export default function Turnstile() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!SITE_KEY || !ref.current) return;
    let id: string | null = null;
    let cancelled = false;
    loadScript()
      .then(() => {
        const t = api();
        if (cancelled || !t || !ref.current) return;
        id = t.render(ref.current, { sitekey: SITE_KEY, appearance: "interaction-only" });
      })
      .catch(() => {
        /* network blocked — the server decides */
      });
    return () => {
      cancelled = true;
      if (id) api()?.remove(id);
    };
  }, []);

  if (!SITE_KEY) return null;
  return <div ref={ref} style={{ minHeight: 0 }} />;
}
