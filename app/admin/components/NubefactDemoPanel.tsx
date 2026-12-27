"use client";

import { useState } from "react";

type DemoVariant = "boleta-simple" | "boleta-dni" | "factura";

interface Props {
  sourceId:   string;                     // venta id or order id
  sourceType: "venta" | "order";
  authFetch:  (url: string, options?: RequestInit) => Promise<Response>;
  totalPrice?: number;                    // for display only
  itemCount?:  number;                    // for display only
}

export default function NubefactDemoPanel({
  sourceId, sourceType, authFetch, totalPrice, itemCount,
}: Props) {
  const [show,    setShow]    = useState(false);
  const [variant, setVariant] = useState<DemoVariant>("boleta-simple");
  const [loading, setLoading] = useState(false);
  const [result,  setResult]  = useState<any>(null);
  const [error,   setError]   = useState("");

  const endpoint = sourceType === "order"
    ? `/api/orders/${sourceId}/comprobante-demo`
    : `/api/ventas/${sourceId}/comprobante-demo`;

  async function probar() {
    setLoading(true);
    setResult(null);
    setError("");
    try {
      const tipo     = variant === "factura" ? "factura" : "boleta";
      const modalidad = variant === "boleta-dni" ? "dni" : variant === "factura" ? "empresarial" : "simple";
      const res  = await authFetch(endpoint, { method: "POST", body: JSON.stringify({ tipo, modalidad }) });
      const data = await res.json();
      if (!res.ok) { setError(data.error ?? "Error al probar DEMO"); return; }
      setResult(data.comprobante);
    } finally {
      setLoading(false);
    }
  }

  const clienteLabel =
    variant === "factura"    ? "RUC 20000000001 · EMPRESA DEMO SAC" :
    variant === "boleta-dni" ? "DNI 00000001 · CLIENTE DEMO" :
                               "Consumidor Final (sin identificación)";

  return (
    <div className="border border-dashed border-blue-300 rounded-xl overflow-hidden">
      {/* Toggle header */}
      <button
        onClick={() => { setShow(v => !v); setResult(null); setError(""); }}
        className="w-full flex items-center justify-between px-4 py-2.5 bg-blue-50 hover:bg-blue-100 transition-colors text-left"
      >
        <span className="text-xs font-black text-blue-700 uppercase tracking-wide">
          🧪 Probar Nubefact DEMO
        </span>
        <span className="text-blue-400 text-xs">{show ? "▲" : "▼"}</span>
      </button>

      {show && (
        <div className="p-4 space-y-3 bg-white">
          <p className="text-[10px] text-blue-600 font-semibold">
            Prueba real contra Nubefact DEMO — sin validez tributaria. Usa datos ficticios de cliente.
          </p>

          {/* Tipo selector */}
          <div className="flex flex-col gap-1.5">
            {(["boleta-simple", "boleta-dni", "factura"] as DemoVariant[]).map((v) => (
              <label key={v} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name={`demo-${sourceId}`}
                  value={v}
                  checked={variant === v}
                  onChange={() => { setVariant(v); setResult(null); setError(""); }}
                  className="accent-blue-600"
                />
                <span className="text-sm text-gray-700">
                  {v === "boleta-simple" && "Boleta consumidor final"}
                  {v === "boleta-dni"    && "Boleta con DNI ficticio"}
                  {v === "factura"       && "Factura con RUC ficticio"}
                </span>
              </label>
            ))}
          </div>

          {/* Info preview */}
          <div className="text-[10px] text-gray-400 bg-gray-50 rounded-lg px-3 py-2 space-y-0.5">
            {totalPrice !== undefined && (
              <p>
                <span className="font-semibold">
                  {itemCount !== undefined ? `${itemCount} producto(s)` : "Pedido"} ·
                </span>{" "}
                S/ {totalPrice.toFixed(2)}
              </p>
            )}
            <p><span className="font-semibold">Cliente enviado:</span> {clienteLabel}</p>
          </div>

          {/* Error */}
          {error && (
            <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              <p className="text-xs text-red-700">{error}</p>
            </div>
          )}

          {/* Result */}
          {result && (
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 space-y-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[10px] font-black text-blue-800 bg-blue-200 px-1.5 py-0.5 rounded">
                  NUBEFACT DEMO
                </span>
                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                  result.estado === "emitido"
                    ? "bg-green-200 text-green-800"
                    : "bg-yellow-200 text-yellow-800"
                }`}>
                  {result.estado?.toUpperCase()}
                </span>
                {result.sunatAceptada === true && (
                  <span className="text-[10px] font-bold text-green-700">✓ SUNAT aceptada</span>
                )}
              </div>
              <p className="font-black text-sm text-gray-900">
                {result.tipo?.toUpperCase()} {result.serie}-{String(result.numero).padStart(5, "0")}
              </p>
              <div className="text-xs text-gray-600 space-y-0.5">
                <p>Base: S/ {result.montoBase?.toFixed(2)}</p>
                {result.montoIgv !== null && result.montoBase > 0 && (
                  <p>IGV ({((result.montoIgv / result.montoBase) * 100).toFixed(1)}%): S/ {result.montoIgv?.toFixed(2)}</p>
                )}
                <p className="font-black text-gray-900">Total: S/ {result.montoTotal?.toFixed(2)}</p>
              </div>
              {result.sunatNote && (
                <p className="text-[10px] text-amber-700 bg-amber-50 rounded px-2 py-1">{result.sunatNote}</p>
              )}
              {result.sunatDescription && result.sunatAceptada !== true && (
                <p className="text-[10px] text-orange-700">{result.sunatDescription}</p>
              )}
              <div className="flex gap-3 mt-1 flex-wrap">
                {result.pdfUrl && (
                  <a href={result.pdfUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-blue-600 underline">📄 PDF DEMO</a>
                )}
                {result.xmlUrl && (
                  <a href={result.xmlUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-blue-500 underline">XML</a>
                )}
                {result.cdrUrl && (
                  <a href={result.cdrUrl} target="_blank" rel="noopener noreferrer"
                    className="text-xs text-green-600 underline">CDR</a>
                )}
              </div>
            </div>
          )}

          {/* Action button */}
          <button
            onClick={probar}
            disabled={loading}
            className="w-full bg-blue-600 text-white font-bold py-2 rounded-xl text-sm hover:bg-blue-700 transition-colors disabled:opacity-50"
          >
            {loading ? "Enviando a Nubefact..." : result ? "Probar otro tipo" : "Probar comprobante DEMO"}
          </button>
        </div>
      )}
    </div>
  );
}
