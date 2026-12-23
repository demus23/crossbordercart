// pages/admin/insights.tsx — CBC Business Dashboard: revenue, profit per shipment, quote
// conversion, repeat customers, Buy For Me and B2B — all from real records, by month.
// Enter the courier's extra charges and packaging per shipment so profit is real.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import type { GetServerSideProps } from "next";
import { getSession } from "next-auth/react";
import { Alert, Badge, Button, Card, Col, Form, Row, Spinner, Table } from "react-bootstrap";
import AdminLayout from "@/components/AdminLayout";

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const session: any = await getSession(ctx);
  const role = session?.user?.role;
  if (!session) return { redirect: { destination: "/login?callbackUrl=/admin/insights", permanent: false } };
  if (role !== "admin" && role !== "superadmin") return { redirect: { destination: "/dashboard", permanent: false } };
  return { props: {} };
};

type Row = {
  _id: string; trackingNumber: string; country: string; city: string; carrier: string; paidAt: string;
  priceAED: number; courierCostAED: number | null; courierAdjustmentAED: number | null; packagingCostAED: number | null;
  costNote: string; profitAED: number | null; marginPct: number | null;
};
type Data = {
  month: string;
  unmatchedPayments?: { count: number; totals: { currency: string; amount: number }[] };
  kpis: {
    revenueAED: number; grossProfitAED: number; marginPct: number | null; paidShipments: number;
    avgProfitPerShipmentAED: number | null; shipmentsMissingCost: number; payingCustomers: number; repeatCustomers: number;
    signups: number; quoteRequests: number; quotesSent: number; quotesPaid: number; quoteConversionPct: number | null;
    lostReasons: { reason: string; n: number }[]; buyForMeRequests: number; buyForMePaid: number; buyForMeFeesAED: number;
    businessEnquiries: number; wonB2BMonthlyAED: number;
  };
  topDestinations: { country: string; revenueAED: number; profitAED: number; count: number }[];
  byChannel?: { channel: string; revenueAED: number; orders: number; customers: number }[];
  shipments: Row[];
};

const aed = (n?: number | null) => (n == null ? "—" : `AED ${Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 })}`);
const pct = (n?: number | null) => (n == null ? "—" : `${n}%`);
const thisMonth = () => {
  const d = new Date(Date.now() + 4 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: "danger" | "success" }) {
  return (
    <Col xs={6} md={4} lg={3}>
      <Card className="shadow-sm h-100">
        <Card.Body className="py-3">
          <div className="text-muted small">{label}</div>
          <div className={`fs-4 fw-bold ${tone ? `text-${tone}` : ""}`}>{value}</div>
          {sub && <div className="small text-muted">{sub}</div>}
        </Card.Body>
      </Card>
    </Col>
  );
}

