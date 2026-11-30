/**
 * /api/mfa — TOTP MFA management and verification
 *
 * GET  ?action=status&username=X  → check if MFA is enabled for user
 * POST {action:"setup"}           → start TOTP setup (returns QR + backup codes)
 * POST {action:"confirm",code}    → confirm TOTP setup with first code
 * POST {action:"verify",code,username,tempToken} → verify TOTP at login
 * POST {action:"disable"}        → disable MFA (requires current TOTP code)
 * POST {action:"regenerate-backup"} → regenerate backup codes (requires TOTP)
 */

import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { logSecurityEvent } from "@/lib/audit-log";
import {
  getTotpState,
  generateTotpSetup,
  confirmTotpSetup,
  verifyTotpCode,
  disableMfa,
  getBackupCodeCount,
} from "@/lib/totp";
import { Redis } from "@upstash/redis";

const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
    : null;

const ADMIN_USERNAME    = process.env.ADMIN_USERNAME    || "";
const TOKEN_SECRET      = process.env.TOKEN_SECRET      || "";

// Temp tokens issued after password check, before MFA completion
// Format: Redis key auth:mfa_pending:{token} = username, TTL 5 min
const MFA_PENDING_TTL = 300; // 5 minutes

import { createHmac, randomBytes } from "crypto";
function issueMfaPendingToken(username: string): string {
  const rand = randomBytes(16).toString("hex");
  const sig  = createHmac("sha256", TOKEN_SECRET).update(rand).digest("hex").slice(0, 8);
  return `${rand}:${sig}`;
}
async function validateMfaPendingToken(token: string): Promise<string | null> {
  if (!redis || !token) return null;
  const username = await redis.get<string>(`auth:mfa_pending:${token}`);
  return username || null;
}

// ── GET — status ──────────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const username = searchParams.get("username") || ADMIN_USERNAME;
  const state = await getTotpState(username);
  const backupCount = state.enabled ? await getBackupCodeCount(username) : 0;
  return NextResponse.json({ enabled: state.enabled, backupCodesRemaining: backupCount });
}

// ── POST — actions ────────────────────────────────────────────────────────────

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const body = await request.json();
  const { action } = body;

  // ── Setup — requires admin auth ────────────────────────────────────────────
  if (action === "setup") {
    const authError = await requireAdmin(request);
    if (authError) return authError;
    const username = body.username || ADMIN_USERNAME;
    const setup = await generateTotpSetup(username);
    await logSecurityEvent("LOGIN_SUCCESS", { ip, user: username, meta: { action: "mfa_setup_started" } });
    return NextResponse.json({
      qrDataUrl:    setup.qrDataUrl,
      backupCodes:  setup.backupCodes,
      secret:       setup.secret, // shown once for manual entry
    });
  }

  // ── Confirm setup ──────────────────────────────────────────────────────────
  if (action === "confirm") {
    const authError = await requireAdmin(request);
    if (authError) return authError;
    const { code, username: usr } = body;
    const username = usr || ADMIN_USERNAME;
    if (!code) return NextResponse.json({ error: "Código requerido" }, { status: 400 });
    const ok = await confirmTotpSetup(username, code);
    if (!ok) {
      await logSecurityEvent("LOGIN_FAILURE", { ip, user: username, meta: { action: "mfa_confirm_fail" } });
      return NextResponse.json({ error: "Código incorrecto. Verifica la hora de tu dispositivo." }, { status: 400 });
    }
    await logSecurityEvent("LOGIN_SUCCESS", { ip, user: username, meta: { action: "mfa_enabled" } });
    return NextResponse.json({ success: true, message: "MFA activado correctamente." });
  }

  // ── Verify at login (no admin token yet — user is mid-login) ──────────────
  if (action === "verify") {
    const { code, tempToken } = body;
    if (!code || !tempToken) return NextResponse.json({ error: "Datos incompletos" }, { status: 400 });

    const username = await validateMfaPendingToken(tempToken);
    if (!username) {
      await logSecurityEvent("LOGIN_FAILURE", { ip, meta: { action: "mfa_verify_expired_token" } });
      return NextResponse.json({ error: "Sesión expirada. Inicia sesión nuevamente." }, { status: 401 });
    }

    const result = await verifyTotpCode(username, code);
    if (!result.valid) {
      await logSecurityEvent("LOGIN_FAILURE", { ip, user: username, meta: { action: "mfa_code_fail" } });
      return NextResponse.json({ error: "Código incorrecto." }, { status: 401 });
    }

    // MFA passed — delete pending token and issue full session token
    if (redis) await redis.del(`auth:mfa_pending:${tempToken}`);

    // Build the final auth token (same format as /api/auth)
    const { createHmac: ch } = await import("crypto");
    const ts = Date.now().toString();
    const payload = `${username}:admin:${ts}`;
    const hmac = ch("sha256", TOKEN_SECRET).update(payload).digest("hex").slice(0, 16);
    const token = Buffer.from(`${payload}:${hmac}`).toString("base64");

    await logSecurityEvent("LOGIN_SUCCESS", { ip, user: username, meta: { action: "mfa_verified", wasBackup: result.wasBackup } });
    return NextResponse.json({ success: true, token, role: "admin", mfaRequired: false });
  }

  // ── Disable MFA ────────────────────────────────────────────────────────────
  if (action === "disable") {
    const authError = await requireAdmin(request);
    if (authError) return authError;
    const { code, username: usr } = body;
    const username = usr || ADMIN_USERNAME;
    if (!code) return NextResponse.json({ error: "Código TOTP requerido para desactivar MFA" }, { status: 400 });
    const result = await verifyTotpCode(username, code);
    if (!result.valid) return NextResponse.json({ error: "Código incorrecto" }, { status: 400 });
    await disableMfa(username);
    await logSecurityEvent("LOGIN_SUCCESS", { ip, user: username, meta: { action: "mfa_disabled" } });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ error: "Acción desconocida" }, { status: 400 });
}

// ── Helper: issue MFA pending token (called from /api/auth after password OK) ─
export { issueMfaPendingToken };
