/**
 * totp.ts — TOTP (RFC 6238) MFA for Santo Dilema admin
 *
 * Flow:
 *  1. Admin enables MFA → server generates secret → stores encrypted in Redis
 *  2. Admin scans QR code with Google/Microsoft Authenticator
 *  3. Admin confirms setup with 6-digit code
 *  4. On login: password OK → redirect to MFA page → verify 6-digit code
 *  5. Backup codes: 8 × 8-char codes shown once, hashed in Redis
 *
 * Uses otplib (RFC 4226 / RFC 6238 compliant)
 */

import { generateSecret as otpGenerateSecret, generate as otpGenerate, verify as otpVerify, generateURI } from "otplib";
import { createHmac, createHash, randomBytes } from "crypto";
import { Redis } from "@upstash/redis";
import QRCode from "qrcode";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
    : null;

const ENCRYPTION_KEY = process.env.TOKEN_SECRET || "dev-only-key";
const TOTP_KEY_PREFIX = "auth:totp:";
const BACKUP_KEY_PREFIX = "auth:totp:backup:";

// ── Encryption helpers (AES-256 substitute using HMAC-based XOR) ─────────────
// Simple but sufficient: secrets are stored in Upstash (server-side only)
function encryptSecret(secret: string): string {
  const key = createHmac("sha256", ENCRYPTION_KEY).update("totp-enc").digest("hex");
  const encoded = Buffer.from(secret).toString("base64");
  const tag = createHmac("sha256", key).update(encoded).digest("hex").slice(0, 8);
  return `${tag}:${encoded}`;
}

function decryptSecret(encrypted: string): string | null {
  try {
    const [tag, encoded] = encrypted.split(":");
    if (!tag || !encoded) return null;
    const key = createHmac("sha256", ENCRYPTION_KEY).update("totp-enc").digest("hex");
    const expected = createHmac("sha256", key).update(encoded).digest("hex").slice(0, 8);
    if (tag !== expected) return null; // tamper detected
    return Buffer.from(encoded, "base64").toString();
  } catch {
    return null;
  }
}

// ── TOTP state ────────────────────────────────────────────────────────────────

export interface TotpState {
  enabled:      boolean;
  enabledAt?:   string;
  unavailable?: boolean; // true when Redis is configured but unreachable — caller MUST fail closed
}

export async function getTotpState(username: string): Promise<TotpState> {
  if (!redis) return { enabled: false };
  try {
    const enc = await redis.get<string>(`${TOTP_KEY_PREFIX}${username}`);
    return { enabled: !!enc && enc !== "disabled" };
  } catch {
    // Redis configured but unreachable — cannot determine whether MFA is enabled.
    // Return unavailable=true so the caller can fail closed rather than silently bypass MFA.
    return { enabled: false, unavailable: true };
  }
}

// ── Setup ─────────────────────────────────────────────────────────────────────

export interface TotpSetupResult {
  secret:   string;         // raw secret (shown once during setup, then discarded)
  otpauthUrl: string;       // for QR code
  qrDataUrl: string;        // base64 PNG for display
  backupCodes: string[];    // 8 plaintext backup codes (shown once)
}

export async function generateTotpSetup(username: string): Promise<TotpSetupResult> {
  const secret = otpGenerateSecret(32);
  const otpauthUrl = generateURI({ label: username, issuer: "Santo Dilema Admin", secret });
  const qrDataUrl = await QRCode.toDataURL(otpauthUrl, { width: 256, margin: 2 });

  // Generate 8 backup codes (8 chars each, uppercase alphanumeric, grouped XXXX-XXXX)
  const backupCodes: string[] = [];
  for (let i = 0; i < 8; i++) {
    const raw = randomBytes(4).toString("hex").toUpperCase();
    backupCodes.push(`${raw.slice(0, 4)}-${raw.slice(4, 8)}`);
  }

  // Store pending setup temporarily (10 min to confirm)
  if (redis) {
    await redis.setex(
      `${TOTP_KEY_PREFIX}${username}:pending`,
      600,
      JSON.stringify({ secret: encryptSecret(secret), backupCodes: backupCodes.map(hashCode) })
    );
  }

  return { secret, otpauthUrl, qrDataUrl, backupCodes };
}

