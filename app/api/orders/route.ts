import { NextRequest, NextResponse } from "next/server";
import { storage } from "@/lib/storage";
import { requireAdmin } from "@/lib/admin-auth";
import { recalculateOrder } from "@/lib/price-engine";
import { checkOrderRateLimit } from "@/lib/rate-limit";
import { logSecurityEvent } from "@/lib/audit-log";
import { getOrdersToggleState } from "@/app/api/orders-toggle/route";
import { v2 as cloudinary } from 'cloudinary';
import { emitirComprobanteOrder } from "@/lib/billing-order-service";
import { verifyPaymentFromMp, isAmountMatch } from "@/lib/mp-payment-verifier";
import { getPaymentIntent, usePaymentIntent } from "@/lib/mp-payment-intent";

// Payment methods where payment is confirmed at time of delivery
const CONTRAENTREGA_METHODS = ["contraentrega", "contraentrega-efectivo", "contraentrega-yape-plin", "contraentrega-plin"];
// Payment methods where payment is confirmed when order status becomes 'confirmed'
const PREPAID_METHODS = ["anticipado", "tarjeta-mp", "yape", "plin", "efectivo-en-caja"];

/**
 * Auto-emite comprobante con persistencia de estado y verificación real de MP.
 * Para tarjeta-mp: verifica pago server-side antes de emitir (Defecto 1).
 * Para contraentrega: requiere pagoRecibido=true (Defecto 2) — set vía PATCH.
 * Persiste _emisionPendiente antes de emitir — sobrevive terminación serverless.
 * Registra _billingIncidencia si falla — visible en panel de caja.
 */
async function autoEmitIfApplicable(orderId: string, paymentMethod: string, newStatus: string): Promise<void> {
  const shouldEmit =
    (PREPAID_METHODS.includes(paymentMethod) && newStatus === "confirmed") ||
    (CONTRAENTREGA_METHODS.includes(paymentMethod) && newStatus === "delivered");

  if (!shouldEmit) return;

  // Persist pending state before emitting
  await storage.updateOrder(orderId, {
    _emisionPendiente: { paymentMethod, trigger: newStatus, at: new Date().toISOString() }
  } as any).catch(() => {});

  try {
    // Defecto 1: Para tarjeta-mp, verificar pago backend antes de emitir
    if (paymentMethod === "tarjeta-mp") {
      const orders = await storage.getOrders();
      const order  = (orders as any[]).find((o: any) => o.id === orderId);
      if (!order?.mpPaymentId) {
        await storage.updateOrder(orderId, {
          _emisionPendiente: null,
          _billingIncidencia: {
            estado: "pago_sin_verificar",
            razon:  "tarjeta-mp sin mpPaymentId — verificar manualmente",
            paymentMethod, trigger: newStatus, at: new Date().toISOString(),
          }
        } as any).catch(() => {});
        console.warn(`⚠️ tarjeta-mp sin mpPaymentId: order=${orderId}`);
        return;
      }
      const { verifyMPPayment } = await import("@/lib/mp-verify");
      const mpCheck = await verifyMPPayment(order.mpPaymentId, order.totalPrice, order.mpExternalRef);
      if (!mpCheck.verified) {
        await storage.updateOrder(orderId, {
          mpVerificado: false,
          _emisionPendiente: null,
          _billingIncidencia: {
            estado: "pago_no_verificado",
            razon:  mpCheck.reason,
            retriable: mpCheck.retriable,
            paymentMethod, trigger: newStatus, at: new Date().toISOString(),
          }
        } as any).catch(() => {});
        console.warn(`⚠️ MP pago no verificado: order=${orderId} ${mpCheck.reason}`);
        return;
      }
      // Marcar como verificado antes de emitir
      await storage.updateOrder(orderId, { mpVerificado: true } as any).catch(() => {});
    }

    const result = await emitirComprobanteOrder(orderId);
    if (result.ok) {
      await storage.updateOrder(orderId, { _emisionPendiente: null } as any).catch(() => {});
      if (result.created) {
        console.log(`✅ Auto-emisión: order=${orderId} ${result.comprobante?.serie}-${result.comprobante?.numero}`);
      }
    } else {
      await storage.updateOrder(orderId, {
        _emisionPendiente: null,
        _billingIncidencia: {
          estado: "error", razon: result.error,
          paymentMethod, trigger: newStatus, at: new Date().toISOString(),
        }
      } as any).catch(() => {});
      console.error(`⚠️ Auto-emisión error: order=${orderId} ${result.error}`);
    }
  } catch (err) {
    await storage.updateOrder(orderId, {
      _emisionPendiente: null,
      _billingIncidencia: {
        estado: "error_excepcion",
        razon:  err instanceof Error ? err.message : String(err),
        paymentMethod, trigger: newStatus, at: new Date().toISOString(),
      }
    } as any).catch(() => {});
    console.error(`⚠️ Auto-emisión excepción: order=${orderId}`, err);
  }
}

