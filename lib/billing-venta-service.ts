// lib/billing-venta-service.ts
//
// Servicio canónico de emisión de comprobantes para ventas rápidas (Venta Rápida).
// Respeta BILLING_MODE: mock | demo | production.
// Usado por:
//   - POST /api/caja/[id]/comprobantes  (procesamiento masivo al cierre de caja)
//   - Otros puntos de emisión de ventas
//
// Garantías:
//   - Proveedor seleccionado por BILLING_MODE (nunca hardcoded a Mock)
//   - Reserva de correlativo antes de llamar al proveedor
//   - Idempotencia: si ya tiene comprobante activo, retorna el existente
//   - Modalidad determinada por documento del receptor (RUC → factura, DNI → boleta-dni, resto → simple)

import { storage } from "@/lib/storage";
import { MockBillingProvider } from "@/lib/billing-mock";
import type { EmitComprobanteRequest } from "@/lib/sales-types";

function getBillingMode() { return process.env.BILLING_MODE ?? "mock"; }

/**
 * Determina tipo de comprobante, modalidad y datos del receptor a partir de los
 * datos del cliente en la venta. Reglas:
 *   RUC (11 dígitos o clienteRuc no vacío) → factura + receptorTipoDoc=6
 *   DNI (8 dígitos o clienteDni no vacío)  → boleta modalidad "dni" + receptorTipoDoc=1
 *   Solo nombre / ninguno                  → boleta modalidad "simple" (consumidor final)
 *
 * opts.tipo permite override explícito (ej: admin fuerza boleta incluso con RUC).
 */
function resolverModalidadVenta(
  venta: any,
  opsTipo?: "boleta" | "factura"
): {
  tipo: "boleta" | "factura";
  modalidad: "simple" | "dni" | "empresarial";
  receptorData: Partial<EmitComprobanteRequest>;
} {
  const ruc    = venta.clienteRuc  ? String(venta.clienteRuc).trim()  : "";
  const dni    = venta.clienteDni  ? String(venta.clienteDni).trim()  : "";
  const nombre = venta.clienteNombre ?? venta.nombre ?? "";

  if (ruc && !opsTipo) {
    // RUC presente → factura electrónica (a menos que el admin fuerce boleta explícitamente)
    return {
      tipo: "factura",
      modalidad: "empresarial",
      receptorData: {
        receptorTipoDoc:  6,
        receptorDoc:      ruc,
        receptorNombre:   nombre || "EMPRESA",
        receptorDireccion: venta.clienteDireccion ?? "",
      },
    };
  }

  if (ruc && opsTipo === "boleta") {
    // Admin forzó boleta pero hay RUC → boleta con RUC como doc receptor (tipo 6 en boleta es raro
    // pero Nubefact lo soporta; documentar como caso especial)
    return {
      tipo: "boleta",
      modalidad: "empresarial",
      receptorData: {
        receptorTipoDoc:  6,
        receptorDoc:      ruc,
        receptorNombre:   nombre || "EMPRESA",
      },
    };
  }

  if (dni) {
    return {
      tipo: opsTipo ?? "boleta",
      modalidad: "dni",
      receptorData: {
        receptorTipoDoc: 1,
        receptorDoc:     dni,
        receptorNombre:  nombre || "CLIENTE",
      },
    };
  }

  // Sin documento identificatorio → consumidor final
  return {
    tipo: opsTipo ?? "boleta",
    modalidad: "simple",
    receptorData: {},
  };
}

export type VentaEmitResult =
  | { ok: true;  comprobante: any; created: boolean }
  | { ok: false; error: string;    status: number };

/**
 * Verifica si una venta rápida es elegible para emisión de comprobante.
 * No tiene la complejidad de pedidos web (no hay contraentrega ni mp).
 */
export function isEligibleVentaForEmission(venta: any): { eligible: boolean; reason?: string } {
  if (!venta) return { eligible: false, reason: "Venta no encontrada" };
  if (venta.status === "cancelada") return { eligible: false, reason: "Venta cancelada" };
  return { eligible: true };
}

/**
 * Emite un comprobante para una venta rápida, respetando BILLING_MODE.
 * Si la venta ya tiene un comprobante activo, lo retorna sin volver a emitir.
 */
