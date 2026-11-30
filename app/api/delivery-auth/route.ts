import { NextResponse } from "next/server";
import { createHmac } from "crypto";

const TOKEN_SECRET = process.env.TOKEN_SECRET || "";
const DELIVERY_TOKEN_MAX_AGE_MS = 8 * 60 * 60 * 1000; // 8 hours

function makeDeliveryToken(): string {
  const ts = Date.now().toString();
  const payload = `delivery:delivery:${ts}`;
  const hmac = createHmac("sha256", TOKEN_SECRET).update(payload).digest("hex").slice(0, 16);
  return Buffer.from(`${payload}:${hmac}`).toString("base64");
}

export async function POST(request: Request) {
  try {
    const { pin } = await request.json();
    // El PIN vive solo en el servidor (sin NEXT_PUBLIC_)
    const validPin = process.env.DELIVERY_PIN || "";
    if (\!validPin) return NextResponse.json({ success: false }, { status: 503 });

    if (pin === validPin) {
      const token = TOKEN_SECRET ? makeDeliveryToken() : null;
      return NextResponse.json({ success: true, token });
    }

    return NextResponse.json({ success: false }, { status: 401 });
  } catch {
    return NextResponse.json({ success: false }, { status: 400 });
  }
}
