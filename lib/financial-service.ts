// lib/financial-service.ts
// ============================================================
// CENTRALIZED FINANCIAL SERVICE — Santo Dilema Fase 3+
// Single source of truth for ALL financial calculations.
// Used by: cierre, resumen, conciliación, dashboard, reportes.
//
// Attribution rules (Fase 3+):
//   Ventas        → v.fecha (commercial date, YYYY-MM-DD)
//   VentaPagos    → paymentDate(p) = p.fechaEfectiva ?? limaDateFromISO(p.createdAt)
//   Devoluciones  → embedded in venta, by d.fechaEfectiva (YYYY-MM-DD)
//   Compras       → c.fecha (YYYY-MM-DD)
//   ComprasPagos  → paymentDate(p) = p.fechaEfectiva ?? limaDateFromISO(p.createdAt)
//   Gastos        → g.fecha (YYYY-MM-DD)
//   GastosPagos   → paymentDate(p) = p.fechaEfectiva ?? limaDateFromISO(p.createdAt)
//   MovimientosCaja → m.cajaId (when cajaId supplied) OR m.fechaComercial
//
// HISTORICAL IMMUTABILITY: payments are attributed to their own fechaEfectiva.
// A payment made on Day-2 for a Day-1 sale is attributed to Day-2, leaving
// Day-1's historical snapshot immutable. This ensures closed cash reports
// are never modified by future operations.
//
// CxC/CxP: computed as historical snapshots — all obligations with fecha<=today,
// minus only payments with paymentDate<=today.
// ============================================================

import { storage } from "@/lib/storage";
import { MOVIMIENTOS_ENTRADA, MOVIMIENTOS_SALIDA, MOVIMIENTOS_TRANSFERENCIA, limaDateFromISO } from "@/lib/caja-types";
import { MEDIOS_CAJA } from "@/lib/caja-types";
import type { MedioCaja } from "@/lib/caja-types";

// ── Types ────────────────────────────────────────────────────────────────────

export interface MovimientoMedioDetalle {
  cobrado:      number;  // from ventaPagos by payment date
  devuelto:     number;  // from devoluciones (fechaEfectiva)
  pagosCompras: number;  // from comprasPagos by payment date
  pagosGastos:  number;  // from gastosPagos by payment date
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
  devolucionesVentas:    number;  // sum devolucion.importe where venta.fecha=fecha (all devoluciones for this date's sales)
  ventasNetas:           number;  // ventasBrutas - descuentos - devolucionesVentas
  transacciones:         number;
  ventasSaldoPendiente:  number;  // historical CxC: sum saldoPendiente as of this fecha

  // === COBROS (ventaPagos with paymentDate=fecha) ===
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
  comprasPagadasHoy:         number;  // sum comprasPagos with paymentDate=fecha
  comprasPagadasHoyPorMedio: Record<string, number>;
  comprasSaldoPendiente:     number;  // historical CxP: sum saldoPendiente for compras as of fecha

  // === GASTOS (gastos.fecha=fecha) ===
  gastosRegistrados:        number;
  gastosPagadosHoy:         number;
  gastosPagadosHoyPorMedio: Record<string, number>;
  gastosSaldoPendiente:     number;  // historical CxP: sum saldoPendiente for gastos as of fecha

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
  coberturaCostos:  number;  // % ventas with COMPLETE historical cost record
  margenConfianza:  "completo" | "parcial" | "sin_datos";
  topProductos:     Array<{ pid: string; nombre: string; ventas: number; costo: number; margen: number; qty: number }>;

  // === RESUMEN FLUJOS ===
  flujoOperativo:  number;  // cobradoNeto - comprasPagadasHoy - gastosPagadosHoy
  variacionNeta:   number;  // flujoOperativo - efectivoRetiros (net change excluding fondo)
  saldoConsolidado: number; // fondoInicial + variacionNeta + aportes - other exits

  // === CUENTAS (historical snapshot at end of fecha) ===
  cuentasPorCobrar:  number;  // sum saldo for ventas with fecha<=this fecha, payments only counted up to fecha
  cuentasPorPagar:   number;  // sum saldo for compras+gastos with fecha<=this fecha, payments only counted up to fecha

  // === ALERTAS ===
  alertas: Array<{ tipo: string; mensaje: string; nivel: "info" | "warning" | "error" }>;

