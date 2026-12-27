import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "crypto";
import { validateMpConfig } from "@/lib/mp-config";

// In-memory set for atomic uniqueness (production: use Redis with TTL)
const usedReferences = new Set<string>();
const refTimestamps = new Map<string, number>();
const REF_TTL_MS = 24 * 60 * 60 * 1000; // 24h

function pruneStale() {
  const cutoff = Date.now() - REF_TTL_MS;
  for (const [ref, ts] of refTimestamps.entries()) {
    if (ts < cutoff) {
      usedReferences.delete(ref);
      refTimestamps.delete(ref);
    }
  }
}

export async function POST(_req: NextRequest) {
  try {
    validateMpConfig();
  } catch {
    return NextResponse.json({ error: "Pago no disponible" }, { status: 503 });
  }

  // Prune stale references periodically
  if (usedReferences.size > 500) pruneStale();

  let ref: string;
  let attempts = 0;
  do {
    ref = `SD-${Date.now()}-${randomBytes(4).toString("hex").toUpperCase()}`;
    attempts++;
    if (attempts > 10) {
      return NextResponse.json({ error: "No se pudo generar referencia de pago" }, { status: 500 });
    }
  } while (usedReferences.has(ref));

  usedReferences.add(ref);
  refTimestamps.set(ref, Date.now());

  return NextResponse.json({ externalReference: ref });
}
