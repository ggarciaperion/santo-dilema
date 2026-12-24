"use client";
import { useState, useEffect, useCallback } from "react";

function fmtPEN(n: number | null | undefined, d = 2) {
  if (n == null) return "—";
  return `S/${n.toLocaleString("es-PE", { minimumFractionDigits: d, maximumFractionDigits: d })}`;
}
function pct(n: number | null | undefined) {
  if (n == null) return "—";
  return `${n.toFixed(1)}%`;
}

export default function CostosAdmin() {
  const token = typeof window !== "undefined" ? (localStorage.getItem("admin_token_v2") ?? "") : "";
  const auth = { Authorization: `Bearer ${token}` };

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [sortBy, setSortBy] = useState<"margenPct" | "foodCostPct" | "nombre">("margenPct");

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/costos/resumen", { headers: auth });
      const d = await r.json();
      setData(d);
    } finally { setLoading(false); }
  }, [token]);

  useEffect(() => { fetchData(); }, [fetchData]);

  if (loading) return <div className="p-8 text-center text-sm text-gray-400">Cargando análisis de costos...</div>;
  if (!data) return null;

  const resumen: any[] = [...(data.resumen ?? [])].sort((a, b) => {
    if (sortBy === "nombre") return a.nombre.localeCompare(b.nombre);
    if (sortBy === "foodCostPct") return (b.foodCostPct ?? 999) - (a.foodCostPct ?? 999);
    return (b.margenPct ?? -999) - (a.margenPct ?? -999);
  });

  const cobertura = data.cobertura ?? {};
  const completos = resumen.filter(r => !r.incompleta);
  const avgMargen = completos.length > 0 ? completos.reduce((s, r) => s + (r.margenPct ?? 0), 0) / completos.length : null;
  const avgFC = completos.length > 0 ? completos.reduce((s, r) => s + (r.foodCostPct ?? 0), 0) / completos.length : null;

  return (
    <div className="bg-gray-50 min-h-full">
      <div className="px-4 sm:px-6 py-5 space-y-4">
        {/* KPI Summary */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-gray-100 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Recetas</p>
            <p className="text-xl font-black text-gray-800">{cobertura.total ?? 0}</p>
          </div>
          <div className="bg-white rounded-xl border border-emerald-100 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Con costo completo</p>
            <p className="text-xl font-black text-emerald-700">{cobertura.completos ?? 0}</p>
          </div>
          <div className="bg-white rounded-xl border border-blue-100 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Margen prom.</p>
            <p className="text-xl font-black text-blue-700">{pct(avgMargen)}</p>
          </div>
          <div className="bg-white rounded-xl border border-orange-100 p-3 text-center">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Food cost prom.</p>
            <p className="text-xl font-black text-orange-600">{pct(avgFC)}</p>
          </div>
        </div>

        {/* Table */}
        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-700">Análisis por receta</h3>
            <div className="flex gap-2">
              {[
                { id:"margenPct", label:"Margen" },
                { id:"foodCostPct", label:"Food cost" },
                { id:"nombre", label:"Nombre" },
              ].map(s => (
                <button key={s.id} onClick={() => setSortBy(s.id as any)}
                  className={`text-xs font-semibold px-2 py-1 rounded transition-all ${sortBy === s.id ? "bg-[#F58424] text-white" : "bg-gray-100 text-gray-600"}`}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {resumen.length === 0 ? (
            <p className="px-4 py-8 text-sm text-gray-400 text-center">Sin recetas con análisis de costos</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-gray-100">
                    <th className="text-left px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Receta</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">P. Venta</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Costo total</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Margen</th>
                    <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Food cost</th>
                    <th className="text-left px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Estado</th>
                  </tr>
                </thead>
                <tbody>
                  {resumen.map((r: any) => {
                    const good = !r.incompleta && r.margenPct != null;
                    const margenColor = r.margenPct == null ? "text-gray-400" : r.margenPct >= 60 ? "text-emerald-700" : r.margenPct >= 40 ? "text-blue-700" : r.margenPct >= 20 ? "text-orange-600" : "text-red-600";
                    const fcColor = r.foodCostPct == null ? "text-gray-400" : r.foodCostPct <= 25 ? "text-emerald-700" : r.foodCostPct <= 40 ? "text-orange-600" : "text-red-600";
                    return (
                      <tr key={r.id} className="border-b border-gray-50 hover:bg-gray-50">
                        <td className="px-4 py-3 font-medium text-gray-800">{r.nombre}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-700">{r.precioVenta > 0 ? fmtPEN(r.precioVenta) : "—"}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-gray-500">{r.costoTotal > 0 ? fmtPEN(r.costoTotal, 4) : "—"}</td>
                        <td className={`px-4 py-3 text-right tabular-nums font-bold ${margenColor}`}>{pct(r.margenPct)}</td>
                        <td className={`px-4 py-3 text-right tabular-nums font-bold ${fcColor}`}>{pct(r.foodCostPct)}</td>
                        <td className="px-4 py-3">
                          {r.incompleta ? (
                            <span className="text-[11px] text-orange-600 bg-orange-50 px-1.5 py-0.5 rounded">
                              Incompleta ({r.cobertura.conCosto}/{r.cobertura.total})
                            </span>
                          ) : (
                            <span className="text-[11px] text-emerald-600 bg-emerald-50 px-1.5 py-0.5 rounded">Completa</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Legend */}
        <div className="bg-white rounded-xl border border-gray-100 p-4">
          <h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-3">Referencia de márgenes</h4>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-emerald-500"/><span>≥ 60% — Excelente</span></div>
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-blue-500"/><span>40-59% — Bueno</span></div>
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-orange-400"/><span>20-39% — Regular</span></div>
            <div className="flex items-center gap-2"><span className="w-3 h-3 rounded bg-red-500"/><span>&lt; 20% — Crítico</span></div>
          </div>
        </div>
      </div>
    </div>
  );
}
