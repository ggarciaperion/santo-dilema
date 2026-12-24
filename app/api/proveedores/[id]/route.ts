// ============================================================
// GET    /api/proveedores/[id] — get one
// PATCH  /api/proveedores/[id] — update
// DELETE /api/proveedores/[id] — soft-delete (activo=false)
// ============================================================

import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  const list = await storage.getProveedores();
  const proveedor = list.find((p: any) => p.id === id);
  if (!proveedor) return NextResponse.json({ error: "Proveedor no encontrado" }, { status: 404 });

  // Include compras history for this proveedor
  const compras = await storage.getCompras();
  const comprasProveedor = compras
    .filter((c: any) => c.proveedorId === id)
    .sort((a: any, b: any) => b.fecha.localeCompare(a.fecha));

  return NextResponse.json({ proveedor, compras: comprasProveedor });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  let body: any;
  try { body = await req.json(); }
  catch { return NextResponse.json({ error: "JSON inválido" }, { status: 400 }); }

  const updated = await storage.updateProveedor(id, body);
  if (!updated) return NextResponse.json({ error: "Proveedor no encontrado" }, { status: 404 });
  return NextResponse.json({ proveedor: updated });
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const authError = await requireAdmin(req);
  if (authError) return authError;

  const { id } = await params;
  // Soft delete — mark inactive
  const updated = await storage.updateProveedor(id, { activo: false });
  if (!updated) return NextResponse.json({ error: "Proveedor no encontrado" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
