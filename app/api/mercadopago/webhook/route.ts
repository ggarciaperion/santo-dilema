import { NextRequest, NextResponse } from "next/server";
import { verifyPaymentFromMp } from "@/lib/mp-payment-verifier";
import { storage } from "@/lib/storage";
import { emitirComprobanteOrder } from "@/lib/billing-order-service";

export async function POST(req: NextRequest) {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ received: true });
  }

  const { type, data } = body;

  if (type !== "payment" || !data?.id) {
    return NextResponse.json({ received: true });
  }

  try {
    const payment = await verifyPaymentFromMp(String(data.id));
    const paymentId = String(payment.id);

    const allOrders = await storage.getOrders();
    const order = (allOrders as any[]).find((o: any) => o.mpPaymentId === paymentId);

    if (!order) {
      console.log(`[WEBHOOK] No order found for mpPaymentId=${paymentId}`);
      return NextResponse.json({ received: true });
    }

    const prevStatus = order.status;
    let newStatus = prevStatus;

    if (payment.status === "approved" && prevStatus === "payment_pending") {
      newStatus = "pending"; // → operator confirms then dispatches
      order.status = newStatus;
      order.mpStatus = "approved";
      order.mpVerifiedAt = new Date().toISOString();
      await storage.saveOrder(order, allOrders);
      console.log(`[WEBHOOK] Payment ${paymentId} approved → order ${order.id} updated to ${newStatus}`);

      // Auto-emit comprobante for approved card payment
      emitirComprobanteOrder(order.id).catch((e: Error) =>
        console.error("[WEBHOOK] Auto-emit failed:", e.message)
      );
    } else if (
      (payment.status === "rejected" || payment.status === "cancelled") &&
      prevStatus === "payment_pending"
    ) {
      newStatus = "cancelado";
      order.status = newStatus;
      order.mpStatus = payment.status;
      order.mpVerifiedAt = new Date().toISOString();
      await storage.saveOrder(order, allOrders);
      console.log(`[WEBHOOK] Payment ${paymentId} ${payment.status} → order ${order.id} cancelled`);
    }
  } catch (err: any) {
    console.error("[WEBHOOK ERROR]", err.message);
  }

  return NextResponse.json({ received: true });
}
