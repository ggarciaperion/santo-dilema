"use client";
// FacturacionAdmin — Fase 4A
// Tabs: Resumen | Comprobantes | Pendientes | Notas de crédito | Configuración

import { useState, useEffect, useCallback } from "react";

type View = "resumen" | "comprobantes" | "pendientes" | "notas" | "configuracion";

function fmt(n: number) { return `S/ ${n.toFixed(2)}`; }

function Badge({ estado }: { estado: string }) {
  const cls =
    estado === "emitido"      ? "bg-green-100 text-green-800" :
    estado === "simulado"     ? "bg-blue-100 text-blue-700" :
    estado === "baja"         ? "bg-gray-100 text-gray-500 line-through" :
    estado === "rechazado"    ? "bg-red-100 text-red-700" :
    "bg-yellow-100 text-yellow-800";
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${cls}`}>{estado}</span>;
}

async function apiFetch(url: string, opts?: RequestInit) {
  const token = typeof window !== "undefined" ? localStorage.getItem("admin_token_v2") : null;
  const res = await fetch(url, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(opts?.headers ?? {}) },
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

// ── Resumen tab ───────────────────────────────────────────────────────────────
function ResumenTab({ data }: { data: any }) {
  if (!data) return <div className="text-sm text-gray-400 py-8 text-center">Cargando…</div>;
  const { resumen, config } = data;

  const mode = config?.mode ?? "mock";
  const modeLabel =
    mode === "production" ? "🟢 Nubefact Producción (real)" :
    mode === "demo"       ? "🟡 NUBEFACT DEMO — SIN VALIDEZ TRIBUTARIA" :
    "🔵 Simulación (mock)";
  const modeCls =
    mode === "production" ? "bg-green-50 border border-green-200 text-green-800" :
    mode === "demo"       ? "bg-amber-50 border border-amber-300 text-amber-800" :
    "bg-blue-50 border border-blue-200 text-blue-700";

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Mode banner */}
      <div className={`flex items-center gap-2 px-4 py-3 rounded-xl text-sm font-medium ${modeCls}`}>
        <span className="font-bold">{modeLabel}</span>
        {mode === "mock" && (
          <span className="text-xs font-normal ml-1">— Configurar BILLING_MODE=demo para conectar con Nubefact</span>
        )}
        {mode === "demo" && (
          <span className="text-xs font-normal ml-1">— Comprobantes demo no tienen validez tributaria ni afectan SUNAT</span>
        )}
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Comprobantes emitidos</p>
          <p className="text-2xl font-bold text-gray-900">{resumen?.totalEmitidos ?? 0}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Monto total emitido</p>
          <p className="text-2xl font-bold text-gray-900">{fmt(resumen?.totalMonto ?? 0)}</p>
        </div>
      </div>

      {/* Por tipo */}
      {resumen?.porTipo && Object.keys(resumen.porTipo).length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <h3 className="text-sm font-semibold text-gray-700 mb-3">Por tipo</h3>
          <div className="space-y-2">
            {Object.entries(resumen.porTipo).map(([tipo, stats]: [string, any]) => (
              <div key={tipo} className="flex justify-between items-center text-sm">
                <span className="capitalize text-gray-700">{tipo}</span>
                <div className="flex gap-4 text-right">
                  <span className="text-gray-500">{stats.count} documentos</span>
                  <span className="font-semibold text-gray-900">{fmt(stats.monto)}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Por estado */}
      {resumen?.porEstado && Object.keys(resumen.porEstado).length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <h3 className="text-sm font-semibold text-gray-700 mb-3">Por estado</h3>
          <div className="flex flex-wrap gap-2">
            {Object.entries(resumen.porEstado).map(([est, count]) => (
              <div key={est} className="flex items-center gap-1.5 bg-gray-50 rounded-lg px-3 py-1.5">
                <Badge estado={est} />
                <span className="text-sm font-semibold text-gray-700">{String(count)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Comprobantes tab ──────────────────────────────────────────────────────────
function ComprobantesTab({ data, onBaja }: { data: any; onBaja: (id: string, motivo: string) => void }) {
  const [search, setSearch] = useState("");
  const comps = (data?.comprobantes ?? []).filter((c: any) =>
    !search || JSON.stringify(c).toLowerCase().includes(search.toLowerCase())
  );

  if (!data) return <div className="text-sm text-gray-400 py-8 text-center">Cargando…</div>;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <input
          type="text" placeholder="Buscar por ID, cliente, serie…"
          value={search} onChange={e => setSearch(e.target.value)}
          className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]"
        />
        <span className="text-sm text-gray-500 self-center">{data.total} comprobantes</span>
      </div>

      {comps.length === 0 ? (
        <p className="text-sm text-gray-400 py-8 text-center">No hay comprobantes registrados.</p>
      ) : (
        <div className="space-y-2">
          {comps.map((c: any) => (
            <div key={c.id} className="bg-white border border-gray-200 rounded-xl p-4">
              <div className="flex justify-between items-start">
                <div>
                  <p className="font-mono text-sm font-semibold text-gray-900">
                    {c.serie}-{String(c.numero).padStart(8, "0")}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">{c.receptorNombre || "—"}</p>
                  <p className="text-xs text-gray-400">{c.createdAt?.slice(0, 10)}</p>
                </div>
                <div className="text-right space-y-1">
                  <Badge estado={c.estado} />
                  <p className="text-sm font-semibold text-gray-900">{fmt(c.montoTotal ?? 0)}</p>
                </div>
              </div>
              {c.estado !== "baja" && (
                <button
                  onClick={() => {
                    const motivo = window.prompt("Motivo de baja:");
                    if (motivo) onBaja(c.saleId, motivo);
                  }}
                  className="mt-2 text-xs text-red-500 hover:underline"
                >
                  Solicitar baja
                </button>
              )}
              {c.pdfUrl && (
                <a href={c.pdfUrl} target="_blank" rel="noopener noreferrer"
                  className="ml-3 mt-2 text-xs text-[#F58424] hover:underline">
                  Ver PDF
                </a>
              )}
              {c.simulacionNota && (
                <p className="mt-1 text-xs text-blue-600 font-medium">{c.simulacionNota}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Pendientes tab ────────────────────────────────────────────────────────────
function PendientesTab({ data, onEmitir }: { data: any; onEmitir: (saleId: string, tipo: "boleta" | "factura") => void }) {
  const pendientes = data?.pendientes ?? [];

  if (!data) return <div className="text-sm text-gray-400 py-8 text-center">Cargando…</div>;

  if (pendientes.length === 0) {
    return <p className="text-sm text-gray-400 py-8 text-center">Todas las ventas pagadas tienen comprobante. ✓</p>;
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-gray-600">{pendientes.length} ventas pagadas sin comprobante</p>
      {pendientes.map((v: any) => (
        <div key={v.id} className="bg-white border border-gray-200 rounded-xl p-4 flex justify-between items-center">
          <div>
            <p className="font-mono text-sm text-gray-900">{v.id}</p>
            <p className="text-xs text-gray-500">{v.clienteName} — {v.fecha}</p>
            <p className="text-sm font-semibold text-gray-900 mt-0.5">{fmt(v.totalPrice ?? 0)}</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => onEmitir(v.id, "boleta")}
              className="text-xs bg-gray-900 text-white px-3 py-1.5 rounded-lg hover:bg-gray-800"
            >
              Boleta
            </button>
            <button
              onClick={() => onEmitir(v.id, "factura")}
              className="text-xs bg-[#F58424] text-white px-3 py-1.5 rounded-lg hover:bg-orange-600"
            >
              Factura
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Notas de crédito tab ──────────────────────────────────────────────────────
function NotasTab({ data }: { data: any }) {
  const notas = (data?.comprobantes ?? []).filter((c: any) => c.tipo === "nota-credito");

  if (!data) return <div className="text-sm text-gray-400 py-8 text-center">Cargando…</div>;

  if (notas.length === 0) {
    return <p className="text-sm text-gray-400 py-8 text-center">No hay notas de crédito emitidas.</p>;
  }

  return (
    <div className="space-y-2">
      {notas.map((c: any) => (
        <div key={c.id} className="bg-white border border-gray-200 rounded-xl p-4">
          <div className="flex justify-between">
            <p className="font-mono text-sm text-gray-900">{c.serie}-{String(c.numero).padStart(8, "0")}</p>
            <Badge estado={c.estado} />
          </div>
          <p className="text-xs text-gray-500">{c.receptorNombre} — {fmt(c.montoTotal ?? 0)}</p>
          {c.referenciaCancelada && (
            <p className="text-xs text-gray-400">Cancela: {c.referenciaCancelada}</p>
          )}
        </div>
      ))}
    </div>
  );
}

// ── Configuración tab ─────────────────────────────────────────────────────────
function ConfiguracionTab({ data }: { data: any }) {
  const cfg = data?.config;
  if (!cfg) return <div className="text-sm text-gray-400 py-8 text-center">Cargando…</div>;

  const tax = cfg.taxConfig;

  return (
    <div className="space-y-5 max-w-lg">
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-gray-700">Modo de facturación</h3>
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${cfg.mode === "nubefact" ? "bg-green-500" : "bg-blue-400"}`} />
          <span className="text-sm font-medium capitalize">{cfg.mode}</span>
          {cfg.mode !== "nubefact" && (
            <span className="text-xs text-gray-400">(simulación — sin validez tributaria)</span>
          )}
        </div>
        {cfg.mode !== "nubefact" && (
          <p className="text-xs text-gray-500 bg-gray-50 rounded-lg p-3">
            Para activar Nubefact real, configure las variables de entorno:<br />
            <code className="font-mono">BILLING_MODE=nubefact</code><br />
            <code className="font-mono">NUBEFACT_TOKEN=&lt;token&gt;</code><br />
            <code className="font-mono">NUBEFACT_RUC_EMISOR=&lt;RUC&gt;</code><br />
            Consulte con el contador antes de activar.
          </p>
        )}
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-gray-700">Configuración tributaria vigente</h3>
        {tax ? (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Régimen</span>
              <span className="font-medium">{tax.regimen}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Tasa IGV</span>
              <span className="font-medium">
                {tax.tasaIgv !== null ? `${(tax.tasaIgv * 100).toFixed(1)}%` : "Pendiente confirmar"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Vigente desde</span>
              <span className="font-medium">{tax.desde}</span>
            </div>
            {tax.hasta && (
              <div className="flex justify-between">
                <span className="text-gray-500">Hasta</span>
                <span className="font-medium">{tax.hasta}</span>
              </div>
            )}
            <p className="text-xs text-gray-400 italic bg-gray-50 rounded-lg p-2 mt-1">{tax.nota}</p>
          </div>
        ) : (
          <p className="text-sm text-gray-400">Sin configuración tributaria</p>
        )}
        <p className="text-xs text-gray-500">
          Para cambiar el régimen, editar <code className="font-mono">lib/sales-types.ts</code> → <code className="font-mono">TAX_CONFIG</code>
        </p>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────
export default function FacturacionAdmin() {
  const [view, setView] = useState<View>("resumen");
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");

  const NAV: { key: View; label: string; icon: string }[] = [
    { key: "resumen",       label: "Resumen",         icon: "📊" },
    { key: "comprobantes",  label: "Comprobantes",    icon: "🧾" },
    { key: "pendientes",    label: "Pendientes",      icon: "⏳" },
    { key: "notas",         label: "Notas crédito",   icon: "🔄" },
    { key: "configuracion", label: "Configuración",   icon: "⚙️"  },
  ];

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const d = await apiFetch("/api/facturacion?limit=100");
      setData(d);
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  async function handleEmitir(saleId: string, tipo: "boleta" | "factura") {
    setMsg(""); setError("");
    try {
      const r = await apiFetch(`/api/ventas/${saleId}/comprobante`, {
        method: "POST",
        body:   JSON.stringify({ tipo }),
      });
      setMsg(`${tipo === "boleta" ? "Boleta" : "Factura"} emitida: ${r.comprobante?.serie}-${r.comprobante?.numero}`);
      await load();
    } catch (err: any) { setError(err.message); }
  }

  async function handleBaja(saleId: string, motivo: string) {
    setMsg(""); setError("");
    try {
      await apiFetch(`/api/ventas/${saleId}/comprobante`, {
        method: "DELETE",
        body:   JSON.stringify({ motivo }),
      });
      setMsg("Baja solicitada correctamente");
      await load();
    } catch (err: any) { setError(err.message); }
  }

  return (
    <div className="flex h-full bg-gray-50">
      {/* Sub-nav */}
      <div className="w-48 bg-white border-r border-gray-200 flex flex-col py-4 shrink-0">
        <p className="px-4 text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Facturación</p>
        {NAV.map(n => (
          <button key={n.key} onClick={() => setView(n.key)}
            className={`flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium transition-colors ${
              view === n.key ? "bg-orange-50 text-[#F58424] border-r-2 border-[#F58424]" : "text-gray-600 hover:bg-gray-50"
            }`}>
            <span>{n.icon}</span><span>{n.label}</span>
          </button>
        ))}
        <div className="mt-auto px-4 pb-2">
          <div className={`flex items-center gap-1.5 text-xs font-medium ${data?.config?.mode === "nubefact" ? "text-green-700" : "text-blue-600"}`}>
            <span className={`w-2 h-2 rounded-full ${data?.config?.mode === "nubefact" ? "bg-green-500" : "bg-blue-400"}`} />
            {data?.config?.mode ?? "mock"}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">
        {loading && <p className="text-sm text-gray-500">Cargando…</p>}
        {error && <p className="text-sm text-red-600 mb-3">{error}</p>}
        {msg && <p className="text-sm text-green-600 mb-3">{msg}</p>}

        {!loading && (
          <>
            {view === "resumen"       && <ResumenTab data={data} />}
            {view === "comprobantes"  && <ComprobantesTab data={data} onBaja={handleBaja} />}
            {view === "pendientes"    && <PendientesTab data={data} onEmitir={handleEmitir} />}
            {view === "notas"         && <NotasTab data={data} />}
            {view === "configuracion" && <ConfiguracionTab data={data} />}
          </>
        )}
      </div>
    </div>
  );
}
