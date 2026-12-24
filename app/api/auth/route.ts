import { NextResponse } from "next/server";
import { createHmac, randomBytes } from "crypto";
import { Redis } from "@upstash/redis";
import { logSecurityEvent } from "@/lib/audit-log";
import { revokeAllSessions } from "@/lib/admin-auth";
import { getTotpState } from "@/lib/totp";

// Redis for brute-force protection
const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
    : null;

// Brute-force: max 5 failed attempts per IP per 15 minutes
const MAX_FAIL_ATTEMPTS = 5;
const FAIL_WINDOW_SEC   = 15 * 60; // 15 minutes

async function checkBruteForce(ip: string): Promise<boolean> {
  if (!redis) return true; // allow in dev
  try {
    const key = `auth:fail:${ip}`;
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, FAIL_WINDOW_SEC);
    return count <= MAX_FAIL_ATTEMPTS;
  } catch {
    return true; // fail open if Redis unreachable — don't block login
  }
}

async function resetBruteForce(ip: string): Promise<void> {
  if (!redis) return;
  try {
    await redis.del(`auth:fail:${ip}`);
  } catch { /* non-fatal */ }
}

// Credentials — set via Vercel environment variables (never hardcode here)
const ADMIN_USERNAME    = process.env.ADMIN_USERNAME    || "";
const ADMIN_PASSWORD    = process.env.ADMIN_PASSWORD    || "";
const OPERATOR_USERNAME = process.env.OPERATOR_USERNAME || "";
const OPERATOR_PASSWORD = process.env.OPERATOR_PASSWORD || "";
// TOKEN_SECRET: changing this value instantly invalidates ALL existing sessions
const TOKEN_SECRET = process.env.TOKEN_SECRET || "";

type Role = "admin" | "operator";

function sign(payload: string): string {
  return createHmac("sha256", TOKEN_SECRET).update(payload).digest("hex").slice(0, 16);
}

// Token format: base64(username:role:timestamp:hmac)
// Tokens expire after 12 hours
const TOKEN_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function decodeToken(token: string): { username: string; role: Role } | null {
  try {
    const decoded = Buffer.from(token, "base64").toString();
    const parts = decoded.split(":");
    // v2: username:role:timestamp:hmac (4 parts)
    if (parts.length === 4) {
      const [username, role, timestamp, hmac] = parts;
      if (role !== "admin" && role !== "operator") return null;
      // Bind username to role — operator cannot claim admin role
      if (role === "admin"    && username !== ADMIN_USERNAME)    return null;
      if (role === "operator" && username !== OPERATOR_USERNAME) return null;
      const expected = sign(`${username}:${role}:${timestamp}`);
      if (hmac !== expected) return null;
      // Check token age
      const issuedAt = parseInt(timestamp, 10);
      if (isNaN(issuedAt) || Date.now() - issuedAt > TOKEN_MAX_AGE_MS) return null;
      return { username, role: role as Role };
    }
    // v1 tokens (no hmac) — always rejected now for security
    return null;
  } catch {
    return null;
  }
}

function makeToken(username: string, role: Role): string {
  const ts = Date.now().toString();
  const payload = `${username}:${role}:${ts}`;
  const hmac = sign(payload);
  return Buffer.from(`${payload}:${hmac}`).toString("base64");
}

