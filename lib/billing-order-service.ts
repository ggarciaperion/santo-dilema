// lib/billing-order-service.ts
//
// Servicio compartido para emisión de comprobantes de pedidos web (Orders).
//
// Usado por:
//   - POST /api/orders/[id]/comprobante  (emisión manual admin)
//   - PATCH /api/orders                  (auto-emisión post-pago)
//   - POST /api/caja/[id]/comprobantes   (procesamiento masivo pendientes)
//
// CONCURRENCIA:
//   En producción (Redis): Redis.SET NX EX 60 con ownerId único.
//   Lock usa valor único — solo el propietario puede liberarlo, aunque expire.
//   En desarrollo (archivos): In-memory Map con Promise chaining (idéntico a devSaleLocks).
//
// IDEMPOTENCIA (P0.2 FIX):
//   Después del lock, se re-verifica order.comprobanteEmitido.
//   Si ya existe y es del mismo tipo → se devuelve el existente.
//   Si ya existe y es de OTRO tipo  → 409 Conflict (no sobrescribir).
//
// ELEGIBILIDAD (P0.1):
//   isEligibleForEmission() verifica pago/entrega antes de emitir.

import { storage } from "@/lib/storage";
import { MockBillingProvider } from "@/lib/billing-mock";
import { createDemoProvider } from "@/lib/billing-nubefact";
import { checkDemoGuards, getNextDemoCorrelativo } from "@/lib/billing-demo";
import { getTaxConfigForDate } from "@/lib/sales-types";
import { isEligibleForEmission } from "@/lib/billing-eligibility";
import type { EmitComprobanteRequest } from "@/lib/sales-types";
import { redis as centralRedis } from "@/lib/redis-config";

// BILLING_MODE is read dynamically to allow test isolation via process.env
function getBillingMode() { return process.env.BILLING_MODE ?? "mock"; }
const BOLETA_SIMPLE_MAX = 700;

// Dev-only in-memory lock map (per-order)
const devOrderEmitLocks = new Map<string, Promise<void>>();

// ── P0.3 / Defecto 8: Production config validation — reforzada ───────────────
function validateProductionConfig(): { ok: true } | { ok: false; error: string } {
  if (getBillingMode() !== "production") return { ok: true };

  // Bloquear si hay credenciales DEMO presentes — verificar PRIMERO por seguridad
  if (process.env.NUBEFACT_DEMO_TOKEN) {
    return {
      ok: false,
      error: "NUBEFACT_DEMO_TOKEN presente junto con BILLING_MODE=production. Elimine credenciales DEMO antes de activar producción.",
    };
  }

  // Todas las credenciales requeridas (incluyendo Redis token)
  const required: Record<string, string> = {
    NUBEFACT_PROD_URL:          "URL de Nubefact producción",
    NUBEFACT_PROD_TOKEN:        "Token Nubefact producción",
    NUBEFACT_PROD_RUC:          "RUC emisor",
    NUBEFACT_PROD_RAZON_SOCIAL: "Razón social emisor",
    NUBEFACT_PROD_SERIE_BOLETA: "Serie boleta producción",
    NUBEFACT_PROD_SERIE_FACTURA:"Serie factura producción",
    UPSTASH_REDIS_REST_URL:     "Redis URL (obligatorio en producción)",
    UPSTASH_REDIS_REST_TOKEN:   "Redis Token (obligatorio en producción)",
  };
  for (const [key, label] of Object.entries(required)) {
    if (!process.env[key]) {
      return { ok: false, error: `Producción no configurada: falta ${label} (${key})` };
    }
  }

  // Verificar régimen tributario confirmado usando zona horaria Lima (no UTC)
  const limaDate = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const cfg = getTaxConfigForDate(limaDate);
  if (!cfg || !cfg.confirmed) {
    return {
      ok: false,
      error: `Régimen tributario no confirmado para ${limaDate} (Lima). Actualice confirmed=true en lib/sales-types.ts.`,
    };
  }

  return { ok: true };
}