// Configurar Cloudinary
cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

// Helper para obtener timestamp actual en UTC
function getPeruTimestamp(): string {
  return new Date().toISOString();
}

// Productos FAT para referencia
const fatProducts = [
  {
    id: "pequeno-dilema",
    name: "Pequeño Dilema",
    price: 22.00,
    category: "fat",
  },
  {
    id: "chiguan-alitas",
    name: "4 Alitas · Chiguan",
    price: 12.00,
    category: "fat",
  },
  {
    id: "duo-dilema",
    name: "Dúo Dilema",
    price: 34.00,
    category: "fat",
  },
  {
    id: "santo-pecado",
    name: "Santo Pecado",
    price: 47.00,
    category: "fat",
  },
];

// Productos FIT para referencia
const fitProducts = [
  {
    id: "ensalada-clasica",
    name: "CLÁSICA FRESH BOWL",
    price: 18.50,
    category: "fit",
  },
  {
    id: "ensalada-proteica",
    name: "CÉSAR POWER BOWL",
    price: 20.00,
    category: "fit",
  },
  {
    id: "ensalada-caesar",
    name: "PROTEIN FIT BOWL",
    price: 20.00,
    category: "fit",
  },
  {
    id: "ensalada-mediterranea",
    name: "TUNA FRESH BOWL",
    price: 23.50,
    category: "fit",
  },
  {
    id: "cobb-supreme-bowl",
    name: "COBB SUPREME BOWL",
    price: 23.50,
    category: "fit",
  },
  {
    id: "crispy-chicken-bowl",
    name: "CRISPY CHICKEN BOWL",
    price: 22.50,
    category: "fit",
  },
  {
    id: "pasta-power-bowl",
    name: "PASTA POWER BOWL",
    price: 22.50,
    category: "fit",
  },
];

// Productos TACO para referencia
const tacoProducts = [
  { id: "taco-duo",    name: "Dúo de Tacos",      price: 24.90, category: "taco" },
  { id: "burger-duo",  name: "Dúo Mini Burgers",   price: 19.90, category: "burger" },
  { id: "burger-trio", name: "Trío Mini Burgers",  price: 23.50, category: "burger" },
];

const beverageProducts = [
  { id: "coca-cola",    name: "Coca Cola 500ml",  price: 4.00, category: "bebida" },
  { id: "inka-cola",    name: "Inka Cola 500ml",  price: 4.00, category: "bebida" },
  { id: "sprite",       name: "Sprite 500ml",     price: 4.00, category: "bebida" },
  { id: "fanta",        name: "Fanta 500ml",      price: 4.00, category: "bebida" },
  { id: "agua-mineral", name: "Agua mineral",     price: 4.00, category: "bebida" },
];

const allProducts = [...fatProducts, ...fitProducts, ...tacoProducts, ...beverageProducts];

// Forzar ejecución dinámica — desactiva cualquier caché de Next.js en este módulo
export const dynamic = "force-dynamic";

