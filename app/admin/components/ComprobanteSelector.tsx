"use client";

// ============================================================
// ComprobanteSelector — Bloque 2, 3, 4, 5, 6
// Selector de tipo de comprobante para ventas Santo Dilema.
// Opciones: Boleta simple | Boleta con DNI | Factura | Dividir
// ============================================================

import { useState, useEffect } from "react";

export type ComprobanteModalidad = "simple" | "dni" | "empresarial" | "dividir";

export interface SplitLine {
  id: string;             // local ID for React keys
  idempotencyKey: string;
  modalidad: "simple" | "dni" | "empresarial";
  tipo: "boleta" | "factura";
  importe: string;        // string for input field control
  receptorDni?: string;
  receptorNombre?: string;
  receptorRuc?: string;
  receptorRazonSocial?: string;
  receptorEmail?: string;
}

export interface ComprobanteConfig {
  modalidad: ComprobanteModalidad;
  idempotencyKey: string;

  // Boleta con DNI
  receptorDni?: string;
  receptorNombre?: string;
  receptorEmail?: string;

  // Factura
  receptorRuc?: string;
  receptorRazonSocial?: string;
  receptorDireccion?: string;

  // División
  splits?: SplitLine[];
}

interface Props {
  totalPrice: number;
  initialModalidad?: ComprobanteModalidad;
  // Pre-fill from client profile (shown as suggestions, not auto-applied)
  clienteDni?: string;
  clienteEmail?: string;
  onChange: (config: ComprobanteConfig) => void;
  disabled?: boolean;
}

const BOLETA_SIMPLE_MAX = 700;

