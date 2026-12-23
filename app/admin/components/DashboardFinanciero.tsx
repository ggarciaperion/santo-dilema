"use client";

/**
 * DashboardFinanciero — Fase 1C
 * Fuente canónica: /api/reportes/periodo
 * No duplica movimientos. No inventa ganancias.
 */

import { useState, useEffect, useCallback } from "react";

// ── Lima timezone helpers ────────────────────────────────────────────────────
function limaToday(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "America/Lima" }).slice(0, 10);
}
function limaDaysAgo(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toLocaleString("sv-SE", { timeZone: "America/Lima" }).slice(0, 10);
}
function limaStartOfWeek(): string {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Lima" }));
  const day = now.getDay(); // 0=sun
  const diff = day === 0 ? -6 : 1 - day;
  now.setDate(now.getDate() + diff);
  return now.toISOString().slice(0, 10);
}
function limaStartOfMonth(): string {
  const s = new Date().toLocaleString("sv-SE", { timeZone: "America/Lima" });
  return s.slice(0, 7) + "-01";
}
function limaStartOfYear(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: "America/Lima" }).slice(0, 4) + "-01-01";
}
function prevMonthRange(): { desde: string; hasta: string } {
  const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Lima" }));
  const y = now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear();
  const m = now.getMonth() === 0 ? 12 : now.getMonth();
  const last = new Date(y, m, 0).getDate();
  return { desde: `${y}-${String(m).padStart(2, "0")}-01`, hasta: `${y}-${String(m).padStart(2, "0")}-${last}` };
}
function prevWeekRange(): { desde: string; hasta: string } {
  const start = limaStartOfWeek();
  const d = new Date(start);
  d.setDate(d.getDate() - 7);
  const desde = d.toISOString().slice(0, 10);
  d.setDate(d.getDate() + 6);
  const hasta = d.toISOString().slice(0, 10);
  return { desde, hasta };
}

type PeriodId = "hoy" | "ayer" | "semana" | "semana-ant" | "mes" | "mes-ant" | "anio" | "personalizado";

interface PeriodOption { id: PeriodId; label: string }
const PERIODS: PeriodOption[] = [
  { id: "hoy",        label: "Hoy" },
  { id: "ayer",       label: "Ayer" },
  { id: "semana",     label: "Esta semana" },
  { id: "semana-ant", label: "Semana anterior" },
  { id: "mes",        label: "Este mes" },
  { id: "mes-ant",    label: "Mes anterior" },
  { id: "anio",       label: "Este año" },
  { id: "personalizado", label: "Personalizado" },
];

function computePeriodDates(id: PeriodId): { desde: string; hasta: string } {
  const hoy = limaToday();
  if (id === "hoy")        return { desde: hoy, hasta: hoy };
  if (id === "ayer")       return { desde: limaDaysAgo(1), hasta: limaDaysAgo(1) };
  if (id === "semana")     return { desde: limaStartOfWeek(), hasta: hoy };
  if (id === "semana-ant") return prevWeekRange();
  if (id === "mes")        return { desde: limaStartOfMonth(), hasta: hoy };
  if (id === "mes-ant")    return prevMonthRange();
  if (id === "anio")       return { desde: limaStartOfYear(), hasta: hoy };
  return { desde: hoy, hasta: hoy };
}