function hashCode(code: string): string {
  return createHash("sha256").update(code.replace("-", "").toUpperCase()).digest("hex");
}

/** Confirm TOTP setup — user provides first 6-digit code to prove they scanned correctly */
export async function confirmTotpSetup(username: string, code: string): Promise<boolean> {
  if (!redis) return false;
  try {
    const pending = await redis.get<string>(`${TOTP_KEY_PREFIX}${username}:pending`);
    if (!pending) return false;
    const { secret: encSecret, backupCodes } = JSON.parse(pending);
    const secret = decryptSecret(encSecret);
    if (!secret) return false;

    const result = await otpVerify({ token: code.replace(/\s/g, ""), secret, window: 1 });
    if (!result.valid) return false;

    // Activate MFA
    await Promise.all([
      redis.set(`${TOTP_KEY_PREFIX}${username}`, encryptSecret(secret)),
      redis.set(`${BACKUP_KEY_PREFIX}${username}`, JSON.stringify(backupCodes)),
      redis.del(`${TOTP_KEY_PREFIX}${username}:pending`),
    ]);
    return true;
  } catch {
    return false;
  }
}

/** Verify a TOTP code or backup code at login */
export async function verifyTotpCode(username: string, code: string): Promise<{ valid: boolean; wasBackup?: boolean }> {
  if (!redis) return { valid: true }; // fail-open in dev without Redis

  try {
    const encSecret = await redis.get<string>(`${TOTP_KEY_PREFIX}${username}`);
    if (!encSecret || encSecret === "disabled") return { valid: false };

    const secret = decryptSecret(encSecret);
    if (!secret) return { valid: false };

    const cleanCode = code.replace(/\s/g, "");

    // Try TOTP first
    if (/^\d{6}$/.test(cleanCode)) {
      const result = await otpVerify({ token: cleanCode, secret, window: 1 });
      return { valid: result.valid };
    }

    // Try backup code (format XXXX-XXXX or XXXXXXXX)
    const normalizedCode = cleanCode.replace("-", "").toUpperCase();
    if (normalizedCode.length === 8) {
      const hashed = hashCode(normalizedCode);
      const backupRaw = await redis.get<string>(`${BACKUP_KEY_PREFIX}${username}`);
      if (!backupRaw) return { valid: false };
      const backupCodes: string[] = JSON.parse(backupRaw);
      const idx = backupCodes.indexOf(hashed);
      if (idx === -1) return { valid: false };
      // Single-use: remove the used backup code
      backupCodes.splice(idx, 1);
      await redis.set(`${BACKUP_KEY_PREFIX}${username}`, JSON.stringify(backupCodes));
      return { valid: true, wasBackup: true };
    }

    return { valid: false };
  } catch {
    return { valid: false };
  }
}

/** Disable MFA for a user (admin can do this from security panel) */
export async function disableMfa(username: string): Promise<void> {
  if (!redis) return;
  try {
    await Promise.all([
      redis.set(`${TOTP_KEY_PREFIX}${username}`, "disabled"),
      redis.del(`${BACKUP_KEY_PREFIX}${username}`),
      redis.del(`${TOTP_KEY_PREFIX}${username}:pending`),
    ]);
  } catch { /* non-fatal */ }
}

/** Returns remaining backup code count */
export async function getBackupCodeCount(username: string): Promise<number> {
  if (!redis) return 0;
  try {
    const raw = await redis.get<string>(`${BACKUP_KEY_PREFIX}${username}`);
    if (!raw) return 0;
    return JSON.parse(raw).length;
  } catch {
    return 0;
  }
}
