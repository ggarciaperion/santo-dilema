import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";

// GET - Obtener todas las compras de inventario
export async function GET() {
  try {
    const inventory = await storage.getInventory();
    return NextResponse.json(inventory);
  } catch (error) {
    console.error("Error al leer inventario:", error);
    return NextResponse.json({ error: "Error al leer inventario" }, { status: 500 });
  }
}

const VALID_CATEGORIES = ["operativos", "fijos", "personal", "marketing"];

// POST - Registrar nueva compra de inventario
export async function POST(request: NextRequest) {
  const authError = await requireAdmin(request);
  if (authError) return authError;
  try {
    const body = await request.json();
    console.log("🔥 Body recibido:", body);
    console.log("🔥 Items recibidos:", body.items);

    if (!VALID_CATEGORIES.includes(body.category)) {
      return NextResponse.json({ error: "Categoría inválida" }, { status: 400 });
    }

    // Fix timezone issue: if date is in YYYY-MM-DD format, append Peru time
    let purchaseDate = body.purchaseDate || new Date().toISOString();
    if (body.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(body.purchaseDate)) {
      // Append noon time in Peru timezone to avoid day shift
      purchaseDate = `${body.purchaseDate}T12:00:00-05:00`;
    }

    const newPurchase = {
      id: Date.now().toString(),
      supplier: body.supplier,
      supplierRuc: body.supplierRuc || "",
      supplierPhone: body.supplierPhone || "",
      paymentMethod: body.paymentMethod || "plin-yape",
      category: body.category || "operativos",
      items: body.items, // Array de { productName, quantity, unit, unitCost, total }
      totalAmount: body.totalAmount,
      notes: body.notes || "",
      observaciones: body.observaciones || "",
      comprobanteType: body.comprobanteType || "sin_comprobante",
      comprobanteNum: body.comprobanteNum || "",
      receiptUrl: body.receiptUrl || "",
      purchaseDate: purchaseDate,
      createdAt: new Date().toISOString(),
      liquidado: body.liquidado ?? false,
      liquidadoAt: body.liquidadoAt || undefined,
    };

    console.log("🔥 Compra a guardar:", newPurchase);
    const savedPurchase = await storage.saveInventoryPurchase(newPurchase);

    return NextResponse.json(savedPurchase, { status: 201 });
  } catch (error) {
    console.error("Error al registrar compra:", error);
    return NextResponse.json({ error: "Error al registrar compra", details: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

// PUT - Actualizar registro de compra
export async function PUT(request: NextRequest) {
  const authError = await requireAdmin(request);
  if (authError) return authError;
  try {
    const body = await request.json();
    console.log("🔥 Body recibido para actualizar:", body);

    if (!body.id) {
      return NextResponse.json({ error: "ID es requerido" }, { status: 400 });
    }
    if (body.category && !VALID_CATEGORIES.includes(body.category)) {
      return NextResponse.json({ error: "Categoría inválida" }, { status: 400 });
    }

    // Fix timezone issue: if date is in YYYY-MM-DD format, append Peru time
    let purchaseDate = body.purchaseDate;
    if (body.purchaseDate && /^\d{4}-\d{2}-\d{2}$/.test(body.purchaseDate)) {
      // Append noon time in Peru timezone to avoid day shift
      purchaseDate = `${body.purchaseDate}T12:00:00-05:00`;
    }

    const updatedPurchase = {
      id: body.id,
      supplier: body.supplier,
      supplierRuc: body.supplierRuc || "",
      supplierPhone: body.supplierPhone || "",
      paymentMethod: body.paymentMethod || "plin-yape",
      category: body.category || "operativos",
      items: body.items,
      totalAmount: body.totalAmount,
      notes: body.notes || "",
      observaciones: body.observaciones || "",
      comprobanteType: body.comprobanteType || "sin_comprobante",
      comprobanteNum: body.comprobanteNum || "",
      receiptUrl: body.receiptUrl || "",
      purchaseDate: purchaseDate,
      createdAt: body.createdAt,
      liquidado: body.liquidado ?? false,
      liquidadoAt: body.liquidadoAt || undefined,
      receivedInStock: body.receivedInStock ?? false,
      updatedAt: new Date().toISOString(),
    };

    console.log("🔥 Compra a actualizar:", updatedPurchase);
    const saved = await storage.updateInventoryPurchase(updatedPurchase);

    if (!saved) {
      return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });
    }

    const inventory = await storage.getInventory();
    return NextResponse.json(inventory);
  } catch (error) {
    console.error("Error al actualizar compra:", error);
    return NextResponse.json({ error: "Error al actualizar compra", details: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

// PATCH - Actualizar estado de liquidación
export async function PATCH(request: NextRequest) {
  const authError = await requireAdmin(request);
  if (authError) return authError;
  try {
    const { id, liquidado } = await request.json();
    if (!id) return NextResponse.json({ error: "ID requerido" }, { status: 400 });

    const inventory = await storage.getInventory();
    const idx = inventory.findIndex((p: any) => p.id === id);
    if (idx === -1) return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });

    inventory[idx] = {
      ...inventory[idx],
      liquidado,
      liquidadoAt: liquidado ? new Date().toISOString() : undefined,
      updatedAt: new Date().toISOString(),
    };

    await storage.updateInventoryPurchase(inventory[idx]);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error al actualizar estado:", error);
    return NextResponse.json({ error: "Error al actualizar estado" }, { status: 500 });
  }
}

// DELETE - Eliminar registro de compra
export async function DELETE(request: NextRequest) {
  const authError = await requireAdmin(request);
  if (authError) return authError;
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ error: "ID es requerido" }, { status: 400 });
    }

    const deleted = await storage.deleteInventoryPurchase(id);

    if (!deleted) {
      return NextResponse.json({ error: "Compra no encontrada" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Error al eliminar compra:", error);
    return NextResponse.json({ error: "Error al eliminar compra" }, { status: 500 });
  }
}
