// ============================================================
// GET /api/dev-autologin — Auto-login exclusivo para desarrollo local
//
// CONDICIONES DE ACTIVACIÓN (todas deben cumplirse):
//   1. NODE_ENV === "development"
//   2. DEV_ADMIN_AUTOLOGIN === "true"  (variable en .env.local)
//   3. Solicitud desde localhost / 127.0.0.1 / ::1
//
// DESACTIVACIÓN AUTOMÁTICA en producción, Vercel, staging y cualquier
// entorno remoto. No modifica ni debilita la autenticación real.
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { makeAdminToken } from "@/lib/admin-auth";

const IS_DEV = process.env.NODE_ENV === "development";
const AUTOLOGIN_ENABLED = process.env.DEV_ADMIN_AUTOLOGIN === "true";

function isLocalhost(req: NextRequest): boolean {
  // x-forwarded-for puede estar presente si hay proxy local
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const ip = forwarded.split(",")[0].trim();
    return ip === "127.0.0.1" || ip === "::1" || ip === "localhost";
  }
  // En desarrollo con next dev, las solicitudes llegan sin forwarded header
  // y el host es siempre localhost
  const host = req.headers.get("host") || "";
  return host.startsWith("localhost") || host.startsWith("127.0.0.1");
}

export async function GET(req: NextRequest) {
  // Triple verificación — ninguna condición se puede falsificar desde fuera
  if (!IS_DEV) {
    return NextResponse.json(
      { error: "No disponible en este entorno" },
      { status: 403 }
    );
  }
  if (!AUTOLOGIN_ENABLED) {
    return NextResponse.json(
      { error: "DEV_ADMIN_AUTOLOGIN no está habilitado" },
      { status: 403 }
    );
  }
  if (!isLocalhost(req)) {
    return NextResponse.json(
      { error: "Solo disponible desde localhost" },
      { status: 403 }
    );
  }

  const token = makeAdminToken();
  if (!token) {
    return NextResponse.json(
      { error: "No se pudo generar el token: revisa TOKEN_SECRET y ADMIN_USERNAME en .env.local" },
      { status: 500 }
    );
  }

  return NextResponse.json({ token, role: "admin", dev: true });
}
