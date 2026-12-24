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

export const ENSALADA_OPTIONS = [
  { id: "ensalada-clasica",      name: "Clásica Fresh Bowl" },
  { id: "ensalada-proteica",     name: "César Power Bowl" },
  { id: "ensalada-caesar",       name: "Protein Fit Bowl" },
  { id: "ensalada-mediterranea", name: "Tuna Fresh Bowl" },
];

// ── Paid extras per product ───────────────────────────────────────────────────
export type ExtraDef = { id: string; name: string; price: number };

export const EXTRAS_BY_PRODUCT: Record<string, ExtraDef[]> = {
  "pequeno-dilema":        [{ id: "extra-papas", name: "Extra papas", price: 5.00 }, { id: "extra-salsa", name: "Extra salsa", price: 3.00 }],
  "duo-dilema":            [{ id: "extra-papas", name: "Extra papas", price: 5.00 }, { id: "extra-salsa", name: "Extra salsa", price: 3.00 }],
  "santo-pecado":          [{ id: "extra-papas", name: "Extra papas", price: 5.00 }, { id: "extra-salsa", name: "Extra salsa", price: 3.00 }],
  "chiguan-alitas":        [{ id: "extra-papas", name: "Extra papas", price: 5.00 }, { id: "extra-salsa", name: "Extra salsa", price: 3.00 }],
  "taco-duo":              [{ id: "extra-salsa", name: "Extra salsa", price: 3.00 }],
  "burger-duo":            [{ id: "extra-papas", name: "Extra papas", price: 5.00 }],
  "burger-trio":           [{ id: "extra-papas", name: "Extra papas", price: 5.00 }],
  "ensalada-clasica":      [{ id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }, { id: "pollo-grillado", name: "Pollo grillado", price: 5.00 }],
  "ensalada-proteica":     [{ id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }, { id: "pollo-grillado", name: "Pollo grillado", price: 5.00 }],
  "ensalada-caesar":       [{ id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }, { id: "pollo-grillado", name: "Pollo grillado", price: 5.00 }],
  "ensalada-mediterranea": [{ id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }, { id: "pollo-grillado", name: "Pollo grillado", price: 5.00 }],
  "cobb-supreme-bowl":     [{ id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }, { id: "pollo-grillado", name: "Pollo grillado", price: 5.00 }],
  "crispy-chicken-bowl":   [{ id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }],
  "pasta-power-bowl":      [{ id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }, { id: "pollo-grillado", name: "Pollo grillado", price: 5.00 }],
  "combo-chiguan":         [{ id: "extra-papas", name: "Extra papas", price: 5.00 }],
  "combo-perfecto":        [{ id: "extra-papas", name: "Extra papas", price: 5.00 }, { id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }],
  "combo-especial":        [{ id: "extra-papas", name: "Extra papas", price: 5.00 }],
  "combo-placer":          [{ id: "extra-papas", name: "Extra papas", price: 5.00 }],
  "combo-alitas":          [{ id: "extra-papas", name: "Extra papas", price: 5.00 }, { id: "extra-salsa", name: "Extra salsa", price: 3.00 }],
  "combo-santo-dilema":    [{ id: "extra-papas", name: "Extra papas", price: 5.00 }, { id: "extra-aderezo", name: "Extra aderezo", price: 3.00 }],
};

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
    case "chiguan-alitas":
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
        { key: "salsa", label: "Pequeño Dilema — Salsa",    type: "salsa", required: true },
        { key: "taco1", label: "Dúo Tacos — Taco 1",        type: "taco",  required: true },
        { key: "taco2", label: "Dúo Tacos — Taco 2",        type: "taco",  required: true },
        { key: "side",  label: "Acompañamiento (Tacos)",     type: "side",  required: true },
      ];
    case "combo-placer":
      return [
        { key: "salsa",   label: "Alitas — Salsa",           type: "salsa",  required: true },
        { key: "burger1", label: "Trío Burgers — Burger 1",  type: "burger", required: true },
        { key: "burger2", label: "Trío Burgers — Burger 2",  type: "burger", required: true },
        { key: "burger3", label: "Trío Burgers — Burger 3",  type: "burger", required: true },
      ];
    case "combo-alitas":
      return [
        { key: "salsa1", label: "Pequeño Dilema — Salsa",   type: "salsa", required: true },
        { key: "salsa2", label: "Dúo Dilema — Salsa 1",     type: "salsa", required: true },
        { key: "salsa3", label: "Dúo Dilema — Salsa 2",     type: "salsa", required: true },
      ];
    case "combo-santo-dilema":
      return [
        { key: "salsa1",   label: "Dúo Dilema — Salsa 1",   type: "salsa",    required: true },
        { key: "salsa2",   label: "Dúo Dilema — Salsa 2",   type: "salsa",    required: true },
        { key: "taco1",    label: "Dúo Tacos — Taco 1",     type: "taco",     required: true },
        { key: "taco2",    label: "Dúo Tacos — Taco 2",     type: "taco",     required: true },
        { key: "side",     label: "Acompañamiento (Tacos)", type: "side",     required: true },
        { key: "ensalada", label: "Ensalada",                type: "ensalada", required: true },
      ];
    default:
      return []; // bebidas, ensaladas/bowls standalone — no required slots
  }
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
  slots: SlotDef[]
): string {
  return slots
    .map((s) => {
      const val = selections[s.key];
      if (!val) return null;
      const opt = getOptionsForSlot(s.type).find((o) => o.id === val);
      return opt?.name ?? val;
    })
    .filter(Boolean)
    .join(" · ");
}

// Extra price lookup
export function extraPrice(productId: string, extraId: string): number {
  return EXTRAS_BY_PRODUCT[productId]?.find((e) => e.id === extraId)?.price ?? 0;
}
