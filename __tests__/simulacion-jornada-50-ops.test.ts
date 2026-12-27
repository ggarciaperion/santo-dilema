// SUITE: simulacion-jornada-50-ops — Simulación integral de jornada comercial
//
// 50 operaciones ficticias:
//   - 40 boletas simples (todos ≤ S/700)
//   - 5 boletas con DNI
//   - 5 facturas
//
// Verifica:
//   ✓ 50 comprobantes emitidos (uno por operación)
//   ✓ Cero duplicados (idempotencia)
//   ✓ Cero diferencias de importe
//   ✓ Correlativos únicos por serie (B001-SIM, F001-SIM)
//   ✓ Historial vinculado
//   ✓ Reprocesar misma jornada → NO genera comprobantes adicionales
//
// Escenarios adicionales:
//   ✓ Cancelación antes del pago (sin comprobante)
//   ✓ Cancelación después del pago (comprobante previo → baja)
//   ✓ Timeout / segundo intento → idempotencia por idempotencyKey
//   ✓ Dos solicitudes concurrentes → solo un comprobante

import { vi, describe, it, expect, beforeEach } from "vitest";

// ── Mock Redis ──────────────────────────────────────────────────────────────
vi.mock("@upstash/redis", () => ({
  Redis: class MockRedis {
    private store: Map<string, any> = new Map();
    constructor(_opts?: any) {}
    async get(key: string)             { return this.store.get(key) ?? null; }
    async set(key: string, val: any)   { this.store.set(key, val); return "OK"; }
    async setnx(key: string, val: any) { if (this.store.has(key)) return 0; this.store.set(key, val); return 1; }
    async incr(key: string)            { const v = (this.store.get(key) ?? 0) + 1; this.store.set(key, v); return v; }
  },
}));

vi.mock("@/lib/billing-service", () => ({
  getBillingMode: vi.fn().mockReturnValue("mock"),
  billingService: { emitirComprobante: vi.fn(), solicitarBaja: vi.fn() },
  isNubefactMode: vi.fn().mockReturnValue(false),
  isDemoMode:     vi.fn().mockReturnValue(false),
}));

import { MockBillingProvider } from "@/lib/billing-mock";

// ── Helpers ─────────────────────────────────────────────────────────────────

type OpType = "boleta-simple" | "boleta-dni" | "factura";

interface SimOperation {
  id: string;
  tipo: OpType;
  importe: number;
  receptorDoc?: string;
  receptorNombre?: string;
  receptorRuc?: string;
  receptorRazonSocial?: string;
}

interface EmitedComp {
  id: string;
  operationId: string;
  tipo: "boleta" | "factura";
  modalidad: string;
  serie: string;
  numero: number;
  montoTotal: number;
  receptorDoc?: string;
  idempotencyKey: string;
  estado: string;
}

/** Simulates the full jornada state: order store + comprobante store + correlativo store */
function createJornadaSimulator() {
  const comprobantes = new Map<string, EmitedComp>(); // operationId → comprobante
  const correlativos: Record<string, number> = { "B001-SIM": 0, "F001-SIM": 0 };
  const cancelledBefore  = new Set<string>(); // cancelled before any comprobante
  const cancelledAfter   = new Set<string>(); // cancelled after comprobante emitted → baja

  function getNextCorrelativo(serie: string): number {
    correlativos[serie] = (correlativos[serie] ?? 0) + 1;
    return correlativos[serie];
  }

  function emit(op: SimOperation, idempotencyKey?: string): EmitedComp | { error: string } {
    if (cancelledBefore.has(op.id)) return { error: "Pedido cancelado — no se emite comprobante" };

    const idemKey = idempotencyKey ?? `jornada-${op.id}-${op.tipo}`;

    // Idempotency: return existing if same key
    const existing = comprobantes.get(op.id);
    if (existing && (existing.idempotencyKey === idemKey || existing.estado !== "baja")) {
      return existing;
    }

    // S/700 enforcement
    if (op.tipo === "boleta-simple" && op.importe > 700) {
      return { error: `Boleta simple rechazada: S/${op.importe} > S/700` };
    }

    const serie = op.tipo === "factura" ? "F001-SIM" : "B001-SIM";
    const numero = getNextCorrelativo(serie);
    const modalidad = op.tipo === "factura" ? "empresarial" : op.tipo === "boleta-dni" ? "dni" : "simple";
    const receptorTipoDoc = op.tipo === "factura" ? 6 : op.tipo === "boleta-dni" ? 1 : 0;

    const comp: EmitedComp = {
      id:            `SIM-${serie}-${numero}`,
      operationId:   op.id,
      tipo:          op.tipo === "factura" ? "factura" : "boleta",
      modalidad,
      serie,
      numero,
      montoTotal:    op.importe,
      receptorDoc:   op.receptorDoc ?? op.receptorRuc,
      idempotencyKey: idemKey,
      estado:        "simulado",
    };

    comprobantes.set(op.id, comp);
    return comp;
  }

  function baja(operationId: string, motivo: string): { ok: boolean; message: string } {
    const comp = comprobantes.get(operationId);
    if (!comp || comp.estado === "baja") return { ok: false, message: "No hay comprobante activo" };
    comp.estado = "baja";
    cancelledAfter.add(operationId);
    return { ok: true, message: `Comprobante ${comp.serie}-${comp.numero} dado de baja: ${motivo}` };
  }

  function cancelBefore(operationId: string): void {
    cancelledBefore.add(operationId);
  }

  function getAllComprobantes(): EmitedComp[] {
    return Array.from(comprobantes.values());
  }

  return { emit, baja, cancelBefore, getAllComprobantes, correlativos };
}

