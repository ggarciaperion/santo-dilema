// lib/billing-order-service.ts
//
// Servicio compartido para emisión de comprobantes de pedidos web (Orders).
//
// Usado por:
//   - POST /api/orders/[id]/comprobante  (emisión manual admin)
//   - PATCH /api/orders                  (auto-emisión post-pago)
//   - POST /api/caja/[id]/comprobantes/procesar  (procesamiento masivo pendientes)
//
// CONCURRENCIA:
//   En producción (Redis): Redis.SETNX `billing-emit-lock:order-{id}` como reserva atómica
//   antes de llamar a Nubefact.  El lock expira en 60 s para recuperar timeouts.
//   En desarrollo (archivos): In-memory Map con Promise chaining (idéntico a devSaleLocks).
//
// IDEMPOTENCIA:
//   Después del lock, se re-verifica order.comprobanteEmitido.
//   Si ya existe y es del mismo tipo → se devuelve el existente.

import { storage } from "@/lib/storage";
import { MockBillingProvider } from "@/lib/billing-mock";
import { createDemoProvider } from "@/lib/billing-nubefact";
import { checkDemoGuards, getNextDemoCorrelativo } from "@/lib/billing-demo";
import type { EmitComprobanteRequest } from "@/lib/sales-types";

const BILLING_MODE = process.env.BILLING_MODE ?? "mock";
const BOLETA_SIMPLE_MAX = 700;

// Dev-only in-memory lock map (per-order)
const devOrderEmitLocks = new Map<string, Promise<void>>();

// Convert web Order to Sale-like object compatible with billing providers
function orderToSale(order: any): any {
  const cart = (order.cart ?? []).map((item: any) => ({
    id:             item.id ?? "WEB",
    name:           item.name ?? "Producto",
    price:          item.price ?? 0,
    qty:            item.qty ?? item.quantity ?? 1,
    commercialCode: item.commercialCode,
  }));
  const totalPrice = order.totalPrice ?? order.total ??
    cart.reduce((s: number, i: any) => s + i.price * i.qty, 0);
  return {
    id:               `order-${order.id}`,
    clienteName:      order.name ?? "CLIENTE WEB",
    cart,
    totalPrice,
    deliveryCost:     order.deliveryCost ?? 0,
    deliveryModality: order.address === "Recojo en tienda" ? "recojo" : "delivery-normal",
    auditTrail:       [],
  };
}

export type EmitResult =
  | { ok: true;  comprobante: any; created: boolean }
  | { ok: false; error: string;    status: number };

/**
 * Emite o recupera el comprobante de un pedido web.
 * Thread-safe mediante lock atómico (Redis SETNX en prod, in-memory en dev).
 *
 * @param orderId  ID del pedido
 * @param opts     Parámetros opcionales (tipo, modalidad, receptor, idempotencyKey)
 * @returns        EmitResult — comprobante emitido o recuperado, o error
 */
export async function emitirComprobanteOrder(
  orderId: string,
  opts: {
    tipo?:            "boleta" | "factura";
    modalidad?:       string;
    receptorTipoDoc?: number;
    receptorDoc?:     string;
    receptorNombre?:  string;
    idempotencyKey?:  string;
  } = {}
): Promise<EmitResult> {

  if (BILLING_MODE === "production") {
    return { ok: false, error: "Emisión en producción no activada.", status: 403 };
  }

  // ── ATOMIC LOCK (dev: in-memory chain; prod: Redis SETNX) ──────────────────
  const isProduction = !!process.env.UPSTASH_REDIS_REST_URL;

  if (isProduction) {
    return _emitWithRedisLock(orderId, opts);
  } else {
    return _emitWithDevLock(orderId, opts);
  }
}

/** Dev: serialize emissions per orderId using Promise chaining */
async function _emitWithDevLock(orderId: string, opts: Parameters<typeof emitirComprobanteOrder>[1]): Promise<EmitResult> {
  const existing = devOrderEmitLocks.get(orderId);
  let resolveLock!: () => void;
  const lockPromise = new Promise<void>(r => { resolveLock = r; });
  devOrderEmitLocks.set(orderId, lockPromise);

  try {
    if (existing) await existing; // wait for any in-flight emission on this orderId
    return await _doEmit(orderId, opts ?? {});
  } finally {
    resolveLock();
    // Clean up only if still our lock
    if (devOrderEmitLocks.get(orderId) === lockPromise) {
      devOrderEmitLocks.delete(orderId);
    }
  }
}

/** Prod: use Redis SETNX as distributed lock */
async function _emitWithRedisLock(orderId: string, opts: Parameters<typeof emitirComprobanteOrder>[1]): Promise<EmitResult> {
  // Dynamic import to avoid loading Redis in tests
  const { Redis } = await import("@upstash/redis");
  const redis = new Redis({
    url:   process.env.UPSTASH_REDIS_REST_URL!,
    token: process.env.UPSTASH_REDIS_REST_TOKEN!,
  });

  const lockKey = `billing-emit-lock:order-${orderId}`;
  // SETNX with 60s TTL — covers worst-case Nubefact latency + timeout
  const acquired = await redis.set(lockKey, "1", { nx: true, ex: 60 });

  if (!acquired) {
    // Lock contention: another request is emitting for this order.
    // Check idempotency: if a comprobante was already saved, return it.
    const orders = await storage.getOrders();
    const order  = (orders as any[]).find((o: any) => o.id === orderId);
    const existing = (order as any)?.comprobanteEmitido;
    if (existing && existing.estado !== "baja") {
      return { ok: true, comprobante: existing, created: false };
    }
    return { ok: false, error: "Otro proceso está emitiendo el comprobante. Reintenta en 5 segundos.", status: 429 };
  }

  try {
    return await _doEmit(orderId, opts ?? {});
  } finally {
    await redis.del(lockKey);
  }
}

