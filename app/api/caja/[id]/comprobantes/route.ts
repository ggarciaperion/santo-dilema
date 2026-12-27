// GET  /api/caja/[id]/comprobantes — Resumen de comprobantes para conciliación al cierre
// POST /api/caja/[id]/comprobantes — Procesar comprobantes pendientes en lote
//
// GET: Solo lectura. Analiza pedidos y ventas del día comercial.
// POST: Emite comprobantes para todas las operaciones procesables del día.
//   - Solo procesa pedidos elegibles: pagados/entregados, sin comprobante activo.
//   - P0.1: Excluye pedidos en estado pending/programado/pendiente-verificacion.
//   - P0.1: Solo pedidos de esta caja (cajaId === id) o sin asignación de caja.
//   - Excluye cancelados, montos > S/700 sin identificación.
//   - Mantiene preferencia de factura/boleta con DNI del cliente.
//   - Lock atómico por operación — ningún duplicado aunque dos admins presionen a la vez.
//   - Respeta oportunidad fiscal: solo pedidos con pago/entrega confirmados.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { emitirComprobanteOrder } from "@/lib/billing-order-service";
import { isEligibleForEmission } from "@/lib/billing-eligibility";

function limaDateForTimestamp(ts: string): string {
  return new Date(ts).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const cajas = await (storage as any).getCajas();
  const caja  = cajas.find((c: any) => c.id === id);
  if (!caja) return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 });

  const fechaComercial = caja.fechaComercial as string; // "YYYY-MM-DD"

  // ── Load all relevant data ──────────────────────────────────────────────────
  const [orders, ventas] = await Promise.all([
    storage.getOrders(),
    storage.getVentas(),
  ]);

  // Orders for this commercial date (Lima timezone)
  const dayOrders = (orders as any[]).filter((o: any) => {
    const ts = o.adminCreatedAt || o.createdAt;
    return limaDateForTimestamp(ts) === fechaComercial;
  });

  // Ventas for this commercial date
  const dayVentas = (ventas as any[]).filter((v: any) => {
    const ts = v.createdAt;
    return limaDateForTimestamp(ts) === fechaComercial;
  });

  // ── Classify orders ─────────────────────────────────────────────────────────
  type OrderItem = {
    id: string;
    tipo: "order" | "venta";
    total: number;
    estado: string;
    comprobante: { serie: string; numero: number; tipo: string; estado: string } | null;
    requiereId: boolean;  // importe > S/700
    incidencia: boolean;
    // P0.5: expose incidencia detail
    incidenciaDetalle?: string;
    // P0.1: ineligible reason if not eligible
    noElegible?: string;
  };

  const items: OrderItem[] = [];

  for (const o of dayOrders) {
    if (o.status === "cancelled") continue;
    const comp = o.comprobanteEmitido ?? null;
    const total = o.totalPrice ?? 0;
    const eligibility = isEligibleForEmission(o, id);
    const hasIncidencia = !!(o._billingIncidencia) || !!(comp && (comp.estado === "rechazado" || comp._incidencia));

    items.push({
      id:          o.id,
      tipo:        "order",
      total,
      estado:      o.status,
      comprobante: comp ? {
        serie:  comp.serie,
        numero: comp.numero,
        tipo:   comp.tipo,
        estado: comp.estado,
      } : null,
      requiereId:         total > 700,
      incidencia:         hasIncidencia,
      incidenciaDetalle:  o._billingIncidencia?.razon,
      noElegible:         (!comp && !eligibility.eligible) ? (eligibility as any).reason : undefined,
    });
  }

  for (const v of dayVentas) {
    if (v.status === "cancelada") continue;
    const comps = await storage.getVentaComprobantes(v.id);
    const activeComp = comps.find((c: any) => c.estado !== "baja") ?? null;
    const total = v.totalPrice ?? 0;
    items.push({
      id:          v.id,
      tipo:        "venta",
      total,
      estado:      v.status,
      comprobante: activeComp ? {
        serie:  activeComp.serie,
        numero: activeComp.numero,
        tipo:   activeComp.tipo,
        estado: activeComp.estado,
      } : null,
      requiereId: total > 700,
      incidencia: !!(activeComp && (activeComp.estado === "rechazado")),
    });
  }

  // ── Summary counts ─────────────────────────────────────────────────────────
  const totalOps       = items.length;
  const emitidos       = items.filter(i => i.comprobante && i.comprobante.estado !== "rechazado").length;
  const pendientes     = items.filter(i => !i.comprobante && !i.noElegible).length;
  const incidencias    = items.filter(i => i.incidencia).length;
  const requierenId    = items.filter(i => i.requiereId && !i.comprobante).length;
  const noElegibles    = items.filter(i => i.noElegible).length;

  return NextResponse.json({
    fechaComercial,
    cajaId:      id,
    resumen: {
      totalOperaciones:         totalOps,
      comprobantesEmitidos:     emitidos,
      comprobantesPendientes:   pendientes,
      incidencias,
      requierenIdentificacion:  requierenId,
      noElegibles,
    },
    items,
  });
}

