// pages/admin/payment-audit.tsx — historical reconciliation: every successful Stripe payment in a
// date range vs CBC's records vs GA4. The report changes nothing. Fixes are applied only when
// the admin ticks them and confirms, from a report less than 24 hours old.
import { useCallback, useEffect, useMemo, useState } from "react";
import type { GetServerSideProps } from "next";
import { getSession } from "next-auth/react";
import { Alert, Badge, Button, Card, Col, Form, Row, Spinner, Table } from "react-bootstrap";
import AdminLayout from "@/components/AdminLayout";

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  const session: any = await getSession(ctx);
  const role = session?.user?.role;
  if (!session) return { redirect: { destination: "/login?callbackUrl=/admin/payment-audit", permanent: false } };
  if (role !== "admin" && role !== "superadmin") return { redirect: { destination: "/dashboard", permanent: false } };
  return { props: {} };
};

type Action = "mark_paid" | "log_unmatched" | "send_ga4";
type Row = {
  key: string; paidAt: string; amount: number; currency: string; refunded: number; livemode: boolean;
  reference: { kind: string; ref: string; found: string } | null;
  cbc: { state: string; recordStatus?: string; note?: string };
  ga4: { state: string; transactionIds: string[] };
  issues: string[]; actions: Action[];
};
type Cur = { received: number; refunded: number; recordedInCbc: number; notInCbc: number; ga4Delivered: number; ga4CanSend: number; ga4TooOld: number };
type Report = {
  id: string; since: string; until: string; createdAt: string; createdBy?: string; livemode: boolean | null; truncated: boolean; canApply: boolean;
  summary: { payments: number; byCurrency: Record<string, Cur>; cbc: Record<string, number>; ga4: Record<string, number>; actions: Record<Action, number>; withIssues: number; paidInCbcNotInStripe: number };
  rows: Row[]; reverse: { invoiceNo: string; amount: number; currency: string; paidAt: string; stripePaymentIntentId: string }[];
  applied: { at: string; by?: string; key: string; action: string; outcome: string }[];
};
type ReportListItem = { id: string; since: string; until: string; createdAt: string; createdBy?: string; summary: Report["summary"] };