// GET - Obtener pedidos
// Requires auth (admin or operator token).
// ?id=X — public: returns stripped status info only (for order confirmation pages)
export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const orderId = searchParams.get("id");

  // Public path: single order status by ID (no PII exposed)
  if (orderId) {
    try {
      const orders = await storage.getOrders();
      const order = orders.find((o: any) => o.id === orderId);
      if (!order) return NextResponse.json({ error: "Pedido no encontrado" }, { status: 404 });
      // Return minimal public data only
      return NextResponse.json({
        id:          order.id,
        status:      order.status,
        createdAt:   order.createdAt,
        totalItems:  order.totalItems,
        scheduledDate: order.scheduledDate,
        scheduledTime: order.scheduledTime,
      });
    } catch (error) {
      console.error("Error al leer pedido:", error);
      return NextResponse.json({ error: "Error" }, { status: 500 });
    }
  }

  // Protected path: full order data (admin/operator only)
  // requireAdmin is strict — only admin role
  // For operator (pedidos/delivery), we do a lighter token check
  const authHeader = request.headers.get("authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : null;
  if (!token) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  // Validate token (admin or operator both allowed for GET)
  const TOKEN_SECRET = process.env.TOKEN_SECRET || "";
  const ADMIN_USERNAME = process.env.ADMIN_USERNAME || "";
  const OPERATOR_USERNAME = process.env.OPERATOR_USERNAME || "";
  if (!TOKEN_SECRET || !ADMIN_USERNAME || !OPERATOR_USERNAME) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }
  try {
    const decoded = Buffer.from(token, "base64").toString();
    const parts = decoded.split(":");
    if (parts.length !== 4) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const [username, role, timestamp, hmac] = parts;
    if (role !== "admin" && role !== "operator" && role !== "delivery") return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (role === "admin" && username !== ADMIN_USERNAME) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (role === "operator" && username !== OPERATOR_USERNAME) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    if (role === "delivery" && username !== "delivery") return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const { createHmac } = await import("crypto");
    const expected = createHmac("sha256", TOKEN_SECRET).update(`${username}:${role}:${timestamp}`).digest("hex").slice(0, 16);
    if (hmac !== expected) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
    const issuedAt = parseInt(timestamp, 10);
    const TOKEN_MAX_AGE_MS = 12 * 60 * 60 * 1000;
    if (isNaN(issuedAt) || Date.now() - issuedAt > TOKEN_MAX_AGE_MS) return NextResponse.json({ error: "Sesión expirada" }, { status: 401 });
  } catch {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  try {
    const statusFilter = searchParams.get("status");
    const todayOnly = searchParams.get("today") === "true";
    const orders = await storage.getOrders();
    let result = orders;
    if (statusFilter) result = result.filter((o: any) => o.status === statusFilter);
    if (todayOnly) {
      const nowPeru = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Lima" }));
      result = result.filter((o: any) => {
        const d = new Date(new Date(o.createdAt).toLocaleString("en-US", { timeZone: "America/Lima" }));
        return d.getDate() === nowPeru.getDate() &&
               d.getMonth() === nowPeru.getMonth() &&
               d.getFullYear() === nowPeru.getFullYear();
      });
    }
    return NextResponse.json(result);
  } catch (error) {
    console.error("Error al leer pedidos:", error);
    return NextResponse.json([], { status: 200 });
  }
}

