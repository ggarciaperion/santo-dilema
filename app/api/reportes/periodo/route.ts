// ============================================================
// GET /api/reportes/periodo?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
//
// KPIs financieros por fecha efectiva. Separación clara:
//   - Operaciones (ventas/compras/gastos) por `fecha` comercial
//   - Movimientos de dinero (pagos/devoluciones) por `fechaEfectiva`
//
// REGLA HISTÓRICA (Bug B):
//   canceladoEn > hasta → incluir.  canceladoEn ≤ hasta → excluir.
//
// DEVOLUCIONES (Bug A):
//   flujoNeto = cobros - desembolsos - devoluciones_efectuadas
//
// CUENTAS POR COBRAR — cálculo POR VENTA (Fix CxC):
//   Para cada venta activa (fecha ≤ hasta):
//     cobradoVenta = sum(pagos[venta] fechaEfectiva ≤ hasta)
//     CxC += max(0, totalPrice - cobradoVenta)
//   Así una venta cancelada NUNCA compensa deuda de otra venta.
//   Las devoluciones NO generan nueva deuda (son un pasivo separado).
//
// CUENTAS POR PAGAR — cálculo POR OBLIGACIÓN (mismo principio):
//   Para cada compra/gasto activo (fecha ≤ hasta):
//     pagadoObligacion = sum(pagos[obligacion] fechaEfectiva ≤ hasta)
//     CxP += max(0, total - pagadoObligacion)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { limaToday, limaDateOf } from "@/lib/money";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const desde = searchParams.get("desde") ?? limaToday();
  const hasta  = searchParams.get("hasta")  ?? limaToday();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return NextResponse.json({ error: "desde y hasta deben ser YYYY-MM-DD" }, { status: 400 });
  }

  // ── Helpers ──────────────────────────────────────────────────────────────
  function payFecha(p: any): string {
    return p.fechaEfectiva ?? limaDateOf(p.createdAt);
  }
  function opFecha(op: any): string {
    return op.fecha ?? limaDateOf(op.createdAt);
  }

  /**
   * Was this venta active (not cancelled) at the time of the period?
   * A venta cancelled AFTER `hasta` was still active during the period.
   */
  function ventaActivaDurantePeriodo(v: any, cutoff: string): boolean {
    if (v.status !== "cancelada") return true;
    if (!v.canceladoEn) return false;
    return limaDateOf(v.canceladoEn) > cutoff;
  }

  // ── Load all data ─────────────────────────────────────────────────────────
  const [ventas, ventaPagos, compras, comprasPagos, gastos, gastosPagos] = await Promise.all([
    storage.getVentas(),
    storage.getVentaPagos(),
    storage.getCompras(),
    storage.getComprasPagos(),
    storage.getGastos(),
    storage.getGastosPagos(),
  ]);

  // Index pagos por entidad para búsqueda O(1)
  const pagosPorVenta = new Map<string, any[]>();
  for (const p of ventaPagos) {
    const key = p.saleId ?? p.ventaId;
    if (!pagosPorVenta.has(key)) pagosPorVenta.set(key, []);
    pagosPorVenta.get(key)!.push(p);
  }
  const pagosPorCompra = new Map<string, any[]>();
  for (const p of comprasPagos) {
    const key = p.obligacionId ?? p.compraId ?? p.entidadId;
    if (!key) continue;
    if (!pagosPorCompra.has(key)) pagosPorCompra.set(key, []);
    pagosPorCompra.get(key)!.push(p);
  }
  const pagosPorGasto = new Map<string, any[]>();
  for (const p of gastosPagos) {
    const key = p.obligacionId ?? p.gastoId ?? p.entidadId;
    if (!key) continue;
    if (!pagosPorGasto.has(key)) pagosPorGasto.set(key, []);
    pagosPorGasto.get(key)!.push(p);
  }

  // ── VENTAS del periodo ────────────────────────────────────────────────────
  const ventasPeriodo = ventas.filter((v: any) => {
    if (!ventaActivaDurantePeriodo(v, hasta)) return false;
    const f = opFecha(v);
    return f >= desde && f <= hasta;
  });
  const totalVentas = ventasPeriodo.reduce((s: number, v: any) => s + (v.totalPrice ?? 0), 0);

  // ── COBROS del periodo (pagos de ventas por fechaEfectiva) ────────────────
  const cobrosPeriodo = ventaPagos.filter((p: any) => {
    const f = payFecha(p);
    return f >= desde && f <= hasta;
  });
  const totalCobros = cobrosPeriodo.reduce((s: number, p: any) => s + (p.amount ?? 0), 0);
  const cobrosPorMedio: Record<string, number> = {};
  for (const p of cobrosPeriodo) {
    const m = p.method ?? "otros";
    cobrosPorMedio[m] = (cobrosPorMedio[m] ?? 0) + (p.amount ?? 0);
  }

  // ── DEVOLUCIONES del periodo (por fechaEfectiva) ──────────────────────────
  const devolucionesPeriodo: any[] = [];
  for (const v of ventas) {
    if (!Array.isArray(v.devoluciones)) continue;
    for (const d of v.devoluciones) {
      const f = d.fechaEfectiva ?? limaDateOf(d.createdAt ?? new Date().toISOString());
      if (f >= desde && f <= hasta) {
        devolucionesPeriodo.push({ ...d, ventaId: v.id });
      }
    }
  }
  const totalDevoluciones = devolucionesPeriodo.reduce((s: number, d: any) => s + (d.importe ?? 0), 0);
  const devolucionesPorMedio: Record<string, number> = {};
  for (const d of devolucionesPeriodo) {
    const m = d.medio ?? "otros";
    devolucionesPorMedio[m] = (devolucionesPorMedio[m] ?? 0) + (d.importe ?? 0);
  }

  // ── COMPRAS del periodo ───────────────────────────────────────────────────
  const comprasPeriodo = compras.filter((c: any) => {
    if (c.cancelada) return false;
    const f = opFecha(c);
    return f >= desde && f <= hasta;
  });
  const totalCompras = comprasPeriodo.reduce((s: number, c: any) => s + (c.total ?? 0), 0);

  // ── GASTOS del periodo ────────────────────────────────────────────────────
  const gastosPeriodo = gastos.filter((g: any) => {
    if (g.cancelado) return false;
    const f = opFecha(g);
    return f >= desde && f <= hasta;
  });
  const totalGastos = gastosPeriodo.reduce((s: number, g: any) => s + (g.importe ?? 0), 0);

  // ── DESEMBOLSOS del periodo (pagos de compras+gastos por fechaEfectiva) ───
  const desembolsosPeriodo = [
    ...comprasPagos.filter((p: any) => { const f = payFecha(p); return f >= desde && f <= hasta; }),
    ...gastosPagos.filter((p: any)  => { const f = payFecha(p); return f >= desde && f <= hasta; }),
  ];
  const totalDesembolsos = desembolsosPeriodo.reduce((s: number, p: any) => s + (p.importe ?? 0), 0);
  const desembolsosPorMedio: Record<string, number> = {};
  for (const p of desembolsosPeriodo) {
    const m = p.medio ?? "otros";
    desembolsosPorMedio[m] = (desembolsosPorMedio[m] ?? 0) + (p.importe ?? 0);
  }

  // ── Cuentas por cobrar al cierre del periodo — POR VENTA ─────────────────
  // CxC = suma individual del saldo pendiente de cada venta activa.
  // Una venta cancelada NUNCA puede compensar la deuda de otra venta.
  // Las devoluciones son un pasivo separado (dinero a devolver), NO generan CxC.
  let cuentasPorCobrar = 0;
  for (const v of ventas) {
    if (!ventaActivaDurantePeriodo(v, hasta)) continue;
    if (opFecha(v) > hasta) continue;
    const cobradoVenta = (pagosPorVenta.get(v.id) ?? [])
      .filter((p: any) => payFecha(p) <= hasta)
      .reduce((s: number, p: any) => s + (p.amount ?? 0), 0);
    cuentasPorCobrar += Math.max(0, (v.totalPrice ?? 0) - cobradoVenta);
  }

  // ── Cuentas por pagar al cierre del periodo — POR OBLIGACIÓN ─────────────
  let cuentasPorPagar = 0;
  for (const c of compras) {
    if (c.cancelada) continue;
    if (opFecha(c) > hasta) continue;
    const pagadoCompra = (pagosPorCompra.get(c.id) ?? [])
      .filter((p: any) => payFecha(p) <= hasta)
      .reduce((s: number, p: any) => s + (p.importe ?? 0), 0);
    cuentasPorPagar += Math.max(0, (c.total ?? 0) - pagadoCompra);
  }
  for (const g of gastos) {
    if (g.cancelado) continue;
    if (opFecha(g) > hasta) continue;
    const pagadoGasto = (pagosPorGasto.get(g.id) ?? [])
      .filter((p: any) => payFecha(p) <= hasta)
      .reduce((s: number, p: any) => s + (p.importe ?? 0), 0);
    cuentasPorPagar += Math.max(0, (g.importe ?? 0) - pagadoGasto);
  }

  // ── Flujo neto del periodo ────────────────────────────────────────────────
  const flujoNeto = totalCobros - totalDesembolsos - totalDevoluciones;

  // ── Ticket promedio ───────────────────────────────────────────────────────
  const ticketPromedio = ventasPeriodo.length > 0
    ? totalVentas / ventasPeriodo.length
    : 0;

  // ── Obligaciones vencidas (al día de hoy, no al corte del periodo) ────────
  const hoy = limaToday();
  const comprasVencidas = compras.filter((c: any) =>
    !c.cancelada && c.estadoPago !== "pagado" && c.fechaVencimiento && c.fechaVencimiento < hoy
  );
  const gastosVencidos = gastos.filter((g: any) =>
    !g.cancelado && g.estadoPago !== "pagado" && g.fechaVencimiento && g.fechaVencimiento < hoy
  );
  const obligacionesVencidas = comprasVencidas.length + gastosVencidos.length;
  const totalVencido =
    comprasVencidas.reduce((s: number, c: any) => s + (c.saldoPendiente ?? 0), 0) +
    gastosVencidos.reduce((s: number, g: any) => s + (g.saldoPendiente ?? 0), 0);

  // ── Round all values ──────────────────────────────────────────────────────
  function r2(n: number) { return Math.round(n * 100) / 100; }

  return NextResponse.json({
    desde,
    hasta,
    ventas: {
      total: r2(totalVentas),
      count: ventasPeriodo.length,
      ticketPromedio: r2(ticketPromedio),
    },
    cobros: {
      total: r2(totalCobros),
      count: cobrosPeriodo.length,
      porMedio: Object.fromEntries(Object.entries(cobrosPorMedio).map(([k, v]) => [k, r2(v as number)])),
    },
    devoluciones: {
      total: r2(totalDevoluciones),
      count: devolucionesPeriodo.length,
      porMedio: Object.fromEntries(Object.entries(devolucionesPorMedio).map(([k, v]) => [k, r2(v as number)])),
    },
    compras: {
      total: r2(totalCompras),
      count: comprasPeriodo.length,
    },
    gastos: {
      total: r2(totalGastos),
      count: gastosPeriodo.length,
    },
    desembolsos: {
      total: r2(totalDesembolsos),
      count: desembolsosPeriodo.length,
      porMedio: Object.fromEntries(Object.entries(desembolsosPorMedio).map(([k, v]) => [k, r2(v as number)])),
    },
    cuentasPorCobrar: r2(cuentasPorCobrar),
    cuentasPorPagar:  r2(cuentasPorPagar),
    obligacionesVencidas,
    totalVencido: r2(totalVencido),
    flujoNeto: r2(flujoNeto),
  });
}