const CBC_LABEL: Record<string, [string, string]> = {
  recorded: ["Recorded", "success"],
  not_marked_paid: ["Not marked paid", "danger"],
  record_missing: ["CBC record missing", "danger"],
  unmatched_open: ["In Unmatched (to review)", "warning"],
  unmatched_matched: ["Linked by admin", "success"],
  unmatched_ignored: ["Marked not CBC", "secondary"],
  not_logged: ["No reference, not logged", "danger"],
};
const GA_LABEL: Record<string, [string, string]> = {
  delivered: ["Sent", "success"],
  can_send: ["Missing — can still send", "warning"],
  too_old: ["Missing — too old for GA4", "secondary"],
  not_needed: ["Not needed", "light"],
  invalid: ["Invalid data", "danger"],
};
const ACTION_LABEL: Record<Action, string> = {
  mark_paid: "Mark CBC record paid",
  log_unmatched: "Add to Unmatched Payments",
  send_ga4: "Send to GA4 (dated to payment)",
};
const money = (n: number, c = "AED") => `${c} ${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Dubai" });
const when = (d: string) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
const isoDay = (d: Date) => new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10);
const needsAttention = (r: Row) => r.actions.length > 0 || ["not_marked_paid", "record_missing", "not_logged", "unmatched_open"].includes(r.cbc.state) || r.issues.length > 0;

export default function PaymentAudit() {
  const [since, setSince] = useState(isoDay(new Date(Date.now() - 90 * 86400e3)));
  const [until, setUntil] = useState(isoDay(new Date()));
  const [list, setList] = useState<ReportListItem[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [running, setRunning] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"attention" | "fixes" | "all">("attention");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [applying, setApplying] = useState(false);
  const [results, setResults] = useState<{ key: string; action: string; ok: boolean; message: string }[] | null>(null);

  const loadList = useCallback(async () => {
    const d = await (await fetch("/api/admin/payment-audit")).json().catch(() => ({}));
    if (d.ok) setList(d.reports);
  }, []);
  const open = useCallback(async (id: string) => {
    setLoading(true); setError(null); setPicked({}); setResults(null);
    try {
      const d = await (await fetch(`/api/admin/payment-audit/${id}`)).json();
      if (!d.ok) throw new Error(d.error || "Failed to load");
      setReport(d.report);
    } catch (e: any) {
      setError(e?.message || "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { loadList(); }, [loadList]);

  const run = async () => {
    setRunning(true); setError(null);
    try {
      const r = await fetch("/api/admin/payment-audit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ since, until }) });
      const d = await r.json();
      if (!r.ok || !d.ok) throw new Error(d.error || "Failed");
      await loadList();
      await open(d.id);
    } catch (e: any) {
      setError(e?.message || "Failed");
    } finally {
      setRunning(false);
    }
  };

  const rows = useMemo(() => {
    const all = report?.rows || [];
    return filter === "all" ? all : filter === "fixes" ? all.filter((r) => r.actions.length) : all.filter(needsAttention);
  }, [report, filter]);

  const pickedItems = Object.entries(picked).filter(([, v]) => v).map(([k]) => { const [key, action] = k.split("|"); return { key, action: action as Action }; });
  const pickAll = (action: Action) => {
    const next = { ...picked };
    for (const r of report?.rows || []) if (r.actions.includes(action)) next[`${r.key}|${action}`] = true;
    setPicked(next);
  };

  const apply = async () => {
    if (!report || !pickedItems.length) return;
    const counts = pickedItems.reduce<Record<string, number>>((t, i) => ({ ...t, [i.action]: (t[i.action] || 0) + 1 }), {});
    const lines = Object.entries(counts).map(([a, n]) => `• ${ACTION_LABEL[a as Action]}: ${n}`).join("\n");
    if (!window.confirm(`Apply these fixes?\n\n${lines}\n\nEach payment is re-checked in Stripe first; anything already fixed is skipped. Customers are NOT emailed.`)) return;
    setApplying(true); setResults(null);
    try {
      const out: typeof results = [];
      for (let i = 0; i < pickedItems.length; i += 50) {
        const d = await (await fetch("/api/admin/payment-audit/apply", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reportId: report.id, items: pickedItems.slice(i, i + 50) }) })).json();
        if (!d.ok) throw new Error(d.error || "Failed");
        out.push(...d.results);
      }
      setResults(out); setPicked({});
    } catch (e: any) {
      setError(e?.message || "Failed");
    } finally {
      setApplying(false);
    }
  };

  const s = report?.summary;
  return (
    <AdminLayout title="Payment Audit">
      <h1 className="h4 mb-0">Payment audit</h1>
      <div className="text-muted small mb-3">Every successful Stripe payment in a date range, checked against CBC&apos;s records and Google Analytics. Running a report changes nothing.</div>

      <Card body className="mb-3">
        <Row className="g-2 align-items-end">
          <Col xs={6} md={2}><Form.Label className="small mb-0">From</Form.Label><Form.Control size="sm" type="date" value={since} onChange={(e) => setSince(e.target.value)} /></Col>
          <Col xs={6} md={2}><Form.Label className="small mb-0">To</Form.Label><Form.Control size="sm" type="date" value={until} onChange={(e) => setUntil(e.target.value)} /></Col>
          <Col md={2}><Button size="sm" onClick={run} disabled={running} className="w-100">{running ? <><Spinner size="sm" animation="border" /> Reading Stripe…</> : "Run report"}</Button></Col>
          <Col md={6}>
            {list.length > 0 && (
              <Form.Select size="sm" value={report?.id || ""} onChange={(e) => e.target.value && open(e.target.value)}>
                <option value="">Open an earlier report…</option>
                {list.map((r) => <option key={r.id} value={r.id}>{when(r.createdAt)} — {day(r.since)} to {day(r.until)} ({r.summary?.payments ?? 0} payments)</option>)}
              </Form.Select>
            )}
          </Col>
        </Row>
      </Card>

      {error && <Alert variant="danger">{error}</Alert>}
      {loading && <div className="py-5 text-center"><Spinner animation="border" /></div>}

      {report && s && !loading && (
        <>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-2">
            <div className="small text-muted">
              {day(report.since)} – {day(report.until)} · run {when(report.createdAt)}{report.createdBy ? ` by ${report.createdBy}` : ""} · {report.livemode === false ? <Badge bg="secondary">Stripe test mode</Badge> : "live Stripe"}
            </div>
            <a className="btn btn-sm btn-outline-secondary" href={`/api/admin/payment-audit/${report.id}?format=csv`}>Download CSV</a>
          </div>
          {report.truncated && <Alert variant="warning" className="small">Over 3,000 payments in this range — only the newest 3,000 were checked. Run shorter ranges.</Alert>}

          {Object.entries(s.byCurrency).map(([cur, c]) => (
            <Row className="g-2 mb-2" key={cur}>
              <Col md={2}><Card body className="h-100"><div className="small text-muted">Stripe received</div><div className="fw-semibold">{money(c.received, cur)}</div>{c.refunded ? <div className="small text-danger">refunded {money(c.refunded, cur)}</div> : null}</Card></Col>
              <Col md={2}><Card body className="h-100"><div className="small text-muted">Recorded in CBC</div><div className="fw-semibold text-success">{money(c.recordedInCbc, cur)}</div></Card></Col>
              <Col md={2}><Card body className="h-100"><div className="small text-muted">Not in CBC</div><div className={`fw-semibold ${c.notInCbc ? "text-danger" : ""}`}>{money(c.notInCbc, cur)}</div></Card></Col>
              <Col md={2}><Card body className="h-100"><div className="small text-muted">In GA4</div><div className="fw-semibold">{money(c.ga4Delivered, cur)}</div></Card></Col>
              <Col md={2}><Card body className="h-100"><div className="small text-muted">Missing in GA4, can still send</div><div className="fw-semibold text-warning">{money(c.ga4CanSend, cur)}</div></Card></Col>
              <Col md={2}><Card body className="h-100"><div className="small text-muted">Missing in GA4, too old</div><div className="fw-semibold text-secondary">{money(c.ga4TooOld, cur)}</div></Card></Col>
            </Row>
          ))}

          <Alert variant="light" className="small border">
            <strong>About GA4:</strong> Google only accepts a late purchase if it happened in the last 72 hours. Older missing purchases are <em>not</em> resent: GA4 would book them on today&apos;s date and distort your reports.
            For revenue before tracking went live, use the Business Dashboard (built from CBC&apos;s own records) instead of GA4.
          </Alert>

          {s.paidInCbcNotInStripe > 0 && (
            <Alert variant="warning" className="small">
              <strong>{s.paidInCbcNotInStripe} CBC invoice{s.paidInCbcNotInStripe > 1 ? "s" : ""} marked paid by Stripe</strong> but not found as a successful Stripe payment in this range (paid on a different date, a different Stripe account, or marked paid by hand):
              <ul className="mb-0 mt-1">{report.reverse.slice(0, 20).map((p) => <li key={p.invoiceNo}>{p.invoiceNo} — {money(p.amount / 1, p.currency)} · {day(p.paidAt)} · {p.stripePaymentIntentId}</li>)}</ul>
            </Alert>
          )}

          {results && (
            <Alert variant={results.every((r) => r.ok) ? "success" : "warning"} className="small" dismissible onClose={() => setResults(null)}>
              <strong>{results.filter((r) => r.ok).length} applied, {results.filter((r) => !r.ok).length} skipped.</strong>
              <ul className="mb-0 mt-1">{results.map((r) => <li key={r.key + r.action}>{r.ok ? "✓" : "✗"} {r.key} · {ACTION_LABEL[r.action as Action] || r.action}: {r.message}</li>)}</ul>
              <div className="mt-1">Run a new report to see the updated state.</div>
            </Alert>
          )}

          <div className="d-flex flex-wrap gap-2 align-items-center mb-2">
            {(["attention", "fixes", "all"] as const).map((f) => (
              <Button key={f} size="sm" variant={filter === f ? "primary" : "outline-secondary"} onClick={() => setFilter(f)}>
                {f === "attention" ? `Needs attention (${report.rows.filter(needsAttention).length})` : f === "fixes" ? `Has a proposed fix (${report.rows.filter((r) => r.actions.length).length})` : `All (${report.rows.length})`}
              </Button>
            ))}
            <span className="ms-auto" />
            {report.canApply ? (
              <>
                {(["mark_paid", "log_unmatched", "send_ga4"] as Action[]).map((a) => s.actions[a] ? <Button key={a} size="sm" variant="outline-primary" onClick={() => pickAll(a)}>Tick all: {ACTION_LABEL[a]} ({s.actions[a]})</Button> : null)}
                <Button size="sm" disabled={!pickedItems.length || applying} onClick={apply}>{applying ? "Applying…" : `Apply ${pickedItems.length || ""} selected`}</Button>
              </>
            ) : (
              <span className="small text-muted">Fixes can only be applied from a report less than 24 hours old — run a new one.</span>
            )}
          </div>

          {rows.length === 0 ? (
            <Card body className="text-center text-muted">{filter === "attention" ? "Nothing needs attention in this range. ✓" : "Nothing here."}</Card>
          ) : (
            <Table responsive hover size="sm" className="align-middle bg-white small">
              <thead><tr><th>Paid</th><th>Amount</th><th>Stripe</th><th>CBC record</th><th>CBC</th><th>GA4</th><th>Notes</th><th>Fix</th></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.key}>
                    <td className="text-nowrap">{when(r.paidAt)}</td>
                    <td className="text-nowrap fw-semibold">{money(r.amount, r.currency)}</td>
                    <td><a href={`https://dashboard.stripe.com/${r.livemode ? "" : "test/"}payments/${r.key}`} target="_blank" rel="noreferrer">{r.key.slice(0, 14)}…</a></td>
                    <td>{r.reference ? <>{r.reference.kind === "bfm" ? "Buy For Me" : r.reference.kind === "quote" ? "Quote" : "Invoice"} <strong>{r.reference.ref}</strong>{r.reference.found === "session" && <div className="text-muted">ref only on checkout</div>}</> : <span className="text-muted">none</span>}</td>
                    <td><Badge bg={CBC_LABEL[r.cbc.state]?.[1] || "secondary"}>{CBC_LABEL[r.cbc.state]?.[0] || r.cbc.state}</Badge>{r.cbc.recordStatus && r.cbc.state !== "recorded" && <div className="text-muted">status: {r.cbc.recordStatus}</div>}</td>
                    <td><Badge bg={GA_LABEL[r.ga4.state]?.[1] || "secondary"} text={r.ga4.state === "not_needed" ? "dark" : undefined}>{GA_LABEL[r.ga4.state]?.[0] || r.ga4.state}</Badge></td>
                    <td className="text-muted">{r.issues.join(" · ")}</td>
                    <td>
                      {r.actions.map((a) => (
                        <Form.Check key={a} id={`${r.key}-${a}`} className="text-nowrap" disabled={!report.canApply} label={ACTION_LABEL[a]}
                          checked={!!picked[`${r.key}|${a}`]} onChange={(e) => setPicked({ ...picked, [`${r.key}|${a}`]: e.target.checked })} />
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}

          {report.applied?.length > 0 && (
            <Card body className="small mt-3">
              <strong>Fixes applied from this report</strong>
              <ul className="mb-0 mt-1">{report.applied.map((a, i) => <li key={i}>{when(a.at)} · {a.by || "admin"} · {a.key} · {ACTION_LABEL[a.action as Action] || a.action}: {a.outcome}</li>)}</ul>
            </Card>
          )}
        </>
      )}
    </AdminLayout>
  );
}
