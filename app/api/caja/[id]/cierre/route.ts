// POST /api/caja/[id]/cierre — cierre de caja
//
// All financial amounts are COMPUTED from real payment records.
// The frontend may only supply:
//   - efectivoContado       (physical cash counted by cashier)
//   - importesVerificados   (optional: verified digital amounts, by medio)
//   - justificacionDiferencia (required when efectivo diferencia != 0)
//   - observaciones
//
// comprasPagadas and gastosPagados are NEVER accepted from the frontend.
// They are always derived from comprasPagos/gastosPagos records.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";
import { computeResumenDiario } from "@/lib/financial-service";
import { MEDIOS_CAJA } from "@/lib/caja-types";

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const cajas   = await (storage as any).getCajas();
  const caja    = cajas.find((c: any) => c.id === id);

  if (!caja)              return NextResponse.json({ error: "Caja no encontrada" }, { status: 404 });
  if (caja.estado !== "abierta") return NextResponse.json({ error: "La caja no está abierta" }, { status: 409 });

  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (body.efectivoContado == null || isNaN(Number(body.efectivoContado)) || Number(body.efectivoContado) < 0)
    return NextResponse.json({ error: "efectivoContado requerido y debe ser >= 0" }, { status: 422 });

  const actor = body.responsable ?? getActor(req);

  // ── Compute from real data ────────────────────────────────────────────────
  const resumen = await computeResumenDiario(caja.fechaComercial, id);

  const efectivoContado = parseFloat(Number(body.efectivoContado).toFixed(2));
  const diferencia      = +(efectivoContado - resumen.efectivoEsperado).toFixed(2);

  if (diferencia !== 0 && !body.justificacionDiferencia) {
    return NextResponse.json(
      {
        error: "justificacionDiferencia requerido cuando hay diferencia",
        efectivoEsperado: resumen.efectivoEsperado,
        efectivoContado,
        diferencia,
        detalle: {
          fondoInicial:            resumen.fondoInicial,
          efectivoCobrado:         resumen.efectivoCobrado,
          efectivoDevuelto:        resumen.efectivoDevuelto,
          efectivoPagadoCompras:   resumen.efectivoPagadoCompras,
          efectivoPagadoGastos:    resumen.efectivoPagadoGastos,
          efectivoRetiros:         resumen.efectivoRetiros,
          efectivoAportes:         resumen.efectivoAportes,
        },
      },
      { status: 422 },
    );
  }

  const now = new Date();

  const cierreData = {
    fondoInicial:              resumen.fondoInicial,
    totalVendido:              resumen.ventasBrutas,
    ventasNetas:               resumen.ventasNetas,
    totalCobrado:              resumen.totalCobrado,
    cobradoNeto:               resumen.cobradoNeto,
    cobradoPorMedio:           resumen.cobradoPorMedio,
    cobradoNetoPorMedio:       resumen.cobradoNetoPorMedio,
    devolucionesPorMedio:      resumen.devolucionesPorFecha,
    totalDevoluciones:         resumen.totalDevueltoCobros,
    comprasPagadas:            resumen.comprasPagadasHoy,
    comprasPagadasPorMedio:    resumen.comprasPagadasHoyPorMedio,
    gastosPagados:             resumen.gastosPagadosHoy,
    gastosPagadosPorMedio:     resumen.gastosPagadosHoyPorMedio,
    efectivoCobrado:           resumen.efectivoCobrado,
    efectivoPagadoCompras:     resumen.efectivoPagadoCompras,
    efectivoPagadoGastos:      resumen.efectivoPagadoGastos,
    efectivoRetiros:           resumen.efectivoRetiros,
    efectivoAportes:           resumen.efectivoAportes,
    efectivoEsperado:          resumen.efectivoEsperado,
    efectivoContado,
    diferencia,
    justificacionDiferencia:   body.justificacionDiferencia,
    responsable:               actor,
    fechaCierre:               now.toISOString(),
  };

  const auditEntry = {
    ts:    now.toISOString(),
    event: "caja_cierre",
    actor,
    meta:  { efectivoEsperado: resumen.efectivoEsperado, efectivoContado, diferencia },
  };

  const updated = await (storage as any).updateCaja2(id, {
    estado:              "cerrada",
    fechaCierre:         now.toISOString(),
    responsableCierre:   actor,
    observacionesCierre: body.observaciones ?? body.observacionesCierre,
    cierre:              cierreData,
    auditTrail:          [...(caja.auditTrail ?? []), auditEntry],
  });

  // ── Auto-generate conciliaciones per medio ────────────────────────────────
  const conciliaciones = await (storage as any).getConciliaciones(id);
  const conciliadoIds  = new Set(conciliaciones.map((c: any) => c.medio));

  for (const medio of MEDIOS_CAJA) {
    if (conciliadoIds.has(medio)) continue;

    const detalle = resumen.movimientosPorMedio[medio];
    // For efectivo, importeEsperado = efectivoEsperado (includes fondoInicial)
    const importeEsperado = medio === "efectivo"
      ? resumen.efectivoEsperado
      : detalle.saldoNeto;

    // Skip medios with zero movement (nothing to conciliate)
    if (importeEsperado === 0 && detalle.cobrado === 0 && detalle.pagosCompras === 0 && detalle.pagosGastos === 0) continue;

    const conc = {
      id:              `conc-${id}-${medio}`,
      cajaId:          id,
      medio,
      fechaComercial:  caja.fechaComercial,
      importeEsperado: +importeEsperado.toFixed(2),
      detalle: {
        fondoInicial:   medio === "efectivo" ? resumen.fondoInicial : 0,
        cobrado:        detalle.cobrado,
        devuelto:       detalle.devuelto,
        pagosCompras:   detalle.pagosCompras,
        pagosGastos:    detalle.pagosGastos,
        aportes:        detalle.aportes,
        retiros:        detalle.retiros,
        transIn:        detalle.transIn,
        transOut:       detalle.transOut,
      },
      estado:          "pendiente",
      idempotencyKey:  `conc-${id}-${medio}`,
      createdAt:       now.toISOString(),
      updatedAt:       now.toISOString(),
    };
    await (storage as any).saveConciliacion(conc);
  }

  return NextResponse.json({ caja: updated, cierreData, resumen });
}
