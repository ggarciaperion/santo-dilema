// ============================================================
// GET /api/reportes/periodo?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
//
// Returns period financial KPIs using:
//   - Operations (ventas/compras/gastos) filtered by `fecha` comercial
//   - Money movements (pagos) filtered by `fechaEfectiva`
//   - AR/AP "al cierre del periodo" = operations.total - payments made up to `hasta`
//
// This separates:
//   - Total vendido/comprado/gastado en el periodo (by operation fecha)
//   - Total cobrado/desembolsado en el periodo (by payment fechaEfectiva)
//   - Saldo pendiente al cierre (not affected by future payments)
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
  const hasta = searchParams.get("hasta") ?? limaToday();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return NextResponse.json({ error: "desde y hasta deben ser YYYY-MM-DD" }, { status: 400 });
  }

  // Helper: effective date of a payment
  function payFecha(p: any): string {
    return p.fechaEfectiva ?? limaDateOf(p.createdAt);
  }

  // Helper: commercial date of an operation
  function opFecha(op: any): string {
    return op.fecha ?? limaDateOf(op.createdAt);
  }

  // ── Load all data ───────────────────────────────────────────────────────
  const [ventas, ventaPagos, compras, comprasPagos, gastos, gastosPagos] = await Promise.all([
    storage.getVentas(),
    storage.getVentaPagos(),
    storage.getCompras(),
    storage.getComprasPagos(),
    storage.getGastos(),
    storage.getGastosPagos(),
  ]);

  // ── VENTAS del periodo ──────────────────────────────────────────────────
  const ventasPeriodo = ventas.filter((v: any) => {
    if (v.status === "cancelada") return false;
    const f = opFecha(v);
    return f >= desde && f <= hasta;
  });
  const totalVentas = ventasPeriodo.reduce((s: number, v: any) => s + (v.totalPrice ?? 0), 0);

  // ── COBROS del periodo (pagos de ventas por fechaEfectiva) ──────────────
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

  // ── COMPRAS del periodo ─────────────────────────────────────────────────
  const comprasPeriodo = compras.filter((c: any) => {
    if (c.cancelada) return false;
    const f = opFecha(c);
    return f >= desde && f <= hasta;
  });
  const totalCompras = comprasPeriodo.reduce((s: number, c: any) => s + (c.total ?? 0), 0);

  // ── GASTOS del periodo ──────────────────────────────────────────────────
  const gastosPeriodo = gastos.filter((g: any) => {
    if (g.cancelado) return false;
    const f = opFecha(g);
    return f >= desde && f <= hasta;
  });
  const totalGastos = gastosPeriodo.reduce((s: number, g: any) => s + (g.importe ?? 0), 0);

  // ── DESEMBOLSOS del periodo (pagos de compras+gastos por fechaEfectiva) ─
  const desembolsosPeriodo = [
    ...comprasPagos.filter((p: any) => { const f = payFecha(p); return f >= desde && f <= hasta; }),
    ...gastosPagos.filter((p: any) => { const f = payFecha(p); return f >= desde && f <= hasta; }),
  ];
  const totalDesembolsos = desembolsosPeriodo.reduce((s: number, p: any) => s + (p.importe ?? 0), 0);
  const desembolsosPorMedio: Record<string, number> = {};
  for (const p of desembolsosPeriodo) {
    const m = p.medio ?? "otros";
    desembolsosPorMedio[m] = (desembolsosPorMedio[m] ?? 0) + (p.importe ?? 0);
  }

  // ── Cuentas por cobrar al cierre del periodo ────────────────────────────
  // = sum(ventas.total where fecha <= hasta) - sum(ventaPagos.amount where fechaEfectiva <= hasta)
  const totalVentasAcumuladas = ventas
    .filter((v: any) => v.status !== "cancelada" && opFecha(v) <= hasta)
    .reduce((s: number, v: any) => s + (v.totalPrice ?? 0), 0);
  const totalCobradoAcumulado = ventaPagos
    .filter((p: any) => payFecha(p) <= hasta)
    .reduce((s: number, p: any) => s + (p.amount ?? 0), 0);
  const cuentasPorCobrar = Math.max(0, totalVentasAcumuladas - totalCobradoAcumulado);

  // ── Cuentas por pagar al cierre del periodo ─────────────────────────────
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
  const cuentasPorPagar = Math.max(0, (totalComprasAcumuladas + totalGastosAcumulados) - (totalPagadoComprasAcumulado + totalPagadoGastosAcumulado));

  // ── Flujo neto del periodo ──────────────────────────────────────────────
  // = cobros en periodo - desembolsos en periodo
  const flujoNeto = totalCobros - totalDesembolsos;

  // ── Round all values ────────────────────────────────────────────────────
  function r2(n: number) { return Math.round(n * 100) / 100; }

  return NextResponse.json({
    desde,
    hasta,
    ventas: {
      total: r2(totalVentas),
      count: ventasPeriodo.length,
    },
    cobros: {
      total: r2(totalCobros),
      count: cobrosPeriodo.length,
      porMedio: Object.fromEntries(Object.entries(cobrosPorMedio).map(([k, v]) => [k, r2(v as number)])),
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
    flujoNeto: r2(flujoNeto),
  });
}