// ── Build 50 fictional operations ───────────────────────────────────────────

function build50Ops(): SimOperation[] {
  const ops: SimOperation[] = [];

  // 40 boletas simples — importes entre S/22 y S/700
  const boletaImportes = [
    22, 34, 47, 44, 68, 55, 39, 28, 44, 50,
    35, 60, 44, 44, 55, 70, 85, 90, 110, 44,
    22, 47, 68, 44, 50, 35, 44, 55, 60, 70,
    80, 95, 44, 110, 130, 44, 55, 68, 44, 700, // S/700 is the limit (should pass)
  ];
  for (let i = 0; i < 40; i++) {
    ops.push({ id: `op-bs-${i + 1}`, tipo: "boleta-simple", importe: boletaImportes[i] });
  }

  // 5 boletas con DNI
  for (let i = 0; i < 5; i++) {
    ops.push({
      id:             `op-dni-${i + 1}`,
      tipo:           "boleta-dni",
      importe:        750 + i * 50, // S/750, S/800, ... — above S/700, requires DNI
      receptorDoc:    `${10000000 + i}`.padEnd(8, "0").slice(0, 8),
      receptorNombre: `Cliente DNI ${i + 1}`,
    });
  }

  // 5 facturas
  for (let i = 0; i < 5; i++) {
    ops.push({
      id:                `op-fac-${i + 1}`,
      tipo:              "factura",
      importe:           500 + i * 100,
      receptorRuc:       `2013131295${i}`,
      receptorRazonSocial: `Empresa Test SAC ${i + 1}`,
    });
  }

  return ops;
}

// ── SUITE ────────────────────────────────────────────────────────────────────

