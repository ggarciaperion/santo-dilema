"use client";

import { useState, useCallback } from "react";
import type { UnitConfig } from "@/lib/sales-types";
import {
  getSlotsForProduct, getSlotOptions, getExtraSalsasForProduct, formatUnitSummary,
  getExtrasForProduct, extraPrice,
  type SlotDef,
} from "@/lib/product-config";

// ── Types ─────────────────────────────────────────────────────────────────────

export interface CatalogItem {
  id: string;
  name: string;
  price: number;
  cat: string;
  emoji: string;
  commercialCode?: string;
}

interface UnitState {
  selections: Record<string, string>;
  extras: string[];
  notes: string;
}

export interface AddItemResult {
  qty: number;
  unitConfigs: UnitConfig[];
  totalPrice: number; // base*qty + all extras
}

interface Props {
  product: CatalogItem;
  initialUnits?: UnitConfig[];  // for editing existing cart item
  onCancel: () => void;
  onConfirm: (result: AddItemResult) => void;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function emptyUnit(): UnitState {
  return { selections: {}, extras: [], notes: "" };
}

function configToState(config: UnitConfig): UnitState {
  return {
    selections: { ...config.selections },
    extras: [...(config.extras ?? [])],
    notes: config.notes ?? "",
  };
}

function stateToConfig(state: UnitState): UnitConfig {
  return {
    selections: { ...state.selections },
    ...(state.extras.length > 0 ? { extras: state.extras } : {}),
    ...(state.notes.trim() ? { notes: state.notes.trim() } : {}),
  };
}

function isUnitComplete(unit: UnitState, slots: SlotDef[]): boolean {
  return slots.filter((s) => s.required).every((s) => !!unit.selections[s.key]);
}

// Slot accent colors
const SLOT_COLORS: Record<string, string> = {
  salsa:    "bg-[#F58424] text-white",
  taco:     "bg-green-600 text-white",
  burger:   "bg-blue-600 text-white",
  side:     "bg-gray-700 text-white",
  ensalada: "bg-emerald-600 text-white",
};
const SLOT_ACTIVE: Record<string, string> = {
  salsa:    "bg-[#F58424] text-white ring-2 ring-[#F58424] ring-offset-1",
  taco:     "bg-green-600 text-white ring-2 ring-green-500 ring-offset-1",
  burger:   "bg-blue-600 text-white ring-2 ring-blue-500 ring-offset-1",
  side:     "bg-gray-800 text-white ring-2 ring-gray-600 ring-offset-1",
  ensalada: "bg-emerald-600 text-white ring-2 ring-emerald-500 ring-offset-1",
};

// ── SlotSection ───────────────────────────────────────────────────────────────

function SlotSection({
  slot, selected, onSelect, productId,
}: {
  slot: SlotDef;
  selected: string | undefined;
  onSelect: (id: string) => void;
  productId: string;
}) {
  const options = getSlotOptions(slot, productId);
  const activeClass = SLOT_ACTIVE[slot.type] ?? SLOT_ACTIVE.salsa;
  const inactiveClass = "bg-gray-100 text-gray-700 hover:bg-gray-200";

  return (
    <div>
      <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">
        {slot.label}
        {slot.required && !selected && (
          <span className="ml-1 text-red-400">*</span>
        )}
      </p>
      <div className="flex flex-wrap gap-1.5">
        {options.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onSelect(opt.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              selected === opt.id ? activeClass : inactiveClass
            }`}
          >
            {opt.name}
          </button>
        ))}
      </div>
    </div>
  );
}

// ── UnitSection ───────────────────────────────────────────────────────────────

function UnitSection({
  idx, unit, slots, extras, extraSalsas, collapsed, qty, productId,
  onUpdate, onToggle, onApplyAll, onCopyPrev,
}: {
  idx: number;
  unit: UnitState;
  slots: SlotDef[];
  extras: { id: string; name: string; price: number }[];
  extraSalsas: { id: string; name: string }[];
  collapsed: boolean;
  qty: number;
  productId: string;
  onUpdate: (patch: Partial<UnitState>) => void;
  onToggle: () => void;
  onApplyAll: () => void;
  onCopyPrev: (() => void) | null;
}) {
  const complete = isUnitComplete(unit, slots);
  const summary = formatUnitSummary(unit.selections, slots);
  const hasSlots = slots.length > 0;
  const hasExtras = extras.length > 0;

  function setSelection(key: string, val: string) {
    onUpdate({ selections: { ...unit.selections, [key]: val } });
  }

  function toggleExtra(id: string) {
    const cur = unit.extras;
    const removing = cur.includes(id);
    const patch: Partial<UnitState> = {
      extras: removing ? cur.filter((e) => e !== id) : [...cur, id],
    };
    // Clear flavor sub-selector when extra-salsa is deselected
    if (removing && id === "extra-salsa" && unit.selections["extra-salsa-flavor"]) {
      const sel = { ...unit.selections };
      delete sel["extra-salsa-flavor"];
      patch.selections = sel;
    }
    onUpdate(patch);
  }

  if (!hasSlots && !hasExtras) return null; // bebidas / no-config products

  const headerBg = complete ? "bg-green-50 border-green-200" : "bg-gray-50 border-gray-200";

  return (
    <div className={`border rounded-xl overflow-hidden ${headerBg}`}>
      {/* Header */}
      <div
        className="flex items-center justify-between px-3 py-2 cursor-pointer"
        onClick={qty > 1 ? onToggle : undefined}
      >
        <div className="flex items-center gap-2">
          <span className={`w-6 h-6 rounded-full text-xs font-black flex items-center justify-center ${complete ? "bg-green-500 text-white" : "bg-gray-300 text-gray-600"}`}>
            {idx + 1}
          </span>
          <span className="text-xs font-semibold text-gray-700">
            {qty > 1 ? `Unidad ${idx + 1}` : "Personalización"}
          </span>
          {collapsed && summary && (
            <span className="text-xs text-gray-400 truncate max-w-[140px]">{summary}</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {!collapsed && (
            <>
              {onCopyPrev && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onCopyPrev(); }}
                  className="text-[10px] text-blue-500 hover:text-blue-700 font-semibold px-1.5 py-0.5 rounded border border-blue-200 hover:border-blue-400"
                >
                  Copiar anterior
                </button>
              )}
              {qty > 1 && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); onApplyAll(); }}
                  className="text-[10px] text-[#F58424] hover:text-[#e0761f] font-semibold px-1.5 py-0.5 rounded border border-orange-200 hover:border-orange-400"
                >
                  Aplicar a todas
                </button>
              )}
            </>
          )}
          {qty > 1 && (
            <span className="text-gray-400 text-xs">{collapsed ? "▼" : "▲"}</span>
          )}
        </div>
      </div>

      {/* Body */}
      {!collapsed && (
        <div className="px-3 pb-3 space-y-3 border-t border-gray-200 pt-3">
          {slots.map((slot) => (
            <SlotSection
              key={slot.key}
              slot={slot}
              selected={unit.selections[slot.key]}
              onSelect={(id) => setSelection(slot.key, id)}
              productId={productId}
            />
          ))}

          {hasExtras && (
            <div>
              <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-1.5">Extras opcionales</p>
              <div className="flex flex-wrap gap-1.5">
                {extras.map((ex) => {
                  const active = unit.extras.includes(ex.id);
                  return (
                    <button
                      key={ex.id}
                      type="button"
                      onClick={() => toggleExtra(ex.id)}
                      className={`flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                        active
                          ? "bg-amber-500 text-white ring-2 ring-amber-400 ring-offset-1"
                          : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                      }`}
                    >
                      {ex.name}
                      <span className={active ? "text-amber-100" : "text-gray-400"}>+S/{ex.price.toFixed(2)}</span>
                    </button>
                  );
                })}
              </div>
              {/* Extra-salsa flavor sub-selector */}
              {unit.extras.includes("extra-salsa") && extraSalsas.length > 0 && (
                <div className="mt-2">
                  <p className="text-xs font-semibold text-gray-400 mb-1.5">Sabor de salsa extra</p>
                  <div className="flex flex-wrap gap-1.5">
                    {extraSalsas.map((s) => {
                      const active = unit.selections["extra-salsa-flavor"] === s.id;
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => {
                            const flavor = active ? undefined : s.id;
                            const sel = { ...unit.selections };
                            if (flavor) sel["extra-salsa-flavor"] = flavor;
                            else delete sel["extra-salsa-flavor"];
                            onUpdate({ selections: sel });
                          }}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                            active
                              ? SLOT_ACTIVE.salsa
                              : "bg-gray-100 text-gray-700 hover:bg-gray-200"
                          }`}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          <div>
            <input
              type="text"
              value={unit.notes}
              onChange={(e) => onUpdate({ notes: e.target.value })}
              placeholder="Nota de esta unidad (opcional)"
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-xs focus:outline-none focus:border-[#F58424]"
            />
          </div>
        </div>
      )}
    </div>
  );
}

