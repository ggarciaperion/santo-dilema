// ============================================================
// lib/money.ts — Monetary utilities for Santo Dilema
//
// IEEE 754 problem: Math.round(0.29 * 100) = 29 but
//   0.29 * 100 = 28.999... → check fails incorrectly.
// Solution: parseFloat(x.toFixed(2)) === x
//   "0.29" → parseFloat → same float → equal ✓
//   "0.001" → toFixed(2)="0.00" → parseFloat=0 → 0!==0.001 ✓
// ============================================================

export const LIMA_TZ = "America/Lima";

/** Convert decimal amount to integer cents (safe round) */
export function toCents(amount: number): number {
  return Math.round(amount * 100);
}

/** Convert integer cents to decimal amount */
export function fromCents(cents: number): number {
  return cents / 100;
}

/**
 * Validate a monetary payment/total amount:
 * - Finite positive number
 * - At most 2 decimal places (no sub-centavo)
 */
export function isValidAmount(amount: unknown): amount is number {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0) return false;
  return parseFloat(amount.toFixed(2)) === amount;
}

/**
 * Validate a unit cost (precio unitario, costo insumo):
 * Allows up to 4 decimal places for precise ingredient costing.
 */
export function isValidUnitCost(amount: unknown): amount is number {
  if (typeof amount !== "number" || !Number.isFinite(amount) || amount < 0) return false;
  return parseFloat(amount.toFixed(4)) === amount;
}

/** Lima today as YYYY-MM-DD */
export function limaToday(): string {
  return new Date().toLocaleString("sv-SE", { timeZone: LIMA_TZ }).slice(0, 10);
}

/** Convert ISO timestamp to Lima YYYY-MM-DD date */
export function limaDateOf(isoString: string): string {
  return new Date(isoString).toLocaleString("sv-SE", { timeZone: LIMA_TZ }).slice(0, 10);
}

/** Validate YYYY-MM-DD date string */
export function isValidDate(date: unknown): date is string {
  if (typeof date !== "string") return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(date);
}

/** Error message for invalid monetary amounts */
export function amountError(fieldName: string): string {
  return `${fieldName} debe ser un número positivo con máximo 2 decimales`;
}
