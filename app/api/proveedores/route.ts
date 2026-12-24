// ============================================================
// GET /api/proveedores  — list all proveedores
// POST /api/proveedores — create proveedor
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import type { CreateProveedorRequest } from "@/lib/compras-types";

export async function GET(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { searchParams } = new URL(req.url);
  const search = searchParams.get("search")?.toLowerCase();
  const categoria = searchParams.get("categoria");
  const soloActivos = searchParams.get("activos") !== "false";

  let list = await storage.getProveedores();

  if (soloActivos) list = list.filter((p: any) => p.activo !== false);
  if (categoria) list = list.filter((p: any) => p.categoria === categoria);
  if (search) {
    list = list.filter(
      (p: any) =>
        p.razonSocial?.toLowerCase().includes(search) ||
        p.nombreComercial?.toLowerCase().includes(search) ||
        p.ruc?.includes(search)
    );
  }

  list.sort((a: any, b: any) => a.razonSocial.localeCompare(b.razonSocial));
  return NextResponse.json({ proveedores: list, total: list.length });
}

export async function POST(req: NextRequest) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  let body: CreateProveedorRequest;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  if (!body.razonSocial?.trim()) {
    return NextResponse.json({ error: "razonSocial requerido" }, { status: 400 });
  }

  const now = new Date().toISOString();
  const proveedor = {
    id: `PROV-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    ruc: body.ruc?.trim() || undefined,
    razonSocial: body.razonSocial.trim(),
    nombreComercial: body.nombreComercial?.trim() || undefined,
    contacto: body.contacto?.trim() || undefined,
    telefono: body.telefono?.trim() || undefined,
    whatsapp: body.whatsapp?.trim() || undefined,
    email: body.email?.trim() || undefined,
    direccion: body.direccion?.trim() || undefined,
    categoria: body.categoria ?? "otros",
    condicionPago: body.condicionPago ?? "contado",
    diasCredito: body.diasCredito,
    observaciones: body.observaciones?.trim() || undefined,
    activo: true,
    createdAt: now,
    updatedAt: now,
  };

  await storage.saveProveedor(proveedor);
  return NextResponse.json({ proveedor, created: true }, { status: 201 });
}
