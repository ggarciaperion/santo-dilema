"use client";
// ============================================================
// ComprasGastos — Módulo de Compras, Gastos y Cuentas por Pagar
// 4 sub-tabs: Nueva Compra | Nuevo Gasto | Historial | Cuentas x Pagar
// ============================================================

import { useState, useEffect, useCallback, useRef } from "react";
import {
  CATEGORIA_GASTO_LABEL,
  MEDIO_PAGO_LABEL,
  UNIDAD_LABEL,
  TIPO_COMPROBANTE_LABEL,
  limaToday,
} from "@/lib/compras-types";
import type {
  CategoriaGasto,
  MedioPago,
  UnidadMedida,
  TipoComprobante,
} from "@/lib/compras-types";

// ── Types ────────────────────────────────────────────────────
interface ComprasGastosProps {
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
}

type SubTab = "nueva-compra" | "nuevo-gasto" | "historial" | "cuentas-pagar";

// ── Fuzzy search helper ───────────────────────────────────────
function normalizeStr(s: string): string {
  return s.toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, "");
}
function matchInsumo(ins: any, query: string): boolean {
  if (!query.trim()) return false;
  const q = normalizeStr(query);
  const name = normalizeStr(ins.nombre ?? "");
  const code = normalizeStr(ins.codigo ?? "");
  if (name.includes(q) || code.includes(q)) return true;
  const qBase = q.endsWith("s") ? q.slice(0, -1) : q + "s";
  if (name.includes(qBase)) return true;
  // Approximate: allow 1-char typo at end
  if (q.length >= 4 && name.includes(q.slice(0, -1))) return true;
  return false;
}

// ── Item line type (form) ─────────────────────────────────────
interface ItemLine {
  insumoId: string;
  nombre: string;
  cantidad: number;
  unidad: UnidadMedida;
  precioUnitario: number;
  descuento: number;
  // Presentation UI helpers (not sent to backend directly)
  _search: string;
  _showSugg: boolean;
  _usePresent: boolean;
  _nPresent: number;
  _cantPresent: number;
  _unidPresent: string;
}

function newItemLine(): ItemLine {
  return { insumoId: "", nombre: "", cantidad: 1, unidad: "und", precioUnitario: 0, descuento: 0,
    _search: "", _showSugg: false, _usePresent: false, _nPresent: 1, _cantPresent: 0, _unidPresent: "" };
}

function formatMoney(n: number) {
  return `S/${n.toFixed(2)}`;
}