function genKey(): string {
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function genSplitId(): string {
  return `split-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

const MODALIDAD_OPTS: { id: ComprobanteModalidad; label: string; desc: string; icon: string }[] = [
  { id: "simple",      label: "Boleta simple",    desc: "Sin identificación",        icon: "🧾" },
  { id: "dni",         label: "Boleta con DNI",   desc: "Persona natural",           icon: "👤" },
  { id: "empresarial", label: "Factura",           desc: "Empresa / RUC",             icon: "📄" },
  { id: "dividir",     label: "Dividir",           desc: "Varios comprobantes",       icon: "✂️" },
];

export default function ComprobanteSelector({
  totalPrice,
  initialModalidad = "simple",
  clienteDni,
  clienteEmail,
  onChange,
  disabled = false,
}: Props) {
  const [modalidad, setModalidad] = useState<ComprobanteModalidad>(initialModalidad);
  const [idempotencyKey] = useState(genKey);

  // Boleta con DNI fields
  const [dni, setDni] = useState("");
  const [dniNombre, setDniNombre] = useState("");
  const [dniEmail, setDniEmail] = useState("");

  // Factura fields
  const [ruc, setRuc] = useState("");
  const [razonSocial, setRazonSocial] = useState("");
  const [direccion, setDireccion] = useState("");
  const [factEmail, setFactEmail] = useState("");

  // División
  const [splits, setSplits] = useState<SplitLine[]>([
    { id: genSplitId(), idempotencyKey: genKey(), modalidad: "simple", tipo: "boleta", importe: "" },
    { id: genSplitId(), idempotencyKey: genKey(), modalidad: "simple", tipo: "boleta", importe: "" },
  ]);

  // Notify parent on any change
  useEffect(() => {
    const config: ComprobanteConfig = {
      modalidad,
      idempotencyKey,
      ...(modalidad === "dni" ? { receptorDni: dni, receptorNombre: dniNombre, receptorEmail: dniEmail || undefined } : {}),
      ...(modalidad === "empresarial" ? { receptorRuc: ruc, receptorRazonSocial: razonSocial, receptorDireccion: direccion || undefined, receptorEmail: factEmail || undefined } : {}),
      ...(modalidad === "dividir" ? { splits } : {}),
    };
    onChange(config);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalidad, dni, dniNombre, dniEmail, ruc, razonSocial, direccion, factEmail, splits]);

  // ── Split helpers ───────────────────────────────────────────────────────
  const totalAsignado = splits.reduce((s, l) => s + (parseFloat(l.importe) || 0), 0);
  const restante = parseFloat((totalPrice - totalAsignado).toFixed(2));

  function addSplit() {
    setSplits((prev) => [...prev, {
      id: genSplitId(),
      idempotencyKey: genKey(),
      modalidad: "simple",
      tipo: "boleta",
      importe: "",
    }]);
  }

  function removeSplit(id: string) {
    setSplits((prev) => prev.filter((s) => s.id !== id));
  }

  function updateSplit(id: string, patch: Partial<SplitLine>) {
    setSplits((prev) => prev.map((s) => s.id === id ? { ...s, ...patch } : s));
  }

  function assignRestante(id: string) {
    if (restante <= 0) return;
    setSplits((prev) => prev.map((s) => s.id === id ? { ...s, importe: restante.toFixed(2) } : s));
  }

  // ── RUC basic format check ──────────────────────────────────────────────
  const rucError = ruc.length > 0 && ruc.length !== 11 ? "El RUC debe tener 11 dígitos" : "";
  const dniError = dni.length > 0 && dni.length !== 8 ? "El DNI debe tener 8 dígitos" : "";

  // ── Warnings ────────────────────────────────────────────────────────────
  const showS700Warning = modalidad === "simple" && totalPrice > BOLETA_SIMPLE_MAX;

  // ── Render ──────────────────────────────────────────────────────────────
  return (
    <div className="space-y-3">
      {/* Mode selector */}
      <div className="grid grid-cols-2 gap-1.5">
        {MODALIDAD_OPTS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => setModalidad(opt.id)}
            className={`flex flex-col items-start px-3 py-2 rounded-xl border-2 text-left transition-all disabled:opacity-50 ${
              modalidad === opt.id
                ? "border-amber-400 bg-amber-50"
                : "border-gray-200 bg-white hover:border-gray-300"
            }`}
          >
            <span className="text-base">{opt.icon}</span>
            <span className="text-xs font-bold text-gray-900 leading-tight">{opt.label}</span>
            <span className="text-[10px] text-gray-500">{opt.desc}</span>
          </button>
        ))}
      </div>

      {/* S/700 warning */}
      {showS700Warning && (
        <div className="bg-orange-50 border border-orange-200 rounded-xl px-3 py-2 text-xs text-orange-700 font-semibold">
          ⚠️ Importe mayor a S/700 requiere identificación del cliente (norma SUNAT).
          Use <strong>Boleta con DNI</strong> o <strong>Factura</strong>.
        </div>
      )}

      {/* Boleta con DNI fields */}
      {modalidad === "dni" && (
        <div className="space-y-2">
          <div className="flex gap-2 items-center">
            <input
              type="text"
              value={dni}
              onChange={(e) => setDni(e.target.value.replace(/\D/g, "").slice(0, 8))}
              placeholder="DNI (8 dígitos) *"
              maxLength={8}
              disabled={disabled}
              className={`flex-1 border rounded-xl px-3 py-2.5 text-sm focus:outline-none ${dniError ? "border-red-400 focus:border-red-400" : "border-gray-200 focus:border-amber-400"}`}
            />
            {clienteDni && !dni && (
              <button
                type="button"
                onClick={() => setDni(clienteDni)}
                className="text-xs px-2 py-2 bg-gray-100 rounded-lg text-gray-600 hover:bg-gray-200 whitespace-nowrap"
              >
                Usar {clienteDni}
              </button>
            )}
          </div>
          {dniError && <p className="text-xs text-red-600">{dniError}</p>}
          <input
            type="text"
            value={dniNombre}
            onChange={(e) => setDniNombre(e.target.value)}
            placeholder="Nombres y apellidos *"
            disabled={disabled}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
          <input
            type="email"
            value={dniEmail}
            onChange={(e) => setDniEmail(e.target.value)}
            placeholder="Email (opcional)"
            disabled={disabled}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
          {clienteEmail && !dniEmail && (
            <button
              type="button"
              onClick={() => setDniEmail(clienteEmail)}
              className="text-xs text-amber-600 hover:underline"
            >
              Usar {clienteEmail}
            </button>
          )}
        </div>
      )}

      {/* Factura fields */}
      {modalidad === "empresarial" && (
        <div className="space-y-2">
          <div>
            <input
              type="text"
              value={ruc}
              onChange={(e) => setRuc(e.target.value.replace(/\D/g, "").slice(0, 11))}
              placeholder="RUC (11 dígitos) *"
              maxLength={11}
              disabled={disabled}
              className={`w-full border rounded-xl px-3 py-2.5 text-sm focus:outline-none ${rucError ? "border-red-400 focus:border-red-400" : "border-gray-200 focus:border-amber-400"}`}
            />
            {rucError && <p className="text-xs text-red-600 mt-1">{rucError}</p>}
          </div>
          <input
            type="text"
            value={razonSocial}
            onChange={(e) => setRazonSocial(e.target.value)}
            placeholder="Razón social *"
            disabled={disabled}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
          <input
            type="text"
            value={direccion}
            onChange={(e) => setDireccion(e.target.value)}
            placeholder="Dirección fiscal (opcional)"
            disabled={disabled}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
          <input
            type="email"
            value={factEmail}
            onChange={(e) => setFactEmail(e.target.value)}
            placeholder="Email (opcional)"
            disabled={disabled}
            className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-amber-400"
          />
        </div>
      )}

      {/* División */}
      {modalidad === "dividir" && (
        <div className="space-y-3">
          {/* Totals bar */}
          <div className="bg-gray-50 rounded-xl px-3 py-2 flex justify-between text-xs font-semibold">
            <span className="text-gray-500">Total venta: <strong className="text-gray-900">S/ {totalPrice.toFixed(2)}</strong></span>
            <span className={restante > 0.01 ? "text-orange-600" : restante < -0.01 ? "text-red-600" : "text-green-600"}>
              Pendiente: S/ {restante.toFixed(2)}
            </span>
          </div>

          {splits.map((split, idx) => (
            <SplitLineEditor
              key={split.id}
              idx={idx}
              line={split}
              restante={restante}
              disabled={disabled}
              onAssignRestante={() => assignRestante(split.id)}
              onChange={(patch) => updateSplit(split.id, patch)}
              onRemove={splits.length > 2 ? () => removeSplit(split.id) : undefined}
            />
          ))}

          <button
            type="button"
            onClick={addSplit}
            disabled={disabled}
            className="w-full border border-dashed border-gray-300 text-gray-500 text-xs py-2 rounded-xl hover:border-gray-400 disabled:opacity-50"
          >
            + Agregar comprobante
          </button>

          {Math.abs(restante) > 0.01 && (
            <p className="text-xs text-orange-600 font-semibold text-center">
              La suma debe coincidir exactamente con S/ {totalPrice.toFixed(2)}
            </p>
          )}

          <p className="text-[10px] text-center text-amber-600 font-semibold">
            DIVISIÓN — SOLO DISPONIBLE EN SIMULACIÓN
          </p>
        </div>
      )}

      {/* Simulation badge for single comprobante */}
      {modalidad !== "dividir" && (
        <p className="text-[10px] text-center text-amber-600 font-semibold">
          SIMULACIÓN — SIN VALIDEZ TRIBUTARIA
        </p>
      )}
    </div>
  );
}

// ── Split line editor ──────────────────────────────────────────────────────

interface SplitLineEditorProps {
  idx: number;
  line: SplitLine;
  restante: number;
  disabled: boolean;
  onAssignRestante: () => void;
  onChange: (patch: Partial<SplitLine>) => void;
  onRemove?: () => void;
}

function SplitLineEditor({ idx, line, restante, disabled, onAssignRestante, onChange, onRemove }: SplitLineEditorProps) {
  const isSimple = line.modalidad === "simple";
  const isFactura = line.modalidad === "empresarial";

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-bold text-gray-700">Comprobante {idx + 1}</span>
        {onRemove && (
          <button type="button" onClick={onRemove} className="text-xs text-red-400 hover:text-red-600">
            Eliminar
          </button>
        )}
      </div>

      {/* Tipo */}
      <div className="grid grid-cols-3 gap-1">
        {([
          { id: "simple" as const, label: "🧾 Simple", tipo: "boleta" as const },
          { id: "dni" as const,    label: "👤 DNI",    tipo: "boleta" as const },
          { id: "empresarial" as const, label: "📄 Fact.", tipo: "factura" as const },
        ] as const).map((opt) => (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => onChange({ modalidad: opt.id, tipo: opt.tipo })}
            className={`py-1.5 rounded-lg text-xs font-bold transition-all ${
              line.modalidad === opt.id
                ? "bg-amber-500 text-white"
                : "bg-gray-100 text-gray-600 hover:bg-gray-200"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Importe */}
      <div className="flex gap-2 items-center">
        <div className="flex items-center gap-1 flex-1">
          <span className="text-xs font-bold text-gray-500">S/</span>
          <input
            type="number"
            step="0.10"
            min="0.10"
            value={line.importe}
            onChange={(e) => onChange({ importe: e.target.value })}
            placeholder="0.00"
            disabled={disabled}
            className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-amber-400"
          />
        </div>
        {restante > 0.01 && (
          <button
            type="button"
            onClick={onAssignRestante}
            disabled={disabled}
            className="text-xs px-2 py-1.5 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 whitespace-nowrap font-semibold"
          >
            +S/{restante.toFixed(2)}
          </button>
        )}
      </div>

      {/* DNI fields */}
      {line.modalidad === "dni" && (
        <div className="space-y-1.5">
          <input
            type="text"
            value={line.receptorDni ?? ""}
            onChange={(e) => onChange({ receptorDni: e.target.value.replace(/\D/g, "").slice(0, 8) })}
            placeholder="DNI (8 dígitos)"
            maxLength={8}
            disabled={disabled}
            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-amber-400"
          />
          <input
            type="text"
            value={line.receptorNombre ?? ""}
            onChange={(e) => onChange({ receptorNombre: e.target.value })}
            placeholder="Nombre completo"
            disabled={disabled}
            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-amber-400"
          />
        </div>
      )}

      {/* Factura fields */}
      {line.modalidad === "empresarial" && (
        <div className="space-y-1.5">
          <input
            type="text"
            value={line.receptorRuc ?? ""}
            onChange={(e) => onChange({ receptorRuc: e.target.value.replace(/\D/g, "").slice(0, 11) })}
            placeholder="RUC (11 dígitos)"
            maxLength={11}
            disabled={disabled}
            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-amber-400"
          />
          <input
            type="text"
            value={line.receptorRazonSocial ?? ""}
            onChange={(e) => onChange({ receptorRazonSocial: e.target.value })}
            placeholder="Razón social"
            disabled={disabled}
            className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-amber-400"
          />
        </div>
      )}
    </div>
  );
}