export async function emitirComprobanteVenta(
  venta: any,
  opts: {
    tipo?:    "boleta" | "factura";
    cajaId?:  string;
  } = {}
): Promise<VentaEmitResult> {
  if (!venta) return { ok: false, error: "Venta no encontrada", status: 404 };

  const eligibility = isEligibleVentaForEmission(venta);
  if (!eligibility.eligible) {
    return { ok: false, error: eligibility.reason ?? "No elegible", status: 409 };
  }

  // Idempotencia: si ya tiene comprobante activo, retornar sin emitir
  const existingComps = await storage.getVentaComprobantes(venta.id);
  const activeComp = existingComps.find((c: any) => c.estado !== "baja");
  if (activeComp) {
    return { ok: true, comprobante: activeComp, created: false };
  }

  const billingMode = getBillingMode();
  const total  = venta.totalPrice ?? 0;

  // Resolver tipo, modalidad y datos del receptor con la lógica correcta
  const { tipo, modalidad, receptorData } = resolverModalidadVenta(venta, opts.tipo);

  const saleLike: any = {
    id:               `venta-${venta.id}`,
    clienteName:      venta.clienteName ?? venta.nombre ?? "CLIENTE",
    cart:             venta.items ?? [],
    totalPrice:       total,
    deliveryCost:     0,
    deliveryModality: "presencial",
    auditTrail:       [],
  };

  if (billingMode === "demo") {
    const { checkDemoGuards, getNextDemoCorrelativo } = await import("@/lib/billing-demo");
    const { createDemoProvider } = await import("@/lib/billing-nubefact");

    const guard = checkDemoGuards();
    if (!guard.ok) return { ok: false, error: guard.error ?? "DEMO guard", status: guard.status ?? 503 };

    const serie = tipo === "factura"
      ? (process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1")
      : (process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1");

    const correlativo = await getNextDemoCorrelativo(serie);
    const idempKey    = `venta-${venta.id}-demo-${tipo}-${correlativo}`;
    const request: EmitComprobanteRequest = {
      tipo, modalidad: modalidad as any, importe: total, idempotencyKey: idempKey,
      ...receptorData,
    };

    const result = await createDemoProvider().emitirComprobante(saleLike, request, correlativo);
    if (!result.success || !result.comprobante) {
      return { ok: false, error: result.error ?? "Error DEMO venta", status: 500 };
    }
    const comp = { ...result.comprobante, saleId: venta.id, _isDemoTest: true };
    await storage.saveVentaComprobante(comp);
    return { ok: true, comprobante: comp, created: true };
  }

  if (billingMode === "production") {
    const { createProdProvider } = await import("@/lib/billing-nubefact");
    const prodSerie = tipo === "factura"
      ? (process.env.NUBEFACT_PROD_SERIE_FACTURA!)
      : (process.env.NUBEFACT_PROD_SERIE_BOLETA!);

    if (!prodSerie) {
      return { ok: false, error: "Serie producción no configurada para ventas rápidas", status: 503 };
    }

    const correlativo = await storage.getNextComprobanteCorrelativo(prodSerie);
    const idempKey    = `venta-${venta.id}-prod-${tipo}-${correlativo}`;
    const request: EmitComprobanteRequest = {
      tipo, modalidad: modalidad as any, importe: total, idempotencyKey: idempKey,
      ...receptorData,
    };

    const result = await createProdProvider().emitirComprobante(saleLike, request, correlativo);
    if (!result.success || !result.comprobante) {
      return { ok: false, error: result.error ?? "Error Nubefact producción venta", status: 500 };
    }
    const comp = { ...result.comprobante, saleId: venta.id };
    await storage.saveVentaComprobante(comp);
    return { ok: true, comprobante: comp, created: true };
  }

  // MOCK (default)
  // Guard: in production environment, mock billing must not create fake fiscal documents.
  // Ventas are recorded normally; only comprobante emission is deferred until real billing is activated.
  if (process.env.VERCEL_ENV === "production" || process.env.VERCEL_TARGET_ENV === "production") {
    return {
      ok: false,
      error: "BILLING_MOCK_PROD_SKIP: comprobante pendiente de emisión fiscal. Configure BILLING_MODE=production para emitir comprobantes reales.",
      status: 503,
    };
  }

  const serie = tipo === "factura" ? "F001-SIM" : "B001-SIM";
  const correlativo = await storage.getNextComprobanteCorrelativo(serie);
  const idempKey    = `venta-${venta.id}-mock-${tipo}-${correlativo}`;
  const request: EmitComprobanteRequest = {
    tipo, modalidad: modalidad as any, importe: total, idempotencyKey: idempKey,
    ...receptorData,
  };

  const result = await new MockBillingProvider().emitirComprobante(saleLike, request, correlativo);
  if (!result.success || !result.comprobante) {
    return { ok: false, error: result.error ?? "Error simulación venta", status: 500 };
  }
  const comp = { ...result.comprobante, saleId: venta.id, _isMockTest: true };
  await storage.saveVentaComprobante(comp);
  return { ok: true, comprobante: comp, created: true };
}
