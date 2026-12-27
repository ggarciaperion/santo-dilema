"use client";
// CajaAdmin — Fase 3: Apertura, Cierre, Movimientos, Conciliación, Resumen
// Minimal style: white/gray, #F58424 accents only for primary actions.

import { useState, useEffect, useCallback } from "react";

// ── Types ────────────────────────────────────────────────────────────────────
type CajaEstado = "abierta" | "cerrada";
type MovimientoCajaTipo =
  | "aporte_propietario" | "retiro_propietario"
  | "ingreso_extraordinario" | "salida_extraordinaria"
  | "transferencia_interna" | "ajuste" | "deposito_banco";

const MEDIOS_CAJA = ["efectivo", "yape", "plin", "transferencia", "tarjeta", "otros"] as const;
type MedioCaja = typeof MEDIOS_CAJA[number];

const TIPO_LABELS: Record<MovimientoCajaTipo, string> = {
  aporte_propietario:     "Aporte propietario",
  retiro_propietario:     "Retiro propietario",
  ingreso_extraordinario: "Ingreso extraordinario",
  salida_extraordinaria:  "Salida extraordinaria",
  transferencia_interna:  "Transferencia interna",
  ajuste:                 "Ajuste",
  deposito_banco:         "Depósito a banco",
};

// ── Helpers ──────────────────────────────────────────────────────────────────
function limaDateNow(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
}
function fmt(n: number) { return `S/ ${n.toFixed(2)}`; }
function idKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

// ── API helpers ───────────────────────────────────────────────────────────────
async function apiFetch(url: string, opts?: RequestInit) {
  const token = typeof window !== "undefined" ? localStorage.getItem("admin_token_v2") : null;
  const res = await fetch(url, {
    ...opts,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(opts?.headers ?? {}) },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? `HTTP ${res.status}`);
  }
  return res.json();
}

// ── Sub-components ────────────────────────────────────────────────────────────

