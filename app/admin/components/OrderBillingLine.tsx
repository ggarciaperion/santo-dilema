"use client";

// OrderBillingLine — línea compacta de comprobante en cada tarjeta de pedido
// Muestra: preferencia del cliente web (si existe) · selector · botón emitir · resultado
// Usa datos REALES del pedido (no FAKE_CLIENT)
// Idempotencia: carga comprobante existente al montar (GET /api/orders/[id]/comprobante)

import { useState, useEffect } from "react";

export type OrderBillingModalidad = "simple" | "dni" | "factura";

interface OrderBilling {
  modalidad: OrderBillingModalidad;
  receptorDni?: string;
  receptorNombre?: string;
  receptorRuc?: string;
  receptorRazonSocial?: string;
}

interface ComprobanteResult {
  tipo: string;
  serie: string;
  numero: number;
  estado: string;
  montoBase?: number;
  montoIgv?: number;
  montoTotal?: number;
  sunatAceptada?: boolean;
  sunatDescription?: string;
  pdfUrl?: string;
  xmlUrl?: string;
  cdrUrl?: string;
  _isDemoTest?: boolean;
  _isMockTest?: boolean;
  simulacionNota?: string;
}

interface Props {
  orderId:    string;
  totalPrice: number;
  // Preferencia del cliente web (si envió billing en checkout)
  webBilling?: OrderBilling;
  authFetch:   (url: string, options?: RequestInit) => Promise<Response>;
}

function billingLabel(b: OrderBilling): string {
  if (b.modalidad === "factura") return b.receptorRazonSocial ? `Factura · ${b.receptorRazonSocial}` : "Factura";
  if (b.modalidad === "dni")     return b.receptorNombre ? `Boleta DNI · ${b.receptorNombre}` : "Boleta con DNI";
  return "Boleta varios";
}

