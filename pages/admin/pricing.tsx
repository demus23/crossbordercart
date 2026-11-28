// pages/admin/pricing.tsx — automatic rates per (country, courier) + default handling fee.
import { useEffect, useState } from "react";
import { COURIERS, courierName } from "@/lib/couriers";
import { countryName, countryOptions } from "@/lib/countries";

type Rate = {
  _id: string;
  country: string;
  countryCode: string;
  carrier: string;
  pricePerKg: number;
  fuelPercent: number;
  profitPercent: number;
  stripePercent: number;
  active: boolean;
};

const EMPTY = {
  countryCode: "",
  carrier: "aramex",
  pricePerKg: 0,
  fuelPercent: 10,
  profitPercent: 20,
  stripePercent: 3,
  active: true,
};

const COUNTRY_OPTIONS = countryOptions();

export default function AdminPricingPage() {
  const [rates, setRates] = useState<Rate[]>([]);
  const [form, setForm] = useState({ ...EMPTY });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const [fee, setFee] = useState("0");
  const [feeMsg, setFeeMsg] = useState<string | null>(null);

  async function loadRates() {
    const res = await fetch("/api/admin/rates");
    const data = await res.json();
    setRates(data.rates || []);
  }

  useEffect(() => {
    loadRates();
    fetch("/api/admin/shipping-defaults")
      .then((r) => r.json())
      .then((d) => d.ok && setFee(String(d.defaultHandlingFeeAED ?? 0)))
      .catch(() => {});
  }, []);

  async function saveRate(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    const res = await fetch("/api/admin/rates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, country: countryName(form.countryCode) }),
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      setMsg({ ok: false, text: data.error || "Failed to save rate" });
      return;
    }
    setMsg({ ok: true, text: `Saved ${courierName(form.carrier)} rate for ${countryName(form.countryCode)}.` });
    setForm({ ...EMPTY });
    loadRates();
  }

  async function removeRate(r: Rate) {
    if (!confirm(`Delete the ${courierName(r.carrier)} rate for ${r.country}?`)) return;
    await fetch(`/api/admin/rates?id=${r._id}`, { method: "DELETE" });
    loadRates();
  }

  async function saveFee(e: React.FormEvent) {
    e.preventDefault();
    setFeeMsg(null);
    const res = await fetch("/api/admin/shipping-defaults", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defaultHandlingFeeAED: Number(fee) }),
    });
    const data = await res.json();
    setFeeMsg(res.ok && data.ok ? "Saved ✓" : data.error || "Failed to save");
  }

  const edit = (r: Rate) =>
    setForm({
      countryCode: r.countryCode,
      carrier: r.carrier || "aramex",
      pricePerKg: r.pricePerKg,
      fuelPercent: r.fuelPercent,
      profitPercent: r.profitPercent,
      stripePercent: r.stripePercent,
      active: r.active,
    });

  const box: React.CSSProperties = { border: "1px solid #ddd", padding: 16, borderRadius: 12, marginBottom: 24 };
  const lbl: React.CSSProperties = { display: "block", fontSize: 12, fontWeight: 600, color: "#555", marginBottom: 4 };

  return (
    <div style={{ maxWidth: 1000, margin: "0 auto", padding: "2rem" }}>
      <h1>Shipping Pricing</h1>
      <p style={{ color: "#666" }}>
        Automatic rates apply only to the exact <strong>country + courier</strong> pair. A shipment sent with a courier that has
        no rate for that country must be priced manually.
      </p>

      <form onSubmit={saveFee} style={{ ...box, display: "flex", gap: 12, alignItems: "flex-end", flexWrap: "wrap" }}>
        <div>
          <label style={lbl}>Default CBC handling fee (AED)</label>
          <input type="number" min="0" step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} />
        </div>
        <button type="submit">Save default</button>
        <span style={{ color: "#666", fontSize: 13 }}>
          Pre-filled on new shipments and quotes. Can still be changed per shipment. {feeMsg}
        </span>
      </form>

      <form
        onSubmit={saveRate}
        style={{ ...box, display: "grid", gap: 12, gridTemplateColumns: "repeat(4, minmax(0, 1fr))" }}
      >
        <div>
          <label style={lbl}>Country</label>
          <select required value={form.countryCode} onChange={(e) => setForm({ ...form, countryCode: e.target.value })}>
            <option value="">Choose…</option>
            {COUNTRY_OPTIONS.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>Courier</label>
          <select value={form.carrier} onChange={(e) => setForm({ ...form, carrier: e.target.value })}>
            {COURIERS.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label style={lbl}>Price per kg (AED)</label>
          <input type="number" min="0" step="0.01" required value={form.pricePerKg || ""} onChange={(e) => setForm({ ...form, pricePerKg: Number(e.target.value || 0) })} />
        </div>
        <div>
          <label style={lbl}>Fuel %</label>
          <input type="number" min="0" step="0.1" value={form.fuelPercent} onChange={(e) => setForm({ ...form, fuelPercent: Number(e.target.value || 0) })} />
        </div>
        <div>
          <label style={lbl}>Profit %</label>
          <input type="number" min="0" step="0.1" value={form.profitPercent} onChange={(e) => setForm({ ...form, profitPercent: Number(e.target.value || 0) })} />
        </div>
        <div>
          <label style={lbl}>Stripe %</label>
          <input type="number" min="0" step="0.1" value={form.stripePercent} onChange={(e) => setForm({ ...form, stripePercent: Number(e.target.value || 0) })} />
        </div>
        <label style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <input type="checkbox" checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} />
          Active
        </label>
        <button type="submit">Save rate</button>
        {msg && <div style={{ gridColumn: "1 / -1", color: msg.ok ? "#166534" : "#b91c1c" }}>{msg.text}</div>}
      </form>

      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr style={{ textAlign: "left" }}>
            <th>Country</th>
            <th>Courier</th>
            <th>Price/kg</th>
            <th>Fuel</th>
            <th>Profit</th>
            <th>Stripe</th>
            <th>Status</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {rates.map((r) => (
            <tr key={r._id} style={{ borderTop: "1px solid #eee" }}>
              <td>{r.country} ({r.countryCode})</td>
              <td><strong>{courierName(r.carrier || "aramex")}</strong></td>
              <td>{r.pricePerKg} AED</td>
              <td>{r.fuelPercent}%</td>
              <td>{r.profitPercent}%</td>
              <td>{r.stripePercent}%</td>
              <td>{r.active ? "Active" : "Inactive"}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                <button type="button" onClick={() => edit(r)}>Edit</button>{" "}
                <button type="button" onClick={() => removeRate(r)}>Delete</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
