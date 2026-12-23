// lib/financial-service.ts
// ============================================================
// CENTRALIZED FINANCIAL SERVICE — Santo Dilema Fase 3
// Single source of truth for ALL financial calculations.
// Used by: cierre, resumen, conciliación, dashboard, reportes.
//
// Attribution rules:
//   Ventas        → v.fecha (commercial date, YYYY-MM-DD)
//   VentaPagos    → joined via saleId → venta.fecha
//   Devoluciones  → embedded in venta, by d.fechaEfectiva (YYYY-MM-DD)
//   Compras       → c.fecha (YYYY-MM-DD)
//   ComprasPagos  → joined via obligacionId → compra.fecha
//   Gastos        → g.fecha (YYYY-MM-DD)
//   GastosPagos   → joined via obligacionId → gasto.fecha
//   MovimientosCaja → m.cajaId (when cajaId supplied) OR m.fechaComercial
//
// Cross-day payments: a payment for a Day-1 sale made on Day-2 is attributed
// to Day-1 (because it appears in that sale's payments). For the Day-2 cash
// drawer, the staff records it as "ingreso_extraordinario" via MovimientosCaja.
// This design makes automated testing with isolated commercial dates possible.
// ============================================================

import { storage } from "@/lib/storage";
import { MOVIMIENTOS_ENTRADA, MOVIMIENTOS_SALIDA, MOVIMIENTOS_TRANSFERENCIA } from "@/lib/caja-types";
import { MEDIOS_CAJA } from "@/lib/caja-types";
import type { MedioCaja } from "@/lib/caja-types";

// ── Types ────────────────────────────────────────────────────────────────────

export interface MovimientoMedioDetalle {
  cobrado:      number;  // from ventaPagos
  devuelto:     number;  // from devoluciones (fechaEfectiva)
  pagosCompras: number;  // from comprasPagos
  pagosGastos:  number;  // from gastosPagos
  aportes:      number;  // from movimientosCaja ENTRADA
  retiros:      number;  // from movimientosCaja SALIDA
  transIn:      number;  // transferencia_interna medioDestino
  transOut:     number;  // transferencia_interna medioOrigen
  saldoNeto:    number;  // cobrado - devuelto - pagosCompras - pagosGastos - retiros + aportes + transIn - transOut
}

export interface ResumenDiario {
  fecha:   string;
  cajaId?: string;

  // === VENTAS ===
  ventasBrutas:          number;  // sum totalPrice (non-cancelled ventas of this date)
  descuentos:            number;  // sum couponDiscount
  devolucionesVentas:    number;  // sum devolucion.importe where venta.fecha=fecha
  ventasNetas:           number;  // ventasBrutas - descuentos - devolucionesVentas
  transacciones:         number;
  ventasSaldoPendiente:  number;  // sum saldoPendiente for ventas of this date

  // === COBROS (ventaPagos of sales with venta.fecha=fecha) ===
  cobradoPorMedio:       Record<string, number>;
  cobradoNetoPorMedio:   Record<string, number>;  // cobrado - devuelto por medio
  totalCobrado:          number;
  totalDevueltoCobros:   number;  // devoluciones with fechaEfectiva=fecha
  cobradoNeto:           number;
  devolucionesPorFecha:  Record<string, number>;  // by fechaEfectiva=fecha, by medio

  // === COMPRAS (compras.fecha=fecha) ===
  comprasRegistradas:        number;
  comprasContado:            number;
  comprasCredito:            number;
  comprasPagadasHoy:         number;  // sum comprasPagos for this fecha's compras
  comprasPagadasHoyPorMedio: Record<string, number>;
  comprasSaldoPendiente:     number;  // accounts payable from this date

  // === GASTOS (gastos.fecha=fecha) ===
  gastosRegistrados:        number;
  gastosPagadosHoy:         number;
  gastosPagadosHoyPorMedio: Record<string, number>;
  gastosSaldoPendiente:     number;

  // === MOVIMIENTOS DE CAJA ===
  fondoInicial:        number;
  movimientosPorMedio: Record<string, MovimientoMedioDetalle>;

  // === EFECTIVO ===
  efectivoCobrado:         number;
  efectivoDevuelto:        number;
  efectivoPagadoCompras:   number;
  efectivoPagadoGastos:    number;
  efectivoRetiros:         number;
  efectivoAportes:         number;
  efectivoTransIn:         number;
  efectivoTransOut:        number;
  efectivoEsperado:        number;

