// ============================================================
// RUC UTILS — Validación de RUC peruano
// SUNAT check-digit algorithm
// ============================================================

const WEIGHTS = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
const VALID_PREFIXES = ["10", "15", "16", "17", "20"];

export interface RucValidation {
  valid: boolean;
  error?: string;
}

/**
 * Validates a Peruvian RUC number.
 * Rules:
 *  - Must be exactly 11 digits
 *  - First 2 digits must be 10, 15, 16, 17 or 20
 *  - Check digit (last digit) must match SUNAT algorithm
 */
export function validateRuc(ruc: string): RucValidation {
  const clean = ruc.replace(/\D/g, "");

  if (clean.length !== 11) {
    return { valid: false, error: "El RUC debe tener 11 dígitos" };
  }

  if (!VALID_PREFIXES.some((p) => clean.startsWith(p))) {
    return { valid: false, error: "RUC inválido (prefijo no reconocido)" };
  }

  const digits = clean.split("").map(Number);
  const sum = WEIGHTS.reduce((acc, w, i) => acc + w * digits[i], 0);
  const remainder = sum % 11;
  let cd = 11 - remainder;
  if (cd === 11) cd = 0;
  if (cd === 10) cd = 1;

  if (cd !== digits[10]) {
    return { valid: false, error: "RUC inválido (dígito verificador incorrecto)" };
  }

  return { valid: true };
}

/**
 * Quick boolean check (no error message).
 */
export function isValidRuc(ruc: string): boolean {
  return validateRuc(ruc).valid;
}

/**
 * Formats RUC with hyphens for display: 20-10017168-7
 * (not an official format, just for readability)
 */
export function formatRuc(ruc: string): string {
  const clean = ruc.replace(/\D/g, "");
  if (clean.length !== 11) return ruc;
  return clean;
}
