"use client";

import { useState, useRef, useCallback } from "react";
import type { SaleCartItem, DeliveryModality, SaleChannel, PaymentMethod } from "@/lib/sales-types";
import { ADMIN_DELIVERY_COSTS } from "@/lib/sales-types";
import ComprobanteSelector, { type ComprobanteConfig } from "./ComprobanteSelector";

// ── Product catalog (mirrors price-engine + BACKDATE_PRODUCTS) ───────────────
const CATALOG = [
  { id: "pequeno-dilema",        name: "Pequeño Dilema",        price: 22.00,  cat: "fat",    emoji: "🍗", commercialCode: "SD-01" },
  { id: "duo-dilema",            name: "Dúo Dilema",            price: 34.00,  cat: "fat",    emoji: "🍗", commercialCode: "SD-02" },
  { id: "santo-pecado",          name: "Santo Pecado",          price: 46.00,  cat: "fat",    emoji: "🍗", commercialCode: "SD-03" },
  { id: "chiguan-alitas",        name: "Chiguan Alitas",        price: 12.00,  cat: "fat",    emoji: "🍗", commercialCode: "SD-04" },
  { id: "ensalada-clasica",      name: "Clásica Fresh Bowl",    price: 18.50,  cat: "fit",    emoji: "🥗", commercialCode: "SD-05" },
  { id: "ensalada-proteica",     name: "César Power Bowl",      price: 22.50,  cat: "fit",    emoji: "🥗", commercialCode: "SD-06" },
  { id: "ensalada-caesar",       name: "Protein Fit Bowl",      price: 23.50,  cat: "fit",    emoji: "🥗", commercialCode: "SD-07" },
  { id: "ensalada-mediterranea", name: "Tuna Fresh Bowl",       price: 23.50,  cat: "fit",    emoji: "🥗", commercialCode: "SD-08" },
  { id: "cobb-supreme-bowl",     name: "Cobb Supreme Bowl",     price: 22.50,  cat: "fit",    emoji: "🥗", commercialCode: "SD-09" },
  { id: "crispy-chicken-bowl",   name: "Crispy Chicken Bowl",   price: 22.50,  cat: "fit",    emoji: "🥗", commercialCode: "SD-10" },
  { id: "pasta-power-bowl",      name: "Pasta Power Bowl",      price: 22.50,  cat: "fit",    emoji: "🥗", commercialCode: "SD-11" },
  { id: "taco-duo",              name: "Dúo de Tacos",          price: 24.90,  cat: "taco",   emoji: "🌮", commercialCode: "SD-12" },
  { id: "burger-duo",            name: "Dúo Mini Burgers",      price: 19.90,  cat: "burger", emoji: "🍔", commercialCode: "SD-13" },
  { id: "burger-trio",           name: "Trío Mini Burgers",     price: 23.50,  cat: "burger", emoji: "🍔", commercialCode: "SD-14" },
  { id: "combo-chiguan",         name: "Combo Chiguan",         price: 20.00,  cat: "combo",  emoji: "🔥", commercialCode: "SD-15" },
  { id: "combo-perfecto",        name: "Combo Perfecto",        price: 40.00,  cat: "combo",  emoji: "🔥", commercialCode: "SD-16" },
  { id: "combo-especial",        name: "Combo Especial",        price: 42.00,  cat: "combo",  emoji: "🔥", commercialCode: "SD-17" },
  { id: "combo-placer",          name: "Combo Placer",          price: 41.00,  cat: "combo",  emoji: "🔥", commercialCode: "SD-18" },
  { id: "combo-alitas",          name: "Combo Alitas",          price: 52.00,  cat: "combo",  emoji: "🔥", commercialCode: "SD-19" },
  { id: "combo-santo-dilema",    name: "Combo Santo Dilema",    price: 76.00,  cat: "combo",  emoji: "🔥", commercialCode: "SD-20" },
  { id: "coca-cola",             name: "Coca Cola 500ml",       price: 4.00,   cat: "bebida", emoji: "🥤", commercialCode: "SD-21" },
  { id: "inka-cola",             name: "Inka Cola 500ml",       price: 4.00,   cat: "bebida", emoji: "🥤", commercialCode: "SD-22" },
  { id: "sprite",                name: "Sprite 500ml",          price: 4.00,   cat: "bebida", emoji: "🥤", commercialCode: "SD-23" },
  { id: "fanta",                 name: "Fanta 500ml",           price: 4.00,   cat: "bebida", emoji: "🥤", commercialCode: "SD-24" },
  { id: "agua-mineral",          name: "Agua mineral",          price: 4.00,   cat: "bebida", emoji: "💧", commercialCode: "SD-25" },
];

const CATEGORIES = [
  { id: "todos",  label: "Todo",     emoji: "🍽️" },
  { id: "fat",    label: "Alitas",   emoji: "🍗" },
  { id: "fit",    label: "Fit",      emoji: "🥗" },
  { id: "taco",   label: "Tacos",    emoji: "🌮" },
  { id: "burger", label: "Burgers",  emoji: "🍔" },
  { id: "combo",  label: "Combos",   emoji: "🔥" },
  { id: "bebida", label: "Bebidas",  emoji: "🥤" },
];