  // === RENTABILIDAD ===
  costoHistorico:   number;
  margenBruto:      number;
  margenPorcentaje: number;
  coberturaCostos:  number;  // % ventas with historical cost record
  topProductos:     Array<{ pid: string; nombre: string; ventas: number; costo: number; margen: number; qty: number }>;

  // === RESUMEN FLUJOS ===
  flujoOperativo:  number;  // cobradoNeto - comprasPagadasHoy - gastosPagadosHoy
  variacionNeta:   number;  // flujoOperativo - efectivoRetiros (net change excluding fondo)
  saldoConsolidado: number; // fondoInicial + variacionNeta + aportes - other exits

  // === CUENTAS ===
  cuentasPorCobrar:  number;  // sum saldoPendiente (ventas of this date)
  cuentasPorPagar:   number;  // sum saldoPendiente (compras+gastos of this date)

  // === ALERTAS ===
  alertas: Array<{ tipo: string; mensaje: string; nivel: "info" | "warning" | "error" }>;

  // === COBERTURA DE COSTOS ===
  ventasSinCosto:  number;  // ventas without historical cost record
}

function zeroMedios(): Record<string, number> {
  const r: Record<string, number> = {};
  for (const m of MEDIOS_CAJA) r[m] = 0;
  return r;
}

function zeroMovimientoDetalle(): MovimientoMedioDetalle {
  return { cobrado: 0, devuelto: 0, pagosCompras: 0, pagosGastos: 0, aportes: 0, retiros: 0, transIn: 0, transOut: 0, saldoNeto: 0 };
}

function add2(a: number, b: number): number {
  return +((a + b).toFixed(2));
}

// ── Main function ─────────────────────────────────────────────────────────────