/** Core emission logic (called under lock) */
async function _doEmit(
  orderId: string,
  opts: {
    tipo?:            "boleta" | "factura";
    modalidad?:       string;
    receptorTipoDoc?: number;
    receptorDoc?:     string;
    receptorNombre?:  string;
    idempotencyKey?:  string;
  }
): Promise<EmitResult> {

  const orders = await storage.getOrders();
  const order  = (orders as any[]).find((o: any) => o.id === orderId);
  if (!order) return { ok: false, error: "Pedido no encontrado", status: 404 };
  if (order.status === "cancelled") {
    return { ok: false, error: "No se puede emitir comprobante para pedido cancelado", status: 409 };
  }

  // Merge web billing preference as fallback
  const webBilling = (order.billing ?? {}) as Record<string, unknown>;
  const tipo     = opts.tipo     ?? (webBilling?.modalidad === "factura" ? "factura" : "boleta");
  const modalidad = opts.modalidad ?? (
    webBilling?.modalidad === "factura" ? "empresarial" :
    webBilling?.modalidad === "dni"     ? "dni" :
    "simple"
  );

  const saleLike = orderToSale(order);
  const importe  = saleLike.totalPrice;

  // S/700 enforcement
  if (tipo === "boleta" && modalidad === "simple" && importe > BOLETA_SIMPLE_MAX) {
    // Fall back to boleta with available receptor data, or return error
    const hasDni = !!(opts.receptorDoc ?? webBilling?.receptorDni);
    if (!hasDni) {
      return {
        ok: false,
        error: `Boleta sin identificación solo hasta S/${BOLETA_SIMPLE_MAX}. Use boleta con DNI o factura (pedido S/${importe.toFixed(2)}).`,
        status: 422,
      };
    }
  }

  const receptorTipoDoc = opts.receptorTipoDoc ??
    (tipo === "factura" ? 6 : modalidad === "dni" ? 1 : 0);
  const receptorDoc    = opts.receptorDoc    ?? (webBilling?.receptorDni as string | undefined)
                                             ?? (webBilling?.receptorRuc as string | undefined);
  const receptorNombre = opts.receptorNombre ?? (webBilling?.receptorNombre as string | undefined)
                                             ?? (webBilling?.receptorRazonSocial as string | undefined);

  // ── POST-LOCK IDEMPOTENCY CHECK ────────────────────────────────────────────
  // Re-read after acquiring lock (another request may have just emitted)
  const freshOrders = await storage.getOrders();
  const freshOrder  = (freshOrders as any[]).find((o: any) => o.id === orderId);
  const existingComp = freshOrder?.comprobanteEmitido as any | undefined;

  if (existingComp && existingComp.tipo === tipo && existingComp.estado !== "baja") {
    return { ok: true, comprobante: existingComp, created: false };
  }
  if (opts.idempotencyKey && existingComp?.idempotencyKey === opts.idempotencyKey) {
    return { ok: true, comprobante: existingComp, created: false };
  }

  // ── EMIT ───────────────────────────────────────────────────────────────────
  if (BILLING_MODE === "demo") {
    const guard = checkDemoGuards();
    if (!guard.ok) return { ok: false, error: guard.error ?? "DEMO guard", status: guard.status ?? 503 };

    const serie = tipo === "factura"
      ? (process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1")
      : (process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1");
    const correlativo = await getNextDemoCorrelativo(serie);
    const idempKey    = opts.idempotencyKey ?? `order-${orderId}-demo-${tipo}-${correlativo}`;
    const request: EmitComprobanteRequest = {
      tipo, modalidad: modalidad as any, importe, idempotencyKey: idempKey,
      ...(receptorTipoDoc !== 0 ? { receptorTipoDoc, receptorDoc, receptorNombre } : {}),
    };
    const result = await createDemoProvider().emitirComprobante(saleLike, request, correlativo);
    if (!result.success || !result.comprobante) {
      return { ok: false, error: result.error ?? "Error DEMO", status: 500 };
    }
    const comp = { ...result.comprobante, _isDemoTest: true };
    await storage.updateOrder(orderId, { comprobanteEmitido: comp } as any);
    return { ok: true, comprobante: comp, created: true };
  }

  // MOCK (default)
  const serie = tipo === "factura" ? "F001-SIM" : "B001-SIM";
  const mockCorrelativo = await storage.getNextComprobanteCorrelativo(serie);
  const idempKey = opts.idempotencyKey ?? `order-${orderId}-mock-${tipo}-${mockCorrelativo}`;
  const request: EmitComprobanteRequest = {
    tipo, modalidad: modalidad as any, importe, idempotencyKey: idempKey,
    ...(receptorTipoDoc !== 0 ? { receptorTipoDoc, receptorDoc, receptorNombre } : {}),
  };
  const result = await new MockBillingProvider().emitirComprobante(saleLike, request, mockCorrelativo);
  if (!result.success || !result.comprobante) {
    return { ok: false, error: "Error en simulación", status: 500 };
  }
  const comp = { ...result.comprobante, _isMockTest: true };
  await storage.updateOrder(orderId, { comprobanteEmitido: comp } as any);
  return { ok: true, comprobante: comp, created: true };
}
