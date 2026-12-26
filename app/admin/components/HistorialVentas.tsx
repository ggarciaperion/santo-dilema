"use client";

import { useState, useEffect, useCallback } from "react";
import type { PaymentState, SaleChannel } from "@/lib/sales-types";
import ComprobanteSelector, { type ComprobanteConfig } from "./ComprobanteSelector";

// ── Helpers ──────────────────────────────────────────────────────────────────

function formatDate(iso: string): string {
  if (!iso) return "—";
  const d = new Date(iso);
  return d.toLocaleDateString("es-PE", { day: "2-digit", month: "2-digit", year: "2-digit" }) +
    " " + d.toLocaleTimeString("es-PE", { hour: "2-digit", minute: "2-digit" });
}

function todayISO(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}

function sevenDaysAgo(): string {
  // Go back 7 calendar days in Lima time
  const limaToday = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
  const d = new Date(limaToday + "T12:00:00"); // noon to avoid DST edge cases
  d.setDate(d.getDate() - 7);
  return d.toISOString().split("T")[0];
}

const PAYMENT_STATE_BADGE: Record<PaymentState, { label: string; cls: string }> = {
  pendiente:    { label: "Pendiente",   cls: "bg-orange-100 text-orange-700" },
  parcial:      { label: "Parcial",     cls: "bg-yellow-100 text-yellow-700" },
  pagado:       { label: "Pagado",      cls: "bg-green-100 text-green-700" },
  reembolsado:  { label: "Reembolsado", cls: "bg-purple-100 text-purple-700" },
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  abierta:    { label: "Abierta",    cls: "bg-blue-100 text-blue-700" },
  confirmada: { label: "Confirmada", cls: "bg-green-100 text-green-700" },
  cancelada:  { label: "Cancelada",  cls: "bg-red-100 text-red-700" },
};

const CHANNEL_LABEL: Record<SaleChannel, string> = {
  whatsapp:   "WhatsApp",
  web:        "Web",
  presencial: "Presencial",
};

// ── Props ─────────────────────────────────────────────────────────────────────

interface HistorialVentasProps {
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onNewVenta?: () => void;
}

// ── Main Component ────────────────────────────────────────────────────────────

