// pages/admin/quotes.tsx — Shipping Quote Requests (manual quotes for non-rated destinations)
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { GetServerSideProps } from "next";
import { getSession } from "next-auth/react";
import { Badge, Button, Card, Col, Form, InputGroup, Modal, Row, Spinner, Table } from "react-bootstrap";
import AdminLayout from "@/components/AdminLayout";
import { countryName, flagUrl } from "@/lib/countries";

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const session: any = await getSession(ctx);
  const role = session?.user?.role;
  if (!session) return { redirect: { destination: "/login?callbackUrl=/admin/quotes", permanent: false } };
  if (role !== "admin" && role !== "superadmin") return { redirect: { destination: "/dashboard", permanent: false } };
  return { props: {} };
};

type Status = "pending" | "quoted" | "accepted" | "paid" | "declined" | "expired" | "cancelled";

type QuoteRow = {
  _id: string;
  quoteNo: string;
  name: string;
  email: string;
  phone?: string;
  suiteId?: string | null;
  destinationCountry: string;
  destinationCity?: string;
  destinationPostalCode?: string;
  packageCount?: number;
  preferredSpeed?: "economy" | "standard" | "express" | null;
  weightKg: number;
  dims?: { L?: number; W?: number; H?: number };
  contents?: string;
  declaredValueAED?: number;
  customerNote?: string;
  status: Status;
  offer?: {
    courier: string; service?: string; shippingPriceAED: number; handlingFeeAED: number;
    insuranceAvailable: boolean; insuranceFeeAED: number; estimatedDelivery?: string;
    expiresAt: string; adminNote?: string; quotedBy?: string; quotedAt?: string;
  } | null;
  insuranceSelected?: boolean;
  totalAED?: number;
  paidAt?: string | null;
  shipmentId?: string | null;
  history?: { at: string; status: Status; by?: string; note?: string }[];
  followUpStage?: number;
  nextFollowUpAt?: string | null;
  followUps?: { at: string; by?: string; channel: string; note?: string }[];
  lostReason?: string;
  waReminder?: string | null;
  createdAt: string;
};

type Tab = Status | "all" | "due";
const LOST_REASONS = ["Price too high", "Chose another courier", "No response", "Changed plans", "Item not allowed", "Other"];
const isOpenStatus = (s: Status) => s === "quoted" || s === "accepted";
const isDue = (q: QuoteRow) => isOpenStatus(q.status) && !!q.nextFollowUpAt && new Date(q.nextFollowUpAt).getTime() <= Date.now();
const shortDate = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" }) : "");

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const VARIANT: Record<Status, string> = {
  pending: "warning", quoted: "info", accepted: "primary", paid: "success",
  declined: "secondary", expired: "danger", cancelled: "dark",
};
const TABS: Tab[] = ["due", "all", "pending", "quoted", "accepted", "paid", "expired", "declined", "cancelled"];
const tabLabel = (t: Tab) => (t === "due" ? "Follow-up due" : cap(t));
const COURIERS = ["DHL", "Aramex", "UPS", "FedEx", "Wasla", "Other"];

// Courier volumetric weight: L×W×H (cm) / 5000 per package.
function volKg(q: Pick<QuoteRow, "dims" | "packageCount">) {
  const d = q.dims;
  if (!d?.L || !d?.W || !d?.H) return null;
  return Number((((d.L * d.W * d.H) / 5000) * Math.max(1, q.packageCount || 1)).toFixed(2));
}

