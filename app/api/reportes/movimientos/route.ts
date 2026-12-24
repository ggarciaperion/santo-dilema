// GET /api/reportes/movimientos?desde=&hasta=&tipo=&page=&limit=
//
// Returns real money events (not commercial operation amounts):
//   cobros      — ventaPagos filtered by fechaEfectiva
//   desembolsos — comprasPagos + gastosPagos filtered by fechaEfectiva
//   devoluciones— venta devoluciones filtered by fechaEfectiva
//
// Each event: { tipo, fecha, importe, signo, medio, descripcion, operacionId, referencia }

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { limaToday, limaDateOf } from "@/lib/money";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const desde = searchParams.get("desde") ?? limaToday();
  const hasta  = searchParams.get("hasta") ?? limaToday();
  const tipo   = searchParams.get("tipo");   // cobro | desembolso | devolucion | all
  const page   = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const limit  = Math.min(200, parseInt(searchParams.get("limit") ?? "50"));

  if (!/^\d{4}-\d{2}-\d{2}$/.test(desde) || !/^\d{4}-\d{2}-\d{2}$/.test(hasta)) {
    return NextResponse.json({ error: "desde y hasta deben ser YYYY-MM-DD" }, { status: 400 });
  }

  function payFecha(p: any) { return p.fechaEfectiva ?? limaDateOf(p.createdAt); }
  function inRange(f: string) { return f >= desde && f <= hasta; }

  const [ventaPagos, comprasPagos, gastosPagos, compras, gastos, ventas] = await Promise.all([
    storage.getVentaPagos(),
    storage.getComprasPagos(),
    storage.getGastosPagos(),
    storage.getCompras(),
    storage.getGastos(),
    storage.getVentas(),
  ]);

  // Index for descriptions
  const compraMap = new Map(compras.map((c: any) => [c.id, c]));
  const gastoMap  = new Map(gastos.map((g: any)  => [g.id, g]));
  const ventaMap  = new Map(ventas.map((v: any)  => [v.id, v]));

  const eventos: any[] = [];

  // ── Cobros ──────────────────────────────────────────────────────────────
  if (!tipo || tipo === "all" || tipo === "cobro") {
    for (const p of ventaPagos) {
      const f = payFecha(p);
      if (!inRange(f)) continue;
      const venta = ventaMap.get(p.saleId ?? p.ventaId) as any;
      eventos.push({
        tipo: "cobro",
        fecha: f,
        createdAt: p.createdAt,
        importe: p.amount ?? 0,
        signo: +1,
        medio: p.method ?? "otros",
        descripcion: venta ? `Cobro venta ${venta.clienteName ?? venta.id}` : `Cobro venta`,
        operacionId: p.saleId ?? p.ventaId,
        pagoId: p.id,
        referencia: p.referencia ?? null,
      });
    }
  }

  // ── Devoluciones ─────────────────────────────────────────────────────────
  if (!tipo || tipo === "all" || tipo === "devolucion") {
    for (const v of ventas) {
      if (!Array.isArray(v.devoluciones)) continue;
      for (const d of v.devoluciones) {
        const f = d.fechaEfectiva ?? limaDateOf(d.createdAt ?? "");
        if (!inRange(f)) continue;
        eventos.push({
          tipo: "devolucion",
          fecha: f,
          createdAt: d.createdAt,
          importe: d.importe ?? 0,
          signo: -1,
          medio: d.medio ?? "otros",
          descripcion: `Devolución venta ${v.clienteName ?? v.id}`,
          operacionId: v.id,
          pagoId: d.id,
          referencia: d.motivo ?? null,
        });
      }
    }
  }

  // ── Desembolsos: compras ──────────────────────────────────────────────────
  if (!tipo || tipo === "all" || tipo === "desembolso") {
    for (const p of comprasPagos) {
      const f = payFecha(p);
      if (!inRange(f)) continue;
      const compra = compraMap.get(p.obligacionId ?? p.compraId) as any;
      eventos.push({
        tipo: "desembolso",
        subtipo: "compra",
        fecha: f,
        createdAt: p.createdAt,
        importe: p.importe ?? 0,
        signo: -1,
        medio: p.medio ?? "otros",
        descripcion: compra ? `Pago compra ${compra.proveedorNombre ?? compra.id}` : `Pago compra`,
        operacionId: p.obligacionId ?? p.compraId,
        pagoId: p.id,
        referencia: p.comprobante ?? p.referencia ?? null,
      });
    }
    for (const p of gastosPagos) {
      const f = payFecha(p);
      if (!inRange(f)) continue;
      const gasto = gastoMap.get(p.obligacionId ?? p.gastoId) as any;
      eventos.push({
        tipo: "desembolso",
        subtipo: "gasto",
        fecha: f,
        createdAt: p.createdAt,
        importe: p.importe ?? 0,
        signo: -1,
        medio: p.medio ?? "otros",
        descripcion: gasto ? `Pago gasto: ${gasto.concepto ?? gasto.id}` : `Pago gasto`,
        operacionId: p.obligacionId ?? p.gastoId,
        pagoId: p.id,
        referencia: p.referencia ?? null,
      });
    }
  }

  // Sort descending by date then createdAt
  eventos.sort((a, b) => {
    const dateDiff = b.fecha.localeCompare(a.fecha);
    return dateDiff !== 0 ? dateDiff : (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
  });

  const total = eventos.length;
  const data  = eventos.slice((page - 1) * limit, page * limit);

  // Totals
  const totalCobros = eventos.filter(e => e.tipo === "cobro").reduce((s, e) => s + e.importe, 0);
  const totalDevol  = eventos.filter(e => e.tipo === "devolucion").reduce((s, e) => s + e.importe, 0);
  const totalDesemb = eventos.filter(e => e.tipo === "desembolso").reduce((s, e) => s + e.importe, 0);

  return NextResponse.json({
    movimientos: data,
    pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    totales: {
      cobros:       Math.round(totalCobros * 100) / 100,
      devoluciones: Math.round(totalDevol  * 100) / 100,
      desembolsos:  Math.round(totalDesemb * 100) / 100,
      flujoNeto:    Math.round((totalCobros - totalDevol - totalDesemb) * 100) / 100,
    },
  });
}