export default function HistorialVentas({ authFetch, onNewVenta }: HistorialVentasProps) {
  const [ventas, setVentas] = useState<any[]>([]);
  const [kpis, setKpis] = useState({ totalVentas: 0, totalCobrado: 0, saldoPendiente: 0, comprobantePendientes: 0 });
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0, pages: 1 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Filters
  const [desde, setDesde] = useState(sevenDaysAgo());
  const [hasta, setHasta] = useState(todayISO());
  const [filterChannel, setFilterChannel] = useState("");
  const [filterPayment, setFilterPayment] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  // Detail view
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [saleDetail, setSaleDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Cancel modal
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelLoading, setCancelLoading] = useState(false);

  // ── Historial unificado (pedidos web + ventas admin) ──────────────────────
  const [viewMode, setViewMode]       = useState<"pos" | "unificado">("pos");
  const [ops, setOps]                 = useState<any[]>([]);
  const [opsResumen, setOpsResumen]   = useState({ pedidosWeb: 0, ventasAdmin: 0, totalOperaciones: 0, totalImporte: 0 });
  const [opsPagination, setOpsPagination] = useState({ page: 1, limit: 30, total: 0, pages: 1 });
  const [opsPage, setOpsPage]         = useState(1);

  // ── Fetch ventas ───────────────────────────────────────────────────────────
  const fetchVentas = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (desde) params.set("desde", desde);
    if (hasta) params.set("hasta", hasta);
    if (filterChannel) params.set("channel", filterChannel);
    if (filterPayment) params.set("paymentState", filterPayment);
    if (filterStatus) params.set("status", filterStatus);
    if (search.trim()) params.set("search", search.trim());
    params.set("page", String(page));
    params.set("limit", "20");

    try {
      const res = await authFetch(`/api/ventas?${params.toString()}`);
      if (!res.ok) { setError("Error al cargar ventas"); return; }
      const data = await res.json();
      setVentas(data.ventas ?? []);
      setKpis(data.kpis ?? {});
      setPagination(data.pagination ?? { page: 1, limit: 20, total: 0, pages: 1 });
    } catch (e: any) {
      setError(e.message ?? "Error de red");
    } finally {
      setLoading(false);
    }
  }, [desde, hasta, filterChannel, filterPayment, filterStatus, search, page, authFetch]);

  // ── Fetch historial unificado ──────────────────────────────────────────────
  const fetchUnificado = useCallback(async () => {
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (desde) params.set("desde", desde);
    if (hasta) params.set("hasta", hasta);
    if (search.trim()) params.set("cliente", search.trim());
    params.set("page", String(opsPage));
    params.set("limit", "30");
    try {
      const res = await authFetch(`/api/historial/operaciones?${params.toString()}`);
      if (!res.ok) { setError("Error al cargar historial"); return; }
      const data = await res.json();
      setOps(data.operaciones ?? []);
      setOpsResumen(data.resumen ?? { pedidosWeb: 0, ventasAdmin: 0, totalOperaciones: 0, totalImporte: 0 });
      setOpsPagination({ page: data.page, limit: data.limit, total: data.total, pages: data.pages });
    } catch (e: any) {
      setError(e.message ?? "Error de red");
    } finally {
      setLoading(false);
    }
  }, [desde, hasta, search, opsPage, authFetch]);

  useEffect(() => { if (viewMode === "pos") fetchVentas(); else fetchUnificado(); }, [fetchVentas, fetchUnificado, viewMode]);

  // ── Fetch detail ───────────────────────────────────────────────────────────
  async function fetchDetail(id: string) {
    setDetailLoading(true);
    setSaleDetail(null);
    setSelectedId(id);
    try {
      const res = await authFetch(`/api/ventas/${id}`);
      if (!res.ok) return;
      const data = await res.json();
      setSaleDetail(data);
    } finally {
      setDetailLoading(false);
    }
  }

  // ── Cancel ─────────────────────────────────────────────────────────────────
  async function handleCancel() {
    if (!cancelId || !cancelReason.trim()) return;
    setCancelLoading(true);
    try {
      const res = await authFetch(`/api/ventas/${cancelId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "cancelada", cancelReason: cancelReason.trim() }),
      });
      if (res.ok) {
        setCancelId(null);
        setCancelReason("");
        fetchVentas();
        if (selectedId === cancelId) setSaleDetail(null);
      }
    } finally {
      setCancelLoading(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
        <div>
          <h2 className="text-xl font-black text-gray-900">Historial de Ventas</h2>
          <p className="text-xs text-gray-400 mt-0.5">{viewMode === "pos" ? "Ventas manuales del admin" : "Historial completo — ventas admin + pedidos web"}</p>
        <button onClick={() => { setViewMode(v => v === "pos" ? "unificado" : "pos"); setPage(1); setOpsPage(1); }} className="mt-1 text-[10px] font-semibold text-[#F58424] underline underline-offset-2 hover:text-[#e0761f]">{viewMode === "pos" ? "+ Ver historial completo (con pedidos web)" : "← Solo ventas admin"}</button>
        </div>
        {onNewVenta && (
          <button
            onClick={onNewVenta}
            className="flex items-center gap-2 px-4 py-2 bg-[#F58424] text-white font-bold rounded-xl text-sm hover:bg-[#e0761f] transition-colors"
          >
            <span>+</span>
            <span>Nueva venta</span>
          </button>
        )}
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 px-6 py-4 border-b border-gray-100">
        <div className="bg-blue-50 rounded-xl p-3">
          <p className="text-xs text-blue-500 font-semibold">Ventas</p>
          <p className="text-2xl font-black text-blue-700">{kpis.totalVentas}</p>
        </div>
        <div className="bg-green-50 rounded-xl p-3">
          <p className="text-xs text-green-600 font-semibold">Cobrado</p>
          <p className="text-2xl font-black text-green-700">S/ {kpis.totalCobrado?.toFixed(2)}</p>
        </div>
        <div className="bg-orange-50 rounded-xl p-3">
          <p className="text-xs text-orange-500 font-semibold">Pendiente</p>
          <p className="text-2xl font-black text-orange-600">S/ {kpis.saldoPendiente?.toFixed(2)}</p>
        </div>
        <div className="bg-amber-50 rounded-xl p-3">
          <p className="text-xs text-amber-600 font-semibold">Sin comprobante</p>
          <p className="text-2xl font-black text-amber-700">{kpis.comprobantePendientes}</p>
        </div>
      </div>

      {/* Filters */}
      <div className="px-4 sm:px-6 py-3 border-b border-gray-100 flex flex-col sm:flex-row flex-wrap gap-2 items-stretch sm:items-end">
        <div className="flex gap-2">
          <div className="flex-1 sm:flex-none">
            <label className="text-xs text-gray-400 font-semibold block mb-0.5">Desde</label>
            <input type="date" value={desde} onChange={(e) => { setDesde(e.target.value); setPage(1); }}
              className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs focus:outline-none focus:border-[#F58424]" />
          </div>
          <div className="flex-1 sm:flex-none">
            <label className="text-xs text-gray-400 font-semibold block mb-0.5">Hasta</label>
            <input type="date" value={hasta} onChange={(e) => { setHasta(e.target.value); setPage(1); }}
              className="w-full border border-gray-200 rounded-lg px-2 py-2 text-xs focus:outline-none focus:border-[#F58424]" />
          </div>
        </div>

        <div className="flex gap-2 flex-wrap">
          <select value={filterPayment} onChange={(e) => { setFilterPayment(e.target.value); setPage(1); }}
            className="flex-1 sm:flex-none border border-gray-200 rounded-lg px-2 py-2 text-xs focus:outline-none focus:border-[#F58424]">
            <option value="">Todos los pagos</option>
            <option value="pendiente">Pendiente</option>
            <option value="parcial">Parcial</option>
            <option value="pagado">Pagado</option>
          </select>

          <select value={filterStatus} onChange={(e) => { setFilterStatus(e.target.value); setPage(1); }}
            className="flex-1 sm:flex-none border border-gray-200 rounded-lg px-2 py-2 text-xs focus:outline-none focus:border-[#F58424]">
            <option value="">Todos los estados</option>
            <option value="abierta">Abierta</option>
            <option value="confirmada">Confirmada</option>
            <option value="cancelada">Cancelada</option>
          </select>
        </div>

        <div className="flex gap-2">
          <input
            type="text"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder="Buscar cliente, teléfono, ID..."
            className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#F58424]"
          />
          <button onClick={() => viewMode === "pos" ? fetchVentas() : fetchUnificado()} className="px-3 py-2 bg-gray-100 text-gray-600 rounded-lg text-xs font-semibold hover:bg-gray-200 whitespace-nowrap">
            Actualizar
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-1 overflow-hidden">
        {/* List */}
        <div className={`flex-1 overflow-y-auto ${selectedId ? "hidden lg:block lg:max-w-xs xl:max-w-sm border-r border-gray-100" : ""}`}>
          {error && (
            <div className="m-4 bg-red-50 text-red-700 rounded-xl px-4 py-3 text-sm">{error}</div>
          )}
          {loading ? (
            <div className="flex items-center justify-center h-32 text-gray-400 text-sm">Cargando...</div>
          ) : viewMode === "unificado" ? (
            ops.length === 0 ? (
              <div className="flex flex-col items-center justify-center h-32 text-gray-400">
                <div className="text-3xl mb-2">📋</div>
                <p className="text-sm">No hay operaciones en este período</p>
              </div>
            ) : (
              <div>
                <div className="px-4 py-2 bg-gray-50 border-b border-gray-100 text-xs text-gray-500 flex gap-4">
                  <span>Web: <b>{opsResumen.pedidosWeb}</b></span>
                  <span>Admin: <b>{opsResumen.ventasAdmin}</b></span>
                  <span>Total: <b>S/ {opsResumen.totalImporte?.toFixed(2)}</b></span>
                </div>
                <div className="divide-y divide-gray-50">
                  {ops.map((op) => (
                    <div key={op.id} className="p-4 hover:bg-gray-50">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap mb-0.5">
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${op._tipo === "pedido_web" ? "bg-blue-100 text-blue-700" : "bg-orange-100 text-orange-700"}`}>
                              {op._tipo === "pedido_web" ? "Web" : op.origen === "whatsapp" ? "WhatsApp" : "Presencial"}
                            </span>
                            <span className="text-[10px] text-gray-400 font-mono">{op.id}</span>
                          </div>
                          <p className="font-bold text-gray-900 text-sm truncate">{op.clienteNombre || "—"}</p>
                          {op.clienteTelefono && <p className="text-xs text-gray-400">{op.clienteTelefono}</p>}
                          <p className="text-xs text-gray-400">{formatDate(op.fecha)}</p>
                          <p className="text-xs text-gray-400">{op.items?.length} producto{op.items?.length !== 1 ? "s" : ""} · {op.estado}</p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="font-black text-[#F58424] text-sm">S/ {op.total?.toFixed(2)}</p>
                          {op.estadoPago && <p className="text-[10px] text-gray-400">{op.estadoPago}</p>}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
                {opsPagination.pages > 1 && (
                  <div className="flex items-center justify-center gap-3 py-4 border-t border-gray-100">
                    <button onClick={() => setOpsPage(p => Math.max(1, p - 1))} disabled={opsPage <= 1} className="px-3 py-1 text-xs border border-gray-200 rounded-lg disabled:opacity-40">Anterior</button>
                    <span className="text-xs text-gray-500">{opsPage} / {opsPagination.pages}</span>
                    <button onClick={() => setOpsPage(p => Math.min(opsPagination.pages, p + 1))} disabled={opsPage >= opsPagination.pages} className="px-3 py-1 text-xs border border-gray-200 rounded-lg disabled:opacity-40">Siguiente</button>
                  </div>
                )}
              </div>
            )
          ) : ventas.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-gray-400">
              <div className="text-3xl mb-2">🛒</div>
              <p className="text-sm">No hay ventas en este período</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-50">
              {ventas.map((venta) => {
                const ps = PAYMENT_STATE_BADGE[venta.paymentState as PaymentState] ?? { label: venta.paymentState, cls: "bg-gray-100 text-gray-600" };
                const ss = STATUS_BADGE[venta.status] ?? { label: venta.status, cls: "bg-gray-100 text-gray-600" };
                return (
                  <div
                    key={venta.id}
                    onClick={() => fetchDetail(venta.id)}
                    className={`p-4 cursor-pointer hover:bg-gray-50 transition-colors ${selectedId === venta.id ? "bg-orange-50" : ""}`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-mono text-gray-400">{venta.id}</span>
                          {venta.status === "cancelada" && (
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${ss.cls}`}>Cancelada</span>
                          )}
                        </div>
                        <p className="font-bold text-gray-900 text-sm truncate">{venta.clienteName}</p>
                        {venta.clientePhone && <p className="text-xs text-gray-400">{venta.clientePhone}</p>}
                        <p className="text-xs text-gray-400">{formatDate(venta.createdAt)}</p>
                        <p className="text-xs text-gray-400">
                          {CHANNEL_LABEL[venta.channel as SaleChannel] ?? venta.channel}
                          {" · "}
                          {venta.cart?.length} producto{venta.cart?.length !== 1 ? "s" : ""}
                        </p>
                      </div>
                      <div className="text-right flex-shrink-0">
                        <p className="font-black text-[#F58424] text-sm">S/ {venta.totalPrice?.toFixed(2)}</p>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${ps.cls}`}>{ps.label}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination */}
          {pagination.pages > 1 && (
            <div className="flex items-center justify-center gap-3 py-4 border-t border-gray-100">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1}
                className="px-3 py-1 text-xs border border-gray-200 rounded-lg disabled:opacity-40"
              >
                Anterior
              </button>
              <span className="text-xs text-gray-500">{page} / {pagination.pages}</span>
              <button
                onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                disabled={page >= pagination.pages}
                className="px-3 py-1 text-xs border border-gray-200 rounded-lg disabled:opacity-40"
              >
                Siguiente
              </button>
            </div>
          )}
        </div>

        {/* Detail panel */}
        {selectedId && (
          <div className="flex-1 lg:flex-none lg:w-auto xl:min-w-[400px] overflow-y-auto">
            {/* Back on mobile */}
            <div className="lg:hidden px-4 py-3 border-b border-gray-100">
              <button onClick={() => setSelectedId(null)} className="flex items-center gap-1 text-sm text-gray-500">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/>
                </svg>
                Volver
              </button>
            </div>

            {detailLoading ? (
              <div className="flex items-center justify-center h-32 text-gray-400 text-sm">Cargando...</div>
            ) : saleDetail ? (
              <SaleDetailPanel
                detail={saleDetail}
                onCancel={(id) => { setCancelId(id); setCancelReason(""); }}
                authFetch={authFetch}
                onRefresh={() => fetchDetail(selectedId)}
              />
            ) : null}
          </div>
        )}
      </div>

      {/* Cancel modal */}
      {cancelId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full p-6">
            <h3 className="text-lg font-black text-gray-900 mb-4">Cancelar venta</h3>
            <p className="text-sm text-gray-500 mb-4">Esta acción marca la venta como cancelada (no se puede deshacer).</p>
            <textarea
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Motivo de cancelación *"
              rows={3}
              className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-red-400 mb-4"
            />
            <div className="flex gap-3">
              <button onClick={() => setCancelId(null)} className="flex-1 px-4 py-2.5 border border-gray-200 text-gray-600 rounded-xl text-sm font-semibold">
                Volver
              </button>
              <button
                onClick={handleCancel}
                disabled={cancelLoading || !cancelReason.trim()}
                className="flex-1 px-4 py-2.5 bg-red-600 text-white rounded-xl text-sm font-bold hover:bg-red-700 disabled:opacity-50"
              >
                {cancelLoading ? "Cancelando..." : "Cancelar venta"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Sale Detail Panel ─────────────────────────────────────────────────────────

function SaleDetailPanel({
  detail,
  onCancel,
  authFetch,
  onRefresh,
}: {
  detail: { sale: any; pagos: any[]; comprobantes: any[] };
  onCancel: (id: string) => void;
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onRefresh: () => void;
}) {
  const { sale, pagos, comprobantes } = detail;
  const ps = PAYMENT_STATE_BADGE[sale.paymentState as PaymentState] ?? { label: sale.paymentState, cls: "bg-gray-100 text-gray-600" };
  const ss = STATUS_BADGE[sale.status] ?? { label: sale.status, cls: "bg-gray-100 text-gray-600" };

  const [compLoading, setCompLoading] = useState(false);
  const [compError, setCompError] = useState("");
  const [showEmitForm, setShowEmitForm] = useState(false);
  const [comprobanteConfig, setComprobanteConfig] = useState<ComprobanteConfig>({
    modalidad: "simple",
    idempotencyKey: `idem-hist-${Date.now()}-${Math.random().toString(36).slice(2,8)}`,
  });

  // ── Nubefact DEMO test state ───────────────────────────────────────────────
  const [showDemoPanel, setShowDemoPanel] = useState(false);
  const [demoTipo, setDemoTipo] = useState<"boleta-simple" | "boleta-dni" | "factura">("boleta-simple");
  const [demoLoading, setDemoLoading] = useState(false);
  const [demoResult, setDemoResult] = useState<any>(null);
  const [demoError, setDemoError] = useState("");

  const activeComps = comprobantes.filter((c) => c.estado !== "baja");
  const billingStatus: string = sale.billingStatus ?? "pendiente";

  const BILLING_BADGE: Record<string, { label: string; cls: string }> = {
    pendiente:              { label: "Sin comprobante", cls: "bg-orange-100 text-orange-700" },
    parcial:                { label: "Parcial",         cls: "bg-yellow-100 text-yellow-700" },
    documentada:            { label: "Documentada",     cls: "bg-green-100 text-green-700" },
    pendiente_confirmacion: { label: "Confirmando...",  cls: "bg-blue-100 text-blue-700" },
    incidencia:             { label: "Incidencia",      cls: "bg-red-100 text-red-700" },
  };
  const bs = BILLING_BADGE[billingStatus] ?? { label: billingStatus, cls: "bg-gray-100 text-gray-600" };

  async function emitirComprobante() {
    setCompLoading(true);
    setCompError("");
    try {
      const cfg = comprobanteConfig;
      let body: Record<string, unknown>;
      if (cfg.modalidad === "dividir" && cfg.splits) {
        body = {
          dividir: true,
          comprobantes: cfg.splits.map((s) => ({
            idempotencyKey: s.idempotencyKey,
            tipo: s.tipo,
            modalidad: s.modalidad,
            importe: parseFloat(s.importe) || 0,
            receptorDoc: s.modalidad === "dni" ? s.receptorDni : s.modalidad === "empresarial" ? s.receptorRuc : undefined,
            receptorNombre: s.modalidad === "dni" ? s.receptorNombre : s.modalidad === "empresarial" ? s.receptorRazonSocial : undefined,
          })),
        };
      } else {
        body = {
          idempotencyKey: cfg.idempotencyKey,
          tipo: cfg.modalidad === "empresarial" ? "factura" : "boleta",
          modalidad: cfg.modalidad,
          receptorDoc: cfg.modalidad === "dni" ? cfg.receptorDni : cfg.modalidad === "empresarial" ? cfg.receptorRuc : undefined,
          receptorNombre: cfg.modalidad === "dni" ? cfg.receptorNombre : cfg.modalidad === "empresarial" ? cfg.receptorRazonSocial : undefined,
          receptorEmail: cfg.modalidad !== "simple" ? cfg.receptorEmail : undefined,
          receptorDireccion: cfg.modalidad === "empresarial" ? cfg.receptorDireccion : undefined,
        };
      }
      const res = await authFetch(`/api/ventas/${sale.id}/comprobante`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) { setCompError(data.error ?? "Error"); return; }
      setShowEmitForm(false);
      onRefresh();
    } finally {
      setCompLoading(false);
    }
  }

  async function probarNubefactDemo() {
    setDemoLoading(true);
    setDemoResult(null);
    setDemoError("");
    try {
      const tipo = demoTipo === "factura" ? "factura" : "boleta";
      const modalidad = demoTipo === "boleta-dni" ? "dni" : demoTipo === "factura" ? "empresarial" : "simple";
      const res = await authFetch(`/api/ventas/${sale.id}/comprobante-demo`, {
        method: "POST",
        body: JSON.stringify({ tipo, modalidad }),
      });
      const data = await res.json();
      if (!res.ok) { setDemoError(data.error ?? "Error al probar DEMO"); return; }
      setDemoResult(data.comprobante);
    } finally {
      setDemoLoading(false);
    }
  }

  return (
    <div className="p-5 space-y-5">
      {/* Header */}
      <div>
        <div className="flex items-center gap-2 mb-1 flex-wrap">
          <span className="font-mono text-xs text-gray-400">{sale.id}</span>
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${ss.cls}`}>{ss.label}</span>
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${ps.cls}`}>{ps.label}</span>
          <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${bs.cls}`}>{bs.label}</span>
        </div>
        <h3 className="text-xl font-black text-gray-900">{sale.clienteName}</h3>
        {sale.clientePhone && <p className="text-sm text-gray-500">{sale.clientePhone}</p>}
        {sale.clienteAddress && <p className="text-sm text-gray-500">{sale.clienteAddress}</p>}
        <p className="text-xs text-gray-400 mt-1">{formatDate(sale.createdAt)} · {CHANNEL_LABEL[sale.channel as SaleChannel] ?? sale.channel}</p>
      </div>

      {/* Cart */}
      <div className="bg-gray-50 rounded-xl p-4 space-y-2">
        {sale.cart?.map((item: any, idx: number) => (
          <div key={idx} className="flex justify-between text-sm">
            <div>
              <span className="font-semibold">{item.qty}× {item.name}</span>
              {item.salsas?.length > 0 && <p className="text-xs text-gray-400">{item.salsas.join(", ")}</p>}
            </div>
            <span className="font-bold text-gray-700">S/ {(item.price * item.qty).toFixed(2)}</span>
          </div>
        ))}
        <div className="pt-2 border-t border-gray-200 space-y-1">
          {sale.deliveryCost > 0 && (
            <div className="flex justify-between text-sm text-gray-500">
              <span>Delivery</span>
              <span>S/ {sale.deliveryCost?.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between font-black">
            <span>Total</span>
            <span className="text-[#F58424]">S/ {sale.totalPrice?.toFixed(2)}</span>
          </div>
        </div>
      </div>

      {/* Payments */}
      {pagos.length > 0 && (
        <div>
          <h4 className="text-xs font-black text-gray-500 uppercase tracking-wide mb-2">Pagos</h4>
          <div className="space-y-2">
            {pagos.map((pago) => (
              <div key={pago.id} className="flex justify-between text-sm bg-green-50 rounded-lg px-3 py-2">
                <div>
                  <span className="font-semibold capitalize">{pago.method}</span>
                  {pago.referencia && <span className="text-gray-400 text-xs ml-2">#{pago.referencia}</span>}
                  <p className="text-xs text-gray-400">{formatDate(pago.createdAt)}</p>
                </div>
                <span className="font-black text-green-700">S/ {pago.amount?.toFixed(2)}</span>
              </div>
            ))}
          </div>
          {(sale.saldoPendiente ?? 0) > 0.01 && (
            <p className="text-sm text-orange-600 font-semibold mt-2">
              Saldo pendiente: S/ {sale.saldoPendiente?.toFixed(2)}
            </p>
          )}
        </div>
      )}

      {/* Comprobantes */}
      <div className="space-y-3">
        {activeComps.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-black text-gray-500 uppercase tracking-wide">Comprobantes</h4>
            {activeComps.map((comp: any) => (
              <div key={comp.id} className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <div className="flex items-center gap-2 mb-1 flex-wrap">
                  {comp.simulacionNota?.includes("DEMO") ? (
                    <span className="text-[10px] font-black text-amber-800 bg-amber-200 px-1.5 py-0.5 rounded">
                      NUBEFACT DEMO
                    </span>
                  ) : comp.estado === "emitido" ? (
                    <span className="text-[10px] font-black text-green-800 bg-green-200 px-1.5 py-0.5 rounded">
                      EMITIDO
                    </span>
                  ) : (
                    <span className="text-[10px] font-black text-amber-700 bg-amber-200 px-1.5 py-0.5 rounded">
                      SIMULACION
                    </span>
                  )}
                  <span className="text-[10px] text-gray-500 capitalize">{comp.tipo} · {comp.modalidad ?? "simple"}</span>
                </div>
                <p className="font-bold text-sm text-gray-800">
                  {comp.serie}-{String(comp.numero).padStart(5, "0")}
                </p>
                <p className="text-sm text-gray-600">{comp.receptorNombre || "Consumidor Final"}</p>
                <p className="font-black text-gray-900 mt-0.5">S/ {comp.montoTotal?.toFixed(2)}</p>
                {comp.montoIgv === null && (
                  <p className="text-xs text-amber-600 mt-0.5">IGV pendiente confirmar con contador</p>
                )}
                {comp.pdfUrl && (
                  <a href={comp.pdfUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-blue-600 underline mt-0.5 inline-block">
                    Ver PDF
                  </a>
                )}
                {comp.sunatAceptada === false && comp.sunatDescription && (
                  <p className="text-xs text-red-600 mt-0.5">{comp.sunatDescription}</p>
                )}
              </div>
            ))}
          </div>
        )}

        {sale.status !== "cancelada" && (
          <div className="space-y-2">
            {!showEmitForm ? (
              <button
                onClick={() => setShowEmitForm(true)}
                className="w-full border-2 border-dashed border-amber-400 text-amber-700 font-bold py-2.5 rounded-xl text-sm hover:bg-amber-50 transition-colors"
              >
                {activeComps.length > 0 ? "+ Emitir otro comprobante" : "Emitir comprobante"}
              </button>
            ) : (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-gray-500 uppercase tracking-wide">Nuevo comprobante</span>
                  <button
                    onClick={() => { setShowEmitForm(false); setCompError(""); }}
                    className="text-xs text-gray-400 hover:text-gray-600"
                  >
                    Cancelar
                  </button>
                </div>
                <ComprobanteSelector
                  totalPrice={sale.totalPrice}
                  clienteDni={sale.clienteDni}
                  config={comprobanteConfig}
                  onChange={setComprobanteConfig}
                />
                {compError && <p className="text-xs text-red-600">{compError}</p>}
                <button
                  onClick={emitirComprobante}
                  disabled={compLoading}
                  className="w-full bg-amber-500 text-white font-bold py-2.5 rounded-xl text-sm hover:bg-amber-600 transition-colors disabled:opacity-50"
                >
                  {compLoading
                    ? "Generando..."
                    : comprobanteConfig.modalidad === "dividir"
                    ? "Emitir division"
                    : comprobanteConfig.modalidad === "empresarial"
                    ? "Emitir factura"
                    : comprobanteConfig.modalidad === "dni"
                    ? "Emitir boleta con DNI"
                    : "Emitir boleta"}
                </button>
                <p className="text-[10px] text-center text-amber-600 font-semibold">SIMULACION — SIN VALIDEZ TRIBUTARIA</p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Nubefact DEMO test panel */}
      <div className="border border-dashed border-blue-300 rounded-xl overflow-hidden">
        <button
          onClick={() => { setShowDemoPanel((v) => !v); setDemoResult(null); setDemoError(""); }}
          className="w-full flex items-center justify-between px-4 py-2.5 bg-blue-50 hover:bg-blue-100 transition-colors text-left"
        >
          <span className="text-xs font-black text-blue-700 uppercase tracking-wide">
            🧪 Probar Nubefact DEMO
          </span>
          <span className="text-blue-400 text-xs">{showDemoPanel ? "▲" : "▼"}</span>
        </button>
        {showDemoPanel && (
          <div className="p-4 space-y-3 bg-white">
            <p className="text-[10px] text-blue-600 font-semibold">
              Prueba real contra Nubefact DEMO — sin validez tributaria. Usa datos ficticios de cliente.
            </p>
            <div className="flex flex-col gap-1.5">
              {(["boleta-simple", "boleta-dni", "factura"] as const).map((t) => (
                <label key={t} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    name={`demo-tipo-${sale.id}`}
                    value={t}
                    checked={demoTipo === t}
                    onChange={() => { setDemoTipo(t); setDemoResult(null); setDemoError(""); }}
                    className="accent-blue-600"
                  />
                  <span className="text-sm text-gray-700">
                    {t === "boleta-simple" && "Boleta consumidor final"}
                    {t === "boleta-dni" && "Boleta con DNI ficticio"}
                    {t === "factura" && "Factura con RUC ficticio"}
                  </span>
                </label>
              ))}
            </div>
            <div className="text-[10px] text-gray-400 bg-gray-50 rounded-lg px-3 py-2 space-y-0.5">
              <p><span className="font-semibold">Items reales:</span> {sale.cart?.length ?? 0} producto(s) · S/ {sale.totalPrice?.toFixed(2)}</p>
              <p><span className="font-semibold">Cliente enviado:</span>{" "}
                {demoTipo === "factura" ? "RUC 20000000001 · EMPRESA DEMO SAC"
                  : demoTipo === "boleta-dni" ? "DNI 00000001 · CLIENTE DEMO"
                  : "Consumidor Final (sin identificación)"}
              </p>
            </div>
            {demoError && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <p className="text-xs text-red-700">{demoError}</p>
              </div>
            )}
            {demoResult && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-[10px] font-black text-blue-800 bg-blue-200 px-1.5 py-0.5 rounded">
                    NUBEFACT DEMO
                  </span>
                  <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                    demoResult.estado === "emitido" ? "bg-green-200 text-green-800" : "bg-yellow-200 text-yellow-800"
                  }`}>
                    {demoResult.estado?.toUpperCase()}
                  </span>
                  {demoResult.sunatAceptada === true && (
                    <span className="text-[10px] font-bold text-green-700">✓ SUNAT aceptada</span>
                  )}
                </div>
                <p className="font-black text-sm text-gray-900">
                  {demoResult.tipo?.toUpperCase()} {demoResult.serie}-{String(demoResult.numero).padStart(5, "0")}
                </p>
                <div className="text-xs text-gray-600 space-y-0.5">
                  <p>Base: S/ {demoResult.montoBase?.toFixed(2)}</p>
                  <p>IGV ({demoResult.montoIgv !== null ? `${((demoResult.montoIgv / demoResult.montoBase) * 100).toFixed(1)}%` : "pendiente"}): S/ {demoResult.montoIgv?.toFixed(2)}</p>
                  <p className="font-black text-gray-900">Total: S/ {demoResult.montoTotal?.toFixed(2)}</p>
                </div>
                {demoResult.sunatNote && (
                  <p className="text-[10px] text-amber-700 bg-amber-50 rounded px-2 py-1">{demoResult.sunatNote}</p>
                )}
                {demoResult.sunatDescription && demoResult.sunatAceptada !== true && (
                  <p className="text-[10px] text-orange-700">{demoResult.sunatDescription}</p>
                )}
                {demoResult.pdfUrl && (
                  <a href={demoResult.pdfUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-blue-600 underline inline-flex items-center gap-1 mt-1">
                    📄 Ver PDF DEMO
                  </a>
                )}
                {demoResult.xmlUrl && (
                  <a href={demoResult.xmlUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-blue-500 underline inline-flex items-center gap-1 ml-3">
                    XML
                  </a>
                )}
              </div>
            )}
            <button
              onClick={probarNubefactDemo}
              disabled={demoLoading}
              className="w-full bg-blue-600 text-white font-bold py-2 rounded-xl text-sm hover:bg-blue-700 transition-colors disabled:opacity-50"
            >
              {demoLoading ? "Enviando a Nubefact..." : "Probar comprobante DEMO"}
            </button>
          </div>
        )}
      </div>

      {/* Audit trail */}
      {sale.auditTrail?.length > 0 && (
        <details className="text-xs">
          <summary className="text-gray-400 font-semibold cursor-pointer hover:text-gray-600">
            Historial de cambios ({sale.auditTrail.length})
          </summary>
          <div className="mt-2 space-y-1 pl-2 border-l border-gray-100">
            {sale.auditTrail.map((entry: any, idx: number) => (
              <div key={idx} className="text-gray-500">
                <span className="text-gray-400">{formatDate(entry.ts)}</span>
                {" · "}
                <span className="font-semibold">{entry.event}</span>
                {entry.actor && <span className="text-gray-400"> por {entry.actor}</span>}
              </div>
            ))}
          </div>
        </details>
      )}

      {/* Actions */}
      {sale.status !== "cancelada" && (
        <button
          onClick={() => onCancel(sale.id)}
          className="w-full border border-red-200 text-red-500 font-semibold py-2.5 rounded-xl text-sm hover:bg-red-50 transition-colors"
        >
          Cancelar venta
        </button>
      )}
      {sale.status === "cancelada" && (
        <div className="bg-red-50 rounded-xl p-3">
          <p className="text-sm text-red-700 font-bold">Venta cancelada</p>
          {sale.cancelReason && <p className="text-xs text-red-500 mt-0.5">{sale.cancelReason}</p>}
        </div>
      )}
    </div>
  );
}
