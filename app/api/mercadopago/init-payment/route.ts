import { NextRequest, NextResponse } from "next/server";
import { validateMpConfig } from "@/lib/mp-config";
import { createPaymentIntent, PaymentIntentMeta } from "@/lib/mp-payment-intent";
import { isOpenNow, isScheduledTimeValid } from "@/lib/business-hours";
import { redis } from "@/lib/redis-config";

export async function POST(req: NextRequest) {
  // MP_CARD_ENABLED=false → tarjeta deshabilitada en este entorno
  const { isMpCardEnabled } = await import("@/app/api/mp-health/route");
  if (!isMpCardEnabled()) {
    return NextResponse.json({ error: "Pago con tarjeta no disponible en este momento." }, { status: 503 });
  }

  try {
    validateMpConfig();
  } catch {
    return NextResponse.json({ error: "Pago no disponible" }, { status: 503 });
  }

  let body: {
    cartItems?: unknown[];
    totalAmount?: number;
    customerData?: Record<string, unknown>;
    deliveryOption?: string;
    deliveryCost?: number;
    scheduledDate?: string;
    scheduledTime?: string;
    paymentMethod?: string;
  } = {};
  try {
    body = await req.json();
  } catch {
    // empty body is acceptable (backward-compat)
  }

  // ── P0.3: Business hours guard before initiating payment ─────────────────
  // Active only in production. Skipped in dev (VERCEL_ENV unset) and Preview (QA).
  const vercelEnv = process.env.VERCEL_ENV;
  if (vercelEnv === "production") {
    if (body.scheduledTime) {
      if (!isScheduledTimeValid(body.scheduledTime)) {
        return NextResponse.json(
          { error: "El horario programado debe estar entre las 18:00 y 23:00." },
          { status: 400 }
        );
      }
    } else if (!isOpenNow()) {
      return NextResponse.json(
        { error: "Los pedidos con tarjeta solo están disponibles de 18:00 a 23:00." },
        { status: 400 }
      );
    }
  }

  const cartItems: unknown[] = Array.isArray(body.cartItems) ? body.cartItems : [];
  const clientAmount = typeof body.totalAmount === "number" && body.totalAmount > 0
    ? Math.round(body.totalAmount * 100) / 100
    : 0;

  // ── P0.2: Server-side amount recalculation ────────────────────────────────
  // Load menuPrices from Redis to verify client-reported total.
  // If menuPrices unavailable (dev/test), fall back to clientAmount with a warning.
  let serverAmount = clientAmount;
  if (cartItems.length > 0 && clientAmount > 0) {
    try {
      let menuPrices: Record<string, number> | null = null;
      if (redis) {
        const raw = await redis.get<unknown>("menuPrices");
        if (raw && typeof raw === "object") {
          menuPrices = raw as Record<string, number>;
        } else if (typeof raw === "string") {
          menuPrices = JSON.parse(raw);
        }
      }

      if (menuPrices && Object.keys(menuPrices).length > 0) {
        const deliveryCost = typeof body.deliveryCost === "number" ? body.deliveryCost : 0;
        let computed = deliveryCost;
        for (const item of cartItems as Array<{ productId?: string; quantity?: number; finalPrice?: number }>) {
          const pid = item.productId;
          const qty = typeof item.quantity === "number" && item.quantity > 0 ? item.quantity : 1;
          const catalogPrice = pid && menuPrices[pid] != null ? menuPrices[pid] : null;
          // Use catalog price when available; fall back to item's own finalPrice
          const unitPrice = catalogPrice != null ? catalogPrice : (typeof item.finalPrice === "number" ? item.finalPrice : 0);
          computed += unitPrice * qty;
        }
        computed = Math.round(computed * 100) / 100;

        // If discrepancy > S/1.00, use server-computed amount and log
        if (Math.abs(computed - clientAmount) > 1.0) {
          console.warn(
            `[INIT-PAYMENT] Amount discrepancy: client=${clientAmount} computed=${computed}. Using computed.`
          );
          serverAmount = computed;
        } else {
          serverAmount = computed; // prefer server-computed even if close
        }
      } else {
        // menuPrices not seeded — use client amount (dev/early-deploy scenario)
        console.warn("[INIT-PAYMENT] menuPrices empty — using client totalAmount as serverAmount");
      }
    } catch (err: any) {
      console.error("[INIT-PAYMENT] Error computing server amount:", err?.message);
      // Non-fatal: fall through with clientAmount
    }
  }

  if (serverAmount <= 0) {
    return NextResponse.json(
      { error: "El importe del pedido no puede ser cero." },
      { status: 400 }
    );
  }

  const meta: PaymentIntentMeta = {
    cartItems,
    customerData: body.customerData,
    deliveryOption: body.deliveryOption,
    deliveryCost: typeof body.deliveryCost === "number" ? body.deliveryCost : undefined,
    scheduledDate: body.scheduledDate,
    scheduledTime: body.scheduledTime,
    paymentMethod: body.paymentMethod ?? "tarjeta-mp",
  };

  try {
    const intent = await createPaymentIntent(serverAmount, cartItems, meta);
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
