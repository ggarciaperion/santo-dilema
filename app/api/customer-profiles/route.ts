import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import { storage } from "@/lib/storage";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const phone = searchParams.get("phone");
    const profiles = await storage.getCustomerProfiles();
    if (phone) {
      const profile = profiles.find((p: any) => p.phone === phone);
      if (profile) return NextResponse.json(profile);

      // Fallback: search orders history when no customerProfile exists yet.
      // This allows CRM autocomplete in VentaRapida to find returning customers
      // even if they were never registered as a customerProfile explicitly.
      const fromOrders = await storage.findCustomerByPhone(phone);
      if (fromOrders.found) {
        return NextResponse.json({
          phone,
          tags: [],
          name: fromOrders.name,
          addresses: fromOrders.addresses ?? [],
          _fromOrders: true,  // flag: not a saved profile yet
        });
      }
      return NextResponse.json({ phone, tags: [] });
    }
    return NextResponse.json(profiles);
  } catch {
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
  const authError = await requireAdmin(request);
  if (authError) return authError;

    const { phone, birthday, tags, notes, name, address } = await request.json();
    if (!phone) return NextResponse.json({ error: "phone required" }, { status: 400 });
    if (birthday && !/^\d{2}-\d{2}$/.test(birthday)) {
      return NextResponse.json({ error: "birthday must be MM-DD" }, { status: 400 });
    }
    const profile = await storage.upsertCustomerProfile({
      phone,
      birthday: birthday || undefined,
      tags: tags || [],
      notes: notes || undefined,
      nameOverride: name !== undefined ? name : undefined,
      addressOverride: address !== undefined ? address : undefined,
    });
    return NextResponse.json({ success: true, profile });
  } catch {
    return NextResponse.json({ error: "Error" }, { status: 500 });
  }
}