const SALSAS = [
  { id: "barbecue",        name: "BBQ ahumada" },
  { id: "buffalo-picante", name: "Santo Picante" },
  { id: "ahumada",         name: "Acevichada Imperial" },
  { id: "parmesano-ajo",   name: "Crispy Celestial" },
  { id: "anticuchos",      name: "Parrillera" },
  { id: "honey-mustard",   name: "Honey Mustard" },
  { id: "teriyaki",        name: "Oriental Teriyaki" },
  { id: "macerichada",     name: "Sweet & Sour" },
];

const EXTRAS = [
  { id: "extra-papas",    name: "Extra papas",   price: 5.00 },
  { id: "extra-salsa",    name: "Extra salsa",   price: 3.00 },
  { id: "extra-aderezo",  name: "Extra aderezo", price: 3.00 },
  { id: "pollo-grillado", name: "Pollo grillado",price: 5.00 },
];

const SALSA_PRODUCTS = ["pequeno-dilema","duo-dilema","santo-pecado","chiguan-alitas","taco-duo","burger-duo","burger-trio"];
const EXTRAS_PRODUCTS = ["pequeno-dilema","duo-dilema","santo-pecado","taco-duo","burger-duo","burger-trio",
  "combo-perfecto","combo-especial","combo-placer","combo-alitas","combo-santo-dilema",
  "ensalada-clasica","ensalada-proteica","ensalada-caesar","ensalada-mediterranea",
  "cobb-supreme-bowl","crispy-chicken-bowl","pasta-power-bowl"];

const PAYMENT_METHODS: { id: PaymentMethod; label: string; emoji: string }[] = [
  { id: "yape",          label: "Yape",          emoji: "💜" },
  { id: "plin",          label: "Plin",           emoji: "💙" },
  { id: "efectivo",      label: "Efectivo",       emoji: "💵" },
  { id: "transferencia", label: "Transferencia",  emoji: "🏦" },
  { id: "tarjeta",       label: "Tarjeta",        emoji: "💳" },
  { id: "otros",         label: "Otros",          emoji: "📱" },
];

function generateIdempotencyKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function normalizePhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.startsWith("51") && digits.length === 11) return digits.slice(2);
  return digits.slice(-9);
}

// ── Types ─────────────────────────────────────────────────────────────────────

interface AddItemDraft {
  product: (typeof CATALOG)[0];
  salsas: string[];
  extras: string[];
  notes: string;
}

type PanelView = "catalog" | "payment" | "done";