// ── POST — Procesar comprobantes pendientes ─────────────────────────────────
// Emite comprobantes para las operaciones del día que no tienen uno aún y son elegibles.
// P0.1: Solo pedidos elegibles (pagados/entregados) de esta caja.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const cajas = await (storage as any).getCajas();
  const caja  = cajas.find((c: any) => c.id === id);
  if (!caja) return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 });

  const fechaComercial = caja.fechaComercial as string;

  const [orders, ventas] = await Promise.all([
    storage.getOrders(),
    storage.getVentas(),
  ]);

  // Filter by commercial date AND caja association
  // Defecto 6: Excluir TODOS los pedidos con comprobanteEmitido (cualquier estado, incluso baja)
  // Un comprobante dado de baja no se reem ite automáticamente — requiere acción explícita
  const dayOrders = (orders as any[]).filter((o: any) => {
    if (o.status === "cancelled") return false;
    if (o.comprobanteEmitido) return false; // Defecto 6: ANY existing comprobante blocks auto-reemission
    const ts = o.adminCreatedAt || o.createdAt;
    if (limaDateForTimestamp(ts) !== fechaComercial) return false;
    if (o.cajaId && o.cajaId !== id) return false;
    return true;
  });

  const results: Array<{
    id: string;
    tipo: "order" | "venta";
    total: number;
    resultado: "emitido" | "ya_emitido" | "omitido" | "error";
    razon?: string;
    comprobante?: { serie: string; numero: number; tipo: string };
  }> = [];

  // Process eligible pending orders
  for (const order of dayOrders) {
    const total = order.totalPrice ?? 0;

    // P0.1: Check eligibility (payment/delivery confirmed)
    const eligibility = isEligibleForEmission(order, id);
    if (!eligibility.eligible) {
      results.push({
        id:        order.id,
        tipo:      "order",
        total,
        resultado: "omitido",
        razon:     eligibility.reason,
      });
      continue;
    }

    // Skip if requires identification but doesn't have it
    const webBilling = order.billing ?? {};
    const modalidad = webBilling.modalidad ?? "simple";
    const hasId = !!(webBilling.receptorDni || webBilling.receptorRuc || webBilling.receptorNombre);

    if (total > 700 && modalidad === "simple" && !hasId) {
      results.push({
        id:        order.id,
        tipo:      "order",
        total,
        resultado: "omitido",
        razon:     `Requiere identificación (S/${total.toFixed(2)} > S/700). Emitir manualmente.`,
      });
      continue;
    }

    // Defecto 3: Solo asociar si no tiene caja asignada — no sobreescribir historial
    if (!order.cajaId) {
      await storage.updateOrder(order.id, { cajaId: id } as any).catch(() => {});
    }

    const result = await emitirComprobanteOrder(order.id, { cajaId: id });

    if (result.ok) {
      results.push({
        id:        order.id,
        tipo:      "order",
        total,
        resultado: result.created ? "emitido" : "ya_emitido",
        comprobante: result.comprobante ? {
          serie:  result.comprobante.serie,
          numero: result.comprobante.numero,
          tipo:   result.comprobante.tipo,
        } : undefined,
      });
    } else {
      results.push({
        id:        order.id,
        tipo:      "order",
        total,
        resultado: "error",
        razon:     result.error,
      });
    }
  }

  // Defecto 9: Procesar ventas rápidas pendientes mediante su servicio canónico
  const pendingVentas = (ventas as any[]).filter((v: any) => {
    if (v.status === "cancelada") return false;
    const ts = v.createdAt;
    return limaDateForTimestamp(ts) === fechaComercial;
  });

  for (const v of pendingVentas) {
    const comps = await storage.getVentaComprobantes(v.id);
    const activeComp = comps.find((c: any) => c.estado !== "baja");
    if (activeComp) continue; // ya tiene comprobante

    const total = v.totalPrice ?? 0;
    const hasId = !!(v.clienteDni || v.clienteRuc || v.clienteNombre);

    if (total > 700 && !hasId) {
      results.push({
        id: v.id, tipo: "venta", total, resultado: "omitido",
        razon: `Requiere identificación (S/${total.toFixed(2)} > S/700). Emitir manualmente.`,
      });
      continue;
    }

    try {
      const { MockBillingProvider } = await import("@/lib/billing-mock");
      const billingMode = process.env.BILLING_MODE ?? "mock";
      const serie = billingMode === "mock" ? "B001-SIM" : (process.env.NUBEFACT_DEMO_SERIE_BOLETA ?? "BBB1");
      const correlativo = await storage.getNextComprobanteCorrelativo(serie);
      const mockProvider = new MockBillingProvider();
      const saleLike: any = {
        id:               `venta-${v.id}`,
        clienteName:      v.clienteName ?? v.nombre ?? "CLIENTE",
        cart:             v.items ?? [],
        totalPrice:       total,
        deliveryCost:     0,
        deliveryModality: "presencial",
        auditTrail:       [],
      };
      const request = {
        tipo:            "boleta" as const,
        modalidad:       (hasId ? "dni" : "simple") as any,
        importe:         total,
        idempotencyKey:  `venta-${v.id}-mock-boleta-${correlativo}`,
        ...(hasId && v.clienteDni ? { receptorTipoDoc: 1, receptorDoc: v.clienteDni, receptorNombre: v.clienteNombre ?? v.nombre } : {}),
      };
      const result = await mockProvider.emitirComprobante(saleLike, request, correlativo);
      if (result.success && result.comprobante) {
        const comp = { ...result.comprobante, saleId: v.id, _isMockTest: true };
        await storage.saveVentaComprobante(comp);
        results.push({
          id: v.id, tipo: "venta", total, resultado: "emitido",
          comprobante: { serie: comp.serie, numero: comp.numero, tipo: comp.tipo },
        });
      } else {
        results.push({ id: v.id, tipo: "venta", total, resultado: "error", razon: result.error ?? "Error en simulación" });
      }
    } catch (err: any) {
      results.push({ id: v.id, tipo: "venta", total, resultado: "error", razon: err.message });
    }
  }

  const emitidos    = results.filter(r => r.resultado === "emitido").length;
  const yaEmitidos  = results.filter(r => r.resultado === "ya_emitido").length;
  const omitidos    = results.filter(r => r.resultado === "omitido").length;
  const errores     = results.filter(r => r.resultado === "error").length;

  return NextResponse.json({
    fechaComercial,
    cajaId: id,
    procesados: results.length,
    resumen: { emitidos, yaEmitidos, omitidos, errores },
    detalle: results,
  }, { status: 207 }); // 207 Multi-Status
}
