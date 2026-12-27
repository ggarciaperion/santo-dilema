// POST /api/admin/nubefact-test-comprobante
//
// Endpoint de prueba aislada para Nubefact DEMO.
// Construye una Sale sintética en memoria (sin tocar storage de ventas reales).
// Solo afecta: correlativo:DEMO:<serie> (Redis DEMO) y venta-comprobantes-demo.
//
// Uso: POST con { tipo: "boleta"|"factura", importe?: number }
// Requiere admin auth + todos los guards DEMO activos.

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin }             from "@/lib/admin-auth";
import { createDemoProvider }       from "@/lib/billing-nubefact";
import {
  checkDemoGuards,
  FAKE_CLIENT,
  getNextDemoCorrelativo,
  saveDemoComprobante,
} from "@/lib/billing-demo";
import type { Sale, EmitComprobanteRequest } from "@/lib/sales-types";

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const guard = checkDemoGuards();
  if (!guard.ok) {
    return NextResponse.json({ error: guard.error }, { status: guard.status });
  }

  let body: { tipo?: "boleta" | "factura"; modalidad?: string } = {};
  try { body = await req.json(); } catch { /* defaults apply */ }

  const tipo      = body.tipo     ?? "boleta";
  const modalidad = body.modalidad ?? (tipo === "factura" ? "empresarial" : "simple");
  const demoVariant = tipo === "factura" ? "factura"
    : modalidad === "dni" ? "boleta-dni" : "boleta-simple";

  // Carrito sintético con montos coherentes entre sí y con totalPrice.
  const unitPrice = tipo === "factura" ? 34.00 : 22.00;
  const qty       = 2;
  const subtotal  = parseFloat((unitPrice * qty).toFixed(2));

  // Venta sintética — no se almacena en storage real
  const syntheticSale: Sale = {
    id:           `TEST-DEMO-${Date.now()}`,
    idempotencyKey: `synth-demo-${Date.now()}`,
    clienteName:  "PRUEBA DEMO — Sin validez tributaria",
    fecha:        new Date().toISOString().slice(0, 10),
    estado:       "pagado" as any,
    channel:      "admin" as any,
    deliveryModality: "local" as any,
    cart: [
      {
        id:    tipo === "factura" ? "duo-dilema"    : "pequeno-dilema",
        name:  tipo === "factura" ? "Dúo Dilema (prueba demo)" : "Pequeño Dilema (prueba demo)",
        qty,
        price: unitPrice,
      },
    ],
    subtotal,
    deliveryCost: 0,
    totalPrice:   subtotal,   // idéntico a subtotal para evitar discrepancia IGV
    payments:     [],
    auditTrail:   [],
  };

  const serieBoleta  = process.env.NUBEFACT_DEMO_SERIE_BOLETA  ?? "BBB1";
  const serieFactura = process.env.NUBEFACT_DEMO_SERIE_FACTURA ?? "FFF1";
  const serie = tipo === "factura" ? serieFactura : serieBoleta;

  let correlativo: number;
  let correlogSource = "redis";
  try {
    correlativo = await getNextDemoCorrelativo(serie);
  } catch {
    // Redis no disponible en este entorno — usar base+1 como fallback.
    // Nubefact acepta los 200 siguientes al último registrado.
    // Nubefact acepta next_base + 1 como primer número válido.
    const base = tipo === "factura"
      ? parseInt(process.env.NUBEFACT_DEMO_SERIE_FACTURA_INICIO ?? "4", 10)
      : parseInt(process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO  ?? "16", 10);
    correlativo  = base + 1;
    correlogSource = "env-fallback";
  }

  const request: EmitComprobanteRequest = {
    tipo,
    modalidad:      modalidad as any,
    importe:        syntheticSale.totalPrice,
    idempotencyKey: `test-admin-demo-${serie}-${correlativo}`,
    ...FAKE_CLIENT[demoVariant],
  };

  const demoProvider = createDemoProvider();
  const result = await demoProvider.emitirComprobante(syntheticSale, request, correlativo);

  if (!result.success || !result.comprobante) {
    return NextResponse.json(
      {
        error:      result.error ?? "Error al emitir comprobante DEMO",
        correlativo_reservado: correlativo,
        serie,
        nota: "Correlativo fue reservado pero la emisión falló. Verificar en panel Nubefact.",
      },
      { status: 500 }
    );
  }

  const demoComp = {
    ...result.comprobante,
    _isDemoTest:   true,
    _demoVariant:  demoVariant,
    _sourceType:   "admin-test",
    _saleId:       syntheticSale.id,
    _nota:         "Prueba aislada — venta sintética, sin almacenar en ventas reales",
  };

  await saveDemoComprobante(demoComp).catch(() => { /* non-fatal */ });

  return NextResponse.json({
    ok:              true,
    comprobante:     demoComp,
    serie,
    numero:          correlativo,
    correlativo_src: correlogSource,
  });
}
