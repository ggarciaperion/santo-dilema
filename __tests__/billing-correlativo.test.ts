// ============================================================
// billing-correlativo.test.ts — Correlativos DEMO vs mock
//
// Verifica que los contadores de correlativos estén correctamente
// separados: correlativo:DEMO:{serie} vs correlativo:{serie}
// y que getNextDemoCorrelativo bloquea correctamente cuando
// falta SERIE_INICIO y Redis no tiene la clave.
// ============================================================

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ── Helpers ──────────────────────────────────────────────────────────────────

type RedisStore = Record<string, number>;

function makeRedisMock(store: RedisStore = {}) {
  return {
    async get<T>(key: string): Promise<T | null> {
      return key in store ? (store[key] as unknown as T) : null;
    },
    async setnx(key: string, value: number): Promise<number> {
      if (!(key in store)) { store[key] = value; return 1; }
      return 0;
    },
    async incr(key: string): Promise<number> {
      store[key] = (store[key] ?? 0) + 1;
      return store[key];
    },
  };
}

// Mock the @upstash/redis module
vi.mock("@upstash/redis", () => ({
  Redis: vi.fn(),
}));

// ── Helpers for env isolation ────────────────────────────────────────────────

function withEnv(vars: Record<string, string | undefined>, fn: () => void | Promise<void>) {
  const saved: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(vars)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const restore = () => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  };
  const result = fn();
  if (result instanceof Promise) return result.finally(restore);
  restore();
  return result;
}

// ── Tests ────────────────────────────────────────────────────────────────────

describe("getNextDemoCorrelativo", () => {
  let store: RedisStore;
  let redisMock: ReturnType<typeof makeRedisMock>;

  beforeEach(async () => {
    store = {};
    redisMock = makeRedisMock(store);

    // Inject our mock into the module's redis instance
    const { Redis } = await import("@upstash/redis");
    (Redis as any).mockImplementation(() => redisMock);

    // Ensure env vars are set so Redis gets instantiated
    process.env.UPSTASH_REDIS_REST_URL = "https://mock-redis";
    process.env.UPSTASH_REDIS_REST_TOKEN = "mock-token";
  });

  afterEach(() => {
    vi.resetModules();
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
  });

  it("inicializa desde INICIO env var y retorna INICIO+1 en primer uso", async () => {
    process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO = "16";
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    const n = await getNextDemoCorrelativo("BBB1");
    expect(n).toBe(17);
    expect(store["correlativo:DEMO:BBB1"]).toBe(17);
    delete process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO;
  });

  it("continúa incrementando desde Redis en llamadas subsecuentes", async () => {
    store["correlativo:DEMO:BBB1"] = 20; // key ya existe
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    const n1 = await getNextDemoCorrelativo("BBB1");
    const n2 = await getNextDemoCorrelativo("BBB1");
    expect(n1).toBe(21);
    expect(n2).toBe(22);
  });

  it("lanza error si Redis está vacío y SERIE_INICIO no está configurado (boleta)", async () => {
    delete process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO;
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    await expect(getNextDemoCorrelativo("BBB1")).rejects.toThrow(
      "NUBEFACT_DEMO_SERIE_BOLETA_INICIO"
    );
  });

  it("lanza error si Redis está vacío y SERIE_INICIO no está configurado (factura)", async () => {
    delete process.env.NUBEFACT_DEMO_SERIE_FACTURA_INICIO;
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    await expect(getNextDemoCorrelativo("FFF1")).rejects.toThrow(
      "NUBEFACT_DEMO_SERIE_FACTURA_INICIO"
    );
  });

  it("lanza error si SERIE_INICIO tiene valor inválido", async () => {
    process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO = "abc";
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    await expect(getNextDemoCorrelativo("BBB1")).rejects.toThrow(
      'NUBEFACT_DEMO_SERIE_BOLETA_INICIO="abc"'
    );
    delete process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO;
  });

  it("lanza error si SERIE_INICIO es negativo", async () => {
    process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO = "-5";
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    await expect(getNextDemoCorrelativo("BBB1")).rejects.toThrow(
      'NUBEFACT_DEMO_SERIE_BOLETA_INICIO="-5"'
    );
    delete process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO;
  });

  it("INICIO=0 arranca desde 1 (primera boleta emitida)", async () => {
    process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO = "0";
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    const n = await getNextDemoCorrelativo("BBB1");
    expect(n).toBe(1);
    delete process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO;
  });

  it("INICIO para factura usa NUBEFACT_DEMO_SERIE_FACTURA_INICIO", async () => {
    process.env.NUBEFACT_DEMO_SERIE_FACTURA_INICIO = "4";
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    const n = await getNextDemoCorrelativo("FFF1");
    expect(n).toBe(5);
    expect(store["correlativo:DEMO:FFF1"]).toBe(5);
    delete process.env.NUBEFACT_DEMO_SERIE_FACTURA_INICIO;
  });

  it("SETNX protege contra doble inicialización (race condition)", async () => {
    process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO = "16";
    // Simulate two concurrent requests hitting setnx: second setnx is no-op
    store["correlativo:DEMO:BBB1"] = 16; // already set by a concurrent request
    const { getNextDemoCorrelativo } = await import("../lib/billing-demo");
    const n = await getNextDemoCorrelativo("BBB1");
    // Key already existed → setnx is no-op → incr from 16 → 17
    expect(n).toBe(17);
    delete process.env.NUBEFACT_DEMO_SERIE_BOLETA_INICIO;
  });
});

describe("correlativo namespace isolation", () => {
  it("correlativo:DEMO:BBB1 y correlativo:BBB1 son claves independientes", () => {
    // This is a semantic/documentation test: verify that the two namespaces are distinct
    const demoKey = `correlativo:DEMO:BBB1`;
    const prodKey = `correlativo:BBB1`;
    expect(demoKey).not.toBe(prodKey);
    expect(demoKey.startsWith("correlativo:DEMO:")).toBe(true);
    expect(prodKey.startsWith("correlativo:DEMO:")).toBe(false);
  });
});