function estadoBadge(estado: string) {
  const map: Record<string, string> = {
    pendiente: "bg-yellow-100 text-yellow-700",
    parcial: "bg-blue-100 text-blue-700",
    pagado: "bg-green-100 text-green-700",
    vencido: "bg-red-100 text-red-700",
    cancelado: "bg-gray-100 text-gray-500",
  };
  const label: Record<string, string> = {
    pendiente: "Pendiente",
    parcial: "Parcial",
    pagado: "Pagado",
    vencido: "Vencido",
    cancelado: "Cancelado",
  };
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${map[estado] ?? "bg-gray-100 text-gray-500"}`}>
      {label[estado] ?? estado}
    </span>
  );
}

// ── Component ────────────────────────────────────────────────
export default function ComprasGastos({ authFetch }: ComprasGastosProps) {
  const [subTab, setSubTab] = useState<SubTab>("nueva-compra");

  // ── NUEVA COMPRA state ───────────────────────────────────
  const [compraLoading, setCompraLoading] = useState(false);
  const [compraError, setCompraError] = useState("");
  const [compraSuccess, setCompraSuccess] = useState(false);
  const [compraForm, setCompraForm] = useState({
    proveedorId: "",
    proveedorNombre: "",
    proveedorRuc: "",
    fecha: limaToday(),
    modalidadPago: "contado" as "contado" | "credito",
    medio: "efectivo" as MedioPago,
    fechaVencimiento: "",
    observaciones: "",
    tipoComprobante: "sin-comprobante" as TipoComprobante,
    comprobanteNumero: "",
  });
  const [compraItems, setCompraItems] = useState<ItemLine[]>([newItemLine()]);
  const [insumosList, setInsumosList] = useState<any[]>([]);
  const [proveedoresList, setProveedoresList] = useState<any[]>([]);
  // Inline crear insumo
  const [showCrearInsumo, setShowCrearInsumo] = useState(false);
  const [crearInsumoItemIdx, setCrearInsumoItemIdx] = useState<number | null>(null);
  const [crearInsumoForm, setCrearInsumoForm] = useState({ nombre: "", categoria: "ingrediente", unidadBase: "g" });
  const [crearInsumoLoading, setCrearInsumoLoading] = useState(false);
  const [crearInsumoError, setCrearInsumoError] = useState("");
  const [showNuevoProvForm, setShowNuevoProvForm] = useState(false);
  const [nuevoProvForm, setNuevoProvForm] = useState({ razonSocial: "", ruc: "", telefono: "", email: "" });
  const [nuevoProvLoading, setNuevoProvLoading] = useState(false);
  const [nuevoProvError, setNuevoProvError] = useState("");

  // ── NUEVO GASTO state ────────────────────────────────────
  const [gastoLoading, setGastoLoading] = useState(false);
  const [gastoError, setGastoError] = useState("");
  const [gastoSuccess, setGastoSuccess] = useState(false);
  const [gastoForm, setGastoForm] = useState({
    fecha: limaToday(),
    categoria: "otros" as CategoriaGasto,
    concepto: "",
    proveedorNombre: "",
    importe: "",
    modalidadPago: "contado" as "contado" | "credito",
    medio: "efectivo" as MedioPago,
    fechaVencimiento: "",
    recurrente: false,
    frecuencia: "mensual" as "mensual" | "semanal" | "quincenal" | "anual",
    observaciones: "",
    tipoComprobante: "sin-comprobante" as TipoComprobante,
  });

  // ── HISTORIAL state ──────────────────────────────────────
  const [histData, setHistData] = useState<any>(null);
  const [histLoading, setHistLoading] = useState(false);
  const [histTab, setHistTab] = useState<"compras" | "gastos">("compras");
  const [histFilters, setHistFilters] = useState({ desde: "", hasta: "", search: "" });
  const [histDetailId, setHistDetailId] = useState<string | null>(null);
  const [histDetail, setHistDetail] = useState<any>(null);

  // ── CUENTAS x PAGAR state ────────────────────────────────
  const [cxpData, setCxpData] = useState<any[]>([]);
  const [cxpKpis, setCxpKpis] = useState<any>(null);
  const [cxpLoading, setCxpLoading] = useState(false);
  const [pagoModal, setPagoModal] = useState<{ id: string; tipo: "compra" | "gasto"; saldo: number } | null>(null);
  const [pagoForm, setPagoForm] = useState({ importe: "", medio: "efectivo" as MedioPago, referencia: "" });
  const [pagoLoading, setPagoLoading] = useState(false);
  const [pagoError, setPagoError] = useState("");
  const [cxpError, setCxpError] = useState("");

  // Claves estables de idempotencia — persisten mientras el formulario no se reinicia
  const compraIdemKeyRef = useRef<string>(`compra-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const gastoIdemKeyRef = useRef<string>(`gasto-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const pagoIdemKeyRef = useRef<string>(`pago-${Date.now()}-${Math.random().toString(36).slice(2)}`);

  // Load proveedores + insumos on mount
  useEffect(() => {
    authFetch("/api/proveedores?activos=true")
      .then(r => r.json()).then(d => setProveedoresList(d.proveedores ?? [])).catch(() => {});
    authFetch("/api/insumos?estado=activo")
      .then(r => r.json()).then(d => setInsumosList(d.insumos ?? [])).catch(() => {});
  }, []);

  // Crear insumo inline (without leaving compra form)
  async function crearInsumoInline() {
    if (!crearInsumoForm.nombre.trim()) { setCrearInsumoError("Nombre requerido"); return; }
    setCrearInsumoLoading(true);
    setCrearInsumoError("");
    try {
      const r = await authFetch("/api/insumos", { method: "POST",
        body: JSON.stringify({ nombre: crearInsumoForm.nombre.trim(), categoria: crearInsumoForm.categoria, unidadBase: crearInsumoForm.unidadBase }) });
      const d = await r.json();
      if (!r.ok) { setCrearInsumoError(d.error ?? "Error al crear insumo"); return; }
      const ins = d.insumo;
      setInsumosList(prev => [ins, ...prev]);
      // Auto-select for the item line that triggered the creation
      if (crearInsumoItemIdx !== null) {
        setCompraItems(items => items.map((item, i) =>
          i === crearInsumoItemIdx
            ? { ...item, insumoId: ins.id, nombre: ins.nombre, _search: ins.nombre, _showSugg: false,
                unidad: (ins.unidadBase as UnidadMedida) || "und" }
            : item
        ));
      }
      setShowCrearInsumo(false);
      setCrearInsumoForm({ nombre: "", categoria: "ingrediente", unidadBase: "g" });
      setCrearInsumoItemIdx(null);
    } catch { setCrearInsumoError("Error de red"); }
    finally { setCrearInsumoLoading(false); }
  }

  // Load historial when tab changes
  useEffect(() => {
    if (subTab === "historial") loadHistorial();
    if (subTab === "cuentas-pagar") loadCuentasPagar();
  }, [subTab, histTab]);

  // ── Computed totals for compra items ─────────────────────
  const compraSubtotal = compraItems.reduce((s, item) => {
    const importe = item.cantidad * item.precioUnitario - (item.descuento ?? 0);
    return s + Math.max(0, importe);
  }, 0);

  // ── Load historial ────────────────────────────────────────
  const loadHistorial = useCallback(async () => {
    setHistLoading(true);
    try {
      const params = new URLSearchParams({ limit: "50" });
      if (histFilters.desde) params.set("desde", histFilters.desde);
      if (histFilters.hasta) params.set("hasta", histFilters.hasta);
      if (histFilters.search) params.set("search", histFilters.search);

      const endpoint = histTab === "compras" ? "/api/compras" : "/api/gastos";
      const r = await authFetch(`${endpoint}?${params}`);
      const d = await r.json();
      setHistData(d);
    } catch {
      setHistData(null);
    } finally {
      setHistLoading(false);
    }
  }, [histTab, histFilters]);

  useEffect(() => {
    if (subTab === "historial") loadHistorial();
  }, [histFilters]);

  // ── Load cuentas x pagar — endpoint consolidado sin límite ──
  const loadCuentasPagar = useCallback(async () => {
    setCxpLoading(true);
    setCxpError("");
    try {
      const r = await authFetch("/api/cuentas-pagar");
      if (!r.ok) {
        const err = await r.json().catch(() => ({}));
        throw new Error(err.error ?? `Error ${r.status}`);
      }
      const d = await r.json();
      setCxpData(d.obligaciones ?? []);
      setCxpKpis(d.kpis ?? null);
    } catch (e: any) {
      setCxpError(e.message ?? "Error al cargar cuentas por pagar");
      // No setear cxpData a [] — preservar datos previos si los hay
    } finally {
      setCxpLoading(false);
    }
  }, []);

  // ── Load detail for historial ─────────────────────────────
  useEffect(() => {
    if (!histDetailId) { setHistDetail(null); return; }
    const endpoint = histTab === "compras" ? `/api/compras/${histDetailId}/pagos` : `/api/gastos/${histDetailId}/pagos`;
    authFetch(endpoint).then(r => r.json()).then(d => {
      const item = histTab === "compras"
        ? histData?.compras?.find((c: any) => c.id === histDetailId)
        : histData?.gastos?.find((g: any) => g.id === histDetailId);
      setHistDetail({ item, pagos: d.pagos ?? [] });
    }).catch(() => setHistDetail(null));
  }, [histDetailId]);

  // ── Crear proveedor inline ────────────────────────────────
  async function crearProveedorInline() {
    if (!nuevoProvForm.razonSocial.trim()) { setNuevoProvError("Razón social requerida"); return; }
    setNuevoProvLoading(true);
    setNuevoProvError("");
    try {
      const r = await authFetch("/api/proveedores", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          razonSocial: nuevoProvForm.razonSocial.trim(),
          ruc: nuevoProvForm.ruc.trim() || undefined,
          telefono: nuevoProvForm.telefono.trim() || undefined,
          email: nuevoProvForm.email.trim() || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) { setNuevoProvError(d.error ?? "Error al crear proveedor"); return; }
      const prov = d.proveedor;
      setProveedoresList(prev => [prov, ...prev]);
      setCompraForm(f => ({ ...f, proveedorId: prov.id, proveedorNombre: prov.razonSocial, proveedorRuc: prov.ruc ?? "" }));
      setNuevoProvForm({ razonSocial: "", ruc: "", telefono: "", email: "" });
      setShowNuevoProvForm(false);
    } catch {
      setNuevoProvError("Error de red");
    } finally {
      setNuevoProvLoading(false);
    }
  }

  // ── Submit compra ─────────────────────────────────────────
  async function submitCompra(e: React.FormEvent) {
    e.preventDefault();
    setCompraLoading(true);
    setCompraError("");
    setCompraSuccess(false);
    try {
      const r = await authFetch("/api/compras", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: compraIdemKeyRef.current,
          proveedorId: compraForm.proveedorId || undefined,
          proveedorNombre: compraForm.proveedorNombre,
          proveedorRuc: compraForm.proveedorRuc || undefined,
          fecha: compraForm.fecha,
          items: compraItems
            .filter(i => i.nombre.trim())
            .map(({ _search, _showSugg, _usePresent, _nPresent, _cantPresent, _unidPresent, ...rest }) => ({
              ...rest,
              // If using presentation mode, recalculate cantidad
              cantidad: _usePresent && _nPresent > 0 && _cantPresent > 0
                ? _nPresent * _cantPresent
                : rest.cantidad,
              insumoId: rest.insumoId || undefined,
            })),
          modalidadPago: compraForm.modalidadPago,
          medio: compraForm.modalidadPago === "contado" ? compraForm.medio : undefined,
          fechaVencimiento: compraForm.modalidadPago === "credito" ? compraForm.fechaVencimiento : undefined,
          observaciones: compraForm.observaciones || undefined,
          comprobante: compraForm.tipoComprobante !== "sin-comprobante"
            ? { tipo: compraForm.tipoComprobante, numero: compraForm.comprobanteNumero || undefined }
            : undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) { setCompraError(d.error ?? "Error al registrar compra"); return; }
      setCompraSuccess(true);
      // Reset form + genera nueva clave para la próxima operación
      compraIdemKeyRef.current = `compra-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setCompraForm({ proveedorId: "", proveedorNombre: "", proveedorRuc: "", fecha: limaToday(), modalidadPago: "contado", medio: "efectivo", fechaVencimiento: "", observaciones: "", tipoComprobante: "sin-comprobante", comprobanteNumero: "" });
      setShowNuevoProvForm(false);
      setCompraItems([newItemLine()]);
      setTimeout(() => setCompraSuccess(false), 4000);
    } catch {
      setCompraError("Error de red");
    } finally {
      setCompraLoading(false);
    }
  }

  // ── Submit gasto ──────────────────────────────────────────
  async function submitGasto(e: React.FormEvent) {
    e.preventDefault();
    setGastoLoading(true);
    setGastoError("");
    setGastoSuccess(false);
    try {
      const r = await authFetch("/api/gastos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: gastoIdemKeyRef.current,
          fecha: gastoForm.fecha,
          categoria: gastoForm.categoria,
          concepto: gastoForm.concepto,
          proveedorNombre: gastoForm.proveedorNombre || undefined,
          importe: parseFloat(gastoForm.importe) || 0,
          modalidadPago: gastoForm.modalidadPago,
          medio: gastoForm.modalidadPago === "contado" ? gastoForm.medio : undefined,
          fechaVencimiento: gastoForm.modalidadPago === "credito" ? gastoForm.fechaVencimiento : undefined,
          recurrente: gastoForm.recurrente,
          frecuencia: gastoForm.recurrente ? gastoForm.frecuencia : undefined,
          observaciones: gastoForm.observaciones || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) { setGastoError(d.error ?? "Error al registrar gasto"); return; }
      setGastoSuccess(true);
      gastoIdemKeyRef.current = `gasto-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setGastoForm({ fecha: limaToday(), categoria: "otros", concepto: "", proveedorNombre: "", importe: "", modalidadPago: "contado", medio: "efectivo", fechaVencimiento: "", recurrente: false, frecuencia: "mensual", observaciones: "", tipoComprobante: "sin-comprobante" });
      setTimeout(() => setGastoSuccess(false), 4000);
    } catch {
      setGastoError("Error de red");
    } finally {
      setGastoLoading(false);
    }
  }

  // ── Submit pago ───────────────────────────────────────────
  async function submitPago(e: React.FormEvent) {
    e.preventDefault();
    if (!pagoModal) return;
    setPagoLoading(true);
    setPagoError("");
    try {
      const endpoint = pagoModal.tipo === "compra"
        ? `/api/compras/${pagoModal.id}/pagos`
        : `/api/gastos/${pagoModal.id}/pagos`;
      const r = await authFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          idempotencyKey: pagoIdemKeyRef.current,
          importe: parseFloat(pagoForm.importe) || 0,
          medio: pagoForm.medio,
          referencia: pagoForm.referencia || undefined,
        }),
      });
      const d = await r.json();
      if (!r.ok) { setPagoError(d.error ?? "Error al registrar pago"); return; }
      // Genera nueva clave para el próximo pago
      pagoIdemKeyRef.current = `pago-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setPagoModal(null);
      setPagoForm({ importe: "", medio: "efectivo", referencia: "" });
      loadCuentasPagar();
    } catch {
      setPagoError("Error de red");
    } finally {
      setPagoLoading(false);
    }
  }

  // ── Sub-tab nav ───────────────────────────────────────────
  const tabs: { id: SubTab; label: string; icon: string }[] = [
    { id: "nueva-compra", label: "Nueva compra", icon: "🛒" },
    { id: "nuevo-gasto", label: "Nuevo gasto", icon: "💸" },
    { id: "historial", label: "Historial", icon: "📋" },
    { id: "cuentas-pagar", label: "Cuentas x pagar", icon: "⏳" },
  ];

  return (
    <div className="flex flex-col h-full bg-gray-50">
      {/* Sub-tab bar */}
      <div className="bg-white border-b border-gray-200 px-4 flex gap-1 overflow-x-auto">
        {tabs.map(t => (
          <button
            key={t.id}
            onClick={() => setSubTab(t.id)}
            className={`flex items-center gap-1.5 px-4 py-3 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
              subTab === t.id
                ? "border-[#F58424] text-[#F58424]"
                : "border-transparent text-gray-500 hover:text-gray-700"
            }`}
          >
            <span>{t.icon}</span>
            <span>{t.label}</span>
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-y-auto p-4 md:p-6">

        {/* ── NUEVA COMPRA ───────────────────────────────────── */}
        {subTab === "nueva-compra" && (
          <div className="max-w-2xl mx-auto">
            <h2 className="text-lg font-bold text-gray-900 mb-4">Registrar compra</h2>

            {compraSuccess && (
              <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-xl text-green-700 text-sm font-medium">
                Compra registrada correctamente.
              </div>
            )}
            {compraError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
                {compraError}
              </div>
            )}

            <form onSubmit={submitCompra} className="space-y-5">
              {/* Proveedor */}
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-700">Proveedor</h3>
                  <button type="button" onClick={() => setShowNuevoProvForm(v => !v)}
                    className="text-xs text-[#F58424] hover:underline font-medium">
                    {showNuevoProvForm ? "Cancelar" : "+ Crear proveedor"}
                  </button>
                </div>
                {/* Inline new provider form */}
                {showNuevoProvForm && (
                  <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 space-y-2">
                    <p className="text-xs font-semibold text-orange-700">Nuevo proveedor</p>
                    {nuevoProvError && <p className="text-xs text-red-600">{nuevoProvError}</p>}
                    <input className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                      placeholder="Razón social *" value={nuevoProvForm.razonSocial}
                      onChange={e => setNuevoProvForm(f => ({ ...f, razonSocial: e.target.value }))} />
                    <div className="grid grid-cols-2 gap-2">
                      <input className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                        placeholder="RUC" value={nuevoProvForm.ruc}
                        onChange={e => setNuevoProvForm(f => ({ ...f, ruc: e.target.value }))} />
                      <input className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                        placeholder="Teléfono" value={nuevoProvForm.telefono}
                        onChange={e => setNuevoProvForm(f => ({ ...f, telefono: e.target.value }))} />
                    </div>
                    <input className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                      placeholder="Email" type="email" value={nuevoProvForm.email}
                      onChange={e => setNuevoProvForm(f => ({ ...f, email: e.target.value }))} />
                    <button type="button" onClick={crearProveedorInline} disabled={nuevoProvLoading}
                      className="w-full bg-[#F58424] text-white rounded-lg py-1.5 text-sm font-semibold hover:bg-orange-600 disabled:opacity-50">
                      {nuevoProvLoading ? "Creando..." : "Crear y seleccionar"}
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2">
                    <select
                      className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                      value={compraForm.proveedorId}
                      onChange={e => {
                        const prov = proveedoresList.find(p => p.id === e.target.value);
                        if (prov) {
                          setCompraForm(f => ({ ...f, proveedorId: prov.id, proveedorNombre: prov.razonSocial, proveedorRuc: prov.ruc ?? "" }));
                        } else {
                          setCompraForm(f => ({ ...f, proveedorId: "", proveedorNombre: "", proveedorRuc: "" }));
                        }
                      }}
                    >
                      <option value="">— Seleccionar proveedor registrado —</option>
                      {proveedoresList.map(p => (
                        <option key={p.id} value={p.id}>{p.razonSocial}{p.nombreComercial ? ` (${p.nombreComercial})` : ""}</option>
                      ))}
                    </select>
                  </div>
                  {!compraForm.proveedorId && (
                    <div className="col-span-2">
                      <input
                        className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                        placeholder="O ingresa nombre del proveedor sin registrar"
                        value={compraForm.proveedorNombre}
                        onChange={e => setCompraForm(f => ({ ...f, proveedorNombre: e.target.value }))}
                      />
                    </div>
                  )}
                  <input
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                    placeholder="RUC (opcional)"
                    value={compraForm.proveedorRuc}
                    onChange={e => setCompraForm(f => ({ ...f, proveedorRuc: e.target.value }))}
                  />
                  <input
                    type="date"
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                    value={compraForm.fecha}
                    onChange={e => setCompraForm(f => ({ ...f, fecha: e.target.value }))}
                    required
                  />
                </div>
              </div>

              {/* Items */}
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-700">Productos / Insumos</h3>
                  <button type="button" onClick={() => { setShowCrearInsumo(v => !v); setCrearInsumoItemIdx(null); setCrearInsumoError(""); }}
                    className="text-xs text-[#F58424] hover:underline font-medium">
                    {showCrearInsumo ? "Cancelar" : "+ Crear insumo"}
                  </button>
                </div>

                {/* Inline crear insumo panel */}
                {showCrearInsumo && (
                  <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 space-y-2">
                    <p className="text-xs font-semibold text-orange-700">Nuevo insumo al catálogo</p>
                    {crearInsumoError && <p className="text-xs text-red-600">{crearInsumoError}</p>}
                    <input className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                      placeholder="Nombre del insumo *" value={crearInsumoForm.nombre}
                      onChange={e => setCrearInsumoForm(f => ({ ...f, nombre: e.target.value }))} />
                    <div className="grid grid-cols-2 gap-2">
                      <select className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white"
                        value={crearInsumoForm.categoria}
                        onChange={e => setCrearInsumoForm(f => ({ ...f, categoria: e.target.value }))}>
                        {["ingrediente","empaque","bebida","condimento","limpieza","equipo","servicio","otro"].map(c =>
                          <option key={c} value={c}>{c}</option>)}
                      </select>
                      <select className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white"
                        value={crearInsumoForm.unidadBase}
                        onChange={e => setCrearInsumoForm(f => ({ ...f, unidadBase: e.target.value }))}>
                        {["g","ml","unidad","kg","litro"].map(u => <option key={u} value={u}>{u}</option>)}
                      </select>
                    </div>
                    <button type="button" onClick={crearInsumoInline} disabled={crearInsumoLoading}
                      className="w-full bg-[#F58424] text-white rounded-lg py-1.5 text-sm font-semibold hover:bg-orange-600 disabled:opacity-50">
                      {crearInsumoLoading ? "Creando..." : "Crear y continuar"}
                    </button>
                  </div>
                )}

                {compraItems.map((item, i) => {
                  const suggestions = item._search.trim()
                    ? insumosList.filter(ins => matchInsumo(ins, item._search)).slice(0, 6)
                    : [];
                  const hasInsumo = !!item.insumoId;
                  const efectiveCant = item._usePresent && item._nPresent > 0 && item._cantPresent > 0
                    ? item._nPresent * item._cantPresent : item.cantidad;
                  return (
                  <div key={i} className="border border-gray-100 rounded-xl p-3 space-y-2 bg-gray-50">
                    {/* Row 1: Autocomplete nombre + remove */}
                    <div className="flex gap-2 items-start">
                      <div className="flex-1 relative">
                        <input
                          className={`w-full border rounded-lg px-3 py-2 text-sm ${hasInsumo ? "border-green-300 bg-green-50" : "border-gray-200"}`}
                          placeholder="Buscar insumo del catálogo..."
                          value={hasInsumo ? item.nombre : item._search}
                          onChange={e => {
                            const val = e.target.value;
                            setCompraItems(items => items.map((it, j) => j !== i ? it
                              : { ...it, _search: val, _showSugg: true, insumoId: "", nombre: val }));
                          }}
                          onFocus={() => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, _showSugg: true }))}
                          onBlur={() => setTimeout(() => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, _showSugg: false })), 150)}
                        />
                        {hasInsumo && (
                          <button type="button"
                            onClick={() => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, insumoId: "", nombre: "", _search: "", _showSugg: false }))}
                            className="absolute right-2 top-2.5 text-gray-400 hover:text-gray-600 text-xs">×</button>
                        )}
                        {/* Suggestions dropdown */}
                        {item._showSugg && item._search.trim() && (
                          <div className="absolute z-20 left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                            {suggestions.length === 0 ? (
                              <div className="px-3 py-2 text-xs text-gray-400 flex items-center justify-between">
                                <span>Sin coincidencias en catálogo</span>
                                <button type="button"
                                  onClick={() => { setCrearInsumoForm(f => ({ ...f, nombre: item._search })); setShowCrearInsumo(true); setCrearInsumoItemIdx(i); }}
                                  className="text-[#F58424] font-semibold hover:underline ml-2">+ Crear</button>
                              </div>
                            ) : (
                              suggestions.map(ins => (
                                <button key={ins.id} type="button"
                                  onMouseDown={() => setCompraItems(items => items.map((it, j) => j !== i ? it
                                    : { ...it, insumoId: ins.id, nombre: ins.nombre, _search: ins.nombre, _showSugg: false,
                                        unidad: (ins.unidadBase as UnidadMedida) || "und" }))}
                                  className="w-full text-left px-3 py-2 text-sm hover:bg-orange-50 flex items-center justify-between gap-2">
                                  <span className="font-medium text-gray-800">{ins.nombre}</span>
                                  <span className="text-[10px] text-gray-400 font-mono">{ins.codigo}</span>
                                </button>
                              ))
                            )}
                          </div>
                        )}
                      </div>
                      <button type="button"
                        className="text-gray-400 hover:text-red-500 px-2 py-2 text-lg leading-none"
                        onClick={() => setCompraItems(compraItems.filter((_, j) => j !== i))}
                        disabled={compraItems.length === 1}>×</button>
                    </div>

                    {/* Row 2: Presentación toggle + qty + unidad + precio */}
                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 cursor-pointer w-fit">
                        <input type="checkbox" checked={item._usePresent}
                          onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it
                            : { ...it, _usePresent: e.target.checked }))}
                          className="rounded" />
                        <span className="text-xs text-gray-500">Presentación de compra</span>
                      </label>

                      {item._usePresent ? (
                        <div className="grid grid-cols-12 gap-1.5 items-center">
                          <input type="number" min="1" step="1"
                            className="col-span-2 border border-gray-200 rounded-lg px-2 py-1.5 text-sm text-center"
                            placeholder="#" value={item._nPresent || ""}
                            onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, _nPresent: parseFloat(e.target.value)||0 }))} />
                          <input className="col-span-3 border border-gray-200 rounded-lg px-2 py-1.5 text-sm"
                            placeholder="bolsa, caja..." value={item._unidPresent}
                            onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, _unidPresent: e.target.value }))} />
                          <span className="col-span-1 text-xs text-gray-400 text-center">de</span>
                          <input type="number" min="0.001" step="0.001"
                            className="col-span-3 border border-gray-200 rounded-lg px-2 py-1.5 text-sm"
                            placeholder="cant/pres." value={item._cantPresent || ""}
                            onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, _cantPresent: parseFloat(e.target.value)||0 }))} />
                          <select className="col-span-3 border border-gray-200 rounded-lg px-1 py-1.5 text-xs bg-white"
                            value={item.unidad}
                            onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, unidad: e.target.value as UnidadMedida }))}>
                            {Object.entries(UNIDAD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                          {item._nPresent > 0 && item._cantPresent > 0 && (
                            <p className="col-span-12 text-xs text-green-600 font-semibold">
                              Total: {efectiveCant.toFixed(3)} {item.unidad}
                            </p>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-12 gap-1.5">
                          <input type="number" min="0.01" step="0.01"
                            className="col-span-3 border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                            placeholder="Cantidad"
                            value={item.cantidad || ""}
                            onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, cantidad: parseFloat(e.target.value)||0 }))} />
                          <select className="col-span-3 border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white"
                            value={item.unidad}
                            onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, unidad: e.target.value as UnidadMedida }))}>
                            {Object.entries(UNIDAD_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                          </select>
                          <input type="number" min="0" step="0.0001"
                            className="col-span-6 border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                            placeholder="Precio unitario (S/)"
                            value={item.precioUnitario || ""}
                            onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, precioUnitario: parseFloat(e.target.value)||0 }))} />
                        </div>
                      )}

                      {item._usePresent && (
                        <input type="number" min="0" step="0.01"
                          className="w-full border border-gray-200 rounded-lg px-3 py-1.5 text-sm"
                          placeholder="Precio total por presentación (S/)"
                          value={item.precioUnitario || ""}
                          onChange={e => setCompraItems(items => items.map((it, j) => j !== i ? it : { ...it, precioUnitario: parseFloat(e.target.value)||0 }))} />
                      )}
                    </div>
                  </div>
                  );
                })}
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    className="text-sm text-[#F58424] font-medium hover:underline"
                    onClick={() => setCompraItems([...compraItems, newItemLine()])}
                  >
                    + Agregar línea
                  </button>
                  <span className="text-sm font-bold text-gray-900">
                    Total: {formatMoney(compraSubtotal)}
                  </span>
                </div>
              </div>

              {/* Pago */}
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-gray-700">Modalidad de pago</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex rounded-xl border border-gray-200 overflow-hidden">
                    {(["contado", "credito"] as const).map(m => (
                      <button
                        key={m}
                        type="button"
                        className={`flex-1 py-2 text-sm font-medium transition-colors ${
                          compraForm.modalidadPago === m
                            ? "bg-[#F58424] text-white"
                            : "bg-white text-gray-600 hover:bg-gray-50"
                        }`}
                        onClick={() => setCompraForm(f => ({ ...f, modalidadPago: m }))}
                      >
                        {m === "contado" ? "Contado" : "Crédito"}
                      </button>
                    ))}
                  </div>
                  {compraForm.modalidadPago === "contado" ? (
                    <select
                      className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                      value={compraForm.medio}
                      onChange={e => setCompraForm(f => ({ ...f, medio: e.target.value as MedioPago }))}
                    >
                      {Object.entries(MEDIO_PAGO_LABEL).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="date"
                      className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                      placeholder="Vencimiento"
                      value={compraForm.fechaVencimiento}
                      onChange={e => setCompraForm(f => ({ ...f, fechaVencimiento: e.target.value }))}
                    />
                  )}
                </div>
              </div>

              {/* Comprobante */}
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-gray-700">Comprobante</h3>
                <div className="grid grid-cols-2 gap-3">
                  <select
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                    value={compraForm.tipoComprobante}
                    onChange={e => setCompraForm(f => ({ ...f, tipoComprobante: e.target.value as TipoComprobante }))}
                  >
                    {Object.entries(TIPO_COMPROBANTE_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  {compraForm.tipoComprobante !== "sin-comprobante" && (
                    <input
                      className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                      placeholder="Número de comprobante"
                      value={compraForm.comprobanteNumero}
                      onChange={e => setCompraForm(f => ({ ...f, comprobanteNumero: e.target.value }))}
                    />
                  )}
                </div>
              </div>

              <textarea
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                rows={2}
                placeholder="Observaciones (opcional)"
                value={compraForm.observaciones}
                onChange={e => setCompraForm(f => ({ ...f, observaciones: e.target.value }))}
              />

              <button
                type="submit"
                disabled={compraLoading || !compraForm.proveedorNombre || compraItems.every(i => !i.nombre.trim())}
                className="w-full py-3 bg-[#F58424] text-white rounded-2xl font-bold text-sm disabled:opacity-50 hover:bg-[#e07820] transition-colors"
              >
                {compraLoading ? "Registrando..." : `Registrar compra — ${formatMoney(compraSubtotal)}`}
              </button>
            </form>
          </div>
        )}

        {/* ── NUEVO GASTO ────────────────────────────────────── */}
        {subTab === "nuevo-gasto" && (
          <div className="max-w-lg mx-auto">
            <h2 className="text-lg font-bold text-gray-900 mb-4">Registrar gasto</h2>

            {gastoSuccess && (
              <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded-xl text-green-700 text-sm font-medium">
                Gasto registrado correctamente.
              </div>
            )}
            {gastoError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">
                {gastoError}
              </div>
            )}

            <form onSubmit={submitGasto} className="space-y-4">
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <select
                    className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                    value={gastoForm.categoria}
                    onChange={e => setGastoForm(f => ({ ...f, categoria: e.target.value as CategoriaGasto }))}
                    required
                  >
                    {Object.entries(CATEGORIA_GASTO_LABEL).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                  <input
                    className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm"
                    placeholder="Concepto / Descripción"
                    value={gastoForm.concepto}
                    onChange={e => setGastoForm(f => ({ ...f, concepto: e.target.value }))}
                    required
                  />
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                    placeholder="Importe S/"
                    value={gastoForm.importe}
                    onChange={e => setGastoForm(f => ({ ...f, importe: e.target.value }))}
                    required
                  />
                  <input
                    type="date"
                    className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                    value={gastoForm.fecha}
                    onChange={e => setGastoForm(f => ({ ...f, fecha: e.target.value }))}
                    required
                  />
                  <input
                    className="col-span-2 border border-gray-200 rounded-xl px-3 py-2 text-sm"
                    placeholder="Proveedor / Empresa (opcional)"
                    value={gastoForm.proveedorNombre}
                    onChange={e => setGastoForm(f => ({ ...f, proveedorNombre: e.target.value }))}
                  />
                </div>
              </div>

              {/* Pago */}
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                <h3 className="text-sm font-semibold text-gray-700">Modalidad de pago</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div className="flex rounded-xl border border-gray-200 overflow-hidden">
                    {(["contado", "credito"] as const).map(m => (
                      <button
                        key={m}
                        type="button"
                        className={`flex-1 py-2 text-sm font-medium transition-colors ${
                          gastoForm.modalidadPago === m
                            ? "bg-[#F58424] text-white"
                            : "bg-white text-gray-600 hover:bg-gray-50"
                        }`}
                        onClick={() => setGastoForm(f => ({ ...f, modalidadPago: m }))}
                      >
                        {m === "contado" ? "Contado" : "Crédito"}
                      </button>
                    ))}
                  </div>
                  {gastoForm.modalidadPago === "contado" ? (
                    <select
                      className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                      value={gastoForm.medio}
                      onChange={e => setGastoForm(f => ({ ...f, medio: e.target.value as MedioPago }))}
                    >
                      {Object.entries(MEDIO_PAGO_LABEL).map(([k, v]) => (
                        <option key={k} value={k}>{v}</option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type="date"
                      className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                      placeholder="Vencimiento"
                      value={gastoForm.fechaVencimiento}
                      onChange={e => setGastoForm(f => ({ ...f, fechaVencimiento: e.target.value }))}
                    />
                  )}
                </div>
                <label className="flex items-center gap-2 text-sm text-gray-600 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={gastoForm.recurrente}
                    onChange={e => setGastoForm(f => ({ ...f, recurrente: e.target.checked }))}
                    className="w-4 h-4 accent-[#F58424]"
                  />
                  Gasto recurrente
                  {gastoForm.recurrente && (
                    <select
                      className="ml-2 border border-gray-200 rounded-lg px-2 py-1 text-sm bg-white"
                      value={gastoForm.frecuencia}
                      onChange={e => setGastoForm(f => ({ ...f, frecuencia: e.target.value as any }))}
                    >
                      <option value="mensual">Mensual</option>
                      <option value="semanal">Semanal</option>
                      <option value="quincenal">Quincenal</option>
                      <option value="anual">Anual</option>
                    </select>
                  )}
                </label>
              </div>

              <textarea
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                rows={2}
                placeholder="Observaciones (opcional)"
                value={gastoForm.observaciones}
                onChange={e => setGastoForm(f => ({ ...f, observaciones: e.target.value }))}
              />

              <button
                type="submit"
                disabled={gastoLoading || !gastoForm.concepto || !gastoForm.importe}
                className="w-full py-3 bg-[#F58424] text-white rounded-2xl font-bold text-sm disabled:opacity-50 hover:bg-[#e07820] transition-colors"
              >
                {gastoLoading ? "Registrando..." : `Registrar gasto — ${gastoForm.importe ? formatMoney(parseFloat(gastoForm.importe) || 0) : "S/0.00"}`}
              </button>
            </form>
          </div>
        )}

        {/* ── HISTORIAL ──────────────────────────────────────── */}
        {subTab === "historial" && (
          <div className="max-w-4xl mx-auto space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <h2 className="text-lg font-bold text-gray-900">Historial</h2>
              <div className="flex rounded-xl border border-gray-200 overflow-hidden bg-white">
                <button
                  onClick={() => { setHistTab("compras"); setHistDetailId(null); }}
                  className={`px-4 py-2 text-sm font-semibold transition-colors ${histTab === "compras" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-50"}`}
                >
                  Compras
                </button>
                <button
                  onClick={() => { setHistTab("gastos"); setHistDetailId(null); }}
                  className={`px-4 py-2 text-sm font-semibold transition-colors ${histTab === "gastos" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-50"}`}
                >
                  Gastos
                </button>
              </div>
            </div>

            {/* KPIs */}
            {histData?.kpis && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {histTab === "compras" ? (
                  <>
                    <div className="bg-white rounded-2xl border border-gray-200 p-3">
                      <p className="text-xs text-gray-500">Compras</p>
                      <p className="text-xl font-bold text-gray-900">{histData.kpis.totalCompras}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-gray-200 p-3">
                      <p className="text-xs text-gray-500">Total comprado</p>
                      <p className="text-xl font-bold text-gray-900">{formatMoney(histData.kpis.totalComprado ?? 0)}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-gray-200 p-3">
                      <p className="text-xs text-gray-500">Pagado</p>
                      <p className="text-xl font-bold text-green-600">{formatMoney(histData.kpis.totalPagado ?? 0)}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-gray-200 p-3">
                      <p className="text-xs text-gray-500">Saldo pendiente</p>
                      <p className="text-xl font-bold text-orange-600">{formatMoney(histData.kpis.saldoPendiente ?? 0)}</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="bg-white rounded-2xl border border-gray-200 p-3">
                      <p className="text-xs text-gray-500">Gastos</p>
                      <p className="text-xl font-bold text-gray-900">{histData.kpis.totalGastos}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-gray-200 p-3">
                      <p className="text-xs text-gray-500">Total gastado</p>
                      <p className="text-xl font-bold text-gray-900">{formatMoney(histData.kpis.totalGastado ?? 0)}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-gray-200 p-3">
                      <p className="text-xs text-gray-500">Pagado</p>
                      <p className="text-xl font-bold text-green-600">{formatMoney(histData.kpis.totalPagado ?? 0)}</p>
                    </div>
                    <div className="bg-white rounded-2xl border border-gray-200 p-3">
                      <p className="text-xs text-gray-500">Saldo pendiente</p>
                      <p className="text-xl font-bold text-orange-600">{formatMoney(histData.kpis.saldoPendiente ?? 0)}</p>
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Filters */}
            <div className="bg-white rounded-2xl border border-gray-200 p-3 flex flex-wrap gap-2">
              <input
                type="date"
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                placeholder="Desde"
                value={histFilters.desde}
                onChange={e => setHistFilters(f => ({ ...f, desde: e.target.value }))}
              />
              <input
                type="date"
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                placeholder="Hasta"
                value={histFilters.hasta}
                onChange={e => setHistFilters(f => ({ ...f, hasta: e.target.value }))}
              />
              <input
                className="border border-gray-200 rounded-xl px-3 py-2 text-sm flex-1 min-w-0"
                placeholder="Buscar..."
                value={histFilters.search}
                onChange={e => setHistFilters(f => ({ ...f, search: e.target.value }))}
              />
              <button
                onClick={loadHistorial}
                className="px-4 py-2 bg-[#F58424] text-white rounded-xl text-sm font-semibold"
              >
                Buscar
              </button>
            </div>

            {/* List */}
            {histLoading ? (
              <div className="text-center py-12 text-gray-400 text-sm">Cargando...</div>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
                {histTab === "compras" && (histData?.compras ?? []).map((c: any) => (
                  <div
                    key={c.id}
                    className="p-4 flex items-center justify-between gap-4 cursor-pointer hover:bg-gray-50"
                    onClick={() => setHistDetailId(histDetailId === c.id ? null : c.id)}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">{c.proveedorNombre}</p>
                      <p className="text-xs text-gray-500">{c.fecha} · {c.items?.length ?? 0} ítem(s)</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-gray-900">{formatMoney(c.total)}</p>
                      {estadoBadge(c.estadoPago)}
                    </div>
                  </div>
                ))}
                {histTab === "gastos" && (histData?.gastos ?? []).map((g: any) => (
                  <div
                    key={g.id}
                    className="p-4 flex items-center justify-between gap-4 cursor-pointer hover:bg-gray-50"
                    onClick={() => setHistDetailId(histDetailId === g.id ? null : g.id)}
                  >
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-gray-900 truncate">{g.concepto}</p>
                      <p className="text-xs text-gray-500">{g.fecha} · {CATEGORIA_GASTO_LABEL[g.categoria as CategoriaGasto] ?? g.categoria}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-gray-900">{formatMoney(g.importe)}</p>
                      {estadoBadge(g.estadoPago)}
                    </div>
                  </div>
                ))}
                {((histTab === "compras" && !histData?.compras?.length) || (histTab === "gastos" && !histData?.gastos?.length)) && (
                  <div className="p-8 text-center text-sm text-gray-400">Sin registros</div>
                )}
              </div>
            )}

            {/* Detail panel */}
            {histDetailId && histDetail && (
              <div className="bg-white rounded-2xl border border-gray-200 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-gray-900">Detalle de pagos</h3>
                  <button onClick={() => setHistDetailId(null)} className="text-gray-400 hover:text-gray-600">×</button>
                </div>
                {histDetail.pagos.length === 0 ? (
                  <p className="text-sm text-gray-400">Sin pagos registrados</p>
                ) : (
                  <div className="divide-y divide-gray-100">
                    {histDetail.pagos.map((p: any) => (
                      <div key={p.id} className="py-2 flex justify-between text-sm">
                        <span className="text-gray-600">{MEDIO_PAGO_LABEL[p.medio as MedioPago] ?? p.medio} · {new Date(p.createdAt).toLocaleDateString("es-PE")}</span>
                        <span className="font-semibold text-gray-900">{formatMoney(p.importe)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── CUENTAS x PAGAR ────────────────────────────────── */}
        {subTab === "cuentas-pagar" && (
          <div className="max-w-3xl mx-auto space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-900">Cuentas por pagar</h2>
              <button onClick={loadCuentasPagar} className="text-sm text-[#F58424] font-semibold hover:underline">
                Actualizar
              </button>
            </div>

            {/* Error — permite reintentar */}
            {cxpError && (
              <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center justify-between gap-3">
                <span className="text-sm text-red-700">{cxpError}</span>
                <button onClick={loadCuentasPagar} className="text-xs text-red-600 font-bold hover:underline whitespace-nowrap">Reintentar</button>
              </div>
            )}

            {/* KPIs del backend */}
            {cxpKpis && (
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-white rounded-2xl border border-gray-200 p-3">
                  <p className="text-xs text-gray-500">Obligaciones</p>
                  <p className="text-xl font-bold text-gray-900">{cxpKpis.totalObligaciones}</p>
                </div>
                <div className="bg-orange-50 rounded-2xl border border-orange-200 p-3">
                  <p className="text-xs text-orange-600">Total pendiente</p>
                  <p className="text-xl font-bold text-orange-700">{formatMoney(cxpKpis.totalPendiente)}</p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-3">
                  <p className="text-xs text-gray-500">Compras</p>
                  <p className="text-xl font-bold text-blue-600">{formatMoney(cxpKpis.totalComprasPendiente)}</p>
                </div>
                <div className="bg-white rounded-2xl border border-gray-200 p-3">
                  <p className="text-xs text-gray-500">Gastos</p>
                  <p className="text-xl font-bold text-purple-600">{formatMoney(cxpKpis.totalGastosPendiente)}</p>
                </div>
              </div>
            )}

            {/* Badges de urgencia */}
            {cxpKpis && (cxpKpis.countVencidas > 0 || cxpKpis.countHoy > 0 || cxpKpis.countProxima7 > 0) && (
              <div className="flex gap-2 flex-wrap">
                {cxpKpis.countVencidas > 0 && (
                  <span className="bg-red-100 text-red-700 text-xs font-bold px-2.5 py-1 rounded-full">{cxpKpis.countVencidas} vencida{cxpKpis.countVencidas > 1 ? "s" : ""}</span>
                )}
                {cxpKpis.countHoy > 0 && (
                  <span className="bg-orange-100 text-orange-700 text-xs font-bold px-2.5 py-1 rounded-full">{cxpKpis.countHoy} vence hoy</span>
                )}
                {cxpKpis.countProxima7 > 0 && (
                  <span className="bg-yellow-100 text-yellow-700 text-xs font-bold px-2.5 py-1 rounded-full">{cxpKpis.countProxima7} en 7 días</span>
                )}
              </div>
            )}

            {cxpLoading ? (
              <div className="text-center py-12 text-gray-400 text-sm">Cargando...</div>
            ) : !cxpError && cxpData.length === 0 ? (
              <div className="bg-white rounded-2xl border border-gray-200 p-8 text-center text-sm text-gray-400">
                Sin cuentas pendientes. ¡Todo al día!
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-gray-200 divide-y divide-gray-100">
                {cxpData.map((item: any) => {
                  const urgColor = item._urgencia === "vencida" ? "bg-red-50 text-red-700 border-red-200" :
                    item._urgencia === "hoy" ? "bg-orange-50 text-orange-700 border-orange-200" :
                    item._urgencia === "proxima7" ? "bg-yellow-50 text-yellow-700 border-yellow-200" : "";
                  return (
                    <div key={item.id} className={`p-4 flex items-center justify-between gap-4 ${urgColor ? "border-l-4 " + urgColor : ""}`}>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${item._tipo === "compra" ? "bg-blue-50 text-blue-600" : "bg-purple-50 text-purple-600"}`}>
                            {item._tipo === "compra" ? "Compra" : "Gasto"}
                          </span>
                          <p className="text-sm font-semibold text-gray-900 truncate">{item._label}</p>
                          {item._urgencia === "vencida" && <span className="text-xs text-red-600 font-bold">VENCIDA</span>}
                          {item._urgencia === "hoy" && <span className="text-xs text-orange-600 font-bold">HOY</span>}
                        </div>
                        <p className="text-xs text-gray-500 mt-0.5">
                          Vence: {item.fechaVencimiento ?? "Sin fecha"} · Saldo: <span className="font-semibold text-gray-700">{formatMoney(item.saldoPendiente)}</span>
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        {estadoBadge(item.estadoPago)}
                        <button
                          onClick={() => {
                            pagoIdemKeyRef.current = `pago-${Date.now()}-${Math.random().toString(36).slice(2)}`;
                            setPagoModal({ id: item.id, tipo: item._tipo, saldo: item.saldoPendiente });
                            setPagoError("");
                            setPagoForm({ importe: item.saldoPendiente.toFixed(2), medio: "efectivo", referencia: "" });
                          }}
                          className="px-3 py-1.5 bg-[#F58424] text-white rounded-xl text-xs font-semibold hover:bg-[#e07820]"
                        >
                          Pagar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      </div>

      {/* ── PAGO MODAL ──────────────────────────────────────── */}
      {pagoModal && (
        <div className="fixed inset-0 bg-black/40 flex items-end sm:items-center justify-center z-50 p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-md p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold text-gray-900">Registrar pago</h3>
              <button onClick={() => setPagoModal(null)} className="text-gray-400 hover:text-gray-600 text-xl">×</button>
            </div>
            <p className="text-sm text-gray-500 mb-4">Saldo pendiente: <span className="font-bold text-gray-900">{formatMoney(pagoModal.saldo)}</span></p>

            {pagoError && (
              <div className="mb-3 p-2 bg-red-50 border border-red-200 rounded-xl text-red-700 text-sm">{pagoError}</div>
            )}

            <form onSubmit={submitPago} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={pagoModal.saldo}
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm"
                  placeholder="Importe S/"
                  value={pagoForm.importe}
                  onChange={e => setPagoForm(f => ({ ...f, importe: e.target.value }))}
                  required
                />
                <select
                  className="border border-gray-200 rounded-xl px-3 py-2 text-sm bg-white"
                  value={pagoForm.medio}
                  onChange={e => setPagoForm(f => ({ ...f, medio: e.target.value as MedioPago }))}
                >
                  {Object.entries(MEDIO_PAGO_LABEL).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </div>
              <input
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm"
                placeholder="Referencia / N° operación (opcional)"
                value={pagoForm.referencia}
                onChange={e => setPagoForm(f => ({ ...f, referencia: e.target.value }))}
              />
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={() => setPagoModal(null)}
                  className="flex-1 py-2.5 border border-gray-200 rounded-xl text-sm font-semibold text-gray-600"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={pagoLoading || !pagoForm.importe}
                  className="flex-1 py-2.5 bg-[#F58424] text-white rounded-xl text-sm font-bold disabled:opacity-50"
                >
                  {pagoLoading ? "Registrando..." : "Confirmar pago"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
