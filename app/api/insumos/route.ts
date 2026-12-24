// GET  /api/insumos        — list all insumos
// POST /api/insumos        — create insumo

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

const CATEGORIAS = ["insumo", "ingrediente", "empaque", "bebida", "condimento", "limpieza", "equipo", "servicio", "otro"];

// Código comercial prefix por categoría
function codigoPrefix(categoria: string): string {
  if (categoria === "empaque") return "EMP";
  if (["insumo","ingrediente","bebida","condimento"].includes(categoria)) return "INS";
  return "SUM"; // limpieza, equipo, servicio, otro
}
const UNIDADES_BASE = ["g", "ml", "unidad", "cm", "paquete", "caja"];
const UNIDADES_COMPRA = ["kg", "litro", "unidad", "paquete", "caja", "bolsa", "docena", "g", "ml"];
const CONVERSIONES: Record<string, Record<string, number>> = {
  "kg-g":      { factor: 1000 },
  "litro-ml":  { factor: 1000 },
  "docena-unidad": { factor: 12 },
};

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  try {
    const insumos = await storage.getInsumos();
    const { searchParams } = new URL(req.url);
    const categoria = searchParams.get("categoria");
    const estado    = searchParams.get("estado");
    const search    = searchParams.get("search")?.toLowerCase();
    let result = insumos;
    if (categoria) result = result.filter((i: any) => i.categoria === categoria);
    if (estado)    result = result.filter((i: any) => (i.estado ?? "activo") === estado);
    if (search)    result = result.filter((i: any) => (i.nombre ?? i.name ?? "").toLowerCase().includes(search));
    return NextResponse.json({ insumos: result, total: result.length });
  } catch { return NextResponse.json({ error: "Error al leer insumos" }, { status: 500 }); }
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.nombre?.trim()) return NextResponse.json({ error: "nombre requerido" }, { status: 400 });
  if (!body.unidadBase || !UNIDADES_BASE.includes(body.unidadBase))
    return NextResponse.json({ error: `unidadBase inválida. Válidas: ${UNIDADES_BASE.join(", ")}` }, { status: 422 });

  const unidadCompra = body.unidadCompra || body.unidadBase;
  const factorConversion = body.factorConversion ?? (() => {
    const key = `${unidadCompra}-${body.unidadBase}`;
    return CONVERSIONES[key]?.factor ?? 1;
  })();

  const categoria = CATEGORIAS.includes(body.categoria) ? body.categoria : "insumo";

  // Auto-generate unique commercial code (INS-001, EMP-001, SUM-001, ...)
  const allInsumos = await storage.getInsumos();
  const prefix = codigoPrefix(categoria);
  const withPrefix = allInsumos.filter((i: any) => (i.codigo ?? "").startsWith(prefix + "-"));
  const nextNum = withPrefix.length + 1;
  const codigo = body.codigo?.trim() || `${prefix}-${String(nextNum).padStart(3, "0")}`;
  // Dedup: reject if codigo already taken
  if (allInsumos.some((i: any) => i.codigo === codigo)) {
    return NextResponse.json({ error: `Código ${codigo} ya existe` }, { status: 409 });
  }

  const insumo: any = {
    id: `ins-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    codigo,
    nombre: body.nombre.trim(),
    categoria,
    unidadBase: body.unidadBase,
    unidadCompra,
    factorConversion,
    stockActual: 0,         // en unidades base
    stockMinimo: body.stockMinimo ?? 0,
    costoPromedioPonderado: 0, // por unidad base
    ultimoCostoCompra: 0,
    proveedorId: body.proveedorId ?? null,
    estado: "activo",
    notas: body.notas?.trim() ?? "",
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  // Si se especifica stock inicial, registrar movimiento Kardex
  if (body.stockInicial && body.stockInicial > 0) {
    insumo.stockActual = body.stockInicial;
    const costoUnitario = body.costoInicial ?? 0;
    insumo.costoPromedioPonderado = costoUnitario;
    insumo.ultimoCostoCompra = costoUnitario;
    await storage.addKardexMovimiento({
      id: `kx-${Date.now()}-ini`,
      insumoId: insumo.id,
      insumoNombre: insumo.nombre,
      tipo: "inicial",
      cantidad: body.stockInicial,
      unidad: insumo.unidadBase,
      costoUnitario,
      costoTotal: costoUnitario * body.stockInicial,
      stockAnterior: 0,
      stockPosterior: body.stockInicial,
      usuario: "admin",
      motivo: "Stock inicial",
      createdAt: insumo.createdAt,
    });
  }

  await storage.saveInsumo(insumo);
  return NextResponse.json({ insumo }, { status: 201 });
}
