// pages/admin/business-enquiries.tsx — B2B pipeline from /business:
// new -> contacted -> proposal sent -> won / lost, with notes, value and next-action date.
import { useCallback, useEffect, useState } from "react";
import type { GetServerSideProps } from "next";
import { getSession } from "next-auth/react";
import { Badge, Button, Card, Col, Form, Modal, Row, Spinner, Table } from "react-bootstrap";
import AdminLayout from "@/components/AdminLayout";

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const session: any = await getSession(ctx);
  const role = session?.user?.role;
  if (!session) return { redirect: { destination: "/login?callbackUrl=/admin/business-enquiries", permanent: false } };
  if (role !== "admin" && role !== "superadmin") return { redirect: { destination: "/dashboard", permanent: false } };
  return { props: {} };
};

type Status = "new" | "contacted" | "proposal_sent" | "won" | "lost";
type Enquiry = {
  _id: string; company: string; name: string; email: string; phone?: string; country: string;
  volume: string; services: string[]; message?: string; status: Status; monthlyValueAED?: number | null;
  notes?: string; nextActionAt?: string | null; history?: { at: string; status: Status; by?: string; note?: string }[];
  createdAt: string;
};

const LABEL: Record<Status, string> = { new: "New", contacted: "Contacted", proposal_sent: "Proposal sent", won: "Won", lost: "Lost" };
const VARIANT: Record<Status, string> = { new: "warning", contacted: "info", proposal_sent: "primary", won: "success", lost: "secondary" };
const STATUSES: Status[] = ["new", "contacted", "proposal_sent", "won", "lost"];
const fmt = (d?: string | null) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—");
const aed = (n?: number | null) => (n ? `AED ${Number(n).toLocaleString()}` : "—");
const isDue = (e: Enquiry) => !!e.nextActionAt && new Date(e.nextActionAt).getTime() <= Date.now() && !["won", "lost"].includes(e.status);

