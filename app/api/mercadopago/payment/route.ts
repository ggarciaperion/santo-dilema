import { NextRequest, NextResponse } from "next/server";
import { MercadoPagoConfig, Payment } from "mercadopago";
import { getMpAccessToken } from "@/lib/mp-config";

const client = new MercadoPagoConfig({
  accessToken: getMpAccessToken(),
});

export async function POST(req: NextRequest) {
  // Validate token is configured before attempting payment
  const token = getMpAccessToken();
  if (!token) {
    console.error("MP payment: access token not configured");
    return NextResponse.json(
      { error: "Método de pago no disponible. Contacta al negocio.", status: "error" },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();

    // Validate required fields
    if (!body.token || !body.payment_method_id || !body.transaction_amount) {
      return NextResponse.json(
        { error: "Datos de pago incompletos", status: "error" },
        { status: 400 }
      );
    }

    const amount = Number(body.transaction_amount);
    if (!Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { error: "Importe de pago inválido", status: "error" },
        { status: 400 }
      );
    }

    const payment = new Payment(client);

    const externalRef = typeof body.external_reference === 'string' && body.external_reference
      ? body.external_reference.slice(0, 256)
      : undefined;

    // Stable idempotency key based on external_reference (= intentId).
    // Using the same key on retries prevents MP from charging twice for the same intent.
    const idempotencyKey = externalRef
      ? `sd-pay-${externalRef}`
      : `sd-pay-${Date.now().toString(36)}`;

    const response = await payment.create({
      body: {
        token: body.token,
        issuer_id: body.issuer_id,
        payment_method_id: body.payment_method_id,
        transaction_amount: parseFloat(amount.toFixed(2)),
        installments: Number(body.installments) || 1,
        description: "Santo Dilema - Pedido",
        three_d_secure_mode: "optional",
        external_reference: externalRef,
        payer: {
          email: body.payer?.email || "cliente@santodilema.com",
          identification: body.payer?.identification,
        },
      },
      requestOptions: { idempotencyKey },
    } as any);

    console.log(`MP payment created: id=${response.id} status=${response.status} detail=${response.status_detail} ref=${externalRef}`);

    return NextResponse.json({
      status: response.status,
      status_detail: response.status_detail,
      id: response.id,
      external_reference: response.external_reference,
    });
  } catch (error: any) {
    // Log full error server-side, return generic message to client
    console.error("MP Payment error:", JSON.stringify(error, null, 2));
    const statusCode = error?.status ?? 500;
    return NextResponse.json(
      { error: "Error al procesar el pago con tarjeta. Intenta nuevamente.", status: "error", status_detail: "processing_error" },
      { status: statusCode >= 400 && statusCode < 600 ? statusCode : 500 }
    );
  }
}
