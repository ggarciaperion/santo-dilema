import { NextRequest, NextResponse } from "next/server";
import { createHmac } from "crypto";

const ADMIN_USERNAME    = process.env.ADMIN_USERNAME    || "";
const OPERATOR_USERNAME = process.env.OPERATOR_USERNAME || "";
const TOKEN_SECRET      = process.env.TOKEN_SECRET      || "";

function sign(payload: string): string {
  return createHmac("sha256", TOKEN_SECRET).update(payload).digest("hex").slice(0, 16);
}

// Token format v3: base64(username:role:timestamp:hmac)
// v1/v2 tokens (without hmac) are always rejected
// Tokens expire after 12 hours
const TOKEN_MAX_AGE_MS = 12 * 60 * 60 * 1000;

function decodeToken(token: string): { username: string; role: "admin" | "operator" } | null {
  try {
    const decoded = Buffer.from(token, "base64").toString();
    const parts = decoded.split(":");
    if (parts.length !== 4) return null;
    const [username, role, timestamp, hmac] = parts;
    if (role !== "admin" && role !== "operator") return null;
    if (username !== ADMIN_USERNAME && username !== OPERATOR_USERNAME) return null;
    const expected = sign(`${username}:${role}:${timestamp}`);
    if (hmac !== expected) return null;
    // Check token age
    const issuedAt = parseInt(timestamp, 10);
    if (isNaN(issuedAt) || Date.now() - issuedAt > TOKEN_MAX_AGE_MS) return null;
    return { username, role: role as "admin" | "operator" };
  } catch {
    return null;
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
 */
export function requireAdmin(req: NextRequest | Request): NextResponse | null {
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
  const decoded = decodeToken(token);
  if (!decoded || decoded.role !== "admin") {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  return null;
}
