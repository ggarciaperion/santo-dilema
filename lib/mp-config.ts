// Canonical Mercado Pago configuration.
// Strips surrounding quotes from env var values (a common copy-paste artifact
// that causes "APP_USR-..." to become '"APP_USR-..."', breaking Bearer auth).
// Accepts both MP_ACCESS_TOKEN and MERCADOPAGO_ACCESS_TOKEN as fallback.

function cleanToken(raw: string | undefined): string {
  if (!raw) return "";
  // Remove surrounding single or double quotes (literal chars, not shell meta)
  return raw.replace(/^["']|["']$/g, "");
}

export function getMpAccessToken(): string {
  const raw = process.env.MP_ACCESS_TOKEN ?? process.env.MERCADOPAGO_ACCESS_TOKEN;
  return cleanToken(raw);
}

export function validateMpConfig(): void {
  const token = getMpAccessToken();
  if (!token) {
    throw new Error("Mercado Pago access token not configured. Set MP_ACCESS_TOKEN in environment.");
  }
  // Warn if token still looks wrong (e.g. placeholder)
  if (token.startsWith('"') || token.startsWith("'")) {
    console.warn("⚠️  MP access token starts with a quote character after cleaning — check env var value.");
  }
}
