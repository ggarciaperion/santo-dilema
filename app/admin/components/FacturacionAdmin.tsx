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

// ── Verificación Nubefact (panel inline) ──────────────────────────────────────
function estadoIcon(est: string) {
  if (est === "existe")            return "✓";
  if (est === "no-existe")         return "✗";
  if (est === "error-autenticacion") return "🔑";
  if (est === "sin-numero-ref")    return "—";
  return "⚠";
}
function estadoCls(est: string) {
  if (est === "existe")            return "text-green-700 font-semibold";
  if (est === "no-existe")         return "text-red-600";
  if (est === "error-autenticacion") return "text-amber-600";
  return "text-gray-500";
}
function NubefactVerificacion({ estado, loading, error }: { estado: any; loading: boolean; error: string }) {
  if (loading) return <p className="text-xs text-gray-400 py-2">Consultando Nubefact…</p>;
  if (error)   return <p className="text-xs text-red-600">{error}</p>;
  if (!estado) return null;

  const guards = estado.guards ?? {};
  const bloqueos = [
    !guards.billing_mode?.ok && `BILLING_MODE=${guards.billing_mode?.valor}`,
    !guards.demo_enabled?.ok && "NUBEFACT_DEMO_ENABLED ≠ true",
    !guards.fecha?.ok && `Período DEMO vencido (${guards.fecha?.hoy})`,
    !guards.credenciales?.NUBEFACT_DEMO_URL && "NUBEFACT_DEMO_URL ausente",
    !guards.credenciales?.NUBEFACT_DEMO_TOKEN && "NUBEFACT_DEMO_TOKEN ausente",
    !guards.credenciales?.NUBEFACT_DEMO_SERIE_BOLETA_INICIO && "NUBEFACT_DEMO_SERIE_BOLETA_INICIO ausente",
    !guards.credenciales?.NUBEFACT_DEMO_SERIE_FACTURA_INICIO && "NUBEFACT_DEMO_SERIE_FACTURA_INICIO ausente",
  ].filter(Boolean);

  const nfQ = estado.nubefact_consulta ?? {};
  const redisC = estado.correlativos_redis ?? {};
  const serieInicio = estado.serie_inicio ?? {};

  const redisKeys = Object.entries(redisC).filter(([k]) => k.startsWith("correlativo:"));

  return (
    <div className="space-y-3 mt-3 text-sm">
      {/* Estado de emisión */}
      <div className={`flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold
        ${estado.emision_habilitada ? "bg-green-50 text-green-700 border border-green-200" : "bg-red-50 text-red-700 border border-red-200"}`}>
        <span>{estado.emision_habilitada ? "✓" : "✗"}</span>
        <span>Emisión DEMO {estado.emision_habilitada ? "habilitada" : "bloqueada"}</span>
        <span className="ml-auto font-mono font-normal text-gray-400">{estado.fecha_lima}</span>
      </div>

      {/* Motivos de bloqueo */}
      {bloqueos.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 space-y-0.5">
          <p className="text-xs font-semibold text-amber-800 mb-1">Motivos de bloqueo:</p>
          {bloqueos.map((b, i) => (
            <p key={i} className="text-xs text-amber-700 flex items-start gap-1">
              <span className="shrink-0">•</span> {b}
            </p>
          ))}
        </div>
      )}

      {/* Ambiente + series */}
      <div className="bg-white border border-gray-200 rounded-lg px-3 py-2.5 space-y-1.5">
        <p className="text-xs font-semibold text-gray-600 mb-1">Configuración DEMO</p>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">Modo activo</span>
          <span className="font-mono font-semibold">{guards.billing_mode?.valor ?? "—"}</span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">DEMO_ENABLED</span>
          <span className={guards.demo_enabled?.ok ? "text-green-700 font-semibold" : "text-red-600"}>
            {guards.demo_enabled?.valor ?? "(no config)"}
          </span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">Período DEMO</span>
          <span className={guards.fecha?.ok ? "text-green-700" : "text-red-600"}>
            hasta 31/12/2026 — {guards.fecha?.nota?.split("—")[1]?.trim() ?? ""}
          </span>
        </div>
        {[
          ["Serie boletas",  nfQ.boleta?.serie  ?? "—"],
          ["Serie facturas", nfQ.factura?.serie ?? "—"],
        ].map(([label, val]) => (
          <div key={label} className="flex justify-between text-xs">
            <span className="text-gray-500">{label}</span>
            <span className="font-mono font-semibold">{val}</span>
          </div>
        ))}
      </div>

      {/* Correlativos configurados */}
      <div className="bg-white border border-gray-200 rounded-lg px-3 py-2.5 space-y-1.5">
        <p className="text-xs font-semibold text-gray-600 mb-1">Correlativos</p>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">SERIE_BOLETA_INICIO (último emitido config.)</span>
          <span className={`font-mono ${serieInicio.boleta?.parseable ? "" : "text-amber-600"}`}>
            {serieInicio.boleta?.parseable ? serieInicio.boleta.valor : "(no parseable)"}
          </span>
        </div>
        <div className="flex justify-between text-xs">
          <span className="text-gray-500">SERIE_FACTURA_INICIO</span>
          <span className={`font-mono ${serieInicio.factura?.parseable ? "" : "text-amber-600"}`}>
            {serieInicio.factura?.parseable ? serieInicio.factura.valor : "(no parseable)"}
          </span>
        </div>
        {redisKeys.map(([k, v]) => (
          <div key={k} className="flex justify-between text-xs">
            <span className="text-gray-500 font-mono text-[10px]">{k} (Redis)</span>
            <span className="font-mono font-semibold text-blue-700">{String(v)}</span>
          </div>
        ))}
        {redisC.nota && <p className="text-[10px] text-gray-400 mt-1 italic">{redisC.nota}</p>}
      </div>

      {/* Existencia en Nubefact */}
      {[nfQ.boleta, nfQ.factura].filter(Boolean).map((q: any, idx: number) => (
        <div key={idx} className="bg-white border border-gray-200 rounded-lg px-3 py-2.5 space-y-1.5">
          <p className="text-xs font-semibold text-gray-600 mb-1">Consulta Nubefact — {q.serie}</p>
          {q.error ? (
            <p className="text-xs text-red-600">{q.error}</p>
          ) : (
            <>
              <div className="flex justify-between text-xs">
                <span className="text-gray-500 font-mono">{q.serie}-{q.numero_ref}</span>
                <span className={estadoCls(q.ref_existe_en_nubefact)}>
                  {estadoIcon(q.ref_existe_en_nubefact)} {q.ref_existe_en_nubefact}
                </span>
              </div>
              {q.ref_mas_1_existe !== undefined && (
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500 font-mono">{q.serie}-{q.numero_ref + 1}</span>
                  <span className={estadoCls(q.ref_mas_1_existe)}>
                    {estadoIcon(q.ref_mas_1_existe)} {q.ref_mas_1_existe}
                  </span>
                </div>
              )}
              {q.interpretacion && (
                <p className="text-[10px] text-gray-500 italic mt-1">{q.interpretacion}</p>
              )}
              <div className="flex justify-between text-xs mt-1 pt-1 border-t border-gray-100">
                <span className="text-gray-500">Próximo sugerido</span>
                <span className={`font-mono font-semibold ${q.proximo_sugerido ? "text-blue-700" : "text-amber-600"}`}>
                  {q.proximo_sugerido ? `${q.serie}-${q.proximo_sugerido}` : "Sin sugerencia segura"}
                </span>
              </div>
              {q.nota_proximo && (
                <p className="text-[10px] text-amber-600 italic">{q.nota_proximo}</p>
              )}
            </>
          )}
        </div>
      ))}

      {nfQ.advertencia_ambiente && (
        <p className="text-[10px] text-gray-400 italic bg-gray-50 rounded px-2 py-1.5">
          ⚠ {nfQ.advertencia_ambiente}
        </p>
      )}
    </div>
  );
}

