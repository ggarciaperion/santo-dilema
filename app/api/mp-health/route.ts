import { NextResponse } from "next/server";
import { getMpAccessToken } from "@/lib/mp-config";

// MP_CARD_ENABLED: "true" (default) enables tarjeta. "false" hides it in frontend
// and blocks init-payment on backend. Set to "false" in Vercel Production to launch
// without card while keeping Yape/Plin/Efectivo fully operational.
export function isMpCardEnabled(): boolean {
  const val = (process.env.MP_CARD_ENABLED ?? "true").toLowerCase().trim();
  return val !== "false" && val !== "0" && val !== "no";
}

// Safe read-only health check for MP token validity.
// Returns no sensitive data. Used for diagnostics only.
export async function GET() {
  const cardEnabled = isMpCardEnabled();
  const token = getMpAccessToken();
  if (!token) {
    return NextResponse.json({ ok: false, error: "token_missing", configured: false, cardEnabled });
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
        cardEnabled,
        site: data.site_id ?? null,
        canSell: data.status?.sell?.allow ?? null,
        emailDomain: data.email ? "@" + data.email.split("@")[1] : null,
      });
    }

    return NextResponse.json({
      ok: false,
      configured: true,
      cardEnabled,
      error: `token_invalid_${res.status}`,
    });
  } catch {
    return NextResponse.json({ ok: false, configured: true, cardEnabled, error: "network_error" });
  }
}