export async function computeResumenDiario(
  fecha: string,
  cajaId?: string,
): Promise<ResumenDiario> {

  // Load all raw data in parallel
  const [ventas, allVentaPagos, compras, allComprasPagos, gastos, allGastosPagos,
         movimientosCajaAll, costosHistorico, cajas, insumos] = await Promise.all([
    storage.getVentas(),
    storage.getVentaPagos(),
    storage.getCompras(),
    (storage as any).getComprasPagos(),
    (storage as any).getGastos(),
    (storage as any).getGastosPagos(),
    (storage as any).getMovimientosCaja(),
    storage.getCostosHistorico(),
    (storage as any).getCajas(),
    storage.getInsumos(),
  ]);

  // ── Scope to this commercial date ────────────────────────────────────────
  const ventasDia   = (ventas as any[]).filter((v: any) => v.fecha === fecha && v.status !== "cancelada");
  const comprasDia  = (compras as any[]).filter((c: any) => c.fecha === fecha && !c.cancelada);
  const gastosDia   = (gastos as any[]).filter((g: any) => g.fecha === fecha && !g.cancelado);

  const ventaIds    = new Set(ventasDia.map((v: any) => v.id));
  const compraIds   = new Set(comprasDia.map((c: any) => c.id));
  const gastoIds    = new Set(gastosDia.map((g: any) => g.id));

  const ventaPagosDia   = (allVentaPagos as any[]).filter((p: any) => ventaIds.has(p.saleId));
  const comprasPagosDia = (allComprasPagos as any[]).filter((p: any) => compraIds.has(p.obligacionId));
  const gastosPagosDia  = (allGastosPagos as any[]).filter((p: any) => gastoIds.has(p.obligacionId));

  // Devoluciones: embedded in ventas, attributed to fechaEfectiva
  const devolucionesDia: any[] = [];
  for (const v of ventasDia) {
    for (const d of (v.devoluciones ?? [])) {
      if (d.fechaEfectiva === fecha) devolucionesDia.push(d);
    }
  }
  // Also include devoluciones from other-date ventas (e.g., Day 1 devolucion processed on Day 2)
  for (const v of (ventas as any[]).filter((v: any) => v.fecha !== fecha && v.status !== "cancelada")) {
    for (const d of (v.devoluciones ?? [])) {
      if (d.fechaEfectiva === fecha) devolucionesDia.push(d);
    }
  }

  // MovimientosCaja: by cajaId if provided, else by fechaComercial
  const movDia: any[] = cajaId
    ? (movimientosCajaAll as any[]).filter((m: any) => m.cajaId === cajaId)
    : (movimientosCajaAll as any[]).filter((m: any) => m.fechaComercial === fecha);

  // Caja for this date
  const cajaDelDia: any = cajaId
    ? cajas.find((c: any) => c.id === cajaId)
    : cajas.find((c: any) => c.fechaComercial === fecha) ?? null;

  const fondoInicial = Number(cajaDelDia?.fondoInicial ?? 0);

  // ── VENTAS ───────────────────────────────────────────────────────────────
  let ventasBrutas = 0;
  let descuentos   = 0;
  for (const v of ventasDia) {
    ventasBrutas = add2(ventasBrutas, Number(v.totalPrice ?? v.total ?? 0));
    descuentos   = add2(descuentos,   Number(v.couponDiscount ?? 0));
  }

  // Devoluciones attributed to ventasDia (by venta.fecha)
  let devolucionesVentas = 0;
  for (const v of ventasDia) {
    for (const d of (v.devoluciones ?? [])) {
      devolucionesVentas = add2(devolucionesVentas, Number(d.importe ?? 0));
    }
  }
  const ventasNetas = add2(add2(ventasBrutas, -descuentos), -devolucionesVentas);

  const ventasSaldoPendiente = ventasDia.reduce((s: number, v: any) => add2(s, Number(v.saldoPendiente ?? 0)), 0);
  const transacciones        = ventasDia.length;

  // ── COBROS por medio ──────────────────────────────────────────────────────
  const cobradoPorMedio     = zeroMedios();
  const devolucionesPorFecha = zeroMedios();

  for (const p of ventaPagosDia) {
    const med = p.method as string;
    cobradoPorMedio[med] = add2(cobradoPorMedio[med] ?? 0, Number(p.amount ?? 0));
  }
  for (const d of devolucionesDia) {
    const med = d.medio as string;
    devolucionesPorFecha[med] = add2(devolucionesPorFecha[med] ?? 0, Number(d.importe ?? 0));
  }

  const totalCobrado       = Object.values(cobradoPorMedio).reduce(add2, 0);
  const totalDevueltoCobros = Object.values(devolucionesPorFecha).reduce(add2, 0);
  const cobradoNeto         = add2(totalCobrado, -totalDevueltoCobros);

  const cobradoNetoPorMedio = zeroMedios();
  for (const m of MEDIOS_CAJA) {
    cobradoNetoPorMedio[m] = add2(cobradoPorMedio[m], -devolucionesPorFecha[m]);
  }

  // ── COMPRAS ───────────────────────────────────────────────────────────────
  let comprasRegistradas = 0;
  let comprasContado     = 0;
  let comprasCredito     = 0;
  let comprasSaldoPendiente = 0;
  for (const c of comprasDia) {
    comprasRegistradas = add2(comprasRegistradas, Number(c.total ?? 0));
    if (c.modalidadPago === "contado") comprasContado = add2(comprasContado, Number(c.total ?? 0));
    else                               comprasCredito = add2(comprasCredito, Number(c.total ?? 0));
    comprasSaldoPendiente = add2(comprasSaldoPendiente, Number(c.saldoPendiente ?? 0));
  }

  const comprasPagadasHoyPorMedio = zeroMedios();
  for (const p of comprasPagosDia) {
    const med = p.medio as string;
    comprasPagadasHoyPorMedio[med] = add2(comprasPagadasHoyPorMedio[med] ?? 0, Number(p.importe ?? 0));
  }
  const comprasPagadasHoy = Object.values(comprasPagadasHoyPorMedio).reduce(add2, 0);

  // ── GASTOS ────────────────────────────────────────────────────────────────
  let gastosRegistrados    = 0;
  let gastosSaldoPendiente = 0;
  for (const g of gastosDia) {
    gastosRegistrados    = add2(gastosRegistrados, Number(g.importe ?? 0));
    gastosSaldoPendiente = add2(gastosSaldoPendiente, Number(g.saldoPendiente ?? 0));
  }

  const gastosPagadosHoyPorMedio = zeroMedios();
  for (const p of gastosPagosDia) {
    const med = p.medio as string;
    gastosPagadosHoyPorMedio[med] = add2(gastosPagadosHoyPorMedio[med] ?? 0, Number(p.importe ?? 0));
  }
  const gastosPagadosHoy = Object.values(gastosPagadosHoyPorMedio).reduce(add2, 0);

  // ── MOVIMIENTOS DE CAJA por medio ─────────────────────────────────────────
  const movimientosPorMedio: Record<string, MovimientoMedioDetalle> = {};
  for (const m of MEDIOS_CAJA) movimientosPorMedio[m] = zeroMovimientoDetalle();

  for (const mov of movDia) {
    const importe = Number(mov.importe ?? 0);
    if (MOVIMIENTOS_ENTRADA.has(mov.tipo)) {
      const dest = mov.medioDestino as string ?? "otros";
      if (movimientosPorMedio[dest]) movimientosPorMedio[dest].aportes = add2(movimientosPorMedio[dest].aportes, importe);
    } else if (MOVIMIENTOS_SALIDA.has(mov.tipo)) {
      const orig = mov.medioOrigen as string ?? "otros";
      if (movimientosPorMedio[orig]) movimientosPorMedio[orig].retiros = add2(movimientosPorMedio[orig].retiros, importe);
    } else if (MOVIMIENTOS_TRANSFERENCIA.has(mov.tipo) && mov.tipo === "transferencia_interna") {
      const orig = mov.medioOrigen as string ?? "otros";
      const dest = mov.medioDestino as string ?? "otros";
      if (movimientosPorMedio[orig]) movimientosPorMedio[orig].transOut = add2(movimientosPorMedio[orig].transOut, importe);
      if (movimientosPorMedio[dest]) movimientosPorMedio[dest].transIn  = add2(movimientosPorMedio[dest].transIn, importe);
    }
  }

  // Add cobros, devoluciones, pagosCompras, pagosGastos to each medio
  for (const m of MEDIOS_CAJA) {
    movimientosPorMedio[m].cobrado      = cobradoPorMedio[m];
    movimientosPorMedio[m].devuelto     = devolucionesPorFecha[m];
    movimientosPorMedio[m].pagosCompras = comprasPagadasHoyPorMedio[m];
    movimientosPorMedio[m].pagosGastos  = gastosPagadosHoyPorMedio[m];

    const d = movimientosPorMedio[m];
    d.saldoNeto = +(
      d.cobrado - d.devuelto - d.pagosCompras - d.pagosGastos
      - d.retiros + d.aportes + d.transIn - d.transOut
    ).toFixed(2);
  }

  // ── EFECTIVO ──────────────────────────────────────────────────────────────
  const ef = movimientosPorMedio["efectivo"];
  const efectivoCobrado       = ef.cobrado;
  const efectivoDevuelto      = ef.devuelto;
  const efectivoPagadoCompras = ef.pagosCompras;
  const efectivoPagadoGastos  = ef.pagosGastos;
  const efectivoRetiros       = ef.retiros;
  const efectivoAportes       = ef.aportes;
  const efectivoTransIn       = ef.transIn;
  const efectivoTransOut      = ef.transOut;

  const efectivoEsperado = +(
    fondoInicial
    + efectivoCobrado
    - efectivoDevuelto
    - efectivoPagadoCompras
    - efectivoPagadoGastos
    - efectivoRetiros
    + efectivoAportes
    + efectivoTransIn
    - efectivoTransOut
  ).toFixed(2);

  // ── RENTABILIDAD ──────────────────────────────────────────────────────────
  const costosDia  = (costosHistorico as any[]).filter((ch: any) => ventaIds.has(ch.ventaId));
  const costoTotal = costosDia.reduce((s: number, ch: any) => add2(s, Number(ch.totalCosto ?? 0)), 0);
  const margenBruto      = add2(ventasNetas, -costoTotal);
  const margenPorcentaje = ventasNetas > 0 ? +(margenBruto / ventasNetas * 100).toFixed(1) : 0;
  const coberturaCostos  = ventasDia.length > 0
    ? +(costosDia.length / ventasDia.length * 100).toFixed(1) : 100;
  const ventasSinCosto   = ventasDia.length - costosDia.length;

  // Top productos
  const productoMap: Record<string, { nombre: string; ventas: number; costo: number; qty: number }> = {};
  for (const v of ventasDia) {
    for (const item of (v.cart ?? [])) {
      const pid = item.id ?? item.productoId ?? "?";
      if (!productoMap[pid]) productoMap[pid] = { nombre: item.name ?? item.nombre ?? pid, ventas: 0, costo: 0, qty: 0 };
      productoMap[pid].ventas = add2(productoMap[pid].ventas, Number(item.price ?? 0) * Number(item.qty ?? 1));
      productoMap[pid].qty   += Number(item.qty ?? 1);
    }
  }
  for (const ch of costosDia) {
    for (const ci of (ch.items ?? [])) {
      const pid = ci.productoId ?? "?";
      if (productoMap[pid]) productoMap[pid].costo = add2(productoMap[pid].costo, Number(ci.costoTotal ?? 0));
    }
  }
  const topProductos = Object.entries(productoMap)
    .map(([pid, d]) => ({ pid, ...d, margen: add2(d.ventas, -d.costo) }))
    .sort((a, b) => b.ventas - a.ventas)
    .slice(0, 10);

  // ── FLUJOS CONSOLIDADOS ───────────────────────────────────────────────────
  const flujoOperativo = +(cobradoNeto - comprasPagadasHoy - gastosPagadosHoy).toFixed(2);

  // variacionNeta: net change in total money (all medios) excluding fondoInicial
  const totalAportes  = Object.values(movimientosPorMedio).reduce((s, m) => add2(s, m.aportes), 0);
  const totalRetiros  = Object.values(movimientosPorMedio).reduce((s, m) => add2(s, m.retiros), 0);
  const variacionNeta = +(cobradoNeto - comprasPagadasHoy - gastosPagadosHoy + totalAportes - totalRetiros).toFixed(2);

  // saldoConsolidado: sum of all medio saldoNeto + fondoInicial (efectivo)
  const saldoConsolidado = +(
    fondoInicial
    + Object.values(movimientosPorMedio).reduce((s, m) => add2(s, m.saldoNeto), 0)
  ).toFixed(2);

  const cuentasPorCobrar = ventasSaldoPendiente;
  const cuentasPorPagar  = add2(comprasSaldoPendiente, gastosSaldoPendiente);

  // ── ALERTAS ───────────────────────────────────────────────────────────────
  const alertas: Array<{ tipo: string; mensaje: string; nivel: "info" | "warning" | "error" }> = [];

  const cajaAbierta = cajas.find((c: any) => c.estado === "abierta") ?? null;
  if (!cajaAbierta && !cajaDelDia) {
    alertas.push({ tipo: "sin_caja", mensaje: "No hay caja para esta fecha", nivel: "warning" });
  }

  if (ventasSinCosto > 0) {
    alertas.push({ tipo: "sin_costo", mensaje: `${ventasSinCosto} venta(s) sin costo histórico — rentabilidad parcial`, nivel: "warning" });
  }

  const insumosStockBajo = (insumos as any[]).filter((i: any) => {
    const stock = Number(i.stockActual ?? 0);
    const min   = Number(i.stockMinimo ?? 0);
    return min > 0 && stock <= min;
  });
  if (insumosStockBajo.length > 0) {
    alertas.push({
      tipo:    "stock_bajo",
      mensaje: `${insumosStockBajo.length} insumo(s) con stock bajo`,
      nivel:   insumosStockBajo.some((i: any) => Number(i.stockActual ?? 0) <= 0) ? "error" : "warning",
    });
  }

  try {
    const queue = await (storage as any).getConsumoQueue();
    const pend  = (queue as any[]).filter((q: any) => q.estado === "pendiente" || q.estado === "incidencia").length;
    if (pend > 0) alertas.push({ tipo: "consumo_pendiente", mensaje: `${pend} venta(s) con consumo pendiente`, nivel: "warning" });
  } catch { /* non-critical */ }

  if (cajaDelDia?.cierre?.diferencia && Math.abs(cajaDelDia.cierre.diferencia) > 0) {
    alertas.push({
      tipo:    "diferencia_caja",
      mensaje: `Diferencia de caja: S/ ${cajaDelDia.cierre.diferencia.toFixed(2)}`,
      nivel:   Math.abs(cajaDelDia.cierre.diferencia) > 50 ? "error" : "warning",
    });
  }

  return {
    fecha, cajaId: cajaDelDia?.id,

    ventasBrutas, descuentos, devolucionesVentas, ventasNetas,
    transacciones, ventasSaldoPendiente,

    cobradoPorMedio, cobradoNetoPorMedio, devolucionesPorFecha,
    totalCobrado, totalDevueltoCobros, cobradoNeto,

    comprasRegistradas, comprasContado, comprasCredito,
    comprasPagadasHoy, comprasPagadasHoyPorMedio, comprasSaldoPendiente,

    gastosRegistrados, gastosPagadosHoy, gastosPagadosHoyPorMedio, gastosSaldoPendiente,

    fondoInicial, movimientosPorMedio,

    efectivoCobrado, efectivoDevuelto, efectivoPagadoCompras, efectivoPagadoGastos,
    efectivoRetiros, efectivoAportes, efectivoTransIn, efectivoTransOut, efectivoEsperado,

    costoHistorico: costoTotal, margenBruto, margenPorcentaje,
    coberturaCostos, topProductos, ventasSinCosto,

    flujoOperativo, variacionNeta, saldoConsolidado,
    cuentasPorCobrar, cuentasPorPagar,
    alertas,
  };
}
