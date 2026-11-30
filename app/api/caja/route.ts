import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { storage } from "@/lib/storage";

export async function GET() {
  try {
    const caja = await storage.getCaja();
    return NextResponse.json(caja);
  } catch (error) {
    return NextResponse.json({ error: "Error al leer caja" }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  try {
  const authError = await requireAdmin(request);
  if (authError) return authError;

    const body = await request.json();
    const { snapshotBalance, snapshotDate } = body;
    if (typeof snapshotBalance !== "number" || !snapshotDate) {
      return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
    }
    const snapshotCreatedAt = new Date().toISOString();
    await storage.saveCaja({ snapshotBalance, snapshotDate, snapshotCreatedAt });
    return NextResponse.json({ success: true, snapshotBalance, snapshotDate, snapshotCreatedAt });
  } catch (error) {
    return NextResponse.json({ error: "Error al guardar caja" }, { status: 500 });
  }
}
