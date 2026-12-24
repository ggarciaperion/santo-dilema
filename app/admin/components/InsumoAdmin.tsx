"use client";
import { useState, useEffect, useCallback } from "react";

function fmtPEN(n: number | null | undefined) {
  if (n == null) return "—";
  return `S/${n.toLocaleString("es-PE", { minimumFractionDigits: 4, maximumFractionDigits: 4 })}`;
}
function fmtDate(iso: string) {
  if (!iso) return "";
  const [y, m, d] = iso.split("-");
  const months = ["ene","feb","mar","abr","may","jun","jul","ago","sep","oct","nov","dic"];
  return `${parseInt(d)} ${months[parseInt(m)-1]} ${y}`;
}

const CATEGORIAS = ["ingrediente", "empaque", "bebida", "condimento", "limpieza", "otro"];
const UNIDADES_BASE = ["g", "ml", "unidad", "kg", "litro"];
const TIPO_BADGE: Record<string,string> = {
  compra: "bg-emerald-100 text-emerald-700",
  consumo: "bg-blue-100 text-blue-700",
  merma: "bg-red-100 text-red-700",
  ajuste_positivo: "bg-teal-100 text-teal-700",
  ajuste_negativo: "bg-orange-100 text-orange-700",
  devolucion_proveedor: "bg-purple-100 text-purple-700",
  reversion: "bg-gray-100 text-gray-700",
  inicial: "bg-yellow-100 text-yellow-700",
};

