"use client";

// BillingChooser — selector de comprobante para checkout web
// 3 opciones: boleta simple / boleta con DNI / factura
// Sin "dividir", sin consultas externas, sin dirección fiscal

import { useState } from "react";

export type WebBillingModalidad = "simple" | "dni" | "factura";

export interface WebBillingConfig {
  modalidad: WebBillingModalidad;
  receptorDni?: string;
  receptorNombre?: string;
  receptorRuc?: string;
  receptorRazonSocial?: string;
}

interface Props {
  totalPrice: number;
  onChange: (config: WebBillingConfig) => void;
}

const BOLETA_SIMPLE_MAX = 700;

// RUC dígito verificador (SUNAT algorithm)
export function validarRUC(ruc: string): boolean {
  if (!/^\d{11}$/.test(ruc)) return false;
  const factors = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < 10; i++) sum += parseInt(ruc[i]) * factors[i];
  const remainder = sum % 11;
  const check = remainder < 2 ? remainder : 11 - remainder;
  return check === parseInt(ruc[10]);
}

const OPTS: { id: WebBillingModalidad; label: string; desc: string }[] = [
  { id: "simple",  label: "Boleta simple",  desc: "Sin identificación" },
  { id: "dni",     label: "Boleta con DNI", desc: "Persona natural"   },
  { id: "factura", label: "Factura",         desc: "Empresa / RUC"    },
];

// When totalPrice > BOLETA_SIMPLE_MAX, force identification
function initialModalidad(totalPrice: number): WebBillingModalidad {
  return totalPrice > BOLETA_SIMPLE_MAX ? "dni" : "simple";
}

