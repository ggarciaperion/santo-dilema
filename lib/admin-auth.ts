import { NextRequest, NextResponse } from "next/server";

const ADMIN_USERNAME    = process.env.ADMIN_USERNAME    || "";
const OPERATOR_USERNAME = process.env.OPERATOR_USERNAME || "";

/** Allowed token formats:
 *  v2 (current): base64("username:role:timestamp")
 *  v1 (compat):  base64("username:timestamp")
 */
function decodeToken(token: string): { username: string; role: "admin" | "operator" } | null {
  try {
    const decoded = Buffer.from(token, "base64").toString();
    const parts = decoded.split(":");
    if (parts.length === 3) {
      const [username, role] = parts;
      if (role !== "admin" && role !== "operator") return null;
      if (username !== ADMIN_USERNAME && username !== OPERATOR_USERNAME) return null;
      return { username, role: role as "admin" | "operator" };
    }
    // v1 backwards compat
    if (parts.length === 2) {
      const [username] = parts;
      if (username === ADMIN_USERNAME) return { username, role: "admin" };
    }
    return null;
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
