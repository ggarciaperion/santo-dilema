// ============================================================
// POST   /api/ventas/[id]/comprobante  — emit comprobante(s)
// GET    /api/ventas/[id]/comprobante  — list comprobantes
// DELETE /api/ventas/[id]/comprobante  — solicitar baja
// ============================================================
//
// IDEMPOTENCY (new in Fase 4B):
//   - Each comprobante emission has its own idempotencyKey (client-provided).
//   - POST with same key+saleId → returns existing comprobante (created=false).
//   - Multiple active comprobantes per sale are allowed (for split/division).
//   - Backward compat: if no idempotencyKey in body, use legacy single-active-per-venta check.
//
// DIVISION:
//   - Body: { dividir: true, comprobantes: [...] }
//   - Each sub-comprobante has its own idempotencyKey + importe.
//   - Sum of importes must equal sale.totalPrice.
//   - Division is restricted to mock mode (simulation only).
//
// BOLETA SIMPLE (consumidor final):
//   - modalidad: "simple" → receptorTipoDoc=0, receptorDoc="-"
//   - Validation: importe > S/700 requires identification (SUNAT rule).
//
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { billingService as billingProvider } from "@/lib/billing-service";
import { getBillingMode } from "@/lib/billing-service";
import { getNextDemoCorrelativo, checkDemoGuards } from "@/lib/billing-demo";
import type {
  EmitComprobanteRequest,
  EmitDivisionRequest,
  MockComprobante,
  BillingStatus,
  ComprobanteModalidad,
} from "@/lib/sales-types";

// S/700 threshold — boleta simple without identification (SUNAT rule)
const BOLETA_SIMPLE_MAX = 700;

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

// Compute billingStatus from all active comprobantes for a sale
function computeBillingStatus(totalPrice: number, comprobantes: MockComprobante[]): BillingStatus {
  const active = comprobantes.filter((c) => c.estado !== "baja");
  if (active.length === 0) return "pendiente";

  const hasPendiente = active.some((c) => c.estado === "pendiente");
  if (hasPendiente) return "pendiente_confirmacion";

  const hasRechazado = active.some((c) => c.estado === "rechazado");
  if (hasRechazado) return "incidencia";

  const totalDocumentado = active.reduce((s, c) => s + (c.montoTotal ?? 0), 0);
  const diff = Math.abs(totalDocumentado - totalPrice);
  if (diff <= 0.01) return "documentada";
  if (totalDocumentado > 0) return "parcial";
  return "pendiente";
}

// Get the correct serie for the billing mode + tipo
function getSerie(tipo: string): string {
  const mode = getBillingMode();
  if (mode === "demo") {
    return tipo === "factura"
      ? (process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "F001")
      : (process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "B001");
  }
  if (mode === "production") {
    return tipo === "factura"
      ? (process.env.NUBEFACT_PROD_SERIE_FACTURA ?? "F001")
      : (process.env.NUBEFACT_PROD_SERIE_BOLETA  ?? "B001");
  }
  // mock (y legacy "nubefact")
  return tipo === "factura" ? "F001-SIM" : "B001-SIM";
}

