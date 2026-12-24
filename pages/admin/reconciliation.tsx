// pages/admin/reconciliation.tsx — Stripe payments that arrived without a CBC reference
// (usually a Payment Link made in the Stripe dashboard). Nothing is assigned automatically:
// the admin links each one to an invoice / quote / Buy For Me order, or marks it not CBC.
import { useCallback, useEffect, useState } from "react";
import type { GetServerSideProps } from "next";
import { getSession } from "next-auth/react";
import { Alert, Badge, Button, Card, Col, Form, Modal, Row, Spinner, Table } from "react-bootstrap";
import AdminLayout from "@/components/AdminLayout";

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const session: any = await getSession(ctx);
  const role = session?.user?.role;
  if (!session) return { redirect: { destination: "/login?callbackUrl=/admin/reconciliation", permanent: false } };
  if (role !== "admin" && role !== "superadmin") return { redirect: { destination: "/dashboard", permanent: false } };
  return { props: {} };
};

type Kind = "invoice" | "quote" | "bfm";
type Item = {
  id: string; status: "open" | "matched" | "ignored"; amount: number; currency: string; paidAt: string;
  description?: string | null; customerName?: string | null; customerEmail?: string | null; customerPhone?: string | null;
  paymentIntentId?: string | null; checkoutSessionId?: string | null; paymentLinkId?: string | null; livemode: boolean;
  refunded?: number | null; hints?: Record<string, string> | null;
  matchedTo?: { kind: Kind; reference: string } | null; ignoreReason?: string | null; note?: string | null;
  resolvedBy?: string | null; resolvedAt?: string | null;
};
type Candidate = { kind: Kind; reference: string; amount: number; currency: string; status: string; label: string; email?: string | null; emailMatches: boolean; createdAt?: string };
type Preview = Candidate & { amountMatches: boolean; alreadyPaid: boolean };

const KIND_LABEL: Record<Kind, string> = { invoice: "Invoice", quote: "Shipping quote", bfm: "Buy For Me" };
const REF_HINT: Record<Kind, string> = { invoice: "INV-20261220-0003", quote: "Quote number", bfm: "Order number" };
const REASONS: [string, string][] = [
  ["not_cbc", "Not CBC revenue (other business / personal)"],
  ["duplicate", "Duplicate — customer paid twice (refund it in Stripe)"],
  ["test", "Test payment"],
  ["refunded", "Refunded in full"],
  ["other", "Other (add a note)"],
];
const money = (n: number, c: string) => `${c} ${n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (d?: string | null) => (d ? new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—");
const stripeUrl = (i: Item) => (i.paymentIntentId ? `https://dashboard.stripe.com/${i.livemode ? "" : "test/"}payments/${i.paymentIntentId}` : null);