export default function InsumoAdmin() {
  const token = typeof window !== "undefined" ? (localStorage.getItem("admin_token_v2") ?? "") : "";
  const auth = { Authorization: `Bearer ${token}` };

  const [tab, setTab] = useState<"insumos" | "kardex" | "mermas">("insumos");
  const [insumos, setInsumos] = useState<any[]>([]);
  const [kardex, setKardex] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  // Insumos filters
  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState("all");

  // Kardex selected insumo
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [kardexLoading, setKardexLoading] = useState(false);

  // Add/Edit insumo modal
  const [showForm, setShowForm] = useState(false);
  const [editInsumo, setEditInsumo] = useState<any>(null);
  const [form, setForm] = useState({ nombre:"", categoria:"ingrediente", unidadBase:"g", stockMinimo:0, stockInicial:0, costoInicial:0 });
  const [saving, setSaving] = useState(false);

  // Ajuste modal
  const [showAjuste, setShowAjuste] = useState(false);
  const [ajusteInsumo, setAjusteInsumo] = useState<any>(null);
  const [ajuste, setAjuste] = useState({ tipo:"compra", cantidad:0, costoUnitario:0, referencia:"", notas:"" });
  const [ajusteSaving, setAjusteSaving] = useState(false);

  const fetchInsumos = useCallback(async () => {
    setLoading(true);
    try {
      const r = await fetch("/api/insumos", { headers: auth });
      const d = await r.json();
      setInsumos(d.insumos ?? []);
    } finally { setLoading(false); }
  }, [token]);

  const fetchKardex = useCallback(async (id: string) => {
    setKardexLoading(true);
    try {
      const r = await fetch(`/api/insumos/${id}/kardex?limit=100`, { headers: auth });
      const d = await r.json();
      setKardex(d.movimientos ?? []);
    } finally { setKardexLoading(false); }
  }, [token]);

  useEffect(() => { fetchInsumos(); }, [fetchInsumos]);

  useEffect(() => {
    if (selectedId) fetchKardex(selectedId);
  }, [selectedId, fetchKardex]);

  const openAdd = () => {
    setEditInsumo(null);
    setForm({ nombre:"", categoria:"ingrediente", unidadBase:"g", stockMinimo:0, stockInicial:0, costoInicial:0 });
    setShowForm(true);
  };
  const openEdit = (ins: any) => {
    setEditInsumo(ins);
    setForm({ nombre: ins.nombre, categoria: ins.categoria, unidadBase: ins.unidadBase, stockMinimo: ins.stockMinimo ?? 0, stockInicial:0, costoInicial:0 });
    setShowForm(true);
  };
  const saveInsumo = async () => {
    if (!form.nombre.trim()) return;
    setSaving(true);
    try {
      if (editInsumo) {
        await fetch(`/api/insumos/${editInsumo.id}`, { method:"PATCH", headers:{...auth,"Content-Type":"application/json"}, body:JSON.stringify({ nombre:form.nombre, categoria:form.categoria, unidadBase:form.unidadBase, stockMinimo:form.stockMinimo }) });
      } else {
        await fetch("/api/insumos", { method:"POST", headers:{...auth,"Content-Type":"application/json"}, body:JSON.stringify(form) });
      }
      setShowForm(false);
      fetchInsumos();
    } finally { setSaving(false); }
  };

  const openAjuste = (ins: any) => {
    setAjusteInsumo(ins);
    setAjuste({ tipo:"compra", cantidad:0, costoUnitario:ins.costoPromedioPonderado ?? 0, referencia:"", notas:"" });
    setShowAjuste(true);
  };
  const saveAjuste = async () => {
    if (!ajusteInsumo || ajuste.cantidad <= 0) return;
    setAjusteSaving(true);
    try {
      const payload: any = { tipo: ajuste.tipo, cantidad: ajuste.cantidad, referencia: ajuste.referencia || undefined, notas: ajuste.notas || undefined };
      if (["compra","inicial"].includes(ajuste.tipo) && ajuste.costoUnitario > 0) payload.costoUnitario = ajuste.costoUnitario;
      await fetch(`/api/insumos/${ajusteInsumo.id}/ajuste`, { method:"POST", headers:{...auth,"Content-Type":"application/json"}, body:JSON.stringify(payload) });
      setShowAjuste(false);
      fetchInsumos();
      if (selectedId === ajusteInsumo.id) fetchKardex(ajusteInsumo.id);
    } finally { setAjusteSaving(false); }
  };
  const deleteInsumo = async (id: string) => {
    if (!confirm("¿Desactivar este insumo?")) return;
    await fetch(`/api/insumos/${id}`, { method:"DELETE", headers:auth });
    fetchInsumos();
  };

  const filtered = insumos.filter(i => {
    if (catFilter !== "all" && i.categoria !== catFilter) return false;
    if (search && !i.nombre.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const mermas = kardex.filter(m => m.tipo === "merma");
  const totalMermas = mermas.reduce((s, m) => s + (m.cantidad ?? 0), 0);

  return (
    <div className="bg-gray-50 min-h-full">
      {/* Tabs */}
      <div className="bg-white border-b border-gray-100 px-4">
        <div className="flex gap-0">
          {[
            { id:"insumos", label:"Insumos" },
            { id:"kardex",  label:"Historial de inventario" },
            { id:"mermas",  label:"Registrar pérdida" },
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id as any)}
              className={`px-4 py-2.5 text-xs font-semibold whitespace-nowrap border-b-2 transition-all ${tab === t.id ? "border-[#F58424] text-[#F58424]" : "border-transparent text-gray-500 hover:text-gray-700"}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 sm:px-6 py-5 space-y-4">

        {/* ── INSUMOS ── */}
        {tab === "insumos" && (
          <>
            <div className="flex flex-col sm:flex-row gap-2 items-start sm:items-center justify-between">
              <div className="flex gap-2 flex-wrap">
                <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Buscar..."
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-[#F58424]" />
                <select value={catFilter} onChange={e => setCatFilter(e.target.value)}
                  className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-[#F58424]">
                  <option value="all">Todas categorías</option>
                  {CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <button onClick={openAdd}
                className="px-4 py-1.5 bg-[#F58424] text-white text-sm font-semibold rounded-lg hover:bg-orange-500 transition-colors">
                + Nuevo insumo
              </button>
            </div>

            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              {loading ? (
                <p className="px-4 py-8 text-sm text-gray-400 text-center">Cargando...</p>
              ) : filtered.length === 0 ? (
                <p className="px-4 py-8 text-sm text-gray-400 text-center">Sin insumos registrados</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-100">
                        <th className="text-left px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Código</th>
                        <th className="text-left px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Insumo</th>
                        <th className="text-left px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Categoría</th>
                        <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Stock</th>
                        <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Costo prom.</th>
                        <th className="text-right px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-gray-400">Acciones</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((ins: any) => {
                        const bajo = ins.stockMinimo > 0 && ins.stockActual <= ins.stockMinimo;
                        return (
                          <tr key={ins.id} className={`border-b border-gray-50 hover:bg-gray-50 ${bajo ? "bg-red-50/30" : ""}`}>
                            <td className="px-4 py-3 font-mono text-xs text-gray-400">{ins.codigo ?? "—"}</td>
                            <td className="px-4 py-3 font-medium text-gray-800">
                              {ins.nombre}
                              {bajo && <span className="ml-2 text-[10px] font-semibold text-red-600 bg-red-100 px-1.5 py-0.5 rounded">Stock bajo</span>}
                            </td>
                            <td className="px-4 py-3 text-gray-500">{ins.categoria}</td>
                            <td className="px-4 py-3 text-right tabular-nums text-gray-700 font-semibold">
                              {(ins.stockActual ?? 0).toFixed(2)} {ins.unidadBase}
                            </td>
                            <td className="px-4 py-3 text-right tabular-nums text-gray-500 text-xs">{fmtPEN(ins.costoPromedioPonderado)}</td>
                            <td className="px-4 py-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button onClick={() => { setSelectedId(ins.id); setTab("kardex"); }}
                                  className="text-xs text-blue-600 hover:underline">Kardex</button>
                                <span className="text-gray-200">|</span>
                                <button onClick={() => openAjuste(ins)}
                                  className="text-xs text-emerald-600 hover:underline">Movimiento</button>
                                <span className="text-gray-200">|</span>
                                <button onClick={() => openEdit(ins)}
                                  className="text-xs text-gray-500 hover:underline">Editar</button>
                                <span className="text-gray-200">|</span>
                                <button onClick={() => deleteInsumo(ins.id)}
                                  className="text-xs text-red-500 hover:underline">✕</button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}

        {/* ── KARDEX ── */}
        {tab === "kardex" && (
          <div className="space-y-4">
            <div className="flex gap-2 flex-wrap items-center">
              <select value={selectedId ?? ""} onChange={e => setSelectedId(e.target.value || null)}
                className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-[#F58424] flex-1 max-w-xs">
                <option value="">Selecciona un insumo</option>
                {insumos.map((i: any) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
              </select>
              {selectedId && (
                <button onClick={() => fetchKardex(selectedId)}
                  className="px-3 py-1.5 bg-gray-100 text-gray-600 text-sm rounded-lg hover:bg-gray-200">
                  Actualizar
                </button>
              )}
            </div>

            {selectedId && (() => {
              const ins = insumos.find(i => i.id === selectedId);
              return ins ? (
                <div className="grid grid-cols-3 gap-3">
                  <div className="bg-white rounded-xl border border-gray-100 p-3 text-center">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Stock actual</p>
                    <p className="text-base font-black text-gray-800">{(ins.stockActual ?? 0).toFixed(2)} {ins.unidadBase}</p>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-100 p-3 text-center">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">CPP</p>
                    <p className="text-base font-black text-gray-800">{fmtPEN(ins.costoPromedioPonderado)}</p>
                  </div>
                  <div className="bg-white rounded-xl border border-gray-100 p-3 text-center">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Valor stock</p>
                    <p className="text-base font-black text-gray-800">{fmtPEN((ins.stockActual ?? 0) * (ins.costoPromedioPonderado ?? 0))}</p>
                  </div>
                </div>
              ) : null;
            })()}

            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100">
                <h3 className="text-sm font-semibold text-gray-700">Movimientos</h3>
              </div>
              {!selectedId ? (
                <p className="px-4 py-8 text-sm text-gray-400 text-center">Selecciona un insumo</p>
              ) : kardexLoading ? (
                <p className="px-4 py-8 text-sm text-gray-400 text-center">Cargando...</p>
              ) : kardex.length === 0 ? (
                <p className="px-4 py-8 text-sm text-gray-400 text-center">Sin movimientos</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-gray-100">
                        <th className="text-left px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Fecha</th>
                        <th className="text-left px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Tipo</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Cantidad</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Stock Ant.</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Stock Post.</th>
                        <th className="text-right px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Costo Unit.</th>
                        <th className="text-left px-4 py-2 text-gray-400 font-semibold uppercase tracking-wide">Ref.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {kardex.map((m: any, i: number) => (
                        <tr key={m.id ?? i} className="border-b border-gray-50 hover:bg-gray-50">
                          <td className="px-4 py-2.5 text-gray-500">{fmtDate(m.fecha ?? m.createdAt?.slice(0,10))}</td>
                          <td className="px-4 py-2.5">
                            <span className={`inline-block px-1.5 py-0.5 rounded text-[10px] font-semibold ${TIPO_BADGE[m.tipo] ?? "bg-gray-100 text-gray-600"}`}>
                              {m.tipo}
                            </span>
                          </td>
                          <td className={`px-4 py-2.5 text-right tabular-nums font-semibold ${m.signo > 0 ? "text-emerald-700" : "text-red-600"}`}>
                            {m.signo > 0 ? "+" : ""}{(m.cantidad ?? 0).toFixed(2)}
                          </td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-gray-500">{(m.stockAnterior ?? 0).toFixed(2)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-gray-700 font-semibold">{(m.stockPosterior ?? 0).toFixed(2)}</td>
                          <td className="px-4 py-2.5 text-right tabular-nums text-gray-500">{m.costoUnitario ? fmtPEN(m.costoUnitario) : "—"}</td>
                          <td className="px-4 py-2.5 text-gray-400 max-w-[120px] truncate">{m.referencia ?? m.notas ?? ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ── MERMAS ── */}
        {tab === "mermas" && (
          <div className="space-y-4">
            <div className="flex gap-2 items-center">
              <select value={selectedId ?? ""} onChange={e => setSelectedId(e.target.value || null)}
                className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-[#F58424] flex-1 max-w-xs">
                <option value="">Selecciona un insumo</option>
                {insumos.map((i: any) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
              </select>
            </div>

            {selectedId && mermas.length > 0 && (
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white rounded-xl border border-red-100 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Total merma</p>
                  <p className="text-base font-black text-red-600">{totalMermas.toFixed(2)}</p>
                </div>
                <div className="bg-white rounded-xl border border-orange-100 p-3 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-gray-400">Eventos</p>
                  <p className="text-base font-black text-orange-600">{mermas.length}</p>
                </div>
              </div>
            )}

            <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
              <div className="px-4 py-3 border-b border-gray-100">
                <h3 className="text-sm font-semibold text-gray-700">Registro de mermas</h3>
              </div>
              {!selectedId ? (
                <p className="px-4 py-8 text-sm text-gray-400 text-center">Selecciona un insumo para ver sus mermas</p>
              ) : kardexLoading ? (
                <p className="px-4 py-8 text-sm text-gray-400 text-center">Cargando...</p>
              ) : mermas.length === 0 ? (
                <p className="px-4 py-8 text-sm text-gray-400 text-center">Sin mermas registradas para este insumo</p>
              ) : (
                <div className="divide-y divide-gray-50">
                  {mermas.map((m: any, i: number) => (
                    <div key={m.id ?? i} className="px-4 py-3 flex items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-medium text-gray-800">{fmtDate(m.fecha ?? m.createdAt?.slice(0,10))}</p>
                        <p className="text-xs text-gray-400">{m.notas ?? m.referencia ?? "Sin descripción"}</p>
                      </div>
                      <span className="text-sm font-black text-red-600 tabular-nums">-{(m.cantidad ?? 0).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

      </div>

      {/* ── Add/Edit Insumo Modal ── */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="text-base font-bold text-gray-900">{editInsumo ? "Editar insumo" : "Nuevo insumo"}</h3>
              <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
            </div>
            <div className="px-6 py-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Nombre *</label>
                <input value={form.nombre} onChange={e => setForm(f => ({...f, nombre:e.target.value}))}
                  className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" placeholder="Ej: Alitas de pollo" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Categoría</label>
                  <select value={form.categoria} onChange={e => setForm(f => ({...f, categoria:e.target.value}))}
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]">
                    {CATEGORIAS.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Unidad base</label>
                  <select value={form.unidadBase} onChange={e => setForm(f => ({...f, unidadBase:e.target.value}))}
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]">
                    {UNIDADES_BASE.map(u => <option key={u} value={u}>{u}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Stock mínimo</label>
                <input type="number" min="0" value={form.stockMinimo} onChange={e => setForm(f => ({...f, stockMinimo:parseFloat(e.target.value)||0}))}
                  className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
              </div>
              {!editInsumo && (
                <div className="grid grid-cols-2 gap-3 pt-2 border-t border-gray-100">
                  <div>
                    <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Stock inicial</label>
                    <input type="number" min="0" value={form.stockInicial} onChange={e => setForm(f => ({...f, stockInicial:parseFloat(e.target.value)||0}))}
                      className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Costo unitario</label>
                    <input type="number" min="0" step="0.0001" value={form.costoInicial} onChange={e => setForm(f => ({...f, costoInicial:parseFloat(e.target.value)||0}))}
                      className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
                  </div>
                </div>
              )}
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2">
              <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
              <button onClick={saveInsumo} disabled={saving}
                className="px-4 py-2 text-sm font-semibold bg-[#F58424] text-white rounded-lg hover:bg-orange-500 disabled:opacity-50">
                {saving ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Ajuste Modal ── */}
      {showAjuste && ajusteInsumo && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl w-full max-w-md shadow-2xl">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-gray-900">Registrar movimiento</h3>
                <p className="text-xs text-gray-400 mt-0.5">{ajusteInsumo.nombre} · Stock: {(ajusteInsumo.stockActual ?? 0).toFixed(2)} {ajusteInsumo.unidadBase}</p>
              </div>
              <button onClick={() => setShowAjuste(false)} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
            </div>
            <div className="px-6 py-4 space-y-3">
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Tipo</label>
                <select value={ajuste.tipo} onChange={e => setAjuste(a => ({...a, tipo:e.target.value}))}
                  className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]">
                  <option value="compra">Compra (entrada)</option>
                  <option value="consumo">Consumo</option>
                  <option value="merma">Merma</option>
                  <option value="ajuste_positivo">Ajuste positivo</option>
                  <option value="ajuste_negativo">Ajuste negativo</option>
                  <option value="devolucion_proveedor">Devolución a proveedor</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Cantidad *</label>
                  <input type="number" min="0.001" step="0.001" value={ajuste.cantidad}
                    onChange={e => setAjuste(a => ({...a, cantidad:parseFloat(e.target.value)||0}))}
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
                </div>
                {["compra","inicial"].includes(ajuste.tipo) && (
                  <div>
                    <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Costo unit.</label>
                    <input type="number" min="0" step="0.0001" value={ajuste.costoUnitario}
                      onChange={e => setAjuste(a => ({...a, costoUnitario:parseFloat(e.target.value)||0}))}
                      className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
                  </div>
                )}
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Referencia</label>
                <input value={ajuste.referencia} onChange={e => setAjuste(a => ({...a, referencia:e.target.value}))}
                  className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" placeholder="Nro. factura, etc." />
              </div>
              <div>
                <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Notas</label>
                <input value={ajuste.notas} onChange={e => setAjuste(a => ({...a, notas:e.target.value}))}
                  className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2">
              <button onClick={() => setShowAjuste(false)} className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
              <button onClick={saveAjuste} disabled={ajusteSaving || ajuste.cantidad <= 0}
                className="px-4 py-2 text-sm font-semibold bg-[#F58424] text-white rounded-lg hover:bg-orange-500 disabled:opacity-50">
                {ajusteSaving ? "Guardando..." : "Registrar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