// ── POST — Emit comprobante(s) ─────────────────────────────────────────────

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const ventas = await storage.getVentas();
  const sale = ventas.find((v: any) => v.id === id);
  if (!sale) return NextResponse.json({ error: "Venta no encontrada" }, { status: 404 });
  if (sale.status === "cancelada") return NextResponse.json({ error: "Venta cancelada" }, { status: 409 });

  // En producción con BILLING_MODE=mock: no emitir comprobantes simulados.
  // La venta queda registrada; el comprobante real se emitirá al activar BILLING_MODE=production.
  const isProduction = process.env.VERCEL_ENV === "production" || process.env.VERCEL_TARGET_ENV === "production";
  if (isProduction && getBillingMode() === "mock") {
    return NextResponse.json(
      { error: "BILLING_MOCK_PROD_SKIP: emisión de comprobantes desactivada en producción hasta configurar BILLING_MODE=production." },
      { status: 503 }
    );
  }

  // En BILLING_MODE=demo, aplicar los mismos guards que los endpoints comprobante-demo:
  // NUBEFACT_DEMO_ENABLED=true, fecha≤2026-12-31, credenciales presentes.
  if (getBillingMode() === "demo") {
    const guard = checkDemoGuards();
    if (!guard.ok) {
      return NextResponse.json({ error: guard.error }, { status: guard.status });
    }
  }

  let body: Partial<EmitComprobanteRequest & EmitDivisionRequest> = {};
  try { body = await req.json(); } catch { /* defaults apply */ }

  // ── DIVISION MODE ──────────────────────────────────────────────────────────
  if ((body as any).dividir === true) {
    return handleDivision(req, sale, body as EmitDivisionRequest, id);
  }

  // ── SINGLE COMPROBANTE ─────────────────────────────────────────────────────
  const request = body as Partial<EmitComprobanteRequest>;
  const tipo = request.tipo ?? (sale.requiereFactura ? "factura" : "boleta");
  const importe = request.importe ?? sale.totalPrice;

  // Auto-detect modalidad from sale fields when not explicitly provided in body.
  // Priority: body > sale.clienteRuc (factura) > sale.clienteDni (boleta-dni) > simple
  let modalidad: ComprobanteModalidad;
  if (request.modalidad) {
    modalidad = request.modalidad;
  } else if (tipo === "factura") {
    modalidad = "empresarial";
  } else {
    const hasDni = sale.clienteDni?.trim();
    modalidad = hasDni ? "dni" : "simple";
  }

  // Auto-resolve receptor from sale when not in body
  const ruc    = sale.clienteRuc?.trim() || "";
  const dni    = sale.clienteDni?.trim() || "";
  const nombre = sale.clienteRazonSocial?.trim() || sale.clienteName?.trim() || "";
  const autoReceptorTipoDoc = modalidad === "simple" ? 0 : modalidad === "dni" ? 1 : 6;
  const autoReceptorDoc     = modalidad === "simple" ? "-"
    : modalidad === "empresarial" ? (ruc || request.receptorDoc || "-")
    : (dni || request.receptorDoc || "-");
  const autoReceptorNombre  = modalidad === "simple" ? "-" : (nombre || request.receptorNombre || "-");

  // S/700 rule: boleta simple without identification
  if (tipo === "boleta" && modalidad === "simple" && importe > BOLETA_SIMPLE_MAX) {
    return NextResponse.json(
      { error: `Boletas sin identificación solo hasta S/${BOLETA_SIMPLE_MAX}. Para importes mayores, use boleta con DNI o factura.` },
      { status: 422 }
    );
  }

  const existing = await storage.getVentaComprobantes(id);

  // ── Idempotency (new: per key; legacy: per sale) ──────────────────────────
  if (request.idempotencyKey) {
    const byKey = existing.find(
      (c: any) => c.idempotencyKey === request.idempotencyKey && c.estado !== "baja"
    );
    if (byKey) return NextResponse.json({ comprobante: byKey, created: false }, { status: 200 });
  } else {
    // Legacy behavior: one active comprobante per sale
    const activeComp = existing.find((c: any) => c.estado !== "baja");
    if (activeComp) return NextResponse.json({ comprobante: activeComp, created: false }, { status: 200 });
  }

  const enrichedRequest: EmitComprobanteRequest = {
    ...request,
    tipo,
    modalidad,
    importe,
    receptorTipoDoc: request.receptorTipoDoc ?? autoReceptorTipoDoc,
    receptorDoc:     request.receptorDoc     ?? autoReceptorDoc,
    receptorNombre:  request.receptorNombre  ?? autoReceptorNombre,
  };

  const serie = getSerie(tipo);
  // In DEMO mode use the DEMO counter (correlativo:DEMO:serie) to stay in sync with
  // the demo-test endpoints and avoid colliding with previously emitted numbers.
  const correlativo = getBillingMode() === "demo"
    ? await getNextDemoCorrelativo(serie)
    : await storage.getNextComprobanteCorrelativo(serie);

  const result = await billingProvider.emitirComprobante(sale, enrichedRequest, correlativo);

  if (!result.success || !result.comprobante) {
    return NextResponse.json({ error: result.error ?? "Error al emitir" }, { status: 500 });
  }

  await storage.saveVentaComprobante(result.comprobante);

  // Update sale: billingStatus + legacy comprobanteId + audit
  const allComps = await storage.getVentaComprobantes(id);
  const billingStatus = computeBillingStatus(sale.totalPrice, allComps);
  const auditEntry = {
    ts: new Date().toISOString(),
    event: "comprobante_emitido",
    actor: getActor(req),
    meta: { comprobanteId: result.comprobante.id, tipo, serie, numero: correlativo, modalidad },
  };
  await storage.updateVenta(id, {
    comprobanteId: sale.comprobanteId ?? result.comprobante.id, // keep first, don't overwrite
    billingStatus,
    auditTrail: [...(sale.auditTrail || []), auditEntry],
  });

  return NextResponse.json({ comprobante: result.comprobante, created: true }, { status: 201 });
}