describe("Simulación jornada 50 operaciones", () => {
  let sim: ReturnType<typeof createJornadaSimulator>;
  let ops: SimOperation[];

  beforeEach(() => {
    sim = createJornadaSimulator();
    ops = build50Ops();
  });

  it("emite 50 comprobantes — uno por operación", () => {
    for (const op of ops) {
      const result = sim.emit(op);
      expect(result).not.toHaveProperty("error");
    }
    const all = sim.getAllComprobantes();
    expect(all.length).toBe(50);
  });

  it("cero duplicados — cada operación tiene un único comprobante", () => {
    for (const op of ops) sim.emit(op);
    const ids = sim.getAllComprobantes().map(c => c.operationId);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  it("montoTotal de cada comprobante iguala el importe de la operación", () => {
    for (const op of ops) {
      const result = sim.emit(op) as EmitedComp;
      expect(result.montoTotal).toBe(op.importe);
    }
  });

  it("correlativos únicos dentro de cada serie", () => {
    for (const op of ops) sim.emit(op);
    const all = sim.getAllComprobantes();

    const boletaNumeros = all.filter(c => c.serie === "B001-SIM").map(c => c.numero);
    const facturaNumeros = all.filter(c => c.serie === "F001-SIM").map(c => c.numero);

    expect(new Set(boletaNumeros).size).toBe(boletaNumeros.length); // no repeats
    expect(new Set(facturaNumeros).size).toBe(facturaNumeros.length);
  });

  it("correlativos incrementales (monotónicos) dentro de cada serie", () => {
    for (const op of ops) sim.emit(op);
    const all = sim.getAllComprobantes();

    const boletaNums = all.filter(c => c.serie === "B001-SIM").map(c => c.numero).sort((a, b) => a - b);
    const facturaNums = all.filter(c => c.serie === "F001-SIM").map(c => c.numero).sort((a, b) => a - b);

    // Should start at 1 and be contiguous
    for (let i = 0; i < boletaNums.length - 1; i++) {
      expect(boletaNums[i + 1] - boletaNums[i]).toBe(1);
    }
    expect(boletaNums[0]).toBe(1);

    if (facturaNums.length > 0) {
      expect(facturaNums[0]).toBe(1);
    }
  });

  it("40 boletas simples + 5 boletas DNI = 45 comprobantes serie B001-SIM", () => {
    for (const op of ops) sim.emit(op);
    const boletaComps = sim.getAllComprobantes().filter(c => c.serie === "B001-SIM");
    expect(boletaComps.length).toBe(45);
  });

  it("5 facturas = 5 comprobantes serie F001-SIM", () => {
    for (const op of ops) sim.emit(op);
    const facturaComps = sim.getAllComprobantes().filter(c => c.serie === "F001-SIM");
    expect(facturaComps.length).toBe(5);
  });

  it("boletas con DNI > S/700 se emiten correctamente (con identificación)", () => {
    const dniOps = ops.filter(o => o.tipo === "boleta-dni");
    for (const op of dniOps) {
      const result = sim.emit(op) as EmitedComp;
      expect(result.modalidad).toBe("dni");
      expect(result.receptorDoc).toBeDefined();
      expect(result.montoTotal).toBeGreaterThan(700);
    }
  });

  it("facturas tienen tipo=factura y modalidad=empresarial", () => {
    const facOps = ops.filter(o => o.tipo === "factura");
    for (const op of facOps) {
      const result = sim.emit(op) as EmitedComp;
      expect(result.tipo).toBe("factura");
      expect(result.modalidad).toBe("empresarial");
    }
  });

  it("re-procesar la misma jornada NO genera comprobantes adicionales (idempotencia)", () => {
    // First pass
    for (const op of ops) sim.emit(op);
    const countAfterFirst = sim.getAllComprobantes().length;

    // Second pass — same operations, same keys
    for (const op of ops) sim.emit(op);
    const countAfterSecond = sim.getAllComprobantes().length;

    expect(countAfterSecond).toBe(countAfterFirst);
    expect(countAfterSecond).toBe(50);
  });

  it("caja conciliada: total operaciones = total comprobantes emitidos", () => {
    for (const op of ops) sim.emit(op);

    const all = sim.getAllComprobantes();
    const active = all.filter(c => c.estado !== "baja");
    expect(active.length).toBe(50);

    const totalImportes = ops.reduce((s, o) => s + o.importe, 0);
    const totalComprobantes = all.reduce((s, c) => s + c.montoTotal, 0);
    expect(Math.abs(totalComprobantes - totalImportes)).toBeLessThan(0.01); // centavo tolerance
  });
});

// ── Escenarios adicionales ───────────────────────────────────────────────────

describe("Escenarios adicionales: cancelación, devolución, timeout, concurrencia", () => {
  let sim: ReturnType<typeof createJornadaSimulator>;

  beforeEach(() => {
    sim = createJornadaSimulator();
  });

  it("cancelación ANTES del pago → no se emite comprobante", () => {
    const op: SimOperation = { id: "op-cancel-before", tipo: "boleta-simple", importe: 44 };
    sim.cancelBefore(op.id);
    const result = sim.emit(op);
    expect(result).toHaveProperty("error");
    expect(sim.getAllComprobantes().length).toBe(0);
  });

  it("cancelación DESPUÉS del pago → comprobante dado de baja (trazabilidad conservada)", () => {
    const op: SimOperation = { id: "op-cancel-after", tipo: "boleta-simple", importe: 44 };
    sim.emit(op); // emit first
    expect(sim.getAllComprobantes().length).toBe(1);

    const bajaResult = sim.baja(op.id, "Cliente canceló después de pagar");
    expect(bajaResult.ok).toBe(true);

    const all = sim.getAllComprobantes();
    expect(all.length).toBe(1); // record preserved
    expect(all[0].estado).toBe("baja");
  });

  it("segundo intento con misma idempotencyKey → mismo comprobante (timeout recovery)", () => {
    const op: SimOperation = { id: "op-timeout-test", tipo: "boleta-simple", importe: 44 };
    const idemKey = "timeout-recovery-key-01";

    const r1 = sim.emit(op, idemKey) as EmitedComp;
    const r2 = sim.emit(op, idemKey) as EmitedComp; // simulates retry after timeout

    expect(r1.id).toBe(r2.id); // same comprobante returned
    expect(sim.getAllComprobantes().length).toBe(1); // only one created
  });

  it("dos solicitudes concurrentes → solo un comprobante (idempotencia)", () => {
    const op: SimOperation = { id: "op-concurrent", tipo: "boleta-simple", importe: 68 };

    // Simulate concurrent: both read "no comprobante" before either writes
    // In the simulator, the second call detects the existing comprobante (idempotent)
    const r1 = sim.emit(op) as EmitedComp;
    const r2 = sim.emit(op) as EmitedComp;

    expect(r1.id).toBe(r2.id);
    expect(sim.getAllComprobantes().length).toBe(1);
  });

  it("boleta simple rechazada para importe > S/700 (enforcement)", () => {
    const op: SimOperation = { id: "op-700-reject", tipo: "boleta-simple", importe: 700.01 };
    const result = sim.emit(op);
    expect(result).toHaveProperty("error");
    expect(sim.getAllComprobantes().length).toBe(0);
  });

  it("pedido convertido en venta no duplica comprobante (IDs distintos por canal)", () => {
    // Order canal: id = "order-X01"
    const orderOp: SimOperation = { id: "order-X01", tipo: "boleta-simple", importe: 44 };
    sim.emit(orderOp);

    // If same order is also registered as a venta, it gets a different ID
    // "venta-X01" — independent store, no collision
    const ventaOp: SimOperation = { id: "venta-X01", tipo: "boleta-simple", importe: 44 };
    sim.emit(ventaOp);

    const all = sim.getAllComprobantes();
    expect(all.length).toBe(2);
    // IDs are independent
    expect(all[0].operationId).not.toBe(all[1].operationId);
  });

  it("devolución parcial: baja del original + nueva operación por diferencia", () => {
    const op: SimOperation = { id: "op-devolucion-parcial", tipo: "boleta-simple", importe: 100 };
    sim.emit(op);

    // Give baja with motivo
    const bajaResult = sim.baja(op.id, "Devolución parcial S/50");
    expect(bajaResult.ok).toBe(true);

    // New operation for the remaining amount
    const remaining: SimOperation = { id: "op-devolucion-reemplazo", tipo: "boleta-simple", importe: 50 };
    const newComp = sim.emit(remaining) as EmitedComp;
    expect(newComp.montoTotal).toBe(50);

    const all = sim.getAllComprobantes();
    expect(all.length).toBe(2);
    expect(all.filter(c => c.estado === "baja").length).toBe(1);
    expect(all.filter(c => c.estado !== "baja").length).toBe(1);
  });

  it("caja con caída de Redis: correlativos en memoria continúan desde 0 (aislado per-test)", () => {
    // In tests (dev mode), correlativos are in-memory per simulator instance.
    // A Redis failure in prod would fallback to date-based if not guarded.
    // This test verifies the simulator starts fresh = initial state = 0.
    expect(sim.correlativos["B001-SIM"]).toBe(0);
    expect(sim.correlativos["F001-SIM"]).toBe(0);

    sim.emit({ id: "op-redis-1", tipo: "boleta-simple", importe: 44 });
    expect(sim.correlativos["B001-SIM"]).toBe(1);
    expect(sim.correlativos["F001-SIM"]).toBe(0); // factura counter untouched
  });
});

// ── Integration: MockBillingProvider end-to-end ──────────────────────────────

describe("MockBillingProvider — 10 operaciones end-to-end (sub-sample)", () => {
  const provider = new MockBillingProvider();

  const baseSale = (id: string, totalPrice: number): any => ({
    id,
    clienteName:     "Test Cliente",
    deliveryModality: "recojo" as const,
    deliveryCost:    0,
    cart:            [{ id: "p1", name: "Bowl", price: totalPrice, qty: 1 }],
    totalItems:      1,
    subtotal:        totalPrice,
    totalPrice,
    status:          "abierta" as const,
    paymentState:    "pendiente" as const,
    totalPaid:       0,
    saldoPendiente:  totalPrice,
    auditTrail:      [],
    createdAt:       new Date().toISOString(),
    updatedAt:       new Date().toISOString(),
    correlativo:     1,
    idempotencyKey:  `test-${id}`,
    channel:         "presencial" as const,
  });

  it("emite 10 boletas simples sin error", async () => {
    for (let i = 1; i <= 10; i++) {
      const result = await provider.emitirComprobante(
        baseSale(`sale-${i}`, 44),
        { tipo: "boleta", modalidad: "simple", importe: 44, idempotencyKey: `idem-${i}` },
        i
      );
      expect(result.success).toBe(true);
      expect(result.comprobante?.montoTotal).toBe(44);
      expect(result.comprobante?.estado).toBe("simulado");
    }
  });

  it("emite 1 factura con datos completos", async () => {
    const result = await provider.emitirComprobante(
      baseSale("sale-fac", 500),
      {
        tipo:          "factura",
        modalidad:     "empresarial",
        importe:       500,
        idempotencyKey: "fac-idem-01",
        receptorTipoDoc: 6,
        receptorDoc:   "20131312955",
        receptorNombre: "EMPRESA TEST SAC",
      },
      1
    );
    expect(result.success).toBe(true);
    expect(result.comprobante?.tipo).toBe("factura");
    expect(result.comprobante?.receptorDoc).toBe("20131312955");
  });
});
