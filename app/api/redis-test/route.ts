import { NextResponse } from "next/server";
import { redis } from "@/lib/redis-config";

// Diagnostic endpoint: PING + SET + GET + TTL + DEL via central redis instance.
// Blocked in production. Safe to call in Preview and Development.
export async function GET() {
  if (process.env.VERCEL_ENV === "production") {
    return NextResponse.json({ error: "Not available in production" }, { status: 403 });
  }

  if (!redis) {
    return NextResponse.json({ ok: false, error: "Redis not configured for this environment" });
  }

  const testKey = `__redis_test_${Date.now()}`;
  const start = Date.now();

  try {
    // SET with TTL
    await redis.set(testKey, "ok", { ex: 10 });
    // GET
    const val = await redis.get<string>(testKey);
    // DEL
    await redis.del(testKey);
    // SET NX test
    const nx1 = await redis.set(`${testKey}_nx`, "1", { nx: true, ex: 5 });
    const nx2 = await redis.set(`${testKey}_nx`, "2", { nx: true, ex: 5 });
    await redis.del(`${testKey}_nx`);

    // Determine which instance is being used (from env, without exposing the value)
    const vercelEnv = process.env.VERCEL_ENV;
    const instanceHint = vercelEnv === "preview" ? "SDPREVIEW" : vercelEnv === "production" ? "UPSTASH_PROD" : "dev";

    return NextResponse.json({
      ok: val === "ok",
      latencyMs: Date.now() - start,
      instance: instanceHint,
      setNxWorks: nx1 !== null && nx2 === null,
    });
  } catch (err: any) {
    return NextResponse.json({
      ok: false,
      error: err?.message ?? "unknown error",
      latencyMs: Date.now() - start,
    });
  }
}