// ── Division handler ───────────────────────────────────────────────────────

async function handleDivision(
  req: NextRequest,
  sale: any,
  body: EmitDivisionRequest,
  id: string
) {
  // Division only in mock mode (Bloque 6 — real division pending tax validation)
  if (getBillingMode() !== "mock") {
    return NextResponse.json(
      { error: "División de comprobantes solo disponible en modo simulación. Contactar al contador para validar con Nubefact." },
      { status: 422 }
    );
  }

  if (!Array.isArray(body.comprobantes) || body.comprobantes.length < 2) {
    return NextResponse.json(
      { error: "División requiere al menos 2 comprobantes" },
      { status: 400 }
    );
  }

  // Validate each sub-comprobante has required fields
  for (const sub of body.comprobantes) {
    if (!sub.idempotencyKey) {
      return NextResponse.json({ error: "Cada comprobante en división requiere idempotencyKey" }, { status: 400 });
    }
    if (!sub.importe || sub.importe <= 0) {
      return NextResponse.json({ error: "Cada comprobante en división requiere importe > 0" }, { status: 400 });
    }
  }

  // Validate sum equals totalPrice (tolerance: 1 cent)
  const totalAsignado = body.comprobantes.reduce((s, c) => s + c.importe, 0);
  const diff = Math.abs(totalAsignado - sale.totalPrice);
  if (diff > 0.01) {
    return NextResponse.json(
      {
        error: `La suma de importes (S/${totalAsignado.toFixed(2)}) debe coincidir con el total de la venta (S/${sale.totalPrice.toFixed(2)})`,
        totalVenta: sale.totalPrice,
        totalAsignado,
      },
      { status: 422 }
    );
  }

  // S/700 validation for boleta simple in split
  for (const sub of body.comprobantes) {
    const modalidad = sub.modalidad ?? "simple";
    const tipo = sub.tipo ?? "boleta";
    if (tipo === "boleta" && modalidad === "simple" && sub.importe > BOLETA_SIMPLE_MAX) {
      return NextResponse.json(
        { error: `Un comprobante tipo boleta simple no puede superar S/${BOLETA_SIMPLE_MAX}. Use boleta con DNI para ese tramo.` },
        { status: 422 }
      );
    }
  }

  const existing = await storage.getVentaComprobantes(id);
  const results: MockComprobante[] = [];
  const actor = getActor(req);

  for (const sub of body.comprobantes) {
    // Per-key idempotency
    const byKey = existing.find(
      (c: any) => c.idempotencyKey === sub.idempotencyKey && c.estado !== "baja"
    );
    if (byKey) {
      results.push(byKey);
      continue;
    }

    const tipo = sub.tipo ?? "boleta";
    const modalidad = sub.modalidad ?? "simple";
    const enriched: EmitComprobanteRequest = {
      ...sub,
      tipo,
      modalidad,
      importe: sub.importe,
      receptorTipoDoc: modalidad === "simple" ? 0 : sub.receptorTipoDoc,
      receptorDoc:     modalidad === "simple" ? "-" : sub.receptorDoc,
      receptorNombre:  modalidad === "simple" ? "-" : sub.receptorNombre,
    };

    const serie = getSerie(tipo);
    const correlativo = getBillingMode() === "demo"
      ? await getNextDemoCorrelativo(serie)
      : await storage.getNextComprobanteCorrelativo(serie);
    const result = await billingProvider.emitirComprobante(sale, enriched, correlativo);

    if (!result.success || !result.comprobante) {
      return NextResponse.json(
        { error: `Error al emitir comprobante (key=${sub.idempotencyKey}): ${result.error}`, partial: results },
        { status: 500 }
      );
    }

    await storage.saveVentaComprobante(result.comprobante);
    results.push(result.comprobante);
  }

  // Update billingStatus
  const allComps = await storage.getVentaComprobantes(id);
  const billingStatus = computeBillingStatus(sale.totalPrice, allComps);
  const auditEntry = {
    ts: new Date().toISOString(),
    event: "comprobantes_division_emitidos",
    actor,
    meta: { count: results.length, total: totalAsignado },
  };
  await storage.updateVenta(id, {
    comprobanteId: sale.comprobanteId ?? results[0]?.id,
    billingStatus,
    auditTrail: [...(sale.auditTrail || []), auditEntry],
  });

  return NextResponse.json({ comprobantes: results, created: true }, { status: 201 });
}

