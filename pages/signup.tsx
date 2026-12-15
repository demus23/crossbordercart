// pages/signup.tsx
// Cross Border Cart · Design system v4
// Ivory / Navy / Brass Gold
// Flow: Signup → Check email → Verify → Login

import {
  useState,
  FormEvent,
} from "react";

import Head from "next/head";
import Link from "next/link";
import { useRouter } from "next/router";
import { trackEvent } from "@/lib/analytics";
import Turnstile, { resetTurnstile } from "@/components/Turnstile";

import { countries, popularCountries, countryCodeByName } from "@/utils/countries";
import { citiesFor, dialCode } from "@/lib/cities";
import { AnimatedLogo } from "@/components/AnimatedLogo";
import WorldRoutesCanvas from "@/components/WorldRoutesCanvas";

type Msg =
  | {
      type: "success" | "error";
      text: string;
    }
  | null;

const PASSWORD_RULE =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)[A-Za-z\d !"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~]{8,}$/;

/* ─────────────────────────────────────────
   PASSWORD STRENGTH
───────────────────────────────────────── */

function pwStrength(v: string) {
  if (!v) {
    return {
      score: 0,
      label: "",
      color: "",
    };
  }

  let score = 0;

  if (v.length >= 8) score++;
  if (/[A-Z]/.test(v)) score++;
  if (/[0-9]/.test(v)) score++;
  if (/[^A-Za-z0-9]/.test(v)) score++;

  return {
    score,
    label:
      ["", "Weak", "Fair", "Good", "Strong"][score] ?? "",
    color:
      [
        "",
        "#c0392b",
        "#B36B00",
        "#B36B00",
        "#A8841A",
      ][score] ?? "",
  };
}

/* Animated Dubai -> world routes background (was Africa-only). */
const MapCanvas = WorldRoutesCanvas;

/* ─────────────────────────────────────────
   MAIN PAGE
───────────────────────────────────────── */

export default function SignupPage() {
  const router =
    useRouter();

  const [form, setForm] =
    useState({
      firstName: "",
      lastName: "",
      email: "",
      password: "",
      confirmPassword: "",

      country: "",
      phone: "",

      addressLabel:
        "Home",

      address1: "",
      address2: "",
      city: "",
      state: "",
      postalCode: "",
    });

  const [
    loading,
    setLoading,
  ] =
    useState(false);

  const [
    msg,
    setMsg,
  ] =
    useState<Msg>(
      null
    );

  const [
    showPw,
    setShowPw,
  ] =
    useState(false);

  const pw =
    pwStrength(
      form.password
    );

  const barColor = (
    i: number
  ) =>
    i >
    pw.score
      ? "#EAE3D2"
      : pw.color;

  function onChange(
    e: React.ChangeEvent<
      | HTMLInputElement
      | HTMLSelectElement
    >
  ) {
    const { name, value } = e.target;

    setForm((current) => {
      const next = { ...current, [name]: value };

      if (name === "country") {
        // Prefill the phone dial code (e.g. +251) unless the user already typed a number.
        const prevDial = dialCode(countryCodeByName(current.country));
        const newDial = dialCode(countryCodeByName(value));
        const phone = current.phone.trim();
        if (newDial && (!phone || phone === prevDial)) next.phone = `${newDial} `;
      }

      return next;
    });

    if (msg) {
      setMsg(null);
    }
  }

  async function onSubmit(
    e: FormEvent
  ) {
    e.preventDefault();

    // Anti-spam fields that live outside React state (Turnstile token + honeypot).
    const fd = new FormData(e.currentTarget as HTMLFormElement);
    const turnstileToken = String(fd.get("cf-turnstile-response") || "");
    const company_website = String(fd.get("company_website") || "");

    setMsg(null);

    const normalizedEmail =
      form.email
        .trim()
        .toLowerCase();

    /*
      Only account essentials
      are mandatory.

      Delivery address can be
      added now or later.
    */

    const required = [
      form.firstName,
      form.lastName,
      normalizedEmail,
      form.password,
      form.confirmPassword,
      form.country,
    ];

    if (
      required.some(
        (v) =>
          !v.trim()
      )
    ) {
      setMsg({
        type: "error",

        text:
          "Please fill all required fields.",
      });

      return;
    }

    const EMAIL_RULE =
      /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    if (
      !EMAIL_RULE.test(
        normalizedEmail
      )
    ) {
      setMsg({
        type: "error",

        text:
          "Please enter a valid email address.",
      });

      return;
    }

    if (
      form.password !==
      form.confirmPassword
    ) {
      setMsg({
        type: "error",

        text:
          "Passwords do not match.",
      });

      return;
    }

    if (
      !PASSWORD_RULE.test(
        form.password
      )
    ) {
      setMsg({
        type: "error",

        text:
          "Password must be 8+ characters with uppercase, lowercase and a number.",
      });

      return;
    }

    setLoading(true);

    try {
      const payload = {
        ...form,

        firstName:
          form.firstName.trim(),

        lastName:
          form.lastName.trim(),

        email:
          normalizedEmail,

        phone:
          form.phone.trim(),

        addressLabel:
          form.addressLabel.trim() ||
          "Home",

        address1:
          form.address1.trim(),

        address2:
          form.address2.trim(),

        city:
          form.city.trim(),

        state:
          form.state.trim(),

        postalCode:
          form.postalCode.trim(),

        turnstileToken,
        company_website,
      };

      const res =
        await fetch(
          "/api/auth/signup",
          {
            method:
              "POST",

            headers: {
              "Content-Type":
                "application/json",
            },

            body:
              JSON.stringify(
                payload
              ),
          }
        );

      const data =
        await res
          .json()
          .catch(
            () => ({})
          );

      if (!res.ok) {
        resetTurnstile(); // tokens are single-use
        setMsg({
          type: "error",

          text:
            data.error ||
            "Signup failed. Please try again.",
        });

        return;
      }

      /*
        Account created.

        Do NOT log the user in.

        They must verify email.
      */

      trackEvent("sign_up", {
        method: "email",
        shipping_country: countryCodeByName(form.country) || "unknown",
      });

      // Keep the email out of the URL (GA4 records page URLs). check-email.tsx
      // reads it from sessionStorage instead.
      try {
        sessionStorage.setItem("cbc_verify_email", normalizedEmail);
      } catch {
        /* private mode etc. — check-email still works, just without the address shown */
      }

      await router.push("/check-email");
    } catch (
      error
    ) {
      console.error(
        "Signup error:",
        error
      );

      resetTurnstile();
      setMsg({
        type: "error",

        text:
          "Network error. Please try again.",
      });
    } finally {
      setLoading(
        false
      );
    }
  }

  return (
    <>
      <Head>
        <title>
          Create Account
          • CBC
        </title>

        <meta
          name="robots"
          content="noindex"
        />
      </Head>

      <main className="page">
        <MapCanvas />

        {/* LEFT */}

        <section className="left">
          <div className="brand">
            <AnimatedLogo />

            CBC
          </div>

          <div>
            <div className="htag">
              <span className="pd" />

              UAE Shipping
              Address
            </div>

            <h1>
              Shop UAE.
              <br />

              <span className="accent">
                Ship to
                your door.
              </span>
            </h1>

            <p className="hsub">
              Get your
              personal CBC
              Dubai address,
              consolidate
              eligible
              packages, and
              ship worldwide with
              tracking and
              transparent
              pricing.
            </p>

            <div className="feats">
              {[
                {
                  i: "📬",
                  t: "Your personal CBC UAE address",
                },

                {
                  i: "📦",
                  t: "Package dashboard with photo proof",
                },

                {
                  i: "✈️",
                  t: "International shipping from the UAE",
                },

                {
                  i: "📡",
                  t: "Tracking on every parcel",
                },
              ].map(
                (f) => (
                  <div
                    key={
                      f.t
                    }
                    className="feat"
                  >
                    <div className="fi">
                      {
                        f.i
                      }
                    </div>

                    {
                      f.t
                    }
                  </div>
                )
              )}
            </div>
          </div>

          <div className="lbot">
            <div className="ll">
              Why create
              a CBC
              account?
            </div>

            {[
              {
                i: "📬",
                t: "Personal CBC UAE address",
              },

              {
                i: "📦",
                t: "Package dashboard",
              },

              {
                i: "📷",
                t: "Package photos",
              },

              {
                i: "✈️",
                t: "Shipping options",
              },

              {
                i: "📡",
                t: "Shipment tracking",
              },
            ].map(
              (f) => (
                <div
                  key={
                    f.t
                  }
                  className="feat"
                >
                  <div className="fi">
                    {
                      f.i
                    }
                  </div>

                  {
                    f.t
                  }
                </div>
              )
            )}
          </div>
        </section>

        {/* RIGHT */}

        <section className="right">
          <div className="card">
            <div className="ch">
              <h2>
                Create your
                account
              </h2>

              <p>
                Use a real
                email address.
                You must
                verify it
                before your
                first login.
              </p>
            </div>

            {/* PROGRESS */}

            <div className="prog">
              <div className="pg">
                <div className="pc pa">
                  1
                </div>

                <span className="pla">
                  Account
                </span>

                <div className="pln plna" />
              </div>

              <div className="pg">
                <div className="pc pi">
                  2
                </div>

                <span className="pli">
                  Verify
                </span>
              </div>
            </div>

            <form
              onSubmit={
                onSubmit
              }
            >
              <div className="row">
                <label className="fld">
                  <span className="lbl">
                    First name{" "}

                    <span className="req">
                      *
                    </span>
                  </span>

                  <input
                    name="firstName"
                    value={
                      form.firstName
                    }
                    onChange={
                      onChange
                    }
                    placeholder="Amara"
                    autoComplete="given-name"
                    required
                  />
                </label>

                <label className="fld">
                  <span className="lbl">
                    Last name{" "}

                    <span className="req">
                      *
                    </span>
                  </span>

                  <input
                    name="lastName"
                    value={
                      form.lastName
                    }
                    onChange={
                      onChange
                    }
                    placeholder="Okafor"
                    autoComplete="family-name"
                    required
                  />
                </label>
              </div>

              <label className="fld">
                <span className="lbl">
                  Email
                  address{" "}

                  <span className="req">
                    *
                  </span>
                </span>

                <input
                  type="email"
                  name="email"
                  value={
                    form.email
                  }
                  onChange={
                    onChange
                  }
                  placeholder="you@example.com"
                  autoComplete="email"
                  required
                />

                <span className="hint">
                  We will
                  send your
                  verification
                  link here.
                </span>
              </label>

              <div className="row">
                <label className="fld">
                  <span className="lbl">
                    Password{" "}

                    <span className="req">
                      *
                    </span>
                  </span>

                  <div className="pw">
                    <input
                      type={
                        showPw
                          ? "text"
                          : "password"
                      }
                      name="password"
                      value={
                        form.password
                      }
                      onChange={
                        onChange
                      }
                      placeholder="8+ chars, Aa + number"
                      autoComplete="new-password"
                      required
                    />

                    <button
                      type="button"
                      className="pwb"
                      onClick={() =>
                        setShowPw(
                          (
                            v
                          ) =>
                            !v
                        )
                      }
                    >
                      {showPw
                        ? "Hide"
                        : "Show"}
                    </button>
                  </div>

                  {form.password && (
                    <div className="str">
                      <div className="sbars">
                        {[
                          1,
                          2,
                          3,
                          4,
                        ].map(
                          (
                            i
                          ) => (
                            <div
                              key={
                                i
                              }
                              className="sb"
                              style={{
                                background:
                                  barColor(
                                    i
                                  ),
                              }}
                            />
                          )
                        )}
                      </div>

                      <span
                        className="slb"
                        style={{
                          color:
                            pw.color,
                        }}
                      >
                        {
                          pw.label
                        }
                      </span>
                    </div>
                  )}
                </label>

                <label className="fld">
                  <span className="lbl">
                    Confirm
                    password{" "}

                    <span className="req">
                      *
                    </span>
                  </span>

                  <input
                    type={
                      showPw
                        ? "text"
                        : "password"
                    }
                    name="confirmPassword"
                    value={
                      form.confirmPassword
                    }
                    onChange={
                      onChange
                    }
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    required
                  />
                </label>
              </div>

              <div className="row">
                <label className="fld">
                  <span className="lbl">
                    Phone
                  </span>

                  <input
                    type="tel"
                    name="phone"
                    value={
                      form.phone
                    }
                    onChange={
                      onChange
                    }
                    placeholder="+971 50 123 4567"
                    autoComplete="tel"
                  />
                </label>

                <label className="fld">
                  <span className="lbl">
                    Ship-to
                    country{" "}

                    <span className="req">
                      *
                    </span>
                  </span>

                  <select
                    name="country"
                    value={
                      form.country
                    }
                    onChange={
                      onChange
                    }
                    required
                  >
                    <option value="">
                      Select
                      country…
                    </option>

                    <optgroup label="Popular">
                      {popularCountries.map((c) => (
                        <option key={`p-${c.code}`} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>

                    <optgroup label="All countries">
                      {countries.map((c) => (
                        <option key={c.code} value={c.name}>
                          {c.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </label>
              </div>

              {/* OPTIONAL DELIVERY ADDRESS — collapsed so signup stays short */}

              <details className="addrMore" style={{ margin: "6px 0 14px" }}>
              <summary
                style={{
                  cursor: "pointer",
                  fontWeight: 700,
                  fontSize: 14,
                  padding: "10px 0",
                  listStylePosition: "inside",
                }}
              >
                📍 Add a delivery address{" "}
                <span style={{ fontWeight: 500, opacity: 0.75 }}>(optional)</span>
              </summary>

              <p className="addressHelp">
                You can add
                this now or
                complete it
                later from
                your dashboard.
              </p>

              <div className="row">
                <label className="fld">
                  <span className="lbl">
                    Address
                    label
                  </span>

                  <input
                    name="addressLabel"
                    value={
                      form.addressLabel
                    }
                    onChange={
                      onChange
                    }
                    placeholder="Home, Office…"
                  />
                </label>

                <label className="fld">
                  <span className="lbl">
                    Address
                    line 1
                  </span>

                  <input
                    name="address1"
                    value={
                      form.address1
                    }
                    onChange={
                      onChange
                    }
                    placeholder="Street, building, area"
                    autoComplete="address-line1"
                  />
                </label>
              </div>

              <div className="row">
                <label className="fld">
                  <span className="lbl">
                    Address
                    line 2
                  </span>

                  <input
                    name="address2"
                    value={
                      form.address2
                    }
                    onChange={
                      onChange
                    }
                    placeholder="Apartment, suite, floor…"
                    autoComplete="address-line2"
                  />
                </label>

                <label className="fld">
                  <span className="lbl">
                    City
                  </span>

                  <input
                    name="city"
                    value={
                      form.city
                    }
                    onChange={
                      onChange
                    }
                    list="signup-city-options"
                    placeholder={
                      form.country
                        ? "Type or pick a city"
                        : "Choose a country first"
                    }
                    autoComplete="address-level2"
                  />
                  {/* Suggestions only — any town can be typed. */}
                  <datalist id="signup-city-options">
                    {citiesFor(countryCodeByName(form.country)).map((city) => (
                      <option key={city} value={city} />
                    ))}
                  </datalist>
                </label>
              </div>

              <div className="row">
                <label className="fld">
                  <span className="lbl">
                    State /
                    Province
                  </span>

                  <input
                    name="state"
                    value={
                      form.state
                    }
                    onChange={
                      onChange
                    }
                    autoComplete="address-level1"
                  />
                </label>

                <label className="fld">
                  <span className="lbl">
                    Postal
                    code
                  </span>

                  <input
                    name="postalCode"
                    value={
                      form.postalCode
                    }
                    onChange={
                      onChange
                    }
                    autoComplete="postal-code"
                  />
                </label>
              </div>
              </details>

              {/* Honeypot: hidden from people, bots fill it in. */}
              <input
                type="text"
                name="company_website"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                style={{ position: "absolute", left: "-10000px", width: 1, height: 1, opacity: 0 }}
              />

              <Turnstile />

              <button
                className="cta-primary"
                type="submit"
                disabled={
                  loading
                }
              >
                {loading
                  ? "Creating account…"
                  : "Create account →"}
              </button>

              {msg && (
                <div
                  className={`msg ${
                    msg.type ===
                    "error"
                      ? "msg-err"
                      : "msg-ok"
                  }`}
                  role="alert"
                >
                  {
                    msg.text
                  }
                </div>
              )}
            </form>

            <p className="lnk">
              Already have
              an account?{" "}

              <Link href="/login">
                Sign in →
              </Link>
            </p>
          </div>
        </section>
      </main>

      <style jsx>{`
        .page {
          min-height: 100vh;
          display: grid;
          grid-template-columns:
            0.85fr 1.15fr;
          background: linear-gradient(
            180deg,
            #fbf8f2 0%,
            #fff 100%
          );
          font-family:
            Inter,
            system-ui,
            sans-serif;
          color: #1c2436;
          position: relative;
        }

        .left {
          position: relative;
          z-index: 2;
          padding: 40px
            44px;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          border-right: 1px
            solid
            #eae3d2;
        }

        .brand {
          display: flex;
          align-items: center;
          gap: 11px;
          font-weight: 900;
          font-size: 17px;
          color: #0f2340;
        }

        .htag {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 5px
            13px;
          border-radius: 99px;
          background: #f3e7c9;
          border: 1px
            solid
            #c9a227;
          font-size: 11px;
          font-weight: 700;
          color: #a8841a;
          margin-bottom: 22px;
        }

        .pd {
          width: 6px;
          height: 6px;
          border-radius: 50%;
          background: #c9a227;
          display: inline-block;
          animation: pulse
            2s infinite;
        }

        @keyframes pulse {
          0%,
          100% {
            opacity: 1;
            transform: scale(
              1
            );
          }

          50% {
            opacity: 0.4;
            transform: scale(
              1.5
            );
          }
        }

        h1 {
          font-size: 38px;
          font-weight: 900;
          line-height: 1.07;
          letter-spacing: -1.5px;
          color: #0f2340;
          margin-bottom: 13px;
        }

        .accent {
          color: #a8841a;
          font-style: italic;
        }

        .hsub {
          font-size: 14px;
          color: #68707f;
          line-height: 1.75;
          max-width: 360px;
        }

        .feats {
          display: flex;
          flex-direction: column;
          gap: 9px;
          margin-top: 20px;
        }

        .feat {
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 13px;
          color: #1c2436;
          padding: 10px
            12px;
          background: #fff;
          border: 1px
            solid
            #eae3d2;
          border-radius: 11px;
          transition: all
            0.2s;
          box-shadow: 0
            2px 10px -4px
            rgba(
              15,
              35,
              64,
              0.08
            );
        }

        .feat:hover {
          border-color: #c9a227;
          transform: translateY(
            -1px
          );
        }

        .fi {
          width: 28px;
          height: 28px;
          border-radius: 9px;
          background: #f3e7c9;
          border: 1px
            solid
            #c9a227;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 14px;
          flex-shrink: 0;
        }

        .lbot {
          display: flex;
          flex-direction: column;
          gap: 9px;
        }

        .ll {
          font-size: 10px;
          font-weight: 700;
          color: #68707f;
          text-transform: uppercase;
          letter-spacing: 1.5px;
          display: flex;
          align-items: center;
          gap: 5px;
          margin-bottom: 2px;
        }

        .ll::before {
          content: "";
          width: 5px;
          height: 5px;
          border-radius: 50%;
          background: #c9a227;
          flex-shrink: 0;
          animation: pulse
            1.5s infinite;
        }

        .right {
          position: relative;
          z-index: 2;
          display: flex;
          align-items: flex-start;
          justify-content: center;
          padding: 28px
            32px;
          overflow-y: auto;
        }

        .card {
          width: 100%;
          max-width: 720px;
          background: #fff;
          border: 1px
            solid
            #eae3d2;
          border-radius: 24px;
          padding: 34px
            36px;
          box-shadow: 0
            24px 60px -24px
            rgba(
              15,
              35,
              64,
              0.3
            );
          position: relative;
          overflow: hidden;
        }

        .ch {
          margin-bottom: 22px;
        }

        .ch h2 {
          font-size: 24px;
          font-weight: 900;
          letter-spacing: -0.8px;
          color: #0f2340;
          margin-bottom: 5px;
        }

        .ch p {
          font-size: 12px;
          color: #68707f;
        }

        .prog {
          display: flex;
          align-items: center;
          margin-bottom: 22px;
        }

        .pg {
          display: flex;
          align-items: center;
          flex: 1;
        }

        .pg:last-child {
          flex: 0;
        }

        .pc {
          width: 24px;
          height: 24px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 10px;
          font-weight: 800;
          flex-shrink: 0;
        }

        .pa {
          background: #f3e7c9;
          border: 2px
            solid
            #c9a227;
          color: #a8841a;
        }

        .pi {
          background: #fbf8f2;
          border: 1px
            solid
            #eae3d2;
          color: #68707f;
        }

        .pla {
          font-size: 11px;
          font-weight: 700;
          margin-left: 6px;
          color: #0f2340;
        }

        .pli {
          font-size: 11px;
          font-weight: 700;
          margin-left: 6px;
          color: #68707f;
        }

        .pln {
          flex: 1;
          height: 1px;
          background: #eae3d2;
          margin: 0
            8px;
          min-width: 14px;
        }

        .plna {
          background: #c9a227;
        }

        form {
          display: grid;
          gap: 16px;
        }

        .row {
          display: grid;
          grid-template-columns:
            1fr 1fr;
          gap: 14px;
        }

        .fld {
          display: flex;
          flex-direction: column;
          gap: 7px;
        }

        .lbl {
          font-size: 13px;
          font-weight: 700;
          color: #1c2436;
          letter-spacing: 0.2px;
        }

        .req {
          color: #a8841a;
          font-size: 9px;
          margin-left: 2px;
        }

        .hint {
          font-size: 10px;
          color: #68707f;
        }

        input,
        select {
          width: 100%;
          padding: 15px
            18px;
          border: 1.5px
            solid
            #eae3d2;
          border-radius: 13px;
          font-size: 15px;
          color: #1c2436;
          background: #fbf8f2;
          outline: none;
          height: 52px;
          transition: all
            0.2s;
          font-family: inherit;
        }

        input::placeholder {
          color: #a3aab5;
          font-size: 14px;
        }

        input:focus,
        select:focus {
          border-color: #c9a227;
          box-shadow: 0
            0 0 3px
            rgba(
              201,
              162,
              39,
              0.14
            );
          background: #fff;
        }

        select option {
          background: #fff;
          color: #1c2436;
        }

        .pw {
          position: relative;
        }

        .pw input {
          padding-right: 80px;
        }

        .pwb {
          position: absolute;
          right: 9px;
          top: 50%;
          transform: translateY(
            -50%
          );
          height: 32px;
          border: 1px
            solid
            #eae3d2;
          border-radius: 9px;
          background: #fff;
          color: #68707f;
          font-weight: 700;
          font-size: 11px;
          cursor: pointer;
          padding: 0
            11px;
          font-family: inherit;
          transition: all
            0.2s;
        }

        .pwb:hover {
          background: #f3e7c9;
          color: #a8841a;
          border-color: #c9a227;
        }

        .str {
          display: flex;
          align-items: center;
          gap: 7px;
          margin-top: 4px;
        }

        .sbars {
          display: flex;
          gap: 3px;
          flex: 1;
        }

        .sb {
          flex: 1;
          height: 3px;
          border-radius: 99px;
          transition: all
            0.3s;
        }

        .slb {
          font-size: 10px;
          font-weight: 700;
          min-width: 32px;
        }

        .sdiv {
          display: flex;
          align-items: center;
          gap: 10px;
          margin: 8px 0
            0;
        }

        .dl {
          flex: 1;
          height: 1px;
          background: #eae3d2;
        }

        .dlb {
          font-size: 11px;
          font-weight: 800;
          color: #a8841a;
          white-space: nowrap;
        }

        .dlb span {
          color: #68707f;
          font-weight: 600;
        }

        .addressHelp {
          margin: -8px
            0 0;
          text-align: center;
          font-size: 10px;
          color: #68707f;
        }

        .cta-primary {
          height: 52px;
          border: none;
          border-radius: 14px;
          background: linear-gradient(
            155deg,
            #c9a227,
            #a8841a
          );
          color: #fff;
          font-weight: 800;
          font-size: 16px;
          cursor: pointer;
          width: 100%;
          font-family: inherit;
          box-shadow: 0
            12px 28px -10px
            rgba(
              169,
              132,
              26,
              0.5
            );
          transition: all
            0.2s;
          margin-top: 4px;
          letter-spacing: 0.2px;
        }

        .cta-primary:hover:not(
            :disabled
          ) {
          transform: translateY(
            -2px
          );
          box-shadow: 0
            16px 34px -10px
            rgba(
              169,
              132,
              26,
              0.6
            );
        }

        .cta-primary:disabled {
          opacity: 0.55;
          cursor: not-allowed;
          transform: none;
        }

        .msg {
          padding: 12px
            15px;
          border-radius: 12px;
          font-size: 13px;
          font-weight: 700;
          margin-top: 2px;
        }

        .msg-err {
          background: #fdecec;
          color: #c0392b;
          border: 1px
            solid
            #f5c6c6;
        }

        .msg-ok {
          background: #f3e7c9;
          color: #a8841a;
          border: 1px
            solid
            #c9a227;
        }

        .lnk {
          text-align: center;
          color: #68707f;
          font-size: 13px;
          margin-top: 18px;
        }

        .lnk
          :global(a) {
          color: #a8841a;
          font-weight: 800;
          text-decoration: none;
        }

        .lnk
          :global(a:hover) {
          text-decoration: underline;
        }

        @media (
          max-width: 900px
        ) {
          .page {
            grid-template-columns: 1fr;
          }

          .left {
            display: none;
          }

          .right {
            padding: 16px;
            align-items: flex-start;
          }

          .card {
            padding: 22px;
            border-radius: 20px;
            max-width: 100%;
          }

          .row {
            grid-template-columns: 1fr;
          }
        }

        @media (
          prefers-reduced-motion:
            reduce
        ) {
          *,
          *::before,
          *::after {
            animation: none !important;
            transition: none !important;
          }
        }
      `}</style>
    </>
  );
}