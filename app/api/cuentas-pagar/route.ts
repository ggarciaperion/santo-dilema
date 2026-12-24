// ============================================================
// GET /api/cuentas-pagar
//
// Consolida TODAS las compras y gastos con saldo pendiente
// (estadoPago = pendiente | parcial | vencido).
// No usa paginación — devuelve el universo completo.
// Agrega indicadores de urgencia por vencimiento.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

function limaToday(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

function urgencia(fechaVencimiento?: string, hoy?: string): "vencida" | "hoy" | "proxima7" | "futura" | "sin-fecha" {
  if (!fechaVencimiento) return "sin-fecha";
  const today = hoy ?? limaToday();
  if (fechaVencimiento < today) return "vencida";
  if (fechaVencimiento === today) return "hoy";
  // diff in days
  const diff = (new Date(fechaVencimiento).getTime() - new Date(today).getTime()) / (1000 * 60 * 60 * 24);
  if (diff <= 7) return "proxima7";
  return "futura";
}

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const hoy = limaToday();

  // Load ALL compras and gastos — no limit
  const [todasCompras, todosGastos] = await Promise.all([
    storage.getCompras(),
    storage.getGastos(),
  ]);

  // Filter: not cancelled, has saldo pendiente
  const comprasPendientes = todasCompras.filter(
    (c: any) => !c.cancelada && ["pendiente", "parcial", "vencido"].includes(c.estadoPago) && (c.saldoPendiente ?? 0) > 0
  );
  const gastosPendientes = todosGastos.filter(
    (g: any) => !g.cancelado && ["pendiente", "parcial", "vencido"].includes(g.estadoPago) && (g.saldoPendiente ?? 0) > 0
  );

  // Mark urgency and tipo
  const comprasConUrgencia = comprasPendientes.map((c: any) => ({
    ...c,
    _tipo: "compra" as const,
    _urgencia: urgencia(c.fechaVencimiento, hoy),
    _label: c.proveedorNombre,
  }));
  const gastosConUrgencia = gastosPendientes.map((g: any) => ({
    ...g,
    _tipo: "gasto" as const,
    _urgencia: urgencia(g.fechaVencimiento, hoy),
    _label: g.concepto,
  }));

  // Merge and sort: vencidas first, then hoy, then proxima7, then futura, then sin-fecha
  const urgenciaOrder = { vencida: 0, hoy: 1, proxima7: 2, futura: 3, "sin-fecha": 4 };
  const all = [...comprasConUrgencia, ...gastosConUrgencia].sort((a, b) => {
    const uo = (urgenciaOrder[a._urgencia] ?? 4) - (urgenciaOrder[b._urgencia] ?? 4);
    if (uo !== 0) return uo;
    // Within same urgency, sort by vencimiento asc
    return (a.fechaVencimiento ?? "9999").localeCompare(b.fechaVencimiento ?? "9999");
  });

  // KPIs over full universe
  const totalPendiente = parseFloat(
    all.reduce((s, item) => s + (item.saldoPendiente ?? 0), 0).toFixed(2)
  );
  const countVencidas = all.filter(i => i._urgencia === "vencida").length;
  const countHoy = all.filter(i => i._urgencia === "hoy").length;
  const countProxima7 = all.filter(i => i._urgencia === "proxima7").length;
  const totalComprasPendiente = parseFloat(
    comprasConUrgencia.reduce((s, c) => s + (c.saldoPendiente ?? 0), 0).toFixed(2)
  );
  const totalGastosPendiente = parseFloat(
    gastosConUrgencia.reduce((s, g) => s + (g.saldoPendiente ?? 0), 0).toFixed(2)
  );

  return NextResponse.json({
    obligaciones: all,
    total: all.length,
    kpis: {
      totalPendiente,
      totalObligaciones: all.length,
      totalComprasPendiente,
      totalGastosPendiente,
      countVencidas,
      countHoy,
      countProxima7,
    },
  });
}