export default function AdminBusinessEnquiries() {
  const [tab, setTab] = useState<Status | "all">("all");
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [values, setValues] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState<Enquiry | null>(null);
  const [notes, setNotes] = useState("");
  const [value, setValue] = useState("");
  const [next, setNext] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch(`/api/admin/business-enquiries?status=${tab}`);
      const d = await r.json();
      if (d.ok) { setRows(d.enquiries); setCounts(d.counts || {}); setValues(d.values || {}); }
    } finally {
      setLoading(false);
    }
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  const openRow = (e: Enquiry) => {
    setOpen(e);
    setNotes(e.notes || "");
    setValue(e.monthlyValueAED ? String(e.monthlyValueAED) : "");
    setNext(e.nextActionAt ? e.nextActionAt.slice(0, 10) : "");
    setErr(null);
  };

  const save = async (extra: Record<string, any> = {}) => {
    if (!open) return;
    setSaving(true); setErr(null);
    try {
      const r = await fetch(`/api/admin/business-enquiries/${open._id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notes, monthlyValueAED: value === "" ? null : Number(value), nextActionAt: next || null, ...extra }),
      });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Save failed");
      setOpen(d.enquiry);
      load();
    } catch (e: any) {
      setErr(e?.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const pipeline = (values.new || 0) + (values.contacted || 0) + (values.proposal_sent || 0);

  return (
    <AdminLayout title="Business Enquiries">
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <div>
          <h1 className="h4 mb-0">Business Enquiries</h1>
          <div className="text-muted small">B2B leads from crossbordercart.com/business. Add the expected monthly value to see your pipeline.</div>
        </div>
        <Button size="sm" variant="outline-primary" onClick={load} disabled={loading}>Refresh</Button>
      </div>

      <Row className="g-3 mb-3">
        {STATUSES.map((s) => (
          <Col xs={6} md key={s}>
            <Card role="button" onClick={() => setTab(s)} className={`shadow-sm h-100 ${tab === s ? "border-primary" : ""}`}>
              <Card.Body className="py-3">
                <div className="text-muted small">{LABEL[s]}</div>
                <div className="fs-3 fw-bold">{counts[s] || 0}</div>
                {!!values[s] && <div className="small text-muted">{aed(values[s])}/mo</div>}
              </Card.Body>
            </Card>
          </Col>
        ))}
      </Row>
      <div className="small text-muted mb-3">Open pipeline: <strong>{aed(pipeline)}</strong> per month · Won: <strong>{aed(values.won)}</strong> per month</div>

      <Card className="shadow-sm">
        <Card.Body>
          <div className="d-flex flex-wrap gap-2 mb-3">
            {(["all", ...STATUSES] as (Status | "all")[]).map((t) => (
              <Button key={t} size="sm" variant={tab === t ? "dark" : "outline-secondary"} onClick={() => setTab(t)}>
                {t === "all" ? "All" : LABEL[t]}
              </Button>
            ))}
          </div>
          {loading ? (
            <div className="text-center py-4"><Spinner animation="border" size="sm" /></div>
          ) : (
            <div className="table-responsive">
              <Table hover className="align-middle mb-0">
                <thead><tr><th>Company</th><th>Country</th><th>Volume</th><th>Value / mo</th><th>Status</th><th>Next action</th><th>Received</th></tr></thead>
                <tbody>
                  {rows.length === 0 && <tr><td colSpan={7} className="text-center text-muted py-4">No enquiries here.</td></tr>}
                  {rows.map((e) => (
                    <tr key={e._id} role="button" onClick={() => openRow(e)}>
                      <td><div className="fw-semibold">{e.company}</div><div className="small text-muted">{e.name} · {e.email}</div></td>
                      <td>{e.country}</td>
                      <td className="small">{e.volume}</td>
                      <td>{aed(e.monthlyValueAED)}</td>
                      <td><Badge bg={VARIANT[e.status]}>{LABEL[e.status]}</Badge></td>
                      <td className={isDue(e) ? "text-danger fw-semibold small" : "small text-muted"}>{fmt(e.nextActionAt)}</td>
                      <td className="small text-muted">{fmt(e.createdAt)}</td>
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
              <Modal.Title className="h5">{open.company} <Badge bg={VARIANT[open.status]} className="ms-2">{LABEL[open.status]}</Badge></Modal.Title>
            </Modal.Header>
            <Modal.Body>
              <Row className="g-3 small mb-3">
                <Col md={6}>
                  <div className="text-muted">Contact</div>
                  <div className="fw-semibold">{open.name}</div>
                  <div><a href={`mailto:${open.email}`}>{open.email}</a></div>
                  {open.phone && <div><a href={`https://wa.me/${open.phone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer">{open.phone}</a> (WhatsApp)</div>}
                  <div>{open.country}</div>
                </Col>
                <Col md={6}>
                  <div className="text-muted">Needs</div>
                  <div>{open.volume}</div>
                  <div>{open.services?.length ? open.services.join(", ") : "No services selected"}</div>
                </Col>
                {open.message && <Col xs={12}><div className="text-muted">Message</div><div className="border rounded p-2 bg-light" style={{ whiteSpace: "pre-wrap" }}>{open.message}</div></Col>}
              </Row>

              <div className="d-flex flex-wrap gap-2 mb-3">
                {STATUSES.map((s) => (
                  <Button key={s} size="sm" disabled={saving} variant={open.status === s ? VARIANT[s] : `outline-${VARIANT[s]}`} onClick={() => save({ status: s })}>
                    {LABEL[s]}
                  </Button>
                ))}
              </div>

              <Row className="g-2">
                <Col md={6}>
                  <Form.Label className="small mb-1">Expected monthly value (AED)</Form.Label>
                  <Form.Control size="sm" type="number" min="0" value={value} onChange={(e) => setValue(e.target.value)} placeholder="e.g. 7000" />
                </Col>
                <Col md={6}>
                  <Form.Label className="small mb-1">Next action date</Form.Label>
                  <Form.Control size="sm" type="date" value={next} onChange={(e) => setNext(e.target.value)} />
                </Col>
                <Col xs={12}>
                  <Form.Label className="small mb-1">Notes</Form.Label>
                  <Form.Control size="sm" as="textarea" rows={4} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="What they need, prices discussed, objections…" />
                </Col>
              </Row>
              {err && <div className="alert alert-danger small mt-2 mb-0">{err}</div>}
              <div className="d-flex justify-content-end mt-3">
                <Button size="sm" variant="primary" disabled={saving} onClick={() => save()}>{saving ? "Saving…" : "Save"}</Button>
              </div>

              {!!open.history?.length && (
                <div className="small mt-3">
                  <div className="text-muted mb-1">History</div>
                  {open.history.slice().reverse().map((h, i) => (
                    <div key={i}>{fmt(h.at)} · {LABEL[h.status]}{h.by ? ` by ${h.by}` : ""}{h.note ? ` — ${h.note}` : ""}</div>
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
