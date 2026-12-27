import { NextResponse } from "next/server";
import { getMpAccessToken } from "@/lib/mp-config";

// Safe read-only health check for MP token validity.
// Returns no sensitive data. Used for diagnostics only.
export async function GET() {
  const token = getMpAccessToken();
  if (!token) {
    return NextResponse.json({ ok: false, error: "token_missing", configured: false });
  }

  try {
    const res = await fetch("https://api.mercadopago.com/users/me", {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });

    if (res.status === 200) {
      const data = await res.json();
      return NextResponse.json({
        ok: true,
        configured: true,
        site: data.site_id ?? null,
        canSell: data.status?.sell?.allow ?? null,
        emailDomain: data.email ? "@" + data.email.split("@")[1] : null,
      });
    }

    return NextResponse.json({
      ok: false,
      configured: true,
      error: `token_invalid_${res.status}`,
    });
  } catch {
    return NextResponse.json({ ok: false, configured: true, error: "network_error" });
  }
}
