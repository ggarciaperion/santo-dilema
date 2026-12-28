import { NextResponse } from "next/server";

// Lightweight Redis connectivity check — no data exposed, no credentials revealed.
// Returns: {ok, latencyMs, error?}
export async function GET() {
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    return NextResponse.json({ ok: false, error: "UPSTASH_REDIS_REST_URL or TOKEN not configured" });
  }

  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  const testKey = `__redis_test_${Date.now()}`;
  const start = Date.now();

  try {
    // SET a temporary key (expires in 10s)
    const setRes = await fetch(`${url}/set/${testKey}/ok/ex/10`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });

    if (!setRes.ok) {
      const body = await setRes.text().catch(() => "");
      return NextResponse.json({
        ok: false,
        status: setRes.status,
        error: `Upstash returned HTTP ${setRes.status}`,
        detail: body.slice(0, 100),
        latencyMs: Date.now() - start,
        urlDomain: new URL(url).hostname,
      });
    }

    // GET it back
    const getRes = await fetch(`${url}/get/${testKey}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
    });
    const getBody = await getRes.json().catch(() => null);
    const value = getBody?.result;

    return NextResponse.json({
      ok: value === "ok",
      latencyMs: Date.now() - start,
      urlDomain: new URL(url).hostname,
    });
  } catch (err: any) {
    return NextResponse.json({
      ok: false,
      error: err?.message ?? "fetch failed",
      latencyMs: Date.now() - start,
      urlDomain: (() => { try { return new URL(url).hostname; } catch { return "unknown"; } })(),
    });
  }
}
