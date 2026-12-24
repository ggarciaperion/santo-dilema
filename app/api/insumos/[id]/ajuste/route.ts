// POST /api/insumos/[id]/ajuste — register inventory adjustment or movement
//
// tipos: compra | consumo | merma | ajuste_positivo | ajuste_negativo |
//        devolucion_proveedor | reversion | inicial
//
// All computation (stock, CPP) happens INSIDE the atomic lock.
// Idempotency is also checked inside the lock to prevent races.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";

const TIPOS_VALIDOS = [
  "compra", "consumo", "merma", "ajuste_positivo", "ajuste_negativo",
  "devolucion_proveedor", "reversion", "inicial",
];
const TIPOS_ENTRADA = new Set(["compra", "ajuste_positivo", "inicial", "reversion"]);
const TIPOS_SALIDA  = new Set(["consumo", "merma", "ajuste_negativo", "devolucion_proveedor"]);

function getActor(req: NextRequest): string {
  const token = req.headers.get("Authorization")?.split(" ")[1] ?? "";
  return decodeToken(token)?.username ?? "admin";
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!TIPOS_VALIDOS.includes(body.tipo))
    return NextResponse.json({ error: `tipo inválido. Válidos: ${TIPOS_VALIDOS.join(", ")}` }, { status: 422 });
  if (!body.cantidad || !Number.isFinite(Number(body.cantidad)) || Number(body.cantidad) <= 0)
    return NextResponse.json({ error: "cantidad debe ser un número positivo" }, { status: 422 });
  if (["merma", "ajuste_negativo"].includes(body.tipo) && !body.motivo?.trim())
    return NextResponse.json({ error: "motivo requerido para merma y ajuste_negativo" }, { status: 422 });

  const cantidad       = Number(body.cantidad);
  const costoUnitario  = Number(body.costoUnitario ?? 0);
  const idempKey       = body.idempotencyKey ?? null;
  const actor          = getActor(req);
  const now            = new Date().toISOString();
  const fecha          = body.fecha ?? now.slice(0, 10);

  const result = await (storage as any).atomicKardexAndInsumoUpdate(
    id,
    (insumo: any, kardex: any[]) => {
      // ── Idempotency check (inside lock) ──
      if (idempKey) {
        const dup = kardex.find((m: any) => m.idempotencyKey === idempKey);
        if (dup) return { duplicate: dup };
      }

      const stockAnterior = insumo.stockActual ?? 0;
      const cpp           = insumo.costoPromedioPonderado ?? 0;
      const costoEfectivo = Number.isFinite(costoUnitario) && costoUnitario > 0
        ? costoUnitario
        : cpp;

      let stockPosterior: number;
      let nuevoCPP = cpp;
      let nuevoUltimoCosto = insumo.ultimoCostoCompra ?? 0;

      if (TIPOS_ENTRADA.has(body.tipo)) {
        stockPosterior = stockAnterior + cantidad;
        if (stockPosterior > 0 && costoEfectivo > 0) {
          nuevoCPP = (stockAnterior * cpp + cantidad * costoEfectivo) / stockPosterior;
        }
        if (body.tipo === "compra") nuevoUltimoCosto = costoEfectivo;

      } else if (TIPOS_SALIDA.has(body.tipo)) {
        if (cantidad > stockAnterior) {
          return { error: {
            message: `Stock insuficiente: se requieren ${cantidad} ${body.unidad ?? insumo.unidadBase} pero solo hay ${stockAnterior} disponibles`,
            status: 422,
            extra: { stockDisponible: stockAnterior, cantidadSolicitada: cantidad },
          }};
        }
        stockPosterior = stockAnterior - cantidad;
        // CPP unchanged on salida

      } else {
        stockPosterior = stockAnterior;
      }

      const movimiento: any = {
        id:           `kx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        insumoId:     id,
        insumoNombre: insumo.nombre,
        tipo:         body.tipo,
        cantidad,
        unidad:       body.unidad ?? insumo.unidadBase,
        costoUnitario: costoEfectivo,
        costoTotal:   cantidad * costoEfectivo,
        stockAnterior,
        stockPosterior,
        usuario:      actor,
        motivo:       body.motivo?.trim() ?? body.tipo,
        operacionId:  body.operacionId ?? null,
        fecha,
        createdAt:    now,
      };
      if (idempKey) movimiento.idempotencyKey = idempKey;

      return {
        movimiento,
        insumoUpdates: {
          stockActual:              stockPosterior,
          costoPromedioPonderado:   nuevoCPP,
          ultimoCostoCompra:        nuevoUltimoCosto || insumo.ultimoCostoCompra,
        },
      };
    },
  );

  if (result.error) {
    return NextResponse.json(
      { error: result.error.message, ...result.error.extra },
      { status: result.error.status },
    );
  }
  if (!result.created) {
    return NextResponse.json({ movimiento: result.movimiento, insumo: result.insumo, created: false }, { status: 200 });
  }
  return NextResponse.json({ movimiento: result.movimiento, insumo: result.insumo, created: true }, { status: 201 });
}
