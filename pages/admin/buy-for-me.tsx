// pages/admin/buy-for-me.tsx — Buy For Me orders: quote (product + fee + shipping deposit),
// then move paid orders through purchased -> received -> shipped.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { GetServerSideProps } from "next";
import { getSession } from "next-auth/react";
import { Badge, Button, Card, Col, Form, InputGroup, Modal, Row, Spinner, Table } from "react-bootstrap";
import AdminLayout from "@/components/AdminLayout";

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const session: any = await getSession(ctx);
  const role = session?.user?.role;
  if (!session) return { redirect: { destination: "/login?callbackUrl=/admin/buy-for-me", permanent: false } };
  if (role !== "admin" && role !== "superadmin") return { redirect: { destination: "/dashboard", permanent: false } };
  return { props: {} };
};

type Status = "requested" | "quoted" | "paid" | "purchased" | "received" | "shipped" | "cancelled" | "expired";
type Order = {
  _id: string;
  orderNo: string;
  name: string;
  email: string;
  phone?: string;
  country: string;
  description: string;
  productLink?: string;
  brandModel?: string;
  budget?: string;
  quantity: number;
  hasPhoto?: boolean;
  status: Status;
  offer?: { productCostAED: number; serviceFeeAED: number; shippingDepositAED: number; note?: string; expiresAt: string } | null;
  total: number | null;
  totalAED?: number;
  paidAt?: string | null;
  shippingNote?: string;
  customerUrl: string;
  history?: { at: string; status: Status; by?: string; note?: string }[];
  createdAt: string;
};

const VARIANT: Record<Status, string> = {
  requested: "warning", quoted: "info", paid: "success", purchased: "primary",
  received: "primary", shipped: "dark", cancelled: "secondary", expired: "danger",
};
const TABS: (Status | "all")[] = ["requested", "quoted", "paid", "purchased", "received", "shipped", "expired", "cancelled", "all"];
const NEXT: Partial<Record<Status, { to: Status; label: string }>> = {
  paid: { to: "purchased", label: "Mark bought" },
  purchased: { to: "received", label: "Mark received at warehouse" },
  received: { to: "shipped", label: "Mark shipped" },
};
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString() : "—");
const aed = (n?: number | null) => `AED ${Number(n || 0).toFixed(2)}`;
const suggestedFee = (cost: number) => Math.max(30, Math.round(cost * 0.07 * 100) / 100);