function whatsAppQuoteUrl(q: QuoteRow) {
  const o = q.offer!;
  const total = o.shippingPriceAED + o.handlingFeeAED;
  const lines = [
    `Hi ${q.name}, here is your Cross Border Cart shipping quote (${q.quoteNo}):`,
    ``,
    `Destination: ${q.destinationCity ? q.destinationCity + ", " : ""}${countryName(q.destinationCountry)}`,
    `Package: ${q.packageCount || 1} pkg · ${q.weightKg} kg`,
    `Courier: ${o.courier}${o.service ? " " + o.service : ""}`,
    `Total: AED ${total.toFixed(2)}${o.insuranceAvailable ? ` (+ AED ${o.insuranceFeeAED.toFixed(2)} optional insurance)` : ""}`,
    ...(o.estimatedDelivery ? [`Estimated delivery: ${o.estimatedDelivery}`] : []),
    `Valid until: ${new Date(o.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`,
    ...(o.adminNote ? [``, o.adminNote] : []),
    ``,
    q.email
      ? `You can accept and pay online here: https://crossbordercart.com/dashboard/quotes`
      : `Reply YES to confirm and we'll send you a secure payment link.`,
  ];
  return `https://wa.me/${String(q.phone || "").replace(/\D/g, "")}?text=${encodeURIComponent(lines.join("\n"))}`;
}

const fmt = (d?: string | null) => (d ? new Date(d).toLocaleString() : "—");

function emptyForm(q?: QuoteRow | null, defaultHandling = 0) {
  const o = q?.offer;
  return {
    courier: o?.courier || "DHL",
    service: o?.service || "",
    shippingPriceAED: o ? String(o.shippingPriceAED) : "",
    handlingFeeAED: o ? String(o.handlingFeeAED) : String(defaultHandling),
    insuranceAvailable: o?.insuranceAvailable ?? false,
    insuranceFeeAED: o ? String(o.insuranceFeeAED) : "0",
    estimatedDelivery: o?.estimatedDelivery || "",
    validDays: "7",
    adminNote: o?.adminNote || "",
    notify: true,
  };
}

