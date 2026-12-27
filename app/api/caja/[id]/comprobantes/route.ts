// GET  /api/caja/[id]/comprobantes — Resumen de comprobantes para conciliación al cierre
// POST /api/caja/[id]/comprobantes — Procesar comprobantes pendientes en lote
//
// GET: Solo lectura. Analiza pedidos y ventas del día comercial.
// POST: Emite comprobantes para todas las operaciones procesables del día.
//   - Solo procesa pendientes (sin comprobanteEmitido / sin comprobante activo).
//   - Excluye cancelados, montos > S/700 sin identificación, e incidencias previas.
//   - Mantiene preferencia de factura/boleta con DNI del cliente.
//   - Lock atómico por operación — ningún duplicado aunque dos admins presionen a la vez.
//   - Respeta oportunidad fiscal: solo procesa operaciones del día comercial de la caja.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { emitirComprobanteOrder } from "@/lib/billing-order-service";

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
  };

  const items: OrderItem[] = [];

  for (const o of dayOrders) {
    if (o.status === "cancelled") continue; // cancelled orders excluded
    const comp = o.comprobanteEmitido ?? null;
    const total = o.totalPrice ?? 0;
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
      requiereId: total > 700,
      incidencia: !!(comp && (comp.estado === "rechazado" || comp._incidencia)),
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
  const pendientes     = items.filter(i => !i.comprobante).length;
  const incidencias    = items.filter(i => i.incidencia).length;
  const requierenId    = items.filter(i => i.requiereId && !i.comprobante).length;

  return NextResponse.json({
    fechaComercial,
    cajaId:      id,
    resumen: {
      totalOperaciones: totalOps,
      comprobantesEmitidos:   emitidos,
      comprobantesPendientes: pendientes,
      incidencias,
      requierenIdentificacion: requierenId,
    },
    items,
  });
}

// ── POST — Procesar comprobantes pendientes ─────────────────────────────────
// Emite comprobantes para las operaciones del día que no tienen uno aún.
// Responde con resumen de lo procesado (emitidos, omitidos, errores).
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

  // Orders for this commercial date, non-cancelled, without comprobante
  const pendingOrders = (orders as any[]).filter((o: any) => {
    if (o.status === "cancelled") return false;
    if (o.comprobanteEmitido) return false; // already has one
    const ts = o.adminCreatedAt || o.createdAt;
    return limaDateForTimestamp(ts) === fechaComercial;
  });

  const results: Array<{
    id: string;
    tipo: "order" | "venta";
    total: number;
    resultado: "emitido" | "ya_emitido" | "omitido" | "error";
    razon?: string;
    comprobante?: { serie: string; numero: number; tipo: string };
  }> = [];

  // Process pending orders
  for (const order of pendingOrders) {
    const total = order.totalPrice ?? 0;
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

    const result = await emitirComprobanteOrder(order.id);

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

  // Ventas: only process those without active comprobante
  // Note: venta comprobantes use a different storage path — they are managed via
  // POST /api/ventas/[id]/comprobante. We don't auto-emit here to avoid changing
  // venta billing state without admin review. We surface them as omitidos instead.
  const pendingVentas = (ventas as any[]).filter((v: any) => {
    if (v.status === "cancelada") return false;
    const ts = v.createdAt;
    return limaDateForTimestamp(ts) === fechaComercial;
  });

  for (const v of pendingVentas) {
    const comps = await storage.getVentaComprobantes(v.id);
    const activeComp = comps.find((c: any) => c.estado !== "baja");
    if (activeComp) continue; // already has comprobante, skip

    results.push({
      id:        v.id,
      tipo:      "venta",
      total:     v.totalPrice ?? 0,
      resultado: "omitido",
      razon:     "Ventas rápidas: usar 'Emitir comprobante' dentro de la venta para mantener trazabilidad individual.",
    });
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
