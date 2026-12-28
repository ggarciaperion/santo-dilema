/**
 * redis-config.ts — Centralised Redis instance selection
 *
 * Env routing:
 *   production  → UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN
 *   preview     → SDPREVIEW_KV_REST_API_URL + SDPREVIEW_KV_REST_API_TOKEN
 *   development → null (in-memory fallbacks in each module)
 *
 * Hard rule: Preview NEVER falls back to production Redis.
 * If Preview vars are missing, redis is null and callers must block.
 */
import { Redis } from "@upstash/redis";

function getRedisInstance(): Redis | null {
  const env = process.env.VERCEL_ENV;

  if (env === "preview") {
    const url   = process.env.SDPREVIEW_KV_REST_API_URL;
    const token = process.env.SDPREVIEW_KV_REST_API_TOKEN;
    if (!url || !token) {
      console.error("[REDIS] Preview missing SDPREVIEW_KV_REST_API_URL/TOKEN — operations blocked");
      return null;
    }
    return new Redis({ url, token });
  }

  if (env === "production") {
    const url   = process.env.UPSTASH_REDIS_REST_URL;
    const token = process.env.UPSTASH_REDIS_REST_TOKEN;
    if (!url || !token) return null;
    return new Redis({ url, token });
  }

  // Development / test — callers use in-memory fallbacks
  return null;
}

export const redis = getRedisInstance();

/** True when running in a deployed Vercel environment (preview or production). */
export function isProductionEnv(): boolean {
  const v = process.env.VERCEL_ENV;
  return v === "production" || v === "preview";
}