export default function OrderBillingLine({ orderId, totalPrice, webBilling, authFetch }: Props) {
  const hasWebBilling = !!webBilling && webBilling.modalidad !== "simple";
  const [expanded,  setExpanded]  = useState(false);
  const [modalidad, setModalidad] = useState<OrderBillingModalidad>(webBilling?.modalidad ?? "simple");
  const [dni,       setDni]       = useState(webBilling?.receptorDni       ?? "");
  const [nombre,    setNombre]    = useState(webBilling?.receptorNombre    ?? "");
  const [ruc,       setRuc]       = useState(webBilling?.receptorRuc       ?? "");
  const [razon,     setRazon]     = useState(webBilling?.receptorRazonSocial ?? "");

  const [loading, setLoading]   = useState(false);
  const [result,  setResult]    = useState<ComprobanteResult | null>(null);
  const [error,   setError]     = useState("");

  // Load existing comprobante on mount (idempotency: don't show emit button if already emitted)
  useEffect(() => {
    authFetch(`/api/orders/${orderId}/comprobante`)
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.comprobante) setResult(d.comprobante); })
      .catch(() => {}); // non-fatal
  }, [orderId]); // eslint-disable-line react-hooks/exhaustive-deps

  const dniError = dni.length > 0 && dni.length !== 8;
  const rucError = ruc.length > 0 && ruc.length !== 11;

  const isComplete =
    modalidad === "simple" ||
    (modalidad === "dni"     && dni.length === 8 && nombre.trim().length >= 2) ||
    (modalidad === "factura" && ruc.length === 11 && razon.trim().length >= 2);

  async function emitir() {
    if (!isComplete) return;
    setLoading(true);
    setResult(null);
    setError("");
    try {
      const body: Record<string, unknown> = {
        tipo:     modalidad === "factura" ? "factura" : "boleta",
        modalidad: modalidad === "factura" ? "empresarial" : modalidad === "dni" ? "dni" : "simple",
      };
      if (modalidad === "dni") {
        body.receptorTipoDoc = 1;
        body.receptorDoc     = dni;
        body.receptorNombre  = nombre;
      }
      if (modalidad === "factura") {
        body.receptorTipoDoc = 6;
        body.receptorDoc     = ruc;
        body.receptorNombre  = razon;
      }
      const res  = await authFetch(`/api/orders/${orderId}/comprobante`, {
        method: "POST",
        body:   JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error al emitir comprobante"); return; }
      setResult(data.comprobante);
      setExpanded(false);
    } finally {
      setLoading(false);
    }
  }

  // ── Render: collapsed ─────────────────────────────────────────────────────
  if (result) {
    return (
      <div className="border border-green-200 rounded-xl p-3 bg-green-50 space-y-1.5">
        <div className="flex items-center justify-between flex-wrap gap-1">
          <span className="text-xs font-black text-green-800">
            🧾 {result.tipo?.toUpperCase()} {result.serie}-{String(result.numero).padStart(5, "0")}
          </span>
          <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
            result.estado === "emitido" ? "bg-green-200 text-green-800" : "bg-yellow-200 text-yellow-800"
          }`}>
            {result.estado?.toUpperCase()}
          </span>
        </div>
        <p className="text-xs text-gray-600">S/ {result.montoTotal?.toFixed(2)}</p>
        {result._isDemoTest && (
          <p className="text-[10px] text-blue-600 font-semibold">DEMO — sin validez tributaria</p>
        )}
        {result._isMockTest && (
          <p className="text-[10px] text-amber-600 font-semibold">SIMULACIÓN — sin validez tributaria</p>
        )}
        <div className="flex gap-3 flex-wrap">
          {result.pdfUrl && (
            <a href={result.pdfUrl} target="_blank" rel="noopener noreferrer"
              className="text-xs text-blue-600 underline">📄 PDF</a>
          )}
          {result.xmlUrl && (
            <a href={result.xmlUrl} target="_blank" rel="noopener noreferrer"
              className="text-xs text-blue-500 underline">XML</a>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="border border-gray-200 rounded-xl overflow-hidden">
      {/* Collapsed header */}
      <div className="flex items-center justify-between px-3 py-2 bg-gray-50">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-xs">🧾</span>
          <span className="text-xs font-semibold text-gray-700 truncate">
            {billingLabel({ modalidad, receptorNombre: nombre, receptorRazonSocial: razon })}
          </span>
          {hasWebBilling && !expanded && (
            <span className="text-[9px] bg-blue-100 text-blue-700 font-black px-1.5 py-0.5 rounded-full whitespace-nowrap">
              Web
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={() => { setExpanded(v => !v); setError(""); }}
          className="text-[10px] text-gray-500 hover:text-gray-700 font-semibold flex-shrink-0 ml-2"
        >
          {expanded ? "▲" : "▼"}
        </button>
      </div>

      {expanded && (
        <div className="p-3 space-y-3 bg-white border-t border-gray-100">
          {/* Tipo selector */}
          <div className="grid grid-cols-3 gap-1">
            {([
              { id: "simple",  label: "🧾 Simple"    },
              { id: "dni",     label: "👤 DNI"        },
              { id: "factura", label: "📄 Factura"   },
            ] as { id: OrderBillingModalidad; label: string }[]).map(opt => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setModalidad(opt.id)}
                className={`py-1.5 rounded-lg text-xs font-bold transition-all ${
                  modalidad === opt.id
                    ? "bg-[#F58424] text-white"
                    : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* DNI fields */}
          {modalidad === "dni" && (
            <div className="space-y-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={dni}
                onChange={e => setDni(e.target.value.replace(/\D/g, "").slice(0, 8))}
                placeholder="DNI (8 dígitos) *"
                maxLength={8}
                className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none ${
                  dniError ? "border-red-400" : "border-gray-200 focus:border-[#F58424]"
                }`}
              />
              {dniError && <p className="text-[10px] text-red-500">DNI debe tener 8 dígitos</p>}
              <input
                type="text"
                value={nombre}
                onChange={e => setNombre(e.target.value)}
                placeholder="Nombres y apellidos *"
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#F58424]"
              />
            </div>
          )}

          {/* Factura fields */}
          {modalidad === "factura" && (
            <div className="space-y-1.5">
              <input
                type="text"
                inputMode="numeric"
                value={ruc}
                onChange={e => setRuc(e.target.value.replace(/\D/g, "").slice(0, 11))}
                placeholder="RUC (11 dígitos) *"
                maxLength={11}
                className={`w-full border rounded-xl px-3 py-2 text-xs focus:outline-none ${
                  rucError ? "border-red-400" : "border-gray-200 focus:border-[#F58424]"
                }`}
              />
              {rucError && <p className="text-[10px] text-red-500">RUC debe tener 11 dígitos</p>}
              <input
                type="text"
                value={razon}
                onChange={e => setRazon(e.target.value)}
                placeholder="Razón social *"
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-[#F58424]"
              />
            </div>
          )}

          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}

          <button
            type="button"
            onClick={emitir}
            disabled={loading || !isComplete}
            className="w-full bg-gray-800 hover:bg-gray-900 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-bold py-2 rounded-xl transition-all"
          >
            {loading ? "Emitiendo..." : `Emitir · S/${totalPrice.toFixed(2)}`}
          </button>
          <p className="text-[9px] text-center text-gray-400">
            Simulación — sin validez tributaria hasta confirmar régimen
          </p>
        </div>
      )}
    </div>
  );
}
