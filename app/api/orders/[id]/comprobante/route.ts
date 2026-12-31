// POST /api/orders/[id]/comprobante — Emitir comprobante para un pedido web (manual admin)
// GET  /api/orders/[id]/comprobante — Leer comprobante emitido
// DELETE /api/orders/[id]/comprobante — Solicitar baja/anulación del comprobante
//
// P1.2: DELETE implementa máquina de estados de baja:
//   baja_solicitada  → registrado localmente, pendiente de proveedor
//   baja_aceptada    → proveedor aceptó (mock: inmediato; demo/prod: confirmado)
//   baja_rechazada   → proveedor rechazó (NO se marca como "baja" localmente)
//   baja_incierta    → respuesta incierta del proveedor (ej: timeout)
//
// La lógica real de emisión (lock atómico + idempotencia + billing provider)
// vive en lib/billing-order-service.ts.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { emitirComprobanteOrder } from "@/lib/billing-order-service";

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;

  let body: {
    tipo?: "boleta" | "factura";
    modalidad?: string;
    receptorTipoDoc?: number;
    receptorDoc?: string;
    receptorNombre?: string;
    idempotencyKey?: string;
  } = {};
  try { body = await req.json(); } catch { /* defaults apply */ }

  const result = await emitirComprobanteOrder(id, body);

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json(
    { comprobante: result.comprobante, created: result.created },
    { status: result.created ? 201 : 200 }
  );
}

// P1.2: DELETE — Solicitar baja del comprobante con máquina de estados correcta
// Body: { motivo?: string }
// Estados de baja:
//   MOCK:        baja_aceptada (inmediata — simulado)
//   DEMO/PROD:   baja_solicitada → (llamada) → baja_aceptada | baja_rechazada | baja_incierta
// NUNCA sobrescribe con "baja" si el proveedor rechazó o respondió con incertidumbre.
// NO procesa devolución de pago — eso se gestiona en caja/finanzas.
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const orders = await storage.getOrders();
  const order  = (orders as any[]).find((o: any) => o.id === id);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });

  const comp = (order as any).comprobanteEmitido as any;
  if (!comp) {
    return NextResponse.json({ error: "No hay comprobante activo para anular" }, { status: 404 });
  }
  // Allow re-requesting baja if it was previously marked incierta or solicitada (recovery)
  if (comp.estadoBaja === "baja_aceptada" || comp.estado === "baja") {
    return NextResponse.json({ error: "El comprobante ya tiene baja aceptada" }, { status: 409 });
  }

  let body: { motivo?: string } = {};
  try { body = await req.json(); } catch { /* motivo optional */ }
  const motivo = body.motivo?.trim() || "Anulación solicitada desde admin";

  const BILLING_MODE = (process.env.BILLING_MODE ?? "mock").replace(/^"|"$/g, "").trim();

  // ── MOCK: immediate acceptance ────────────────────────────────────────────
  if (BILLING_MODE === "mock") {
    const updatedComp = {
      ...comp,
      estado:    "baja",
      estadoBaja: "baja_aceptada",
      bajaMotivo: motivo,
      bajaAt:    new Date().toISOString(),
    };
    await storage.updateOrder(id, { comprobanteEmitido: updatedComp } as any);
    return NextResponse.json({
      comprobante: updatedComp,
      estadoBaja:  "baja_aceptada",
      message:     `Comprobante ${comp.serie}-${comp.numero} dado de baja (simulado). Motivo: ${motivo}`,
      nota:        "Para devoluciones parciales o notas de crédito en producción, consultar con Nubefact.",
    });
  }

  // ── DEMO / PRODUCTION: attempt provider call ──────────────────────────────
  // First, persist baja_solicitada — the request is registered even if provider call fails
  const solicitadaComp = {
    ...comp,
    estadoBaja:    "baja_solicitada",
    bajaMotivo:    motivo,
    bajaSolicitadaAt: new Date().toISOString(),
  };
  await storage.updateOrder(id, { comprobanteEmitido: solicitadaComp } as any);

  try {
    const { createDemoProvider, createProdProvider } = await import("@/lib/billing-nubefact");
    const provider = BILLING_MODE === "production" ? createProdProvider() : createDemoProvider();
    const bajaResult = await (provider as any).solicitarBaja(comp, motivo);

    // Determine state from provider response
    if (bajaResult && bajaResult.success) {
      const aceptadaComp = {
        ...solicitadaComp,
        estado:    "baja",
        estadoBaja: "baja_aceptada",
        bajaAt:    new Date().toISOString(),
        bajaProviderResponse: bajaResult,
      };
      await storage.updateOrder(id, { comprobanteEmitido: aceptadaComp } as any);
      return NextResponse.json({
        comprobante: aceptadaComp,
        estadoBaja:  "baja_aceptada",
        message:     `Comprobante ${comp.serie}-${comp.numero} dado de baja. Motivo: ${motivo}`,
      });
    } else {
      // Provider rejected
      const rechazadaComp = {
        ...solicitadaComp,
        estadoBaja: "baja_rechazada",
        bajaError:  bajaResult?.error ?? "Proveedor rechazó la baja",
        // estado remains "emitido" — do NOT mark as baja
      };
      await storage.updateOrder(id, { comprobanteEmitido: rechazadaComp } as any);
      return NextResponse.json({
        comprobante: rechazadaComp,
        estadoBaja:  "baja_rechazada",
        error:       rechazadaComp.bajaError,
        message:     "El proveedor rechazó la baja. El comprobante sigue activo.",
      }, { status: 422 });
    }
  } catch (err) {
    // Uncertain — could be timeout, network error, etc.
    const incertaComp = {
      ...solicitadaComp,
      estadoBaja: "baja_incierta",
      bajaError:  err instanceof Error ? err.message : String(err),
      // estado remains "emitido" — do NOT assume baja was accepted
    };
    await storage.updateOrder(id, { comprobanteEmitido: incertaComp } as any);
    return NextResponse.json({
      comprobante: incertaComp,
      estadoBaja:  "baja_incierta",
      error:       "Respuesta incierta del proveedor. Verificar estado manualmente con Nubefact.",
      message:     "La solicitud fue registrada pero el estado es incierto. No asuma que la baja fue aceptada.",
    }, { status: 502 });
  }
}

// GET — read comprobante emitido for this order
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const orders = await storage.getOrders();
  const order  = (orders as any[]).find((o: any) => o.id === id);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });

  const comp = (order as any).comprobanteEmitido ?? null;
  return NextResponse.json({ comprobante: comp });
}