// POST - Login
export async function POST(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  try {
    // FAIL-CLOSED: refuse all logins if env vars are not fully configured
    if (!TOKEN_SECRET || !ADMIN_USERNAME || !ADMIN_PASSWORD || !OPERATOR_USERNAME || !OPERATOR_PASSWORD) {
      await logSecurityEvent("LOGIN_BLOCKED", { ip, meta: { reason: "env_vars_missing" } });
      return NextResponse.json({ error: "Sistema en mantenimiento" }, { status: 503 });
    }

    const body = await request.json();
    const { username, password } = body;

    if (!username || !password) {
      return NextResponse.json({ error: "Usuario y contraseña son requeridos" }, { status: 400 });
    }

    // Brute-force protection
    const allowed = await checkBruteForce(ip);
    if (!allowed) {
      await logSecurityEvent("LOGIN_BLOCKED", { ip, meta: { reason: "brute_force", attempted_user: username } });
      return NextResponse.json(
        { error: "Demasiados intentos fallidos. Espera 15 minutos antes de intentar de nuevo." },
        { status: 429 }
      );
    }

    if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
      await resetBruteForce(ip);
      // Check if MFA is enabled — if so, issue temp token and require TOTP step
      const mfaState = await getTotpState(username);
      // FAIL CLOSED: if Redis is unreachable we cannot verify MFA state.
      // Block login rather than silently bypass 2FA.
      if (mfaState.unavailable) {
        await logSecurityEvent("LOGIN_BLOCKED", { ip, user: username, meta: { reason: "mfa_state_unavailable" } });
        return NextResponse.json(
          { error: "Sistema de verificación temporalmente no disponible. Reintente en unos minutos." },
          { status: 503 }
        );
      }
      if (mfaState.enabled) {
        // Issue short-lived MFA pending token (5 min TTL)
        const tempToken = randomBytes(16).toString("hex") + ":" +
          createHmac("sha256", TOKEN_SECRET).update(randomBytes(16).toString("hex")).digest("hex").slice(0, 8);
        if (redis) { try { await redis.setex(`auth:mfa_pending:${tempToken}`, 300, username); } catch { /* non-fatal */ } }
        await logSecurityEvent("LOGIN_SUCCESS", { ip, user: username, meta: { action: "password_ok_mfa_required" } });
        return NextResponse.json({ success: true, mfaRequired: true, tempToken, role: "admin" });
      }
      await logSecurityEvent("LOGIN_SUCCESS", { ip, user: username });
      return NextResponse.json({
        success: true,
        token: makeToken(username, "admin"),
        role: "admin",
        message: "Login exitoso",
      });
    }

    if (username === OPERATOR_USERNAME && password === OPERATOR_PASSWORD) {
      await resetBruteForce(ip);
      await logSecurityEvent("LOGIN_SUCCESS", { ip, user: username });
      return NextResponse.json({
        success: true,
        token: makeToken(username, "operator"),
        role: "operator",
        message: "Login exitoso",
      });
    }

    await logSecurityEvent("LOGIN_FAILURE", { ip, meta: { attempted_user: username } });
    return NextResponse.json({ error: "Credenciales inválidas" }, { status: 401 });
  } catch (error) {
    console.error("Error en login:", error);
    return NextResponse.json({ error: "Error en el servidor" }, { status: 500 });
  }
}

// DELETE - Revocar todas las sesiones (admin emergency action)
// Requires a valid admin token to perform — invalidates all tokens issued before now
export async function DELETE(request: Request) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const decoded = decodeToken(token);
  if (!decoded || decoded.role !== "admin") {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  await revokeAllSessions();
  await logSecurityEvent("UNAUTHORIZED_ACCESS", { ip, user: decoded.username, meta: { action: "revoke_all_sessions" } });
  return NextResponse.json({ success: true, message: "Todas las sesiones han sido revocadas." });
}

// GET - Verificar sesión
export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const token = searchParams.get("token");

    if (!token) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    const decoded = decodeToken(token);
    if (!decoded) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }

    // Verify username matches known accounts
    if (
      decoded.username === ADMIN_USERNAME ||
      decoded.username === OPERATOR_USERNAME
    ) {
      return NextResponse.json({
        authenticated: true,
        username: decoded.username,
        role: decoded.role,
      });
    }

    return NextResponse.json({ authenticated: false }, { status: 401 });
  } catch (error) {
    console.error("Error verificando sesión:", error);
    return NextResponse.json({ authenticated: false }, { status: 500 });
  }
}
