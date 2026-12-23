// pages/api/admin/insights/index.ts — CBC business dashboard, calculated from real records.
// GET ?month=YYYY-MM (default: current month, Dubai time)
// Revenue = what customers paid for shipments. Profit = revenue − courier cost − courier
// adjustments − packaging, counted only on shipments where the courier cost is recorded.
// Buy For Me: only CBC's service fee is revenue (product and shipping deposit pass through).
import type { NextApiRequest, NextApiResponse } from "next";
import mongoose from "mongoose";
import dbConnect from "@/lib/dbConnect";
import { requireAdmin } from "@/lib/requireAdmin";
import { Shipment } from "@/lib/models/Shipment";
import UserModel from "@/lib/models/User";
import { ShippingQuoteRequest } from "@/lib/models/ShippingQuoteRequest";
import { BuyForMeOrder } from "@/lib/models/BuyForMeOrder";
import { BusinessEnquiry } from "@/lib/models/BusinessEnquiry";
import { UnmatchedPayment } from "@/lib/models/UnmatchedPayment";
import { Payment } from "@/lib/models/Payment";
import { channelLabel } from "@/lib/acquisition";

const DUBAI_OFFSET_MS = 4 * 3600 * 1000;

function monthRange(month?: string) {
  const now = new Date(Date.now() + DUBAI_OFFSET_MS);
  const m = /^(\d{4})-(\d{2})$/.exec(String(month || ""));
  const y = m ? Number(m[1]) : now.getUTCFullYear();
  const mo = m ? Number(m[2]) - 1 : now.getUTCMonth();
  const from = new Date(Date.UTC(y, mo, 1) - DUBAI_OFFSET_MS);
  const to = new Date(Date.UTC(y, mo + 1, 1) - DUBAI_OFFSET_MS);
  return { from, to, label: `${y}-${String(mo + 1).padStart(2, "0")}` };
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = await requireAdmin(req, res);
  if (!session) return;
  if (req.method !== "GET") {
    res.setHeader("Allow", ["GET"]);
    return res.status(405).json({ ok: false, error: "Method not allowed" });
  }
  await dbConnect();
  const { from, to, label } = monthRange(req.query.month as string);
  const inRange = { $gte: from, $lt: to };

  // ── Paid shipments this month (paidAt, or createdAt for older records without it)
  const shipments: any[] = await Shipment.find({
    isPaid: true,
    $or: [{ paidAt: inRange }, { paidAt: { $in: [null, undefined] }, createdAt: inRange }],
  })
    .select("+courierCostAED +courierAdjustmentAED +packagingCostAED +costNote trackingNumber invoiceNo priceAED userId customerEmail to.country to.city carrier paidAt createdAt pricingMode")
    .sort({ paidAt: -1, createdAt: -1 })
    .limit(1000)
    .lean();

  let revenue = 0, costedRevenue = 0, cost = 0, missingCost = 0;
  const byCountry: Record<string, { revenue: number; profit: number; count: number }> = {};
  const rows = shipments.map((s) => {
    const price = Number(s.priceAED || 0);
    const hasCost = s.courierCostAED != null;
    const totalCost = Number(s.courierCostAED || 0) + Number(s.courierAdjustmentAED || 0) + Number(s.packagingCostAED || 0);
    const profit = hasCost ? price - totalCost : null;
    revenue += price;
    if (hasCost) { costedRevenue += price; cost += totalCost; } else missingCost++;
    const c = s.to?.country || "Unknown";
    byCountry[c] = byCountry[c] || { revenue: 0, profit: 0, count: 0 };
    byCountry[c].revenue += price;
    byCountry[c].profit += profit || 0;
    byCountry[c].count++;
    return {
      _id: String(s._id),
      trackingNumber: s.trackingNumber,
      country: c,
      city: s.to?.city || "",
      carrier: s.carrier || "",
      paidAt: s.paidAt || s.createdAt,
      priceAED: r2(price),
      courierCostAED: s.courierCostAED ?? null,
      courierAdjustmentAED: s.courierAdjustmentAED ?? null,
      packagingCostAED: s.packagingCostAED ?? null,
      costNote: s.costNote || "",
      profitAED: profit == null ? null : r2(profit),
      marginPct: profit == null || !price ? null : Math.round((profit / price) * 1000) / 10,
    };
  });
  const profit = costedRevenue - cost;

  // ── Where paying customers came from: the invoice's own source (WhatsApp ref / admin's
  // choice), else the quote the shipment came from, else the customer's signup source.
  const invoiceNos = shipments.map((s) => s.invoiceNo).filter(Boolean);
  const shipIds = shipments.map((s) => s._id);
  const userIds = Array.from(new Set(shipments.map((s) => s.userId && String(s.userId)).filter(Boolean))) as string[];
  const [srcPays, srcQuotes, srcUsers]: any[][] = await Promise.all([
    invoiceNos.length ? Payment.find({ invoiceNo: { $in: invoiceNos } }).select("invoiceNo metadata.acquisition").lean() : [],
    shipIds.length ? ShippingQuoteRequest.find({ shipmentId: { $in: shipIds } }).select("shipmentId acquisition").lean() : [],
    userIds.length ? UserModel.find({ _id: { $in: userIds } }).select("+acquisition").lean() : [],
  ]);
  const acqByInvoice = new Map(srcPays.map((p) => [p.invoiceNo, p.metadata?.acquisition]));
  const acqByShipment = new Map(srcQuotes.map((q) => [String(q.shipmentId), q.acquisition]));
  const acqByUser = new Map(srcUsers.map((u) => [String(u._id), u.acquisition]));
  const byChannel: Record<string, { revenue: number; count: number; customers: Set<string> }> = {};
  const addChannel = (ch: string, amount: number, who?: string) => {
    byChannel[ch] = byChannel[ch] || { revenue: 0, count: 0, customers: new Set() };
    byChannel[ch].revenue += amount;
    byChannel[ch].count++;
    if (who) byChannel[ch].customers.add(who);
  };
  for (const s of shipments) {
    const a = acqByInvoice.get(s.invoiceNo) || acqByShipment.get(String(s._id)) || acqByUser.get(String(s.userId));
    addChannel(channelLabel(a), Number(s.priceAED || 0), s.userId ? String(s.userId) : s.customerEmail);
  }

  // ── Repeat customers: of this month's paying customers, how many have paid for 2+ shipments ever
  const payerIds = Array.from(new Set(shipments.map((s) => s.userId && String(s.userId)).filter(Boolean)));
  let repeatCustomers = 0;
  if (payerIds.length) {
    const counts = await Shipment.aggregate([
      { $match: { isPaid: true, userId: { $in: payerIds.map((id) => new mongoose.Types.ObjectId(id as string)) } } },
      { $group: { _id: "$userId", n: { $sum: 1 } } },
      { $match: { n: { $gte: 2 } } },
      { $count: "repeat" },
    ]);
    repeatCustomers = counts[0]?.repeat || 0;
  }

  // ── Quotes sent this month and what happened to them
  const quotes: any[] = await ShippingQuoteRequest.find({ "offer.quotedAt": inRange }).select("status lostReason totalAED").lean();
  const quotesSent = quotes.length;
  const quotesPaid = quotes.filter((q) => q.status === "paid").length;
  const lost: Record<string, number> = {};
  for (const q of quotes) {
    if (q.lostReason) {
      const reason = String(q.lostReason).split(":")[0].trim();
      lost[reason] = (lost[reason] || 0) + 1;
    }
  }
  const quoteRequests = await ShippingQuoteRequest.countDocuments({ createdAt: inRange });

  // ── Buy For Me
  const bfm: any[] = await BuyForMeOrder.find({ paidAt: inRange, status: { $ne: "cancelled" } }).select("offer totalAED acquisition email").lean();
  const bfmFees = bfm.reduce((t, o) => t + Number(o.offer?.serviceFeeAED || 0), 0);
  for (const o of bfm) addChannel(channelLabel(o.acquisition), Number(o.offer?.serviceFeeAED || 0), o.email); // only CBC's fee is revenue
  const bfmRequests = await BuyForMeOrder.countDocuments({ createdAt: inRange });

  // ── Signups and B2B
  const [signups, enquiries, wonEnquiries] = await Promise.all([
    UserModel.countDocuments({ createdAt: inRange }),
    BusinessEnquiry.countDocuments({ createdAt: inRange }),
    BusinessEnquiry.find({ status: "won" }).select("monthlyValueAED").lean(),
  ]);

  // ── Stripe payments with no CBC reference (all months): not in revenue until an admin links them.
  const unmatchedOpen: any[] = await UnmatchedPayment.aggregate([
    { $match: { status: { $in: ["open", "matching"] } } },
    { $group: { _id: "$currency", n: { $sum: 1 }, amountMinor: { $sum: "$amountMinor" } } },
  ]);

  return res.status(200).json({
    ok: true,
    month: label,
    unmatchedPayments: {
      count: unmatchedOpen.reduce((t, g) => t + g.n, 0),
      totals: unmatchedOpen.map((g) => ({ currency: g._id, amount: r2(g.amountMinor / 100) })),
    },
    kpis: {
      revenueAED: r2(revenue),
      grossProfitAED: r2(profit),
      marginPct: costedRevenue ? Math.round((profit / costedRevenue) * 1000) / 10 : null,
      paidShipments: shipments.length,
      avgProfitPerShipmentAED: shipments.length - missingCost ? r2(profit / (shipments.length - missingCost)) : null,
      shipmentsMissingCost: missingCost,
      payingCustomers: payerIds.length,
      repeatCustomers,
      signups,
      quoteRequests,
      quotesSent,
      quotesPaid,
      quoteConversionPct: quotesSent ? Math.round((quotesPaid / quotesSent) * 1000) / 10 : null,
      lostReasons: Object.entries(lost).sort((a, b) => b[1] - a[1]).map(([reason, n]) => ({ reason, n })),
      buyForMeRequests: bfmRequests,
      buyForMePaid: bfm.length,
      buyForMeFeesAED: r2(bfmFees),
      businessEnquiries: enquiries,
      wonB2BMonthlyAED: r2(wonEnquiries.reduce((t: number, e: any) => t + Number(e.monthlyValueAED || 0), 0)),
    },
    byChannel: Object.entries(byChannel)
      .map(([channel, v]) => ({ channel, revenueAED: r2(v.revenue), orders: v.count, customers: v.customers.size }))
      .sort((a, b) => b.revenueAED - a.revenueAED),
    topDestinations: Object.entries(byCountry)
      .map(([country, v]) => ({ country, revenueAED: r2(v.revenue), profitAED: r2(v.profit), count: v.count }))
      .sort((a, b) => b.revenueAED - a.revenueAED)
      .slice(0, 8),
    shipments: rows,
  });
}