export default function AdminQuotesPage() {
  const [tab, setTab] = useState<Tab>("pending");
  const [lostReason, setLostReason] = useState(LOST_REASONS[0]);
  const [rows, setRows] = useState<QuoteRow[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [open, setOpen] = useState<QuoteRow | null>(null);
  const [form, setForm] = useState(emptyForm());
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [defaultHandling, setDefaultHandling] = useState(0);

  useEffect(() => {
    fetch("/api/admin/shipping-defaults")
      .then((r) => r.json())
      .then((d) => d?.ok && setDefaultHandling(Number(d.defaultHandlingFeeAED) || 0))
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await fetch(`/api/admin/quotes?status=${tab}`);
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Failed to load");
      setRows(d.quotes || []);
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
    return rows.filter((q) =>
      [q.quoteNo, q.name, q.email, q.suiteId, countryName(q.destinationCountry), q.destinationCity]
        .filter(Boolean).some((v) => String(v).toLowerCase().includes(s))
    );
  }, [rows, search]);

  const openQuote = (q: QuoteRow) => { setOpen(q); setForm(emptyForm(q, defaultHandling)); setFormError(null); };

  const set = (k: keyof ReturnType<typeof emptyForm>, v: any) => setForm((f) => ({ ...f, [k]: v }));
  const total =
    (Number(form.shippingPriceAED) || 0) + (Number(form.handlingFeeAED) || 0);

  const patch = async (body: any) => {
    if (!open) return;
    setSaving(true); setFormError(null);
    try {
      const r = await fetch(`/api/admin/quotes/${open._id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Save failed");
      // Keep the dialog open after quoting (so it can go out on WhatsApp) and after follow-up actions.
      if (["quote", "followed_up", "snooze"].includes(body.action) && d.quote) setOpen({ ...d.quote, _id: String(d.quote._id) });
      else setOpen(null);
      load();
    } catch (e: any) {
      setFormError(e?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const sendQuote = (e: React.FormEvent) => {
    e.preventDefault();
    patch({
      action: "quote",
      courier: form.courier,
      service: form.service,
      shippingPriceAED: Number(form.shippingPriceAED),
      handlingFeeAED: Number(form.handlingFeeAED) || 0,
      insuranceAvailable: form.insuranceAvailable,
      insuranceFeeAED: Number(form.insuranceFeeAED) || 0,
      estimatedDelivery: form.estimatedDelivery,
      validDays: Number(form.validDays) || 7,
      adminNote: form.adminNote,
      notify: form.notify,
    });
  };

  const canQuote = open && !["paid", "cancelled"].includes(open.status);

  return (
    <AdminLayout title="Shipping Quote Requests">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div>
          <h1 className="h4 mb-0">Shipping Quote Requests</h1>
          <div className="text-muted small">Destinations without an automatic rate. Price them here — the customer is emailed and pays from their dashboard.</div>
        </div>
        <div className="d-flex gap-2">
          <Link href="/admin/pricing" className="btn btn-sm btn-outline-secondary">Automatic rates</Link>
          <Button size="sm" variant="outline-primary" onClick={load} disabled={loading}>Refresh</Button>
        </div>
      </div>

      <Row className="g-3 mb-3">
        {(["due", "pending", "quoted", "accepted", "paid"] as Tab[]).map((s) => (
          <Col xs={6} md key={s}>
            <Card role="button" onClick={() => setTab(s)} className={`shadow-sm h-100 ${tab === s ? "border-primary" : ""} ${s === "due" && counts.due ? "border-danger" : ""}`}>
              <Card.Body className="py-3">
                <div className={`small ${s === "due" && counts.due ? "text-danger fw-semibold" : "text-muted"}`}>{tabLabel(s)}</div>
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
                {tabLabel(t)}{t !== "all" && counts[t] ? ` (${counts[t]})` : ""}
              </Button>
            ))}
            <InputGroup size="sm" style={{ maxWidth: 260, marginLeft: "auto" }}>
              <Form.Control placeholder="Search name, email, quote, country" value={search} onChange={(e) => setSearch(e.target.value)} />
            </InputGroup>
          </div>

          {error && <div className="alert alert-danger">{error}</div>}
          {loading ? (
            <div className="text-center py-4"><Spinner animation="border" size="sm" /></div>
          ) : (
            <div className="table-responsive">
              <Table hover className="align-middle mb-0">
                <thead>
                  <tr>
                    <th>Destination</th><th>Package</th><th>Customer</th><th>Courier</th><th>Price</th><th>Status</th><th>Requested</th><th />
                  </tr>
                </thead>
                <tbody>
                  {visible.length === 0 && (
                    <tr><td colSpan={8} className="text-center text-muted py-4">No quote requests here.</td></tr>
                  )}
                  {visible.map((q) => (
                    <tr key={q._id} role="button" onClick={() => openQuote(q)}>
                      <td>
                        <div className="d-flex align-items-center gap-2">
                          <img src={flagUrl(q.destinationCountry)} alt="" width={24} height={17} style={{ borderRadius: 3 }} />
                          <div>
                            <div className="fw-semibold">{countryName(q.destinationCountry)}</div>
                            <div className="small text-muted">{q.destinationCity || "—"} · {q.quoteNo}</div>
                          </div>
                        </div>
                      </td>
                      <td>
                        <div>{q.packageCount || 1} pkg · {q.weightKg} kg</div>
                        <div className="small text-muted">
                          {volKg(q) != null ? `Vol ${volKg(q)} kg · chargeable ${Math.max(volKg(q)!, q.weightKg)} kg` : <span className="text-danger">No dims — provisional</span>}
                        </div>
                      </td>
                      <td>
                        <div>{q.name}</div>
                        <div className="small text-muted">{[q.email, q.phone].filter(Boolean).join(" · ") || "No contact"}{q.suiteId ? ` · ${q.suiteId}` : " · guest"}</div>
                      </td>
                      <td>{q.offer?.courier || <span className="text-muted">Not assigned</span>}</td>
                      <td>{q.totalAED != null ? `AED ${q.totalAED.toFixed(2)}` : q.offer ? `AED ${(q.offer.shippingPriceAED + q.offer.handlingFeeAED).toFixed(2)}` : "—"}</td>
                      <td>
                        <Badge bg={VARIANT[q.status]}>{cap(q.status)}</Badge>
                        {q.shipmentId && <Badge bg="dark" className="ms-1">Shipment</Badge>}
                        {isOpenStatus(q.status) && q.nextFollowUpAt && (
                          <div className={`small ${isDue(q) ? "text-danger fw-semibold" : "text-muted"}`}>
                            {isDue(q) ? "Follow up now" : `Follow up ${shortDate(q.nextFollowUpAt)}`} · {q.followUpStage || 0}/3
                          </div>
                        )}
                        {q.lostReason && <div className="small text-muted">Lost: {q.lostReason}</div>}
                      </td>
                      <td className="small text-muted">{fmt(q.createdAt)}</td>
                      <td>
                        <Button size="sm" variant={q.status === "pending" ? "primary" : isDue(q) ? "danger" : q.status === "paid" && !q.shipmentId ? "success" : "outline-secondary"}>
                          {q.status === "pending" ? "Quote" : isDue(q) ? "Follow up" : q.status === "paid" && !q.shipmentId ? "Ship" : "Open"}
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
              <Modal.Title className="d-flex align-items-center gap-2">
                <img src={flagUrl(open.destinationCountry)} alt="" width={26} height={19} style={{ borderRadius: 3 }} />
                {countryName(open.destinationCountry)} · {open.weightKg} kg
                <Badge bg={VARIANT[open.status]} className="ms-2">{cap(open.status)}</Badge>
              </Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <Row className="g-3 mb-3 small">
                <Col md={6}>
                  <div className="text-muted">Customer</div>
                  <div className="fw-semibold">{open.name}</div>
                  {open.email ? <div><a href={`mailto:${open.email}`}>{open.email}</a></div> : <div className="text-muted">No email given</div>}
                  {open.phone && <div><a href={`https://wa.me/${open.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">{open.phone}</a> (WhatsApp)</div>}
                  <div>{open.suiteId ? `Suite ${open.suiteId}` : "Guest — no account yet"}</div>
                </Col>
                <Col md={6}>
                  <div className="text-muted">Package</div>
                  <div>{open.quoteNo}</div>
                  <div>{open.destinationCity ? `${open.destinationCity}, ` : ""}{countryName(open.destinationCountry)}{open.destinationPostalCode ? ` ${open.destinationPostalCode}` : ""}</div>
                  <div>{open.packageCount || 1} package{(open.packageCount || 1) > 1 ? "s" : ""} · {open.weightKg} kg total</div>
                  <div>
                    {open.dims?.L
                      ? <>Dims {open.dims.L}×{open.dims.W}×{open.dims.H} cm{(open.packageCount || 1) > 1 ? " each" : ""} · vol {volKg(open)} kg · <strong>chargeable {Math.max(volKg(open)!, open.weightKg)} kg</strong></>
                      : <span className="text-danger">No dimensions — quote as provisional or ask the customer</span>}
                  </div>
                  {open.preferredSpeed && <div>Preferred speed: {cap(open.preferredSpeed)}</div>}
                  {open.contents && <div>Contents: {open.contents}</div>}
                  {open.declaredValueAED ? <div>Declared value: AED {open.declaredValueAED}</div> : null}
                </Col>
                {open.customerNote && (
                  <Col xs={12}><div className="text-muted">Customer note</div><div className="border rounded p-2 bg-light">{open.customerNote}</div></Col>
                )}
              </Row>

              {open.phone && open.offer && !["paid", "cancelled"].includes(open.status) && (
                <div className="alert alert-light border small d-flex justify-content-between align-items-center flex-wrap gap-2">
                  <span>Send this quote to {open.name} on WhatsApp ({open.phone}).</span>
                  <a className="btn btn-sm btn-success" target="_blank" rel="noreferrer" href={whatsAppQuoteUrl(open)}>
                    Send on WhatsApp
                  </a>
                </div>
              )}

              {isOpenStatus(open.status) && open.offer && (
                <div className={`border rounded p-3 mb-3 small ${isDue(open) ? "border-danger" : ""}`}>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
                    <strong>Follow-up {Math.min(open.followUpStage || 0, 3)}/3</strong>
                    <span className={isDue(open) ? "text-danger fw-semibold" : "text-muted"}>
                      {open.nextFollowUpAt
                        ? isDue(open) ? "Due now" : `Next: ${shortDate(open.nextFollowUpAt)}`
                        : "All reminders sent"}
                    </span>
                  </div>
                  <div className="text-muted mb-2">Automatic emails go out after 1, 3 and 6 days. A WhatsApp message usually gets a faster answer.</div>
                  <div className="d-flex flex-wrap gap-2">
                    {open.phone && open.waReminder && (
                      <a
                        className="btn btn-sm btn-success" target="_blank" rel="noreferrer"
                        href={`https://wa.me/${open.phone.replace(/\D/g, "")}?text=${encodeURIComponent(open.waReminder)}`}
                        onClick={() => patch({ action: "followed_up", channel: "whatsapp" })}
                      >
                        WhatsApp reminder
                      </a>
                    )}
                    <Button size="sm" variant="outline-secondary" disabled={saving} onClick={() => patch({ action: "followed_up", channel: "call" })}>Mark called</Button>
                    <Button size="sm" variant="outline-secondary" disabled={saving} onClick={() => patch({ action: "snooze", days: 2 })}>Snooze 2 days</Button>
                    <InputGroup size="sm" style={{ maxWidth: 330, marginLeft: "auto" }}>
                      <Form.Select size="sm" value={lostReason} onChange={(e) => setLostReason(e.target.value)}>
                        {LOST_REASONS.map((r) => <option key={r}>{r}</option>)}
                      </Form.Select>
                      <Button variant="outline-danger" disabled={saving} onClick={() => { if (window.confirm(`Mark this quote as lost (${lostReason})?`)) patch({ action: "lost", reason: lostReason }); }}>Mark lost</Button>
                    </InputGroup>
                  </div>
                  {!!open.followUps?.length && (
                    <div className="mt-2">
                      {open.followUps.slice().reverse().map((f, i) => (
                        <div key={i} className="text-muted">{fmt(f.at)} · {cap(f.channel)}{f.by ? ` by ${f.by}` : ""}{f.note ? ` — ${f.note}` : ""}</div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {open.shipmentId ? (
                <div className="alert alert-secondary small d-flex justify-content-between align-items-center">
                  <span>Converted to a shipment.</span>
                  <Link href={`/dashboard/shipments/${open.shipmentId}`} className="btn btn-sm btn-outline-dark">View shipment</Link>
                </div>
              ) : ["quoted", "accepted", "paid"].includes(open.status) && open.offer ? (
                <div className={`alert ${open.status === "paid" ? "alert-success" : "alert-light border"} small d-flex justify-content-between align-items-center flex-wrap gap-2`}>
                  <span>
                    {open.status === "paid"
                      ? <>Paid AED {Number(open.totalAED || 0).toFixed(2)}{open.insuranceSelected ? " (with insurance)" : ""} on {fmt(open.paidAt)}. Ready to ship.</>
                      : <>Not paid yet — you can still convert it and record a manual payment.</>}
                  </span>
                  <Link href={`/dashboard/shipments?quote=${open._id}`} className="btn btn-sm btn-success">Convert to shipment →</Link>
                </div>
              ) : null}

              {canQuote ? (
                <Form onSubmit={sendQuote}>
                  <h6 className="mb-2">{open.offer ? "Update quote" : "Send quote"}</h6>
                  <Row className="g-2">
                    <Col md={4}>
                      <Form.Label className="small mb-1">Courier</Form.Label>
                      <Form.Select size="sm" value={COURIERS.includes(form.courier) ? form.courier : "Other"} onChange={(e) => set("courier", e.target.value === "Other" ? "" : e.target.value)}>
                        {COURIERS.map((c) => <option key={c}>{c}</option>)}
                      </Form.Select>
                      {!COURIERS.slice(0, -1).includes(form.courier) && (
                        <Form.Control size="sm" className="mt-1" placeholder="Courier name" value={form.courier} onChange={(e) => set("courier", e.target.value)} required />
                      )}
                    </Col>
                    <Col md={4}>
                      <Form.Label className="small mb-1">Service</Form.Label>
                      <Form.Control size="sm" placeholder="e.g. Express Worldwide" value={form.service} onChange={(e) => set("service", e.target.value)} />
                    </Col>
                    <Col md={4}>
                      <Form.Label className="small mb-1">Estimated delivery</Form.Label>
                      <Form.Control size="sm" placeholder="e.g. 3–5 business days" value={form.estimatedDelivery} onChange={(e) => set("estimatedDelivery", e.target.value)} />
                    </Col>
                    <Col md={4}>
                      <Form.Label className="small mb-1">Shipping price (AED)</Form.Label>
                      <Form.Control size="sm" type="number" min="0.01" step="0.01" required value={form.shippingPriceAED} onChange={(e) => set("shippingPriceAED", e.target.value)} />
                    </Col>
                    <Col md={4}>
                      <Form.Label className="small mb-1">Handling fee (AED)</Form.Label>
                      <Form.Control size="sm" type="number" min="0" step="0.01" value={form.handlingFeeAED} onChange={(e) => set("handlingFeeAED", e.target.value)} />
                    </Col>
                    <Col md={4}>
                      <Form.Label className="small mb-1">Quote valid for (days)</Form.Label>
                      <Form.Control size="sm" type="number" min="1" max="60" value={form.validDays} onChange={(e) => set("validDays", e.target.value)} />
                    </Col>
                    <Col md={4} className="d-flex align-items-end">
                      <Form.Check type="switch" id="ins" label="Offer insurance" checked={form.insuranceAvailable} onChange={(e) => set("insuranceAvailable", e.target.checked)} />
                    </Col>
                    {form.insuranceAvailable && (
                      <Col md={4}>
                        <Form.Label className="small mb-1">Insurance fee (AED)</Form.Label>
                        <Form.Control size="sm" type="number" min="0" step="0.01" value={form.insuranceFeeAED} onChange={(e) => set("insuranceFeeAED", e.target.value)} />
                      </Col>
                    )}
                    <Col xs={12}>
                      <Form.Label className="small mb-1">Note to customer (optional)</Form.Label>
                      <Form.Control size="sm" as="textarea" rows={2} placeholder="e.g. Duties and taxes are paid by the receiver on arrival." value={form.adminNote} onChange={(e) => set("adminNote", e.target.value)} />
                    </Col>
                  </Row>
                  <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mt-3">
                    <div>
                      <strong>Customer pays: AED {total.toFixed(2)}</strong>
                      {form.insuranceAvailable && <span className="text-muted small"> (+ AED {(Number(form.insuranceFeeAED) || 0).toFixed(2)} if insured)</span>}
                    </div>
                    <Form.Check id="notify" label={open.email ? "Email the customer" : "No email — send on WhatsApp after saving"} disabled={!open.email} checked={!!open.email && form.notify} onChange={(e) => set("notify", e.target.checked)} />
                  </div>
                  {formError && <div className="alert alert-danger small mt-2 mb-0">{formError}</div>}
                  <div className="d-flex justify-content-between mt-3">
                    <Button variant="outline-danger" size="sm" disabled={saving} onClick={() => { if (window.confirm("Cancel this quote request?")) patch({ action: "cancel" }); }}>
                      Cancel request
                    </Button>
                    <Button type="submit" variant="primary" disabled={saving}>
                      {saving ? "Saving…" : open.offer ? "Update & resend quote" : "Send quote"}
                    </Button>
                  </div>
                </Form>
              ) : (
                formError && <div className="alert alert-danger small">{formError}</div>
              )}

              {!!open.history?.length && (
                <div className="mt-4 small">
                  <div className="text-muted mb-1">History</div>
                  {open.history.slice().reverse().map((h, i) => (
                    <div key={i} className="d-flex gap-2"><span className="text-muted">{fmt(h.at)}</span><span>{cap(h.status)}</span>{h.by && <span className="text-muted">by {h.by}</span>}{h.note && <span>— {h.note}</span>}</div>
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
