import { NextResponse } from "next/server";
import { createHmac } from "crypto";
import { logSecurityEvent } from "@/lib/audit-log";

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
      if (username !== ADMIN_USERNAME && username !== OPERATOR_USERNAME) return null;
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

    if (username === ADMIN_USERNAME && password === ADMIN_PASSWORD) {
      await logSecurityEvent("LOGIN_SUCCESS", { ip, user: username });
      return NextResponse.json({
        success: true,
        token: makeToken(username, "admin"),
        role: "admin",
        message: "Login exitoso",
      });
    }

    if (username === OPERATOR_USERNAME && password === OPERATOR_PASSWORD) {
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