// ── GET — List comprobantes for sale ──────────────────────────────────────

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const comprobantes = await storage.getVentaComprobantes(id);
  return NextResponse.json({ comprobantes });
}

// ── DELETE — Solicitar baja ────────────────────────────────────────────────
// Body: { motivo?: string; comprobanteId?: string }
// If comprobanteId provided: target that specific comprobante.
// Otherwise: target the most recent active comprobante (legacy behavior).

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  let body: { motivo?: string; comprobanteId?: string } = {};
  try { body = await req.json(); } catch { /* motivo optional */ }

  const comprobantes = await storage.getVentaComprobantes(id);

  let comp: any;
  if (body.comprobanteId) {
    comp = comprobantes.find((c: any) => c.id === body.comprobanteId && c.estado !== "baja");
  } else {
    // Legacy: most recent active
    comp = comprobantes.find((c: any) => c.estado !== "baja");
  }

  if (!comp) return NextResponse.json({ error: "No hay comprobante activo" }, { status: 404 });

  const motivo = body.motivo?.trim() || "Anulación solicitada desde admin";
  const result = await billingProvider.solicitarBaja(comp, motivo);

  if (!result.success) {
    return NextResponse.json({ error: result.error ?? "Error al solicitar baja" }, { status: 500 });
  }

  const updated = await storage.updateVentaComprobante(comp.id, {
    estado: "baja",
    errorMsg: `Baja solicitada: ${motivo}`,
  });

  // Recompute billingStatus
  const allComps = await storage.getVentaComprobantes(id);
  const sale = (await storage.getVentas()).find((v: any) => v.id === id);
  if (sale) {
    const billingStatus = computeBillingStatus(sale.totalPrice, allComps);
    const auditEntry = {
      ts: new Date().toISOString(),
      event: "comprobante_baja",
      actor: getActor(req),
      meta: { comprobanteId: comp.id, motivo },
    };
    await storage.updateVenta(id, {
      billingStatus,
      auditTrail: [...(sale.auditTrail || []), auditEntry],
    });
  }

  return NextResponse.json({ comprobante: updated });
}
