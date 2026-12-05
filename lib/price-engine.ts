/**
 * price-engine.ts — Backend price authority for Santo Dilema
 *
 * The backend is the ONLY source of truth for all pricing.
 * No price from the frontend is ever trusted.
 *
 * Usage:
 *   const result = await recalculateOrder(completedOrders, deliveryOption, menuPrices, menuDiscounts)
 *   if (result.tampered) { reject request }
 *   use result.trustedTotal as the authoritative totalPrice
 */

import { COMBO_RULES, FIT_PRODUCT_IDS, type ComboRule } from "./combos";

// ── Authorized base prices (server-side catalog) ─────────────────────────────

export const BASE_PRICES: Record<string, number> = {
  // FAT
  "pequeno-dilema":        22.00,
  "chiguan-alitas":        12.00,
  "duo-dilema":            34.00,
  "santo-pecado":          46.00,
  // FIT
  "ensalada-clasica":      18.50,
  "ensalada-proteica":     20.00,
  "ensalada-caesar":       20.00,
  "ensalada-mediterranea": 23.50,
  "cobb-supreme-bowl":     23.50,
  "crispy-chicken-bowl":   22.50,
  "pasta-power-bowl":      22.50,
  // TACO / BURGER
  "taco-duo":              24.90,
  "burger-duo":            19.90,
  "burger-trio":           23.50,
  // BEBIDAS
  "coca-cola":              4.00,
  "inka-cola":              4.00,
  "sprite":                 4.00,
  "fanta":                  4.00,
  "agua-mineral":           4.00,
};

// Authorized delivery costs
const DELIVERY_COSTS: Record<string, number> = {
  "centro":       0,
  "alrededores":  4.00,
  "":             0,
};

// Tolerance: allow ±S/ 0.10 for floating-point rounding
const TOLERANCE = 0.10;

// ── Complement prices ─────────────────────────────────────────────────────────

const COMPLEMENT_PRICES: Record<string, number> = {
  "extra-papas":    5.00,
  "extra-salsa":    3.00,
  "extra-aderezo":  3.00,
  "pollo-grillado": 5.00,
  // Any complement not listed = 0 (free)
};

function getComplementPrice(complementId: string): number {
  if (COMPLEMENT_PRICES[complementId] !== undefined) {
    return COMPLEMENT_PRICES[complementId];
  }
  // "extra-salsa-*" variants
  if (complementId.startsWith("extra-salsa-")) return 3.00;
  return 0;
}

// ── Combo price lookup ────────────────────────────────────────────────────────

function getComboPrice(comboId: string): number | null {
  const rule = COMBO_RULES.find(r => r.id === comboId);
  return rule ? rule.price : null;
}

// ── Main recalculation engine ─────────────────────────────────────────────────

export interface OrderItem {
  productId:    string;
  quantity:     number;
  finalPrice?:  number;    // from frontend — ignored, recalculated
  originalPrice?: number;
  complementIds?: string[];
  comboGroupId?: string;
  comboName?:    string;
  comboPrice?:   number;   // from frontend — verified, not trusted
}

export interface RecalcResult {
  /** Items with authoritative prices filled in */
  trustedItems:  Array<OrderItem & { trustedUnitPrice: number; trustedLineTotal: number }>;
  /** Authoritative total (products + complements + delivery) */
  trustedTotal:  number;
  /** true if the client-submitted total deviates more than TOLERANCE */
  tampered:      boolean;
  /** Human-readable description of discrepancy for audit log */
  discrepancy:   string | null;
}

export async function recalculateOrder(
  completedOrders: OrderItem[],
  deliveryOption:  string,
  menuPrices:      Record<string, number>,   // admin-set custom prices (override)
  menuDiscounts:   Record<string, number>,   // admin-set discounts (override)
  clientTotal:     number,
): Promise<RecalcResult> {

  // Track combo groups: group -> comboPrice (use the first seen comboPrice per group)
  const comboGroups: Record<string, { comboPrice: number; itemCount: number; counted: boolean }> = {};

  // First pass: index combo groups
  for (const item of completedOrders) {
    if (item.comboGroupId && !comboGroups[item.comboGroupId]) {
      // Resolve combo price from server catalog
      // comboName maps to combo rule id via name lookup
      const comboRule = COMBO_RULES.find(r =>
        r.name === item.comboName || r.id === item.comboGroupId
      );
      const authorizedComboPrice = comboRule ? comboRule.price : null;
      comboGroups[item.comboGroupId] = {
        comboPrice:  authorizedComboPrice ?? 0,
        itemCount:   completedOrders.filter(i => i.comboGroupId === item.comboGroupId).length,
        counted:     false,
      };
    }
  }

  let subtotal = 0;
  const trustedItems: RecalcResult["trustedItems"] = [];

  for (const item of completedOrders) {
    if (!item.productId) continue;
    const qty = Math.max(1, Math.floor(Number(item.quantity) || 1));

    let unitPrice: number;

    if (item.comboGroupId && comboGroups[item.comboGroupId]) {
      const group = comboGroups[item.comboGroupId];
      if (!group.counted) {
        // Charge the full combo price once for the entire group
        unitPrice = group.comboPrice / group.itemCount;
        // We'll add the full combo price only on the first item
        unitPrice = group.comboPrice;
        group.counted = true;
      } else {
        // Subsequent items in the same combo group: price already counted
        unitPrice = 0;
      }
    } else {
      // 1. Admin override discount (menu-discounts) takes priority
      // 2. Then admin custom price (menu-prices)
      // 3. Then base catalog price
      if (menuDiscounts[item.productId] > 0) {
        unitPrice = menuDiscounts[item.productId];
      } else if (menuPrices[item.productId] > 0) {
        unitPrice = menuPrices[item.productId];
      } else {
        unitPrice = BASE_PRICES[item.productId] ?? 0;
      }
      unitPrice = unitPrice * qty;
    }

    // Add complement prices
    let complementTotal = 0;
    for (const cId of (item.complementIds || [])) {
      complementTotal += getComplementPrice(cId) * qty;
    }

    const lineTotal = unitPrice + complementTotal;
    subtotal += lineTotal;

    trustedItems.push({
      ...item,
      trustedUnitPrice: unitPrice,
      trustedLineTotal: lineTotal,
    });
  }

  // Delivery cost
  const trustedDelivery = DELIVERY_COSTS[deliveryOption] ?? 0;
  const trustedTotal = parseFloat((subtotal + trustedDelivery).toFixed(2));

  // Compare with client-submitted total
  const diff = Math.abs(trustedTotal - clientTotal);
  const tampered = diff > TOLERANCE;

  const discrepancy = tampered
    ? `Client sent S/${clientTotal.toFixed(2)}, server calculated S/${trustedTotal.toFixed(2)} (diff: S/${diff.toFixed(2)})`
    : null;

  return { trustedItems, trustedTotal, tampered, discrepancy };
}