export default function AdminReconciliation() {
  const [tab, setTab] = useState<"open" | "matched" | "ignored">("open");
  const [items, setItems] = useState<Item[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [openTotals, setOpenTotals] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);

  const [sel, setSel] = useState<Item | null>(null);
  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [mode, setMode] = useState<"match" | "ignore">("match");
  const [kind, setKind] = useState<Kind>("invoice");
  const [reference, setReference] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewErr, setPreviewErr] = useState<string | null>(null);
  const [allowMismatch, setAllowMismatch] = useState(false);
  const [reason, setReason] = useState("not_cbc");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const r = await fetch(`/api/admin/reconciliation?status=${tab}`);
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Failed to load");
      setItems(d.items); setCounts(d.counts); setOpenTotals(d.openTotals || {});
    } catch (e: any) {
      setError(e?.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, [tab]);
  useEffect(() => { load(); }, [load]);

  const open = async (i: Item) => {
    setSel(i); setCandidates(null); setMode("match"); setKind("invoice"); setReference(""); setPreview(null);
    setPreviewErr(null); setAllowMismatch(false); setReason("not_cbc"); setNote(""); setActionErr(null);
    if (i.status !== "open") return;
    try {
      const d = await (await fetch(`/api/admin/reconciliation/${i.id}`)).json();
      setCandidates(d.ok ? d.candidates : []);
    } catch { setCandidates([]); }
  };

  const doPreview = async (k = kind, ref = reference) => {
    if (!sel || !ref.trim()) return;
    setPreview(null); setPreviewErr(null); setAllowMismatch(false);
    const d = await (await fetch(`/api/admin/reconciliation/${sel.id}?kind=${k}&reference=${encodeURIComponent(ref.trim())}`)).json();
    if (d.ok) setPreview(d.target); else setPreviewErr(d.error || "Not found");
  };

  const pick = (c: Candidate) => { setKind(c.kind); setReference(c.reference); doPreview(c.kind, c.reference); };

  const submit = async (body: any, success: string) => {
    if (!sel) return;
    setBusy(true); setActionErr(null);
    try {
      const r = await fetch(`/api/admin/reconciliation/${sel.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Failed");
      setSel(null); setFlash(success); load();
    } catch (e: any) {
      setActionErr(e?.message || "Failed");
    } finally {
      setBusy(false);
    }
  };

  const confirmMatch = () => {
    if (!sel || !preview) return;
    const msg = `Link ${money(sel.amount, sel.currency)} paid by ${sel.customerName || sel.customerEmail || "this customer"} to ${KIND_LABEL[preview.kind]} ${preview.reference}?\n\nThis marks ${preview.reference} as PAID. It can't be undone here.`;
    if (!window.confirm(msg)) return;
    submit({ action: "match", kind: preview.kind, reference: preview.reference, allowAmountMismatch: allowMismatch, note }, `Linked to ${KIND_LABEL[preview.kind]} ${preview.reference} — it's now marked paid.`);
  };

  const openTotalText = Object.entries(openTotals).map(([c, n]) => money(n, c)).join(" + ");

  return (
    <AdminLayout title="Unmatched Payments">
      <div className="d-flex justify-content-between align-items-start flex-wrap gap-2 mb-3">
        <div>
          <h1 className="h4 mb-0">Unmatched Stripe payments</h1>
          <div className="text-muted small">Payments that reached Stripe without a CBC invoice, quote or Buy For Me order.</div>
        </div>
        <Button size="sm" variant="outline-primary" onClick={load} disabled={loading}>Refresh</Button>
      </div>

      <Alert variant="warning" className="small">
        <strong>Always create payment links in CBC Admin</strong> (Charges, a shipment&apos;s Bill button, a quote, or a Buy For Me order), not in the Stripe dashboard.
        CBC links carry the invoice reference, so the shipment is marked paid automatically and the revenue shows in the Business Dashboard.
        Stripe-dashboard payments are marked paid automatically only when certain (the payer&apos;s email belongs to a customer with exactly one unpaid invoice of that exact amount). The ones below weren&apos;t certain — you decide.
      </Alert>

      {flash && <Alert variant="success" className="small" dismissible onClose={() => setFlash(null)}>{flash}</Alert>}

      <Row className="g-3 mb-3">
        <Col sm={4}><Card body><div className="text-muted small">Waiting for review</div><div className="h4 mb-0">{counts.open ?? 0}</div>{openTotalText && <div className="small text-muted">{openTotalText}</div>}</Card></Col>
        <Col sm={4}><Card body><div className="text-muted small">Linked to CBC records</div><div className="h4 mb-0">{counts.matched ?? 0}</div></Card></Col>
        <Col sm={4}><Card body><div className="text-muted small">Marked not CBC</div><div className="h4 mb-0">{counts.ignored ?? 0}</div></Card></Col>
      </Row>

      <div className="d-flex gap-2 mb-2">
        {(["open", "matched", "ignored"] as const).map((t) => (
          <Button key={t} size="sm" variant={tab === t ? "primary" : "outline-secondary"} onClick={() => setTab(t)}>
            {t === "open" ? "To review" : t === "matched" ? "Linked" : "Not CBC"} {counts[t] ? <Badge bg="light" text="dark">{counts[t]}</Badge> : null}
          </Button>
        ))}
      </div>

      {error && <Alert variant="danger">{error}</Alert>}
      {loading ? (
        <div className="py-5 text-center"><Spinner animation="border" /></div>
      ) : items.length === 0 ? (
        <Card body className="text-center text-muted">{tab === "open" ? "Nothing to review — every Stripe payment matched a CBC record." : "None yet."}</Card>
      ) : (
        <Table responsive hover size="sm" className="align-middle bg-white">
          <thead><tr><th>Paid</th><th>Amount</th><th>Customer</th><th>What Stripe says</th><th>{tab === "open" ? "" : "Outcome"}</th><th /></tr></thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td className="small text-nowrap">{when(i.paidAt)}{!i.livemode && <Badge bg="secondary" className="ms-1">test</Badge>}</td>
                <td className="fw-semibold text-nowrap">{money(i.amount, i.currency)}{i.refunded ? <div><Badge bg="danger">refunded {money(i.refunded, i.currency)}</Badge></div> : null}</td>
                <td className="small">{i.customerName || "—"}<div className="text-muted">{i.customerEmail || ""}{i.customerPhone ? ` · ${i.customerPhone}` : ""}</div></td>
                <td className="small">{i.description || (i.paymentLinkId ? "Stripe Payment Link" : "Stripe payment")}</td>
                <td className="small">
                  {i.status === "matched" && i.matchedTo && <Badge bg="success">{KIND_LABEL[i.matchedTo.kind]} {i.matchedTo.reference}</Badge>}
                  {i.status === "ignored" && <Badge bg="secondary">{REASONS.find((r) => r[0] === i.ignoreReason)?.[1].split(" (")[0] || i.ignoreReason}</Badge>}
                  {i.resolvedBy && <div className="text-muted">{i.resolvedBy === "auto-match" ? "automatically" : i.resolvedBy}, {when(i.resolvedAt)}</div>}
                </td>
                <td className="text-end"><Button size="sm" variant={i.status === "open" ? "primary" : "outline-secondary"} onClick={() => open(i)}>{i.status === "open" ? "Review" : "View"}</Button></td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}

      <Modal show={!!sel} onHide={() => setSel(null)} size="lg">
        {sel && (
          <>
            <Modal.Header closeButton><Modal.Title className="h5">{money(sel.amount, sel.currency)} · {when(sel.paidAt)}</Modal.Title></Modal.Header>
            <Modal.Body>
              <Row className="small mb-3">
                <Col md={6}>
                  <div><strong>{sel.customerName || "Unknown name"}</strong></div>
                  <div>{sel.customerEmail || "no email"}{sel.customerPhone ? ` · ${sel.customerPhone}` : ""}</div>
                  <div className="text-muted">{sel.description || "No description"}</div>
                </Col>
                <Col md={6} className="text-md-end">
                  {stripeUrl(sel) && <a href={stripeUrl(sel)!} target="_blank" rel="noreferrer">Open in Stripe ↗</a>}
                  {sel.hints && <div className="text-muted mt-1">Stripe metadata: {Object.entries(sel.hints).map(([k, v]) => `${k}=${v}`).join(", ")}</div>}
                </Col>
              </Row>

              {sel.status !== "open" ? (
                <>
                  {sel.note && <p className="small"><strong>Note:</strong> {sel.note}</p>}
                  {sel.status === "ignored" && (
                    <Button size="sm" variant="outline-warning" disabled={busy} onClick={() => submit({ action: "reopen" }, "Reopened for review.")}>Reopen for review</Button>
                  )}
                  {sel.status === "matched" && <div className="small text-muted">Linked payments can&apos;t be unlinked here because the CBC record is already marked paid. Fix it on the record itself.</div>}
                </>
              ) : (
                <>
                  <div className="d-flex gap-2 mb-3">
                    <Button size="sm" variant={mode === "match" ? "primary" : "outline-secondary"} onClick={() => setMode("match")}>Link to a CBC record</Button>
                    <Button size="sm" variant={mode === "ignore" ? "primary" : "outline-secondary"} onClick={() => setMode("ignore")}>Not CBC revenue</Button>
                  </div>

                  {mode === "match" ? (
                    <>
                      <div className="small fw-semibold mb-1">Suggestions (same amount, unpaid — check before linking)</div>
                      {candidates === null ? <Spinner size="sm" animation="border" /> : candidates.length === 0 ? (
                        <div className="small text-muted mb-3">No unpaid CBC record with exactly this amount. Type the reference below.</div>
                      ) : (
                        <Table size="sm" className="small mb-3">
                          <tbody>
                            {candidates.map((c) => (
                              <tr key={c.kind + c.reference}>
                                <td>{KIND_LABEL[c.kind]} <strong>{c.reference}</strong>{c.emailMatches && <Badge bg="success" className="ms-1">same email</Badge>}</td>
                                <td>{c.label}</td>
                                <td className="text-muted">{c.email || ""}</td>
                                <td className="text-end"><Button size="sm" variant="outline-primary" onClick={() => pick(c)}>Use</Button></td>
                              </tr>
                            ))}
                          </tbody>
                        </Table>
                      )}

                      <Row className="g-2 align-items-end">
                        <Col sm={4}>
                          <Form.Label className="small mb-0">Type</Form.Label>
                          <Form.Select size="sm" value={kind} onChange={(e) => { setKind(e.target.value as Kind); setPreview(null); }}>
                            <option value="invoice">Invoice</option><option value="quote">Shipping quote</option><option value="bfm">Buy For Me</option>
                          </Form.Select>
                        </Col>
                        <Col sm={5}>
                          <Form.Label className="small mb-0">Reference</Form.Label>
                          <Form.Control size="sm" value={reference} placeholder={REF_HINT[kind]} onChange={(e) => { setReference(e.target.value); setPreview(null); }} onKeyDown={(e) => e.key === "Enter" && doPreview()} />
                        </Col>
                        <Col sm={3}><Button size="sm" variant="outline-primary" className="w-100" onClick={() => doPreview()} disabled={!reference.trim()}>Check</Button></Col>
                      </Row>

                      {previewErr && <Alert variant="danger" className="small mt-2 mb-0">{previewErr}</Alert>}
                      {preview && (
                        <Card body className="small mt-2">
                          <div><strong>{KIND_LABEL[preview.kind]} {preview.reference}</strong> — {preview.label}</div>
                          <div>Amount due: <strong>{money(preview.amount, preview.currency)}</strong> · status: {preview.status}{preview.email ? ` · ${preview.email}` : ""}</div>
                          {preview.alreadyPaid ? (
                            <Alert variant="danger" className="mt-2 mb-0">Already paid. Linking would count this money twice. If the customer paid twice, mark this one as Duplicate and refund it in Stripe.</Alert>
                          ) : !preview.amountMatches ? (
                            <Alert variant="warning" className="mt-2 mb-0">
                              Amount or currency differs from the payment ({money(sel.amount, sel.currency)}).
                              <Form.Check className="mt-1" id="mismatch" label="I've checked: link anyway (note required)" checked={allowMismatch} onChange={(e) => setAllowMismatch(e.target.checked)} />
                            </Alert>
                          ) : (
                            <div className="text-success mt-1">✓ Amount and currency match.</div>
                          )}
                        </Card>
                      )}
                    </>
                  ) : (
                    <Form.Group>
                      <Form.Label className="small mb-1">Reason</Form.Label>
                      {REASONS.map(([v, l]) => (
                        <Form.Check key={v} type="radio" id={`r-${v}`} name="reason" label={l} checked={reason === v} onChange={() => setReason(v)} className="small" />
                      ))}
                    </Form.Group>
                  )}

                  <Form.Group className="mt-3">
                    <Form.Label className="small mb-0">Note {(mode === "ignore" && reason === "other") || (mode === "match" && allowMismatch) ? "(required)" : "(optional)"}</Form.Label>
                    <Form.Control as="textarea" rows={2} size="sm" value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="e.g. paid via WhatsApp link for shipment to Nairobi" />
                  </Form.Group>
                  {actionErr && <Alert variant="danger" className="small mt-2 mb-0">{actionErr}</Alert>}
                </>
              )}
            </Modal.Body>
            {sel.status === "open" && (
              <Modal.Footer>
                <Button variant="outline-secondary" size="sm" onClick={() => setSel(null)}>Cancel</Button>
                {mode === "match" ? (
                  <Button size="sm" disabled={busy || !preview || preview.alreadyPaid || (!preview.amountMatches && (!allowMismatch || !note.trim()))} onClick={confirmMatch}>
                    {busy ? "Linking…" : "Link and mark paid"}
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" disabled={busy || (reason === "other" && !note.trim())} onClick={() => submit({ action: "ignore", reason, note }, "Marked as not CBC revenue.")}>
                    {busy ? "Saving…" : "Save"}
                  </Button>
                )}
              </Modal.Footer>
            )}
          </>
        )}
      </Modal>
    </AdminLayout>
  );
}
