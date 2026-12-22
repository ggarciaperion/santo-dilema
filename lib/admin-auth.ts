import { NextRequest, NextResponse } from "next/server";
import { createHmac } from "crypto";
import { Redis } from "@upstash/redis";

const ADMIN_USERNAME    = process.env.ADMIN_USERNAME    || "";
const OPERATOR_USERNAME = process.env.OPERATOR_USERNAME || "";
const TOKEN_SECRET      = process.env.TOKEN_SECRET      || "";

// Redis for token revocation blacklist
const redis =
  process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
    ? new Redis({ url: process.env.UPSTASH_REDIS_REST_URL, token: process.env.UPSTASH_REDIS_REST_TOKEN })
    : null;

function sign(payload: string): string {
  return createHmac("sha256", TOKEN_SECRET).update(payload).digest("hex").slice(0, 16);
}

// Token format v3: base64(username:role:timestamp:hmac)
// v1/v2 tokens (without hmac) are always rejected
// Tokens expire after 12 hours
const TOKEN_MAX_AGE_MS = 12 * 60 * 60 * 1000;
const REVOKE_KEY = "auth:revoked_before"; // Redis key: stores timestamp of last global revocation

function decodeTokenSync(token: string): { username: string; role: "admin" | "operator"; issuedAt: number } | null {
  try {
    const decoded = Buffer.from(token, "base64").toString();
    const parts = decoded.split(":");
    if (parts.length !== 4) return null;
    const [username, role, timestamp, hmac] = parts;
    if (role !== "admin" && role !== "operator") return null;
    // Bind username to role — operator cannot claim admin role
    if (role === "admin"    && username !== ADMIN_USERNAME)    return null;
    if (role === "operator" && username !== OPERATOR_USERNAME) return null;
    const expected = sign(`${username}:${role}:${timestamp}`);
    if (hmac !== expected) return null;
    const issuedAt = parseInt(timestamp, 10);
    if (isNaN(issuedAt) || Date.now() - issuedAt > TOKEN_MAX_AGE_MS) return null;
    return { username, role: role as "admin" | "operator", issuedAt };
  } catch {
    return null;
  }
}

/** Revoke all existing tokens (sets a global revocation timestamp in Redis) */
export async function revokeAllSessions(): Promise<void> {
  if (!redis) return;
  try {
    await redis.set(REVOKE_KEY, Date.now().toString(), { ex: 86400 }); // 24h TTL
  } catch { /* non-fatal */ }
}

/** Returns the global revocation timestamp (ms), or 0 if none */
async function getRevokedBefore(): Promise<number> {
  if (!redis) return 0;
  try {
    const v = await redis.get<string>(REVOKE_KEY);
    return v ? parseInt(v, 10) : 0;
  } catch {
    return 0;
  }
}

/** Extracts token from Authorization header or x-admin-token header */
function extractToken(req: NextRequest | Request): string | null {
  const authHeader = req.headers.get("authorization") || req.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) return authHeader.slice(7);
  return req.headers.get("x-admin-token");
}

/**
 * Returns null if the request carries a valid admin token.
 * Returns a 401 NextResponse if not — route handlers should return it immediately.
 * Async: checks Redis revocation list.
 */
export async function requireAdmin(req: NextRequest | Request): Promise<NextResponse | null> {
  // FAIL-CLOSED: if TOKEN_SECRET is not configured, reject everything
  if (!TOKEN_SECRET) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  // FAIL-CLOSED: if credentials are not configured, reject everything
  if (!ADMIN_USERNAME || !OPERATOR_USERNAME) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const token = extractToken(req);
  if (!token) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const decoded = decodeTokenSync(token);
  if (!decoded || decoded.role !== "admin") {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  // Check global revocation (session wipe)
  const revokedBefore = await getRevokedBefore();
  if (revokedBefore && decoded.issuedAt < revokedBefore) {
    return NextResponse.json({ error: "Sesión revocada. Por favor inicia sesión nuevamente." }, { status: 401 });
  }
  return null;
}

/**
 * Synchronous version for contexts where async is not possible.
 * Does NOT check revocation list — only use for non-sensitive reads.
 */
export function requireAdminSync(req: NextRequest | Request): NextResponse | null {
  if (!TOKEN_SECRET || !ADMIN_USERNAME || !OPERATOR_USERNAME) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  const token = extractToken(req);
  if (!token) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const decoded = decodeTokenSync(token);
  if (!decoded || decoded.role !== "admin") {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  return null;
}

/** Export token decoder for the auth route's session verification */
export function decodeToken(token: string) { return decodeTokenSync(token); }

/**
 * Generates a valid admin token without credentials.
 * For use ONLY by the dev-autologin endpoint (dev environment + localhost).
 * Returns null if TOKEN_SECRET or ADMIN_USERNAME are not configured.
 */
export function makeAdminToken(): string | null {
  if (!TOKEN_SECRET || !ADMIN_USERNAME) return null;
  const ts = Date.now().toString();
  const payload = `${ADMIN_USERNAME}:admin:${ts}`;
  const hmac = sign(payload);
  return Buffer.from(`${payload}:${hmac}`).toString("base64");
}