function CostRow({ r, onSaved }: { r: Row; onSaved: () => void }) {
  const [cost, setCost] = useState(r.courierCostAED == null ? "" : String(r.courierCostAED));
  const [adj, setAdj] = useState(r.courierAdjustmentAED == null ? "" : String(r.courierAdjustmentAED));
  const [pack, setPack] = useState(r.packagingCostAED == null ? "" : String(r.packagingCostAED));
  const [note, setNote] = useState(r.costNote || "");
  const [saving, setSaving] = useState(false);
  const dirty =
    cost !== (r.courierCostAED == null ? "" : String(r.courierCostAED)) ||
    adj !== (r.courierAdjustmentAED == null ? "" : String(r.courierAdjustmentAED)) ||
    pack !== (r.packagingCostAED == null ? "" : String(r.packagingCostAED)) ||
    note !== (r.costNote || "");

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch("/api/admin/insights/shipment-cost", {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: r._id, courierCostAED: cost, courierAdjustmentAED: adj, packagingCostAED: pack, costNote: note }),
      });
      const d = await res.json();
      if (!res.ok || !d.ok) throw new Error(d.error || "Save failed");
      onSaved();
    } catch (e: any) {
      window.alert(e?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const tone = r.profitAED == null ? "" : r.profitAED <= 0 ? "table-danger" : (r.marginPct ?? 0) < 15 ? "table-warning" : "";
  const input = (v: string, set: (s: string) => void, ph: string) => (
    <Form.Control size="sm" type="number" step="0.01" value={v} placeholder={ph} onChange={(e) => set(e.target.value)} style={{ width: 92 }} />
  );
  return (
    <tr className={tone}>
      <td><div className="fw-semibold small">{r.trackingNumber}</div><div className="small text-muted">{new Date(r.paidAt).toLocaleDateString()}</div></td>
      <td className="small">{r.city ? `${r.city}, ` : ""}{r.country}<div className="text-muted">{r.carrier}</div></td>
      <td className="small fw-semibold">{aed(r.priceAED)}</td>
      <td>{input(cost, setCost, "missing")}</td>
      <td>{input(adj, setAdj, "0")}</td>
      <td>{input(pack, setPack, "0")}</td>
      <td><Form.Control size="sm" value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Waslah re-measured" style={{ minWidth: 140 }} /></td>
      <td className="small fw-semibold">{r.profitAED == null ? <span className="text-danger">No cost</span> : <>{aed(r.profitAED)}<div className="text-muted">{pct(r.marginPct)}</div></>}</td>
      <td><Button size="sm" variant={dirty ? "primary" : "outline-secondary"} disabled={!dirty || saving} onClick={save}>{saving ? "…" : "Save"}</Button></td>
    </tr>
  );
}

export default function AdminInsights() {
  const [month, setMonth] = useState(thisMonth());
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [ga4Msg, setGa4Msg] = useState<string | null>(null);
  const [ga4Busy, setGa4Busy] = useState(false);
  const backfillGa4 = async () => {
    setGa4Busy(true); setGa4Msg(null);
    try {
      // 1) Report first — nothing changes yet.
      const rep = await (await fetch("/api/admin/ga4-backfill")).json();
      if (!rep.ok) { setGa4Msg(rep.error || "Failed"); return; }
      const older = rep.tooOldForGa4 + rep.legacyUndelivered;
      if (!rep.canSendNow) {
        setGa4Msg(`Nothing to resend now.${older ? ` ${older} older purchase(s) are past GA4's 72-hour limit and will be handled in the historical reconciliation.` : ""}`);
        return;
      }
      if (!window.confirm(`${rep.canSendNow} purchase(s) from the last 72 hours didn't reach GA4. Send them now, dated to when they were paid?`)) return;
      // 2) Send only those.
      const d = await (await fetch("/api/admin/ga4-backfill", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" })).json();
      setGa4Msg(d.ok ? `Sent ${d.delivered} of ${d.tried} to GA4${d.failed ? ` (${d.failed} failed — try again later)` : ""}${d.invalid ? `, ${d.invalid} invalid` : ""}.` : d.error || "Failed");
    } catch {
      setGa4Msg("Network error — try again.");
    } finally {
      setGa4Busy(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await fetch(`/api/admin/insights?month=${month}`);
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Failed to load");
      setData(d);
    } catch (e: any) {
      setError(e?.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [month]);
  useEffect(() => { load(); }, [load]);

  const k = data?.kpis;
  return (
    <AdminLayout title="Business Dashboard">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div>
          <h1 className="h4 mb-0">Business Dashboard</h1>
          <div className="text-muted small">Calculated from your real shipments, quotes and orders. Dubai time.</div>
        </div>
        <div className="d-flex gap-2 align-items-center">
          <Form.Control type="month" size="sm" value={month} onChange={(e) => setMonth(e.target.value || thisMonth())} style={{ width: 170 }} />
          <Button size="sm" variant="outline-primary" onClick={load} disabled={loading}>Refresh</Button>
          <Button size="sm" variant="outline-secondary" onClick={backfillGa4} disabled={ga4Busy} title="Shows purchases that didn't reach Google Analytics, then asks before sending">
            {ga4Busy ? "Checking…" : "Check missed GA4 purchases"}
          </Button>
        </div>
      </div>
      {ga4Msg && <Alert variant="info" className="small" onClose={() => setGa4Msg(null)} dismissible>{ga4Msg}</Alert>}
      {!!data?.unmatchedPayments?.count && (
        <Alert variant="warning" className="small d-flex justify-content-between align-items-center flex-wrap gap-2">
          <span>
            <strong>{data.unmatchedPayments.count} Stripe payment{data.unmatchedPayments.count > 1 ? "s" : ""}</strong> (
            {data.unmatchedPayments.totals.map((t) => `${t.currency} ${t.amount.toLocaleString()}`).join(" + ")}) arrived without a CBC invoice and
            {data.unmatchedPayments.count > 1 ? " aren't" : " isn't"} counted in revenue yet.
          </span>
          <a href="/admin/reconciliation" className="btn btn-sm btn-warning">Review</a>
        </Alert>
      )}

      {error && <Alert variant="danger">{error}</Alert>}
      {loading && !data && <div className="text-center py-5"><Spinner animation="border" size="sm" /></div>}

      {k && data && (
        <>
          {k.shipmentsMissingCost > 0 && (
            <Alert variant="warning" className="small">
              {k.shipmentsMissingCost} paid shipment{k.shipmentsMissingCost > 1 ? "s have" : " has"} no courier cost recorded, so {k.shipmentsMissingCost > 1 ? "they're" : "it's"} left out of profit. Add the cost in the table below.
            </Alert>
          )}

          <h2 className="h6 text-muted text-uppercase mb-2">Money</h2>
          <Row className="g-3 mb-4">
            <Kpi label="Shipping revenue" value={aed(k.revenueAED)} sub={`${k.paidShipments} paid shipments`} />
            <Kpi label="Gross profit" value={aed(k.grossProfitAED)} sub={`Margin ${pct(k.marginPct)}`} tone={k.grossProfitAED < 0 ? "danger" : "success"} />
            <Kpi label="Avg profit per shipment" value={aed(k.avgProfitPerShipmentAED)} />
            <Kpi label="Buy For Me fees" value={aed(k.buyForMeFeesAED)} sub={`${k.buyForMePaid} paid of ${k.buyForMeRequests} requests`} />
          </Row>

          <h2 className="h6 text-muted text-uppercase mb-2">Customers &amp; sales</h2>
          <Row className="g-3 mb-4">
            <Kpi label="New signups" value={String(k.signups)} />
            <Kpi label="Quote conversion" value={pct(k.quoteConversionPct)} sub={`${k.quotesPaid} paid of ${k.quotesSent} quotes sent · ${k.quoteRequests} requests`} />
            <Kpi label="Repeat customers" value={k.payingCustomers ? `${k.repeatCustomers} of ${k.payingCustomers}` : "—"} sub="paying customers with 2+ shipments" />
            <Kpi label="Business enquiries" value={String(k.businessEnquiries)} sub={k.wonB2BMonthlyAED ? `Won B2B: ${aed(k.wonB2BMonthlyAED)}/mo` : undefined} />
          </Row>

          <Row className="g-3 mb-4">
            <Col md={6}>
              <Card className="shadow-sm h-100">
                <Card.Body>
                  <h3 className="h6">Why quotes were lost</h3>
                  {k.lostReasons.length ? (
                    k.lostReasons.map((l) => (
                      <div key={l.reason} className="d-flex justify-content-between small py-1 border-bottom"><span>{l.reason}</span><Badge bg="secondary">{l.n}</Badge></div>
                    ))
                  ) : (
                    <div className="small text-muted">No lost quotes recorded this month. Mark them in <Link href="/admin/quotes">Quote Requests</Link> to see patterns.</div>
                  )}
                </Card.Body>
              </Card>
            </Col>
            <Col md={6}>
              <Card className="shadow-sm h-100">
                <Card.Body>
                  <h3 className="h6">Top destinations</h3>
                  {data.topDestinations.length ? (
                    data.topDestinations.map((t) => (
                      <div key={t.country} className="d-flex justify-content-between small py-1 border-bottom">
                        <span>{t.country} <span className="text-muted">({t.count})</span></span>
                        <span>{aed(t.revenueAED)} <span className={t.profitAED < 0 ? "text-danger" : "text-muted"}>· profit {aed(t.profitAED)}</span></span>
                      </div>
                    ))
                  ) : (
                    <div className="small text-muted">No paid shipments this month yet.</div>
                  )}
                </Card.Body>
              </Card>
            </Col>
          </Row>

          <Card className="shadow-sm mb-4">
            <Card.Body>
              <h3 className="h6 mb-1">Where paying customers came from</h3>
              <div className="small text-muted mb-2">
                Shipment revenue plus Buy For Me service fees, by how the customer first found CBC: their first website visit, the WhatsApp ref on their invoice, or the source you picked when creating the link.
                &quot;Not recorded&quot; = customers from before tracking started, or links made without a ref or source.
              </div>
              {data.byChannel?.length ? (
                data.byChannel.map((c) => (
                  <div key={c.channel} className="d-flex justify-content-between small py-1 border-bottom">
                    <span>{c.channel} <span className="text-muted">({c.customers} customer{c.customers === 1 ? "" : "s"}, {c.orders} order{c.orders === 1 ? "" : "s"})</span></span>
                    <span>{aed(c.revenueAED)}</span>
                  </div>
                ))
              ) : (
                <div className="small text-muted">No paid orders this month yet.</div>
              )}
            </Card.Body>
          </Card>

          <Card className="shadow-sm">
            <Card.Body>
              <h3 className="h6 mb-1">Profit per shipment</h3>
              <div className="small text-muted mb-3">
                Courier cost is filled in when the shipment is created. Add any extra the courier billed later (re-measured size, surcharges — negative for a refund) and packaging. Red = loss, yellow = margin under 15%.
              </div>
              <div className="table-responsive">
                <Table size="sm" className="align-middle mb-0">
                  <thead>
                    <tr><th>Shipment</th><th>To</th><th>Paid</th><th>Courier cost</th><th>Adjustment</th><th>Packaging</th><th>Note</th><th>Profit</th><th /></tr>
                  </thead>
                  <tbody>
                    {data.shipments.length === 0 && <tr><td colSpan={9} className="text-center text-muted py-4">No paid shipments this month.</td></tr>}
                    {data.shipments.map((r) => <CostRow key={`${r._id}-${r.profitAED}-${r.costNote}`} r={r} onSaved={load} />)}
                  </tbody>
                </Table>
              </div>
            </Card.Body>
          </Card>
        </>
      )}
    </AdminLayout>
  );
}
