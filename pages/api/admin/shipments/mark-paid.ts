// pages/api/admin/shipments/mark-paid.ts
import type { NextApiRequest, NextApiResponse } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/pages/api/auth/[...nextauth]";
import dbConnect from "@/lib/dbConnect";
import { Shipment } from "@/lib/models/Shipment";
import { sendShipmentNotification } from "@/lib/notifications/sendShipmentNotification";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const session = (await getServerSession(req, res, authOptions as any)) as any;

  if (!session?.user?.id || !["admin", "superadmin"].includes(session.user?.role || "")) {
    return res.status(403).json({ ok: false, error: "Forbidden" });
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ ok: false, error: "Method Not Allowed" });
  }

  const { shipmentId, isPaid, paymentMethod, manualPaymentRef } = req.body || {};
  const METHODS = ["stripe", "ziina", "bank_transfer", "cash", "other"];
  if (!shipmentId) {
    return res.status(400).json({ ok: false, error: "shipmentId required" });
  }

  await dbConnect();

  const paidFlag = Boolean(isPaid);

  const method = METHODS.includes(String(paymentMethod)) ? String(paymentMethod) : "other";
  const ref = String(manualPaymentRef || "").trim().slice(0, 200) || null;

  const $set: any = paidFlag
    ? { isPaid: true, paymentStatus: "paid", paidAt: new Date(), paymentMethod: method, manualPaymentRef: ref }
    : { isPaid: false, paymentStatus: "unpaid", paidAt: null, paymentMethod: "online", manualPaymentRef: null };

  const sh = await Shipment.findByIdAndUpdate(
    shipmentId,
    {
      $set,
      $push: {
        activity: {
          at: new Date(),
          type: "payment",
          payload: { by: session.user.email || session.user.id, paid: paidFlag, method: paidFlag ? method : null, ref },
        },
      },
    },
    { new: true }
  ).lean();
  if (!sh) {
    return res.status(404).json({ ok: false, error: "Shipment not found" });
  }

  if (paidFlag) {
    await sendShipmentNotification("payment_confirmed", {
      userId: (sh as any).userId,
      context: { trackingNumber: (sh as any).trackingNumber },
    });
  }

  return res.status(200).json({ ok: true, shipment: sh });
}
