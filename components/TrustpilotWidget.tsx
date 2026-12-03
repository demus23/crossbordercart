// components/TrustpilotWidget.tsx — Trustpilot TrustBox.
// Renders nothing until NEXT_PUBLIC_TRUSTPILOT_BUSINESS_UNIT_ID is set, so the site never
// shows placeholder stars. On the FREE plan only "reviewCollector" displays; microCombo and
// microStar need Trustpilot Plus (switch the variants in index.tsx / SiteFooter.tsx if you upgrade).
// If Trustpilot's snippet shows a different data-template-id, update it here.
import Script from "next/script";
import { useEffect, useRef } from "react";

const BUSINESS_UNIT_ID = process.env.NEXT_PUBLIC_TRUSTPILOT_BUSINESS_UNIT_ID || "";
const DOMAIN = process.env.NEXT_PUBLIC_TRUSTPILOT_DOMAIN || "crossbordercart.com";

const TEMPLATES = {
  microCombo: { id: "5419b6ffb0d04a076446a9af", height: "20px" },
  microStar: { id: "5419b732fbfb950b10de65e5", height: "24px" },
  reviewCollector: { id: "56278e9abfbbba0bdcd568bc", height: "52px" },
} as const;

declare global {
  interface Window {
    Trustpilot?: { loadFromElement: (el: HTMLElement, force?: boolean) => void };
  }
}

export default function TrustpilotWidget({
  variant = "microCombo",
  theme = "light",
  style,
}: {
  variant?: keyof typeof TEMPLATES;
  theme?: "light" | "dark";
  style?: React.CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);

  // Next.js client-side navigation doesn't re-run the bootstrap script, so load explicitly.
  useEffect(() => {
    if (ref.current && window.Trustpilot) window.Trustpilot.loadFromElement(ref.current, true);
  }, []);

  if (!BUSINESS_UNIT_ID) return null;

  const t = TEMPLATES[variant];

  return (
    <>
      <Script
        src="https://widget.trustpilot.com/bootstrap/v5/tp.widget.bootstrap.min.js"
        strategy="lazyOnload"
        onLoad={() => {
          if (ref.current && window.Trustpilot) window.Trustpilot.loadFromElement(ref.current, true);
        }}
      />
      <div
        ref={ref}
        className="trustpilot-widget"
        data-locale="en-US"
        data-template-id={t.id}
        data-businessunit-id={BUSINESS_UNIT_ID}
        data-style-height={t.height}
        data-style-width="100%"
        data-theme={theme}
        style={style}
      >
        <a href={`https://www.trustpilot.com/review/${DOMAIN}`} target="_blank" rel="noopener noreferrer">
          Trustpilot
        </a>
      </div>
    </>
  );
}