function Badge({ estado }: { estado: string }) {
  const color =
    estado === "abierta"      ? "bg-green-100 text-green-800" :
    estado === "cerrada"      ? "bg-gray-100 text-gray-700" :
    estado === "conciliado"   ? "bg-blue-100 text-blue-800" :
    estado === "discrepancia" ? "bg-red-100 text-red-700" :
    "bg-yellow-100 text-yellow-800";
  return <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${color}`}>{estado}</span>;
}

// ── APERTURA FORM ─────────────────────────────────────────────────────────────
function AperturaForm({ onCreated }: { onCreated: () => void }) {
  const [fondoInicial, setFondoInicial] = useState("0");
  const [observaciones, setObservaciones] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      await apiFetch("/api/caja", {
        method: "POST",
        body: JSON.stringify({
          fondoInicial:   parseFloat(fondoInicial) || 0,
          observaciones,
          idempotencyKey: idKey("aper"),
          fechaComercial: limaDateNow(),
        }),
      });
      onCreated();
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-sm">
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Fondo inicial (efectivo S/)</label>
        <input
          type="number" min="0" step="0.01" value={fondoInicial}
          onChange={e => setFondoInicial(e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]"
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones (opcional)</label>
        <textarea
          value={observaciones} onChange={e => setObservaciones(e.target.value)} rows={2}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]"
        />
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button
        type="submit" disabled={loading}
        className="w-full bg-[#F58424] text-white py-2 rounded-lg text-sm font-semibold hover:bg-orange-600 disabled:opacity-50"
      >
        {loading ? "Abriendo…" : "Abrir caja"}
      </button>
    </form>
  );
}

// ── CIERRE FORM ───────────────────────────────────────────────────────────────
// comprasPagadas and gastosPagados are computed server-side from real payment
// records. The cashier only enters efectivoContado (physical cash count).
function CierreForm({ caja, onClosed }: { caja: any; onClosed: () => void }) {
  const [efectivoContado, setEfectivoContado] = useState("0");
  const [justificacion, setJustificacion] = useState("");
  const [observaciones, setObservaciones] = useState("");
  const [preview, setPreview] = useState<any>(null);
  const [billingResumen, setBillingResumen] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // P1.1: process-pending state
  const [procesando, setProcesando] = useState(false);
  const [procesadoResult, setProcesadoResult] = useState<any>(null);

  // Load computed preview from backend (uses real payment records) + billing reconciliation
  async function handlePreview() {
    setError(""); setLoading(true);
    try {
      const [data, billing] = await Promise.all([
        apiFetch(`/api/caja/resumen?fecha=${caja.fechaComercial}&cajaId=${caja.id}`),
        apiFetch(`/api/caja/${caja.id}/comprobantes`).catch(() => null),
      ]);
      setPreview(data);
      if (billing) setBillingResumen(billing.resumen);
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  }

  // P1.1: Process pending comprobantes
  async function handleProcesarPendientes() {
    setProcesando(true);
    setProcesadoResult(null);
    try {
      const result = await apiFetch(`/api/caja/${caja.id}/comprobantes`, { method: "POST" });
      setProcesadoResult(result);
      // Refresh billing summary after processing
      const billing = await apiFetch(`/api/caja/${caja.id}/comprobantes`).catch(() => null);
      if (billing) setBillingResumen(billing.resumen);
    } catch (err: any) {
      setProcesadoResult({ error: err.message });
    } finally {
      setProcesando(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      await apiFetch(`/api/caja/${caja.id}/cierre`, {
        method: "POST",
        body: JSON.stringify({
          efectivoContado:         parseFloat(efectivoContado) || 0,
          justificacionDiferencia: justificacion || undefined,
          observaciones,
        }),
      });
      onClosed();
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  }

  const contado  = parseFloat(efectivoContado) || 0;
  const esperado = preview?.dinero?.efectivoEsperado ?? caja.fondoInicial;
  const diff     = +(contado - esperado).toFixed(2);

  return (
    <form onSubmit={handleSubmit} className="space-y-4 max-w-md">
      {/* Summary card — read-only, computed from real data */}
      <div className="bg-gray-50 rounded-xl p-4 space-y-1 text-sm">
        <div className="flex justify-between"><span className="text-gray-500">Caja</span><span className="font-mono font-semibold">{caja.id}</span></div>
        <div className="flex justify-between"><span className="text-gray-500">Fondo inicial</span><span className="font-semibold">{fmt(caja.fondoInicial)}</span></div>
        {preview && <>
          <div className="flex justify-between"><span className="text-gray-500">Ventas brutas</span><span>{fmt(preview.ventas?.brutas ?? 0)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Cobrado efectivo</span><span>{fmt(preview.dinero?.efectivoCobrado ?? 0)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Pagado compras (ef.)</span><span className="text-red-600">−{fmt(preview.dinero?.efectivoPagadoCompras ?? 0)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Pagado gastos (ef.)</span><span className="text-red-600">−{fmt(preview.dinero?.efectivoPagadoGastos ?? 0)}</span></div>
          <div className="flex justify-between"><span className="text-gray-500">Retiros</span><span className="text-red-600">−{fmt(preview.dinero?.efectivoRetiros ?? 0)}</span></div>
          {preview.dinero?.efectivoAportes > 0 && (
            <div className="flex justify-between"><span className="text-gray-500">Aportes</span><span className="text-green-600">+{fmt(preview.dinero.efectivoAportes)}</span></div>
          )}
          <div className="flex justify-between font-semibold border-t border-gray-200 pt-1 mt-1">
            <span>Efectivo esperado</span><span>{fmt(preview.dinero?.efectivoEsperado ?? 0)}</span>
          </div>
          <p className="text-xs text-gray-400 italic">Calculado automáticamente de pagos registrados</p>
        </>}
      </div>

      <button type="button" onClick={handlePreview} disabled={loading}
        className="text-sm text-[#F58424] underline hover:no-underline"
      >
        {loading ? "Calculando…" : "Calcular efectivo esperado"}
      </button>

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Efectivo contado (S/)</label>
        <input type="number" min="0" step="0.01" value={efectivoContado} onChange={e => setEfectivoContado(e.target.value)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
      </div>

      {/* Diferencia live */}
      {preview && (
        <div className={`flex justify-between items-center px-4 py-2 rounded-lg text-sm font-semibold ${
          diff === 0 ? "bg-green-50 text-green-800" : diff > 0 ? "bg-blue-50 text-blue-800" : "bg-red-50 text-red-800"
        }`}>
          <span>Diferencia</span>
          <span>{diff >= 0 ? "+" : ""}{fmt(diff)}</span>
        </div>
      )}

      {diff !== 0 && preview && (
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Justificación de diferencia <span className="text-red-500">*</span></label>
          <textarea value={justificacion} onChange={e => setJustificacion(e.target.value)} rows={2}
            placeholder="Explica la diferencia encontrada"
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
        </div>
      )}

      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1">Observaciones (opcional)</label>
        <textarea value={observaciones} onChange={e => setObservaciones(e.target.value)} rows={2}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
      </div>

      {/* Comprobantes del día — reconciliación real */}
      {billingResumen ? (
        <div className={`border rounded-xl px-4 py-3 space-y-1.5 ${
          billingResumen.incidencias > 0
            ? "bg-red-50 border-red-200"
            : billingResumen.comprobantesPendientes > 0
              ? "bg-amber-50 border-amber-200"
              : "bg-green-50 border-green-200"
        }`}>
          <p className="text-xs font-black uppercase tracking-wide text-gray-700">🧾 Comprobantes del día</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs">
            <span className="text-gray-500">Operaciones</span>
            <span className="font-semibold">{billingResumen.totalOperaciones}</span>
            <span className="text-gray-500">Emitidos</span>
            <span className="font-semibold text-green-700">{billingResumen.comprobantesEmitidos}</span>
            <span className="text-gray-500">Pendientes</span>
            <span className={`font-semibold ${billingResumen.comprobantesPendientes > 0 ? "text-amber-700" : "text-green-700"}`}>
              {billingResumen.comprobantesPendientes}
            </span>
            {billingResumen.incidencias > 0 && (
              <>
                <span className="text-gray-500">Incidencias</span>
                <span className="font-semibold text-red-700">{billingResumen.incidencias}</span>
              </>
            )}
          </div>
          <p className="text-[9px] text-gray-400 italic">Simulación — sin validez tributaria</p>

          {/* P1.1: Procesar pendientes button */}
          {billingResumen.comprobantesPendientes > 0 && (
            <div className="pt-1">
              <button
                type="button"
                onClick={handleProcesarPendientes}
                disabled={procesando}
                className="w-full text-xs font-semibold py-1.5 px-3 rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 disabled:opacity-50 border border-amber-300"
              >
                {procesando
                  ? "⏳ Procesando…"
                  : `🧾 Procesar ${billingResumen.comprobantesPendientes} comprobante${billingResumen.comprobantesPendientes > 1 ? "s" : ""} pendiente${billingResumen.comprobantesPendientes > 1 ? "s" : ""}`}
              </button>
            </div>
          )}

          {/* Processing result */}
          {procesadoResult && !procesadoResult.error && (
            <div className="mt-1 text-xs space-y-0.5 bg-white rounded-lg p-2 border border-gray-200">
              <p className="font-semibold text-gray-700">Resultado del procesamiento:</p>
              <div className="grid grid-cols-2 gap-x-3">
                <span className="text-gray-500">Emitidos</span>
                <span className="font-semibold text-green-700">{procesadoResult.resumen?.emitidos ?? 0}</span>
                <span className="text-gray-500">Ya emitidos</span>
                <span className="font-semibold text-gray-600">{procesadoResult.resumen?.yaEmitidos ?? 0}</span>
                <span className="text-gray-500">Omitidos</span>
                <span className="font-semibold text-amber-700">{procesadoResult.resumen?.omitidos ?? 0}</span>
                {(procesadoResult.resumen?.errores ?? 0) > 0 && <>
                  <span className="text-gray-500">Errores</span>
                  <span className="font-semibold text-red-700">{procesadoResult.resumen.errores}</span>
                </>}
              </div>
            </div>
          )}
          {procesadoResult?.error && (
            <p className="text-xs text-red-600 mt-1">Error: {procesadoResult.error}</p>
          )}
        </div>
      ) : (
        <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-3">
          <p className="text-xs text-gray-500">🧾 Calculando comprobantes... (incluido en "Calcular efectivo esperado")</p>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <button type="submit" disabled={loading}
        className="w-full bg-gray-900 text-white py-2 rounded-lg text-sm font-semibold hover:bg-gray-800 disabled:opacity-50"
      >
        {loading ? "Cerrando…" : "Cerrar caja"}
      </button>
    </form>
  );
}

// ── MOVIMIENTO FORM ───────────────────────────────────────────────────────────
function MovimientoForm({ cajaId, onCreated }: { cajaId: string; onCreated: () => void }) {
  const [tipo, setTipo]       = useState<MovimientoCajaTipo>("aporte_propietario");
  const [importe, setImporte] = useState("0");
  const [motivo, setMotivo]   = useState("");
  const [medioOrigen, setMedioOrigen]   = useState<MedioCaja>("efectivo");
  const [medioDestino, setMedioDestino] = useState<MedioCaja>("yape");
  const [referencia, setReferencia]     = useState("");
  const [loading, setLoading]           = useState(false);
  const [error, setError]               = useState("");
  const [success, setSuccess]           = useState("");

  const needsMedioOrigen  = ["retiro_propietario", "salida_extraordinaria", "deposito_banco", "transferencia_interna"].includes(tipo);
  const needsMedioDestino = ["aporte_propietario", "ingreso_extraordinario", "transferencia_interna"].includes(tipo);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(""); setSuccess(""); setLoading(true);
    try {
      await apiFetch(`/api/caja/${cajaId}/movimientos`, {
        method: "POST",
        body: JSON.stringify({
          tipo, importe: parseFloat(importe) || 0, motivo,
          medioOrigen:    needsMedioOrigen  ? medioOrigen  : undefined,
          medioDestino:   needsMedioDestino ? medioDestino : undefined,
          referencia:     referencia || undefined,
          idempotencyKey: idKey("mov"),
        }),
      });
      setSuccess("Movimiento registrado");
      setImporte("0"); setMotivo(""); setReferencia("");
      onCreated();
      setTimeout(() => setSuccess(""), 2500);
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-3 max-w-md">
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Tipo</label>
        <select value={tipo} onChange={e => setTipo(e.target.value as MovimientoCajaTipo)}
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]">
          {Object.entries(TIPO_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Importe S/</label>
          <input type="number" min="0.01" step="0.01" value={importe} onChange={e => setImporte(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Referencia (opcional)</label>
          <input type="text" value={referencia} onChange={e => setReferencia(e.target.value)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
        </div>
      </div>
      {needsMedioOrigen && (
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Medio origen</label>
          <select value={medioOrigen} onChange={e => setMedioOrigen(e.target.value as MedioCaja)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]">
            {MEDIOS_CAJA.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      )}
      {needsMedioDestino && (
        <div>
          <label className="block text-xs font-medium text-gray-600 mb-1">Medio destino</label>
          <select value={medioDestino} onChange={e => setMedioDestino(e.target.value as MedioCaja)}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]">
            {MEDIOS_CAJA.map(m => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      )}
      <div>
        <label className="block text-xs font-medium text-gray-600 mb-1">Motivo <span className="text-red-500">*</span></label>
        <input type="text" value={motivo} onChange={e => setMotivo(e.target.value)} required
          placeholder="Descripción del movimiento"
          className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
      </div>
      {error   && <p className="text-sm text-red-600">{error}</p>}
      {success && <p className="text-sm text-green-600">{success}</p>}
      <button type="submit" disabled={loading}
        className="w-full bg-[#F58424] text-white py-2 rounded-lg text-sm font-semibold hover:bg-orange-600 disabled:opacity-50">
        {loading ? "Registrando…" : "Registrar movimiento"}
      </button>
    </form>
  );
}

// ── CONCILIACIÓN LIST ─────────────────────────────────────────────────────────
function ConciliacionList({ cajaId }: { cajaId: string }) {
  const [items, setItems]           = useState<any[]>([]);
  const [loading, setLoading]       = useState(false);
  const [verifying, setVerifying]   = useState<string | null>(null);
  const [amounts, setAmounts]       = useState<Record<string, string>>({});
  const [notas, setNotas]           = useState<Record<string, string>>({});
  const [error, setError]           = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch(`/api/conciliacion?cajaId=${cajaId}`);
      setItems(data.conciliaciones ?? []);
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  }, [cajaId]);

  useEffect(() => { load(); }, [load]);

  async function handleVerify(id: string) {
    setError("");
    const val = parseFloat(amounts[id] ?? "0");
    if (isNaN(val) || val < 0) { setError("Importe inválido"); return; }
    setVerifying(id);
    try {
      await apiFetch("/api/conciliacion", {
        method: "POST",
        body: JSON.stringify({ id, importeVerificado: val, notas: notas[id] }),
      });
      await load();
    } catch (err: any) { setError(err.message); }
    finally { setVerifying(null); }
  }

  if (loading) return <p className="text-sm text-gray-500">Cargando conciliaciones…</p>;
  if (items.length === 0) return <p className="text-sm text-gray-400">No hay conciliaciones para esta caja.</p>;

  return (
    <div className="space-y-3">
      {error && <p className="text-sm text-red-600">{error}</p>}
      {items.map(item => (
        <div key={item.id} className="border border-gray-200 rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-sm capitalize">{item.medio}</span>
            <Badge estado={item.estado} />
          </div>
          <div className="text-sm text-gray-600 flex gap-4">
            <span>Esperado: <strong>{fmt(item.importeEsperado)}</strong></span>
            {item.importeVerificado != null && (
              <span>Verificado: <strong>{fmt(item.importeVerificado)}</strong></span>
            )}
            {item.diferencia != null && item.diferencia !== 0 && (
              <span className="text-red-600">Diferencia: <strong>{fmt(item.diferencia)}</strong></span>
            )}
          </div>
          {item.estado === "pendiente" && (
            <div className="flex gap-2 items-end pt-1">
              <div className="flex-1">
                <label className="block text-xs text-gray-500 mb-0.5">Importe verificado S/</label>
                <input type="number" min="0" step="0.01"
                  value={amounts[item.id] ?? item.importeEsperado.toString()}
                  onChange={e => setAmounts(a => ({ ...a, [item.id]: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
              </div>
              <div className="flex-1">
                <label className="block text-xs text-gray-500 mb-0.5">Notas</label>
                <input type="text"
                  value={notas[item.id] ?? ""}
                  onChange={e => setNotas(n => ({ ...n, [item.id]: e.target.value }))}
                  className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
              </div>
              <button
                onClick={() => handleVerify(item.id)}
                disabled={verifying === item.id}
                className="px-3 py-1.5 bg-[#F58424] text-white rounded-lg text-sm font-semibold hover:bg-orange-600 disabled:opacity-50 whitespace-nowrap"
              >
                {verifying === item.id ? "…" : "Verificar"}
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

// ── RESUMEN DASHBOARD ─────────────────────────────────────────────────────────
function ResumenDashboard({ fecha }: { fecha: string }) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");

  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const d = await apiFetch(`/api/caja/resumen?fecha=${fecha}`);
      setData(d);
    } catch (err: any) { setError(err.message); }
    finally { setLoading(false); }
  }, [fecha]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <div className="text-sm text-gray-500 py-8 text-center">Cargando resumen…</div>;
  if (error)   return <div className="text-sm text-red-600 py-4">{error}</div>;
  if (!data)   return null;

  const { ventas, dinero, rentabilidad, alertas } = data;

  return (
    <div className="space-y-5">
      {/* Alertas */}
      {alertas?.length > 0 && (
        <div className="space-y-1.5">
          {alertas.map((a: any, i: number) => (
            <div key={i} className={`flex gap-2 items-center px-3 py-2 rounded-lg text-sm ${
              a.nivel === "error" ? "bg-red-50 text-red-800 border border-red-200" :
              a.nivel === "warning" ? "bg-yellow-50 text-yellow-800 border border-yellow-200" :
              "bg-blue-50 text-blue-800 border border-blue-200"
            }`}>
              <span>{a.nivel === "error" ? "⚠️" : "ℹ️"}</span>
              <span>{a.mensaje}</span>
            </div>
          ))}
        </div>
      )}

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[
          { label: "Ventas netas",    value: fmt(ventas?.netas ?? ventas?.brutas ?? 0),    sub: `${ventas?.transacciones ?? 0} transacciones` },
          { label: "Ticket promedio", value: fmt(ventas?.ticketPromedio ?? 0),              sub: "por venta" },
          { label: "Margen bruto",    value: fmt(rentabilidad?.margenBruto ?? 0),          sub: `${rentabilidad?.margenPorcentaje ?? 0}% del total` },
          { label: "Efectivo esperado", value: fmt(dinero?.efectivoEsperado ?? 0),         sub: `fondo: ${fmt(dinero?.fondoInicial ?? 0)}` },
        ].map(card => (
          <div key={card.label} className="bg-white border border-gray-200 rounded-xl p-4">
            <p className="text-xs text-gray-500 mb-1">{card.label}</p>
            <p className="text-xl font-bold text-gray-900">{card.value}</p>
            <p className="text-xs text-gray-400 mt-0.5">{card.sub}</p>
          </div>
        ))}
      </div>

      {/* Por medio */}
      <div className="bg-white border border-gray-200 rounded-xl p-4">
        <h4 className="text-sm font-semibold text-gray-700 mb-3">Cobrado por medio de pago</h4>
        <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
          {Object.entries(ventas?.cobradoNetoPorMedio ?? ventas?.cobradoPorMedio ?? {}).filter(([, v]) => Number(v) > 0).map(([medio, val]) => (
            <div key={medio} className="flex justify-between items-center bg-gray-50 rounded-lg px-3 py-2">
              <span className="text-sm capitalize text-gray-600">{medio}</span>
              <span className="text-sm font-semibold text-gray-900">{fmt(Number(val))}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Top productos */}
      {rentabilidad?.topProductos?.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <h4 className="text-sm font-semibold text-gray-700 mb-3">Top productos</h4>
          <div className="space-y-1.5">
            {rentabilidad.topProductos.slice(0, 5).map((p: any) => (
              <div key={p.pid} className="flex justify-between items-center text-sm">
                <span className="text-gray-700 truncate max-w-[180px]">{p.nombre}</span>
                <div className="flex gap-3 text-right">
                  <span className="text-gray-500 w-16">{fmt(p.ventas)}</span>
                  <span className="text-green-700 w-20 font-medium">{fmt(p.margen)} mg</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Movimientos dinero */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Cobros totales</p>
          <p className="text-lg font-bold text-green-700">{fmt(ventas?.totalCobrado ?? 0)}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Cobros netos</p>
          <p className="text-lg font-bold text-green-700">{fmt(ventas?.cobradoNeto ?? 0)}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Compras pagadas</p>
          <p className="text-lg font-bold text-red-700">{fmt(dinero?.comprasPagadasHoy ?? 0)}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <p className="text-xs text-gray-500 mb-1">Gastos pagados</p>
          <p className="text-lg font-bold text-red-700">{fmt(dinero?.gastosPagadosHoy ?? 0)}</p>
        </div>
      </div>
      {data.flujos && (
        <div className="bg-white border border-gray-200 rounded-xl p-4">
          <h4 className="text-sm font-semibold text-gray-700 mb-3">Flujo del día</h4>
          <div className="grid grid-cols-3 gap-3 text-sm">
            <div><p className="text-xs text-gray-500">Flujo operativo</p><p className="font-bold">{fmt(data.flujos.flujoOperativo)}</p></div>
            <div><p className="text-xs text-gray-500">Variación neta</p><p className="font-bold">{fmt(data.flujos.variacionNeta)}</p></div>
            <div><p className="text-xs text-gray-500">Saldo consolidado</p><p className="font-bold text-[#F58424]">{fmt(data.flujos.saldoConsolidado)}</p></div>
          </div>
        </div>
      )}

      <button onClick={load} className="text-xs text-gray-400 hover:text-gray-600 underline">Actualizar</button>
    </div>
  );
}

// ── MOVIMIENTOS LIST ──────────────────────────────────────────────────────────
function MovimientosList({ cajaId, refresh }: { cajaId: string; refresh: number }) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiFetch(`/api/caja/${cajaId}/movimientos`)
      .then(d => setItems(d.movimientos ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [cajaId, refresh]);

  if (loading) return <p className="text-sm text-gray-500">Cargando…</p>;
  if (items.length === 0) return <p className="text-sm text-gray-400">Sin movimientos en esta caja.</p>;

  return (
    <div className="space-y-2">
      {items.map(m => (
        <div key={m.id} className="flex items-start justify-between border border-gray-100 rounded-xl px-4 py-3 text-sm">
          <div>
            <p className="font-medium text-gray-800">{TIPO_LABELS[m.tipo as MovimientoCajaTipo] ?? m.tipo}</p>
            <p className="text-xs text-gray-500 mt-0.5">{m.motivo}</p>
            {m.medioOrigen && <p className="text-xs text-gray-400">{m.medioOrigen}{m.medioDestino ? ` → ${m.medioDestino}` : ""}</p>}
          </div>
          <span className="font-semibold text-gray-900 whitespace-nowrap ml-4">{fmt(m.importe)}</span>
        </div>
      ))}
    </div>
  );
}

// ── CAJA LIST ─────────────────────────────────────────────────────────────────
function CajaList({ refresh, onSelect }: { refresh: number; onSelect: (caja: any) => void }) {
  const [cajas, setCajas] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiFetch("/api/caja?limit=20")
      .then(d => setCajas(d.cajas ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [refresh]);

  if (loading) return <p className="text-sm text-gray-500">Cargando cajas…</p>;
  if (cajas.length === 0) return <p className="text-sm text-gray-400">No hay cajas registradas.</p>;

  return (
    <div className="space-y-2">
      {cajas.map(c => (
        <button key={c.id} onClick={() => onSelect(c)}
          className="w-full text-left border border-gray-200 rounded-xl px-4 py-3 hover:border-[#F58424] hover:bg-orange-50 transition-colors">
          <div className="flex justify-between items-start">
            <div>
              <p className="font-semibold text-sm text-gray-900 font-mono">{c.id}</p>
              <p className="text-xs text-gray-500 mt-0.5">Responsable: {c.responsableApertura}</p>
            </div>
            <div className="text-right space-y-1">
              <Badge estado={c.estado} />
              <p className="text-xs text-gray-500">{fmt(c.fondoInicial)}</p>
            </div>
          </div>
          {c.cierre && (
            <div className="mt-2 pt-2 border-t border-gray-100 flex gap-4 text-xs text-gray-500">
              <span>Ventas: {fmt(c.cierre.totalVentas ?? 0)}</span>
              <span className={Math.abs(c.cierre.diferencia ?? 0) > 0 ? "text-red-600 font-medium" : "text-green-700"}>
                Diferencia: {fmt(c.cierre.diferencia ?? 0)}
              </span>
            </div>
          )}
        </button>
      ))}
    </div>
  );
}

// ── MAIN COMPONENT ────────────────────────────────────────────────────────────
export default function CajaAdmin() {
  type View = "resumen" | "apertura" | "movimientos" | "conciliacion" | "historial";
  const [view, setView]           = useState<View>("resumen");
  const [cajaAbierta, setCajaAbierta] = useState<any>(null);
  const [selectedCaja, setSelectedCaja] = useState<any>(null);
  const [refresh, setRefresh]     = useState(0);
  const [loading, setLoading]     = useState(false);
  const [fechaResumen, setFechaResumen] = useState(limaDateNow());
  const [movRefresh, setMovRefresh] = useState(0);

  const loadCajaAbierta = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiFetch("/api/caja?estado=abierta&limit=1");
      setCajaAbierta(data.cajas?.[0] ?? null);
    } catch { setCajaAbierta(null); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { loadCajaAbierta(); }, [loadCajaAbierta, refresh]);

  function onRefresh() { setRefresh(r => r + 1); }

  const NAV: { key: View; label: string; icon: string }[] = [
    { key: "resumen",       label: "Resumen",        icon: "📊" },
    { key: "apertura",      label: cajaAbierta ? "Caja abierta" : "Apertura", icon: "🔓" },
    { key: "movimientos",   label: "Movimientos",    icon: "💸" },
    { key: "conciliacion",  label: "Conciliación",   icon: "✅" },
    { key: "historial",     label: "Historial",      icon: "📋" },
  ];

  return (
    <div className="flex h-full bg-gray-50">
      {/* Sub-nav */}
      <div className="w-44 bg-white border-r border-gray-200 flex flex-col py-4 shrink-0">
        <p className="px-4 text-xs font-bold uppercase tracking-widest text-gray-400 mb-2">Caja</p>
        {NAV.map(n => (
          <button key={n.key} onClick={() => setView(n.key)}
            className={`flex items-center gap-2.5 px-4 py-2.5 text-sm font-medium transition-colors ${
              view === n.key ? "bg-orange-50 text-[#F58424] border-r-2 border-[#F58424]" : "text-gray-600 hover:bg-gray-50"
            }`}>
            <span>{n.icon}</span><span>{n.label}</span>
          </button>
        ))}
        {/* Status indicator */}
        <div className="mt-auto px-4 pb-2">
          <div className={`flex items-center gap-1.5 text-xs font-medium ${cajaAbierta ? "text-green-700" : "text-gray-400"}`}>
            <span className={`w-2 h-2 rounded-full ${cajaAbierta ? "bg-green-500" : "bg-gray-300"}`} />
            {cajaAbierta ? "Caja abierta" : "Sin caja"}
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto p-6">

        {/* ── RESUMEN ── */}
        {view === "resumen" && (
          <div className="max-w-2xl">
            <div className="flex items-center gap-3 mb-5">
              <h2 className="text-lg font-bold text-gray-900">Dashboard financiero</h2>
              <input type="date" value={fechaResumen} onChange={e => setFechaResumen(e.target.value)}
                className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-[#F58424]" />
            </div>
            <ResumenDashboard fecha={fechaResumen} />
          </div>
        )}

        {/* ── APERTURA / CAJA ABIERTA ── */}
        {view === "apertura" && (
          <div className="max-w-lg">
            {loading ? (
              <p className="text-sm text-gray-500">Verificando estado de caja…</p>
            ) : cajaAbierta ? (
              <div className="space-y-5">
                <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                  <div className="flex justify-between items-start">
                    <div>
                      <p className="text-sm font-bold text-green-900 font-mono">{cajaAbierta.id}</p>
                      <p className="text-xs text-green-700 mt-1">Apertura: {new Date(cajaAbierta.fechaApertura).toLocaleString("es-PE")}</p>
                      <p className="text-xs text-green-700">Responsable: {cajaAbierta.responsableApertura}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs text-green-600">Fondo inicial</p>
                      <p className="text-xl font-bold text-green-900">{fmt(cajaAbierta.fondoInicial)}</p>
                    </div>
                  </div>
                </div>
                <h3 className="font-semibold text-gray-900">Cerrar caja</h3>
                <CierreForm caja={cajaAbierta} onClosed={onRefresh} />
              </div>
            ) : (
              <div className="space-y-4">
                <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 text-sm text-yellow-800">
                  No hay caja abierta para hoy. Registre la apertura para comenzar la jornada.
                </div>
                <h3 className="font-semibold text-gray-900">Apertura de caja</h3>
                <AperturaForm onCreated={onRefresh} />
              </div>
            )}
          </div>
        )}

        {/* ── MOVIMIENTOS ── */}
        {view === "movimientos" && (
          <div className="max-w-lg space-y-5">
            <h2 className="text-lg font-bold text-gray-900">Movimientos de caja</h2>
            {!cajaAbierta ? (
              <div className="bg-yellow-50 border border-yellow-200 rounded-xl p-4 text-sm text-yellow-800">
                Debe haber una caja abierta para registrar movimientos.
              </div>
            ) : (
              <>
                <MovimientoForm cajaId={cajaAbierta.id} onCreated={() => setMovRefresh(r => r + 1)} />
                <div className="pt-2">
                  <h3 className="text-sm font-semibold text-gray-700 mb-3">Movimientos de la jornada</h3>
                  <MovimientosList cajaId={cajaAbierta.id} refresh={movRefresh} />
                </div>
              </>
            )}
          </div>
        )}

        {/* ── CONCILIACIÓN ── */}
        {view === "conciliacion" && (
          <div className="max-w-lg space-y-4">
            <h2 className="text-lg font-bold text-gray-900">Conciliación por medio</h2>
            {!cajaAbierta && !selectedCaja ? (
              <>
                <p className="text-sm text-gray-500">
                  Las conciliaciones se generan al cerrar la caja. Seleccione una caja cerrada para conciliar.
                </p>
                <CajaList refresh={refresh} onSelect={c => setSelectedCaja(c)} />
              </>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <p className="text-sm text-gray-600 font-mono">
                    {(cajaAbierta ?? selectedCaja)?.id}
                  </p>
                  {selectedCaja && (
                    <button onClick={() => setSelectedCaja(null)} className="text-xs text-gray-400 hover:text-gray-600 underline">← Ver todas</button>
                  )}
                </div>
                <ConciliacionList cajaId={(cajaAbierta ?? selectedCaja).id} />
              </>
            )}
          </div>
        )}

        {/* ── HISTORIAL ── */}
        {view === "historial" && (
          <div className="max-w-lg space-y-4">
            <h2 className="text-lg font-bold text-gray-900">Historial de cajas</h2>
            <CajaList
              refresh={refresh}
              onSelect={c => { setSelectedCaja(c); setView("conciliacion"); }}
            />
          </div>
        )}

      </div>
    </div>
  );
}