// ── AddItemModal ──────────────────────────────────────────────────────────────

export default function AddItemModal({ product, initialUnits, onCancel, onConfirm }: Props) {
  const slots = getSlotsForProduct(product.id);
  const extras = getExtrasForProduct(product.id);
  const extraSalsas = getExtraSalsasForProduct(product.id);
  const hasConfig = slots.length > 0 || extras.length > 0;

  const [qty, setQty] = useState(() => initialUnits?.length ?? 1);
  const [units, setUnits] = useState<UnitState[]>(() => {
    if (initialUnits && initialUnits.length > 0) {
      return initialUnits.map(configToState);
    }
    return [emptyUnit()];
  });
  const [collapsed, setCollapsed] = useState<boolean[]>(() =>
    Array.from({ length: initialUnits?.length ?? 1 }, (_, i) => i > 0)
  );

  // ── qty changes ─────────────────────────────────────────────────────────────
  function changeQty(delta: number) {
    const next = Math.max(1, Math.min(10, qty + delta));
    if (next === qty) return;
    setQty(next);
    setUnits((u) => {
      if (next > u.length) {
        const added = Array.from({ length: next - u.length }, emptyUnit);
        return [...u, ...added];
      }
      return u.slice(0, next);
    });
    setCollapsed((c) => {
      if (next > c.length) {
        return [...c, ...Array.from({ length: next - c.length }, () => true)];
      }
      return c.slice(0, next);
    });
  }

  // ── unit update ─────────────────────────────────────────────────────────────
  const updateUnit = useCallback((idx: number, patch: Partial<UnitState>) => {
    setUnits((u) => u.map((unit, i) => i === idx ? { ...unit, ...patch } : unit));
  }, []);

  function applyToAll(idx: number) {
    setUnits((u) => u.map((_, i) => i === idx ? u[idx] : { ...u[idx] }));
    setCollapsed((c) => c.map((_, i) => i === 0 ? false : true));
  }

  function copyFromPrev(idx: number) {
    setUnits((u) => u.map((unit, i) => i === idx ? { ...u[idx - 1] } : unit));
  }

  // ── totals ───────────────────────────────────────────────────────────────────
  const extrasTotal = units.reduce((sum, u) =>
    sum + u.extras.reduce((s, id) => s + extraPrice(product.id, id), 0), 0
  );
  const baseTotal = product.price * qty;
  const grandTotal = parseFloat((baseTotal + extrasTotal).toFixed(2));

  // ── validation ───────────────────────────────────────────────────────────────
  const allComplete = units.slice(0, qty).every((u) => isUnitComplete(u, slots));
  const missingUnit = units.slice(0, qty).findIndex((u) => !isUnitComplete(u, slots));

  // ── confirm ──────────────────────────────────────────────────────────────────
  function handleConfirm() {
    if (!allComplete) {
      // Expand first incomplete unit
      setCollapsed((c) => c.map((_, i) => i === missingUnit ? false : i > 0));
      return;
    }
    onConfirm({
      qty,
      unitConfigs: units.slice(0, qty).map(stateToConfig),
      totalPrice: grandTotal,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[92vh] sm:max-h-[88vh]">

        {/* Header */}
        <div className="flex items-start justify-between px-5 pt-4 pb-3 border-b border-gray-100 shrink-0">
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="text-2xl">{product.emoji}</span>
              <div>
                <h3 className="text-base font-black text-gray-900">{product.name}</h3>
                <p className="text-sm text-[#F58424] font-bold">S/ {product.price.toFixed(2)} c/u</p>
              </div>
            </div>
          </div>
          {/* Qty selector */}
          <div className="flex items-center gap-2 ml-4">
            <button
              type="button"
              onClick={() => changeQty(-1)}
              className="w-8 h-8 rounded-lg bg-gray-100 text-gray-700 font-black text-lg flex items-center justify-center hover:bg-gray-200 active:scale-95"
            >
              −
            </button>
            <span className="w-8 text-center text-lg font-black text-gray-900">{qty}</span>
            <button
              type="button"
              onClick={() => changeQty(+1)}
              className="w-8 h-8 rounded-lg bg-gray-100 text-gray-700 font-black text-lg flex items-center justify-center hover:bg-gray-200 active:scale-95"
            >
              +
            </button>
          </div>
          <button
            type="button"
            onClick={onCancel}
            className="ml-3 p-1.5 text-gray-400 hover:text-gray-600 rounded-lg"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2">
          {hasConfig ? (
            units.slice(0, qty).map((unit, idx) => (
              <UnitSection
                key={idx}
                idx={idx}
                unit={unit}
                slots={slots}
                extras={extras}
                extraSalsas={extraSalsas}
                collapsed={collapsed[idx] ?? false}
                qty={qty}
                productId={product.id}
                onUpdate={(patch) => updateUnit(idx, patch)}
                onToggle={() => setCollapsed((c) => c.map((v, i) => i === idx ? !v : v))}
                onApplyAll={() => applyToAll(idx)}
                onCopyPrev={idx > 0 ? () => copyFromPrev(idx) : null}
              />
            ))
          ) : (
            /* No config needed (bebidas, etc.) — just show notes */
            <div>
              <input
                type="text"
                value={units[0]?.notes ?? ""}
                onChange={(e) => updateUnit(0, { notes: e.target.value })}
                placeholder="Nota (opcional)"
                className="w-full border border-gray-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:border-[#F58424]"
              />
            </div>
          )}

          {/* Validation hint */}
          {hasConfig && !allComplete && missingUnit >= 0 && (
            <p className="text-xs text-red-500 text-center py-1">
              Unidad {missingUnit + 1}: faltan selecciones obligatorias (*)
            </p>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 px-4 pb-4 pt-3 border-t border-gray-100 space-y-2">
          <div className="flex justify-between text-sm text-gray-500">
            <span>{qty} × S/{product.price.toFixed(2)}</span>
            <span>S/{baseTotal.toFixed(2)}</span>
          </div>
          {extrasTotal > 0 && (
            <div className="flex justify-between text-sm text-amber-600">
              <span>Extras</span>
              <span>+S/{extrasTotal.toFixed(2)}</span>
            </div>
          )}
          <div className="flex justify-between font-black text-gray-900 text-base pt-1 border-t border-gray-100">
            <span>Total</span>
            <span className="text-[#F58424]">S/{grandTotal.toFixed(2)}</span>
          </div>
          <button
            type="button"
            onClick={handleConfirm}
            className={`w-full py-3.5 rounded-2xl font-black text-base transition-all ${
              allComplete || !hasConfig
                ? "bg-[#F58424] hover:bg-[#e0761f] active:bg-[#c86a1a] text-white"
                : "bg-gray-200 text-gray-500 cursor-not-allowed"
            }`}
          >
            {allComplete || !hasConfig ? `Agregar al pedido — S/${grandTotal.toFixed(2)}` : "Completa las selecciones"}
          </button>
        </div>
      </div>
    </div>
  );
}
