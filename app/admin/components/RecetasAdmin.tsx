"use client";
import { useState, useEffect, useCallback } from "react";

function fmtPEN(n: number | null | undefined, decimals = 2) {
  if (n == null) return "—";
  return `S/${n.toLocaleString("es-PE", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

export default function RecetasAdmin() {
  const token = typeof window !== "undefined" ? (localStorage.getItem("admin_token_v2") ?? "") : "";
  const auth = { Authorization: `Bearer ${token}` };

  const [recetas, setRecetas] = useState<any[]>([]);
  const [insumos, setInsumos] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [editReceta, setEditReceta] = useState<any>(null);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState<any>({ nombre:"", descripcion:"", rendimiento:1, mermaEstandar:0, precioVenta:0, notas:"", ingredientes:[] });

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [rr, ri] = await Promise.all([
        fetch("/api/recetas2", { headers: auth }),
        fetch("/api/insumos", { headers: auth }),
      ]);
      const rd = await rr.json(); setRecetas(rd.recetas ?? []);
      const id = await ri.json(); setInsumos(id.insumos ?? []);
    } finally { setLoading(false); }
  }, [token]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const openAdd = () => {
    setEditReceta(null);
    setForm({ nombre:"", descripcion:"", rendimiento:1, mermaEstandar:0, precioVenta:0, notas:"", ingredientes:[] });
    setShowForm(true);
  };
  const openEdit = (r: any) => {
    setEditReceta(r);
    setForm({ nombre:r.nombre, descripcion:r.descripcion??"", rendimiento:r.rendimiento??1, mermaEstandar:r.mermaEstandar??0, precioVenta:r.precioVenta??0, notas:r.notas??"", ingredientes:[...(r.ingredientes??[])] });
    setShowForm(true);
  };
  const save = async () => {
    if (!form.nombre.trim()) return;
    setSaving(true);
    try {
      const payload = { ...form, precioVenta: parseFloat(form.precioVenta) || 0 };
      if (editReceta) {
        await fetch(`/api/recetas2/${editReceta.id}`, { method:"PATCH", headers:{...auth,"Content-Type":"application/json"}, body:JSON.stringify(payload) });
      } else {
        await fetch("/api/recetas2", { method:"POST", headers:{...auth,"Content-Type":"application/json"}, body:JSON.stringify(payload) });
      }
      setShowForm(false);
      fetchAll();
    } finally { setSaving(false); }
  };
  const deleteReceta = async (id: string) => {
    if (!confirm("¿Desactivar esta receta?")) return;
    await fetch(`/api/recetas2/${id}`, { method:"DELETE", headers:auth });
    fetchAll();
  };

  const addIngrediente = () => {
    setForm((f: any) => ({ ...f, ingredientes:[...f.ingredientes, { insumoId:"", nombre:"", cantidad:1, unidad:"g", factorConversion:1, esOpcional:false }] }));
  };
  const updateIng = (i: number, field: string, value: any) => {
    setForm((f: any) => {
      const ings = [...f.ingredientes];
      ings[i] = { ...ings[i], [field]:value };
      if (field === "insumoId") {
        const ins = insumos.find((x: any) => x.id === value);
        if (ins) { ings[i].nombre = ins.nombre; ings[i].unidad = ins.unidadBase; }
      }
      return { ...f, ingredientes: ings };
    });
  };
  const removeIng = (i: number) => {
    setForm((f: any) => ({ ...f, ingredientes: f.ingredientes.filter((_: any, idx: number) => idx !== i) }));
  };

  return (
    <div className="bg-gray-50 min-h-full">
      <div className="px-4 sm:px-6 py-5 space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-gray-800">Recetas</h2>
          <button onClick={openAdd}
            className="px-4 py-1.5 bg-[#F58424] text-white text-sm font-semibold rounded-lg hover:bg-orange-500">
            + Nueva receta
          </button>
        </div>

        {loading ? (
          <div className="bg-white rounded-xl border border-gray-100 p-8 text-center text-sm text-gray-400">Cargando...</div>
        ) : recetas.length === 0 ? (
          <div className="bg-white rounded-xl border border-gray-100 p-8 text-center text-sm text-gray-400">Sin recetas registradas</div>
        ) : (
          <div className="space-y-3">
            {recetas.map((r: any) => {
              const costo = r.costo ?? {};
              const pv = r.precioVenta ?? 0;
              const ct = costo.costoTotal ?? 0;
              const margen = pv > 0 ? ((pv - ct) / pv * 100) : null;
              const fc = pv > 0 ? (ct / pv * 100) : null;
              return (
                <div key={r.id} className="bg-white rounded-xl border border-gray-100 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-gray-800">{r.nombre}</h3>
                      {r.descripcion && <p className="text-xs text-gray-400 mt-0.5">{r.descripcion}</p>}
                      <div className="flex flex-wrap gap-3 mt-2 text-xs">
                        <span className="text-gray-500">Rendimiento: <strong>{r.rendimiento ?? 1} porción{(r.rendimiento ?? 1) !== 1 ? "es" : ""}</strong></span>
                        {r.mermaEstandar > 0 && <span className="text-orange-600">Merma: {r.mermaEstandar}%</span>}
                        <span className="text-gray-500">Ingredientes: <strong>{(r.ingredientes ?? []).length}</strong></span>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      {pv > 0 && <p className="text-sm font-black text-gray-800">{fmtPEN(pv)}</p>}
                      {ct > 0 && <p className="text-xs text-gray-500">Costo: {fmtPEN(ct, 4)}</p>}
                      {margen != null && <p className={`text-xs font-semibold ${margen >= 50 ? "text-emerald-600" : margen >= 30 ? "text-orange-600" : "text-red-600"}`}>Margen: {margen.toFixed(1)}%</p>}
                      {fc != null && <p className="text-xs text-gray-400">Food cost: {fc.toFixed(1)}%</p>}
                    </div>
                  </div>
                  {costo.insumosSinCosto?.length > 0 && (
                    <p className="mt-2 text-[11px] text-red-500">⚠ Sin CPP: {costo.insumosSinCosto.join(", ")}</p>
                  )}
                  <div className="flex justify-end gap-3 mt-3 pt-3 border-t border-gray-50">
                    <button onClick={() => openEdit(r)} className="text-xs text-gray-500 hover:underline">Editar</button>
                    <button onClick={() => deleteReceta(r.id)} className="text-xs text-red-500 hover:underline">Desactivar</button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ── Form Modal ── */}
      {showForm && (
        <div className="fixed inset-0 bg-black/50 flex items-start justify-center z-50 p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl w-full max-w-2xl shadow-2xl my-4">
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between sticky top-0 bg-white z-10">
              <h3 className="text-base font-bold text-gray-900">{editReceta ? "Editar receta" : "Nueva receta"}</h3>
              <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Nombre *</label>
                  <input value={form.nombre} onChange={e => setForm((f: any) => ({...f, nombre:e.target.value}))}
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" placeholder="Ej: Pequeño Dilema" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Precio venta</label>
                  <input type="number" min="0" step="0.5" value={form.precioVenta} onChange={e => setForm((f: any) => ({...f, precioVenta:e.target.value}))}
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Rendimiento (porciones)</label>
                  <input type="number" min="1" value={form.rendimiento} onChange={e => setForm((f: any) => ({...f, rendimiento:parseInt(e.target.value)||1}))}
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Merma estándar (%)</label>
                  <input type="number" min="0" max="100" value={form.mermaEstandar} onChange={e => setForm((f: any) => ({...f, mermaEstandar:parseFloat(e.target.value)||0}))}
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Descripción</label>
                  <input value={form.descripcion} onChange={e => setForm((f: any) => ({...f, descripcion:e.target.value}))}
                    className="mt-1 w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]" />
                </div>
              </div>

              {/* Ingredientes */}
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Ingredientes</label>
                  <button onClick={addIngrediente} className="text-xs text-[#F58424] font-semibold hover:underline">+ Agregar</button>
                </div>
                {form.ingredientes.length === 0 ? (
                  <p className="text-xs text-gray-400 text-center py-3">Sin ingredientes</p>
                ) : (
                  <div className="space-y-2">
                    {form.ingredientes.map((ing: any, i: number) => (
                      <div key={i} className="flex gap-2 items-center">
                        <select value={ing.insumoId} onChange={e => updateIng(i, "insumoId", e.target.value)}
                          className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-[#F58424]">
                          <option value="">Selecciona insumo</option>
                          {insumos.map((ins: any) => <option key={ins.id} value={ins.id}>{ins.nombre}</option>)}
                        </select>
                        <input type="number" min="0.001" step="0.001" value={ing.cantidad}
                          onChange={e => updateIng(i, "cantidad", parseFloat(e.target.value)||0)}
                          className="w-20 border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-[#F58424]" placeholder="Cant." />
                        <span className="text-xs text-gray-400 w-10">{ing.unidad}</span>
                        <button onClick={() => removeIng(i)} className="text-red-400 hover:text-red-600 text-sm font-bold">×</button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-100 flex justify-end gap-2 sticky bottom-0 bg-white">
              <button onClick={() => setShowForm(false)} className="px-4 py-2 text-sm font-semibold text-gray-600 hover:bg-gray-100 rounded-lg">Cancelar</button>
              <button onClick={save} disabled={saving}
                className="px-4 py-2 text-sm font-semibold bg-[#F58424] text-white rounded-lg hover:bg-orange-500 disabled:opacity-50">
                {saving ? "Guardando..." : "Guardar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
