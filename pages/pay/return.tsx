// pages/pay/return.tsx — where Stripe sends the customer after paying (or cancelling).
// Public: customers paying from an email or WhatsApp link usually aren't logged in.
// (It used to redirect to /auth/signin, which doesn't exist → 404.)
// The payment itself is confirmed by the Stripe webhook, not by this page.
import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { useSession } from "next-auth/react";

const NAVY = "#0F2340";
const GOLD = "#C9A227";

export default function PayReturnPage() {
  const router = useRouter();
  const { data, status } = useSession();
  const inv = typeof router.query.inv === "string" ? router.query.inv.slice(0, 40) : "";
  const canceled = !!router.query.canceled;
  const role = (data?.user as any)?.role;
  const isAdmin = role === "admin" || role === "superadmin";

  const btn = (primary: boolean): React.CSSProperties => ({
    display: "inline-block",
    padding: "12px 20px",
    borderRadius: 10,
    fontWeight: 700,
    textDecoration: "none",
    background: primary ? GOLD : "#fff",
    color: primary ? "#fff" : NAVY,
    border: primary ? "none" : `1px solid #EAE3D2`,
  });

  return (
    <>
      <Head>
        <title>{canceled ? "Payment not completed" : "Payment received"} | Cross Border Cart</title>
        <meta name="robots" content="noindex" />
      </Head>
      <main style={{ minHeight: "100vh", background: "#FBF8F2", display: "grid", placeItems: "center", padding: 18, fontFamily: "Inter, Arial, sans-serif", color: "#1C2436" }}>
        <div style={{ width: "100%", maxWidth: 520 }}>
          <div style={{ background: NAVY, color: "#fff", borderRadius: "14px 14px 0 0", padding: "18px 22px", fontWeight: 800 }}>Cross Border Cart</div>
          <div style={{ background: "#fff", border: "1px solid #EAE3D2", borderTop: "none", borderRadius: "0 0 14px 14px", padding: "28px 22px", textAlign: "center" }}>
            {!router.isReady ? null : canceled ? (
              <>
                <div style={{ fontSize: 40, marginBottom: 8 }} aria-hidden>↩️</div>
                <h1 style={{ fontSize: 22, color: NAVY, margin: "0 0 10px" }}>Payment not completed</h1>
                <p style={{ color: "#68707F", lineHeight: 1.7, margin: "0 0 20px" }}>
                  No money was taken{inv ? ` for invoice ${inv}` : ""}. You can open the same payment link again from your email or WhatsApp, or message us if you need help.
                </p>
                <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                  <a style={btn(true)} href="https://wa.me/971525350353" target="_blank" rel="noreferrer">WhatsApp us</a>
                  <Link style={btn(false)} href="/">Home</Link>
                </div>
              </>
            ) : (
              <>
                <div style={{ fontSize: 40, marginBottom: 8 }} aria-hidden>✅</div>
                <h1 style={{ fontSize: 22, color: NAVY, margin: "0 0 10px" }}>Thank you — payment received</h1>
                <p style={{ color: "#68707F", lineHeight: 1.7, margin: "0 0 6px" }}>
                  {inv ? <>Invoice <strong style={{ color: NAVY }}>{inv}</strong> is paid. </> : null}
                  A confirmation email is on its way.
                </p>
                <p style={{ color: "#68707F", lineHeight: 1.7, margin: "0 0 20px" }}>
                  We&apos;ll email you when your shipment is on the way and when it&apos;s out for delivery.
                </p>
                <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap" }}>
                  <Link style={btn(true)} href="/track">Track a shipment</Link>
                  {isAdmin ? (
                    <Link style={btn(false)} href={`/admin/charges${inv ? `?inv=${encodeURIComponent(inv)}` : ""}`}>Back to admin</Link>
                  ) : status === "authenticated" ? (
                    <Link style={btn(false)} href="/dashboard">My account</Link>
                  ) : (
                    <Link style={btn(false)} href="/">Home</Link>
                  )}
                </div>
              </>
            )}
          </div>
          <p style={{ fontSize: 12, color: "#68707F", textAlign: "center", marginTop: 14 }}>Questions? WhatsApp +971 52 535 0353 or email support@crossbordercart.com</p>
        </div>
      </main>
    </>
  );
}