// ── Formatters ───────────────────────────────────────────────────────────────
function fmtPEN(n: number | undefined | null, showSign = false): string {
  if (n == null || !Number.isFinite(n)) return "S/0.00";
  const abs = Math.abs(n);
  const sign = n < 0 ? "−" : showSign && n > 0 ? "+" : "";
  return `${sign}S/${abs.toLocaleString("es-PE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
function fmtDate(iso: string): string {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  const months = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
  return `${parseInt(d)} ${months[parseInt(m) - 1]} ${y}`;
}
function fmtDateTime(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toLocaleString("es-PE", { timeZone: "America/Lima", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

// ── KPI Card ─────────────────────────────────────────────────────────────────
function KPICard({
  label, value, sub, color, tooltip, onClick,
}: {
  label: string; value: string; sub?: string;
  color: "default" | "green" | "red" | "orange" | "blue" | "purple";
  tooltip?: string; onClick?: () => void;
}) {
  const [showTip, setShowTip] = useState(false);
  const colors = {
    default: "bg-white border-gray-100",
    green:   "bg-white border-emerald-100",
    red:     "bg-white border-red-100",
    orange:  "bg-white border-orange-100",
    blue:    "bg-white border-blue-100",
    purple:  "bg-white border-purple-100",
  };
  const valueColors = {
    default: "text-gray-900",
    green:   "text-emerald-700",
    red:     "text-red-600",
    orange:  "text-orange-600",
    blue:    "text-blue-700",
    purple:  "text-purple-700",
  };
  return (
    <div
      className={`relative rounded-xl border ${colors[color]} p-4 shadow-sm ${onClick ? "cursor-pointer hover:shadow-md transition-shadow" : ""}`}
      onClick={onClick}
    >
      <div className="flex items-start justify-between mb-1">
        <span className="text-[11px] font-semibold uppercase tracking-wide text-gray-400">{label}</span>
        {tooltip && (
          <button
            className="ml-1 text-gray-300 hover:text-gray-500 transition-colors flex-shrink-0"
            onMouseEnter={() => setShowTip(true)}
            onMouseLeave={() => setShowTip(false)}
            onClick={e => { e.stopPropagation(); setShowTip(v => !v); }}
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <circle cx="12" cy="12" r="10" strokeWidth={2}/>
              <path strokeLinecap="round" strokeWidth={2} d="M12 16v-4M12 8h.01"/>
            </svg>
          </button>
        )}
      </div>
      <p className={`text-xl font-black tabular-nums leading-tight ${valueColors[color]}`}>{value}</p>
      {sub && <p className="text-[11px] text-gray-400 mt-0.5">{sub}</p>}
      {showTip && tooltip && (
        <div className="absolute z-20 top-full left-0 mt-1 w-56 bg-gray-900 text-white text-xs rounded-lg p-3 shadow-xl">
          {tooltip}
        </div>
      )}
    </div>
  );
}

// ── Mini SVG spark chart ─────────────────────────────────────────────────────
function SparkLine({ data, color = "#F58424" }: { data: number[]; color?: string }) {
  if (!data || data.length < 2) return null;
  const max = Math.max(...data, 0.01);
  const W = 80, H = 28;
  const pts = data.map((v, i) => `${(i / (data.length - 1)) * W},${H - (v / max) * (H - 2)}`).join(" ");
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="opacity-70">
      <polyline fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" points={pts} />
    </svg>
  );
}

// ── Main Component ────────────────────────────────────────────────────────────
export default function DashboardFinanciero() {
  const token = typeof window !== "undefined" ? (localStorage.getItem("admin_token_v2") ?? "") : "";
  const [periodo, setPeriodo] = useState<PeriodId>("hoy");
  const [desde, setDesde]   = useState(limaToday());
  const [hasta, setHasta]   = useState(limaToday());
  const [data, setData]     = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [pendientesAR, setPendientesAR] = useState<any[]>([]);
  const [pendientesAP, setPendientesAP] = useState<{compras: any[]; gastos: any[]}>({ compras: [], gastos: [] });
  const [movimientos, setMovimientos]   = useState<any[]>([]);
  const [chartDays, setChartDays]       = useState<any[]>([]);
  const [section, setSection]           = useState<"overview" | "medios" | "compras" | "cuentas" | "movimientos">("overview");
  const [comprasData, setComprasData]   = useState<any[]>([]);
  const [gastosData, setGastosData]     = useState<any[]>([]);

  const authHeader = { Authorization: `Bearer ${token}` };

  // Update dates when period preset changes
  useEffect(() => {
    if (periodo !== "personalizado") {
      const d = computePeriodDates(periodo);
      setDesde(d.desde);
      setHasta(d.hasta);
    }
  }, [periodo]);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      // Main period KPIs
      const r = await fetch(`/api/reportes/periodo?desde=${desde}&hasta=${hasta}`, { headers: authHeader });
      const d = await r.json();
      setData(d);

      // Pending AR (ventas pendientes)
      const arRes = await fetch("/api/ventas?paymentState=pendiente&limit=20", { headers: authHeader });
      const arData = await arRes.json();
      setPendientesAR((arData.ventas ?? []).filter((v: any) => v.status !== "cancelada").slice(0, 15));

      // Pending AP (compras + gastos pendientes)
      const [cpRes, gpRes] = await Promise.all([
        fetch("/api/compras?estadoPago=pendiente&limit=15", { headers: authHeader }),
        fetch("/api/gastos?estadoPago=pendiente&limit=15", { headers: authHeader }),
      ]);
      const cpData = await cpRes.json();
      const gpData = await gpRes.json();
      setPendientesAP({ compras: cpData.compras ?? [], gastos: gpData.gastos ?? [] });

      // Real money events for the selected period
      const movRes = await fetch(`/api/reportes/movimientos?desde=${desde}&hasta=${hasta}&limit=100`, { headers: authHeader });
      const movData = movRes.ok ? await movRes.json() : {};
      setMovimientos(movData.movimientos ?? []);

      // Compras / gastos for breakdown (use period dates)
      const [mcRes, mgRes] = await Promise.all([
        fetch(`/api/compras?desde=${desde}&hasta=${hasta}&limit=50`, { headers: authHeader }),
        fetch(`/api/gastos?desde=${desde}&hasta=${hasta}&limit=50`, { headers: authHeader }),
      ]);
      const mcData = mcRes.ok ? await mcRes.json() : {};
      const mgData = mgRes.ok ? await mgRes.json() : {};
      setComprasData(mcData.compras ?? []);
      setGastosData(mgData.gastos ?? []);

      // Build 7-day chart data
      const days: any[] = [];
      for (let i = 6; i >= 0; i--) {
        const dia = limaDaysAgo(i);
        const dRes = await fetch(`/api/reportes/periodo?desde=${dia}&hasta=${dia}`, { headers: authHeader });
        const dd = await dRes.json();
        days.push({ dia, ventas: dd.ventas?.total ?? 0, cobros: dd.cobros?.total ?? 0, desembolsos: dd.desembolsos?.total ?? 0, flujo: dd.flujoNeto ?? 0 });
      }
      setChartDays(days);
    } catch (err) {
      console.error("Error cargando dashboard:", err);
    } finally {
      setLoading(false);
    }
  }, [desde, hasta, token]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  if (!data && loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="animate-spin w-8 h-8 border-4 border-[#F58424] border-t-transparent rounded-full" />
      </div>
    );
  }

  const ventas      = data?.ventas      ?? { total: 0, count: 0, ticketPromedio: 0 };
  const cobros      = data?.cobros      ?? { total: 0, count: 0, porMedio: {} };
  const devoluciones= data?.devoluciones?? { total: 0, count: 0, porMedio: {} };
  const compras     = data?.compras     ?? { total: 0, count: 0 };
  const gastos      = data?.gastos      ?? { total: 0, count: 0 };
  const desembolsos = data?.desembolsos ?? { total: 0, count: 0, porMedio: {} };
  const cxC         = data?.cuentasPorCobrar ?? 0;
  const cxP         = data?.cuentasPorPagar  ?? 0;
  const flujo       = data?.flujoNeto   ?? 0;
  const vencidas    = data?.obligacionesVencidas ?? 0;
  const totalVencido= data?.totalVencido ?? 0;

  const MEDIOS = ["efectivo", "yape", "plin", "transferencia", "tarjeta", "otros"];
  const medioLabel: Record<string, string> = {
    efectivo: "Efectivo", yape: "Yape", plin: "Plin",
    transferencia: "Transferencia", tarjeta: "Tarjeta", otros: "Otros",
  };
  const medioIcon: Record<string, string> = {
    efectivo: "💵", yape: "💜", plin: "🟣", transferencia: "🏦", tarjeta: "💳", otros: "•",
  };

  // ── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="bg-gray-50 min-h-full">

      {/* Header + Period Selector */}
      <div className="bg-white border-b border-gray-100 px-6 py-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-lg font-black text-gray-900">Resumen Financiero</h1>
            <p className="text-xs text-gray-400 mt-0.5">
              {desde === hasta ? fmtDate(desde) : `${fmtDate(desde)} — ${fmtDate(hasta)}`}
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {PERIODS.map(p => (
              <button
                key={p.id}
                onClick={() => setPeriodo(p.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                  periodo === p.id
                    ? "bg-[#F58424] text-white shadow-sm"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {periodo === "personalizado" && (
          <div className="flex items-center gap-2 mt-3 flex-wrap">
            <input type="date" value={desde} onChange={e => setDesde(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:border-[#F58424]" />
            <span className="text-gray-400 text-sm">—</span>
            <input type="date" value={hasta} onChange={e => setHasta(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm text-gray-700 focus:outline-none focus:border-[#F58424]" />
            <button onClick={fetchAll}
              className="px-4 py-1.5 bg-[#F58424] text-white text-sm font-semibold rounded-lg hover:bg-orange-500 transition-colors">
              Consultar
            </button>
          </div>
        )}
      </div>

      {/* Section tabs */}
      <div className="bg-white border-b border-gray-100 px-6">
        <div className="flex gap-0 overflow-x-auto">
          {[
            { id: "overview",    label: "Resumen" },
            { id: "medios",      label: "Por Medio" },
            { id: "compras",     label: "Compras y Gastos" },
            { id: "cuentas",     label: "Pendientes" },
            { id: "movimientos", label: "Movimientos" },
          ].map(s => (
            <button key={s.id}
              onClick={() => setSection(s.id as any)}
              className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-all ${
                section === s.id
                  ? "border-[#F58424] text-[#F58424]"
                  : "border-transparent text-gray-500 hover:text-gray-700"
              }`}>
              {s.label}
            </button>
          ))}
          {loading && <div className="ml-auto flex items-center pr-2"><div className="animate-spin w-4 h-4 border-2 border-[#F58424] border-t-transparent rounded-full" /></div>}
        </div>
      </div>

      <div className="px-4 sm:px-6 py-5 space-y-5">

        {/* ── OVERVIEW ─────────────────────────────────────────────── */}
        {section === "overview" && (
          <>
            {/* Row 1: Primary KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <KPICard
                label="Total Vendido" value={fmtPEN(ventas.total)} sub={`${ventas.count} venta${ventas.count !== 1 ? "s" : ""}`}
                color="blue"
                tooltip="Suma de todas las ventas del periodo, basada en la fecha comercial de cada venta. No es lo mismo que cobrado."
              />
              <KPICard
                label="Total Cobrado" value={fmtPEN(cobros.total)} sub={`${cobros.count} cobro${cobros.count !== 1 ? "s" : ""}`}
                color="green"
                tooltip="Suma de pagos de ventas efectivamente recibidos en el periodo, por fechaEfectiva (cuando el dinero cambió de manos)."
              />
              <KPICard
                label="Total Desembolsado" value={fmtPEN(desembolsos.total)} sub={`${desembolsos.count} pago${desembolsos.count !== 1 ? "s" : ""}`}
                color="orange"
                tooltip="Pagos de compras y gastos realizados en el periodo, por fechaEfectiva."
              />
              <KPICard
                label="Flujo Neto" value={fmtPEN(flujo, true)}
                sub={`Cobros ${fmtPEN(cobros.total)} − Desembolsos ${fmtPEN(desembolsos.total)}${devoluciones.total > 0 ? ` − Dev ${fmtPEN(devoluciones.total)}` : ""}`}
                color={flujo >= 0 ? "green" : "red"}
                tooltip="Flujo neto = cobros del periodo − desembolsos del periodo − devoluciones del periodo. No es utilidad neta (no incluye depreciación, impuestos ni costos no pagados)."
              />
            </div>

            {/* Row 2: Secondary KPIs */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <KPICard
                label="Cuentas x Cobrar" value={fmtPEN(cxC)}
                sub="Ventas no cobradas al cierre"
                color={cxC > 0 ? "orange" : "default"}
                tooltip="Suma acumulada de ventas activas minus pagos recibidos hasta la fecha fin del periodo."
                onClick={() => setSection("cuentas")}
              />
              <KPICard
                label="Cuentas x Pagar" value={fmtPEN(cxP)}
                sub="Obligaciones no pagadas al cierre"
                color={cxP > 0 ? "red" : "default"}
                tooltip="Suma acumulada de compras y gastos activos minus pagos realizados hasta la fecha fin del periodo."
                onClick={() => setSection("cuentas")}
              />
              <KPICard
                label="Obligaciones Vencidas" value={vencidas > 0 ? `${vencidas} ($${fmtPEN(totalVencido)})` : "0"}
                sub={vencidas > 0 ? "Requieren atención" : "Al día"}
                color={vencidas > 0 ? "red" : "green"}
                tooltip="Compras y gastos con fecha de vencimiento pasada que aún no han sido completamente pagados."
                onClick={() => setSection("cuentas")}
              />
              <KPICard
                label="Ticket Promedio" value={ventas.count > 0 ? fmtPEN(ventas.total / ventas.count) : "—"}
                sub={`${ventas.count} venta${ventas.count !== 1 ? "s" : ""}`}
                color="purple"
                tooltip="Importe promedio por venta en el periodo."
              />
            </div>

            {/* Row 3: Small metrics */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {[
                { label: "Compras insumos", val: compras.total, n: compras.count },
                { label: "Gastos operativos", val: gastos.total, n: gastos.count },
                { label: "Devoluciones", val: devoluciones.total, n: devoluciones.count },
              ].map(m => (
                <div key={m.label} className="bg-white rounded-xl border border-gray-100 p-3 col-span-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">{m.label}</p>
                  <p className="text-base font-black text-gray-800 tabular-nums">{fmtPEN(m.val)}</p>
                  <p className="text-[10px] text-gray-400">{m.n} registro{m.n !== 1 ? "s" : ""}</p>
                </div>
              ))}
              <div className="bg-white rounded-xl border border-gray-100 p-3 col-span-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Rentabilidad</p>
                <p className="text-xs text-gray-400 mt-1">Pendiente de configurar</p>
              </div>
              <div className="bg-white rounded-xl border border-gray-100 p-3 col-span-2 sm:col-span-1 lg:col-span-2">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400 mb-1">Flujo 7 días</p>
                <SparkLine data={chartDays.map(d => Math.max(0, d.flujo))} color={flujo >= 0 ? "#10b981" : "#ef4444"} />
              </div>
            </div>

            {/* 7-day Evolution Chart */}
            {chartDays.length >= 2 && (
              <div className="bg-white rounded-xl border border-gray-100 p-4">
                <h3 className="text-sm font-semibold text-gray-700 mb-3">Evolución — últimos 7 días</h3>
                <EvolutionChart days={chartDays} />
              </div>
            )}
          </>
        )}

        {/* ── POR MEDIO ─────────────────────────────────────────────── */}
        {section === "medios" && (
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <div className="px-4 py-3 border-b border-gray-100">
              <h3 className="text-sm font-semibold text-gray-700">Movimientos por Medio de Pago</h3>
              <p className="text-xs text-gray-400 mt-0.5">No son saldos bancarios reales (sin conciliación)</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="text-left px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Medio</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Ingresos</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Egresos</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Devoluciones</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Neto</th>
                  </tr>
                </thead>
                <tbody>
                  {MEDIOS.map(m => {
                    const ing  = cobros.porMedio?.[m] ?? 0;
                    const egr  = desembolsos.porMedio?.[m] ?? 0;
                    const devs = devoluciones.porMedio?.[m] ?? 0;
                    const neto = ing - egr - devs;
                    if (ing === 0 && egr === 0 && devs === 0) return null;
                    return (
                      <tr key={m} className="border-b border-gray-50 hover:bg-gray-50 transition-colors">
                        <td className="px-4 py-3 font-medium text-gray-700">
                          <span className="mr-2">{medioIcon[m]}</span>{medioLabel[m]}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-700 font-semibold">{ing > 0 ? fmtPEN(ing) : "—"}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-red-600 font-semibold">{egr > 0 ? fmtPEN(egr) : "—"}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-orange-500 font-semibold">{devs > 0 ? fmtPEN(devs) : "—"}</td>
                        <td className={`px-4 py-3 text-right tabular-nums font-black ${neto >= 0 ? "text-gray-900" : "text-red-600"}`}>{fmtPEN(neto, true)}</td>
                      </tr>
                    );
                  })}
                  {/* Total row */}
                  <tr className="bg-gray-50 font-black">
                    <td className="px-4 py-3 text-gray-700">Total</td>
                    <td className="px-4 py-3 text-right tabular-nums text-emerald-700">{fmtPEN(cobros.total)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-red-600">{fmtPEN(desembolsos.total)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-orange-500">{fmtPEN(devoluciones.total)}</td>
                    <td className={`px-4 py-3 text-right tabular-nums ${flujo >= 0 ? "text-emerald-700" : "text-red-600"}`}>{fmtPEN(flujo, true)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── COMPRAS Y GASTOS ──────────────────────────────────────── */}
        {section === "compras" && (
          <div className="space-y-4">
            {/* Summary cards */}
            <div className="grid grid-cols-2 gap-3">
              <KPICard label="Compras insumos" value={fmtPEN(compras.total)} sub={`${compras.count} registros`} color="orange" />
              <KPICard label="Gastos operativos" value={fmtPEN(gastos.total)} sub={`${gastos.count} registros`} color="red" />
            </div>

            {/* Compras list */}
            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-700">Compras del periodo</h3>
                <span className="text-xs text-gray-400">{comprasData.length} registros</span>
              </div>
              {comprasData.length === 0 ? (
                <p className="px-4 py-6 text-sm text-gray-400 text-center">Sin compras en el periodo</p>
              ) : (
                <div className="divide-y divide-gray-50">
                  {comprasData.slice(0, 10).map((c: any) => (
                    <div key={c.id} className="px-4 py-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-gray-800">{c.proveedorNombre}</p>
                        <p className="text-[11px] text-gray-400">{fmtDate(c.fecha)} · {c.estadoPago}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-black tabular-nums text-orange-700">{fmtPEN(c.total)}</p>
                        {c.saldoPendiente > 0 && <p className="text-[11px] text-red-500">Pendiente {fmtPEN(c.saldoPendiente)}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Gastos list */}
            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-700">Gastos del periodo</h3>
                <span className="text-xs text-gray-400">{gastosData.length} registros</span>
              </div>
              {gastosData.length === 0 ? (
                <p className="px-4 py-6 text-sm text-gray-400 text-center">Sin gastos en el periodo</p>
              ) : (
                <div className="divide-y divide-gray-50">
                  {gastosData.slice(0, 10).map((g: any) => (
                    <div key={g.id} className="px-4 py-3 flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-gray-800">{g.concepto}</p>
                        <p className="text-[11px] text-gray-400">{fmtDate(g.fecha)} · {g.categoria} · {g.estadoPago}</p>
                      </div>
                      <div className="text-right">
                        <p className="text-sm font-black tabular-nums text-red-700">{fmtPEN(g.importe)}</p>
                        {g.saldoPendiente > 0 && <p className="text-[11px] text-red-500">Pendiente {fmtPEN(g.saldoPendiente)}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── CUENTAS PENDIENTES ────────────────────────────────────── */}
        {section === "cuentas" && (
          <div className="space-y-4">
            {/* CxC */}
            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-700">Cuentas por Cobrar</h3>
                <span className={`text-sm font-black tabular-nums ${cxC > 0 ? "text-orange-600" : "text-emerald-600"}`}>{fmtPEN(cxC)}</span>
              </div>
              {pendientesAR.length === 0 ? (
                <p className="px-4 py-6 text-sm text-gray-400 text-center">Sin cuentas pendientes</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-100">
                        <th className="text-left px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Cliente</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Total</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Cobrado</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Saldo</th>
                        <th className="text-left px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Fecha</th>
                      </tr>
                    </thead>
                    <tbody>
                      {pendientesAR.map((v: any) => (
                        <tr key={v.id} className="border-b border-gray-50 hover:bg-gray-50">
                          <td className="px-4 py-2.5 font-medium text-gray-700">{v.clienteName}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">{fmtPEN(v.totalPrice)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{fmtPEN(v.totalPaid)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-orange-600 font-black">{fmtPEN(v.saldoPendiente)}</td>
                          <td className="px-4 py-2.5 text-gray-400">{fmtDate(v.fecha)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* CxP */}
            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                <h3 className="text-sm font-semibold text-gray-700">Cuentas por Pagar</h3>
                <span className={`text-sm font-black tabular-nums ${cxP > 0 ? "text-red-600" : "text-emerald-600"}`}>{fmtPEN(cxP)}</span>
              </div>
              {pendientesAP.compras.length === 0 && pendientesAP.gastos.length === 0 ? (
                <p className="px-4 py-6 text-sm text-gray-400 text-center">Sin obligaciones pendientes</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-100">
                        <th className="text-left px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Proveedor / Concepto</th>
                        <th className="text-left px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Tipo</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Total</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Saldo</th>
                        <th className="text-left px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Vence</th>
                      </tr>
                    </thead>
                    <tbody>
                      {[
                        ...pendientesAP.compras.map((c: any) => ({ ...c, tipoBadge: "Compra", label: c.proveedorNombre, saldo: c.saldoPendiente })),
                        ...pendientesAP.gastos.map((g: any) => ({ ...g, tipoBadge: "Gasto", label: g.concepto, saldo: g.saldoPendiente })),
                      ].sort((a, b) => (a.fechaVencimiento ?? "9999").localeCompare(b.fechaVencimiento ?? "9999"))
                        .slice(0, 20)
                        .map((item: any) => {
                          const hoy = limaToday();
                          const isVencida = item.fechaVencimiento && item.fechaVencimiento < hoy;
                          return (
                            <tr key={item.id} className={`border-b border-gray-50 hover:bg-gray-50 ${isVencida ? "bg-red-50/40" : ""}`}>
                              <td className="px-4 py-2.5 font-medium text-gray-700">{item.label}</td>
                              <td className="px-4 py-2.5">
                                <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${item.tipoBadge === "Compra" ? "bg-orange-100 text-orange-700" : "bg-red-100 text-red-700"}`}>
                                  {item.tipoBadge}
                                </span>
                              </td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-gray-700">{fmtPEN(item.total ?? item.importe)}</td>
                              <td className="px-4 py-2.5 text-right tabular-nums text-red-600 font-black">{fmtPEN(item.saldo)}</td>
                              <td className={`px-4 py-2.5 ${isVencida ? "text-red-600 font-semibold" : "text-gray-400"}`}>
                                {item.fechaVencimiento ? fmtDate(item.fechaVencimiento) : "—"}
                                {isVencida && " ⚠"}
                              </td>
                            </tr>
                          );
                        })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── MOVIMIENTOS ───────────────────────────────────────────── */}
        {section === "movimientos" && (() => {
          const totalCobros = movimientos.filter((m: any) => m.tipo === "cobro").reduce((s: number, m: any) => s + m.importe, 0);
          const totalDevol  = movimientos.filter((m: any) => m.tipo === "devolucion").reduce((s: number, m: any) => s + m.importe, 0);
          const totalDesemb = movimientos.filter((m: any) => m.tipo === "desembolso").reduce((s: number, m: any) => s + m.importe, 0);
          const tipoBadge: Record<string, string> = {
            cobro:       "bg-emerald-100 text-emerald-700",
            devolucion:  "bg-orange-100 text-orange-700",
            desembolso:  "bg-red-100 text-red-700",
          };
          const medioIcon: Record<string, string> = {
            efectivo: "💵", yape: "💜", plin: "🟣", transferencia: "🏦", tarjeta: "💳", otros: "•",
          };
          return (
            <div className="space-y-4">
              {/* Summary row */}
              <div className="grid grid-cols-3 gap-3">
                <div className="bg-white rounded-xl border border-emerald-100 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Cobros</p>
                  <p className="text-base font-black text-emerald-700 tabular-nums">{fmtPEN(totalCobros)}</p>
                </div>
                <div className="bg-white rounded-xl border border-red-100 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Desembolsos</p>
                  <p className="text-base font-black text-red-600 tabular-nums">{fmtPEN(totalDesemb)}</p>
                </div>
                <div className="bg-white rounded-xl border border-orange-100 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Devoluciones</p>
                  <p className="text-base font-black text-orange-600 tabular-nums">{fmtPEN(totalDevol)}</p>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
                <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-gray-700">Movimientos de dinero</h3>
                    <p className="text-xs text-gray-400 mt-0.5">Eventos reales: cobros, pagos, devoluciones · por fecha efectiva</p>
                  </div>
                  <span className="text-xs text-gray-400">{movimientos.length} evento{movimientos.length !== 1 ? "s" : ""}</span>
                </div>
                {movimientos.length === 0 ? (
                  <p className="px-4 py-8 text-sm text-gray-400 text-center">Sin movimientos en el periodo</p>
                ) : (
                  <div className="divide-y divide-gray-50">
                    {movimientos.map((m: any, i: number) => {
                      const isIngreso = m.signo > 0;
                      return (
                        <div key={m.pagoId ?? i} className="px-4 py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={`flex-shrink-0 inline-block px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${tipoBadge[m.tipo] ?? "bg-gray-100 text-gray-600"}`}>
                              {m.tipo}
                            </span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium text-gray-800 truncate">{m.descripcion}</p>
                              <p className="text-[11px] text-gray-400">
                                {fmtDate(m.fecha)}
                                {m.medio && <> · <span>{medioIcon[m.medio] ?? "•"} {m.medio}</span></>}
                                {m.referencia && <> · <span className="italic">{m.referencia}</span></>}
                              </p>
                            </div>
                          </div>
                          <span className={`text-sm font-black tabular-nums flex-shrink-0 ${isIngreso ? "text-emerald-700" : "text-red-600"}`}>
                            {isIngreso ? "+" : "−"}{fmtPEN(m.importe)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

      </div>
    </div>
  );
}

// ── Evolution Chart (SVG) ────────────────────────────────────────────────────
function EvolutionChart({ days }: { days: any[] }) {
  const [series, setSeries] = useState({ ventas: true, cobros: true, desembolsos: false, flujo: false });
  if (!days || days.length === 0) return null;

  const all = [
    ...(series.ventas      ? days.map(d => d.ventas)      : []),
    ...(series.cobros      ? days.map(d => d.cobros)       : []),
    ...(series.desembolsos ? days.map(d => d.desembolsos)  : []),
    ...(series.flujo       ? days.map(d => d.flujo)        : []),
  ];
  const max = Math.max(...all, 1);
  const min = Math.min(...all, 0);
  const range = max - min || 1;
  const W = 100, H = 80, PAD = 2;

  function toX(i: number) { return PAD + (i / (days.length - 1)) * (W - PAD * 2); }
  function toY(v: number) { return PAD + ((max - v) / range) * (H - PAD * 2); }
  function points(key: string) {
    return days.map((d, i) => `${toX(i)},${toY(d[key])}`).join(" ");
  }

  const lines = [
    { key: "ventas",      color: "#3b82f6", label: "Ventas",      active: series.ventas },
    { key: "cobros",      color: "#10b981", label: "Cobros",       active: series.cobros },
    { key: "desembolsos", color: "#f97316", label: "Desembolsos",  active: series.desembolsos },
    { key: "flujo",       color: "#8b5cf6", label: "Flujo neto",   active: series.flujo },
  ];

  return (
    <div>
      <div className="flex gap-3 mb-3 flex-wrap">
        {lines.map(l => (
          <button key={l.key}
            onClick={() => setSeries(s => ({ ...s, [l.key]: !s[l.key as keyof typeof s] }))}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${l.active ? "opacity-100" : "opacity-40"}`}
            style={{ backgroundColor: l.color + "18", color: l.color }}
          >
            <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: l.color }} />
            {l.label}
          </button>
        ))}
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-32" preserveAspectRatio="none">
        {/* Grid lines */}
        {[0.25, 0.5, 0.75].map(f => (
          <line key={f} x1={PAD} x2={W - PAD} y1={PAD + f * (H - PAD * 2)} y2={PAD + f * (H - PAD * 2)}
            stroke="#f3f4f6" strokeWidth="0.5" />
        ))}
        {/* Zero line */}
        {min < 0 && (
          <line x1={PAD} x2={W - PAD} y1={toY(0)} y2={toY(0)} stroke="#e5e7eb" strokeWidth="0.8" strokeDasharray="1,1" />
        )}
        {/* Series */}
        {lines.filter(l => l.active).map(l => (
          <polyline key={l.key} fill="none" stroke={l.color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"
            points={points(l.key)} />
        ))}
      </svg>
      {/* X axis labels */}
      <div className="flex justify-between mt-1 px-1">
        {days.map((d, i) => {
          if (days.length <= 7 || i % Math.ceil(days.length / 7) === 0) {
            const parts = d.dia.split("-");
            return <span key={i} className="text-[10px] text-gray-400">{parts[2]}/{parts[1]}</span>;
          }
          return null;
        })}
      </div>
    </div>
  );
}
