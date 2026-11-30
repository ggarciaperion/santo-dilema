import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { getAuditLog } from "@/lib/audit-log";

// GET — return recent security events (admin only)
export async function GET(request: NextRequest) {
  const authError = await requireAdmin(request);
  if (authError) return authError;

  const { searchParams } = new URL(request.url);
  const limit = Math.min(parseInt(searchParams.get("limit") || "100", 10), 500);

  const entries = await getAuditLog(limit);
  return NextResponse.json({ entries, count: entries.length });
}
