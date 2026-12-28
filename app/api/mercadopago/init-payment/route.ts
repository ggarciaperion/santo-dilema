import { NextRequest, NextResponse } from "next/server";
import { validateMpConfig } from "@/lib/mp-config";
import { createPaymentIntent } from "@/lib/mp-payment-intent";

export async function POST(req: NextRequest) {
  try {
    validateMpConfig();
  } catch {
    return NextResponse.json({ error: "Pago no disponible" }, { status: 503 });
  }

  let body: { cartItems?: unknown[]; totalAmount?: number } = {};
  try {
    body = await req.json();
  } catch {
    // body is optional for backward-compat
  }

  const cartItems: unknown[] = Array.isArray(body.cartItems) ? body.cartItems : [];
  // Server-side amount: use client-provided amount only as a hint;
  // the real validation happens in orders/route via verifyPaymentFromMp.
  // We store it here for the idempotency check.
  const serverAmount = typeof body.totalAmount === "number" && body.totalAmount > 0
    ? Math.round(body.totalAmount * 100) / 100  // 2-decimal safety
    : 0;

  try {
    const intent = await createPaymentIntent(serverAmount, cartItems);
    return NextResponse.json({
      externalReference: intent.externalReference,
      intentId: intent.id,
      serverAmount: intent.serverAmount,
      expiresAt: intent.paymentExpiresAt,
    });
  } catch (err: any) {
    console.error("[INIT-PAYMENT]", err?.message);
    if (err?.message?.startsWith("REDIS_REQUIRED")) {
      return NextResponse.json(
        { error: "El sistema de pagos no está disponible temporalmente. Contacta al negocio." },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "No se pudo iniciar el proceso de pago. Intenta nuevamente." },
      { status: 500 }
    );
  }
}