interface PaymentEntry {
  method: PaymentMethod;
  amount: string;
  referencia: string;
  idempotencyKey: string; // stable per-slot key — never regenerated
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface VentaRapidaProps {
  authFetch: (url: string, options?: RequestInit) => Promise<Response>;
  onSaleCreated?: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function VentaRapida({ authFetch, onSaleCreated }: VentaRapidaProps) {
  // Catalog state
  const [catFilter, setCatFilter] = useState("todos");
  const [addDraft, setAddDraft] = useState<AddItemDraft | null>(null);

  // Cart
  const [cart, setCart] = useState<SaleCartItem[]>([]);

  // Client info (profile — never overwritten by fiscal data)
  const [clienteName, setClienteName] = useState("");
  const [clientePhone, setClientePhone] = useState("");
  const [clienteAddress, setClienteAddress] = useState("");
  const [clienteEmail, setClienteEmail] = useState("");
  const [channel, setChannel] = useState<SaleChannel>("presencial");

  // CRM autocomplete
  const [crmStatus, setCrmStatus] = useState<"idle" | "searching" | "found" | "new">("idle");
  const [crmAutoName, setCrmAutoName] = useState<string | null>(null);
  const phoneSearchRef = useRef<string>("");
  const [delivery, setDelivery] = useState<DeliveryModality>("recojo");

  // Comprobante config (fiscal — independent from client profile)
  const [comprobanteConfig, setComprobanteConfig] = useState<ComprobanteConfig>({
    modalidad: "simple",
    idempotencyKey: generateIdempotencyKey(),
  });

  // Panel view
  const [view, setView] = useState<PanelView>("catalog");
  const [currentSale, setCurrentSale] = useState<any>(null);
  // Mobile cart drawer
  const [cartOpen, setCartOpen] = useState(false);

  // Payment — each slot has a stable idempotency key generated once at slot creation
  const [payments, setPayments] = useState<PaymentEntry[]>([
    { method: "yape", amount: "", referencia: "", idempotencyKey: generateIdempotencyKey() },
  ]);
  const [paymentLoading, setPaymentLoading] = useState(false);
  const [paymentError, setPaymentError] = useState("");

  // Comprobante
  const [comprobante, setComprobante] = useState<any>(null);
  const [compLoading, setCompLoading] = useState(false);
  const [compError, setCompError] = useState("");

  // Loading / error for creating sale
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");

  // Idempotency key — regenerated per new sale attempt
  const idempKey = useRef(generateIdempotencyKey());

  // ── Computed ───────────────────────────────────────────────────────────────
  const filteredProducts = catFilter === "todos"
    ? CATALOG
    : CATALOG.filter((p) => p.cat === catFilter);

  const deliveryCost = ADMIN_DELIVERY_COSTS[delivery];
  const subtotal = cart.reduce((s, i) => s + i.price * i.qty, 0);
  const totalPrice = parseFloat((subtotal + deliveryCost).toFixed(2));
  const totalPaid = payments.reduce((s, p) => s + (parseFloat(p.amount) || 0), 0);
  const saldo = parseFloat((totalPrice - totalPaid).toFixed(2));

  // ── Cart ops ───────────────────────────────────────────────────────────────
  function openAddDraft(product: (typeof CATALOG)[0]) {
    setAddDraft({ product, salsas: [], extras: [], notes: "" });
  }

  function confirmAddItem() {
    if (!addDraft) return;
    const { product, salsas, extras, notes } = addDraft;

    // Calculate price with extras
    let price = product.price;
    for (const e of extras) {
      const ex = EXTRAS.find((x) => x.id === e);
      if (ex) price += ex.price;
    }

    // Check if same item (same id + same salsas + same extras) already in cart
    const key = `${product.id}|${salsas.sort().join(",")}|${extras.sort().join(",")}`;
    const existing = cart.find(
      (i) =>
        i.id === product.id &&
        (i.salsas ?? []).sort().join(",") === salsas.sort().join(",") &&
        (i.extras ?? []).sort().join(",") === extras.sort().join(",")
    );

    if (existing) {
      setCart((c) =>
        c.map((i) =>
          i.id === product.id &&
          (i.salsas ?? []).sort().join(",") === salsas.sort().join(",") &&
          (i.extras ?? []).sort().join(",") === extras.sort().join(",")
            ? { ...i, qty: i.qty + 1 }
            : i
        )
      );
    } else {
      const item: SaleCartItem = {
        id: product.id,
        name: product.name,
        price,
        qty: 1,
        ...(product.commercialCode ? { commercialCode: product.commercialCode } : {}),
        ...(salsas.length > 0 ? { salsas } : {}),
        ...(extras.length > 0 ? { extras } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      };
      setCart((c) => [...c, item]);
    }
    setAddDraft(null);
  }

  function changeQty(idx: number, delta: number) {
    setCart((c) => {
      const updated = [...c];
      updated[idx] = { ...updated[idx], qty: updated[idx].qty + delta };
      if (updated[idx].qty <= 0) updated.splice(idx, 1);
      return updated;
    });
  }

  function removeItem(idx: number) {
    setCart((c) => c.filter((_, i) => i !== idx));
  }

  function resetAll() {
    setCart([]);
    setClienteName("");
    setClientePhone("");
    setClienteAddress("");
    setClienteEmail("");
    setChannel("presencial");
    setCrmStatus("idle");
    setCrmAutoName(null);
    phoneSearchRef.current = "";
    setDelivery("recojo");
    setComprobanteConfig({ modalidad: "simple", idempotencyKey: generateIdempotencyKey() });
    setView("catalog");
    setCurrentSale(null);
    setPayments([{ method: "yape", amount: "", referencia: "", idempotencyKey: generateIdempotencyKey() }]);
    setCartOpen(false);
    setPaymentError("");
    setComprobante(null);
    setCompError("");
    setSubmitError("");
    idempKey.current = generateIdempotencyKey();
  }

  // ── CRM phone lookup ───────────────────────────────────────────────────────
  const lookupPhone = useCallback(async (raw: string) => {
    const normalized = normalizePhone(raw);
    if (normalized.length !== 9) {
      setCrmStatus("idle");
      return;
    }
    phoneSearchRef.current = normalized;
    setCrmStatus("searching");
    try {
      const res = await authFetch(`/api/customer-profiles?phone=${normalized}`);
      if (!res.ok || phoneSearchRef.current !== normalized) return;
      const data = await res.json();
      const name: string | undefined = data.nameOverride || data.name;
      if (phoneSearchRef.current !== normalized) return;
      if (name) {
        setCrmAutoName(name);
        setClienteName(name);
        setCrmStatus("found");
      } else {
        setCrmStatus("new");
      }
    } catch {
      if (phoneSearchRef.current === normalizePhone(raw)) setCrmStatus("idle");
    }
  }, [authFetch]);

  // ── Create sale ────────────────────────────────────────────────────────────
  async function handleCreateSale() {
    if (!clienteName.trim()) { setSubmitError("Ingresa el nombre del cliente"); return; }
    if (cart.length === 0) { setSubmitError("El carrito está vacío"); return; }
    // Fiscal validations (non-blocking — server validates too)
    if (comprobanteConfig.modalidad === "simple" && totalPrice > 700) {
      setSubmitError("Boleta simple no válida para importes > S/700. Selecciona Boleta con DNI o Factura.");
      return;
    }
    if (comprobanteConfig.modalidad === "empresarial" && (comprobanteConfig.receptorRuc ?? "").length !== 11) {
      setSubmitError("RUC debe tener 11 dígitos");
      return;
    }
    if (comprobanteConfig.modalidad === "empresarial" && !(comprobanteConfig.receptorRazonSocial ?? "").trim()) {
      setSubmitError("Ingresa la razón social para la factura");
      return;
    }

    setSubmitting(true);
    setSubmitError("");

    try {
      const res = await authFetch("/api/ventas", {
        method: "POST",
        body: JSON.stringify({
          idempotencyKey: idempKey.current,
          channel,
          deliveryModality: delivery,
          clienteName: clienteName.trim(),
          clientePhone: clientePhone.trim() || undefined,
          clienteAddress: clienteAddress.trim() || undefined,
          clienteEmail: clienteEmail.trim() || undefined,
          // Fiscal intent stored on venta for reference (not used as receptor automatically)
          requiereFactura: comprobanteConfig.modalidad === "empresarial",
          cart,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Error al crear venta");
        return;
      }
      setCurrentSale(data.sale);
      // Pre-fill payment amount with total — stable key generated here
      setPayments([{ method: "yape", amount: data.sale.totalPrice.toFixed(2), referencia: "", idempotencyKey: generateIdempotencyKey() }]);
      // CRM upsert — fire-and-forget
      const normalizedPhone = normalizePhone(clientePhone);
      if (normalizedPhone.length === 9) {
        authFetch("/api/customer-profiles", {
          method: "POST",
          body: JSON.stringify({ phone: normalizedPhone, name: clienteName.trim(), tags: [] }),
        }).catch(() => {});
      }
      setView("payment");
    } catch (e: any) {
      setSubmitError(e.message ?? "Error de red");
    } finally {
      setSubmitting(false);
    }
  }

  // ── Register payment ───────────────────────────────────────────────────────
  async function handlePay() {
    if (!currentSale) return;
    setPaymentLoading(true);
    setPaymentError("");

    try {
      for (const pmt of payments) {
        const amt = parseFloat(pmt.amount);
        if (!amt || amt <= 0) continue;
        const res = await authFetch(`/api/ventas/${currentSale.id}/pagos`, {
          method: "POST",
          body: JSON.stringify({
            idempotencyKey: pmt.idempotencyKey, // stable — safe to retry, no duplicate
            method: pmt.method,
            amount: amt,
            referencia: pmt.referencia.trim() || undefined,
          }),
        });
        const data = await res.json();
        if (!res.ok) {
          setPaymentError(data.error ?? "Error al registrar pago");
          return;
        }
        // Update local sale with latest totals
        setCurrentSale((prev: any) => ({
          ...prev,
          totalPaid: data.totalPaid,
          saldoPendiente: data.saldoPendiente,
          paymentState: data.paymentState,
        }));
      }
      setView("done");
    } catch (e: any) {
      setPaymentError(e.message ?? "Error de red");
    } finally {
      setPaymentLoading(false);
    }
  }

  // ── Emit comprobante ──────────────────────────────────────────────────────
  async function handleEmitirComprobante() {
    if (!currentSale) return;
    setCompLoading(true);
    setCompError("");
    try {
      const cfg = comprobanteConfig;
      let body: Record<string, unknown>;

      if (cfg.modalidad === "dividir" && cfg.splits) {
        // División
        body = {
          dividir: true,
          comprobantes: cfg.splits.map((s) => ({
            idempotencyKey: s.idempotencyKey,
            tipo: s.tipo,
            modalidad: s.modalidad,
            importe: parseFloat(s.importe) || 0,
            receptorDoc: s.modalidad === "dni" ? s.receptorDni
              : s.modalidad === "empresarial" ? s.receptorRuc
              : undefined,
            receptorNombre: s.modalidad === "dni" ? s.receptorNombre
              : s.modalidad === "empresarial" ? s.receptorRazonSocial
              : undefined,
          })),
        };
      } else {
        body = {
          idempotencyKey: cfg.idempotencyKey,
          tipo: cfg.modalidad === "empresarial" ? "factura" : "boleta",
          modalidad: cfg.modalidad,
          receptorDoc: cfg.modalidad === "dni" ? cfg.receptorDni
            : cfg.modalidad === "empresarial" ? cfg.receptorRuc
            : undefined,
          receptorNombre: cfg.modalidad === "dni" ? cfg.receptorNombre
            : cfg.modalidad === "empresarial" ? cfg.receptorRazonSocial
            : undefined,
          receptorEmail: cfg.modalidad === "dni" ? cfg.receptorEmail
            : cfg.modalidad === "empresarial" ? cfg.receptorEmail
            : undefined,
          receptorDireccion: cfg.modalidad === "empresarial" ? cfg.receptorDireccion : undefined,
        };
      }

      const res = await authFetch(`/api/ventas/${currentSale.id}/comprobante`, {
        method: "POST",
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setCompError(data.error ?? "Error al emitir");
        return;
      }
      // Single comprobante or division (use first for display)
      setComprobante(data.comprobante ?? data.comprobantes?.[0] ?? null);
    } catch (e: any) {
      setCompError(e.message ?? "Error de red");
    } finally {
      setCompLoading(false);
    }
  }

  // ── Render: Add item modal ─────────────────────────────────────────────────
  if (addDraft) {
    const { product, salsas, extras, notes } = addDraft;
    const needsSalsa = SALSA_PRODUCTS.includes(product.id);
    const needsExtras = EXTRAS_PRODUCTS.includes(product.id);

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
        <div className="bg-white rounded-2xl shadow-2xl max-w-sm w-full max-h-[90vh] overflow-y-auto">
          <div className="p-5 border-b">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-gray-400 uppercase tracking-wide font-bold">{product.emoji} Agregar</p>
                <h3 className="text-lg font-black text-gray-900">{product.name}</h3>
                <p className="text-[#F58424] font-bold">
                  S/ {(product.price + extras.reduce((s, e) => s + (EXTRAS.find(x => x.id === e)?.price ?? 0), 0)).toFixed(2)}
                </p>
              </div>
              <button onClick={() => setAddDraft(null)} className="p-2 text-gray-400 hover:text-gray-600 rounded-lg">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
                </svg>
              </button>
            </div>
          </div>

          <div className="p-5 space-y-5">
            {needsSalsa && (
              <div>
                <p className="text-sm font-bold text-gray-700 mb-2">Salsa(s)</p>
                <div className="grid grid-cols-2 gap-2">
                  {SALSAS.map((s) => (
                    <label key={s.id} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={salsas.includes(s.id)}
                        onChange={() => setAddDraft((d) => d ? {
                          ...d,
                          salsas: d.salsas.includes(s.id)
                            ? d.salsas.filter((x) => x !== s.id)
                            : [...d.salsas, s.id],
                        } : d)}
                        className="accent-[#F58424]"
                      />
                      <span className="text-sm text-gray-700">{s.name}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {needsExtras && (
              <div>
                <p className="text-sm font-bold text-gray-700 mb-2">Extras</p>
                <div className="space-y-2">
                  {EXTRAS.map((e) => (
                    <label key={e.id} className="flex items-center justify-between gap-2 cursor-pointer">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={extras.includes(e.id)}
                          onChange={() => setAddDraft((d) => d ? {
                            ...d,
                            extras: d.extras.includes(e.id)
                              ? d.extras.filter((x) => x !== e.id)
                              : [...d.extras, e.id],
                          } : d)}
                          className="accent-[#F58424]"
                        />
                        <span className="text-sm text-gray-700">{e.name}</span>
                      </div>
                      {e.price > 0 && <span className="text-xs text-[#F58424] font-semibold">+S/{e.price.toFixed(2)}</span>}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="text-sm font-bold text-gray-700 mb-1">Nota (opcional)</p>
              <input
                type="text"
                value={notes}
                onChange={(e) => setAddDraft((d) => d ? { ...d, notes: e.target.value } : d)}
                placeholder="Ej: sin papas, extra crujiente..."
                className="w-full border border-gray-200 rounded-xl px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]"
              />
            </div>

            <button
              onClick={confirmAddItem}
              className="w-full bg-[#F58424] hover:bg-[#e0761f] text-white font-bold py-3 rounded-xl transition-colors"
            >
              Agregar al carrito
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Render: Done view ──────────────────────────────────────────────────────
  if (view === "done" && currentSale) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] gap-6 p-8">
        <div className="text-center">
          <div className="text-6xl mb-4">✅</div>
          <h2 className="text-2xl font-black text-gray-900">Venta registrada</h2>
          <p className="text-gray-500 mt-1">{currentSale.id}</p>
          <div className="mt-4 bg-green-50 rounded-xl p-4 text-left space-y-1">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Total</span>
              <span className="font-bold">S/ {currentSale.totalPrice?.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Pagado</span>
              <span className="font-bold text-green-700">S/ {currentSale.totalPaid?.toFixed(2)}</span>
            </div>
            {(currentSale.saldoPendiente ?? 0) > 0.01 && (
              <div className="flex justify-between text-sm">
                <span className="text-orange-600 font-semibold">Saldo pendiente</span>
                <span className="font-bold text-orange-600">S/ {currentSale.saldoPendiente?.toFixed(2)}</span>
              </div>
            )}
          </div>
        </div>

        {comprobante ? (
          <div className="w-full max-w-sm bg-amber-50 border border-amber-200 rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-xs font-black text-amber-700 bg-amber-200 px-2 py-0.5 rounded">
                SIMULACION — SIN VALIDEZ TRIBUTARIA
              </span>
            </div>
            <p className="text-sm font-bold text-gray-800">{comprobante.serie}-{String(comprobante.numero).padStart(5,"0")}</p>
            <p className="text-sm text-gray-600">{comprobante.receptorNombre}</p>
            <p className="text-sm font-bold text-gray-900 mt-1">Total: S/ {comprobante.montoTotal?.toFixed(2)}</p>
            {comprobante.montoIgv !== null && comprobante.montoIgv !== undefined && (
              <p className="text-xs text-gray-500">Base: S/ {comprobante.montoBase?.toFixed(2)} · IGV: S/ {comprobante.montoIgv?.toFixed(2)}</p>
            )}
            {comprobante.montoIgv === null && (
              <p className="text-xs text-amber-600">IGV no calculado — tasa pendiente confirmar con contador</p>
            )}
          </div>
        ) : (
          <div className="w-full max-w-sm space-y-2">
            <button
              onClick={handleEmitirComprobante}
              disabled={compLoading}
              className="w-full border-2 border-dashed border-amber-400 text-amber-700 font-bold py-3 rounded-xl hover:bg-amber-50 transition-colors disabled:opacity-50"
            >
              {compLoading
                ? "Generando..."
                : comprobanteConfig.modalidad === "empresarial"
                  ? "Generar factura simulada"
                  : comprobanteConfig.modalidad === "dividir"
                    ? "Generar comprobantes divididos"
                    : "Generar boleta simulada"}
            </button>
            {compError && <p className="text-xs text-red-600 text-center">{compError}</p>}
            <p className="text-[10px] text-center text-amber-600 font-semibold">
              SIMULACION — SIN VALIDEZ TRIBUTARIA
            </p>
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={resetAll}
            className="px-6 py-3 bg-[#F58424] text-white font-bold rounded-xl hover:bg-[#e0761f] transition-colors"
          >
            + Nueva venta
          </button>
          <button
            onClick={() => { onSaleCreated?.(); }}
            className="px-6 py-3 bg-gray-100 text-gray-700 font-bold rounded-xl hover:bg-gray-200 transition-colors"
          >
            Ver historial
          </button>
        </div>
      </div>
    );
  }

  // ── Render: Payment view ──────────────────────────────────────────────────
  if (view === "payment" && currentSale) {
    return (
      <div className="max-w-md mx-auto p-4 space-y-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => setView("catalog")}
            className="p-2 text-gray-400 hover:text-gray-700 rounded-lg"
          >
            <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7"/>
            </svg>
          </button>
          <div>
            <h2 className="text-xl font-black text-gray-900">Registrar pago</h2>
            <p className="text-xs text-gray-400">{currentSale.id}</p>
          </div>
        </div>

        <div className="bg-gray-50 rounded-xl p-4">
          <div className="flex justify-between text-sm mb-1">
            <span className="text-gray-600">Total a cobrar</span>
            <span className="font-black text-lg text-gray-900">S/ {currentSale.totalPrice?.toFixed(2)}</span>
          </div>
          {currentSale.deliveryCost > 0 && (
            <p className="text-xs text-gray-400">Incluye delivery S/ {currentSale.deliveryCost?.toFixed(2)}</p>
          )}
        </div>

        <div className="space-y-3">
          {payments.map((pmt, idx) => (
            <div key={idx} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-gray-700">Pago {payments.length > 1 ? idx + 1 : ""}</span>
                {payments.length > 1 && (
                  <button
                    onClick={() => setPayments((p) => p.filter((_, i) => i !== idx))}
                    className="text-xs text-red-500 hover:text-red-700"
                  >
                    Quitar
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {PAYMENT_METHODS.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setPayments((p) => p.map((x, i) => i === idx ? { ...x, method: m.id } : x))}
                    className={`py-2 rounded-lg text-xs font-bold transition-all ${pmt.method === m.id ? "bg-[#F58424] text-white" : "bg-gray-50 text-gray-600 hover:bg-gray-100"}`}
                  >
                    {m.emoji} {m.label}
                  </button>
                ))}
              </div>

              <div className="flex gap-2">
                <div className="flex-1">
                  <label className="text-xs text-gray-500 font-semibold">Monto</label>
                  <div className="flex items-center gap-1 mt-0.5">
                    <span className="text-sm font-bold text-gray-500">S/</span>
                    <input
                      type="number"
                      step="0.10"
                      min="0"
                      value={pmt.amount}
                      onChange={(e) => setPayments((p) => p.map((x, i) => i === idx ? { ...x, amount: e.target.value } : x))}
                      className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424]"
                    />
                  </div>
                </div>
                {(pmt.method === "yape" || pmt.method === "plin" || pmt.method === "transferencia") && (
                  <div className="flex-1">
                    <label className="text-xs text-gray-500 font-semibold">Referencia</label>
                    <input
                      type="text"
                      value={pmt.referencia}
                      onChange={(e) => setPayments((p) => p.map((x, i) => i === idx ? { ...x, referencia: e.target.value } : x))}
                      placeholder="Código op."
                      className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#F58424] mt-0.5"
                    />
                  </div>
                )}
              </div>

              {pmt.method === "efectivo" && parseFloat(pmt.amount) > currentSale.totalPrice && (
                <p className="text-xs text-green-600 font-semibold">
                  Vuelto: S/ {(parseFloat(pmt.amount) - currentSale.totalPrice).toFixed(2)}
                </p>
              )}
            </div>
          ))}

          {saldo > 0.01 && (
            <button
              onClick={() => setPayments((p) => [...p, { method: "efectivo", amount: saldo.toFixed(2), referencia: "", idempotencyKey: generateIdempotencyKey() }])}
              className="w-full border border-dashed border-gray-300 text-gray-500 text-sm py-2 rounded-xl hover:border-gray-400"
            >
              + Dividir pago
            </button>
          )}
        </div>

        {paymentError && (
          <div className="bg-red-50 text-red-700 text-sm rounded-xl px-4 py-3">{paymentError}</div>
        )}

        <div className="flex gap-3 pt-2">
          <button
            onClick={() => setView("catalog")}
            className="px-5 py-3 border border-gray-200 text-gray-600 rounded-xl text-sm font-semibold hover:bg-gray-50"
          >
            Cancelar
          </button>
          <button
            onClick={handlePay}
            disabled={paymentLoading || payments.every((p) => !parseFloat(p.amount))}
            className="flex-1 bg-[#F58424] hover:bg-[#e0761f] text-white font-bold py-3 rounded-xl transition-colors disabled:opacity-50"
          >
            {paymentLoading ? "Registrando..." : "Confirmar pago →"}
          </button>
        </div>

        <button
          onClick={() => setView("done")}
          className="w-full text-sm text-gray-400 hover:text-gray-600 py-1"
        >
          Marcar como pendiente de pago
        </button>
      </div>
    );
  }

  // ── Render: Catalog + Cart (main view) ────────────────────────────────────
  // On mobile: catalog is full-width with sticky bottom CTA bar.
  //            Cart details are in a slide-up drawer (cartOpen).
  // On desktop (lg+): classic side-by-side layout.

  function renderCartContent() { return (
    <>
      {/* Client info */}
      <div className="p-4 border-b border-gray-100 space-y-2">
        <h3 className="text-sm font-black text-gray-700 uppercase tracking-wide">Cliente</h3>

        {/* Phone first — with CRM lookup */}
        <div>
          <input
            type="tel"
            value={clientePhone}
            onChange={(e) => {
              const v = e.target.value;
              setClientePhone(v);
              // If we had autocompleted a name, clear it on phone change
              if (crmAutoName) { setCrmAutoName(null); setClienteName(""); }
              lookupPhone(v);
            }}
            placeholder="Teléfono (opcional)"
            className="w-full border border-gray-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:border-[#F58424]"
          />
          {crmStatus === "searching" && (
            <p className="text-xs text-gray-400 mt-0.5 pl-1">Buscando cliente...</p>
          )}
          {crmStatus === "found" && (
            <p className="text-xs text-green-600 font-semibold mt-0.5 pl-1">✓ Cliente registrado</p>
          )}
          {crmStatus === "new" && (
            <p className="text-xs text-blue-500 font-semibold mt-0.5 pl-1">Cliente nuevo</p>
          )}
        </div>

        {/* Name second */}
        <input
          type="text"
          value={clienteName}
          onChange={(e) => setClienteName(e.target.value)}
          placeholder="Nombre del cliente *"
          className="w-full border border-gray-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:border-[#F58424]"
        />

        {/* Comprobante selector */}
        <div>
          <p className="text-xs font-bold text-gray-500 uppercase tracking-wide mb-2">Comprobante</p>
          <ComprobanteSelector
            totalPrice={totalPrice}
            clienteEmail={clienteEmail || undefined}
            onChange={setComprobanteConfig}
          />
        </div>
      </div>

      {/* Delivery */}
      <div className="p-4 border-b border-gray-100 space-y-2">
        <h3 className="text-sm font-black text-gray-700 uppercase tracking-wide">Modalidad</h3>
        <div className="grid grid-cols-3 gap-1.5">
          {(["recojo", "delivery-centro", "delivery-alrededores"] as DeliveryModality[]).map((d) => {
            const labels: Record<DeliveryModality, string> = {
              "recojo": "Recojo",
              "delivery-centro": "Centro",
              "delivery-alrededores": "Alrededores"
            };
            const cost = ADMIN_DELIVERY_COSTS[d];
            return (
              <button
                key={d}
                onClick={() => setDelivery(d)}
                className={`py-2.5 px-1 rounded-xl text-xs font-bold transition-all text-center ${
                  delivery === d ? "bg-[#F58424] text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200"
                }`}
              >
                <div>{labels[d]}</div>
                <div className="opacity-75">{cost > 0 ? `+S/${cost}` : "gratis"}</div>
              </button>
            );
          })}
        </div>
        {(delivery === "delivery-centro" || delivery === "delivery-alrededores") && (
          <input
            type="text"
            value={clienteAddress}
            onChange={(e) => setClienteAddress(e.target.value)}
            placeholder="Dirección de entrega"
            className="w-full border border-gray-200 rounded-xl px-3 py-3 text-sm focus:outline-none focus:border-[#F58424]"
          />
        )}
      </div>

      {/* Cart items */}
      <div className="flex-1 overflow-y-auto p-4 space-y-2 min-h-0">
        {cart.length === 0 ? (
          <div className="text-center py-8 text-gray-400">
            <div className="text-4xl mb-2">🛒</div>
            <p className="text-sm">Carrito vacío</p>
            <p className="text-xs mt-1">Toca un producto para agregar</p>
          </div>
        ) : (
          cart.map((item, idx) => (
            <div key={idx} className="flex items-center gap-3 bg-gray-50 rounded-xl p-3">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-gray-900 truncate">{item.name}</p>
                {item.salsas && item.salsas.length > 0 && (
                  <p className="text-xs text-gray-400 truncate">
                    {item.salsas.map((s) => SALSAS.find((x) => x.id === s)?.name ?? s).join(", ")}
                  </p>
                )}
                {item.extras && item.extras.length > 0 && (
                  <p className="text-xs text-[#F58424] truncate">
                    +{item.extras.map((e) => EXTRAS.find((x) => x.id === e)?.name ?? e).join(", ")}
                  </p>
                )}
                <p className="text-sm font-black text-[#F58424]">S/ {(item.price * item.qty).toFixed(2)}</p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => changeQty(idx, -1)}
                  className="w-8 h-8 rounded-lg bg-gray-200 text-gray-700 font-bold text-sm flex items-center justify-center hover:bg-gray-300 active:scale-95"
                >
                  −
                </button>
                <span className="text-sm font-black w-5 text-center">{item.qty}</span>
                <button
                  onClick={() => changeQty(idx, +1)}
                  className="w-8 h-8 rounded-lg bg-gray-200 text-gray-700 font-bold text-sm flex items-center justify-center hover:bg-gray-300 active:scale-95"
                >
                  +
                </button>
                <button
                  onClick={() => removeItem(idx)}
                  className="w-8 h-8 rounded-lg text-red-400 hover:bg-red-50 flex items-center justify-center ml-1"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Summary + Submit */}
      <div className="p-4 border-t border-gray-100 space-y-3">
        {cart.length > 0 && (
          <div className="space-y-1 text-sm">
            <div className="flex justify-between text-gray-500">
              <span>Subtotal</span>
              <span>S/ {subtotal.toFixed(2)}</span>
            </div>
            {deliveryCost > 0 && (
              <div className="flex justify-between text-gray-500">
                <span>Delivery</span>
                <span>S/ {deliveryCost.toFixed(2)}</span>
              </div>
            )}
            <div className="flex justify-between font-black text-gray-900 text-base pt-1 border-t border-gray-100">
              <span>Total</span>
              <span className="text-[#F58424]">S/ {totalPrice.toFixed(2)}</span>
            </div>
          </div>
        )}

        {submitError && (
          <p className="text-sm text-red-600 bg-red-50 rounded-xl px-3 py-2">{submitError}</p>
        )}

        <button
          onClick={handleCreateSale}
          disabled={submitting || cart.length === 0 || !clienteName.trim()}
          className="w-full bg-[#F58424] hover:bg-[#e0761f] active:bg-[#c86a1a] text-white font-black py-4 rounded-2xl text-base transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {submitting ? "Creando..." : (() => {
            const icons: Record<string, string> = { simple: "🧾", dni: "🧾", empresarial: "📄", dividir: "✂️" };
            return `${icons[comprobanteConfig.modalidad] ?? "🧾"} S/ ${totalPrice.toFixed(2)} →`;
          })()}
        </button>
      </div>
    </>
  ); }

  return (
    <div className="flex flex-col lg:flex-row h-full min-h-0 relative">

      {/* ── LEFT: Catalog (full-width on mobile) ───────────────────────────── */}
      <div className="flex-1 flex flex-col min-h-0">
        {/* Category tabs */}
        <div className="flex gap-1.5 px-4 py-3 overflow-x-auto border-b border-gray-100 bg-white sticky top-0 z-10 scrollbar-hide">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setCatFilter(cat.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-full text-sm font-semibold whitespace-nowrap transition-all ${
                catFilter === cat.id
                  ? "bg-[#F58424] text-white"
                  : "bg-gray-100 text-gray-600 hover:bg-gray-200"
              }`}
            >
              <span>{cat.emoji}</span>
              <span>{cat.label}</span>
            </button>
          ))}
        </div>

        {/* Product grid — 2 cols mobile, 3 cols tablet, 2 cols desktop (panel takes some space) */}
        <div className="p-4 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-3 overflow-y-auto pb-28 lg:pb-4">
          {filteredProducts.map((product) => (
            <button
              key={product.id}
              onClick={() => openAddDraft(product)}
              className="bg-white border border-gray-100 rounded-2xl p-3 text-left hover:border-[#F58424] hover:shadow-md active:scale-95 transition-all group"
            >
              <div className="text-3xl mb-2 group-hover:scale-110 transition-transform">{product.emoji}</div>
              <p className="text-xs font-bold text-gray-900 leading-tight mb-1">{product.name}</p>
              <p className="text-[#F58424] font-black text-sm">S/ {product.price.toFixed(2)}</p>
            </button>
          ))}
        </div>
      </div>

      {/* ── MOBILE: Sticky bottom bar + drawer ─────────────────────────────── */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30">
        {/* Drawer overlay */}
        {cartOpen && (
          <div
            className="fixed inset-0 bg-black/40 z-20"
            onClick={() => setCartOpen(false)}
          />
        )}

        {/* Cart drawer */}
        <div
          className={`fixed left-0 right-0 bottom-0 z-30 bg-white rounded-t-2xl shadow-2xl transition-transform duration-300 ${
            cartOpen ? "translate-y-0" : "translate-y-full"
          }`}
          style={{ maxHeight: "88vh" }}
        >
          {/* Drawer handle */}
          <div className="flex items-center justify-between px-4 pt-3 pb-2 border-b border-gray-100">
            <div className="w-8 h-1 bg-gray-300 rounded-full mx-auto" />
          </div>
          <div className="flex flex-col overflow-y-auto" style={{ maxHeight: "calc(88vh - 48px)" }}>
            {renderCartContent()}
          </div>
        </div>

        {/* Sticky bottom CTA bar */}
        {!cartOpen && (
          <div className="bg-white border-t border-gray-100 px-4 py-3 safe-area-pb">
            <button
              onClick={() => setCartOpen(true)}
              className="w-full bg-[#F58424] hover:bg-[#e0761f] active:bg-[#c86a1a] text-white font-black py-4 rounded-2xl text-base transition-colors flex items-center justify-between px-5"
            >
              <span className="flex items-center gap-2">
                <span>🛒</span>
                <span>{cart.reduce((s, i) => s + i.qty, 0)} producto{cart.reduce((s, i) => s + i.qty, 0) !== 1 ? "s" : ""}</span>
              </span>
              <span>S/ {totalPrice.toFixed(2)} →</span>
            </button>
          </div>
        )}
      </div>

      {/* ── DESKTOP: Right panel ────────────────────────────────────────────── */}
      <div className="hidden lg:flex lg:w-80 xl:w-96 flex-col border-l border-gray-100 bg-white overflow-y-auto">
        {renderCartContent()}
      </div>
    </div>
  );
}
