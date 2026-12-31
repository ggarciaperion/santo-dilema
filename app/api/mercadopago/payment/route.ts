import { NextRequest, NextResponse } from "next/server";
import { MercadoPagoConfig, Payment } from "mercadopago";
import { getMpAccessToken } from "@/lib/mp-config";
import { getPaymentIntent } from "@/lib/mp-payment-intent";
import { redis } from "@/lib/redis-config";
import { isMpCardEnabled } from "@/app/api/mp-health/route";

const client = new MercadoPagoConfig({
  accessToken: getMpAccessToken(),
});

export async function POST(req: NextRequest) {
  // MP_CARD_ENABLED=false → tarjeta deshabilitada; bloquear procesamiento además de init-payment
  if (!isMpCardEnabled()) {
    return NextResponse.json(
      { error: "Pago con tarjeta no disponible en este momento.", status: "error" },
      { status: 503 }
    );
  }

  const token = getMpAccessToken();
  if (!token) {
    console.error("MP payment: access token not configured");
    return NextResponse.json(
      { error: "Método de pago no disponible. Contacta al negocio.", status: "error" },
      { status: 503 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Cuerpo de solicitud inválido", status: "error" }, { status: 400 });
  }

  if (!body.token || !body.payment_method_id) {
    return NextResponse.json(
      { error: "Datos de pago incompletos", status: "error" },
      { status: 400 }
    );
  }

  // ── P0.5: intentId required — idempotency key derived from it ─────────────
  const intentId = typeof body.intentId === "string" ? body.intentId.trim() : "";
  if (!intentId) {
    return NextResponse.json(
      { error: "Referencia de intención de pago requerida.", status: "error" },
      { status: 400 }
    );
  }

  // ── P0.2: Load intent and use server-authorized amount ────────────────────
  const intent = await getPaymentIntent(intentId);
  if (!intent) {
    return NextResponse.json(
      { error: "La sesión de pago expiró. Reinicia el proceso.", status: "error" },
      { status: 400 }
    );
  }
  if (intent.status === "used") {
    return NextResponse.json(
      { error: "Este pago ya fue procesado.", status: "error" },
      { status: 409 }
    );
  }
  if (new Date(intent.paymentExpiresAt) < new Date()) {
    return NextResponse.json(
      { error: "La sesión de pago expiró. Reinicia el proceso.", status: "error" },
      { status: 400 }
    );
  }

  const serverAmount = intent.serverAmount;
  if (!serverAmount || serverAmount <= 0) {
    return NextResponse.json(
      { error: "Importe de pago inválido en la intención.", status: "error" },
      { status: 400 }
    );
  }

  // ── P0.5: Persist idempotency lock in Redis BEFORE calling MP API ──────────
  // Prevents double-charge when the browser retries the same request.
  const idempotencyKey = `sd-pay-${intentId}`;
  if (redis) {
    const isNewRequest = await redis.set(`sd:idem:${intentId}`, "1", {
      nx: true,
      ex: 7 * 24 * 3600,
    });
    if (!isNewRequest) {
      console.warn(`[PAYMENT] Duplicate payment attempt for intent=${intentId}`);
      return NextResponse.json(
        { error: "Este pago ya fue iniciado. Espera unos segundos e intenta nuevamente.", status: "error" },
        { status: 409 }
      );
    }
  }

  const externalRef = intent.externalReference;
  const payment = new Payment(client);

  try {
    const response = await payment.create({
      body: {
        token: body.token as string,
        issuer_id: body.issuer_id,
        payment_method_id: body.payment_method_id as string,
        transaction_amount: parseFloat(serverAmount.toFixed(2)),
        installments: Number(body.installments) || 1,
        description: "Santo Dilema - Pedido",
        three_d_secure_mode: "optional",
        external_reference: externalRef,
        payer: {
          email: (body.payer as any)?.email || "cliente@santodilema.com",
          identification: (body.payer as any)?.identification,
        },
      },
      requestOptions: { idempotencyKey },
    } as any);

    console.log(`MP payment: id=${response.id} status=${response.status} detail=${response.status_detail} ref=${externalRef} serverAmount=${serverAmount}`);

    return NextResponse.json({
      status: response.status,
      status_detail: response.status_detail,
      id: response.id,
      external_reference: response.external_reference,
    });
  } catch (error: any) {
    // Release idempotency lock on MP error so user can retry
    if (redis) {
      await redis.del(`sd:idem:${intentId}`).catch(() => {});
    }
    console.error("MP Payment error:", JSON.stringify(error, null, 2));
    const statusCode = error?.status ?? 500;
    return NextResponse.json(
      { error: "Error al procesar el pago con tarjeta. Intenta nuevamente.", status: "error", status_detail: "processing_error" },
      { status: statusCode >= 400 && statusCode < 600 ? statusCode : 500 }
    );
  }
}