export default function AdminBuyForMePage() {
  const [tab, setTab] = useState<Status | "all">("requested");
  const [rows, setRows] = useState<Order[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [open, setOpen] = useState<Order | null>(null);
  const [cost, setCost] = useState("");
  const [fee, setFee] = useState("");
  const [feeTouched, setFeeTouched] = useState(false);
  const [deposit, setDeposit] = useState("");
  const [validDays, setValidDays] = useState("3");
  const [note, setNote] = useState("");
  const [shippingNote, setShippingNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await fetch(`/api/admin/buy-for-me?status=${tab}`);
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Failed to load");
      setRows(d.orders || []);
      setCounts(d.counts || {});
    } catch (e: any) {
      setError(e?.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  const visible = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return rows;
    return rows.filter((o) => [o.orderNo, o.name, o.email, o.country, o.description].some((v) => String(v || "").toLowerCase().includes(s)));
  }, [rows, search]);

  const openOrder = (o: Order) => {
    setOpen(o);
    setCost(o.offer ? String(o.offer.productCostAED) : "");
    setFee(o.offer ? String(o.offer.serviceFeeAED) : "");
    setFeeTouched(!!o.offer);
    setDeposit(o.offer ? String(o.offer.shippingDepositAED) : "");
    setValidDays("3");
    setNote(o.offer?.note || "");
    setShippingNote(o.shippingNote || "");
    setFormError(null);
  };

  const onCost = (v: string) => {
    setCost(v);
    if (!feeTouched) setFee(Number(v) > 0 ? String(suggestedFee(Number(v))) : "");
  };
  const total = (Number(cost) || 0) + (Number(fee) || 0) + (Number(deposit) || 0);

  const patch = async (body: any) => {
    if (!open) return;
    setSaving(true); setFormError(null);
    try {
      const r = await fetch(`/api/admin/buy-for-me/${open._id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Save failed");
      if (d.refundNeeded) window.alert("This order was paid. Refund the customer in Stripe.");
      setOpen(d.order);
      load();
    } catch (e: any) {
      setFormError(e?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const waLink = (o: Order, text: string) => `https://wa.me/${String(o.phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(text)}`;
  const canQuote = open && ["requested", "quoted", "expired"].includes(open.status);

  return (
    <AdminLayout title="Buy For Me">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div>
          <h1 className="h4 mb-0">Buy For Me orders</h1>
          <div className="text-muted small">Quote the product, your fee and a shipping deposit. Customers pay 100% upfront — buy only after an order shows Paid.</div>
        </div>
        <Button size="sm" variant="outline-primary" onClick={load} disabled={loading}>Refresh</Button>
      </div>

      <Row className="g-3 mb-3">
        {(["requested", "quoted", "paid", "purchased", "received"] as Status[]).map((s) => (
          <Col xs={6} md key={s}>
            <Card role="button" onClick={() => setTab(s)} className={`shadow-sm h-100 ${tab === s ? "border-primary" : ""}`}>
              <Card.Body className="py-3">
                <div className="text-muted small">{s === "paid" ? "Paid — to buy" : cap(s)}</div>
                <div className="fs-3 fw-bold">{counts[s] || 0}</div>
              </Card.Body>
            </Card>
          </Col>
        ))}
      </Row>

      <Card className="shadow-sm">
        <Card.Body>
          <div className="d-flex flex-wrap gap-2 align-items-center mb-3">
            {TABS.map((t) => (
              <Button key={t} size="sm" variant={tab === t ? "dark" : "outline-secondary"} onClick={() => setTab(t)}>
                {cap(t)}{t !== "all" && counts[t] ? ` (${counts[t]})` : ""}
              </Button>
            ))}
            <InputGroup size="sm" style={{ maxWidth: 260, marginLeft: "auto" }}>
              <Form.Control placeholder="Search order, name, item" value={search} onChange={(e) => setSearch(e.target.value)} />
            </InputGroup>
          </div>

          {error && <div className="alert alert-danger">{error}</div>}
          {loading ? (
            <div className="text-center py-4"><Spinner animation="border" size="sm" /></div>
          ) : (
            <div className="table-responsive">
              <Table hover className="align-middle mb-0">
                <thead><tr><th>Item</th><th>Customer</th><th>Destination</th><th>Total</th><th>Status</th><th>Requested</th><th /></tr></thead>
                <tbody>
                  {visible.length === 0 && <tr><td colSpan={7} className="text-center text-muted py-4">No orders here.</td></tr>}
                  {visible.map((o) => (
                    <tr key={o._id} role="button" onClick={() => openOrder(o)}>
                      <td>
                        <div className="fw-semibold">{o.description.slice(0, 60)}{o.description.length > 60 ? "…" : ""}</div>
                        <div className="small text-muted">{o.orderNo} · qty {o.quantity}{o.hasPhoto ? " · 📷 in email" : ""}</div>
                      </td>
                      <td><div>{o.name}</div><div className="small text-muted">{[o.email, o.phone].filter(Boolean).join(" · ")}</div></td>
                      <td>{o.country}</td>
                      <td>{o.total != null ? aed(o.total) : "—"}</td>
                      <td><Badge bg={VARIANT[o.status]}>{cap(o.status)}</Badge></td>
                      <td className="small text-muted">{fmt(o.createdAt)}</td>
                      <td>
                        <Button size="sm" variant={o.status === "requested" ? "primary" : o.status === "paid" ? "success" : "outline-secondary"}>
                          {o.status === "requested" ? "Quote" : o.status === "paid" ? "Buy" : "Open"}
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
        </Card.Body>
      </Card>

      <Modal show={!!open} onHide={() => setOpen(null)} size="lg" centered>
        {open && (
          <>
            <Modal.Header closeButton>
              <Modal.Title className="h5">
                {open.orderNo} <Badge bg={VARIANT[open.status]} className="ms-2">{cap(open.status)}</Badge>
              </Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <Row className="g-3 mb-3 small">
                <Col md={6}>
                  <div className="text-muted">Customer</div>
                  <div className="fw-semibold">{open.name}</div>
                  <div><a href={`mailto:${open.email}`}>{open.email}</a></div>
                  {open.phone && <div><a href={`https://wa.me/${open.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">{open.phone}</a> (WhatsApp)</div>}
                  <div>Ship to: {open.country}</div>
                </Col>
                <Col md={6}>
                  <div className="text-muted">Item</div>
                  <div className="fw-semibold" style={{ whiteSpace: "pre-wrap" }}>{open.description}</div>
                  {open.productLink && <div><a href={open.productLink} target="_blank" rel="noreferrer noopener">Product link ↗</a></div>}
                  {open.brandModel && <div>Brand/model: {open.brandModel}</div>}
                  {open.budget && <div>Budget: {open.budget}</div>}
                  <div>Quantity: {open.quantity}</div>
                  {open.hasPhoto && <div className="text-muted">Photo: in the request email</div>}
                </Col>
              </Row>

              {canQuote && (
                <div className="border rounded p-3 mb-3">
                  <h6 className="mb-2">{open.offer ? "Update quote" : "Send quote"}</h6>
                  <Row className="g-2">
                    <Col md={4}>
                      <Form.Label className="small mb-1">Product price, total for qty (AED)</Form.Label>
                      <Form.Control size="sm" type="number" min="0.01" step="0.01" value={cost} onChange={(e) => onCost(e.target.value)} />
                    </Col>
                    <Col md={4}>
                      <Form.Label className="small mb-1">Service fee (AED)</Form.Label>
                      <Form.Control size="sm" type="number" min="0" step="0.01" value={fee} onChange={(e) => { setFee(e.target.value); setFeeTouched(true); }} />
                      <Form.Text className="small">Suggested: 7%, min AED 30{Number(cost) > 0 ? ` = ${aed(suggestedFee(Number(cost)))}` : ""}</Form.Text>
                    </Col>
                    <Col md={4}>
                      <Form.Label className="small mb-1">Shipping deposit (AED)</Form.Label>
                      <Form.Control size="sm" type="number" min="0" step="0.01" value={deposit} onChange={(e) => setDeposit(e.target.value)} />
                      <Form.Text className="small">Estimate high — the difference is refunded</Form.Text>
                    </Col>
                    <Col md={4}>
                      <Form.Label className="small mb-1">Valid for (days)</Form.Label>
                      <Form.Control size="sm" type="number" min="1" max="30" value={validDays} onChange={(e) => setValidDays(e.target.value)} />
                    </Col>
                    <Col md={8}>
                      <Form.Label className="small mb-1">Note to customer (optional)</Form.Label>
                      <Form.Control size="sm" placeholder="e.g. Found at Dubai Mall, black, size 42" value={note} onChange={(e) => setNote(e.target.value)} />
                    </Col>
                  </Row>
                  {formError && <div className="alert alert-danger small mt-2 mb-0">{formError}</div>}
                  <div className="d-flex justify-content-between align-items-center mt-3 flex-wrap gap-2">
                    <strong>Customer pays: {aed(total)}</strong>
                    <div className="d-flex gap-2">
                      <Button size="sm" variant="outline-danger" disabled={saving} onClick={() => { if (window.confirm("Cancel this request?")) patch({ action: "cancel" }); }}>Cancel</Button>
                      <Button
                        size="sm" variant="primary" disabled={saving || !(Number(cost) > 0)}
                        onClick={() => patch({ action: "quote", productCostAED: Number(cost), serviceFeeAED: Number(fee) || 0, shippingDepositAED: Number(deposit) || 0, validDays: Number(validDays) || 3, note })}
                      >
                        {saving ? "Saving…" : open.offer ? "Update & email quote" : "Email quote"}
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {open.status === "quoted" && open.offer && (
                <div className="alert alert-light border small d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <span>Quote sent: {aed(open.total)}, valid until {new Date(open.offer.expiresAt).toLocaleDateString()}.</span>
                  <div className="d-flex gap-2">
                    <Button size="sm" variant="outline-secondary" onClick={() => navigator.clipboard?.writeText(open.customerUrl)}>Copy pay link</Button>
                    {open.phone && (
                      <a className="btn btn-sm btn-success" target="_blank" rel="noreferrer"
                        href={waLink(open, `Hi ${open.name}, your Cross Border Cart Buy For Me quote (${open.orderNo}) is ready: ${aed(open.total)} in total for the item, our fee and shipping to ${open.country}.\n\nReview and pay here: ${open.customerUrl}`)}>
                        Send on WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              )}

              {NEXT[open.status] && (
                <div className="border rounded p-3 mb-3 small">
                  <div className="mb-2">
                    {open.status === "paid" && <>Paid {aed(open.totalAED ?? open.total)} on {fmt(open.paidAt)}. <strong>Buy the item now.</strong></>}
                    {open.status === "purchased" && <>Bought — waiting for it to arrive at the warehouse.</>}
                    {open.status === "received" && <>At the warehouse. Pack, weigh, settle the shipping deposit, then ship.</>}
                  </div>
                  {open.status === "received" && (
                    <Form.Control size="sm" className="mb-2" placeholder="Courier and tracking number (emailed to the customer)" value={shippingNote} onChange={(e) => setShippingNote(e.target.value)} />
                  )}
                  {formError && <div className="alert alert-danger small mb-2">{formError}</div>}
                  <div className="d-flex justify-content-between gap-2">
                    <Button size="sm" variant="outline-danger" disabled={saving} onClick={() => { if (window.confirm("Cancel this paid order? You'll need to refund it in Stripe.")) patch({ action: "cancel" }); }}>Cancel & refund</Button>
                    <Button size="sm" variant="success" disabled={saving} onClick={() => patch({ action: "status", to: NEXT[open.status]!.to, shippingNote })}>
                      {saving ? "Saving…" : NEXT[open.status]!.label}
                    </Button>
                  </div>
                </div>
              )}

              {open.status === "shipped" && <div className="alert alert-secondary small">Shipped{open.shippingNote ? `: ${open.shippingNote}` : ""}.</div>}

              {!!open.history?.length && (
                <div className="small">
                  <div className="text-muted mb-1">History</div>
                  {open.history.slice().reverse().map((h, i) => (
                    <div key={i} className="d-flex gap-2 flex-wrap"><span className="text-muted">{fmt(h.at)}</span><span>{cap(h.status)}</span>{h.by && <span className="text-muted">by {h.by}</span>}{h.note && <span>— {h.note}</span>}</div>
                  ))}
                </div>
              )}
            </Modal.Body>
          </>
        )}
      </Modal>
    </AdminLayout>
  );
}