  // === COBERTURA DE COSTOS ===
  ventasSinCosto:  number;  // ventas without complete historical cost record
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

/** Get the Lima commercial date of a payment (by its own fechaEfectiva, not the obligation's date) */
function paymentDate(p: any): string {
  if (p.fechaEfectiva) return p.fechaEfectiva; // already YYYY-MM-DD
  return limaDateFromISO(p.createdAt ?? new Date().toISOString());
}

/** A costo-histórico entry is complete only if no items are marked incompleta */
function isCostoCompleto(ch: any): boolean {
  if (!ch.items?.length) return false;
  return !(ch.items as any[]).some((item: any) => item.incompleta === true);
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

  // ── Payment attribution: by payment's OWN fechaEfectiva (not obligation date) ──
  // This ensures historical reports are immutable: a payment made on Day-2
  // for a Day-1 sale appears only in Day-2's report.
  const ventaPagosParaFecha   = (allVentaPagos as any[]).filter((p: any) => paymentDate(p) === fecha);
  const comprasPagosParaFecha = (allComprasPagos as any[]).filter((p: any) => paymentDate(p) === fecha);
  const gastosPagosParaFecha  = (allGastosPagos as any[]).filter((p: any) => paymentDate(p) === fecha);

  // Devoluciones: embedded in ventas, attributed to fechaEfectiva
  const devolucionesDia: any[] = [];
  for (const v of (ventas as any[]).filter((v: any) => v.status !== "cancelada")) {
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

  // Devoluciones attributed to ventasDia (by venta.fecha — total refunds for this date's sales)
  let devolucionesVentas = 0;
  for (const v of ventasDia) {
    for (const d of (v.devoluciones ?? [])) {
      devolucionesVentas = add2(devolucionesVentas, Number(d.importe ?? 0));
    }
  }
  const ventasNetas = add2(add2(ventasBrutas, -descuentos), -devolucionesVentas);

  const transacciones = ventasDia.length;

  // ── COBROS por medio (by payment date) ───────────────────────────────────
  const cobradoPorMedio     = zeroMedios();
  const devolucionesPorFecha = zeroMedios();

  for (const p of ventaPagosParaFecha) {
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
  for (const c of comprasDia) {
    comprasRegistradas = add2(comprasRegistradas, Number(c.total ?? 0));
    if (c.modalidadPago === "contado") comprasContado = add2(comprasContado, Number(c.total ?? 0));
    else                               comprasCredito = add2(comprasCredito, Number(c.total ?? 0));
  }

  const comprasPagadasHoyPorMedio = zeroMedios();
  for (const p of comprasPagosParaFecha) {
    const med = p.medio as string;
    comprasPagadasHoyPorMedio[med] = add2(comprasPagadasHoyPorMedio[med] ?? 0, Number(p.importe ?? 0));
  }
  const comprasPagadasHoy = Object.values(comprasPagadasHoyPorMedio).reduce(add2, 0);

  // ── GASTOS ────────────────────────────────────────────────────────────────
  let gastosRegistrados = 0;
  for (const g of gastosDia) {
    gastosRegistrados = add2(gastosRegistrados, Number(g.importe ?? 0));
  }

  const gastosPagadosHoyPorMedio = zeroMedios();
  for (const p of gastosPagosParaFecha) {
    const med = p.medio as string;
    gastosPagadosHoyPorMedio[med] = add2(gastosPagadosHoyPorMedio[med] ?? 0, Number(p.importe ?? 0));
  }
  const gastosPagadosHoy = Object.values(gastosPagadosHoyPorMedio).reduce(add2, 0);

  // ── HISTORICAL CxC/CxP (snapshot at end of fecha) ────────────────────────
  // For each obligation with fecha <= this fecha, subtract only payments with paymentDate <= fecha.
  // ventasSaldoPendiente = saldo for TODAY's ventas only (ventas of this exact fecha)
  // cuentasPorCobrar     = saldo for ALL ventas with fecha <= this fecha
  let ventasSaldoPendiente = 0;
  let cuentasPorCobrar = 0;
  {
    const ventasHasta = (ventas as any[]).filter((v: any) => v.fecha <= fecha && v.status !== "cancelada");
    for (const v of ventasHasta) {
      const totalPrice  = Number(v.totalPrice ?? v.total ?? 0);
      const pagosHasta  = (allVentaPagos as any[]).filter((p: any) => p.saleId === v.id && paymentDate(p) <= fecha);
      const totalPagado = pagosHasta.reduce((s: number, p: any) => add2(s, Number(p.amount ?? 0)), 0);
      const devueltoHasta = (v.devoluciones ?? [])
        .filter((d: any) => (d.fechaEfectiva ?? limaDateFromISO(d.createdAt ?? "")) <= fecha)
        .reduce((s: number, d: any) => add2(s, Number(d.importe ?? 0)), 0);
      const saldo = Math.max(0, +(totalPrice - totalPagado - devueltoHasta).toFixed(2));
      cuentasPorCobrar = add2(cuentasPorCobrar, saldo);
      if (v.fecha === fecha) ventasSaldoPendiente = add2(ventasSaldoPendiente, saldo);
    }
  }

  // CxP: for each compra/gasto with fecha <= this fecha, subtract only payments with paymentDate <= fecha
  let comprasSaldoPendiente = 0;
  let gastosSaldoPendiente = 0;
  let cuentasPorPagar = 0;
  {
    const comprasHasta = (compras as any[]).filter((c: any) => c.fecha <= fecha && !c.cancelada);
    for (const c of comprasHasta) {
      const total = Number(c.total ?? 0);
      const pagosHasta = (allComprasPagos as any[]).filter((p: any) => p.obligacionId === c.id && paymentDate(p) <= fecha);
      const totalPagado = pagosHasta.reduce((s: number, p: any) => add2(s, Number(p.importe ?? 0)), 0);
      const saldo = Math.max(0, +(total - totalPagado).toFixed(2));
      cuentasPorPagar = add2(cuentasPorPagar, saldo);
      if (c.fecha === fecha) comprasSaldoPendiente = add2(comprasSaldoPendiente, saldo);
    }
    const gastosHasta = (gastos as any[]).filter((g: any) => g.fecha <= fecha && !g.cancelado);
    for (const g of gastosHasta) {
      const total = Number(g.importe ?? 0);
      const pagosHasta = (allGastosPagos as any[]).filter((p: any) => p.obligacionId === g.id && paymentDate(p) <= fecha);
      const totalPagado = pagosHasta.reduce((s: number, p: any) => add2(s, Number(p.importe ?? 0)), 0);
      const saldo = Math.max(0, +(total - totalPagado).toFixed(2));
      cuentasPorPagar = add2(cuentasPorPagar, saldo);
      if (g.fecha === fecha) gastosSaldoPendiente = add2(gastosSaldoPendiente, saldo);
    }
  }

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
  const costosDia         = (costosHistorico as any[]).filter((ch: any) => ventaIds.has(ch.ventaId));
  const costosDiaCompletos = costosDia.filter(isCostoCompleto);
  const costoTotal        = costosDiaCompletos.reduce((s: number, ch: any) => add2(s, Number(ch.totalCosto ?? 0)), 0);

  const margenBruto      = add2(ventasNetas, -costoTotal);
  const margenPorcentaje = ventasNetas > 0 ? +(margenBruto / ventasNetas * 100).toFixed(1) : 0;

  // coberturaCostos: only COMPLETE records count — never shows 100% from incomplete data
  const coberturaCostos = ventasDia.length > 0
    ? +(costosDiaCompletos.length / ventasDia.length * 100).toFixed(1) : 0;

  // ventasSinCosto: ventas without ANY cost record OR only incomplete records
  const ventasSinCosto = ventasDia.length - costosDiaCompletos.length;

  const margenConfianza: "completo" | "parcial" | "sin_datos" =
    ventasDia.length === 0 ? "sin_datos" :
    costosDiaCompletos.length === ventasDia.length ? "completo" :
    costosDiaCompletos.length > 0 ? "parcial" : "sin_datos";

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
  for (const ch of costosDiaCompletos) {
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

  const totalAportes  = Object.values(movimientosPorMedio).reduce((s, m) => add2(s, m.aportes), 0);
  const totalRetiros  = Object.values(movimientosPorMedio).reduce((s, m) => add2(s, m.retiros), 0);
  const variacionNeta = +(cobradoNeto - comprasPagadasHoy - gastosPagadosHoy + totalAportes - totalRetiros).toFixed(2);

  const saldoConsolidado = +(
    fondoInicial
    + Object.values(movimientosPorMedio).reduce((s, m) => add2(s, m.saldoNeto), 0)
  ).toFixed(2);

  // ── ALERTAS ───────────────────────────────────────────────────────────────
  const alertas: Array<{ tipo: string; mensaje: string; nivel: "info" | "warning" | "error" }> = [];

  const cajaAbierta = cajas.find((c: any) => c.estado === "abierta") ?? null;
  if (!cajaAbierta && !cajaDelDia) {
    alertas.push({ tipo: "sin_caja", mensaje: "No hay caja para esta fecha", nivel: "warning" });
  }

  if (ventasSinCosto > 0) {
    alertas.push({ tipo: "sin_costo", mensaje: `${ventasSinCosto} venta(s) sin costo histórico completo — rentabilidad parcial`, nivel: "warning" });
  }

  if (margenConfianza === "parcial") {
    alertas.push({ tipo: "costo_incompleto", mensaje: `Algunos costos son incompletos (sin receta/datos) — margen calculado solo con registros completos`, nivel: "warning" });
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
    coberturaCostos, margenConfianza, topProductos, ventasSinCosto,

    flujoOperativo, variacionNeta, saldoConsolidado,
    cuentasPorCobrar, cuentasPorPagar,
    alertas,
  };
}
