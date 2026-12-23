// POST /api/insumos/[id]/ajuste — register inventory adjustment or movement
//
// tipos: compra | consumo | merma | ajuste_positivo | ajuste_negativo |
//        devolucion_proveedor | reversion | inicial
//
// Actualiza stockActual y costoPromedioPonderado (método promedio ponderado).
// Para compras: actualiza CPP con la nueva entrada.
// Para consumos/mermas: descuenta stock al costo promedio vigente.

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin, decodeToken } from "@/lib/admin-auth";

const TIPOS_VALIDOS = [
  "compra", "consumo", "merma", "ajuste_positivo", "ajuste_negativo",
  "devolucion_proveedor", "reversion", "inicial",
];
const TIPOS_ENTRADA  = new Set(["compra", "ajuste_positivo", "inicial", "reversion"]);
const TIPOS_SALIDA   = new Set(["consumo", "merma", "ajuste_negativo", "devolucion_proveedor"]);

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
  // motivo requerido para mermas y ajustes negativos
  if (["merma", "ajuste_negativo"].includes(body.tipo) && !body.motivo?.trim())
    return NextResponse.json({ error: "motivo requerido para merma y ajuste_negativo" }, { status: 422 });

  const insumos = await storage.getInsumos();
  const insumo = insumos.find((i: any) => i.id === id);
  if (!insumo) return NextResponse.json({ error: "Insumo no encontrado" }, { status: 404 });

  const cantidad = Number(body.cantidad);
  const costoUnitario = Number(body.costoUnitario ?? insumo.costoPromedioPonderado ?? 0);
  const costoTotal = cantidad * costoUnitario;
  const stockAnterior = insumo.stockActual ?? 0;
  let stockPosterior: number;
  let nuevoCPP = insumo.costoPromedioPonderado ?? 0;
  let nuevoUltimoCosto = insumo.ultimoCostoCompra ?? 0;

  if (TIPOS_ENTRADA.has(body.tipo)) {
    stockPosterior = stockAnterior + cantidad;
    // Promedio ponderado: (stockAnterior * cppActual + cantidad * costoUnitario) / stockPosterior
    if (stockPosterior > 0 && costoUnitario > 0) {
      nuevoCPP = ((stockAnterior * nuevoCPP) + (cantidad * costoUnitario)) / stockPosterior;
    }
    if (body.tipo === "compra") nuevoUltimoCosto = costoUnitario;
  } else if (TIPOS_SALIDA.has(body.tipo)) {
    if (cantidad > stockAnterior) {
      return NextResponse.json({
        error: `Stock insuficiente: se requieren ${cantidad} ${body.unidad ?? insumo.unidadBase} pero solo hay ${stockAnterior} disponibles`,
        stockDisponible: stockAnterior,
        cantidadSolicitada: cantidad,
      }, { status: 422 });
    }
    stockPosterior = stockAnterior - cantidad;
    // CPP no cambia en salida
  } else {
    stockPosterior = stockAnterior;
  }

  const idempKey = body.idempotencyKey;
  if (idempKey) {
    const kardex = await storage.getKardex(id);
    const existing = kardex.find((m: any) => m.idempotencyKey === idempKey);
    if (existing) return NextResponse.json({ movimiento: existing, created: false }, { status: 200 });
  }

  const now = new Date().toISOString();
  const movimiento: any = {
    id: `kx-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
    insumoId: id,
    insumoNombre: insumo.nombre,
    tipo: body.tipo,
    cantidad,
    unidad: body.unidad ?? insumo.unidadBase,
    costoUnitario,
    costoTotal,
    stockAnterior,
    stockPosterior,
    usuario: getActor(req),
    motivo: body.motivo?.trim() ?? body.tipo,
    operacionId: body.operacionId ?? null,
    fecha: body.fecha ?? now.slice(0, 10),
    createdAt: now,
  };
  if (idempKey) movimiento.idempotencyKey = idempKey;

  const { insumo: updatedInsumo } = await (storage as any).atomicKardexAndInsumoUpdate(id, movimiento, {
    stockActual: stockPosterior,
    costoPromedioPonderado: nuevoCPP,
    ultimoCostoCompra: nuevoUltimoCosto || insumo.ultimoCostoCompra,
  });

  return NextResponse.json({ movimiento, insumo: updatedInsumo, created: true }, { status: 201 });
}