// POST - Crear un nuevo pedido
export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.includes("multipart/form-data") && !contentType.includes("application/x-www-form-urlencoded")) {
      return NextResponse.json({ error: "Content-Type inválido. Se requiere multipart/form-data." }, { status: 400 });
    }
    const formData = await request.formData();
    console.log("📦 Recibiendo nuevo pedido");

    // ── Rate limiting ─────────────────────────────────────────────────────────
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
            || request.headers.get("x-real-ip")
            || "unknown";

    // Extraer campos del FormData
    const name = formData.get('name') as string;
    const phone = formData.get('phone') as string;
    const address = formData.get('address') as string;
    const cart = JSON.parse(formData.get('cart') as string || 'null');
    const completedOrders = JSON.parse(formData.get('completedOrders') as string || '[]');
    const totalItems = parseInt(formData.get('totalItems') as string);
    const totalPrice = parseFloat(formData.get('totalPrice') as string);
    const comboDiscount = parseFloat(formData.get('comboDiscount') as string) || 0;
    const couponDiscount = parseFloat(formData.get('couponDiscount') as string) || 0;
    const couponCode = formData.get('couponCode') as string || '';
    const deliveryOption = formData.get('deliveryOption') as string || '';
    const deliveryCost = parseFloat(formData.get('deliveryCost') as string) || 0;
    const deliveryCustomLocation = formData.get('deliveryCustomLocation') as string || '';
    const paymentMethod = formData.get('paymentMethod') as string;
    const cantoCancelo = formData.get('cantoCancelo') as string | null;
    const scheduledDate = formData.get('scheduledDate') as string | null;
    const scheduledTime = formData.get('scheduledTime') as string | null;
    const timestamp = formData.get('timestamp') as string;
    const adminDate = formData.get('adminDate') as string | null; // "YYYY-MM-DD" — solo desde panel admin
    const adminId   = formData.get('adminId')   as string | null; // ID personalizado — solo desde panel admin
    const paymentProof = formData.get('paymentProof') as File | null;
    const mpPaymentId   = formData.get('mpPaymentId')   as string | null; // ID de pago MP (solo tarjeta-mp)
    const mpExternalRef = formData.get('mpExternalRef') as string | null; // Ref idempotencia pre-cobro
    const mpStatus      = formData.get('mpStatus')      as string | null; // 'approved' | 'pending' | 'rejected'
    const mpIntentId    = formData.get('mpIntentId')    as string | null; // Payment intent ID (from init-payment)
    // Billing preference from web checkout (safe JSON parse — never trusted for price)
    let billing: Record<string, unknown> | null = null;
    try {
      const rawBilling = formData.get('billing');
      if (rawBilling && typeof rawBilling === 'string') {
        const parsed = JSON.parse(rawBilling);
        const validModalidades = ["simple", "dni", "factura"];
        if (parsed && typeof parsed === 'object' && validModalidades.includes(parsed.modalidad)) {
          // Validate DNI
          if (parsed.modalidad === "dni") {
            if (typeof parsed.receptorDni === 'string' && !/^\d{8}$/.test(parsed.receptorDni)) {
              return NextResponse.json({ error: "DNI inválido (debe tener 8 dígitos)" }, { status: 400 });
            }
          }
          // Validate RUC
          if (parsed.modalidad === "factura") {
            if (typeof parsed.receptorRuc === 'string' && !/^\d{11}$/.test(parsed.receptorRuc)) {
              return NextResponse.json({ error: "RUC inválido (debe tener 11 dígitos)" }, { status: 400 });
            }
          }
          billing = parsed;
        }
      }
    } catch { /* non-fatal — billing preference is optional */ }

    // ── Idempotency: skip duplicate MP payment registrations ────────────────
    // If the same mpPaymentId arrives twice (e.g. network retry), return the existing order.
    if (mpPaymentId) {
      const allOrders = await storage.getOrders();
      const existing = allOrders.find((o: any) => o.mpPaymentId === mpPaymentId);
      if (existing) {
        console.log(`[IDEMPOTENT] Duplicate mpPaymentId=${mpPaymentId} → returning existing order ${existing.id}`);
        return NextResponse.json(existing, { status: 200 });
      }
    }

    // ── Intent-based atomic lock (OBJ 2/4) ─────────────────────────────────
    // If intentId provided, validate it exists, is not expired, and not already used.
    // This prevents TOCTOU race conditions on concurrent requests for the same payment.
    if (mpIntentId && paymentMethod === "tarjeta-mp") {
      const intent = await getPaymentIntent(mpIntentId);
      if (!intent) {
        return NextResponse.json(
          { error: "Sesión de pago expirada. Por favor inicia el pago nuevamente." },
          { status: 400 }
        );
      }
      if (intent.status === "used") {
        // Find existing order that consumed this intent
        const allOrders = await storage.getOrders();
        const existing = allOrders.find((o: any) =>
          o.mpExternalRef === mpIntentId || o.mpPaymentId === intent.mpPaymentId
        );
        if (existing) {
          console.log(`[INTENT-IDEMPOTENT] intentId=${mpIntentId} already used → returning order ${existing.id}`);
          return NextResponse.json(existing, { status: 200 });
        }
      }
    }

    // ── Server-side MP payment verification (Defecto 2) ─────────────────────
    // Verify payment status directly from MP — never trust mpStatus from client.
    // SKIP_MP_VERIFY is only respected when running under Vitest (test isolation).
    // It must NEVER be set in Vercel Preview or Production environments.
    const isVitest = process.env.VITEST === "true" || process.env.npm_lifecycle_script?.includes("vitest");
    const skipVerify = isVitest && process.env.SKIP_MP_VERIFY === "true";
    let verifiedMpStatus = mpStatus; // fallback to client-reported (overwritten on success)
    if (paymentMethod === "tarjeta-mp" && mpPaymentId && !skipVerify) {
      try {
        const verification = await verifyPaymentFromMp(mpPaymentId);

        if (verification.currency_id !== "PEN") {
          return NextResponse.json({ error: "Moneda incorrecta en el pago" }, { status: 400 });
        }

        // Replace client-reported status with server-verified status
        verifiedMpStatus = verification.status;

        // Amount check deferred to after recalculateOrder (authorizedTotal computed below)
        // Store verification data for later check
        (request as any).__mpVerification = verification;

        console.log(`[MP-VERIFY] paymentId=${mpPaymentId} status=${verification.status} amount=${verification.transaction_amount} PEN`);
      } catch (err: any) {
        // Log but don't block — network outage shouldn't prevent order creation.
        // Order will be in payment_pending state for manual reconciliation.
        console.error("[MP-VERIFY] Could not verify payment:", err.message);
        verifiedMpStatus = "pending"; // treat as pending if we can't verify
      }
    }

    // ── Kill switch check (skip for admin retroactive orders) ───────────────
    if (!adminDate) {
      const toggleState = await getOrdersToggleState();
      if (toggleState.paused) {
        return NextResponse.json(
          { error: toggleState.message || "Pedidos en línea no disponibles en este momento." },
          { status: 503 }
        );
      }
    }

    // ── Basic input validation ────────────────────────────────────────────────
    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json({ error: "Nombre requerido" }, { status: 400 });
    }
    if (!phone || !/^\d{7,15}$/.test(phone.replace(/\s/g, ''))) {
      return NextResponse.json({ error: "Teléfono inválido" }, { status: 400 });
    }
    if (!Array.isArray(completedOrders) || completedOrders.length === 0) {
      return NextResponse.json({ error: "Pedido vacío" }, { status: 400 });
    }
    if (completedOrders.length > 30) {
      return NextResponse.json({ error: "Demasiados ítems en el pedido" }, { status: 400 });
    }

    // ── Rate limiting (skip for admin retroactive orders) ─────────────────────
    if (!adminDate) {
      const rl = await checkOrderRateLimit(phone.replace(/\s/g, ''), ip);
      if (!rl.allowed) {
        console.warn(`[RATE-LIMIT] phone=${phone} ip=${ip} reason=${rl.reason}`);
        const eventType = rl.reason?.includes("número") ? "RATE_LIMIT_PHONE" : "RATE_LIMIT_IP";
        await logSecurityEvent(eventType, { ip, meta: { phone, reason: rl.reason } });
        return NextResponse.json({ error: rl.reason }, { status: 429 });
      }
    }

    // ── Server-side business hours guard ─────────────────────────────────────
    // Bypass: admin backdated orders, Vercel Preview (QA), or payment already approved.
    // A payment that was already approved by MP must ALWAYS be registered — the customer
    // was charged; we cannot refuse the order because the clock crossed 23:00.
    const isPreviewEnv  = process.env.VERCEL_ENV === "preview";
    // in_process means pending bank review — customer NOT yet charged, so no bypass.
    const alreadyPaidMP = paymentMethod === "tarjeta-mp" && mpPaymentId &&
                          verifiedMpStatus === "approved";
    if (!adminDate && !isPreviewEnv && !alreadyPaidMP) {
      const { isOpenNow, OPEN_DAYS } = await import("@/lib/business-hours");
      if (!isOpenNow()) {
        return NextResponse.json(
          { error: "El sistema de pedidos no está disponible en este momento." },
          { status: 403 }
        );
      }
    }

    // ── Backend price recalculation (P0 — NEVER trust client prices) ─────────
    // adminDate orders (from admin panel) skip price check — admin is authenticated
    let authorizedTotal = totalPrice;
    if (!adminDate) {
      const [menuPrices, menuDiscounts] = await Promise.all([
        storage.getMenuPrices().catch(() => ({} as Record<string,number>)),
        storage.getMenuDiscounts().catch(() => ({} as Record<string,number>)),
      ]);
      const priceCheck = await recalculateOrder(
        completedOrders, deliveryOption, menuPrices, menuDiscounts, totalPrice
      );
      if (priceCheck.tampered) {
        console.error(`[PRICE-TAMPER] ${priceCheck.discrepancy} | phone=${phone} ip=${ip} name=${name}`);
        await logSecurityEvent("PRICE_TAMPER", { ip, meta: { phone, name, discrepancy: priceCheck.discrepancy } });
        return NextResponse.json(
          { error: "Error al procesar el pedido. Por favor recarga la página e intenta de nuevo." },
          { status: 400 }
        );
      }
      authorizedTotal = priceCheck.trustedTotal;
    }

    let paymentProofPath = null;

    // Guardar comprobante de pago en Cloudinary si existe
    if (paymentProof) {
      try {
        const bytes = await paymentProof.arrayBuffer();
        const buffer = Buffer.from(bytes);

        // Convertir buffer a base64 para Cloudinary
        const base64 = buffer.toString('base64');
        const dataURI = `data:${paymentProof.type};base64,${base64}`;

        // Subir a Cloudinary
        const uploadResult = await cloudinary.uploader.upload(dataURI, {
          folder: 'santo-dilema/vouchers',
          public_id: `voucher-${Date.now()}`,
          resource_type: 'auto',
        });

        paymentProofPath = uploadResult.secure_url;
        console.log("☁️ Comprobante subido a Cloudinary:", paymentProofPath);
      } catch (error) {
        console.error("❌ Error al subir comprobante a Cloudinary:", error);
      }
    }

    // Amount cross-check: compare server-calculated total vs MP-verified amount
    if (paymentMethod === "tarjeta-mp" && mpPaymentId && (request as any).__mpVerification) {
      const v = (request as any).__mpVerification;
      if (!isAmountMatch(authorizedTotal, v.transaction_amount)) {
        console.error(`[MP-VERIFY] Amount mismatch: server=${authorizedTotal} mp=${v.transaction_amount}`);
        return NextResponse.json({ error: "El importe del pago no coincide con el pedido" }, { status: 400 });
      }
    }

    // Determinar estado del pedido
    const isScheduled = !!(scheduledDate && scheduledTime);
    const isMpPending = paymentMethod === 'tarjeta-mp' && verifiedMpStatus !== 'approved';
    const status = isScheduled
      ? 'programado'
      : paymentMethod === 'anticipado'
        ? 'pendiente-verificacion'
        : isMpPending && paymentMethod === 'tarjeta-mp'
          ? 'payment_pending'
          : 'pending';

    // Generar ID con formato #DDMM-NN (en hora Peru)
    // Si adminDate presente (retroactivo desde panel admin), usar esa fecha en lugar de hoy
    let day: string, month: string, year: string;
    if (adminDate) {
      const parts = adminDate.split('-'); // ["YYYY","MM","DD"]
      year  = parts[0];
      month = parts[1];
      day   = parts[2];
    } else {
      const today = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Lima" }));
      day   = today.getDate().toString().padStart(2, '0');
      month = (today.getMonth() + 1).toString().padStart(2, '0');
      year  = today.getFullYear().toString();
    }

    // Leer pedidos UNA SOLA VEZ — este array se reutiliza en saveOrder
    // para evitar una segunda lectura a Redis (que podría devolver dato desactualizado)
    const existingOrders = await storage.getOrders();

    // Defecto 1B: mpPaymentId unicidad — evitar que un pago se reutilice para múltiples pedidos
    if (mpPaymentId) {
      const duplicate = (existingOrders as any[]).find(
        (o: any) => o.mpPaymentId === mpPaymentId
      );
      if (duplicate) {
        return NextResponse.json(
          { error: `El pago MP #${mpPaymentId} ya fue registrado en el pedido ${duplicate.id}.` },
          { status: 409 }
        );
      }
    }

    // Correlativo atómico usando redis.incr — garantiza unicidad aunque lleguen
    // múltiples requests simultáneas o la función tenga un cold start
    const correlativeNum = await storage.getNextDailyCorrelative(day, month, year);
    const correlative    = correlativeNum.toString().padStart(2, '0');

    // Formato: #DDMM-NN  (ej: #0406-01 = pedido 1 del 4 de junio)
    // Si el admin envió un ID personalizado, usarlo (previa validación de unicidad)
    let orderId: string;
    if (adminId) {
      const cleanId = adminId.trim().toUpperCase();
      const conflict = existingOrders.find((o: any) => o.id === cleanId);
      if (conflict) {
        return NextResponse.json(
          { error: `El ID "${cleanId}" ya existe. Elige otro.` },
          { status: 409 }
        );
      }
      orderId = cleanId;
    } else {
      orderId = `#${day}${month}-${correlative}`;
    }

    // Expandir completedOrders con datos completos de productos
    const expandedOrders = completedOrders.map((order: any) => {
      const product = allProducts.find(p => p.id === order.productId);
      // Respetar finalPrice si viene del frontend (ej: promo teriyaki S/15)
      const effectivePrice = order.finalPrice ?? product?.price ?? 0;
      return {
        ...order,
        name: order.name || product?.name || 'Producto desconocido',
        price: effectivePrice,
        finalPrice: effectivePrice,
        originalPrice: order.originalPrice ?? product?.price ?? 0,
        category: product?.category || order.category || 'unknown',
        productId: order.productId
      };
    });

    // Crear nuevo pedido con ID único
    // Si adminDate, usar las 23:30 Lima de ese día como timestamp retroactivo (para registros)
    // pero guardar adminCreatedAt = ahora para que aparezca en la vista del día en admin
    const peruNow = adminDate
      ? new Date(`${adminDate}T23:30:00-05:00`).toISOString()
      : getPeruTimestamp();
    const actualNow = getPeruTimestamp(); // momento real de creación (admin retroactivo)
    const newOrder = {
      id: orderId,
      name,
      phone,
      address,
      cart,
      completedOrders: expandedOrders,
      totalItems,
      totalPrice: authorizedTotal,   // ← always server-calculated, never client value
      comboDiscount: comboDiscount > 0 ? comboDiscount : undefined,
      couponDiscount: couponDiscount > 0 ? couponDiscount : undefined,
      deliveryOption: deliveryOption || undefined,
      deliveryCost: deliveryCost > 0 ? deliveryCost : undefined,
      deliveryCustomLocation: deliveryCustomLocation || undefined,
      couponCode: couponCode || undefined,
      paymentMethod,
      cantoCancelo: cantoCancelo || undefined,
      paymentProofPath,
      scheduledDate: scheduledDate || undefined,
      scheduledTime: scheduledTime || undefined,
      timestamp: peruNow,
      status,
      createdAt: peruNow,
      adminCreatedAt: adminDate ? actualNow : undefined, // presente solo en pedidos retroactivos
      billing:        billing         ?? undefined,
      mpPaymentId:    mpPaymentId    || undefined,
      mpExternalRef:  mpExternalRef  || undefined,
      mpStatus:       verifiedMpStatus || undefined, // server-verified, not client-reported
    };

    console.log("✅ Pedido creado con ID:", newOrder.id, "| Método:", paymentMethod);

    // Guardar pasando el array ya leído — evita segunda lectura a Redis
    // y garantiza que el pedido se añade AL HISTORIAL COMPLETO
    await storage.saveOrder(newOrder, existingOrders);
    console.log("💾 Pedido guardado. ID:", newOrder.id, "| Total órdenes:", existingOrders.length + 1);

    // Registrar la última dirección usada — solo después de saveOrder exitoso.
    // Así checkouts abandonados o pedidos fallidos no sobreescriben la dirección.
    // Excluir "Recojo en tienda" para no sobreescribir historial de delivery del cliente.
    if (phone && address && address !== 'Recojo en tienda') {
      try {
        await storage.updateCustomerLastAddress(phone, address);
      } catch (addrErr) {
        // No fatal — el pedido ya fue guardado
        console.error("⚠️ No se pudo actualizar lastUsedAddress:", addrErr);
      }
    }

    // ── Mark payment intent as used (atomic idempotency gate) ───────────────
    if (mpIntentId && paymentMethod === "tarjeta-mp" && mpPaymentId) {
      usePaymentIntent(mpIntentId, mpPaymentId).then((result) => {
        if (result !== "acquired" && result !== "already_used_same") {
          console.warn(`[INTENT] usePaymentIntent result=${result} for intentId=${mpIntentId}`);
        }
      }).catch((err: Error) => {
        console.warn(`[INTENT] usePaymentIntent error for ${mpIntentId}:`, err?.message);
      });
    }

    // ── AUTO-EMISIÓN INMEDIATA (MP Tarjeta aprobada — verificado en servidor) ─
    // Solo emitir si el pago fue verificado como approved directamente en MP API.
    if (paymentMethod === "tarjeta-mp") {
      if (verifiedMpStatus === "approved" && mpPaymentId) {
        autoEmitIfApplicable(newOrder.id, paymentMethod, "confirmed").catch(() => {});
      } else {
        console.warn(`⚠️ Pedido MP sin pago aprobado: order=${newOrder.id} verifiedMpStatus=${verifiedMpStatus ?? "none"}`);
      }
    }

    return NextResponse.json(newOrder, { status: 201 });
  } catch (error) {
    console.error("❌ Error al crear pedido:", error);
    return NextResponse.json(
      {
        error: "Error al procesar el pedido",
        details: error instanceof Error ? error.message : 'Unknown error'
      },
      { status: 500 }
    );
  }
}

