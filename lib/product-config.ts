// ── Centralized product customization config ─────────────────────────────────
// Single source of truth for salsas, flavors, slots, and extras.
// Used by VentaRapida (admin POS), AddItemModal, and admin/page.tsx backdate.

export const WING_SALSAS = [
  { id: "barbecue",        name: "BBQ ahumada" },
  { id: "buffalo-picante", name: "Santo Picante" },
  { id: "ahumada",         name: "Acevichada Imperial" },
  { id: "parmesano-ajo",   name: "Crispy Celestial" },
  { id: "anticuchos",      name: "Parrillera" },
  { id: "honey-mustard",   name: "Honey Mustard" },
  { id: "teriyaki",        name: "Oriental Teriyaki" },
  { id: "macerichada",     name: "Sweet & Sour" },
];

// Combo Chiguan — Parrillera no disponible
const WING_SALSAS_NO_PARRILLERA = WING_SALSAS.filter((s) => s.id !== "anticuchos");

export const TACO_FLAVORS = [
  { id: "santo-crujiente", name: "Crunch Supreme" },
  { id: "tex-dilema",      name: "Tex Supreme" },
  { id: "santo-bacon",     name: "Bacon Deluxe" },
];

export const BURGER_FLAVORS = [
  { id: "santo-smash",        name: "Santo Smash" },
  { id: "bacon-pecado",       name: "Bacon Pecado" },
  { id: "chicken-grill",      name: "Chicken Grill" },
  { id: "dilema-veggie",      name: "Dilema Veggie" },
  { id: "marina-crunch",      name: "Marina Crunch" },
  { id: "tentacion-tropical", name: "Tentación Tropical" },
];

export const TACO_SIDES = [
  { id: "papas-fritas", name: "Papas fritas" },
  { id: "nachos",       name: "Nachos" },
];

// All 7 ensaladas/bowls available for combo slot selection
export const ENSALADA_OPTIONS = [
  { id: "ensalada-clasica",      name: "Clásica Fresh Bowl" },
  { id: "ensalada-proteica",     name: "César Power Bowl" },
  { id: "ensalada-caesar",       name: "Protein Fit Bowl" },
  { id: "ensalada-mediterranea", name: "Tuna Fresh Bowl" },
  { id: "cobb-supreme-bowl",     name: "Cobb Supreme Bowl" },
  { id: "crispy-chicken-bowl",   name: "Crispy Chicken Bowl" },
  { id: "pasta-power-bowl",      name: "Pasta Power Bowl" },
];

// ── Paid extras per product ───────────────────────────────────────────────────
// For combos, use getExtrasForProduct() which applies composition rules.
export type ExtraDef = { id: string; name: string; price: number };

const E_PAPAS:   ExtraDef = { id: "extra-papas",   name: "Extra papas",   price: 5.00 };
const E_SALSA:   ExtraDef = { id: "extra-salsa",   name: "Extra salsa",   price: 3.00 };
const E_ADEREZO: ExtraDef = { id: "extra-aderezo", name: "Extra aderezo", price: 3.00 };
const E_POLLO:   ExtraDef = { id: "pollo-grillado",name: "Pollo grillado",price: 5.00 };

export const EXTRAS_BY_PRODUCT: Record<string, ExtraDef[]> = {
  // Alitas
  "pequeno-dilema":        [E_PAPAS, E_SALSA],
  "duo-dilema":            [E_PAPAS, E_SALSA],
  "santo-pecado":          [E_PAPAS, E_SALSA],
  // Tacos (papas incluidas en precio — no cobrar extra)
  "taco-duo":              [E_SALSA],
  // Burgers
  "burger-duo":            [E_PAPAS],
  "burger-trio":           [E_PAPAS],
  // Ensaladas / Bowls
  "ensalada-clasica":      [E_ADEREZO, E_POLLO],
  "ensalada-proteica":     [E_ADEREZO, E_POLLO],
  "ensalada-caesar":       [E_ADEREZO, E_POLLO],
  "ensalada-mediterranea": [E_ADEREZO, E_POLLO],
  "cobb-supreme-bowl":     [E_ADEREZO, E_POLLO],
  "crispy-chicken-bowl":   [E_ADEREZO],
  "pasta-power-bowl":      [E_ADEREZO, E_POLLO],
};

// ── Dynamic extras for combos (composition-based rules) ───────────────────────
// Rule A: combo has alitas  → extra-papas + extra-salsa (with flavor selector)
// Rule B: combo has ensalada → extra-aderezo
// Rule C: both              → all three
const COMBOS_WITH_ALITAS  = new Set(["combo-chiguan","combo-perfecto","combo-especial","combo-placer","combo-alitas","combo-santo-dilema"]);
const COMBOS_WITH_ENSALADA = new Set(["combo-perfecto","combo-santo-dilema"]);

export function getExtrasForProduct(productId: string): ExtraDef[] {
  if (COMBOS_WITH_ALITAS.has(productId)) {
    const extras: ExtraDef[] = [E_PAPAS, E_SALSA];
    if (COMBOS_WITH_ENSALADA.has(productId)) extras.push(E_ADEREZO);
    return extras;
  }
  return EXTRAS_BY_PRODUCT[productId] ?? [];
}

// Salsas available for extra-salsa flavor sub-selector
// combo-chiguan excludes Parrillera; non-combos return [] (no sub-selector needed)
export function getExtraSalsasForProduct(productId: string): { id: string; name: string }[] {
  if (productId === "combo-chiguan") return WING_SALSAS_NO_PARRILLERA;
  if (COMBOS_WITH_ALITAS.has(productId)) return WING_SALSAS;
  return []; // standalone alitas already have main salsa slots; no sub-selector needed
}

