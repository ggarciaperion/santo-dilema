import { NextRequest, NextResponse } from "next/server";
import { redis } from "@/lib/redis-config";
import { requireAdmin } from "@/lib/admin-auth";

// Seed synthetic catalog data into Redis Preview for E2E testing.
// Blocked in production. Requires admin auth in Preview.
export async function POST(req: NextRequest) {
  if (process.env.VERCEL_ENV === "production") {
    return NextResponse.json({ error: "Not available in production" }, { status: 403 });
  }

  // Require admin auth in Preview (unauthenticated seed would let anyone overwrite catalog)
  if (process.env.VERCEL_ENV === "preview") {
    const authError = await requireAdmin(req);
    if (authError) return authError;
  }

  if (!redis) {
    return NextResponse.json({ error: "Redis not configured" }, { status: 503 });
  }

  const products = [
    { id: "pequeno-dilema",  name: "Pequeño Dilema",  price: 22, description: "Mini burger clásica 120g",  category: "fat",   available: true, image: "", order: 1 },
    { id: "dilema-clasico",  name: "Dilema Clásico",  price: 28, description: "Burger 180g con papas",     category: "fat",   available: true, image: "", order: 2 },
    { id: "alitas-6",        name: "Alitas x6",        price: 25, description: "6 alitas buffalo",          category: "wings", available: true, image: "", order: 3 },
    { id: "dilema-fit",      name: "Dilema Fit",       price: 24, description: "Ensalada gourmet",          category: "fit",   available: true, image: "", order: 4 },
    { id: "tacos-2",         name: "2 Tacos",          price: 20, description: "2 tacos con guarnición",    category: "taco",  available: true, image: "", order: 5 },
    { id: "combo-clasico",   name: "Combo Clásico",    price: 34, description: "Burger 180g + bebida",      category: "combo", available: true, image: "", order: 6 },
  ];

  const menuPrices: Record<string, number> = {};
  const menuStock:  Record<string, boolean> = {};
  for (const p of products) {
    menuPrices[p.id] = p.price;
    menuStock[p.id]  = p.available;
  }

  await Promise.all([
    redis.set("products",   JSON.stringify(products)),
    redis.set("menuPrices", JSON.stringify(menuPrices)),
    redis.set("menuStock",  JSON.stringify(menuStock)),
    redis.set("menuDiscounts", JSON.stringify({})),
  ]);

  return NextResponse.json({
    ok: true,
    seeded: products.length,
    keys: ["products", "menuPrices", "menuStock", "menuDiscounts"],
  });
}
