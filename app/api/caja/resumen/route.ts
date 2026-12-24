// GET /api/caja/resumen — consolidated financial dashboard
// All data sourced from computeResumenDiario (financial-service).
// Optional query param: fecha (YYYY-MM-DD, defaults to Lima today)
// Optional query param: cajaId (scope to a specific caja)

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { computeResumenDiario } from "@/lib/financial-service";
import { limaDateNow } from "@/lib/caja-types";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const fecha  = searchParams.get("fecha")  ?? limaDateNow();
  const cajaId = searchParams.get("cajaId") ?? undefined;

  const resumen = await computeResumenDiario(fecha, cajaId);

  return NextResponse.json({
    fecha,

    caja: resumen.cajaId ? { id: resumen.cajaId, fondoInicial: resumen.fondoInicial } : null,

    ventas: {
      brutas:          resumen.ventasBrutas,
      descuentos:      resumen.descuentos,
      devoluciones:    resumen.devolucionesVentas,
      netas:           resumen.ventasNetas,
      transacciones:   resumen.transacciones,
      saldoPendiente:  resumen.ventasSaldoPendiente,
      cobradoPorMedio: resumen.cobradoPorMedio,
      cobradoNetoPorMedio: resumen.cobradoNetoPorMedio,
      totalCobrado:    resumen.totalCobrado,
      cobradoNeto:     resumen.cobradoNeto,
      ticketPromedio:  resumen.transacciones > 0
        ? +(resumen.ventasBrutas / resumen.transacciones).toFixed(2) : 0,
    },

    dinero: {
      fondoInicial:              resumen.fondoInicial,
      efectivoCobrado:           resumen.efectivoCobrado,
      efectivoPagadoCompras:     resumen.efectivoPagadoCompras,
      efectivoPagadoGastos:      resumen.efectivoPagadoGastos,
      efectivoRetiros:           resumen.efectivoRetiros,
      efectivoAportes:           resumen.efectivoAportes,
      efectivoEsperado:          resumen.efectivoEsperado,
      movimientosPorMedio:       resumen.movimientosPorMedio,
      comprasPagadasHoy:         resumen.comprasPagadasHoy,
      gastosPagadosHoy:          resumen.gastosPagadosHoy,
    },

    compras: {
      registradas:    resumen.comprasRegistradas,
      contado:        resumen.comprasContado,
      credito:        resumen.comprasCredito,
      pagadasHoy:     resumen.comprasPagadasHoy,
      saldoPendiente: resumen.comprasSaldoPendiente,
    },

    gastos: {
      registrados:    resumen.gastosRegistrados,
      pagadosHoy:     resumen.gastosPagadosHoy,
      saldoPendiente: resumen.gastosSaldoPendiente,
    },

    rentabilidad: {
      ventasNetas:        resumen.ventasNetas,
      costoHistorico:     resumen.costoHistorico,
      margenBruto:        resumen.margenBruto,
      margenPorcentaje:   resumen.margenPorcentaje,
      coberturaCostos:    resumen.coberturaCostos,
      margenConfianza:    resumen.margenConfianza,
      ventasSinCosto:     resumen.ventasSinCosto,
      topProductos:       resumen.topProductos,
    },

    flujos: {
      flujoOperativo:   resumen.flujoOperativo,
      variacionNeta:    resumen.variacionNeta,
      saldoConsolidado: resumen.saldoConsolidado,
    },

    cuentas: {
      porCobrar: resumen.cuentasPorCobrar,
      porPagar:  resumen.cuentasPorPagar,
    },

    alertas: resumen.alertas,
  });
}