// ── Slot definitions ──────────────────────────────────────────────────────────
export type SlotType = "salsa" | "taco" | "burger" | "side" | "ensalada";
export interface SlotDef {
  key: string;
  label: string;
  type: SlotType;
  required: boolean;
}

export function getSlotsForProduct(productId: string): SlotDef[] {
  switch (productId) {
    case "pequeno-dilema":
      return [{ key: "salsa", label: "Salsa", type: "salsa", required: true }];
    case "duo-dilema":
      return [
        { key: "salsa1", label: "Salsa 1", type: "salsa", required: true },
        { key: "salsa2", label: "Salsa 2", type: "salsa", required: true },
      ];
    case "santo-pecado":
      return [
        { key: "salsa1", label: "Salsa 1", type: "salsa", required: true },
        { key: "salsa2", label: "Salsa 2", type: "salsa", required: true },
        { key: "salsa3", label: "Salsa 3", type: "salsa", required: true },
      ];
    case "taco-duo":
      return [
        { key: "taco1", label: "Taco 1", type: "taco", required: true },
        { key: "taco2", label: "Taco 2", type: "taco", required: true },
        { key: "side",  label: "Acompañamiento", type: "side", required: true },
      ];
    case "burger-duo":
      return [
        { key: "burger1", label: "Burger 1", type: "burger", required: true },
        { key: "burger2", label: "Burger 2", type: "burger", required: true },
      ];
    case "burger-trio":
      return [
        { key: "burger1", label: "Burger 1", type: "burger", required: true },
        { key: "burger2", label: "Burger 2", type: "burger", required: true },
        { key: "burger3", label: "Burger 3", type: "burger", required: true },
      ];
    case "combo-chiguan":
      return [{ key: "salsa", label: "Alitas — Salsa", type: "salsa", required: true }];
    case "combo-perfecto":
      return [
        { key: "salsa",    label: "Pequeño Dilema — Salsa", type: "salsa",    required: true },
        { key: "ensalada", label: "Ensalada",                type: "ensalada", required: true },
      ];
    case "combo-especial":
      return [
        { key: "salsa", label: "Pequeño Dilema — Salsa",  type: "salsa", required: true },
        { key: "taco1", label: "Dúo Tacos — Taco 1",      type: "taco",  required: true },
        { key: "taco2", label: "Dúo Tacos — Taco 2",      type: "taco",  required: true },
        { key: "side",  label: "Acompañamiento (Tacos)",   type: "side",  required: true },
      ];
    case "combo-placer":
      return [
        { key: "salsa",   label: "Alitas — Salsa",          type: "salsa",  required: true },
        { key: "burger1", label: "Trío Burgers — Burger 1", type: "burger", required: true },
        { key: "burger2", label: "Trío Burgers — Burger 2", type: "burger", required: true },
        { key: "burger3", label: "Trío Burgers — Burger 3", type: "burger", required: true },
      ];
    case "combo-alitas":
      return [
        { key: "salsa1", label: "Pequeño Dilema — Salsa",  type: "salsa", required: true },
        { key: "salsa2", label: "Dúo Dilema — Salsa 1",    type: "salsa", required: true },
        { key: "salsa3", label: "Dúo Dilema — Salsa 2",    type: "salsa", required: true },
      ];
    case "combo-santo-dilema":
      return [
        { key: "salsa1",   label: "Dúo Dilema — Salsa 1",  type: "salsa",    required: true },
        { key: "salsa2",   label: "Dúo Dilema — Salsa 2",  type: "salsa",    required: true },
        { key: "taco1",    label: "Dúo Tacos — Taco 1",    type: "taco",     required: true },
        { key: "taco2",    label: "Dúo Tacos — Taco 2",    type: "taco",     required: true },
        { key: "side",     label: "Acompañamiento (Tacos)", type: "side",     required: true },
        { key: "ensalada", label: "Ensalada",               type: "ensalada", required: true },
      ];
    default:
      return []; // bebidas, ensaladas/bowls standalone — no required slots
  }
}

// Returns slot options, applying product-specific overrides (e.g. combo-chiguan excludes Parrillera)
export function getSlotOptions(slot: SlotDef, productId: string): { id: string; name: string }[] {
  if (slot.type === "salsa" && productId === "combo-chiguan") return WING_SALSAS_NO_PARRILLERA;
  return getOptionsForSlot(slot.type);
}

export function getOptionsForSlot(type: SlotType): { id: string; name: string }[] {
  switch (type) {
    case "salsa":    return WING_SALSAS;
    case "taco":     return TACO_FLAVORS;
    case "burger":   return BURGER_FLAVORS;
    case "side":     return TACO_SIDES;
    case "ensalada": return ENSALADA_OPTIONS;
  }
}

// ── Unit summary for cart display ─────────────────────────────────────────────
export function formatUnitSummary(
  selections: Record<string, string>,
  slots: SlotDef[],
  productId?: string
): string {
  const parts = slots
    .map((s) => {
      const val = selections[s.key];
      if (!val) return null;
      const opts = productId ? getSlotOptions(s, productId) : getOptionsForSlot(s.type);
      return opts.find((o) => o.id === val)?.name ?? val;
    })
    .filter(Boolean) as string[];

  // Append extra-salsa flavor if present
  if (selections["extra-salsa-flavor"]) {
    const flavor = WING_SALSAS.find((s) => s.id === selections["extra-salsa-flavor"])?.name;
    if (flavor) parts.push(`+Salsa: ${flavor}`);
  }

  return parts.join(" · ");
}

// Extra price lookup
export function extraPrice(productId: string, extraId: string): number {
  return getExtrasForProduct(productId).find((e) => e.id === extraId)?.price ?? 0;
}
