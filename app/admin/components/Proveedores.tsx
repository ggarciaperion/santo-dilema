"use client";
// ============================================================
// Proveedores — CRUD de proveedores
// ============================================================

import { useState, useEffect, useCallback } from "react";
import type { ProveedorCategoria } from "@/lib/compras-types";

const CATEGORIA_LABEL: Record<ProveedorCategoria, string> = {
  "insumos-carnes": "Carnes",
  "insumos-vegetales": "Vegetales",
  "insumos-bebidas": "Bebidas",
  "insumos-envases": "Envases",
  servicios: "Servicios",
  marketing: "Marketing",
  tecnologia: "Tecnología",
  otros: "Otros",
};

const CONDICION_LABEL: Record<string, string> = {
  contado: "Contado",
  credito: "Crédito",
  mixto: "Mixto",
};

interface ProveedoresProps {
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

const emptyForm = {
  razonSocial: "",
  nombreComercial: "",
  ruc: "",
  contacto: "",
  telefono: "",
  whatsapp: "",
  email: "",
  direccion: "",
  categoria: "otros" as ProveedorCategoria,
  condicionPago: "contado" as "contado" | "credito" | "mixto",
  diasCredito: "",
  observaciones: "",
};

export default function Proveedores({ authFetch }: ProveedoresProps) {
  const [list, setList] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [categoria, setCategoria] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [formLoading, setFormLoading] = useState(false);
  const [formError, setFormError] = useState("");
  const [formSuccess, setFormSuccess] = useState("");

  const [detailId, setDetailId] = useState<string | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ activos: "false" });
      if (search) params.set("search", search);
      if (categoria) params.set("categoria", categoria);
      const r = await authFetch(`/api/proveedores?${params}`);
      const d = await r.json();
      setList(d.proveedores ?? []);
    } finally {
      setLoading(false);
    }
  }, [search, categoria]);

  useEffect(() => { load(); }, []);

  const loadDetail = useCallback(async (id: string) => {
    setDetailLoading(true);
    setDetailId(id);
    try {
      const r = await authFetch(`/api/proveedores/${id}`);
      const d = await r.json();
      setDetail(d);
    } finally {
      setDetailLoading(false);
    }
  }, []);

  function openCreate() {
    setEditId(null);
    setForm({ ...emptyForm });
    setFormError("");
    setFormSuccess("");
    setShowForm(true);
  }

  function openEdit(p: any) {
    setEditId(p.id);
    setForm({
      razonSocial: p.razonSocial ?? "",
      nombreComercial: p.nombreComercial ?? "",
      ruc: p.ruc ?? "",
      contacto: p.contacto ?? "",
      telefono: p.telefono ?? "",
      whatsapp: p.whatsapp ?? "",
      email: p.email ?? "",
      direccion: p.direccion ?? "",
      categoria: p.categoria ?? "otros",
      condicionPago: p.condicionPago ?? "contado",
      diasCredito: p.diasCredito?.toString() ?? "",
      observaciones: p.observaciones ?? "",
    });
    setFormError("");
    setFormSuccess("");
    setShowForm(true);
  }

  async function submitForm(e: React.FormEvent) {
    e.preventDefault();
    setFormLoading(true);
    setFormError("");
    try {
      const payload = {
        razonSocial: form.razonSocial,
        nombreComercial: form.nombreComercial || undefined,
        ruc: form.ruc || undefined,
        contacto: form.contacto || undefined,
        telefono: form.telefono || undefined,
        whatsapp: form.whatsapp || undefined,
        email: form.email || undefined,
        direccion: form.direccion || undefined,
        categoria: form.categoria,
        condicionPago: form.condicionPago,
        diasCredito: form.diasCredito ? parseInt(form.diasCredito) : undefined,
        observaciones: form.observaciones || undefined,
      };
      const r = editId
        ? await authFetch(`/api/proveedores/${editId}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) })
        : await authFetch("/api/proveedores", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      const d = await r.json();
      if (!r.ok) { setFormError(d.error ?? "Error"); return; }
      setFormSuccess(editId ? "Proveedor actualizado." : "Proveedor creado.");
      setShowForm(false);
      load();
      setTimeout(() => setFormSuccess(""), 3000);
    } finally {
      setFormLoading(false);
    }
  }

  async function toggleActivo(p: any) {
    await authFetch(`/api/proveedores/${p.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ activo: !p.activo }),
    });
    load();
  }

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <h2 className="text-base font-bold text-gray-900">Proveedores</h2>
        <button
          onClick={openCreate}
          className="px-4 py-2 bg-[#F58424] text-white rounded-xl text-sm font-bold hover:bg-[#e07820]"
        >
          + Nuevo proveedor
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white border-b border-gray-100 px-4 py-2 flex gap-2 flex-wrap">
        <input
          className="border border-gray-200 rounded-xl px-3 py-1.5 text-sm flex-1 min-w-0"
          placeholder="Buscar por nombre o RUC..."
          value={search}
          onChange={e => setSearch(e.target.value)}
          onKeyDown={e => e.key === "Enter" && load()}
        />
        <select
          className="border border-gray-200 rounded-xl px-3 py-1.5 text-sm bg-white"
          value={categoria}
          onChange={e => setCategoria(e.target.value)}
        >
          <option value="">Todas las categorías</option>
          {Object.entries(CATEGORIA_LABEL).map(([k, v]) => (
            <option key={k} value={k}>{v}</option>
          ))}
        </select>
        <button
          onClick={load}
          className="px-4 py-1.5 bg-[#F58424] text-white rounded-xl text-sm font-semibold"
        >
          Buscar
        </button>
      </div>

      {formSuccess && (
        <div className="mx-4 mt-3 p-2 bg-green-50 border border-green-200 rounded-xl text-green-700 text-sm">{formSuccess}</div>
      )}

      {/* List */}
      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <div className="text-center py-12 text-gray-400 text-sm">Cargando...</div>
        ) : list.length === 0 ? (
          <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-gray-400">
            No hay proveedores registrados.
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
            {list.map(p => (
              <div key={p.id}>
                <div
                  className="p-4 flex items-center gap-4 cursor-pointer hover:bg-gray-50"
                  onClick={() => detailId === p.id ? setDetailId(null) : loadDetail(p.id)}
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className={`text-sm font-semibold ${p.activo ? "text-gray-900" : "text-gray-400 line-through"}`}>
                        {p.razonSocial}
                      </p>
                      {p.nombreComercial && (
                        <span className="text-xs text-gray-400">({p.nombreComercial})</span>
                      )}
                      <span className="text-xs bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded-full">
                        {CATEGORIA_LABEL[p.categoria as ProveedorCategoria] ?? p.categoria}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 mt-0.5">
                      {p.ruc && `RUC: ${p.ruc} · `}
                      {CONDICION_LABEL[p.condicionPago] ?? p.condicionPago}
                      {p.telefono && ` · ${p.telefono}`}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={e => { e.stopPropagation(); openEdit(p); }}
                      className="text-xs text-blue-600 hover:underline font-medium"
                    >
                      Editar
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); toggleActivo(p); }}
                      className={`text-xs font-medium hover:underline ${p.activo ? "text-red-500" : "text-green-600"}`}
                    >
                      {p.activo ? "Desactivar" : "Activar"}
                    </button>
                  </div>
                </div>

                {/* Detail panel */}
                {detailId === p.id && (
                  <div className="px-4 pb-4 bg-gray-50 border-t border-gray-100">
                    {detailLoading ? (
                      <p className="text-xs text-gray-400 py-2">Cargando historial...</p>
                    ) : detail ? (
                      <>
                        <p className="text-xs font-semibold text-gray-600 mt-3 mb-2">Últimas compras</p>
                        {(!detail.compras || detail.compras.length === 0) ? (
                          <p className="text-xs text-gray-400">Sin compras registradas</p>
                        ) : (
                          <div className="space-y-1">
                            {detail.compras.slice(0, 5).map((c: any) => (
                              <div key={c.id} className="flex justify-between text-xs text-gray-600">
                                <span>{c.fecha} · {c.items?.length ?? 0} ítem(s)</span>
                                <span className="font-semibold">S/{c.total.toFixed(2)}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    ) : null}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-lg p-6 shadow-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900">
                {editId ? "Editar proveedor" : "Nuevo proveedor"}
              </h3>
              <button onClick={() => setShowForm(false)} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
            </div>

            {formError && (
              <div className="mb-3 p-2 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">{formError}</div>
            )}

            <form onSubmit={submitForm} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  placeholder="Razón social *"
                  value={form.razonSocial}
                  onChange={e => setForm(f => ({ ...f, razonSocial: e.target.value }))}
                  required
                />
                <input
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  placeholder="Nombre comercial"
                  value={form.nombreComercial}
                  onChange={e => setForm(f => ({ ...f, nombreComercial: e.target.value }))}
                />
                <input
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  placeholder="RUC"
                  value={form.ruc}
                  onChange={e => setForm(f => ({ ...f, ruc: e.target.value }))}
                />
                <input
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  placeholder="Contacto"
                  value={form.contacto}
                  onChange={e => setForm(f => ({ ...f, contacto: e.target.value }))}
                />
                <input
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  placeholder="Teléfono"
                  value={form.telefono}
                  onChange={e => setForm(f => ({ ...f, telefono: e.target.value }))}
                />
                <input
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  placeholder="WhatsApp"
                  value={form.whatsapp}
                  onChange={e => setForm(f => ({ ...f, whatsapp: e.target.value }))}
                />
                <input
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  placeholder="Email"
                  type="email"
                  value={form.email}
                  onChange={e => setForm(f => ({ ...f, email: e.target.value }))}
                />
                <select
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                  value={form.categoria}
                  onChange={e => setForm(f => ({ ...f, categoria: e.target.value as ProveedorCategoria }))}
                >
                  {Object.entries(CATEGORIA_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
                <select
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                  value={form.condicionPago}
                  onChange={e => setForm(f => ({ ...f, condicionPago: e.target.value as any }))}
                >
                  <option value="contado">Contado</option>
                  <option value="credito">Crédito</option>
                  <option value="mixto">Mixto</option>
                </select>
                {form.condicionPago !== "contado" && (
                  <input
                    type="number"
                    min="1"
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                    placeholder="Días de crédito"
                    value={form.diasCredito}
                    onChange={e => setForm(f => ({ ...f, diasCredito: e.target.value }))}
                  />
                )}
                <input
                  className={`${form.condicionPago !== "contado" ? "" : "col-span-2"} border border-gray-200 rounded-xl px-3 py-2 text-sm`}
                  placeholder="Dirección"
                  value={form.direccion}
                  onChange={e => setForm(f => ({ ...f, direccion: e.target.value }))}
                />
                <textarea
                  className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  rows={2}
                  placeholder="Observaciones"
                  value={form.observaciones}
                  onChange={e => setForm(f => ({ ...f, observaciones: e.target.value }))}
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={formLoading}
                  className="flex-1 py-2.5 bg-[#F58424] text-white rounded-xl text-sm font-bold disabled:opacity-50"
                >
                  {formLoading ? "Guardando..." : (editId ? "Actualizar" : "Crear proveedor")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