// Convert web Order to Sale-like object compatible with billing providers
function orderToSale(order: any): any {
  // Web orders store items in completedOrders; fallback to cart for compatibility
  const rawItems = (order.completedOrders?.length ? order.completedOrders : null)
    ?? order.cart
    ?? [];
  const cart = rawItems.map((item: any) => ({
    id:             item.id ?? item.productId ?? "WEB",
    name:           item.name ?? "Producto",
    price:          item.price ?? item.finalPrice ?? item.originalPrice ?? 0,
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
    // If called from caja close, pass cajaId for association check
    cajaId?:          string;
  } = {}
): Promise<EmitResult> {

  // ── P0.3: Validate production config before acquiring lock ─────────────────
  const prodCheck = validateProductionConfig();
  if (!prodCheck.ok) {
    return { ok: false, error: prodCheck.error, status: 403 };
  }

  // ── ATOMIC LOCK (dev: in-memory chain; prod: Redis SETNX) ──────────────────
  const isRedisAvailable = !!centralRedis;

  if (isRedisAvailable) {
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

/** Prod: use Redis SETNX as distributed lock with safe owner-based release (P0.6) */
async function _emitWithRedisLock(orderId: string, opts: Parameters<typeof emitirComprobanteOrder>[1]): Promise<EmitResult> {
  const redis = centralRedis;
  if (!redis) {
    if (getBillingMode() === "production") {
      return { ok: false, error: "Redis no disponible. Emisión en producción requiere Redis.", status: 503 };
    }
    console.warn("⚠️ Redis no disponible — usando lock en memoria (solo seguro en instancia única)");
    return _emitWithDevLock(orderId, opts);
  }

  const lockKey = `billing-emit-lock:order-${orderId}`;
  // Unique owner ID: prevents phantom deletes when lock expires and another process acquires it
  const ownerId = `${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const acquired = await redis.set(lockKey, ownerId, { nx: true, ex: 60 });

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
    // Defecto 5: Compare-and-delete atómico via Lua — evita borrar lock de otro proceso
    try {
      const luaScript = `
        if redis.call("get", KEYS[1]) == ARGV[1] then
          return redis.call("del", KEYS[1])
        else
          return 0
        end
      `;
      await redis.eval(luaScript, [lockKey], [ownerId]);
    } catch {
      // Lock release failure is non-fatal — expira en 60s automáticamente
    }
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
    cajaId?:          string;
  }
): Promise<EmitResult> {

  const orders = await storage.getOrders();
  const order  = (orders as any[]).find((o: any) => o.id === orderId);
  if (!order) return { ok: false, error: "Pedido no encontrado", status: 404 };

  // ── P0.1: Eligibility check ───────────────────────────────────────────────
  // Note: "already emitted" is NOT blocked here — the post-lock idempotency check
  // handles that case with type-conflict detection (P0.2).
  // Only payment/delivery/cancellation eligibility is enforced here.
  const eligibility = isEligibleForEmission(order, opts.cajaId);
  if (!eligibility.eligible) {
    const hasActiveComp = order.comprobanteEmitido && order.comprobanteEmitido.estado !== "baja";
    if (hasActiveComp) {
      // Fall through to post-lock idempotency check — it handles same-type vs type-change
      // Don't short-circuit here: we need to compare tipo before deciding
    } else {
      // Real ineligibility: payment not confirmed, wrong caja, cancelled, etc.
      return { ok: false, error: (eligibility as any).reason, status: 409 };
    }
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

  // P0.2: Block type change — an active comprobante cannot be superseded by a different type
  if (existingComp && existingComp.estado !== "baja") {
    if (existingComp.tipo === tipo) {
      // Same type: idempotent — return existing
      return { ok: true, comprobante: existingComp, created: false };
    } else {
      // Different type: conflict — must baja first
      return {
        ok: false,
        error: `Comprobante activo (${existingComp.tipo} ${existingComp.serie}-${existingComp.numero}). Para cambiar tipo, solicite la baja primero mediante DELETE /api/orders/${orderId}/comprobante.`,
        status: 409,
      };
    }
  }
  if (opts.idempotencyKey && existingComp?.idempotencyKey === opts.idempotencyKey) {
    return { ok: true, comprobante: existingComp, created: false };
  }

  // ── EMIT ───────────────────────────────────────────────────────────────────
  const billingMode = getBillingMode();
  if (billingMode === "demo") {
    const guard = checkDemoGuards();
    if (!guard.ok) return { ok: false, error: guard.error ?? "DEMO guard", status: guard.status ?? 503 };

    const serie = tipo === "factura"
      ? (process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1")
      : (process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1");

    // Defecto 4: Verificar reserva activa antes de obtener nuevo correlativo (DEMO)
    const demoReserva = freshOrder?._emisionReserva as any;
    const hasDemoReserva =
      demoReserva?.estado === "en_proceso" &&
      demoReserva?.tipo   === tipo         &&
      demoReserva?.serie  === serie        &&
      demoReserva?.correlativo > 0;

    let demoCorrelativo: number;
    if (hasDemoReserva) {
      demoCorrelativo = demoReserva.correlativo;
      console.log(`♻️ DEMO: Reutilizando correlativo ${demoCorrelativo} para order=${orderId} (reintento)`);
    } else {
      demoCorrelativo = await getNextDemoCorrelativo(serie);
    }

    const idempKey = opts.idempotencyKey
      ?? demoReserva?.idempotencyKey
      ?? `order-${orderId}-demo-${tipo}-${demoCorrelativo}`;
    const request: EmitComprobanteRequest = {
      tipo, modalidad: modalidad as any, importe, idempotencyKey: idempKey,
      ...(receptorTipoDoc !== 0 ? { receptorTipoDoc, receptorDoc, receptorNombre } : {}),
    };

    // Defecto 4: Persistir reserva ANTES de llamar — sin .catch(): si falla, no emitir
    await storage.updateOrder(orderId, {
      _emisionReserva: { tipo, serie, correlativo: demoCorrelativo, idempotencyKey: idempKey, estado: "en_proceso", startedAt: new Date().toISOString() }
    } as any);

    const result = await createDemoProvider().emitirComprobante(saleLike, request, demoCorrelativo);
    await storage.updateOrder(orderId, { _emisionReserva: null } as any).catch(() => {});

    if (!result.success || !result.comprobante) {
      return { ok: false, error: result.error ?? "Error DEMO", status: 500 };
    }
    const comp = { ...result.comprobante, _isDemoTest: true };
    const updated = await storage.updateOrder(orderId, { comprobanteEmitido: comp } as any);
    if (!updated) return { ok: false, error: "No se pudo guardar el comprobante DEMO (pedido no encontrado)", status: 500 };
    return { ok: true, comprobante: comp, created: true };
  }

  // ── PRODUCTION (P0.3) ──────────────────────────────────────────────────────
  if (billingMode === "production") {
    const { createProdProvider } = await import("@/lib/billing-nubefact");
    const prodSerie = tipo === "factura"
      ? (process.env.NUBEFACT_PROD_SERIE_FACTURA!)
      : (process.env.NUBEFACT_PROD_SERIE_BOLETA!);

    // Defecto 4: Verificar reserva activa antes de obtener nuevo correlativo (PRODUCTION)
    const prodReserva = freshOrder?._emisionReserva as any;
    const hasProdReserva =
      prodReserva?.estado === "en_proceso" &&
      prodReserva?.tipo   === tipo         &&
      prodReserva?.serie  === prodSerie    &&
      prodReserva?.correlativo > 0;

    let prodCorrelativo: number;
    if (hasProdReserva) {
      prodCorrelativo = prodReserva.correlativo;
      console.log(`♻️ PROD: Reutilizando correlativo ${prodCorrelativo} para order=${orderId} (reintento)`);
    } else {
      prodCorrelativo = await storage.getNextComprobanteCorrelativo(prodSerie);
    }

    const idempKey = opts.idempotencyKey
      ?? prodReserva?.idempotencyKey
      ?? `order-${orderId}-prod-${tipo}-${prodCorrelativo}`;
    const request: EmitComprobanteRequest = {
      tipo, modalidad: modalidad as any, importe, idempotencyKey: idempKey,
      ...(receptorTipoDoc !== 0 ? { receptorTipoDoc, receptorDoc, receptorNombre } : {}),
    };

    // Defecto 4: Persistir reserva ANTES de llamar — sin .catch(): si falla, no emitir
    await storage.updateOrder(orderId, {
      _emisionReserva: { tipo, serie: prodSerie, correlativo: prodCorrelativo, idempotencyKey: idempKey, estado: "en_proceso", startedAt: new Date().toISOString() }
    } as any);

    const result = await createProdProvider().emitirComprobante(saleLike, request, prodCorrelativo);
    await storage.updateOrder(orderId, { _emisionReserva: null } as any).catch(() => {});

    if (!result.success || !result.comprobante) {
      return { ok: false, error: result.error ?? "Error Nubefact producción", status: 500 };
    }
    const updated = await storage.updateOrder(orderId, { comprobanteEmitido: result.comprobante } as any);
    if (!updated) return { ok: false, error: "No se pudo guardar el comprobante de producción (pedido no encontrado)", status: 500 };
    return { ok: true, comprobante: result.comprobante, created: true };
  }

  // ── MOCK (default) ─────────────────────────────────────────────────────────
  // Guard: in production environment, mock billing must not create fake fiscal documents.
  // The order is already recorded; only comprobante emission is deferred.
  if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_TARGET_ENV === "production") {
    return {
      ok: false,
      error: "BILLING_MOCK_PROD_SKIP: comprobante pendiente de emisión fiscal. Configure BILLING_MODE=production para emitir comprobantes reales.",
      status: 503,
    };
  }

  const serie = tipo === "factura" ? "F001-SIM" : "B001-SIM";

  // Defecto 4: Verificar reserva activa antes de obtener nuevo correlativo
  // Evita consumir un número extra si el intento anterior timeouteó
  const existingReserva = freshOrder?._emisionReserva as any;
  const hasActiveReserva =
    existingReserva?.estado === "en_proceso" &&
    existingReserva?.tipo   === tipo         &&
    existingReserva?.serie  === serie        &&
    existingReserva?.correlativo > 0;

  let mockCorrelativo: number;
  if (hasActiveReserva) {
    mockCorrelativo = existingReserva.correlativo;
    console.log(`♻️ Reutilizando correlativo ${mockCorrelativo} para order=${orderId} (reintento)`);
  } else {
    mockCorrelativo = await storage.getNextComprobanteCorrelativo(serie);
  }

  const idempKey = opts.idempotencyKey
    ?? existingReserva?.idempotencyKey
    ?? `order-${orderId}-mock-${tipo}-${mockCorrelativo}`;

  const request: EmitComprobanteRequest = {
    tipo, modalidad: modalidad as any, importe, idempotencyKey: idempKey,
    ...(receptorTipoDoc !== 0 ? { receptorTipoDoc, receptorDoc, receptorNombre } : {}),
  };

  // Defecto 4: Persistir reserva ANTES de llamar al proveedor — falla → NO emitir
  // No usar .catch() aquí: si no se puede persistir, no contactar al proveedor
  await storage.updateOrder(orderId, {
    _emisionReserva: {
      tipo, serie, correlativo: mockCorrelativo, idempotencyKey: idempKey,
      estado: "en_proceso", startedAt: new Date().toISOString(),
    }
  } as any);

  const result = await new MockBillingProvider().emitirComprobante(saleLike, request, mockCorrelativo);

  if (!result.success || !result.comprobante) {
    // Limpiar reserva en fallo del proveedor (no-fatal)
    await storage.updateOrder(orderId, { _emisionReserva: null } as any).catch(() => {});
    return { ok: false, error: "Error en simulación", status: 500 };
  }

  const comp = { ...result.comprobante, _isMockTest: true };
  // Guardar comprobante Y limpiar reserva en una sola operación (consistencia)
  await storage.updateOrder(orderId, { comprobanteEmitido: comp, _emisionReserva: null } as any);
  return { ok: true, comprobante: comp, created: true };
}