export default function BillingChooser({ totalPrice, onChange }: Props) {
  const forcesId = totalPrice > BOLETA_SIMPLE_MAX;
  const [expanded, setExpanded] = useState(forcesId); // auto-open if forced
  const [modalidad, setModalidad] = useState<WebBillingModalidad>(initialModalidad(totalPrice));

  // Boleta DNI fields
  const [dni,    setDni]    = useState("");
  const [nombre, setNombre] = useState("");

  // Factura fields
  const [ruc,         setRuc]         = useState("");
  const [razonSocial, setRazonSocial] = useState("");

  const dniError = dni.length > 0 && dni.length !== 8;
  const rucInvalid = ruc.length === 11 && !validarRUC(ruc);
  const rucLenErr  = ruc.length > 0 && ruc.length !== 11;

  const isComplete =
    (modalidad === "simple" && !forcesId) ||
    (modalidad === "dni"     && dni.length === 8 && nombre.trim().length >= 3) ||
    (modalidad === "factura" && ruc.length === 11 && !rucInvalid && razonSocial.trim().length >= 2);

  function emit(m: WebBillingModalidad) {
    setModalidad(m);
    onChange({
      modalidad: m,
      ...(m === "dni"     ? { receptorDni: dni,    receptorNombre: nombre } : {}),
      ...(m === "factura" ? { receptorRuc: ruc,    receptorRazonSocial: razonSocial } : {}),
    });
  }

  function handleSelect(m: WebBillingModalidad) {
    if (m === "simple" && forcesId) return; // cannot select simple when total > S/700
    if (m === "simple") { setModalidad("simple"); onChange({ modalidad: "simple" }); setExpanded(false); return; }
    setModalidad(m);
    onChange({
      modalidad: m,
      ...(m === "dni"     ? { receptorDni: dni,    receptorNombre: nombre } : {}),
      ...(m === "factura" ? { receptorRuc: ruc,    receptorRazonSocial: razonSocial } : {}),
    });
  }

  const label =
    modalidad === "simple"  ? "Boleta de venta" :
    modalidad === "dni"     ? (nombre.trim() || "Boleta con DNI") :
    (razonSocial.trim() || "Factura");

  const showS700 = modalidad === "simple" && totalPrice > BOLETA_SIMPLE_MAX;

  return (
    <div className="bg-black/30 border border-white/10 rounded-2xl px-4 py-3 space-y-3">
      {/* Collapsed row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-sm">
          <span className="text-white/60">🧾</span>
          <span className="text-white/80 font-semibold">{label}</span>
          {modalidad !== "simple" && isComplete && (
            <span className="text-green-400 text-xs">✓</span>
          )}
        </div>
        <button
          type="button"
          onClick={() => setExpanded(v => !v)}
          className="text-[#F58424] text-xs font-bold hover:underline"
        >
          {expanded ? "Cerrar" : "Cambiar"}
        </button>
      </div>

      {/* S/700 enforcement notice */}
      {forcesId && (
        <p className="text-xs text-amber-400 font-semibold">
          Para pedidos mayores a S/700, SUNAT exige identificación del comprador.
        </p>
      )}

      {/* Expanded */}
      {expanded && (
        <div className="space-y-3 pt-1 border-t border-white/10">
          {/* Option buttons */}
          <div className="grid grid-cols-3 gap-1.5">
            {OPTS.map(opt => {
              const disabled = opt.id === "simple" && forcesId;
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelect(opt.id)}
                  className={`flex flex-col items-start px-2.5 py-2 rounded-xl border text-left transition-all text-xs ${
                    disabled
                      ? "border-white/10 bg-white/5 text-white/30 cursor-not-allowed"
                      : modalidad === opt.id
                        ? "border-[#F58424] bg-[#F58424]/10 text-white"
                        : "border-white/20 bg-white/5 text-white/60 hover:border-white/40"
                  }`}
                >
                  <span className="font-bold leading-tight">{opt.label}</span>
                  <span className="text-[10px] opacity-70">{disabled ? "No aplica" : opt.desc}</span>
                </button>
              );
            })}
          </div>

          {/* DNI fields */}
          {modalidad === "dni" && (
            <div className="space-y-2">
              <input
                type="text"
                inputMode="numeric"
                value={dni}
                onChange={e => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 8);
                  setDni(v);
                  emit("dni");
                }}
                placeholder="DNI (8 dígitos) *"
                maxLength={8}
                className={`w-full bg-white/10 border rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none ${
                  dniError ? "border-red-400" : "border-white/20 focus:border-[#F58424]"
                }`}
              />
              {dniError && <p className="text-xs text-red-400">El DNI debe tener 8 dígitos</p>}
              <input
                type="text"
                value={nombre}
                onChange={e => { setNombre(e.target.value); emit("dni"); }}
                placeholder="Nombres y apellidos *"
                className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none focus:border-[#F58424]"
              />
            </div>
          )}

          {/* Factura fields */}
          {modalidad === "factura" && (
            <div className="space-y-2">
              <input
                type="text"
                inputMode="numeric"
                value={ruc}
                onChange={e => {
                  const v = e.target.value.replace(/\D/g, "").slice(0, 11);
                  setRuc(v);
                  emit("factura");
                }}
                placeholder="RUC (11 dígitos) *"
                maxLength={11}
                className={`w-full bg-white/10 border rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none ${
                  (rucLenErr || rucInvalid) ? "border-red-400" : "border-white/20 focus:border-[#F58424]"
                }`}
              />
              {rucLenErr  && <p className="text-xs text-red-400">El RUC debe tener 11 dígitos</p>}
              {rucInvalid && !rucLenErr && <p className="text-xs text-red-400">RUC inválido — verifique el número</p>}
              <input
                type="text"
                value={razonSocial}
                onChange={e => { setRazonSocial(e.target.value); emit("factura"); }}
                placeholder="Razón social *"
                className="w-full bg-white/10 border border-white/20 rounded-xl px-3 py-2.5 text-sm text-white placeholder-white/40 focus:outline-none focus:border-[#F58424]"
              />
              <p className="text-[10px] text-white/40">
                Sin dirección fiscal — el emisor coordinará por WhatsApp si es necesario.
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