// ── Configuración tab ─────────────────────────────────────────────────────────
function ConfiguracionTab({ data, onVerificar, nfEstado, nfLoading, nfError }: {
  data: any;
  onVerificar: () => void;
  nfEstado: any | null;
  nfLoading: boolean;
  nfError: string;
}) {
  if (!data) return <div className="text-sm text-gray-400 py-8 text-center">Cargando…</div>;
  const cfg       = data.config ?? {};
  const pf        = data.preflight ?? {};
  const tax       = cfg.taxConfig ?? {};
  const last      = data.lastEmitido;
  const mode      = cfg.mode ?? "mock";

  const modeLabel =
    mode === "production" ? "Nubefact Producción (real)" :
    mode === "demo"       ? "NUBEFACT DEMO — sin validez tributaria" :
    "Simulación (mock)";
  const modeDot =
    mode === "production" ? "bg-green-500" :
    mode === "demo"       ? "bg-amber-400" : "bg-blue-400";

  const ENV_VARS = [
    "BILLING_MODE",
    "NUBEFACT_PROD_URL",
    "NUBEFACT_PROD_TOKEN",
    "NUBEFACT_PROD_RUC",
    "NUBEFACT_PROD_RAZON_SOCIAL",
    "NUBEFACT_PROD_SERIE_BOLETA",
    "NUBEFACT_PROD_SERIE_FACTURA",
    "NUBEFACT_DEMO_URL",
    "NUBEFACT_DEMO_TOKEN",
    "NUBEFACT_DEMO_RUC",
    "NUBEFACT_DEMO_SERIE_BOLETA",
    "NUBEFACT_DEMO_SERIE_FACTURA",
  ];

  return (
    <div className="space-y-5 max-w-2xl">

      {/* Verificar conexión Nubefact */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-gray-700">Conexión y correlativos Nubefact</h3>
            <p className="text-xs text-gray-400 mt-0.5">Consulta de solo lectura — no emite comprobantes ni incrementa correlativos</p>
          </div>
          <button
            onClick={onVerificar}
            disabled={nfLoading}
            className="shrink-0 flex items-center gap-1.5 bg-gray-900 text-white text-xs font-semibold px-3 py-2 rounded-lg hover:bg-gray-800 transition-colors disabled:opacity-50"
          >
            {nfLoading ? "Verificando…" : "Verificar conexión y correlativos"}
          </button>
        </div>
        <NubefactVerificacion estado={nfEstado} loading={nfLoading} error={nfError} />
      </div>

      {/* Modo actual */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
        <h3 className="text-sm font-semibold text-gray-700">Modo actual</h3>
        <div className="flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-full ${modeDot}`} />
          <span className="text-sm font-semibold capitalize">{modeLabel}</span>
        </div>
        {mode === "mock" && (
          <p className="text-xs text-gray-400 mt-1">
            Los comprobantes son simulaciones sin validez tributaria. Para conectar con Nubefact, cambiar BILLING_MODE a <code>demo</code> o <code>production</code>.
          </p>
        )}
        {mode === "demo" && (
          <p className="text-xs text-amber-700 mt-1">
            Integración real con Nubefact DEMO. Los comprobantes se registran en Nubefact pero NO tienen validez ante SUNAT.
          </p>
        )}
        {mode === "production" && (
          <p className="text-xs text-green-700 font-medium mt-1">
            Emisión fiscal real. Comprobantes válidos ante SUNAT.
          </p>
        )}
      </div>

      {/* Estado emisor */}
      {(pf.ruc || pf.razonSocial) && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-semibold text-gray-700">Emisor configurado</h3>
          <div className="text-sm space-y-1">
            {pf.ruc && <div className="flex justify-between"><span className="text-gray-500">RUC</span><span className="font-mono font-semibold">{pf.ruc}</span></div>}
            {pf.razonSocial && <div className="flex justify-between"><span className="text-gray-500">Razón social</span><span className="font-semibold">{pf.razonSocial}</span></div>}
            {pf.serieBoleta  && <div className="flex justify-between"><span className="text-gray-500">Serie boletas</span><span className="font-mono">{pf.serieBoleta}</span></div>}
            {pf.serieFactura && <div className="flex justify-between"><span className="text-gray-500">Serie facturas</span><span className="font-mono">{pf.serieFactura}</span></div>}
          </div>
        </div>
      )}

      {/* Verificación previa a activación */}
      {pf.checks && pf.checks.length > 0 && (
        <div className={`bg-white border rounded-xl p-4 space-y-3 ${pf.allOk ? "border-green-200" : "border-amber-300"}`}>
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-gray-700">Requisitos para activar producción</h3>
            <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${pf.allOk ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>
              {pf.allOk ? "Listo para activar" : "Faltan requisitos"}
            </span>
          </div>
          <div className="space-y-2">
            {pf.checks.map((c: any) => (
              <div key={c.key} className="flex items-start gap-2 text-sm">
                <span className={`mt-0.5 shrink-0 ${c.ok ? "text-green-500" : "text-amber-500"}`}>{c.ok ? "✓" : "○"}</span>
                <div>
                  <span className={`font-mono text-xs font-semibold ${c.ok ? "text-gray-700" : "text-amber-700"}`}>{c.label}</span>
                  <span className="text-gray-400 ml-2 text-xs">{c.detail}</span>
                </div>
              </div>
            ))}
          </div>
          {!pf.allOk && (
            <p className="text-xs text-amber-700 bg-amber-50 rounded-lg p-2 mt-1">
              La emisión real permanece bloqueada hasta que todos los requisitos estén satisfechos.
              Configurar las variables en Vercel → Settings → Environment Variables y redesplegar.
            </p>
          )}
        </div>
      )}

      {/* Configuración tributaria vigente */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-semibold text-gray-700">Configuración tributaria vigente</h3>
        {tax.regimen ? (
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-500">Régimen</span>
              <span className="font-medium">{tax.regimen}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Tasa total (IGV+IPM)</span>
              <span className={`font-semibold ${tax.tasaIgv !== null ? "text-gray-900" : "text-amber-600"}`}>
                {tax.tasaIgv !== null ? `${(tax.tasaIgv * 100).toFixed(1)}%` : "Pendiente confirmar"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Vigencia</span>
              <span className="font-medium">{tax.desde} → {tax.hasta ?? "vigente"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Confirmado por contador</span>
              <span className={`font-semibold ${tax.confirmed ? "text-green-600" : "text-amber-600"}`}>
                {tax.confirmed ? "Sí" : "No — emisión real bloqueada"}
              </span>
            </div>
            {tax.nota && <p className="text-xs text-gray-400 italic bg-gray-50 rounded-lg p-2">{tax.nota}</p>}
          </div>
        ) : (
          <p className="text-sm text-gray-400">Sin configuración tributaria disponible</p>
        )}
      </div>

      {/* Períodos futuros */}
      {pf.taxPeriods && pf.taxPeriods.length > 1 && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-semibold text-gray-700">Períodos configurados</h3>
          <div className="space-y-1.5">
            {pf.taxPeriods.map((p: any, i: number) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span className={`w-1.5 h-1.5 rounded-full ${p.confirmed ? "bg-green-400" : "bg-gray-300"}`} />
                <span className="font-mono text-gray-500">{p.desde} → {p.hasta ?? "…"}</span>
                <span className="text-gray-600">{p.tasaIgv !== null ? `${(p.tasaIgv*100).toFixed(1)}%` : "sin tasa"}</span>
                <span className={p.confirmed ? "text-green-600 font-semibold" : "text-gray-400"}>
                  {p.confirmed ? "confirmado" : "pendiente"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Último comprobante emitido */}
      {last && (
        <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-1">
          <h3 className="text-sm font-semibold text-gray-700">Último comprobante emitido</h3>
          <div className="text-sm space-y-1">
            <div className="flex justify-between">
              <span className="text-gray-500">Número</span>
              <span className="font-mono font-semibold">{last.serie}-{String(last.numero).padStart(8,"0")}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Tipo / Estado</span>
              <span className="capitalize">{last.tipo} · <Badge estado={last.estado} /></span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Monto</span>
              <span className="font-semibold">{fmt(last.montoTotal ?? 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-gray-500">Fecha</span>
              <span>{last.createdAt?.slice(0,10)}</span>
            </div>
          </div>
        </div>
      )}

      {/* Variables de entorno requeridas */}
      <div className="bg-gray-50 border border-gray-200 rounded-xl p-4">
        <h3 className="text-sm font-semibold text-gray-700 mb-2">Variables de entorno requeridas</h3>
        <p className="text-xs text-gray-500 mb-2">Configurar en Vercel → Settings → Environment Variables → Production</p>
        <div className="flex flex-wrap gap-1.5">
          {ENV_VARS.map(v => (
            <code key={v} className="text-xs bg-white border border-gray-200 rounded px-2 py-0.5 font-mono text-gray-600">{v}</code>
          ))}
        </div>
        <p className="text-xs text-gray-400 mt-2">Los valores son secretos — nunca aparecen en el cliente ni en logs.</p>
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
  const [nfEstado, setNfEstado] = useState<any>(null);
  const [nfLoading, setNfLoading] = useState(false);
  const [nfError, setNfError] = useState("");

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

  async function handleVerificarNubefact() {
    setNfLoading(true); setNfError(""); setNfEstado(null);
    try {
      const d = await apiFetch("/api/admin/nubefact-demo-estado");
      setNfEstado(d);
    } catch (err: any) { setNfError(err.message); }
    finally { setNfLoading(false); }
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
          <div className={`flex items-center gap-1.5 text-xs font-medium ${data?.config?.mode === "production" ? "text-green-700" : data?.config?.mode === "demo" ? "text-amber-600" : "text-blue-600"}`}>
            <span className={`w-2 h-2 rounded-full ${data?.config?.mode === "production" ? "bg-green-500" : data?.config?.mode === "demo" ? "bg-amber-400" : "bg-blue-400"}`} />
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
            {view === "configuracion" && (
              <ConfiguracionTab
                data={data}
                onVerificar={handleVerificarNubefact}
                nfEstado={nfEstado}
                nfLoading={nfLoading}
                nfError={nfError}
              />
            )}
          </>
        )}
      </div>
    </div>
  );
}
