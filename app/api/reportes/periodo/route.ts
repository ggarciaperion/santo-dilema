// ============================================================
// GET /api/reportes/periodo?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
//
// KPIs financieros por fecha efectiva. Separación clara:
//   - Operaciones (ventas/compras/gastos) por `fecha` comercial
//   - Movimientos de dinero (pagos/devoluciones) por `fechaEfectiva`
//
// REGLA HISTÓRICA (Bug B fix):
//   Una venta cancelada DESPUÉS de `hasta` todavía estaba activa durante
//   el periodo → se incluye en ventas del periodo.
//   canceladoEn > hasta → incluir.  canceladoEn ≤ hasta → excluir.
//
// DEVOLUCIONES (Bug A fix):
//   Las devoluciones se restan del flujoNeto.
//   flujoNeto = cobros - desembolsos - devoluciones_efectuadas
//
// CUENTAS POR COBRAR / PAGAR "al cierre del periodo":
//   CxC = sum(ventas activas con fecha ≤ hasta) - sum(pagos con fechaEfectiva ≤ hasta) + sum(devoluciones con fechaEfectiva ≤ hasta)
//   CxP = sum(compras+gastos activos con fecha ≤ hasta) - sum(pagos de compras+gastos con fechaEfectiva ≤ hasta)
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
   * A venta cancelled ON OR BEFORE `hasta` is excluded.
   */
  function ventaActivaDurantePeriodo(v: any, cutoff: string): boolean {
    if (v.status !== "cancelada") return true;
    if (!v.canceladoEn) return false; // unknown cancellation date → conservative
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

  // ── Cuentas por cobrar al cierre del periodo ──────────────────────────────
  // = sum(ventas activas con fecha ≤ hasta)
  //   - sum(ventaPagos.amount donde fechaEfectiva ≤ hasta)
  //   + sum(devoluciones donde fechaEfectiva ≤ hasta)
  const totalVentasAcumuladas = ventas
    .filter((v: any) => ventaActivaDurantePeriodo(v, hasta) && opFecha(v) <= hasta)
    .reduce((s: number, v: any) => s + (v.totalPrice ?? 0), 0);

  const totalCobradoAcumulado = ventaPagos
    .filter((p: any) => payFecha(p) <= hasta)
    .reduce((s: number, p: any) => s + (p.amount ?? 0), 0);

  // Devoluciones efectuadas hasta la fecha reducen CxC (ya se devolvió dinero)
  const totalDevolucionesAcumuladas = ventas
    .flatMap((v: any) => (Array.isArray(v.devoluciones) ? v.devoluciones : []))
    .filter((d: any) => (d.fechaEfectiva ?? limaDateOf(d.createdAt ?? "")) <= hasta)
    .reduce((s: number, d: any) => s + (d.importe ?? 0), 0);

  const cuentasPorCobrar = Math.max(
    0,
    totalVentasAcumuladas - totalCobradoAcumulado + totalDevolucionesAcumuladas
  );

  // ── Cuentas por pagar al cierre del periodo ───────────────────────────────
  const totalComprasAcumuladas = compras
    .filter((c: any) => !c.cancelada && opFecha(c) <= hasta)
    .reduce((s: number, c: any) => s + (c.total ?? 0), 0);
  const totalGastosAcumulados = gastos
    .filter((g: any) => !g.cancelado && opFecha(g) <= hasta)
    .reduce((s: number, g: any) => s + (g.importe ?? 0), 0);
  const totalPagadoComprasAcumulado = comprasPagos
    .filter((p: any) => payFecha(p) <= hasta)
    .reduce((s: number, p: any) => s + (p.importe ?? 0), 0);
  const totalPagadoGastosAcumulado = gastosPagos
    .filter((p: any) => payFecha(p) <= hasta)
    .reduce((s: number, p: any) => s + (p.importe ?? 0), 0);
  const cuentasPorPagar = Math.max(
    0,
    (totalComprasAcumuladas + totalGastosAcumulados) - (totalPagadoComprasAcumulado + totalPagadoGastosAcumulado)
  );

  // ── Flujo neto del periodo ────────────────────────────────────────────────
  // cobros - desembolsos - devoluciones (Bug A fix: devoluciones restan del flujo)
  const flujoNeto = totalCobros - totalDesembolsos - totalDevoluciones;

  // ── Ticket promedio ───────────────────────────────────────────────────────
  const ticketPromedio = ventasPeriodo.length > 0
    ? totalVentas / ventasPeriodo.length
    : 0;

  // ── Obligaciones vencidas (CxP donde fechaVencimiento < hoy) ─────────────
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
    cuentasPorPagar: r2(cuentasPorPagar),
    obligacionesVencidas,
    totalVencido: r2(totalVencido),
    flujoNeto: r2(flujoNeto),
  });
}