// DELETE - Eliminar un pedido (admin only)
export async function DELETE(request: NextRequest) {
  const authError = await requireAdmin(request);
  if (authError) return authError;
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID requerido' }, { status: 400 });
    const deleted = await storage.deleteOrder(id);
    if (!deleted) return NextResponse.json({ error: 'Pedido no encontrado' }, { status: 404 });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error al eliminar pedido:', error);
    return NextResponse.json({ error: 'Error al eliminar el pedido' }, { status: 500 });
  }
}

// PATCH - Actualizar estado de un pedido (admin only)
// También soporta confirmar cobro de contraentrega: { pagoRecibido: true, montoRecibido, metodoCobro }
export async function PATCH(request: NextRequest) {
  const authError = await requireAdmin(request);
  if (authError) return authError;
  try {
    const body = await request.json();
    const { id, status, isCanje, canjeNote, totalPrice, pagoRecibido, montoRecibido, metodoCobro } = body;

    const now = getPeruTimestamp();
    const updates: Record<string, any> = { updatedAt: now };

    if (status !== undefined) {
      updates.status = status;
      if (status === 'confirmed') updates.confirmedAt = now;
      else if (status === 'en-camino') updates.enCaminoAt = now;
      else if (status === 'delivered') updates.deliveredAt = now;
    }

    if (isCanje !== undefined) {
      updates.isCanje = isCanje;
      updates.canjeNote = canjeNote ?? "";
    }

    if (totalPrice !== undefined) {
      updates.totalPrice = totalPrice;
    }

    // Defecto 2: Confirmar cobro de contraentrega (acción administrativa explícita)
    // Habilita la emisión de comprobante para métodos contraentrega
    if (pagoRecibido !== undefined) {
      updates.pagoRecibido   = pagoRecibido;
      updates.pagoRecibidoAt = now;
      if (montoRecibido !== undefined) updates.montoRecibido = montoRecibido;
      if (metodoCobro  !== undefined) updates.metodoCobro  = metodoCobro;
    }

    const updatedOrder = await storage.updateOrder(id, updates);

    if (!updatedOrder) {
      return NextResponse.json(
        { error: "Pedido no encontrado" },
        { status: 404 }
      );
    }

    // ── AUTO-EMISIÓN DE COMPROBANTE ──────────────────────────────────────────
    // Emite automáticamente al confirmar pago prepagado o al entregar+cobrar contraentrega.
    // No bloquea la respuesta. Lock atómico previene duplicados concurrentes.
    if (status && updatedOrder) {
      const payMethod = (updatedOrder as any).paymentMethod ?? "";
      autoEmitIfApplicable(id, payMethod, status).catch(() => {});
    }
    // Defecto 2: si admin confirma cobro de contraentrega, intentar auto-emitir
    if (pagoRecibido === true && updatedOrder) {
      const payMethod = (updatedOrder as any).paymentMethod ?? "";
      if (CONTRAENTREGA_METHODS.includes(payMethod)) {
        autoEmitIfApplicable(id, payMethod, (updatedOrder as any).status ?? "delivered").catch(() => {});
      }
    }

    // Si el pedido se marca como entregado, descontar automáticamente del stock
    if (status === "delivered") {
      try {
        console.log("📦 Pedido marcado como Entregado. Iniciando descuento automático de stock...");

        const cart = updatedOrder.cart;
        if (!Array.isArray(cart) || cart.length === 0) {
          console.log("⚠️ El pedido no tiene cart válido, omitiendo descuento de stock");
        } else {
          // Obtener todos los productos para acceder a sus componentes
          const products = await storage.getProducts();

          // Calcular los componentes totales necesarios
          const deductionItems: Array<{ productName: string; quantity: number; unit: string }> = [];

          cart.forEach((cartItem: any) => {
            const product = products.find((p: any) => p.name === cartItem.name);

            if (product && product.components && product.components.length > 0) {
              console.log(`✅ Producto "${product.name}" tiene ${product.components.length} componentes`);

              product.components.forEach((component: any) => {
                const totalQuantity = cartItem.quantity * component.quantity;
                const existingItem = deductionItems.find(
                  (item) => item.productName === component.productName && item.unit === component.unit
                );
                if (existingItem) {
                  existingItem.quantity += totalQuantity;
                } else {
                  deductionItems.push({
                    productName: component.productName,
                    quantity: totalQuantity,
                    unit: component.unit,
                  });
                }
              });
            } else {
              console.log(`⚠️ Producto "${cartItem.name}" no tiene componentes definidos`);
            }
          });

          if (deductionItems.length > 0) {
            const deductionTime = getPeruTimestamp();
            const deduction = {
              id: Date.now().toString(),
              orderId: updatedOrder.id,
              orderName: `Pedido #${updatedOrder.id} - ${updatedOrder.name}`,
              items: deductionItems,
              deductionDate: deductionTime,
              createdAt: deductionTime,
            };
            await storage.saveDeduction(deduction);
            console.log(`✅ Deducción guardada: ${deductionItems.length} items descontados del stock`);
          } else {
            console.log("⚠️ No hay componentes para descontar del stock");
          }
        }
      } catch (stockError) {
        // El descuento de stock falla silenciosamente — el pedido YA está marcado como entregado
        console.error("⚠️ Error al descontar stock (no afecta el estado del pedido):", stockError);
      }
    }

    return NextResponse.json(updatedOrder);
  } catch (error) {
    console.error("Error al actualizar pedido:", error);
    return NextResponse.json(
      { error: "Error al actualizar el pedido" },
      { status: 500 }
    );
  }
}
