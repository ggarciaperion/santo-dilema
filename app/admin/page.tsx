"use client";
// VERSION: 2.5.3 - FIX: Sonido de entrega confirmada con useRef para status

import { useEffect, useState, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import SorteoMundialAdmin from "./components/SorteoMundialAdmin";
const CostosMargenesAdmin = dynamic(() => import("./components/CostosMargenesAdmin"), { ssr: false });
const ClientesAdmin = dynamic(() => import("./components/ClientesAdmin"), { ssr: false });
const InventarioAdmin = dynamic(() => import("./components/InventarioAdmin"), { ssr: false });
const VentaRapida = dynamic(() => import("./components/VentaRapida"), { ssr: false });
const HistorialVentas = dynamic(() => import("./components/HistorialVentas"), { ssr: false });

// Definiciones de salsas y complementos (igual que en checkout)
const salsas: { id: string; name: string }[] = [
  { id: "barbecue", name: "BBQ ahumada" },
  { id: "buffalo-picante", name: "Santo Picante" },
  { id: "ahumada", name: "Acevichada Imperial" },
  { id: "parmesano-ajo", name: "Crispy Celestial" },
  { id: "anticuchos", name: "Parrillera" },
  { id: "honey-mustard", name: "Honey mustard" },
  { id: "teriyaki", name: "Oriental Teriyaki" },
  { id: "macerichada", name: "Sweet & Sour" },
];

const generateAvailableComplements = () => {
  const complements: Record<string, { name: string; price: number }> = {
    "agua-mineral": { name: "Agua mineral", price: 4.00 },
    "coca-cola": { name: "Coca Cola 500ml", price: 4.00 },
    "inka-cola": { name: "Inka Cola 500ml", price: 4.00 },
    "sprite": { name: "Sprite 500ml", price: 4.00 },
    "fanta": { name: "Fanta 500ml", price: 4.00 },
    "extra-papas": { name: "Extra papas", price: 5.00 },
    "extra-salsa": { name: "Extra salsa", price: 3.00 },
    "extra-aderezo": { name: "Extra aderezo", price: 3.00 },
    "pollo-grillado": { name: "Pollo grillado", price: 5.00 },
    "nachos": { name: "Nachos", price: 0 },
    "chifles": { name: "Chifles", price: 0 },
    "papas-fritas": { name: "Papas fritas", price: 0 },
  };

  salsas.forEach(salsa => {
    complements[`extra-salsa-${salsa.id}`] = {
      name: `Extra salsa - ${salsa.name}`,
      price: 3.00
    };
    if (salsa.id !== 'anticuchos') {
      complements[`burger-salsa-${salsa.id}`] = {
        name: salsa.name,
        price: 0
      };
    }
  });

  return complements;
};

const availableComplements = generateAvailableComplements();

// Lista de productos para pedidos retroactivos (espejo de route.ts)
const BACKDATE_PRODUCTS = [
  // ── Alitas ──────────────────────────────────────
  { id: "pequeno-dilema",    name: "Pequeño Dilema",        price: 22.00, cat: "fat" },
  { id: "duo-dilema",        name: "Dúo Dilema",            price: 34.00, cat: "fat" },
  { id: "santo-pecado",      name: "Santo Pecado",          price: 46.00, cat: "fat" },
  // ── Ensaladas ────────────────────────────────────
  { id: "ensalada-clasica",  name: "CLÁSICA FRESH BOWL",    price: 18.50, cat: "fit" },
  { id: "ensalada-proteica", name: "CÉSAR POWER BOWL",      price: 22.50, cat: "fit" },
  { id: "ensalada-caesar",   name: "PROTEIN FIT BOWL",      price: 23.50, cat: "fit" },
  { id: "cobb-supreme-bowl", name: "COBB SUPREME BOWL",     price: 22.50, cat: "fit" },
  { id: "crispy-chicken-bowl", name: "CRISPY CHICKEN BOWL", price: 22.50, cat: "fit" },
  { id: "pasta-power-bowl",  name: "PASTA POWER BOWL",      price: 22.50, cat: "fit" },
  { id: "ensalada-mediterranea", name: "TUNA FRESH BOWL",   price: 23.50, cat: "fit" },
  // ── Tacos / Burgers ──────────────────────────────
  { id: "taco-duo",          name: "Dúo de Tacos",          price: 24.90, cat: "taco" },
  { id: "burger-duo",        name: "Dúo Mini Burgers",      price: 19.90, cat: "burger" },
  { id: "burger-trio",       name: "Trío Mini Burgers",     price: 23.50, cat: "burger" },
  // ── Combos ───────────────────────────────────────
  { id: "combo-chiguan",       name: "Combo Chiguan",        price: 20.00, cat: "combo" },
  { id: "combo-perfecto",      name: "Combo Perfecto",       price: 40.00, cat: "combo" },
  { id: "combo-especial",      name: "Combo Especial",       price: 42.00, cat: "combo" },
  { id: "combo-placer",        name: "Combo Placer",         price: 41.00, cat: "combo" },
  { id: "combo-alitas",        name: "Combo Alitas",         price: 52.00, cat: "combo" },
  { id: "combo-santo-dilema",  name: "Combo Santo Dilema",   price: 76.00, cat: "combo" },
  // ── Bebidas ──────────────────────────────────────
  { id: "coca-cola",         name: "Coca Cola 500ml",        price: 4.00,  cat: "bebida" },
  { id: "inka-cola",         name: "Inka Cola 500ml",        price: 4.00,  cat: "bebida" },
  { id: "sprite",            name: "Sprite 500ml",           price: 4.00,  cat: "bebida" },
  { id: "fanta",             name: "Fanta 500ml",            price: 4.00,  cat: "bebida" },
  { id: "agua-mineral",      name: "Agua mineral",           price: 4.00,  cat: "bebida" },
];

// IDs que llevan selección de salsa en el modal retroactivo
const BACKDATE_SALSA_IDS = [
  'pequeno-dilema','duo-dilema','santo-pecado',
  'taco-duo','burger-duo','burger-trio',
];

// IDs que pueden llevar extras (extra-papas / extra-salsa)
const BACKDATE_EXTRAS_IDS = [
  'pequeno-dilema','duo-dilema','santo-pecado',
  'combo-perfecto','combo-especial','combo-placer','combo-alitas','combo-santo-dilema',
  'burger-duo','burger-trio',
  'taco-duo',
  'ensalada-clasica','ensalada-proteica','ensalada-caesar','ensalada-mediterranea',
  'cobb-supreme-bowl','crispy-chicken-bowl','pasta-power-bowl',
];

// Precio de extras por ID de complemento
const BACKDATE_EXTRAS_PRICE: Record<string,number> = { 'extra-papas': 5.00, 'extra-salsa': 3.00, 'extra-aderezo': 3.00 };

// Flavors for taco and burger products
const BACKDATE_TACO_FLAVORS = [
  { id: 'santo-crujiente', name: 'Crunch Supreme Taco' },
  { id: 'tex-dilema',      name: 'Tex Supreme Taco'    },
  { id: 'santo-bacon',     name: 'Bacon Deluxe Taco'   },
];
const BACKDATE_BURGER_FLAVORS = [
  { id: 'santo-smash',        name: 'Santo Smash'        },
  { id: 'bacon-pecado',       name: 'Bacon Pecado'       },
  { id: 'chicken-grill',      name: 'Chicken Grill'      },
  { id: 'dilema-veggie',      name: 'Dilema Veggie'      },
  { id: 'marina-crunch',      name: 'Marina Crunch'      },
  { id: 'tentacion-tropical', name: 'Tentación Tropical' },
];
// Number of salsa/flavor slots required per unit ordered
const BACKDATE_SALSAS_PER_UNIT: Record<string, number> = {
  'pequeno-dilema': 1, 'duo-dilema': 2, 'santo-pecado': 3,
  'taco-duo': 2, 'burger-duo': 2, 'burger-trio': 3,
  'combo-chiguan': 1, 'combo-perfecto': 1, 'combo-especial': 3,
  'combo-placer': 4, 'combo-alitas': 3, 'combo-santo-dilema': 4,
};
// Slot config por combo — cada slot mapea a un índice en salsas[]
// type 'salsa' = salsas de alitas/burger, 'taco' = sabor taco, 'burger' = sabor burger
const COMBO_SLOT_CONFIG: Record<string, Array<{type: 'salsa'|'taco'|'burger'; label: string}>> = {
  'combo-chiguan':      [{type:'salsa',  label:'Alitas — Salsa'}],
  'combo-perfecto':     [{type:'salsa',  label:'Pequeño Dilema — Salsa'}],
  'combo-especial':     [{type:'salsa',  label:'Pequeño Dilema — Salsa'}, {type:'taco', label:'Dúo Tacos — Taco 1'}, {type:'taco', label:'Dúo Tacos — Taco 2'}],
  'combo-placer':       [{type:'salsa',  label:'Alitas — Salsa'}, {type:'burger', label:'Trío Burgers — Burger 1'}, {type:'burger', label:'Trío Burgers — Burger 2'}, {type:'burger', label:'Trío Burgers — Burger 3'}],
  'combo-alitas':       [{type:'salsa',  label:'Pequeño Dilema — Salsa'}, {type:'salsa', label:'Dúo Dilema — Salsa 1'}, {type:'salsa', label:'Dúo Dilema — Salsa 2'}],
  'combo-santo-dilema': [{type:'salsa',  label:'Dúo Dilema — Salsa 1'}, {type:'salsa', label:'Dúo Dilema — Salsa 2'}, {type:'taco', label:'Dúo Tacos — Taco 1'}, {type:'taco', label:'Dúo Tacos — Taco 2'}],
};
const COMBO_HAS_ENSALADA = ['combo-perfecto', 'combo-santo-dilema'];
const BACKDATE_ENSALADA_OPTIONS = [
  { id: 'ensalada-clasica',      name: 'Clásica Fresh Bowl'  },
  { id: 'ensalada-proteica',     name: 'César Power Bowl'    },
  { id: 'ensalada-caesar',       name: 'Protein Fit Bowl'    },
  { id: 'ensalada-mediterranea', name: 'Tuna Fresh Bowl'     },
];

interface Order {
  id: string;
  name: string;
  phone: string;
  address: string;
  notes?: string;
  cart?: any[];
  totalItems?: number;
  totalPrice?: number;
  timestamp?: string;
  status: "pending" | "pendiente-verificacion" | "confirmed" | "en-camino" | "delivered" | "cancelled" | "programado";
  createdAt: string;
  adminCreatedAt?: string;
  updatedAt?: string;
  confirmedAt?: string;
  enCaminoAt?: string;
  deliveredAt?: string;
  paymentMethod?: string;
  paymentProofPath?: string;
  isCanje?: boolean;
  canjeNote?: string;
}

// Componente para el contador de tiempo
function TimeCounter({ createdAt, status, onOvertime, audioCtx }: { createdAt: string; orderId: string; status: string; onOvertime?: () => void; audioCtx?: AudioContext | null }) {
  const [elapsed, setElapsed] = useState("");
  const [isOvertime, setIsOvertime] = useState(false);
  const alertedRef = useRef(false);
  // Momento en que este pedido apareció en pantalla — fallback ante desfase de reloj
  const mountTimeRef = useRef<number>(Date.now());
  // Evitar que callbacks (referencia nueva en cada render) disparen re-montajes del efecto
  const onOvertimeRef = useRef(onOvertime);
  const audioCtxRef = useRef(audioCtx);
  useEffect(() => { onOvertimeRef.current = onOvertime; }, [onOvertime]);
  useEffect(() => { audioCtxRef.current = audioCtx; }, [audioCtx]);

  useEffect(() => {
    if (status === 'cancelled' || status === 'delivered') return;

    const playAlert = () => {
      try {
        // Usar el AudioContext ya inicializado por el admin (requiere interacción previa del usuario)
        const ctx = audioCtxRef.current;
        if (!ctx) return;
        if (ctx.state === 'suspended') ctx.resume();
        [0, 0.35, 0.7].forEach(delay => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.frequency.value = 880;
          osc.type = 'square';
          gain.gain.setValueAtTime(0.3, ctx.currentTime + delay);
          gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + 0.3);
          osc.start(ctx.currentTime + delay);
          osc.stop(ctx.currentTime + delay + 0.3);
        });
      } catch {}
    };

    const updateElapsed = () => {
      const created = new Date(createdAt);
      let diff = Math.floor((Date.now() - created.getTime()) / 1000);

      // Corrección para timestamps en formato antiguo (Lima-hora almacenada como UTC, 5h offset)
      if (diff > 4 * 60 * 60) diff -= 5 * 60 * 60;

      // Tiempo local desde que el pedido apareció en pantalla
      const localDiff = Math.floor((Date.now() - mountTimeRef.current) / 1000);

      // Usar siempre el mayor de los dos valores:
      // - si diff < 0 (reloj server adelantado): localDiff arranca desde 0 sin congelarse
      // - cuando los relojes se sincronizan: evita que el contador retroceda (no-jump)
      // - para pedidos pre-existentes cargados al abrir admin: diff real es mayor, se usa ese
      diff = Math.max(diff, localDiff);

      const minutes = Math.floor(diff / 60);
      const seconds = diff % 60;

      if (minutes >= 20 && !alertedRef.current &&
          (status === 'pending' || status === 'pendiente-verificacion' || status === 'confirmed' || status === 'en-camino')) {
        setIsOvertime(true);
        alertedRef.current = true;
        playAlert();
        onOvertimeRef.current?.();
      }

      setElapsed(minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`);
    };

    updateElapsed();
    const interval = setInterval(updateElapsed, 1000);
    return () => clearInterval(interval);
  // onOvertime excluido de deps — se accede vía ref para evitar reinicios del intervalo
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [createdAt, status]);

  return (
    <span className={`font-mono text-lg font-black ${isOvertime ? 'text-red-400 animate-pulse' : 'text-yellow-400'}`}>
      {isOvertime ? '⚠️ ' : ''}{elapsed}
    </span>
  );
}

// Generates a short random ID for inventory line items — stable identity across edits/reorders
const genLineId = () => Math.random().toString(36).slice(2, 10);
const newLineItem = () => ({ productName: "", supplyId: "", quantity: 0, unit: "KG", volume: 1, unitCost: 0, total: 0, lineId: genLineId() });

export default function AdminPage() {
  const router = useRouter();

  // ── Autenticación unificada ───────────────────────────────────────────────
  // La protección real está en el servidor (/api/dev-autologin solo responde
  // en desarrollo local). El frontend siempre intenta autologin antes de
  // redirigir al login — sin depender de variables NEXT_PUBLIC_ compiladas.

  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  // Helper: fetch con token admin en Authorization header.
  const authFetch = (url: string, options: RequestInit = {}) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('admin_token_v2') : null;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> || {}),
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return fetch(url, { ...options, headers });
  };

  useEffect(() => {
    async function initAuth() {
      // 1. Token ya en localStorage → validar y usar
      const stored = localStorage.getItem('admin_token_v2');
      if (stored) {
        try {
          const parts = atob(stored).split(':');
          if (parts.length === 4 && parts[1] === 'admin') {
            setIsAuthenticated(true);
            setCheckingAuth(false);
            return;
          }
        } catch { /* token inválido */ }
        localStorage.removeItem('admin_token_v2');
      }
      // 2. Dev autologin: intentar siempre — el endpoint /api/dev-autologin
      //    solo responde en desarrollo local (NODE_ENV=development + localhost).
      //    En producción devuelve 403 y se sigue al paso 3.
      try {
        const res = await fetch('/api/dev-autologin', { signal: AbortSignal.timeout(3000) });
        if (res.ok) {
          const data = await res.json();
          if (data.token) {
            localStorage.setItem('admin_token_v2', data.token);
            setIsAuthenticated(true);
            setCheckingAuth(false);
            return;
          }
        }
      } catch { /* endpoint no disponible o producción */ }
      // 3. Sin token ni autologin → redirigir a login
      setCheckingAuth(false);
      router.push('/admin/login');
    }
    initAuth();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Función para cerrar sesión
  const handleLogout = () => {
    localStorage.removeItem("admin_token_v2");
    router.push("/admin/login");
  };

  // Helper para obtener fecha/hora en zona horaria de Perú (UTC-5)
  const getPeruDate = (date?: Date | string) => {
    const d = date ? new Date(date) : new Date();
    // Convertir a hora de Perú (UTC-5)
    return new Date(d.toLocaleString('en-US', { timeZone: 'America/Lima' }));
  };

  // Helper para verificar si dos fechas son del mismo día en Perú
  const isSameDayPeru = (date1: Date | string, date2?: Date | string) => {
    const d1 = getPeruDate(date1);
    const d2 = date2 ? getPeruDate(date2) : getPeruDate();

    return (
      d1.getDate() === d2.getDate() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getFullYear() === d2.getFullYear()
    );
  };

  // Helper para obtener nombre del mes en español
  const getMonthName = (yearMonth: string) => {
    const months = [
      "ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO",
      "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"
    ];
    const [year, month] = yearMonth.split('-');
    return `${months[parseInt(month) - 1]} ${year}`;
  };

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState<string>("");
  const previousOrderIdsRef = useRef<Set<string>>(new Set());
  const previousOrderStatusRef = useRef<Map<string, string>>(new Map());
  // Set permanente: una vez anunciado como entregado, NUNCA se vuelve a anunciar
  const announcedDeliveredRef = useRef<Set<string>>(new Set());
  // Refs para los inputs de texto del modal retroactivo (no controlados → sin re-render al tipear)
  const backdatePhoneRef   = useRef<HTMLInputElement>(null);
  const backdateNameRef    = useRef<HTMLInputElement>(null);
  const backdateAddressRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<string>("all");
  const [customerSearchTerm, setCustomerSearchTerm] = useState<string>("");
  const [chartTimeFilter, setChartTimeFilter] = useState<"days" | "weeks" | "months" | "years">("days");
  const [previousOrderCount, setPreviousOrderCount] = useState(0);
  const [audioContextInitialized, setAudioContextInitialized] = useState(false);
  const [audioContext, setAudioContext] = useState<AudioContext | null>(null);
  const [activeTab, setActiveTab] = useState<"orders" | "customers" | "analytics" | "financial" | "marketing" | "carta" | "security" | "ventas" | "ventas-historial">("orders");
  const [overtimeOrderIds, setOvertimeOrderIds] = useState<Set<string>>(new Set());
  const [auditLog, setAuditLog] = useState<Array<{ts: string; event: string; ip?: string; user?: string; meta?: Record<string, unknown>}>>([]);
  const [auditLoading, setAuditLoading] = useState(false);
  const [mfaEnabled, setMfaEnabled] = useState<boolean | null>(null);
  const [mfaSetupData, setMfaSetupData] = useState<{qrDataUrl: string; backupCodes: string[]; secret: string} | null>(null);
  const [mfaConfirmCode, setMfaConfirmCode] = useState("");
  const [mfaMessage, setMfaMessage] = useState("");
  const [ordersPaused, setOrdersPaused] = useState<boolean | null>(null);
  const [ordersPauseMessage, setOrdersPauseMessage] = useState("Pedidos en línea no disponibles en este momento.");
  const [menuStock, setMenuStock] = useState<Record<string, boolean>>({});
  const [menuStockSaving, setMenuStockSaving] = useState<string | null>(null);
  const [challengeData, setChallengeData] = useState<{ salesAmount: number; goal: number; active: boolean; deadline: string }>({ salesAmount: 0, goal: 5000, active: true, deadline: '2026-03-28' });
  const [challengeSalesInput, setChallengeSalesInput] = useState('');
  const [challengeSaving, setChallengeSaving] = useState(false);
  const [menuDiscounts, setMenuDiscounts] = useState<Record<string, number>>({});
  const [discountInputs, setDiscountInputs] = useState<Record<string, string>>({});
  const [discountSaving, setDiscountSaving] = useState<string | null>(null);
  const [menuPrices, setMenuPrices] = useState<Record<string, number>>({});
  const [priceInputs, setPriceInputs] = useState<Record<string, string>>({});
  const [priceSaving, setPriceSaving] = useState<string | null>(null);
  const [financialSection, setFinancialSection] = useState<"dashboard" | "purchases" | "products" | "stock" | "canjes" | "costos" | "inventario">("dashboard");
  const [canjeModal, setCanjeModal] = useState<{ orderId: string } | null>(null);
  const [canjeNoteInput, setCanjeNoteInput] = useState("");
  const [canjeSaving, setCanjeSaving] = useState(false);
  const [selectedCustomer, setSelectedCustomer] = useState<any>(null);
  // Estados de filtro de fechas para la pestaña "Gestión de Pedidos"
  const [ordersDateFrom, setOrdersDateFrom] = useState<string>("");
  const [ordersDateTo, setOrdersDateTo] = useState<string>("");
  const [isOrdersDateFiltered, setIsOrdersDateFiltered] = useState(false);
  const [showOrdersDateModal, setShowOrdersDateModal] = useState(false);
  // Modal pedido retroactivo
  const [showBackdateModal, setShowBackdateModal] = useState(false);
  const [backdateSubmitting, setBackdateSubmitting] = useState(false);
  const [backdateLookingUp, setBackdateLookingUp] = useState(false);
  const [backdateAddresses, setBackdateAddresses] = useState<string[]>([]);
  const [backdateForm, setBackdateForm] = useState<{
    date: string;
    customId: string;
    name: string;
    phone: string;
    deliveryOption: 'recojo' | 'centro' | 'alrededores';
    address: string;
    paymentMethod: string;
    items: Array<{ productId: string; name: string; price: number; qty: number; salsas: string[]; extras: string[] }>;
  }>({
    date: '',
    customId: '',
    name: '',
    phone: '',
    deliveryOption: 'recojo',
    address: '',
    paymentMethod: 'contraentrega-efectivo-exacto',
    items: [{ productId: '', name: '', price: 0, qty: 1, salsas: [], extras: [] }],
  });
  // Estados de filtro de fechas para la pestaña "Analytics & CRM"
  const [analyticsDateFrom, setAnalyticsDateFrom] = useState<string>("");
  const [analyticsDateTo, setAnalyticsDateTo] = useState<string>("");
  const [isAnalyticsDateFiltered, setIsAnalyticsDateFiltered] = useState(false);
  const [products, setProducts] = useState<any[]>([]);
  const [customerSegment, setCustomerSegment] = useState<string>("all");
  const [deliveryToast, setDeliveryToast] = useState<{ orderId: string; customerName: string } | null>(null);
  const [customerSortKey, setCustomerSortKey] = useState<string>("totalOrders");
  const [customerSortDir, setCustomerSortDir] = useState<"asc" | "desc">("desc");
  // CRM
  const [customerProfiles, setCustomerProfiles] = useState<any[]>([]);
  const [showCrmModal, setShowCrmModal] = useState(false);
  const [crmEditPhone, setCrmEditPhone] = useState('');
  const [crmForm, setCrmForm] = useState({ birthday: '', tags: [] as string[], notes: '' });
  const [crmSaving, setCrmSaving] = useState(false);
  const [showCampaignModal, setShowCampaignModal] = useState(false);
  const [campaignSegment, setCampaignSegment] = useState('inactive30');
  const [customersView, setCustomersView] = useState<'list' | 'dashboard' | 'birthdays'>('list');
  // CRM ficha estados
  const [customerModalTab, setCustomerModalTab] = useState<'overview' | 'orders' | 'addresses'>('overview');
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [editCustomerForm, setEditCustomerForm] = useState({ name: '', phone: '', address: '' });
  const [editCustomerSaving, setEditCustomerSaving] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [primaryAddressMap, setPrimaryAddressMap] = useState<Record<string, string>>({});
  // Sistema de alertas de cumpleaños
  const [birthdayAlerts, setBirthdayAlerts] = useState<{ today: any[]; tomorrow: any[]; thisWeek: any[]; thisMonth: any[]; settings: any } | null>(null);
  const [birthdayAlertsLoading, setBirthdayAlertsLoading] = useState(false);
  const [showBirthdaySettings, setShowBirthdaySettings] = useState(false);
  const [bdSettingsForm, setBdSettingsForm] = useState({ waTemplate: '', recipientEmail: '', alertDaysBefore: 1 });
  const [bdSettingsSaving, setBdSettingsSaving] = useState(false);
  const [bdSendingEmail, setBdSendingEmail] = useState(false);
  const [bdEmailResult, setBdEmailResult] = useState<{ ok: boolean; msg: string } | null>(null);
  const [salesDateFrom, setSalesDateFrom] = useState<string>("");
  const [salesDateTo, setSalesDateTo] = useState<string>("");
  const [isSalesDateFiltered, setIsSalesDateFiltered] = useState(false);
  const [salesDateInitialized, setSalesDateInitialized] = useState(false);
  const [dashboardDateFrom, setDashboardDateFrom] = useState<string>("");
  const [dashboardDateTo, setDashboardDateTo] = useState<string>("");
  const [isDashboardDateFiltered, setIsDashboardDateFiltered] = useState(false);
  const [dashboardDateInitialized, setDashboardDateInitialized] = useState(false);
  const [inventory, setInventory] = useState<any[]>([]);
  const [cajaData, setCajaData] = useState<{ snapshotBalance: number; snapshotDate: string; snapshotCreatedAt?: string } | null>(null);
  const [cajaEditMode, setCajaEditMode] = useState(false);
  const [cajaEditBalance, setCajaEditBalance] = useState("");
  const [cajaEditDate, setCajaEditDate] = useState("");
  const [deductions, setDeductions] = useState<any[]>([]);
  const [showProductModal, setShowProductModal] = useState(false);
  const [showInventoryModal, setShowInventoryModal] = useState(false);
  const [showNewMaterialForm, setShowNewMaterialForm] = useState(false);
  const [newMaterialForm, setNewMaterialForm] = useState({ productName: "", unit: "" });
  const [editingProduct, setEditingProduct] = useState<any>(null);
  const [productForm, setProductForm] = useState({ name: "", category: "fit", price: 0, cost: 0, active: true, stock: 0, minStock: 10, maxStock: 100, components: [] as Array<{ productName: string; unit: string; quantity: number }> });
  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [selectedVoucherPath, setSelectedVoucherPath] = useState<string>("");
  const [selectedVoucherOrder, setSelectedVoucherOrder] = useState<any>(null);
  const [inventoryForm, setInventoryForm] = useState({
    supplier: "",
    supplierRuc: "",
    supplierPhone: "",
    paymentMethod: "plin-yape",
    category: "operativos",
    receivedInStock: true,
    items: [newLineItem()],
    totalAmount: 0,
    purchaseDate: new Date().toISOString().split('T')[0]
  });
  const [promotions, setPromotions] = useState<any[]>([]);
  const [showPromotionModal, setShowPromotionModal] = useState(false);
  const [editingPromotion, setEditingPromotion] = useState<any>(null);
  const [marketingSection, setMarketingSection] = useState<"promotions" | "campaigns" | "loyalty" | "challenge" | "ruleta" | "sorteo">("promotions");
  const [forcedPrizeId,    setForcedPrizeId]    = useState<number | null>(null);
  const [ruletaLoading,    setRuletaLoading]    = useState(false);
  const [ruletaSaving,     setRuletaSaving]     = useState(false);
  const [inventorySection, setInventorySection] = useState<"purchases" | "stock">("purchases");
  const [purchasesSubTab, setPurchasesSubTab] = useState<"history" | "stock">("history"); // Sub-tabs dentro de Compras y Gastos
  const [inventorySearchTerm, setInventorySearchTerm] = useState<string>("");
  const [stockSearchTerm, setStockSearchTerm] = useState<string>("");
  const [stockConsumptions, setStockConsumptions] = useState<Map<string, number>>(new Map());
  const [showHistoricalSaleModal, setShowHistoricalSaleModal] = useState(false);
  const [historicalSaleRegistered, setHistoricalSaleRegistered] = useState(false);
  const [inventoryDateFilter, setInventoryDateFilter] = useState<string>("");
  const [inventoryMonthFilter, setInventoryMonthFilter] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [inventoryCategoryFilter, setInventoryCategoryFilter] = useState<string>("all");
  const [liquidadoFilter, setLiquidadoFilter] = useState<'all' | 'pendiente' | 'liquidado'>('all');
  const [showInventoryDetailModal, setShowInventoryDetailModal] = useState(false);
  const [selectedPurchaseDetail, setSelectedPurchaseDetail] = useState<any>(null);
  const [showInventoryEditModal, setShowInventoryEditModal] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<any>(null);
  const [showRecipeModal, setShowRecipeModal] = useState(false);
  const [editingRecipeProduct, setEditingRecipeProduct] = useState<any>(null);
  const [recipeComponents, setRecipeComponents] = useState<Array<{ productName: string; unit: string; quantity: number; cost?: number }>>([]);
  const [catalogProducts, setCatalogProducts] = useState<any[]>([]);
  const [showCatalogModal, setShowCatalogModal] = useState(false);
  const [editingCatalogProduct, setEditingCatalogProduct] = useState<any>(null);
  const [catalogForm, setCatalogForm] = useState({ productId: "", name: "", category: "", unit: "" });
  const [productSearchTerms, setProductSearchTerms] = useState<string[]>([""]);
  const [activeDropdownIndex, setActiveDropdownIndex] = useState<number | null>(null);
  const [supplies, setSupplies] = useState<any[]>([]);
  const [quickSupplyIdx, setQuickSupplyIdx] = useState<number | null>(null);
  const [quickSupplyUnit, setQuickSupplyUnit] = useState("unidades");
  const [quickSupplySaving, setQuickSupplySaving] = useState(false);
  const [promotionForm, setPromotionForm] = useState({
    name: "",
    description: "",
    type: "percentage" as "percentage" | "fixed" | "combo" | "shipping",
    value: 0,
    minAmount: 0,
    applicableProducts: [] as string[],
    applicableCategories: [] as string[],
    startDate: new Date().toISOString().split('T')[0],
    endDate: "",
    active: true,
    code: "",
    usageLimit: 0,
    targetSegment: "all"
  });

  // Salsa promos
  const [salsaPromos, setSalsaPromos] = useState<any[]>([]);
  const [showSalsaPromoModal, setShowSalsaPromoModal] = useState(false);
  const [editingPromo, setEditingPromo] = useState<any>(null);
  const [promoForm, setPromoForm] = useState({ productId: 'pequeno-dilema', salsas: [] as string[], promoPrice: 0, active: true });
  const [promoSaving, setPromoSaving] = useState(false);

  // Resetear cliente seleccionado cuando cambia el segmento de clientes
  useEffect(() => {
    setSelectedCustomer(null);
  }, [customerSegment]);

  // Cargar alertas de cumpleaños al entrar al tab clientes
  useEffect(() => {
    if (activeTab !== 'customers') return;
    setBirthdayAlertsLoading(true);
    fetch('/api/birthday-alerts')
      .then(r => r.json())
      .then(data => {
        setBirthdayAlerts(data);
        if (data.settings) {
          setBdSettingsForm({
            waTemplate: data.settings.waTemplate || '',
            recipientEmail: data.settings.recipientEmail || '',
            alertDaysBefore: data.settings.alertDaysBefore ?? 1,
          });
        }
      })
      .catch(() => setBirthdayAlerts(null))
      .finally(() => setBirthdayAlertsLoading(false));
  }, [activeTab]);

  // Inicializar filtro de fechas en Productos de Venta (mes actual por defecto)
  useEffect(() => {
    if (activeTab === "financial" && financialSection === "products" && !salesDateInitialized) {
      const today = new Date();
      const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);
      const todayStr = today.toISOString().split('T')[0];
      const firstDayStr = firstDayOfMonth.toISOString().split('T')[0];

      setSalesDateFrom(firstDayStr);
      setSalesDateTo(todayStr);
      setIsSalesDateFiltered(true);
      setSalesDateInitialized(true);
    }
  }, [activeTab, financialSection, salesDateInitialized]);

  // Inicializar filtro de fechas en Dashboard (mes actual por defecto)
  useEffect(() => {
    if (activeTab === "financial" && financialSection === "dashboard" && !dashboardDateInitialized) {
      const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "America/Lima" });
      const [y, m] = todayStr.split("-").map(Number);
      const firstDayStr = `${y}-${String(m).padStart(2, "0")}-01`;

      setDashboardDateFrom(firstDayStr);
      setDashboardDateTo(todayStr);
      setIsDashboardDateFiltered(true);
      setDashboardDateInitialized(true);
    }
  }, [activeTab, financialSection, dashboardDateInitialized]);

  // Cargar premio forzado de ruleta al entrar al sub-tab
  useEffect(() => {
    if (activeTab === "marketing" && marketingSection === "ruleta") {
      setRuletaLoading(true);
      fetch("/api/ruleta")
        .then(r => r.json())
        .then(d => setForcedPrizeId(d.forcedPrizeId ?? null))
        .catch(() => {})
        .finally(() => setRuletaLoading(false));
    }
  }, [activeTab, marketingSection]);

  // Inicializar AudioContext con interacción del usuario (requerido por navegadores)
  useEffect(() => {
    const initAudio = () => {
      if (!audioContextInitialized) {
        try {
          const ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
          setAudioContext(ctx);
          setAudioContextInitialized(true);
          console.log("✅ AudioContext inicializado");
          // Remover listeners después de inicializar
          document.removeEventListener('click', initAudio);
          document.removeEventListener('keydown', initAudio);
        } catch (error) {
          console.error("Error al inicializar AudioContext:", error);
        }
      }
    };

    // Escuchar clicks o teclas para inicializar el audio
    document.addEventListener('click', initAudio);
    document.addEventListener('keydown', initAudio);

    return () => {
      document.removeEventListener('click', initAudio);
      document.removeEventListener('keydown', initAudio);
    };
  }, [audioContextInitialized]);

  useEffect(() => {
    // No iniciar fetches hasta que la autenticación esté confirmada
    if (!isAuthenticated) return;
    loadOrders();
    loadProducts();
    loadInventory();
    loadDeductions();
    loadPromotions();
    loadSupplies();
    loadCatalogProducts();
    loadMenuStock();
    loadMenuDiscounts();
    loadMenuPrices();
    loadChallengeData();
    checkHistoricalSale();
    loadCustomerProfiles();
    loadSalsaPromos();
    loadCaja();
    // Auto-refresh cada 10 segundos
    const interval = setInterval(() => {
      loadOrders();
      loadProducts();
      loadInventory();
      loadDeductions();
      loadPromotions();
      loadCatalogProducts();
    }, 10000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.product-autocomplete')) {
        setActiveDropdownIndex(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const loadOrders = async () => {
    try {
      const response = await authFetch("/api/orders");
      if (response.status === 401) { localStorage.removeItem('admin_token_v2'); router.push('/admin/login'); return; }
      const data = await response.json();

      console.log(`📊 [ADMIN] loadOrders - Total pedidos recibidos: ${data.length}`);
      console.log(`📊 [ADMIN] IDs previos guardados: ${previousOrderIdsRef.current.size}`);

      // Detectar NUEVOS pedidos por ID usando useRef (evita stale closure)
      if (previousOrderIdsRef.current.size > 0) {
        const currentIds = new Set(data.map((o: Order) => o.id));
        const newOrders = data.filter((order: Order) => !previousOrderIdsRef.current.has(order.id));

        console.log(`📊 [ADMIN] IDs actuales: ${currentIds.size}`);
        console.log(`📊 [ADMIN] Nuevos pedidos detectados: ${newOrders.length}`);

        if (newOrders.length > 0) {
          console.log(`🔔 [ADMIN] ¡${newOrders.length} pedido(s) NUEVO(S) detectado(s)!`);
          console.log(`🔔 [ADMIN] IDs nuevos:`, newOrders.map((o: Order) => o.id));
          console.log(`🔔 [ADMIN] Llamando a playNotificationSound()...`);
          playNotificationSound();
        } else {
          console.log(`✅ [ADMIN] No hay pedidos nuevos (solo actualizaciones)`);
        }

        // Detectar pedidos recién entregados (delivery confirmó entrega) usando useRef
        const newlyDelivered = data.filter((order: Order) => {
          // announcedDeliveredRef es permanente: si ya fue anunciado, NUNCA vuelve a disparar
          if (announcedDeliveredRef.current.has(order.id)) return false;
          const previousStatus = previousOrderStatusRef.current.get(order.id);
          const isNewlyDelivered = previousStatus !== 'delivered' && previousStatus !== undefined && order.status === 'delivered';

          if (isNewlyDelivered) {
            console.log(`📦 [ADMIN] Pedido ${order.id} cambió: ${previousStatus} → ${order.status}`);
          }

          return isNewlyDelivered;
        });

        if (newlyDelivered.length > 0) {
          console.log(`✅ [ADMIN] ¡${newlyDelivered.length} pedido(s) ENTREGADO(S) por delivery!`);
          console.log(`✅ [ADMIN] IDs entregados:`, newlyDelivered.map((o: Order) => o.id));
          // Registrar PERMANENTEMENTE para que nunca vuelva a disparar (race condition + refresh)
          newlyDelivered.forEach((o: Order) => {
            announcedDeliveredRef.current.add(o.id);
            previousOrderStatusRef.current.set(o.id, 'delivered');
          });
          console.log(`🔊 [ADMIN] Llamando a playDeliveryConfirmSound()...`);
          playDeliveryConfirmSound();
          // Mostrar toast con el primer pedido entregado detectado
          const firstDelivered = newlyDelivered[0];
          setDeliveryToast({ orderId: firstDelivered.id, customerName: firstDelivered.name || 'Cliente' });
          setTimeout(() => setDeliveryToast(null), 6000);
        }
      } else {
        // Primera carga: pre-registrar todos los ya-entregados para que NUNCA disparen notificación
        data.forEach((order: Order) => {
          if (order.status === 'delivered') {
            announcedDeliveredRef.current.add(order.id);
          }
        });
        console.log("📋 [ADMIN] Primera carga de pedidos (no reproducir sonido)");
      }

      // Actualizar refs con los datos actuales
      previousOrderIdsRef.current = new Set(data.map((o: Order) => o.id));
      previousOrderStatusRef.current = new Map(data.map((o: Order) => [o.id, o.status]));
      console.log(`💾 [ADMIN] Refs actualizados - IDs: ${previousOrderIdsRef.current.size}, Status: ${previousOrderStatusRef.current.size}`);

      const unique = data.filter((o: Order, i: number, arr: Order[]) => arr.findIndex((x: Order) => x.id === o.id) === i);
      setOrders(unique);
    } catch (error) {
      console.error("❌ [ADMIN] Error al cargar pedidos:", error);
    } finally {
      setLoading(false);
    }
  };

  const loadMenuStock = async () => {
    try {
      const res = await fetch("/api/menu-stock");
      const data = await res.json();
      setMenuStock(data);
    } catch (error) {
      console.error("Error al cargar menu stock:", error);
    }
  };

  const loadChallengeData = async () => {
    try {
      const res = await fetch("/api/challenge");
      const data = await res.json();
      setChallengeData(data);
      setChallengeSalesInput(String(data.salesAmount));
    } catch (error) {
      console.error("Error al cargar desafío:", error);
    }
  };

  const saveChallengeData = async (updates: Partial<typeof challengeData>) => {
    setChallengeSaving(true);
    try {
      const res = await fetch("/api/challenge", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });
      const result = await res.json();
      if (result.success) setChallengeData(result.data);
    } catch (error) {
      console.error("Error al guardar desafío:", error);
    } finally {
      setChallengeSaving(false);
    }
  };

  const loadMenuDiscounts = async () => {
    try {
      const res = await fetch("/api/menu-discounts");
      const data = await res.json();
      setMenuDiscounts(data);
      const inputs: Record<string, string> = {};
      Object.entries(data).forEach(([id, price]) => { inputs[id] = String(price); });
      setDiscountInputs(inputs);
    } catch (error) {
      console.error("Error al cargar descuentos:", error);
    }
  };

  const loadMenuPrices = async () => {
    try {
      const res = await fetch("/api/menu-prices");
      const data = await res.json();
      setMenuPrices(data);
      const inputs: Record<string, string> = {};
      Object.entries(data).forEach(([id, price]) => { inputs[id] = String(price); });
      setPriceInputs(inputs);
    } catch (error) {
      console.error("Error al cargar precios:", error);
    }
  };

  const savePrice = async (productId: string, defaultPrice: number) => {
    const inputVal = priceInputs[productId] || '';
    const price = parseFloat(inputVal);
    const validPrice = !isNaN(price) && price > 0 ? price : 0;
    setPriceSaving(productId);
    try {
      await authFetch("/api/menu-prices", {
        method: "PATCH",
        body: JSON.stringify({ productId, price: validPrice }),
      });
      setMenuPrices(prev => {
        const next = { ...prev };
        if (validPrice <= 0) { delete next[productId]; } else { next[productId] = validPrice; }
        return next;
      });
      if (validPrice <= 0) setPriceInputs(prev => { const n = { ...prev }; delete n[productId]; return n; });
    } catch (error) {
      console.error("Error al guardar precio:", error);
    } finally {
      setPriceSaving(null);
    }
  };

  const saveDiscount = async (productId: string, originalPrice: number) => {
    const inputVal = discountInputs[productId] || '';
    const price = parseFloat(inputVal);
    const validPrice = !isNaN(price) && price > 0 && price < originalPrice ? price : 0;
    setDiscountSaving(productId);
    try {
      await authFetch("/api/menu-discounts", {
        method: "PATCH",
        body: JSON.stringify({ productId, price: validPrice }),
      });
      setMenuDiscounts(prev => {
        const next = { ...prev };
        if (validPrice <= 0) { delete next[productId]; } else { next[productId] = validPrice; }
        return next;
      });
      if (validPrice <= 0) {
        setDiscountInputs(prev => { const n = { ...prev }; delete n[productId]; return n; });
      }
    } catch (error) {
      console.error("Error al guardar descuento:", error);
    } finally {
      setDiscountSaving(null);
    }
  };

  const toggleMenuStock = async (productId: string, currentValue: boolean) => {
    setMenuStockSaving(productId);
    try {
      await authFetch("/api/menu-stock", {
        method: "PATCH",
        body: JSON.stringify({ productId, soldOut: !currentValue }),
      });
      setMenuStock((prev) => ({ ...prev, [productId]: !currentValue }));
    } catch (error) {
      console.error("Error al actualizar menu stock:", error);
    } finally {
      setMenuStockSaving(null);
    }
  };

  // Función para reproducir sonido de notificación (2+ segundos)
  const playNotificationSound = () => {
    console.log("🔊 [ADMIN] ═══ playNotificationSound INICIADO ═══");
    try {
      // Usar el audioContext inicializado o crear uno nuevo
      let ctx = audioContext;
      if (!ctx) {
        console.log("📢 [ADMIN] Creando NUEVO AudioContext...");
        ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        setAudioContext(ctx);
        setAudioContextInitialized(true);
        console.log("✅ [ADMIN] AudioContext creado exitosamente");
      } else {
        console.log("✅ [ADMIN] Usando AudioContext existente");
      }

      console.log(`🎵 [ADMIN] Estado del AudioContext: ${ctx.state}`);

      // Resume el contexto si está suspendido (requerido en Chrome/Edge)
      if (ctx.state === 'suspended') {
        console.log("⏸️ [ADMIN] AudioContext está SUSPENDIDO, intentando resume...");
        ctx.resume().then(() => {
          console.log("▶️ [ADMIN] AudioContext RESUMIDO exitosamente");
        });
      }

      // Función para crear un beep con volumen y duración personalizados
      const playBeep = (frequency: number, startTime: number, duration: number, volume: number = 0.4) => {
        const oscillator = ctx!.createOscillator();
        const gainNode = ctx!.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(ctx!.destination);

        oscillator.frequency.value = frequency;
        oscillator.type = 'sine';

        // Envelope: fade in y fade out suaves
        gainNode.gain.setValueAtTime(0, ctx!.currentTime + startTime);
        gainNode.gain.linearRampToValueAtTime(volume, ctx!.currentTime + startTime + 0.05);
        gainNode.gain.linearRampToValueAtTime(volume * 0.7, ctx!.currentTime + startTime + duration - 0.05);
        gainNode.gain.linearRampToValueAtTime(0.001, ctx!.currentTime + startTime + duration);

        oscillator.start(ctx!.currentTime + startTime);
        oscillator.stop(ctx!.currentTime + startTime + duration);
      };

      // Secuencia de beeps tipo "notificación de pedido" - Duración total: 2.5 segundos
      // Patrón: BEEP-BEEP-BEEEEP (ding-ding-dooong)
      console.log("🎶 [ADMIN] Reproduciendo secuencia de tonos...");
      playBeep(880, 0, 0.3, 0.5);        // Primer tono (La alto)
      playBeep(880, 0.35, 0.3, 0.5);     // Segundo tono (repetición)
      playBeep(1047, 0.75, 0.8, 0.6);    // Tercer tono largo (Do más alto y sostenido)

      // Tono de confirmación final (más suave)
      playBeep(784, 1.6, 0.4, 0.3);      // Cuarto tono (Sol, confirmación suave)

      console.log("✅ [ADMIN] ═══ Sonido de NUEVO PEDIDO reproducido exitosamente ═══");
      console.log(`🎵 [ADMIN] Estado final del AudioContext: ${ctx.state}`);
    } catch (error) {
      console.error("❌ [ADMIN] ERROR al reproducir sonido:", error);
      console.error("❌ [ADMIN] Stack trace:", error);
    }
  };

  const playDeliveryConfirmSound = () => {
    console.log("🚚 [ADMIN] ═══ playDeliveryConfirmSound INICIADO ═══");
    try {
      // Usar el audioContext inicializado o crear uno nuevo
      let ctx = audioContext;
      if (!ctx) {
        console.log("📢 [ADMIN] Creando NUEVO AudioContext para sonido de entrega...");
        ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
        setAudioContext(ctx);
        setAudioContextInitialized(true);
        console.log("✅ [ADMIN] AudioContext creado exitosamente");
      } else {
        console.log("✅ [ADMIN] Usando AudioContext existente");
      }

      console.log(`🎵 [ADMIN] Estado del AudioContext: ${ctx.state}`);

      // Resume el contexto si está suspendido
      if (ctx.state === 'suspended') {
        console.log("⏸️ [ADMIN] AudioContext está SUSPENDIDO, intentando resume...");
        ctx.resume().then(() => {
          console.log("▶️ [ADMIN] AudioContext RESUMIDO exitosamente");
        });
      }

      // Función para crear un beep
      const playBeep = (frequency: number, startTime: number, duration: number, volume: number = 0.3) => {
        const oscillator = ctx!.createOscillator();
        const gainNode = ctx!.createGain();

        oscillator.connect(gainNode);
        gainNode.connect(ctx!.destination);

        oscillator.frequency.value = frequency;
        oscillator.type = 'sine';

        gainNode.gain.setValueAtTime(0, ctx!.currentTime + startTime);
        gainNode.gain.linearRampToValueAtTime(volume, ctx!.currentTime + startTime + 0.05);
        gainNode.gain.linearRampToValueAtTime(0.001, ctx!.currentTime + startTime + duration);

        oscillator.start(ctx!.currentTime + startTime);
        oscillator.stop(ctx!.currentTime + startTime + duration);
      };

      // Sonido de confirmación tipo "check" - Patrón ascendente más agudo
      console.log("🎶 [ADMIN] Reproduciendo sonido de ENTREGA CONFIRMADA...");
      playBeep(1300, 0, 0.15, 0.5);      // Mi6
      playBeep(1600, 0.15, 0.2, 0.6);    // Sol#6
      playBeep(2000, 0.35, 0.3, 0.7);    // Si6 (más largo y fuerte)

      console.log("✅ [ADMIN] ═══ Sonido de ENTREGA CONFIRMADA reproducido exitosamente ═══");
      console.log(`🎵 [ADMIN] Estado final del AudioContext: ${ctx.state}`);
    } catch (error) {
      console.error("❌ [ADMIN] ERROR al reproducir sonido de confirmación:", error);
      console.error("❌ [ADMIN] Stack trace:", error);
    }
  };

  const loadProducts = async () => {
    try {
      const response = await fetch("/api/products");
      const data = await response.json();
      setProducts(data);
    } catch (error) {
      console.error("Error al cargar productos:", error);
    }
  };

  const loadInventory = async () => {
    try {
      const response = await fetch("/api/inventory");
      const data = await response.json();
      setInventory(data);
    } catch (error) {
      console.error("Error al cargar inventario:", error);
    }
  };

  const loadSupplies = async () => {
    try {
      const res = await fetch("/api/supplies");
      const data = await res.json();
      setSupplies(Array.isArray(data) ? data : []);
    } catch {}
  };

  const loadCaja = async () => {
    try {
      const response = await fetch("/api/caja");
      const data = await response.json();
      setCajaData(data);
    } catch (error) {
      console.error("Error al cargar caja:", error);
    }
  };

  const saveCajaSnapshot = async () => {
    const balance = parseFloat(cajaEditBalance);
    if (isNaN(balance) || !cajaEditDate) return;
    try {
      await fetch("/api/caja", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotBalance: balance, snapshotDate: cajaEditDate }),
      });
      setCajaEditMode(false);
      loadCaja();
    } catch (error) {
      console.error("Error al guardar caja:", error);
    }
  };

  const loadDeductions = async () => {
    try {
      const response = await fetch("/api/deductions");
      const data = await response.json();
      setDeductions(data);
    } catch (error) {
      console.error("Error al cargar deducciones:", error);
    }
  };

  const loadPromotions = async () => {
    try {
      const response = await fetch("/api/promotions");
      const data = await response.json();
      setPromotions(data);
    } catch (error) {
      console.error("Error al cargar promociones:", error);
    }
  };


  const loadCustomerProfiles = async () => {
    try {
      const res = await fetch("/api/customer-profiles");
      const data = await res.json();
      setCustomerProfiles(Array.isArray(data) ? data : []);
    } catch {}
  };

  const loadSalsaPromos = async () => {
    try {
      const res = await fetch('/api/salsa-promos');
      const data = await res.json();
      setSalsaPromos(Array.isArray(data) ? data : []);
    } catch {}
  };

  const handleSavePromo = async () => {
    setPromoSaving(true);
    try {
      if (editingPromo) {
        await fetch(`/api/salsa-promos?id=${editingPromo.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(promoForm),
        });
      } else {
        await fetch('/api/salsa-promos', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(promoForm),
        });
      }
      await loadSalsaPromos();
      setShowSalsaPromoModal(false);
      setEditingPromo(null);
    } finally { setPromoSaving(false); }
  };

  const handleDeletePromo = async (id: string) => {
    await fetch(`/api/salsa-promos?id=${id}`, { method: 'DELETE' });
    loadSalsaPromos();
  };

  const loadCatalogProducts = async () => {
    try {
      const response = await fetch("/api/products");
      const data = await response.json();
      setCatalogProducts(data);
    } catch (error) {
      console.error("Error al cargar catálogo de productos:", error);
    }
  };


  const handleCreateCatalogProduct = async () => {
    try {
      if (!catalogForm.name.trim()) {
        alert("El nombre del producto es requerido");
        return;
      }

      if (!catalogForm.category.trim()) {
        alert("La categoría es requerida");
        return;
      }

      if (!catalogForm.unit.trim()) {
        alert("La unidad de medida es requerida");
        return;
      }

      const isEditing = !!editingCatalogProduct;
      const url = isEditing
        ? `/api/products?id=${editingCatalogProduct.id}`
        : "/api/products";
      const method = isEditing ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(catalogForm),
      });

      if (response.ok) {
        await loadCatalogProducts();
        setShowCatalogModal(false);
        setCatalogForm({ productId: "", name: "", category: "", unit: "" });
        setEditingCatalogProduct(null);
        alert(isEditing ? "Producto actualizado exitosamente" : "Producto registrado exitosamente");
      } else {
        const errorData = await response.json();
        alert(`Error: ${errorData.error || "No se pudo " + (isEditing ? "actualizar" : "registrar") + " el producto"}`);
      }
    } catch (error) {
      console.error("Error al crear/actualizar producto:", error);
      alert("Error al procesar el producto");
    }
  };

  const handleDeleteCatalogProduct = async (id: string) => {
    if (!confirm("¿Estás seguro de que deseas eliminar este producto del catálogo?")) {
      return;
    }

    try {
      const response = await fetch(`/api/products?id=${id}`, {
        method: "DELETE",
      });

      if (response.ok) {
        await loadCatalogProducts();
        alert("Producto eliminado exitosamente");
      } else {
        alert("Error al eliminar producto");
      }
    } catch (error) {
      console.error("Error al eliminar producto:", error);
      alert("Error al eliminar producto");
    }
  };

  const updateOrderStatus = async (
    orderId: string,
    newStatus: Order["status"]
  ) => {
    try {
      // Buscar el pedido para obtener su información
      const order = orders.find((o) => o.id === orderId);

      // Si el nuevo estado es "delivered" o "cancelled", quitar borde overtime
      if (newStatus === "delivered" || newStatus === "cancelled") {
        setOvertimeOrderIds(prev => { const next = new Set(prev); next.delete(orderId); return next; });
      }

      // Si el nuevo estado es "delivered", descontar insumos (una sola vez por pedido)
      if (newStatus === "delivered" && order && order.status !== "delivered") {
        fetch("/api/stock-consume", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: order.id,
            orderDate: order.createdAt,
            cart: (order as any).completedOrders || order.cart || [],
          }),
        }).catch((e) => console.warn("stock-consume failed:", e));

        await deductStockFromOrder(order);
      }

      await authFetch("/api/orders", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ id: orderId, status: newStatus }),
      });
      loadOrders();
    } catch (error) {
      console.error("Error al actualizar pedido:", error);
    }
  };

  // Función para marcar/desmarcar una orden como canje
  const handleToggleCanje = async (orderId: string, markAs: boolean, note: string) => {
    setCanjeSaving(true);
    try {
      await authFetch("/api/orders", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: orderId, isCanje: markAs, canjeNote: note }),
      });
      await loadOrders();
      setCanjeModal(null);
    } finally {
      setCanjeSaving(false);
    }
  };

  // Función para deducir stock automáticamente cuando se entrega un pedido
  const deductStockFromOrder = async (order: Order) => {
    try {
      // Calcular los componentes/empaques usados
      const itemsToDeduct: Array<{ productName: string; quantity: number; unit: string }> = [];

      // Recorrer los productos del carrito (soportar tanto completedOrders como cart)
      const orderItems = (order as any).completedOrders || order.cart || [];
      orderItems.forEach((cartItem: any) => {
        // Buscar el producto en la lista de productos para obtener su receta
        const itemName = cartItem.name || cartItem.product?.name;
        const product = products.find((p: any) => p.name === itemName);

        if (product && product.components && product.components.length > 0) {
          // Si el producto tiene componentes/receta, calcular cuánto se usó
          product.components.forEach((component: any) => {
            const totalUsed = component.quantity * cartItem.quantity;

            // Buscar si ya existe este componente en la lista
            const existingItem = itemsToDeduct.find(
              (item) => item.productName === component.productName && item.unit === component.unit
            );

            if (existingItem) {
              existingItem.quantity += totalUsed;
            } else {
              itemsToDeduct.push({
                productName: component.productName,
                quantity: totalUsed,
                unit: component.unit
              });
            }
          });
        }
      });

      // Si hay componentes para deducir, registrar la deducción
      if (itemsToDeduct.length > 0) {
        const deduction = {
          orderId: order.id,
          orderName: order.name,
          items: itemsToDeduct,
          deductionDate: new Date().toISOString(),
        };

        // Guardar la deducción en el sistema
        const response = await fetch("/api/deductions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(deduction),
        });

        if (response.ok) {
          console.log("✅ Stock deducido automáticamente:", itemsToDeduct);
          // Recargar deducciones para actualizar el stock
          loadDeductions();
        } else {
          console.error("❌ Error al registrar deducción automática");
        }
      } else {
        console.log("ℹ️ No hay componentes configurados para los productos de este pedido");
      }
    } catch (error) {
      console.error("Error al deducir stock:", error);
    }
  };

  // Buscar cliente por teléfono y autocompletar nombre + direcciones
  const handleBackdatePhoneLookup = async (phone: string) => {
    if (phone.replace(/\D/g,'').length < 9) return;
    setBackdateLookingUp(true);
    try {
      const res = await fetch(`/api/customers?phone=${encodeURIComponent(phone)}`);
      const data = await res.json();
      if (data.found) {
        if (backdateNameRef.current && data.name) backdateNameRef.current.value = data.name;
        setBackdateAddresses(data.addresses || []);
      } else {
        setBackdateAddresses([]);
      }
    } catch {}
    setBackdateLookingUp(false);
  };

  // Crear pedido retroactivo con adminDate
  const handleBackdateSubmit = async () => {
    const validItems = backdateForm.items.filter(i => i.productId && i.qty > 0);
    const bdPhone   = (backdatePhoneRef.current?.value   || '').trim();
    const bdName    = (backdateNameRef.current?.value    || '').trim();
    if (!backdateForm.date || !bdName || !bdPhone) {
      alert('Completa fecha, nombre y teléfono');
      return;
    }
    if (validItems.length === 0) {
      alert('Agrega al menos un producto');
      return;
    }
    const deliveryCost = backdateForm.deliveryOption === 'alrededores' ? 5.00 : 0;
    const address = backdateForm.deliveryOption === 'recojo'
      ? 'Recojo en tienda'
      : (backdateAddressRef.current?.value || '').trim() || 'Sin dirección';

    setBackdateSubmitting(true);
    try {
      const cart = validItems.map(i => ({
        id: i.productId,
        name: i.name,
        quantity: i.qty,
        price: i.price,
        finalPrice: i.price,
        originalPrice: i.price,
        selectedSalsa: i.salsas[0] || null,
        salsas: i.salsas.filter(Boolean),
        selectedComplements: i.extras,
      }));
      const completedOrders = validItems.map(i => {
        const prod = BACKDATE_PRODUCTS.find(p => p.id === i.productId);
        const extrasPrice = i.extras.reduce((s, eid) => s + (BACKDATE_EXTRAS_PRICE[eid] ?? 0), 0);
        return {
          productId: i.productId,
          name: i.name,
          quantity: i.qty,
          price: i.price,
          finalPrice: i.price + extrasPrice,
          originalPrice: i.price,
          category: prod?.cat || 'fat',
          salsas: i.salsas.filter(Boolean),
          selectedSalsa: i.salsas[0] || null,
          complementIds: i.extras,
        };
      });
      const totalItems = validItems.reduce((s, i) => s + i.qty, 0);
      const totalPrice = validItems.reduce((s, i) => {
        const extrasPrice = i.extras.reduce((es, eid) => es + (BACKDATE_EXTRAS_PRICE[eid] ?? 0), 0);
        return s + i.price * i.qty + extrasPrice;
      }, 0) + deliveryCost;

      const fd = new FormData();
      fd.append('name', bdName);
      fd.append('phone', bdPhone);
      fd.append('address', address);
      fd.append('cart', JSON.stringify(cart));
      fd.append('completedOrders', JSON.stringify(completedOrders));
      fd.append('totalItems', totalItems.toString());
      fd.append('totalPrice', totalPrice.toString());
      fd.append('paymentMethod', backdateForm.paymentMethod);
      fd.append('deliveryOption', backdateForm.deliveryOption);
      fd.append('deliveryCost', deliveryCost.toString());
      fd.append('adminDate', backdateForm.date);
      if (backdateForm.customId.trim()) {
        fd.append('adminId', backdateForm.customId.trim());
      }

      const res = await fetch('/api/orders', { method: 'POST', body: fd });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const created = await res.json();
      alert(`✅ Pedido ${created.id} creado con fecha ${backdateForm.date}`);
      setShowBackdateModal(false);
      setBackdateAddresses([]);
      setBackdateForm({
        date: '', customId: '', name: '', phone: '', deliveryOption: 'recojo',
        address: '', paymentMethod: 'contraentrega-efectivo-exacto',
        items: [{ productId: '', name: '', price: 0, qty: 1, salsas: [], extras: [] }],
      });
      loadOrders();
    } catch (err) {
      alert('Error al crear el pedido retroactivo. Intenta de nuevo.');
    } finally {
      setBackdateSubmitting(false);
    }
  };

  // Función para aplicar filtro de fechas en la pestaña "Gestión de Pedidos"
  const applyOrdersDateFilter = () => {
    if (ordersDateFrom && ordersDateTo) {
      setIsOrdersDateFiltered(true);
      setShowOrdersDateModal(false);
    }
  };

  const clearOrdersDateFilter = () => {
    setOrdersDateFrom("");
    setOrdersDateTo("");
    setIsOrdersDateFiltered(false);
    setShowOrdersDateModal(false);
  };

  // Función para aplicar filtro de fechas en la pestaña "Analytics & CRM"
  const applyAnalyticsDateFilter = () => {
    if (analyticsDateFrom && analyticsDateTo) {
      setIsAnalyticsDateFiltered(true);
    }
  };

  const clearAnalyticsDateFilter = () => {
    setAnalyticsDateFrom("");
    setAnalyticsDateTo("");
    setIsAnalyticsDateFiltered(false);
  };

  // Verificar si ya existe la venta histórica
  const checkHistoricalSale = async () => {
    try {
      const response = await fetch("/api/historical-sale");
      const data = await response.json();
      setHistoricalSaleRegistered(data.exists);
    } catch (error) {
      console.error("Error al verificar venta histórica:", error);
    }
  };

  // Registrar venta histórica del 13 de febrero
  const registerHistoricalSale = async () => {
    try {
      const response = await fetch("/api/historical-sale", {
        method: "POST",
      });
      const data = await response.json();

      if (response.ok) {
        alert("✅ Venta histórica del 13 de febrero registrada exitosamente");
        setHistoricalSaleRegistered(true);
        setShowHistoricalSaleModal(false);
        loadOrders(); // Recargar pedidos
      } else {
        alert(`❌ Error: ${data.error}`);
      }
    } catch (error) {
      console.error("Error al registrar venta histórica:", error);
      alert("❌ Error al registrar la venta histórica");
    }
  };

  // Exportar todos los pedidos a CSV (formato tabla Excel mejorado)
  const exportOrdersToCSV = () => {
    const allOrders = orders;
    if (allOrders.length === 0) return;

    // Ordenar por fecha (más recientes primero)
    const sortedOrders = [...allOrders].sort((a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    const headers = [
      "N°",
      "ID Pedido",
      "Fecha",
      "Hora",
      "Cliente",
      "Teléfono",
      "Dirección",
      "Productos",
      "Cantidad Items",
      "Subtotal",
      "Descuento Combo",
      "Descuento Cupón",
      "Costo Delivery",
      "TOTAL",
      "Zona",
      "Método Pago",
      "Estado",
      "Cupón Usado",
      "Canje",
      "Nota Canje"
    ];

    const rows = sortedOrders.map((order: any, index: number) => {
      const orderDate = new Date(order.createdAt);
      const fecha = orderDate.toLocaleDateString('es-PE', { timeZone: 'America/Lima', day: '2-digit', month: '2-digit', year: 'numeric' });
      const hora = orderDate.toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit' });

      // Productos en lista vertical (salto de línea)
      const productos = (order.cart || [])
        .map((item: any) => `${item.name} x${item.quantity}`)
        .join('\n');

      const cantidadItems = (order.cart || []).reduce((sum: number, item: any) => sum + (item.quantity || 0), 0);

      // Calcular subtotal (total - delivery + descuentos)
      const subtotal = (order.totalPrice || 0) - (order.deliveryCost || 0) + (order.comboDiscount || 0) + (order.couponDiscount || 0);

      // Estado traducido
      const estadoMap: Record<string, string> = {
        'pending': 'Pendiente',
        'in-progress': 'En Preparación',
        'ready': 'Listo',
        'delivered': 'Entregado',
        'cancelled': 'Cancelado',
        'Entregado': 'Entregado'
      };
      const estadoTraducido = estadoMap[order.status] || order.status || '';

      return [
        index + 1, // Número correlativo
        order.id,
        fecha,
        hora,
        order.name,
        order.phone,
        order.address,
        productos,
        cantidadItems,
        subtotal.toFixed(2),
        (order.comboDiscount || 0).toFixed(2),
        (order.couponDiscount || 0).toFixed(2),
        (order.deliveryCost || 0).toFixed(2),
        (order.totalPrice || 0).toFixed(2),
        order.deliveryOption === 'centro' ? 'Chancay centro' : order.deliveryOption === 'alrededores' ? 'Chancay alrededores' : 'Recojo en tienda',
        order.paymentMethod || '',
        estadoTraducido,
        order.couponCode || 'Sin cupón',
        order.isCanje ? 'SÍ' : 'NO',
        order.canjeNote || '',
      ];
    });

    // Usar TABULADORES en lugar de comas para que Excel lo abra correctamente
    const tsvContent = [headers, ...rows]
      .map(row => row.map((cell: any) => String(cell).replace(/\t/g, ' ')).join('\t'))
      .join('\n');

    const BOM = '\uFEFF';
    const blob = new Blob([BOM + tsvContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const now = new Date().toLocaleDateString('es-PE').replace(/\//g, '-');
    link.href = url;
    link.download = `pedidos-santo-dilema-${now}.xls`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Pedidos efectivos: reales + mock si está activado
  const effectiveOrders = orders;

  // Filtrar pedidos según el filtro de fecha (pestaña "Gestión de Pedidos")
  let dateFilteredOrders = effectiveOrders;

  if (isOrdersDateFiltered && ordersDateFrom && ordersDateTo) {
    // Filtro por rango de fechas personalizado
    dateFilteredOrders = effectiveOrders.filter((order) => {
      const orderDateStr = new Date(order.createdAt).toLocaleDateString('en-CA', { timeZone: 'America/Lima' });
      return orderDateStr >= ordersDateFrom && orderDateStr <= ordersDateTo;
    });
  } else {
    // Por defecto, solo pedidos de hoy.
    // Los pedidos retroactivos (adminCreatedAt presente) se incluyen si fueron creados hoy desde admin.
    dateFilteredOrders = effectiveOrders.filter((order) =>
      isSameDayPeru(order.createdAt) ||
      (order.adminCreatedAt && isSameDayPeru(order.adminCreatedAt))
    );
  }

  // Siempre usar los pedidos del día (o rango seleccionado) como base.
  const gridBase = dateFilteredOrders;

  // Filtrar pedidos por estado y búsqueda
  const filteredOrders = gridBase.filter((order) => {
    // Filtro por estado: "pending" engloba también pendiente-verificacion
    const statusMatch =
      filter === "all" ||
      order.status === filter ||
      (filter === "pending" && order.status === "pendiente-verificacion");

    // Filtro de búsqueda en tiempo real
    const searchMatch = searchTerm === "" ||
      order.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      order.phone.includes(searchTerm) ||
      order.address.toLowerCase().includes(searchTerm.toLowerCase()) ||
      ((order as any).completedOrders && (order as any).completedOrders.some((item: any) => {
        const productName = item.product?.name || item.name || '';
        return productName.toLowerCase().includes(searchTerm.toLowerCase());
      })) ||
      (order.cart && order.cart.some((item: any) => {
        const productName = item.product?.name || item.name || '';
        return productName.toLowerCase().includes(searchTerm.toLowerCase());
      }));

    return statusMatch && searchMatch;
  });

  const statusColors = {
    pending: "bg-yellow-500/20 text-yellow-400 border-yellow-500",
    "pendiente-verificacion": "bg-purple-500/20 text-purple-400 border-purple-500",
    confirmed: "bg-cyan-500/20 text-cyan-400 border-cyan-500",
    "en-camino": "bg-blue-500/20 text-blue-400 border-blue-500",
    delivered: "bg-green-500/20 text-green-400 border-green-500",
    cancelled: "bg-red-500/20 text-red-400 border-red-500",
    programado: "bg-indigo-500/20 text-indigo-300 border-indigo-500",
  };

  const statusLabels = {
    pending: "Pendiente",
    "pendiente-verificacion": "Por Verificar",
    confirmed: "Confirmado",
    "en-camino": "En Camino",
    delivered: "Entregado",
    cancelled: "Cancelado",
    programado: "Programado",
  };

  // Product CRUD functions
  const handleCreateProduct = async () => {
    try {
      // Siempre marcar como producto de venta (type: "sale") cuando se crea desde Órdenes
      await authFetch("/api/products", {
        method: "POST",
        body: JSON.stringify({ ...productForm, type: "sale" }),
      });
      loadProducts();
      setShowProductModal(false);
      setProductForm({ name: "", category: "fit", price: 0, cost: 0, active: true, stock: 0, minStock: 10, maxStock: 100, components: [] });
    } catch (error) {
      console.error("Error al crear producto:", error);
    }
  };

  const handleUpdateProduct = async () => {
    try {
      await authFetch(`/api/products?id=${editingProduct.id}`, {
        method: "PATCH",
        body: JSON.stringify(productForm),
      });
      loadProducts();
      setShowProductModal(false);
      setEditingProduct(null);
      setProductForm({ name: "", category: "fit", price: 0, cost: 0, active: true, stock: 0, minStock: 10, maxStock: 100, components: [] });
    } catch (error) {
      console.error("Error al actualizar producto:", error);
    }
  };

  const handleDeleteProduct = async (id: string) => {
    if (!confirm("¿Estás seguro de eliminar este producto?")) return;
    try {
      await authFetch(`/api/products?id=${id}`, { method: "DELETE" });
      loadProducts();
    } catch (error) {
      console.error("Error al eliminar producto:", error);
    }
  };

  // Funciones para configurar recetas
  const openRecipeModal = (product: any) => {
    setEditingRecipeProduct(product);
    setRecipeComponents(product.components || []);
    setShowRecipeModal(true);
  };

  const addRecipeComponent = () => {
    setRecipeComponents([...recipeComponents, { productName: "", unit: "UNIDAD", quantity: 1, cost: 0 }]);
  };

  const updateRecipeComponent = (index: number, field: string, value: any) => {
    const updated = [...recipeComponents];
    updated[index] = { ...updated[index], [field]: value };
    setRecipeComponents(updated);
  };

  const removeRecipeComponent = (index: number) => {
    setRecipeComponents(recipeComponents.filter((_, i) => i !== index));
  };

  const saveRecipe = async () => {
    try {
      if (!editingRecipeProduct) return;

      // Validar que todos los componentes tengan nombre
      const invalidComponents = recipeComponents.filter(c => !c.productName.trim());
      if (invalidComponents.length > 0) {
        alert("Por favor completa todos los nombres de componentes");
        return;
      }

      // Actualizar el producto con la nueva receta
      const response = await authFetch(`/api/products?id=${editingRecipeProduct.id}`, {
        method: "PATCH",
        body: JSON.stringify({ components: recipeComponents }),
      });

      if (response.ok) {
        alert("✅ Receta guardada exitosamente!");
        setShowRecipeModal(false);
        setEditingRecipeProduct(null);
        setRecipeComponents([]);
        loadProducts();
      } else {
        alert("Error al guardar la receta");
      }
    } catch (error) {
      console.error("Error al guardar receta:", error);
      alert("Error al guardar la receta");
    }
  };

  const openEditProduct = (product: any) => {
    setEditingProduct(product);
    setProductForm({
      name: product.name,
      category: product.category,
      price: product.price,
      cost: product.cost,
      active: product.active,
      stock: product.stock || 0,
      minStock: product.minStock || 10,
      maxStock: product.maxStock || 100,
      components: product.components || [],
    });
    setShowProductModal(true);
  };

  // Inventory functions
  const VALID_CATEGORIES = ["operativos", "fijos", "personal", "marketing"];

  const handleCreateInventory = async () => {
    if (!VALID_CATEGORIES.includes(inventoryForm.category)) {
      alert("Selecciona una categoría válida antes de guardar.");
      return;
    }
    try {
      console.log("📦 Datos a enviar:", inventoryForm);
      console.log("📦 Items a enviar:", inventoryForm.items);
      console.log("📦 Total de items:", inventoryForm.items.length);
      console.log("📦 Detalle de cada item:");
      inventoryForm.items.forEach((item, idx) => {
        console.log(`   Item ${idx + 1}:`, {
          productName: item.productName,
          quantity: item.quantity,
          unit: item.unit,
          volume: item.volume,
          unitCost: item.unitCost,
          total: item.total
        });
      });

      const response = await authFetch("/api/inventory", {
        method: "POST",
        body: JSON.stringify(inventoryForm),
      });

      console.log("📦 Response status:", response.status);
      console.log("📦 Response ok:", response.ok);

      if (response.ok) {
        const savedData = await response.json();
        console.log("📦 Datos guardados en servidor:", savedData);

        // Auto-generar entradas de inventario para líneas vinculadas a un insumo
        // Uses per-line reference "${id}-line-${idx}" for idempotency
        if (inventoryForm.category === "operativos" && inventoryForm.receivedInStock) {
          for (let idx = 0; idx < inventoryForm.items.length; idx++) {
            const item = inventoryForm.items[idx];
            const supplyId = (item as any).supplyId;
            if (!supplyId) continue;
            const unitsIn = item.quantity * Math.max(item.volume || 1, 1);
            if (unitsIn <= 0) continue;
            await fetch("/api/supply-movements", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                itemId: supplyId,
                type: "entrada",
                quantity: unitsIn,
                date: inventoryForm.purchaseDate,
                notes: `Compra: ${inventoryForm.supplier || "sin proveedor"}`,
                reference: `${savedData.id}-${item.lineId || `line-${idx}`}`,
              }),
            }).catch(e => console.warn("supply-movement failed:", e));
          }
          await loadSupplies();
        }

        await loadInventory();
        setShowInventoryModal(false);
        setInventoryForm({
          supplier: "",
          supplierRuc: "",
          supplierPhone: "",
          paymentMethod: "plin-yape",
          category: "operativos",
          receivedInStock: true,
          items: [newLineItem()],
          totalAmount: 0,
          purchaseDate: new Date().toISOString().split('T')[0]
        });
        setProductSearchTerms([""]);
        setQuickSupplyIdx(null);
        alert("Compra registrada exitosamente");
      } else {
        const errorData = await response.json();
        console.error("❌ Error al registrar compra:", errorData);
        alert("Error al registrar la compra. Por favor, intenta de nuevo.");
      }
    } catch (error) {
      console.error("❌ Error de conexión:", error);
      alert("Error de conexión. Por favor, intenta de nuevo.");
    }
  };

  const handleDeleteInventory = async (id: string) => {
    if (!confirm("¿Estás seguro de eliminar este registro?")) return;
    try {
      await authFetch(`/api/inventory?id=${id}`, { method: "DELETE" });
      loadInventory();
    } catch (error) {
      console.error("Error al eliminar compra:", error);
    }
  };

  const toggleLiquidado = async (purchaseId: string, currentValue: boolean) => {
    try {
      await authFetch('/api/inventory', {
        method: 'PATCH',
        body: JSON.stringify({ id: purchaseId, liquidado: !currentValue }),
      });
      loadInventory();
    } catch (error) {
      console.error('Error al actualizar estado de liquidación:', error);
    }
  };

  const addInventoryItem = () => {
    setInventoryForm({
      ...inventoryForm,
      items: [...inventoryForm.items, newLineItem()]
    });
    setProductSearchTerms([...productSearchTerms, ""]);
  };

  const removeInventoryItem = (index: number) => {
    const newItems = inventoryForm.items.filter((_, i) => i !== index);
    const newSearchTerms = productSearchTerms.filter((_, i) => i !== index);
    setInventoryForm({ ...inventoryForm, items: newItems });
    setProductSearchTerms(newSearchTerms);
  };

  const updateInventoryItem = (index: number, field: string, value: any) => {
    const newItems = [...inventoryForm.items];
    newItems[index] = { ...newItems[index], [field]: value };

    // Auto-calculate unit cost (Costo total / (Cantidad × Volumen))
    if (field === 'quantity' || field === 'unitCost' || field === 'volume') {
      const quantity = newItems[index].quantity || 0;
      const volume = newItems[index].volume || 1;
      const totalUnits = quantity * volume;

      if (totalUnits > 0) {
        newItems[index].total = newItems[index].unitCost / totalUnits;
      } else {
        newItems[index].total = 0;
      }
    }

    // Calculate total amount
    const totalAmount = newItems.reduce((sum, item) => sum + item.unitCost, 0);

    setInventoryForm({ ...inventoryForm, items: newItems, totalAmount });
  };

  // Promotion CRUD functions
  const handleCreatePromotion = async () => {
    try {
      await authFetch("/api/promotions", {
        method: "POST",
        body: JSON.stringify(promotionForm),
      });
      loadPromotions();
      setShowPromotionModal(false);
      resetPromotionForm();
    } catch (error) {
      console.error("Error al crear promoción:", error);
    }
  };

  const handleUpdatePromotion = async () => {
    try {
      await authFetch("/api/promotions", {
        method: "PATCH",
        body: JSON.stringify({ ...promotionForm, id: editingPromotion.id }),
      });
      loadPromotions();
      setShowPromotionModal(false);
      setEditingPromotion(null);
      resetPromotionForm();
    } catch (error) {
      console.error("Error al actualizar promoción:", error);
    }
  };

  const handleDeletePromotion = async (id: string) => {
    if (!confirm("¿Estás seguro de eliminar esta promoción?")) return;
    try {
      await authFetch(`/api/promotions?id=${id}`, { method: "DELETE" });
      loadPromotions();
    } catch (error) {
      console.error("Error al eliminar promoción:", error);
    }
  };

  const openEditPromotion = (promo: any) => {
    setEditingPromotion(promo);
    setPromotionForm({
      name: promo.name,
      description: promo.description,
      type: promo.type,
      value: promo.value,
      minAmount: promo.minAmount || 0,
      applicableProducts: promo.applicableProducts || [],
      applicableCategories: promo.applicableCategories || [],
      startDate: promo.startDate.split('T')[0],
      endDate: promo.endDate.split('T')[0],
      active: promo.active,
      code: promo.code || "",
      usageLimit: promo.usageLimit || 0,
      targetSegment: promo.targetSegment || "all"
    });
    setShowPromotionModal(true);
  };

  const resetPromotionForm = () => {
    setPromotionForm({
      name: "",
      description: "",
      type: "percentage",
      value: 0,
      minAmount: 0,
      applicableProducts: [],
      applicableCategories: [],
      startDate: new Date().toISOString().split('T')[0],
      endDate: "",
      active: true,
      code: "",
      usageLimit: 0,
      targetSegment: "all"
    });
  };

  // Agrupar pedidos por cliente (DNI) - con filtro de fechas (usa filtro de Analytics)
  const getCustomersData = () => {
    const customersMap = new Map();

    // Usar pedidos filtrados por fecha
    const ordersToProcess = isAnalyticsDateFiltered && analyticsDateFrom && analyticsDateTo
      ? orders.filter((order: any) => {
          const orderDate = getPeruDate(order.createdAt);
          // Crear fechas en zona horaria de Perú (UTC-5)
          const fromDate = new Date(analyticsDateFrom + "T00:00:00-05:00");
          const toDate = new Date(analyticsDateTo + "T23:59:59-05:00");
          return orderDate >= fromDate && orderDate <= toDate;
        })
      : orders;

    ordersToProcess.forEach((order: any) => {
      const phone = order.phone;
      if (!phone) return;

      // Solo contabilizar pedidos entregados
      const isDelivered =
        order.status === "delivered" ||
        order.status === "Entregado" ||
        order.status?.toLowerCase() === "entregado";

      if (!isDelivered) {
        // No procesar pedidos que no están entregados
        return;
      }

      if (!customersMap.has(phone)) {
        customersMap.set(phone, {
          phone: phone,
          name: order.name,
          address: order.address,
          orders: [],
          totalOrders: 0,
          totalSpent: 0,
          lastOrderDate: order.createdAt,
          addressSet: new Set<string>(),
          addressList: [] as string[],
        });
      }

      const customer = customersMap.get(phone);
      customer.orders.push(order);
      customer.totalOrders += 1;
      customer.totalSpent += order.totalPrice || 0;

      // Acumular historial de direcciones únicas
      if (order.address && order.address.trim()) {
        const normalizedAddr = order.address.trim();
        if (!customer.addressSet.has(normalizedAddr)) {
          customer.addressSet.add(normalizedAddr);
          customer.addressList.push(normalizedAddr);
        }
      }

      // Actualizar última orden si es más reciente
      if (new Date(order.createdAt) > new Date(customer.lastOrderDate)) {
        customer.lastOrderDate = order.createdAt;
        customer.name = order.name;
        customer.address = order.address;
      }
    });

    const base = Array.from(customersMap.values()).sort((a, b) => b.totalOrders - a.totalOrders);
    return base.map((c: any) => {
      const profile = customerProfiles.find((p: any) => p.phone === c.phone);
      return {
        ...c,
        avgTicket: c.totalOrders > 0 ? c.totalSpent / c.totalOrders : 0,
        addressHistory: c.addressList || [],
        birthday: profile?.birthday,
        tags: profile?.tags || [],
        notes: profile?.notes,
        name: profile?.nameOverride || c.name,
        address: profile?.addressOverride || c.address,
      };
    });
  };

  const allCustomers = activeTab === "customers" || activeTab === "analytics" ? getCustomersData() : [];

  // Segmentación avanzada de clientes
  const getCustomerSegments = () => {
    const now = getPeruDate(); // Usar hora de Perú
    const fifteenDaysAgo = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);

    // Obtener primer y último día del mes actual en Perú
    const firstDayOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const lastDayOfCurrentMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

    // Obtener primer y último día del mes pasado en Perú
    const firstDayOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const lastDayOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

    return {
      all: allCustomers,

      // VIP: Mejores clientes del mes pasado (5+ pedidos O S/ 200+ gastados en el mes pasado)
      vip: allCustomers.filter((c: any) => {
        if (!c.orders || c.orders.length === 0) return false;
        const lastMonthOrders = c.orders.filter((order: any) => {
          const isDelivered =
            order.status === "delivered" ||
            order.status === "Entregado" ||
            order.status?.toLowerCase() === "entregado";
          if (!isDelivered) return false;
          const orderDate = getPeruDate(order.createdAt);
          return orderDate >= firstDayOfLastMonth && orderDate <= lastDayOfLastMonth;
        });
        const lastMonthSpent = lastMonthOrders.reduce((sum: number, order: any) => sum + (order.totalPrice || 0), 0);
        return lastMonthOrders.length >= 5 || lastMonthSpent >= 200;
      }),

      // NUEVOS: Primer pedido en el mes actual
      new: allCustomers.filter((c: any) => {
        if (!c.orders || c.orders.length === 0) return false;
        // Filtrar solo pedidos entregados
        const deliveredOrders = c.orders.filter((order: any) =>
          order.status === "delivered" ||
          order.status === "Entregado" ||
          order.status?.toLowerCase() === "entregado"
        );
        if (deliveredOrders.length === 0) return false;
        // Encontrar el primer pedido entregado del cliente
        const firstOrder = deliveredOrders.reduce((earliest: any, order: any) => {
          return new Date(order.createdAt) < new Date(earliest.createdAt) ? order : earliest;
        });
        const firstOrderDate = getPeruDate(firstOrder.createdAt);
        return firstOrderDate >= firstDayOfCurrentMonth && firstOrderDate <= lastDayOfCurrentMonth;
      }),

      // ACTIVOS: Al menos un pedido en el mes actual
      active: allCustomers.filter((c: any) => {
        if (!c.orders || c.orders.length === 0) return false;
        const currentMonthOrders = c.orders.filter((order: any) => {
          const isDelivered =
            order.status === "delivered" ||
            order.status === "Entregado" ||
            order.status?.toLowerCase() === "entregado";
          if (!isDelivered) return false;
          const orderDate = getPeruDate(order.createdAt);
          return orderDate >= firstDayOfCurrentMonth && orderDate <= lastDayOfCurrentMonth;
        });
        return currentMonthOrders.length >= 1;
      }),

      // RECURRENTES: Al menos 4 pedidos en el mes pasado
      recurrent: allCustomers.filter((c: any) => {
        if (!c.orders || c.orders.length < 4) return false;
        const lastMonthOrders = c.orders.filter((order: any) => {
          const isDelivered =
            order.status === "delivered" ||
            order.status === "Entregado" ||
            order.status?.toLowerCase() === "entregado";
          if (!isDelivered) return false;
          const orderDate = getPeruDate(order.createdAt);
          return orderDate >= firstDayOfLastMonth && orderDate <= lastDayOfLastMonth;
        });
        return lastMonthOrders.length >= 4;
      }),

      // INACTIVOS: Más de 15 días sin comprar
      inactive: allCustomers.filter((c: any) => {
        const lastOrder = getPeruDate(c.lastOrderDate);
        return lastOrder < fifteenDaysAgo;
      }),

      inactive30: allCustomers.filter((c: any) => {
        const last = getPeruDate(c.lastOrderDate);
        return last < new Date(now.getTime() - 30*24*60*60*1000) && last >= new Date(now.getTime() - 60*24*60*60*1000);
      }),
      inactive60: allCustomers.filter((c: any) => {
        const last = getPeruDate(c.lastOrderDate);
        return last < new Date(now.getTime() - 60*24*60*60*1000) && last >= new Date(now.getTime() - 90*24*60*60*1000);
      }),
      inactive90: allCustomers.filter((c: any) => {
        const last = getPeruDate(c.lastOrderDate);
        return last < new Date(now.getTime() - 90*24*60*60*1000);
      }),

    };
  };

  const customerSegments = getCustomerSegments();
  const segmentCustomers = customerSegment === 'birthday'
    ? allCustomers.filter((c: any) => !!c.birthday)
    : customerSegments[customerSegment as keyof typeof customerSegments] || allCustomers;

  // CRM Dashboard
  const getCrmDashboard = () => {
    const now = getPeruDate();
    const todayMD = `${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    const total = allCustomers.length;
    const repeaters = allCustomers.filter((c: any) => c.totalOrders >= 2).length;
    const avgTicket = total > 0 ? allCustomers.reduce((s: number, c: any) => s + (c.avgTicket||0), 0) / total : 0;
    const avgFrequency = total > 0 ? (allCustomers.reduce((s: number, c: any) => s + c.totalOrders, 0) / total).toFixed(1) : '0';
    return {
      total, repeaters,
      repurchaseRate: total > 0 ? Math.round((repeaters/total)*100) : 0,
      avgTicket, avgFrequency,
      birthdaysToday: allCustomers.filter((c: any) => c.birthday === todayMD),
    };
  };
  const crmDashboard = activeTab === 'customers' ? getCrmDashboard() : null;

  // Calcular badge de cumpleaños por cliente
  const getBirthdayBadge = (birthday: string | undefined): null | 'today' | 'tomorrow' | 'week' | 'month' => {
    if (!birthday) return null;
    const now = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Lima" }));
    const todayMD = `${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
    if (birthday === todayMD) return 'today';
    const tom = new Date(now); tom.setDate(tom.getDate() + 1);
    const tomMD = `${String(tom.getMonth()+1).padStart(2,'0')}-${String(tom.getDate()).padStart(2,'0')}`;
    if (birthday === tomMD) return 'tomorrow';
    for (let i = 2; i <= 7; i++) {
      const d = new Date(now); d.setDate(d.getDate() + i);
      if (birthday === `${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`) return 'week';
    }
    if (birthday.startsWith(String(now.getMonth()+1).padStart(2,'0'))) return 'month';
    return null;
  };

  const getCampaignTemplate = (segment: string, customer: any): string => {
    const first = (customer?.name || 'amigo').split(' ')[0];
    const msgs: Record<string, string> = {
      vip:        `Hola ${first}! 👑 Eres uno de nuestros clientes más especiales en Santo Dilema.\nTenemos algo exclusivo para ti esta semana. Escríbenos y te contamos 🌶️\nwww.santodilema.com`,
      new:        `Hola ${first}! Gracias por tu primer pedido en Santo Dilema 🔥\nEsperamos que hayas disfrutado. Vuelve cuando quieras 😊\nwww.santodilema.com`,
      recurrent:  `Hola ${first}! 🙌 Eres de los que más nos visitan y lo apreciamos.\nTenemos novedades en carta — pide cuando quieras en www.santodilema.com`,
      inactive30: `Hola ${first}! Hace un mes que no te vemos por Santo Dilema 😢\nTe extrañamos. Nuestras alitas siguen igual de buenas 🔥\nwww.santodilema.com`,
      inactive60: `Hola ${first}! Han pasado 2 meses desde tu último pedido en Santo Dilema.\nTenemos novedades en carta 🌶️\nwww.santodilema.com`,
      inactive90: `Hola ${first}! Te echamos de menos en Santo Dilema 🥺\nHace 3 meses que no sabemos de ti. Seguimos con el mismo sabor 🔥\nwww.santodilema.com`,
      birthday:   `Hola ${first}! Hoy es tu día especial 🎉\nDesde Santo Dilema te deseamos un feliz cumpleaños!\nEscríbenos para reclamar tu regalo de cumpleaños 🎁\n🌶️ Santo Dilema`,
    };
    return msgs[segment] || msgs['inactive30'];
  };
  const buildWhatsApp = (phone: string, msg: string) =>
    `https://wa.me/51${phone}?text=${encodeURIComponent(msg)}`;

  const handleCrmSave = async () => {
    setCrmSaving(true);
    try {
      const parts = (crmForm.birthday || '').split('/');
      const birthdayForApi = parts.length === 2 && parts[0].length === 2 && parts[1].length === 2
        ? `${parts[1]}-${parts[0]}`
        : undefined;
      await fetch('/api/customer-profiles', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: crmEditPhone, birthday: birthdayForApi, tags: crmForm.tags, notes: crmForm.notes }),
      });
      await loadCustomerProfiles();
      // Actualizar selectedCustomer para que el modal refleje los datos recién guardados
      if (selectedCustomer?.phone === crmEditPhone) {
        setSelectedCustomer((prev: any) => ({
          ...prev,
          birthday: birthdayForApi,
          tags: crmForm.tags,
          notes: crmForm.notes,
        }));
      }
      setShowCrmModal(false);
    } finally { setCrmSaving(false); }
  };

  // Filtrar clientes por búsqueda en tiempo real
  const customers = segmentCustomers.filter((customer: any) => {
    if (customerSearchTerm === "") return true;
    const searchLower = customerSearchTerm.toLowerCase();
    return (
      customer.name?.toLowerCase().includes(searchLower) ||
      customer.phone?.includes(customerSearchTerm) ||
      customer.address?.toLowerCase().includes(searchLower)
    );
  });

  // Analytics - con filtro de fechas (usa filtro de Analytics)
  const getAnalytics = () => {
    const now = getPeruDate();

    // Filtrar solo pedidos entregados
    let deliveredOrders = orders.filter((order: any) =>
      order.status === "delivered" ||
      order.status === "Entregado" ||
      order.status?.toLowerCase() === "entregado"
    );

    // Si hay filtro de fechas aplicado, filtrar por ese rango
    if (isAnalyticsDateFiltered && analyticsDateFrom && analyticsDateTo) {
      // Crear fechas en zona horaria de Perú (UTC-5)
      const filterStart = new Date(analyticsDateFrom + "T00:00:00-05:00");
      const filterEnd = new Date(analyticsDateTo + "T23:59:59-05:00");

      deliveredOrders = deliveredOrders.filter((order: any) => {
        const orderDate = getPeruDate(order.createdAt);
        return orderDate >= filterStart && orderDate <= filterEnd;
      });
    }

    // Si hay filtro activo, usar directamente los pedidos filtrados para TODOS los cálculos
    let todayOrders, dailySales, currentMonthOrders, monthlySales;
    let lastMonthOrders: any[] = [], lastMonthSales: any, progressPercentage: any, lastMonthAverageTicket: any, totalRevenue: any;

    // Calcular métricas de canje (sobre TODOS los pedidos, sin filtro de fechas)
    const allCanjeOrders = orders.filter((o: any) => o.isCanje);
    const todayCanjeOrders = allCanjeOrders.filter((o: any) => isSameDayPeru(o.createdAt));
    const nowForCanje = getPeruDate();
    const firstDayCurrentMonthForCanje = new Date(nowForCanje.getFullYear(), nowForCanje.getMonth(), 1);
    const lastDayCurrentMonthForCanje = new Date(nowForCanje.getFullYear(), nowForCanje.getMonth() + 1, 0, 23, 59, 59, 999);
    const monthCanjeOrders = allCanjeOrders.filter((o: any) => {
      const d = getPeruDate(o.createdAt);
      return d >= firstDayCurrentMonthForCanje && d <= lastDayCurrentMonthForCanje;
    });
    const canjeStats = {
      dailyCanjeCount: todayCanjeOrders.length,
      dailyCanjeValue: todayCanjeOrders.reduce((s: number, o: any) => s + (o.totalPrice || 0), 0),
      monthlyCanjeCount: monthCanjeOrders.length,
      monthlyCanjeValue: monthCanjeOrders.reduce((s: number, o: any) => s + (o.totalPrice || 0), 0),
      totalCanjeCount: allCanjeOrders.length,
      totalCanjeValue: allCanjeOrders.reduce((s: number, o: any) => s + (o.totalPrice || 0), 0),
    };

    if (isAnalyticsDateFiltered && analyticsDateFrom && analyticsDateTo) {
      // MODO FILTRADO: usar deliveredOrders (ya filtrados) para todos los cálculos
      // Excluir canjes de las ventas reales
      const realDelivered = deliveredOrders.filter((o: any) => !o.isCanje);
      todayOrders = realDelivered;
      dailySales = realDelivered.reduce((sum: number, order: any) => sum + (order.totalPrice || 0), 0);
      currentMonthOrders = realDelivered;
      monthlySales = dailySales;
      lastMonthOrders = [];
      lastMonthSales = 0;
      progressPercentage = 0;
      lastMonthAverageTicket = 0;
      totalRevenue = dailySales;
    } else {
      // MODO NORMAL: usar rangos de fechas predeterminados
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

      const firstDayOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const lastDayOfCurrentMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);

      const firstDayOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastDayOfLastMonth = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);

      // Excluir canjes de ventas reales
      const realDeliveredOrders = deliveredOrders.filter((o: any) => !o.isCanje);

      todayOrders = realDeliveredOrders.filter((order: any) => {
        const orderDate = getPeruDate(order.createdAt);
        return orderDate >= startOfToday && orderDate <= endOfToday;
      });
      dailySales = todayOrders.reduce((sum: number, order: any) => sum + (order.totalPrice || 0), 0);

      currentMonthOrders = realDeliveredOrders.filter((order: any) => {
        const orderDate = getPeruDate(order.createdAt);
        return orderDate >= firstDayOfCurrentMonth && orderDate <= lastDayOfCurrentMonth;
      });
      monthlySales = currentMonthOrders.reduce((sum: number, order: any) => sum + (order.totalPrice || 0), 0);

      lastMonthOrders = realDeliveredOrders.filter((order: any) => {
        const orderDate = getPeruDate(order.createdAt);
        return orderDate >= firstDayOfLastMonth && orderDate <= lastDayOfLastMonth;
      });
      lastMonthSales = lastMonthOrders.reduce((sum: number, order: any) => sum + (order.totalPrice || 0), 0);

      progressPercentage = lastMonthSales > 0 ? (monthlySales / lastMonthSales) * 100 : 0;
      lastMonthAverageTicket = lastMonthOrders.length > 0 ? lastMonthSales / lastMonthOrders.length : 0;
      totalRevenue = realDeliveredOrders.reduce((sum: number, order: any) => sum + (order.totalPrice || 0), 0);
    }

    // NUEVO: Productos vendidos en el MES ACTUAL (ordenados de mayor a menor)
    const currentMonthProductSales = new Map();
    currentMonthOrders.forEach((order: any) => {
      const orderItems = order.completedOrders || order.cart || [];
      const couponFactor = 1 - (order.couponDiscount || 0) / 100;
      if (orderItems.length > 0) {
        orderItems.forEach((item: any) => {
          const productId = item.productId || item.product?.id;
          const productName = item.name || item.product?.name;
          const productPrice = (item.finalPrice ?? item.price ?? item.product?.price ?? 0) * couponFactor;
          const quantity = item.quantity;

          if (currentMonthProductSales.has(productId)) {
            const existing = currentMonthProductSales.get(productId);
            existing.quantity += quantity;
            existing.revenue += productPrice * quantity;
          } else {
            currentMonthProductSales.set(productId, {
              id: productId,
              name: productName,
              quantity: quantity,
              revenue: productPrice * quantity,
              category: item.category || item.product?.category
            });
          }
        });
      }
    });
    const currentMonthProductsArray = Array.from(currentMonthProductSales.values()).sort((a, b) => b.quantity - a.quantity);

    // Productos vendidos de TODOS LOS TIEMPOS (para mantener compatibilidad con otros componentes)
    const productSales = new Map();
    deliveredOrders.forEach((order: any) => {
      const orderItems = order.completedOrders || order.cart || [];
      const couponFactor = 1 - (order.couponDiscount || 0) / 100;
      if (orderItems.length > 0) {
        orderItems.forEach((item: any) => {
          const productId = item.productId || item.product?.id;
          const productName = item.name || item.product?.name;
          const productPrice = (item.finalPrice ?? item.price ?? item.product?.price ?? 0) * couponFactor;
          const quantity = item.quantity;

          if (productSales.has(productId)) {
            const existing = productSales.get(productId);
            existing.quantity += quantity;
            existing.revenue += productPrice * quantity;
          } else {
            productSales.set(productId, {
              name: productName,
              quantity: quantity,
              revenue: productPrice * quantity,
              category: item.category || item.product?.category
            });
          }
        });
      }
    });

    const productsArray = Array.from(productSales.values()).sort((a, b) => b.quantity - a.quantity);

    // NUEVO: Ranking de los 5 días con más órdenes del mes anterior
    const dayOrdersMap = new Map<string, number>();
    lastMonthOrders.forEach((order: any) => {
      const orderDate = getPeruDate(order.createdAt);
      const dayKey = orderDate.toLocaleDateString("es-PE"); // Formato: dd/mm/yyyy
      dayOrdersMap.set(dayKey, (dayOrdersMap.get(dayKey) || 0) + 1);
    });
    const topDaysLastMonth = Array.from(dayOrdersMap.entries())
      .map(([day, count]) => ({ day, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    // NUEVO: Productos del mes anterior CON COMPARACIÓN vs mes actual
    const lastMonthProductSales = new Map();
    lastMonthOrders.forEach((order: any) => {
      const orderItems = order.completedOrders || order.cart || [];
      const couponFactor = 1 - (order.couponDiscount || 0) / 100;
      if (orderItems.length > 0) {
        orderItems.forEach((item: any) => {
          const productId = item.productId || item.product?.id;
          const productName = item.name || item.product?.name;
          const productPrice = (item.finalPrice ?? item.price ?? item.product?.price ?? 0) * couponFactor;
          const quantity = item.quantity;

          if (lastMonthProductSales.has(productId)) {
            const existing = lastMonthProductSales.get(productId);
            existing.quantity += quantity;
            existing.revenue += productPrice * quantity;
          } else {
            lastMonthProductSales.set(productId, {
              id: productId,
              name: productName,
              quantity: quantity,
              revenue: productPrice * quantity,
              category: item.category || item.product?.category
            });
          }
        });
      }
    });

    const lastMonthProductsArray = Array.from(lastMonthProductSales.values()).sort((a, b) => b.quantity - a.quantity);

    // Crear mapas de posiciones para comparación
    const lastMonthPositions = new Map();
    lastMonthProductsArray.forEach((product: any, index) => {
      lastMonthPositions.set(product.id, index + 1);
    });

    const currentMonthPositions = new Map();
    currentMonthProductsArray.forEach((product: any, index) => {
      currentMonthPositions.set(product.id, index + 1);
    });

    // Agregar comparación a productos del mes anterior
    const lastMonthProductsWithComparison = lastMonthProductsArray.map((product: any) => {
      const lastMonthPos = lastMonthPositions.get(product.id);
      const currentMonthPos = currentMonthPositions.get(product.id);

      let trend = "new"; // Producto nuevo (no estaba en mes actual)
      let positionChange = 0;

      if (currentMonthPos !== undefined) {
        // Comparar posiciones: si bajó el número de posición = subió en ranking (mejor)
        positionChange = lastMonthPos - currentMonthPos;
        if (positionChange > 0) {
          trend = "up"; // Subió en el ranking
        } else if (positionChange < 0) {
          trend = "down"; // Bajó en el ranking
        } else {
          trend = "same"; // Se mantuvo
        }
      }

      // Diferencia de ventas
      const lastMonthQuantity = product.quantity;
      const currentMonthProduct = currentMonthProductSales.get(product.id);
      const currentMonthQuantity = currentMonthProduct?.quantity || 0;
      const salesDifference = currentMonthQuantity - lastMonthQuantity;

      return {
        ...product,
        trend,
        positionChange: Math.abs(positionChange),
        salesDifference,
        lastMonthQuantity,
        currentMonthQuantity
      };
    });

    const topProductLastMonth = lastMonthProductsArray[0] || null;
    const leastProductLastMonth = lastMonthProductsArray[lastMonthProductsArray.length - 1] || null;

    // Órdenes del día (solo entregadas) - respeta el filtro activo
    const todayDeliveredOrders = isAnalyticsDateFiltered && analyticsDateFrom && analyticsDateTo
      ? deliveredOrders
      : todayOrders;

    // Progreso de órdenes: mes actual vs mes anterior
    const ordersProgressPercentage = lastMonthOrders.length > 0
      ? (currentMonthOrders.length / lastMonthOrders.length) * 100
      : 0;

    // Clientes frecuentes (solo con pedidos entregados, 3+ pedidos)
    const frequentCustomers = allCustomers.filter((c: any) => c.totalOrders >= 3);

    // Clientes inactivos (más de 15 días sin comprar)
    const fifteenDaysAgo = new Date(now.getTime() - 15 * 24 * 60 * 60 * 1000);
    const inactiveCustomers = allCustomers.filter((c: any) =>
      getPeruDate(c.lastOrderDate) < fifteenDaysAgo
    );

    // Ticket promedio del día
    const todayAverageTicket = todayDeliveredOrders.length > 0
      ? dailySales / todayDeliveredOrders.length
      : 0;

    // DATOS ADICIONALES ÚTILES

    // 1. Método de pago más usado
    const paymentMethodCount = new Map<string, number>();
    currentMonthOrders.forEach((order: any) => {
      const method = order.paymentMethod || 'No especificado';
      paymentMethodCount.set(method, (paymentMethodCount.get(method) || 0) + 1);
    });
    const paymentMethodsArray = Array.from(paymentMethodCount.entries())
      .map(([method, count]) => ({ method, count }))
      .sort((a, b) => b.count - a.count);
    const mostUsedPaymentMethod = paymentMethodsArray[0] || { method: 'Sin datos', count: 0 };

    // 2. Horarios pico - Análisis por hora del día
    const hourlyOrders = new Map<number, number>();
    currentMonthOrders.forEach((order: any) => {
      const orderDate = getPeruDate(order.createdAt);
      const hour = orderDate.getHours();
      hourlyOrders.set(hour, (hourlyOrders.get(hour) || 0) + 1);
    });
    const peakHourData = Array.from(hourlyOrders.entries())
      .map(([hour, count]) => ({ hour, count }))
      .sort((a, b) => b.count - a.count)[0];
    const peakHour = peakHourData ? `${peakHourData.hour}:00 - ${peakHourData.hour + 1}:00` : 'Sin datos';
    const peakHourCount = peakHourData?.count || 0;

    // 3. Complementos/extras más vendidos - TODOS, agrupados por categoría
    const complementSales = new Map<string, { id: string; name: string; count: number; revenue: number; category: string }>();
    currentMonthOrders.forEach((order: any) => {
      const orderItems = order.completedOrders || order.cart || [];
      orderItems.forEach((item: any) => {
        const complementIds = item.complementIds || [];
        complementIds.forEach((compId: string) => {
          const complement = availableComplements[compId];
          if (complement) {
            // Determinar categoría
            let category = 'Otros';
            if (compId.startsWith('extra-salsa-')) {
              category = 'Salsas';
            } else if (['agua-mineral', 'coca-cola', 'inka-cola', 'sprite', 'fanta'].includes(compId)) {
              category = 'Bebidas';
            } else if (['extra-papas', 'extra-salsa', 'extra-aderezo', 'pollo-grillado'].includes(compId)) {
              category = 'Extras';
            }

            if (complementSales.has(compId)) {
              const existing = complementSales.get(compId)!;
              existing.count += 1;
              existing.revenue += complement.price;
            } else {
              complementSales.set(compId, {
                id: compId,
                name: complement.name,
                count: 1,
                revenue: complement.price,
                category
              });
            }
          }
        });
      });
    });

    const allComplements = Array.from(complementSales.values()).sort((a, b) => b.count - a.count);
    const mostSoldComplement = allComplements[0] || { name: 'Sin datos', count: 0, revenue: 0 };

    // Agrupar por categoría
    const complementsByCategory = {
      'Bebidas': allComplements.filter(c => c.category === 'Bebidas'),
      'Extras': allComplements.filter(c => c.category === 'Extras'),
      'Salsas': allComplements.filter(c => c.category === 'Salsas'),
      'Otros': allComplements.filter(c => c.category === 'Otros')
    };

    // Lista de IDs de bebidas conocidas
    const beverageIds = ['agua-mineral', 'coca-cola', 'inka-cola', 'sprite', 'fanta'];

    // 4a. Menús del día (excluyendo items sin nombre válido)
    const menuSalesToday = new Map<string, { name: string; quantity: number }>();
    todayOrders.forEach((order: any) => {
      const orderItems = order.completedOrders || order.cart || [];
      orderItems.forEach((item: any) => {
        const productName = (item.name || item.product?.name || '').trim();
        if (!productName) return; // Omitir items sin nombre
        const quantity = item.quantity || 0;
        if (quantity <= 0) return;

        if (menuSalesToday.has(productName)) {
          menuSalesToday.get(productName)!.quantity += quantity;
        } else {
          menuSalesToday.set(productName, { name: productName, quantity });
        }
      });
    });
    const menusSoldToday = Array.from(menuSalesToday.values()).sort((a, b) => b.quantity - a.quantity);

    // 4b. Bebidas vendidas hoy (de los complementIds)
    const beverageSalesToday = new Map<string, { name: string; quantity: number }>();
    todayOrders.forEach((order: any) => {
      const orderItems = order.completedOrders || order.cart || [];
      orderItems.forEach((item: any) => {
        const complementIds: string[] = item.complementIds || [];
        complementIds.forEach((compId: string) => {
          if (beverageIds.includes(compId)) {
            const bev = availableComplements[compId];
            if (!bev) return;
            if (beverageSalesToday.has(compId)) {
              beverageSalesToday.get(compId)!.quantity += 1;
            } else {
              beverageSalesToday.set(compId, { name: bev.name, quantity: 1 });
            }
          }
        });
      });
    });
    const beveragesSoldToday = Array.from(beverageSalesToday.values()).sort((a, b) => b.quantity - a.quantity);

    // 4c. Sabores de mini burgers vendidos hoy (parsea strings "2× Santo Smash" → qty + nombre)
    const burgerFlavorMap = new Map<string, { name: string; quantity: number }>();
    todayOrders.forEach((order: any) => {
      const orderItems = order.completedOrders || order.cart || [];
      orderItems.forEach((item: any) => {
        if (item.productId !== 'burger-duo' && item.productId !== 'burger-trio') return;
        const salsasArr: string[] = item.salsas || [];
        const orderQty = item.quantity || 1;
        salsasArr.forEach((s: string) => {
          const match = s.match(/^(\d+)×\s*(.+)$/);
          const flavorName = match ? match[2].trim() : s.trim();
          const flavorQty = match ? parseInt(match[1]) * orderQty : orderQty;
          if (!flavorName) return;
          if (burgerFlavorMap.has(flavorName)) {
            burgerFlavorMap.get(flavorName)!.quantity += flavorQty;
          } else {
            burgerFlavorMap.set(flavorName, { name: flavorName, quantity: flavorQty });
          }
        });
      });
    });
    const burgerFlavorsSoldToday = Array.from(burgerFlavorMap.values()).sort((a, b) => b.quantity - a.quantity);

    // 5. Tasa de conversión (pedidos confirmados vs totales)
    const confirmedOrders = orders.filter((o: any) =>
      o.status === "confirmed" ||
      o.status === "en-camino" ||
      o.status === "delivered"
    );
    const conversionRate = orders.length > 0 ? (confirmedOrders.length / orders.length) * 100 : 0;

    return {
      dailySales,
      monthlySales,
      lastMonthSales,
      progressPercentage,
      lastMonthAverageTicket,
      todayAverageTicket,
      totalRevenue,
      topProducts: productsArray.slice(0, 5),
      leastSoldProducts: productsArray.slice(-5).reverse(),
      allProducts: productsArray,
      currentMonthOrdersCount: currentMonthOrders.length,
      lastMonthOrdersCount: lastMonthOrders.length,
      frequentCustomers,
      inactiveCustomers,
      topDaysLastMonth,
      topProductLastMonth,
      leastProductLastMonth,
      currentMonthProductsArray,
      lastMonthProductsWithComparison,
      todayDeliveredOrdersCount: todayDeliveredOrders.length,
      ordersProgressPercentage,
      // Datos adicionales
      mostUsedPaymentMethod,
      paymentMethodsArray,
      peakHour,
      peakHourCount,
      mostSoldComplement,
      allComplements,
      complementsByCategory,
      conversionRate,
      menusSoldToday,
      beveragesSoldToday,
      burgerFlavorsSoldToday,
      ...canjeStats
    };
  };

  const analytics = activeTab === "analytics" ? getAnalytics() : {
    dailySales: 0,
    monthlySales: 0,
    progressPercentage: 0,
    lastMonthAverageTicket: 0,
    todayAverageTicket: 0,
    totalRevenue: 0,
    todayDeliveredOrdersCount: 0,
    currentMonthOrdersCount: 0,
    lastMonthOrdersCount: 0,
    ordersProgressPercentage: 0,
    lastMonthSales: 0,
    topProducts: [],
    leastSoldProducts: [],
    allProducts: [],
    productsArray: [],
    currentMonthProductsArray: [],
    lastMonthProductsWithComparison: [],
    topDaysLastMonth: [],
    topProductLastMonth: null,
    leastProductLastMonth: null,
    frequentCustomers: [],
    inactiveCustomers: [],
    allComplementsList: [],
    paymentMethodsArray: [],
    mostUsedPaymentMethod: { method: 'Sin datos', count: 0 },
    peakHour: "",
    peakHourCount: 0,
    mostSoldComplement: null,
    allComplements: [],
    complementsByCategory: {},
    conversionRate: 0,
    menusSoldToday: [],
    beveragesSoldToday: [],
    burgerFlavorsSoldToday: [],
    dailyCanjeCount: 0,
    dailyCanjeValue: 0,
    monthlyCanjeCount: 0,
    monthlyCanjeValue: 0,
    totalCanjeCount: 0,
    totalCanjeValue: 0,
  };

  // Generar datos para la gráfica de órdenes entregadas en línea de tiempo
  const getChartData = () => {
    const deliveredOrders = orders.filter((order: any) =>
      order.status === "delivered" ||
      order.status === "Entregado" ||
      order.status?.toLowerCase() === "entregado"
    );

    const dataMap = new Map<string, number>();

    deliveredOrders.forEach((order: any) => {
      const orderDate = getPeruDate(order.createdAt);
      let key = "";

      if (chartTimeFilter === "days") {
        // Agrupar por día (últimos 30 días)
        key = orderDate.toLocaleDateString("es-PE");
      } else if (chartTimeFilter === "weeks") {
        // Agrupar por semana (últimas 12 semanas)
        const weekStart = new Date(orderDate);
        weekStart.setDate(orderDate.getDate() - orderDate.getDay());
        key = weekStart.toLocaleDateString("es-PE");
      } else if (chartTimeFilter === "months") {
        // Agrupar por mes
        key = `${orderDate.getMonth() + 1}/${orderDate.getFullYear()}`;
      } else if (chartTimeFilter === "years") {
        // Agrupar por año
        key = orderDate.getFullYear().toString();
      }

      dataMap.set(key, (dataMap.get(key) || 0) + 1);
    });

    // Convertir a array y ordenar
    const chartData = Array.from(dataMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a, b) => {
        if (chartTimeFilter === "years") {
          return parseInt(a.label) - parseInt(b.label);
        }
        return 0; // Para días, semanas y meses mantener orden
      });

    return chartData;
  };

  const chartData = activeTab === "analytics" ? getChartData() : [];

  // Mostrar pantalla de carga mientras se verifica la autenticación
  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#F6F1F1] flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#F58424] mx-auto mb-4"></div>
          <p className="text-gray-400 text-sm">Verificando acceso…</p>
        </div>
      </div>
    );
  }

  // Si no está autenticado, no mostrar nada (el useEffect redirigirá)
  if (!isAuthenticated) {
    return null;
  }

  // Computed vars for backdate modal (must be outside JSX to avoid IIFE closure issues)
  const backdateDeliveryCost = backdateForm.deliveryOption === 'alrededores' ? 5.00 : 0;
  const backdateSubtotal = backdateForm.items.reduce((s, i) => {
    const extrasPrice = (i.extras || []).reduce((es, eid) => es + (BACKDATE_EXTRAS_PRICE[eid] ?? 0), 0);
    return s + i.price * i.qty + extrasPrice;
  }, 0);

  return (
    <div className="min-h-screen bg-[#F6F1F1] flex">
      {/* Toast de pedido entregado */}
      {deliveryToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-white border border-green-200 rounded-xl px-5 py-4 shadow-2xl max-w-xs">
          <div className="flex items-start gap-3">
            <span className="text-2xl">✅</span>
            <div className="flex-1">
              <p className="text-green-700 text-xs font-bold uppercase tracking-wider mb-0.5">Pedido entregado</p>
              <p className="text-gray-900 font-black text-base">#{deliveryToast.orderId}</p>
              <p className="text-green-600 text-sm font-medium">{deliveryToast.customerName}</p>
            </div>
            <button onClick={() => setDeliveryToast(null)} className="text-green-600 hover:text-green-800 text-sm leading-none mt-0.5">✕</button>
          </div>
        </div>
      )}

      {/* Mobile hamburger button */}
      <button
        onClick={() => setMobileSidebarOpen(true)}
        className="lg:hidden fixed top-3 left-3 z-50 p-2.5 bg-white rounded-xl shadow-md border border-gray-100"
        aria-label="Abrir menú"
      >
        <svg className="w-5 h-5 text-gray-700" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
        </svg>
      </button>

      {/* Mobile sidebar overlay */}
      {mobileSidebarOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black/40 z-40"
          onClick={() => setMobileSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside className={`fixed inset-y-0 left-0 ${sidebarCollapsed ? 'w-14' : 'w-56'} bg-white border-r border-gray-200 flex flex-col z-50 transition-all duration-200 lg:translate-x-0 ${mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}>
        <div className={`flex items-center ${sidebarCollapsed ? 'justify-center' : 'justify-between'} px-3 py-4 border-b border-gray-100`}>
          {!sidebarCollapsed && (
            <div className="flex flex-col gap-0.5">
              <Image src="/3334.png" alt="Santo Dilema" width={130} height={48} className="object-contain" />
              {process.env.NODE_ENV === 'development' && (
                <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 w-fit">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  Entorno local
                </span>
              )}
            </div>
          )}
          <button
            onClick={() => setSidebarCollapsed(prev => !prev)}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-all"
            title={sidebarCollapsed ? 'Expandir menú' : 'Colapsar menú'}
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={sidebarCollapsed ? "M13 5l7 7-7 7M5 5l7 7-7 7" : "M11 19l-7-7 7-7m8 14l-7-7 7-7"} />
            </svg>
          </button>
        </div>
        <nav className="flex-1 py-3 px-2 space-y-0.5 overflow-y-auto">
          <button
            onClick={() => { setActiveTab("orders"); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === "orders" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}
            title={sidebarCollapsed ? 'Pedidos' : ''}
          >
            <span>📦</span>
            {!sidebarCollapsed && <><span>Pedidos</span>
            {(() => {
              const n = dateFilteredOrders.filter((o: any) => o.status === "pending" || o.status === "pendiente-verificacion").length;
              return n > 0 ? <span className="ml-auto bg-amber-500 text-white text-[10px] font-black px-1.5 py-0.5 rounded-full">{n}</span> : null;
            })()}</>}
          </button>
          <button
            onClick={() => { setActiveTab("ventas"); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === "ventas" || activeTab === "ventas-historial" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}
            title={sidebarCollapsed ? 'Nueva venta' : ''}
          >
            <span>💵</span>
            {!sidebarCollapsed && <span>Nueva venta</span>}
          </button>
          <button
            onClick={() => { setActiveTab("analytics"); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === "analytics" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}
            title={sidebarCollapsed ? 'Inicio' : ''}
          >
            <span>📊</span>
            {!sidebarCollapsed && <span>Inicio</span>}
          </button>
          <button
            onClick={() => { setActiveTab("customers"); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === "customers" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}
            title={sidebarCollapsed ? 'Clientes' : ''}
          >
            <span>👥</span>
            {!sidebarCollapsed && <span>Clientes</span>}
          </button>
          <button
            onClick={() => { setActiveTab("financial"); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === "financial" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}
            title={sidebarCollapsed ? 'Finanzas' : ''}
          >
            <span>💰</span>
            {!sidebarCollapsed && <span>Finanzas</span>}
          </button>
          <button
            onClick={() => { setActiveTab("carta"); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === "carta" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}
            title={sidebarCollapsed ? 'Carta' : ''}
          >
            <span>🍽️</span>
            {!sidebarCollapsed && <span>Carta</span>}
          </button>
          <button
            onClick={() => { setActiveTab("marketing"); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === "marketing" ? "bg-[#F58424] text-white" : "text-gray-600 hover:bg-gray-100 hover:text-gray-900"}`}
            title={sidebarCollapsed ? 'Marketing' : ''}
          >
            <span>📢</span>
            {!sidebarCollapsed && <span>Marketing</span>}
          </button>
          <button
            onClick={() => { setActiveTab("security"); setMobileSidebarOpen(false); }}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold transition-all ${activeTab === "security" ? "bg-red-600 text-white" : "text-gray-600 hover:bg-red-50 hover:text-red-700"}`}
            title={sidebarCollapsed ? 'Seguridad' : ''}
          >
            <span>🔒</span>
            {!sidebarCollapsed && <span>Seguridad</span>}
          </button>
        </nav>
        <div className="px-2 py-3 border-t border-gray-100 space-y-0.5">
          <Link
            href="/"
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-all`}
            title={sidebarCollapsed ? 'Ver sitio' : ''}
          >
            <span>←</span>
            {!sidebarCollapsed && <span>Ver sitio</span>}
          </Link>
          <button
            onClick={handleLogout}
            className={`w-full flex items-center ${sidebarCollapsed ? 'justify-center' : 'gap-3'} px-3 py-2.5 rounded-xl text-sm font-semibold text-red-600 hover:bg-red-50 transition-all`}
            title={sidebarCollapsed ? 'Cerrar sesión' : ''}
          >
            <span>🚪</span>
            {!sidebarCollapsed && <span>Cerrar sesión</span>}
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className={`flex-1 ${sidebarCollapsed ? 'lg:ml-14' : 'lg:ml-56'} min-h-screen overflow-y-auto transition-all duration-200`}>

      {activeTab === "orders" ? (
        <>
          {/* Carteles de estado con pedidos */}
          <section className="px-6 py-4">
            {(() => {
              // Carteles activos usan TODOS los pedidos (no solo hoy)
              // para que nunca queden vacíos si hay pedidos sin procesar de días anteriores
              const lanes = [
                { key: "all" as const,       label: isOrdersDateFiltered ? "Total Filtrado" : "Total Hoy", icon: "📋", accent: "border-gray-400",    stripe: "bg-gray-400",    dotColor: "bg-gray-400",    headerText: "text-gray-500",   countText: "text-gray-900",   orders: dateFilteredOrders },
                { key: "confirmed" as const,  label: "Confirmados",    icon: "✅", accent: "border-sky-400",     stripe: "bg-sky-400",     dotColor: "bg-sky-400",     headerText: "text-sky-600",    countText: "text-sky-600",    orders: dateFilteredOrders.filter((o: any) => o.status === "confirmed") },
                { key: "en-camino" as const,  label: "En Camino",      icon: "🛵", accent: "border-blue-400",    stripe: "bg-blue-500",    dotColor: "bg-blue-500",    headerText: "text-blue-600",   countText: "text-blue-600",   orders: dateFilteredOrders.filter((o: any) => o.status === "en-camino") },
                { key: "delivered" as const,  label: "Entregados Hoy", icon: "📦", accent: "border-emerald-400", stripe: "bg-emerald-400", dotColor: "bg-emerald-400", headerText: "text-emerald-600",countText: "text-emerald-600",orders: dateFilteredOrders.filter((o: any) => o.status === "delivered") },
              ];
              return (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {lanes.map((lane) => {
                    const isActive = filter === lane.key;
                    return (
                      <button
                        key={lane.key}
                        onClick={() => setFilter(lane.key)}
                        className={`bg-white rounded-2xl border-2 flex flex-col overflow-hidden text-left transition-all duration-150 cursor-pointer select-none active:scale-95 ${
                          isActive
                            ? `${lane.accent} shadow-lg`
                            : "border-gray-100 hover:border-gray-200 hover:shadow-md"
                        }`}
                      >
                        {/* Franja de color */}
                        <div className={`h-1.5 w-full flex-shrink-0 ${lane.stripe}`} />

                        {/* Contenido limpio */}
                        <div className="px-4 py-3 flex flex-col gap-0.5">
                          <div className="flex items-center justify-between mb-0.5">
                            <span className="text-xl leading-none">{lane.icon}</span>
                            {isActive && <span className={`w-2 h-2 rounded-full ${lane.dotColor}`} />}
                          </div>
                          <span className={`text-3xl font-black leading-none ${lane.countText}`}>
                            {lane.orders.length}
                          </span>
                          <span className={`text-[10px] font-bold uppercase tracking-wide mt-1 ${isActive ? lane.headerText : "text-gray-400"}`}>
                            {lane.label}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </section>

      {/* Barra de herramientas */}
      <section className="px-6 pb-6">
        <div className="flex flex-col md:flex-row gap-2 items-stretch md:items-center justify-end">
          <div className="flex gap-2 justify-end">
            {/* Botón pedido retroactivo */}
            <button
              onClick={() => {
                const yesterday = new Date();
                yesterday.setDate(yesterday.getDate() - 1);
                const yd = yesterday.toISOString().split('T')[0];
                setBackdateForm(f => ({ ...f, date: yd }));
                setShowBackdateModal(true);
              }}
              className="px-3 py-3 bg-white border border-gray-200 rounded-lg text-orange-500 hover:text-orange-600 hover:border-orange-300 transition-all"
              title="Crear pedido retroactivo"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6l4 2m6-2a10 10 0 11-20 0 10 10 0 0120 0z" />
              </svg>
            </button>

            {/* Botón exportar CSV */}
            <button
              onClick={exportOrdersToCSV}
              className="px-3 py-3 bg-white border border-gray-200 rounded-lg text-green-600 hover:text-green-700 hover:border-green-300 transition-all"
              title="Exportar TODOS los pedidos a CSV"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
              </svg>
            </button>

            {/* Botón de calendario */}
            <button
              onClick={() => setShowOrdersDateModal(true)}
              className="px-3 py-3 bg-white border border-gray-200 rounded-lg text-gray-500 hover:text-gray-700 hover:border-gray-400 transition-all"
              title="Filtrar por fechas"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            </button>
          </div>

          {/* Buscador en tiempo real */}
          <div className="relative flex-1 md:flex-initial">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar pedido, cliente, dirección, menú..."
              className="w-full md:w-80 px-4 py-3 pl-10 bg-white border-2 border-gray-200 rounded-lg text-gray-900 placeholder-gray-400 focus:outline-none focus:border-[#F58424] transition-all text-sm"
            />
            <svg
              className="absolute left-3 top-1/2 transform -translate-y-1/2 w-5 h-5 text-gray-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
            {searchTerm && (
              <button
                onClick={() => setSearchTerm("")}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-700 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Modal de filtro de fechas - Gestión de Pedidos */}
      {showOrdersDateModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50" onClick={() => setShowOrdersDateModal(false)}>
          <div className="bg-white rounded-xl p-6 max-w-md w-full mx-4 border border-gray-200" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-xl font-black text-gray-900 mb-4">Filtrar por Fechas</h3>

            <div className="space-y-4">
              <div>
                <label className="text-gray-600 text-sm font-semibold block mb-2">Desde:</label>
                <input
                  type="date"
                  value={ordersDateFrom}
                  onChange={(e) => setOrdersDateFrom(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-gray-900 focus:outline-none focus:border-[#F58424] transition-all [color-scheme:light]"
                />
              </div>

              <div>
                <label className="text-gray-600 text-sm font-semibold block mb-2">Hasta:</label>
                <input
                  type="date"
                  value={ordersDateTo}
                  onChange={(e) => setOrdersDateTo(e.target.value)}
                  className="w-full px-4 py-3 bg-white border border-gray-200 rounded-lg text-gray-900 focus:outline-none focus:border-[#F58424] transition-all [color-scheme:light]"
                />
              </div>

              <div className="flex gap-3 pt-4">
                <button
                  onClick={applyOrdersDateFilter}
                  disabled={!ordersDateFrom || !ordersDateTo}
                  className="flex-1 px-6 py-3 bg-[#F58424] text-white rounded-lg font-bold hover:bg-orange-600 disabled:bg-gray-200 disabled:text-gray-400 disabled:cursor-not-allowed transition-all"
                >
                  Aplicar Filtro
                </button>
                {isOrdersDateFiltered && (
                  <button
                    onClick={clearOrdersDateFilter}
                    className="px-6 py-3 bg-red-600 text-white rounded-lg font-bold hover:bg-red-700 transition-all"
                  >
                    Limpiar
                  </button>
                )}
                <button
                  onClick={() => setShowOrdersDateModal(false)}
                  className="px-6 py-3 bg-gray-100 text-gray-700 rounded-lg font-bold hover:bg-gray-200 transition-all"
                >
                  Cerrar
                </button>
              </div>

              {isOrdersDateFiltered && ordersDateFrom && ordersDateTo && (
                <div className="mt-4 p-3 bg-gray-100 rounded-lg border border-gray-200">
                  <p className="text-sm text-gray-500">
                    📊 Filtrando desde <span className="text-gray-900 font-bold">{new Date(ordersDateFrom + 'T12:00:00').toLocaleDateString('es-PE')}</span> hasta <span className="text-gray-900 font-bold">{new Date(ordersDateTo + 'T12:00:00').toLocaleDateString('es-PE')}</span>
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal pedido retroactivo */}
      {showBackdateModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4" onClick={() => setShowBackdateModal(false)}>
          <div className="bg-white rounded-xl p-6 max-w-lg w-full mx-4 border border-gray-200 max-h-[92vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <h3 className="text-lg font-black text-gray-900 mb-1">Pedido retroactivo</h3>
            <p className="text-xs text-gray-400 mb-5">El pedido se guardará con el ID y fecha que elijas.</p>

            <div className="space-y-4">

              {/* ── Fecha + ID ──────────────────────────── */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-gray-600 text-xs font-bold uppercase tracking-wide block mb-1">Fecha del pedido</label>
                  <input type="date" value={backdateForm.date}
                    onChange={e => setBackdateForm(f => ({ ...f, date: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-gray-900 text-sm focus:outline-none focus:border-orange-400 [color-scheme:light]"
                  />
                </div>
                <div>
                  <label className="text-gray-600 text-xs font-bold uppercase tracking-wide block mb-1">
                    ID del pedido <span className="text-gray-400 font-normal normal-case">(opcional)</span>
                  </label>
                  <input
                    type="text"
                    value={backdateForm.customId}
                    onChange={e => setBackdateForm(f => ({ ...f, customId: e.target.value.toUpperCase() }))}
                    placeholder="#0906-01"
                    maxLength={10}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-gray-900 text-sm focus:outline-none focus:border-orange-400 font-mono"
                  />
                  <p className="text-[10px] text-gray-400 mt-1">Dejar vacío = auto</p>
                </div>
              </div>

              {/* ── Teléfono → autocompletar ──────────────── */}
              <div>
                <label className="text-gray-600 text-xs font-bold uppercase tracking-wide block mb-1">Teléfono</label>
                <div className="relative">
                  {/* Input no controlado: el ref evita re-renders del componente al tipear */}
                  <input type="tel" ref={backdatePhoneRef}
                    key={`bd-phone-${showBackdateModal}`}
                    defaultValue=""
                    placeholder="9XXXXXXXX"
                    onBlur={e => handleBackdatePhoneLookup(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-gray-900 text-sm focus:outline-none focus:border-orange-400 pr-8"
                  />
                  {backdateLookingUp && (
                    <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-gray-400">buscando…</span>
                  )}
                </div>
              </div>

              {/* ── Nombre ───────────────────────────────── */}
              <div>
                <label className="text-gray-600 text-xs font-bold uppercase tracking-wide block mb-1">Nombre</label>
                <input type="text" ref={backdateNameRef}
                  key={`bd-name-${showBackdateModal}`}
                  defaultValue=""
                  placeholder="Se autocompleta con el teléfono"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-gray-900 text-sm focus:outline-none focus:border-orange-400"
                />
              </div>

              {/* ── Entrega ───────────────────────────────── */}
              <div>
                <label className="text-gray-600 text-xs font-bold uppercase tracking-wide block mb-2">Entrega</label>
                <div className="grid grid-cols-3 gap-2">
                  {([
                    { value: 'centro',       label: 'Chancay Centro', sub: '',                    price: 'Gratis'  },
                    { value: 'alrededores',  label: 'Alrededores',    sub: 'Puerto · Peralvillo', price: 'S/ 5.00' },
                  ] as const).map(opt => (
                    <button type="button" key={opt.value}
                      onClick={() => setBackdateForm(f => ({ ...f, deliveryOption: opt.value }))}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-all text-left ${backdateForm.deliveryOption === opt.value ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-200 hover:border-orange-300'}`}>
                      <div>{opt.label}</div>
                      {opt.sub && <div className={`text-[10px] mt-0.5 ${backdateForm.deliveryOption === opt.value ? 'text-orange-100' : 'text-gray-400'}`}>{opt.sub}</div>}
                      <div className={`text-[10px] font-bold mt-0.5 ${backdateForm.deliveryOption === opt.value ? 'text-white' : 'text-green-600'}`}>{opt.price}</div>
                    </button>
                  ))}
                </div>

                {/* Dirección */}
                {backdateForm.deliveryOption !== 'recojo' && (
                  <div className="mt-2">
                    <input type="text" ref={backdateAddressRef}
                      key={`bd-addr-${backdateForm.deliveryOption}`}
                      defaultValue=""
                      placeholder="Dirección de entrega"
                      list="backdate-addr-list"
                      className="w-full px-3 py-2 border border-gray-200 rounded-lg text-gray-900 text-sm focus:outline-none focus:border-orange-400"
                    />
                    {backdateAddresses.length > 0 && (
                      <datalist id="backdate-addr-list">
                        {backdateAddresses.map((a, i) => <option key={i} value={a} />)}
                      </datalist>
                    )}
                    {backdateAddresses.length > 0 && (
                      <div className="mt-1 flex flex-wrap gap-1">
                        {backdateAddresses.map((a, i) => (
                          <button type="button" key={i} onClick={() => { if (backdateAddressRef.current) backdateAddressRef.current.value = a; }}
                            className="text-xs px-2 py-1 bg-orange-50 border border-orange-200 text-orange-700 rounded-full hover:bg-orange-100 transition-colors">
                            {a.length > 40 ? a.slice(0, 40) + '…' : a}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* ── Pago ─────────────────────────────────── */}
              <div>
                <label className="text-gray-600 text-xs font-bold uppercase tracking-wide block mb-2">Método de pago</label>
                <div className="grid grid-cols-2 gap-2">
                  {([
                    { value: 'contraentrega-efectivo-exacto', label: 'Efectivo exacto' },
                    { value: 'contraentrega-efectivo-cambio', label: 'Efectivo con cambio' },
                    { value: 'anticipado',                    label: 'Yape / Plin' },
                    { value: 'tarjeta-mp',                    label: 'Tarjeta / MP' },
                  ] as const).map(opt => (
                    <button type="button" key={opt.value}
                      onClick={() => setBackdateForm(f => ({ ...f, paymentMethod: opt.value }))}
                      className={`py-2 px-3 rounded-lg text-xs font-semibold border transition-all ${backdateForm.paymentMethod === opt.value ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-200 hover:border-orange-300'}`}>
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* ── Productos ────────────────────────────── */}
              <div>
                <label className="text-gray-600 text-xs font-bold uppercase tracking-wide block mb-2">Productos</label>
                <div className="space-y-3">
                  {backdateForm.items.map((item, idx) => (
                    <div key={idx} className="border border-gray-100 rounded-lg p-3 space-y-2 bg-gray-50/50">
                      {/* Producto + cantidad */}
                      <div className="flex gap-2 items-center">
                        <select value={item.productId}
                          onChange={e => {
                            const prod = BACKDATE_PRODUCTS.find(p => p.id === e.target.value);
                            setBackdateForm(f => {
                              const items = [...f.items];
                              const perUnit = BACKDATE_SALSAS_PER_UNIT[e.target.value] || 0;
                              items[idx] = { ...items[idx], productId: e.target.value, name: prod?.name || '', price: prod?.price || 0, salsas: Array(perUnit * items[idx].qty).fill(''), extras: [] };
                              return { ...f, items };
                            });
                          }}
                          className="flex-1 px-3 py-2 border border-gray-200 rounded-lg text-gray-900 text-sm focus:outline-none focus:border-orange-400 bg-white">
                          <option value="">— Elige producto —</option>
                          <optgroup label="Alitas">
                            {BACKDATE_PRODUCTS.filter(p => p.cat === 'fat').map(p => (
                              <option key={p.id} value={p.id}>{p.name} · S/{p.price.toFixed(2)}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Combos">
                            {BACKDATE_PRODUCTS.filter(p => p.cat === 'combo').map(p => (
                              <option key={p.id} value={p.id}>{p.name} · S/{p.price.toFixed(2)}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Tacos / Burgers">
                            {BACKDATE_PRODUCTS.filter(p => p.cat === 'taco' || p.cat === 'burger').map(p => (
                              <option key={p.id} value={p.id}>{p.name} · S/{p.price.toFixed(2)}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Ensaladas">
                            {BACKDATE_PRODUCTS.filter(p => p.cat === 'fit').map(p => (
                              <option key={p.id} value={p.id}>{p.name} · S/{p.price.toFixed(2)}</option>
                            ))}
                          </optgroup>
                          <optgroup label="Bebidas">
                            {BACKDATE_PRODUCTS.filter(p => p.cat === 'bebida').map(p => (
                              <option key={p.id} value={p.id}>{p.name} · S/{p.price.toFixed(2)}</option>
                            ))}
                          </optgroup>
                        </select>
                        <input type="number" min={1} value={item.qty}
                          onChange={e => setBackdateForm(f => {
                            const items = [...f.items];
                            const newQty = Math.max(1, parseInt(e.target.value) || 1);
                            const perUnit = BACKDATE_SALSAS_PER_UNIT[items[idx].productId] || 0;
                            const totalSlots = perUnit * newQty;
                            const curSalsas = items[idx].salsas || [];
                            const newSalsas = Array.from({ length: totalSlots }, (_, i) => curSalsas[i] || '');
                            items[idx] = { ...items[idx], qty: newQty, salsas: newSalsas };
                            return { ...f, items };
                          })}
                          className="w-14 px-2 py-2 border border-gray-200 rounded-lg text-gray-900 text-sm text-center focus:outline-none focus:border-orange-400 bg-white"
                        />
                        {backdateForm.items.length > 1 && (
                          <button type="button" onClick={() => setBackdateForm(f => ({ ...f, items: f.items.filter((_, i) => i !== idx) }))}
                            className="text-gray-300 hover:text-red-500 transition-colors text-xl leading-none font-bold">×</button>
                        )}
                      </div>

                      {/* Salsas / Sabores — por cantidad, según tipo de producto */}
                      {item.productId && BACKDATE_SALSA_IDS.includes(item.productId) && (() => {
                        const isTaco   = item.productId === 'taco-duo';
                        const isBurger = item.productId === 'burger-duo' || item.productId === 'burger-trio';
                        const flavorList = isTaco ? BACKDATE_TACO_FLAVORS : isBurger ? BACKDATE_BURGER_FLAVORS : salsas;
                        const perUnit   = BACKDATE_SALSAS_PER_UNIT[item.productId] || 1;
                        const totalSlots = perUnit * item.qty;
                        const headerLabel = isTaco ? 'Sabores de taco' : isBurger ? 'Sabores de burger' : (totalSlots > 1 ? `Salsas (${totalSlots})` : 'Salsa');
                        return (
                          <div>
                            <label className="text-gray-500 text-xs font-bold uppercase tracking-wide block mb-2">{headerLabel}</label>
                            <div className="space-y-3">
                              {Array.from({ length: totalSlots }, (_, slotIdx) => {
                                const unitNum = Math.floor(slotIdx / perUnit) + 1;
                                const slotNum = (slotIdx % perUnit) + 1;
                                const slotLabel = item.qty > 1
                                  ? `${isTaco ? 'Taco' : isBurger ? 'Burger' : 'Salsa'} ${slotNum} · Unidad ${unitNum}`
                                  : perUnit > 1
                                    ? `${isTaco ? 'Taco' : isBurger ? 'Burger' : 'Salsa'} ${slotNum}`
                                    : null;
                                const selectedId = (item.salsas || [])[slotIdx] || '';
                                return (
                                  <div key={slotIdx}>
                                    {slotLabel && <p className="text-gray-400 text-[11px] mb-1">{slotLabel}</p>}
                                    <div className="flex flex-wrap gap-1.5">
                                      {flavorList.map((f: { id: string; name: string }) => (
                                        <button type="button" key={f.id}
                                          onClick={() => setBackdateForm(form => {
                                            const items = [...form.items];
                                            const newSalsas = [...(items[idx].salsas || [])];
                                            while (newSalsas.length < totalSlots) newSalsas.push('');
                                            newSalsas[slotIdx] = newSalsas[slotIdx] === f.id ? '' : f.id;
                                            items[idx] = { ...items[idx], salsas: newSalsas };
                                            return { ...form, items };
                                          })}
                                          className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${selectedId === f.id ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-300 hover:border-orange-400 hover:text-orange-600'}`}>
                                          {f.name}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Combo — selección de salsa/sabor/ensalada por componente */}
                      {item.productId && COMBO_SLOT_CONFIG[item.productId] && (() => {
                        const slots = COMBO_SLOT_CONFIG[item.productId];
                        const perUnit = slots.length;
                        const hasEnsalada = COMBO_HAS_ENSALADA.includes(item.productId);
                        return (
                          <div className="space-y-3">
                            {Array.from({ length: item.qty }, (_, unitIdx) => (
                              <div key={unitIdx} className={item.qty > 1 ? 'border border-gray-100 rounded-lg p-2 space-y-2' : 'space-y-2'}>
                                {item.qty > 1 && (
                                  <p className="text-gray-400 text-[11px] font-bold uppercase tracking-wide">Unidad {unitIdx + 1}</p>
                                )}
                                {slots.map((slot, slotIdx) => {
                                  const absIdx = unitIdx * perUnit + slotIdx;
                                  const selectedId = (item.salsas || [])[absIdx] || '';
                                  const flavorList = slot.type === 'taco' ? BACKDATE_TACO_FLAVORS : slot.type === 'burger' ? BACKDATE_BURGER_FLAVORS : salsas;
                                  return (
                                    <div key={slotIdx}>
                                      <label className="text-gray-500 text-xs font-bold uppercase tracking-wide block mb-1.5">{slot.label}</label>
                                      <div className="flex flex-wrap gap-1.5">
                                        {flavorList.map((f: { id: string; name: string }) => (
                                          <button type="button" key={f.id}
                                            onClick={() => setBackdateForm(form => {
                                              const items = [...form.items];
                                              const totalSlots = perUnit * items[idx].qty;
                                              const newSalsas = [...(items[idx].salsas || [])];
                                              while (newSalsas.length < totalSlots) newSalsas.push('');
                                              newSalsas[absIdx] = newSalsas[absIdx] === f.id ? '' : f.id;
                                              items[idx] = { ...items[idx], salsas: newSalsas };
                                              return { ...form, items };
                                            })}
                                            className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${selectedId === f.id ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-300 hover:border-orange-400 hover:text-orange-600'}`}>
                                            {f.name}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })}
                                {hasEnsalada && (
                                  <div>
                                    <label className="text-gray-500 text-xs font-bold uppercase tracking-wide block mb-1.5">Ensalada FIT — Tipo</label>
                                    <div className="flex flex-wrap gap-1.5">
                                      {BACKDATE_ENSALADA_OPTIONS.map(op => {
                                        const key = `ensalada-${unitIdx}:${op.id}`;
                                        const isSelected = (item.extras || []).includes(key);
                                        return (
                                          <button type="button" key={op.id}
                                            onClick={() => setBackdateForm(form => {
                                              const items = [...form.items];
                                              const cur = items[idx].extras || [];
                                              const without = cur.filter(x => !x.startsWith(`ensalada-${unitIdx}:`));
                                              items[idx] = { ...items[idx], extras: isSelected ? without : [...without, key] };
                                              return { ...form, items };
                                            })}
                                            className={`px-2.5 py-1 rounded-full text-xs font-semibold border transition-all ${isSelected ? 'bg-green-500 text-white border-green-500' : 'bg-white text-gray-600 border-gray-300 hover:border-green-400 hover:text-green-600'}`}>
                                            {op.name}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            ))}
                          </div>
                        );
                      })()}

                      {/* Acompañamiento — solo Dúo de Tacos */}
                      {item.productId === 'taco-duo' && (
                        <div>
                          <label className="text-gray-500 text-xs font-bold uppercase tracking-wide block mb-1.5">Acompañamiento</label>
                          <div className="flex gap-2">
                            {[{ id: 'nachos', name: 'Nachos 🌽' }, { id: 'papas-fritas', name: 'Papas fritas 🍟' }].map(opt => (
                              <button type="button" key={opt.id}
                                onClick={() => setBackdateForm(f => {
                                  const items = [...f.items];
                                  const cur = items[idx].extras || [];
                                  // radio: deseleccionar el otro y toggle el seleccionado
                                  const other = opt.id === 'nachos' ? 'papas-fritas' : 'nachos';
                                  const without = cur.filter(x => x !== opt.id && x !== other);
                                  items[idx] = { ...items[idx], extras: cur.includes(opt.id) ? without : [...without, opt.id] };
                                  return { ...f, items };
                                })}
                                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${(item.extras || []).includes(opt.id) ? 'bg-orange-500 text-white border-orange-500' : 'bg-white text-gray-600 border-gray-300 hover:border-orange-400 hover:text-orange-600'}`}>
                                {opt.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Extras — solo para productos que los llevan */}
                      {item.productId && BACKDATE_EXTRAS_IDS.includes(item.productId) && (
                        <div>
                          <label className="text-gray-500 text-xs font-bold uppercase tracking-wide block mb-1.5">Extras</label>
                          <div className="flex flex-col gap-1.5">
                            {/* Extra papas */}
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input type="checkbox"
                                checked={(item.extras || []).includes('extra-papas')}
                                onChange={e => setBackdateForm(f => {
                                  const items = [...f.items];
                                  const extras = items[idx].extras || [];
                                  items[idx] = { ...items[idx], extras: e.target.checked ? [...extras, 'extra-papas'] : extras.filter(x => x !== 'extra-papas') };
                                  return { ...f, items };
                                })}
                                className="w-4 h-4 accent-orange-500"
                              />
                              <span className="text-sm text-gray-700">Extra papas</span>
                              <span className="text-xs text-orange-600 font-bold ml-auto">+S/5.00</span>
                            </label>
                            {/* Extra salsa */}
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input type="checkbox"
                                checked={(item.extras || []).includes('extra-salsa')}
                                onChange={e => setBackdateForm(f => {
                                  const items = [...f.items];
                                  const extras = items[idx].extras || [];
                                  items[idx] = { ...items[idx], extras: e.target.checked ? [...extras, 'extra-salsa'] : extras.filter(x => x !== 'extra-salsa') };
                                  return { ...f, items };
                                })}
                                className="w-4 h-4 accent-orange-500"
                              />
                              <span className="text-sm text-gray-700">Extra salsa</span>
                              <span className="text-xs text-orange-600 font-bold ml-auto">+S/3.00</span>
                            </label>
                            {/* Extra aderezo */}
                            <label className="flex items-center gap-2 cursor-pointer">
                              <input type="checkbox"
                                checked={(item.extras || []).includes('extra-aderezo')}
                                onChange={e => setBackdateForm(f => {
                                  const items = [...f.items];
                                  const extras = items[idx].extras || [];
                                  items[idx] = { ...items[idx], extras: e.target.checked ? [...extras, 'extra-aderezo'] : extras.filter(x => x !== 'extra-aderezo') };
                                  return { ...f, items };
                                })}
                                className="w-4 h-4 accent-orange-500"
                              />
                              <span className="text-sm text-gray-700">Extra aderezo</span>
                              <span className="text-xs text-orange-600 font-bold ml-auto">+S/3.00</span>
                            </label>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                <button type="button" onClick={() => setBackdateForm(f => ({ ...f, items: [...f.items, { productId: '', name: '', price: 0, qty: 1, salsas: [], extras: [] }] }))}
                  className="mt-2 text-orange-500 text-sm font-semibold hover:text-orange-600 transition-colors">
                  + Agregar producto
                </button>
              </div>

              {/* ── Resumen total ─────────────────────────── */}
              {backdateForm.items.some(i => i.productId) && (
                <div className="bg-gray-50 rounded-lg px-4 py-3 space-y-1">
                  <div className="flex justify-between text-sm text-gray-500">
                    <span>Subtotal</span><span>S/{backdateSubtotal.toFixed(2)}</span>
                  </div>
                  {backdateDeliveryCost > 0 && (
                    <div className="flex justify-between text-sm text-gray-500">
                      <span>Delivery</span><span>S/{backdateDeliveryCost.toFixed(2)}</span>
                    </div>
                  )}
                  <div className="flex justify-between font-black text-gray-900 text-base pt-1 border-t border-gray-200">
                    <span>Total</span><span>S/{(backdateSubtotal + backdateDeliveryCost).toFixed(2)}</span>
                  </div>
                </div>
              )}

              {/* ── Acciones ─────────────────────────────── */}
              <div className="flex gap-3 pt-1">
                <button type="button" onClick={handleBackdateSubmit} disabled={backdateSubmitting}
                  className="flex-1 py-3 bg-orange-500 text-white rounded-lg font-bold hover:bg-orange-600 disabled:bg-gray-200 disabled:text-gray-400 transition-all">
                  {backdateSubmitting ? 'Guardando…' : 'Crear pedido'}
                </button>
                <button type="button" onClick={() => setShowBackdateModal(false)}
                  className="px-5 py-3 bg-gray-100 text-gray-700 rounded-lg font-bold hover:bg-gray-200 transition-all">
                  Cancelar
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* Orders List */}
      <section className="px-6 pb-12">
        {loading ? (
          <div className="text-center py-12">
            <p className="text-2xl text-gray-600">Cargando pedidos...</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="text-center py-12 bg-white rounded-xl border border-gray-200 shadow-sm">
            <div className="text-5xl mb-3">📭</div>
            <p className="text-xl font-bold text-gray-400">Sin pedidos</p>
            <p className="text-sm text-gray-300 mt-1">
              {filter !== "all" ? `No hay pedidos con estado "${filter}" en este momento` : "No hay pedidos para hoy todavía"}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredOrders.map((order) => {
              const isOvertime = overtimeOrderIds.has(order.id) && order.status !== 'delivered' && order.status !== 'cancelled';
              const cardRing = isOvertime
                ? 'ring-2 ring-red-300 shadow-xl shadow-red-100 overtime-pulse'
                : order.status === 'pending'                ? 'ring-1 ring-amber-200 shadow-md shadow-amber-50'
                : order.status === 'pendiente-verificacion' ? 'ring-1 ring-purple-200 shadow-md shadow-purple-50'
                : order.status === 'confirmed'              ? 'ring-1 ring-sky-200 shadow-md shadow-sky-50'
                : order.status === 'en-camino'              ? 'ring-2 ring-blue-300 shadow-lg shadow-blue-100'
                : order.status === 'delivered'              ? 'ring-1 ring-gray-200 shadow-sm opacity-60'
                : order.status === 'programado'             ? 'ring-1 ring-indigo-200 shadow-md shadow-indigo-50'
                : 'ring-1 ring-gray-200 shadow-sm opacity-50';
              const stripeColor = isOvertime ? 'bg-red-500'
                : order.status === 'pending'                ? 'bg-amber-400'
                : order.status === 'pendiente-verificacion' ? 'bg-purple-400'
                : order.status === 'confirmed'              ? 'bg-sky-400'
                : order.status === 'en-camino'              ? 'bg-blue-500'
                : order.status === 'delivered'              ? 'bg-emerald-400'
                : order.status === 'programado'             ? 'bg-indigo-400'
                : 'bg-gray-300';
              const DRINK_IDS = new Set(['agua-mineral','coca-cola','inka-cola','sprite','fanta']);
              const SIDE_IDS  = new Set(['papas-fritas','nachos','chifles']);
              const tacoNames: Record<string,string> = {'santo-crujiente':'Crunch Supreme','tex-dilema':'Tex Supreme','santo-bacon':'Bacon Deluxe'};
              const burgerNames: Record<string,string> = {'santo-smash':'Santo Smash','bacon-pecado':'Bacon Pecado','chicken-grill':'Chicken Grill','dilema-veggie':'Dilema Veggie','marina-crunch':'Marina Crunch','tentacion-tropical':'Tentación Tropical'};
              const allItems: any[] = (order as any).completedOrders || [];
              // Calcular total correcto respetando precios de combo
              const effectiveTotal = (() => {
                if (!allItems.length) return order.totalPrice || 0;
                const hasCombo = allItems.some((it: any) => it.comboGroupId);
                if (!hasCombo) return order.totalPrice || 0;
                const seen = new Set<string>();
                const sub = allItems.reduce((s: number, it: any) => {
                  if (it.comboGroupId) {
                    if (seen.has(it.comboGroupId)) return s;
                    seen.add(it.comboGroupId);
                    return s + (it.comboPrice || 0);
                  }
                  return s + (it.finalPrice ?? it.originalPrice ?? 0) * (it.quantity || 1);
                }, 0);
                return sub + ((order as any).deliveryCost || 0);
              })();
              const CAT: Record<string,{dot:string;bg:string;text:string;label:string}> = {
                fat:    {dot:'bg-orange-400', bg:'bg-orange-50',  text:'text-orange-700', label:'FAT'},
                fit:    {dot:'bg-green-400',  bg:'bg-green-50',   text:'text-green-700',  label:'FIT'},
                taco:   {dot:'bg-yellow-400', bg:'bg-yellow-50',  text:'text-yellow-700', label:'TACO'},
                burger: {dot:'bg-pink-400',   bg:'bg-pink-50',    text:'text-pink-700',   label:'BURGER'},
                bebida: {dot:'bg-blue-400',   bg:'bg-blue-50',    text:'text-blue-700',   label:'BEBIDA'},
              };
              return (
              <div
                key={order.id}
                className={`bg-white rounded-2xl overflow-hidden flex flex-col transition-all duration-200 ${cardRing}`}
              >
                {/* Franja */}
                <div className={`h-1 w-full flex-shrink-0 ${stripeColor}`} />

                {/* Cabecera compacta */}
                <div className="px-4 pt-2.5 pb-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0 flex-1">
                      <span className="font-mono text-sm font-black text-gray-900 tracking-tight">{order.id}</span>
                      <span className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider ${statusColors[order.status]}`}>{statusLabels[order.status]}</span>
                      {isOvertime && <span className="text-[9px] font-black text-red-500 uppercase animate-pulse">⚠ TARDE</span>}
                      {(order as any).adminCreatedAt && <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-purple-100 text-purple-600">⏰ RETRO</span>}
                    </div>
                    <button
                      onClick={async () => {
                        if (!confirm(`¿Eliminar pedido ${order.id}?`)) return;
                        await authFetch(`/api/orders?id=${order.id}`, { method: 'DELETE' });
                        setOrders(prev => prev.filter(o => o.id !== order.id));
                      }}
                      className="w-6 h-6 flex-shrink-0 flex items-center justify-center rounded-full text-gray-300 hover:text-red-400 hover:bg-red-50 transition-all text-xs"
                    >✕</button>
                  </div>
                  <div className="flex items-center justify-between mt-0.5 gap-2">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-sm font-black text-gray-900 truncate">{order.name}</span>
                      <span className="text-[11px] text-gray-400 font-mono flex-shrink-0">{order.phone}</span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <span className="text-[10px] text-gray-400 tabular-nums">
                        {(order as any).adminCreatedAt
                          ? new Date(order.createdAt).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', timeZone: 'America/Lima' })
                          : new Date(order.createdAt).toLocaleString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      <span className="text-gray-200">·</span>
                      <TimeCounter createdAt={(order as any).adminCreatedAt ?? order.createdAt} orderId={order.id} status={order.status} audioCtx={audioContext} onOvertime={() => setOvertimeOrderIds(prev => new Set(prev).add(order.id))} />
                    </div>
                  </div>
                  {(order as any).scheduledTime && (
                    <div className="mt-1.5 inline-flex items-center gap-1.5 bg-indigo-50 border border-indigo-200 rounded-lg px-2.5 py-1">
                      <span className="text-indigo-500 text-xs">🗓</span>
                      <span className="text-xs font-bold text-indigo-700">
                        {(() => {
                          const [hh, mm] = ((order as any).scheduledTime as string).split(':');
                          const h = parseInt(hh);
                          const schedDate = (order as any).scheduledDate as string | undefined;
                          let day = 'Hoy';
                          if (schedDate) {
                            const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Lima' }));
                            const todayStr = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-${String(now.getDate()).padStart(2,'0')}`;
                            if (schedDate !== todayStr) {
                              const d = new Date(schedDate + 'T12:00:00');
                              const days = ['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
                              day = `${days[d.getDay()]} ${d.getDate()}/${d.getMonth()+1}`;
                            }
                          }
                          return `${day} ${h > 12 ? h-12 : h}:${mm} ${h >= 12 ? 'PM' : 'AM'}`;
                        })()}
                      </span>
                    </div>
                  )}
                </div>

                {/* Productos */}
                <div className="mx-4 mb-0">
                  <div className="h-px bg-gray-100" />
                  <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest pt-2 pb-1">Productos</p>
                </div>
                <div className="px-4 pb-2.5 flex-1 space-y-0.5">
                  {allItems.length > 0 ? (() => {
                    const seen = new Set<string>();
                    const lines: React.ReactNode[] = [];
                    allItems.forEach((item: any, idx: number) => {
                      if (item.comboGroupId) {
                        if (seen.has(item.comboGroupId)) return;
                        seen.add(item.comboGroupId);
                        const grp = allItems.filter((i: any) => i.comboGroupId === item.comboGroupId);
                        const isComboPlaycer = item.comboName === 'Combo Placer';
                        const isChiguan = !isComboPlaycer && grp.some((gi: any) => gi.productId === 'chiguan-alitas');
                        if (isComboPlaycer) {
                          // ── Combo Placer: alitas + trío mini burgers ──
                          const qCombo = String(grp[0]?.quantity || 1).padStart(2, '0');
                          lines.push(<p key={`cp-${item.comboGroupId}`} className="text-sm text-gray-900"><span className="font-bold">{qCombo} Combo Placer</span></p>);
                          const alGi = grp.find((gi: any) => gi.productId === 'pequeno-dilema');
                          if (alGi) {
                            const sIds: string[] = alGi.salsas || [];
                            const sName = sIds.map((s: string) => salsas.find((x: any) => x.id === s)?.name || s).join(' y ');
                            lines.push(<p key={`cp-alitas-${item.comboGroupId}`} className="text-sm text-gray-800 pl-3"><span className="font-bold">8 alitas 🍗 + papas</span>{sName && <span className="font-normal text-gray-600"> · Salsa: {sName}</span>}</p>);
                          }
                          const bgGi = grp.find((gi: any) => gi.productId === 'burger-trio');
                          if (bgGi) {
                            const flavors: string[] = bgGi.salsas || [];
                            const sc: Record<string,number> = {};
                            flavors.forEach(f => { sc[f] = (sc[f] || 0) + 1; });
                            const fStr = [...new Set(flavors)].map(f => sc[f] > 1 ? `${sc[f]} ${f}` : `1 ${f}`).join(' + ');
                            lines.push(<p key={`cp-burgers-${item.comboGroupId}`} className="text-sm text-gray-800 pl-3"><span className="font-bold">Trío mini burgers 🍔</span><span className="font-normal text-gray-600"> · {fStr}</span></p>);
                          }
                        } else if (isChiguan) {
                          // ── Combo Chihuán: título estilo producto ──
                          const qCombo = String(grp[0]?.quantity || 1).padStart(2, '0');
                          lines.push(<p key={`ch-${item.comboGroupId}`} className="text-sm text-gray-900"><span className="font-bold">{qCombo} {item.comboName || 'Combo Chihuán'}</span></p>);
                          // ── 4 alitas con salsa ──
                          const alGi = grp.find((gi: any) => gi.productId === 'chiguan-alitas');
                          if (alGi) {
                            const sIds: string[] = alGi.salsas || [];
                            const sName = sIds.map((s: string) => salsas.find((x: any) => x.id === s)?.name || s).join(' y ');
                            lines.push(<p key={`cc-alitas-${item.comboGroupId}`} className="text-sm text-gray-800 pl-3"><span className="font-bold">4 alitas 🍗</span>{sName && <span className="font-normal text-gray-600"> × {sName}</span>}</p>);
                          }
                          // ── Taco Crunch Supreme + nachos ──
                          const tacoGi = grp.find((gi: any) => gi.productId === 'taco-duo');
                          if (tacoGi) {
                            const sIds: string[] = tacoGi.salsas || [];
                            const tName = sIds.length > 0 ? sIds.map((s: string) => tacoNames[s] || s).join(' y ') : 'Crunch Supreme';
                            const hasNachos = (tacoGi.complementIds || []).includes('nachos');
                            lines.push(<p key={`cc-taco-${item.comboGroupId}`} className="text-sm text-gray-700 pl-3">{'1 taco ' + tName + (hasNachos ? ' + nachos' : '')}</p>);
                          }
                        } else {
                        lines.push(
                          <p key={`ch-${item.comboGroupId}`} className="text-[11px] font-bold text-gray-500 uppercase tracking-wide mt-1">
                            {item.comboName || 'Combo'}
                          </p>
                        );
                        grp.forEach((gi: any, gi_i: number) => {
                          const salsas_ = gi.salsas || [];
                          const comps: string[] = gi.complementIds || [];
                          const drinks = comps.filter((c: string) => DRINK_IDS.has(c));
                          const sides = comps.filter((c: string) => SIDE_IDS.has(c));
                          const extras = comps.filter((c: string) => !DRINK_IDS.has(c) && !SIDE_IDS.has(c));
                          const isTaco = gi.productId === 'taco-duo';
                          const isBurger = gi.productId === 'burger-duo' || gi.productId === 'burger-trio';
                          const sc: Record<string,number> = {};
                          salsas_.forEach((sId: string) => { sc[sId] = (sc[sId] || 0) + 1; });
                          const varNames = [...new Set<string>(salsas_)].map((sId: string) => {
                            const name = isTaco ? (tacoNames[sId] || sId) : isBurger ? (salsas.find((s: any) => s.id === sId)?.name || sId) : (salsas.find((s: any) => s.id === sId)?.name || sId);
                            return sc[sId] > 1 ? `${name} ×${sc[sId]}` : name;
                          });
                          const varStr = varNames.length === 0 ? '' : isTaco ? ` ${varNames.join(' y ')}` : ` x ${varNames.join(' y ')}`;
                          const q = String(gi.quantity || 1).padStart(2, '0');
                          const ciIcon = gi.productId === 'burger-duo' || gi.productId === 'burger-trio' ? '🍔' : gi.category === 'fat' ? '🍗' : gi.category === 'fit' ? '🥗' : gi.category === 'taco' ? '🌮' : '';
                          const giDisplayName = gi.name ?? gi.productId;
                          lines.push(<p key={`ci-${item.comboGroupId}-${gi_i}`} className="text-sm text-gray-800 pl-3"><span className="font-bold">{q} {giDisplayName}{ciIcon ? ` ${ciIcon}` : ''}</span>{varStr && <span className="font-normal text-gray-600">{varStr}</span>}</p>);
                          drinks.forEach((c: string, i: number) => {
                            lines.push(<p key={`cd-${item.comboGroupId}-${gi_i}-d${i}`} className="text-sm text-gray-700 pl-3">{q} {availableComplements[c]?.name || c}</p>);
                          });
                          sides.forEach((c: string, i: number) => {
                            lines.push(<p key={`cs-${item.comboGroupId}-${gi_i}-s${i}`} className="text-sm text-gray-700 pl-3">{q} {availableComplements[c]?.name || c}</p>);
                          });
                          if (extras.length > 0) {
                            const counts: Record<string, number> = {};
                            extras.forEach((c: string) => { counts[c] = (counts[c] || 0) + 1; });
                            Object.entries(counts).forEach(([cId, n], i) => {
                              const label = cId.startsWith('burger-salsa-') ? `Salsa: ${availableComplements[cId]?.name || cId}` : `+ ${n > 1 ? `${n}× ` : ''}${availableComplements[cId]?.name || cId}`;
                              lines.push(<p key={`ce-${item.comboGroupId}-${gi_i}-e${i}`} className="text-xs text-gray-500 pl-3">{label}</p>);
                            });
                          }
                        });
                        } // end isChiguan else
                      } else {
                        const q = String(item.quantity || 1).padStart(2, '0');
                        const salsas_: string[] = item.salsas || [];
                        const comps: string[] = item.complementIds || [];
                        const drinks = comps.filter((c: string) => DRINK_IDS.has(c));
                        const sides = comps.filter((c: string) => SIDE_IDS.has(c));
                        const extras = comps.filter((c: string) => !DRINK_IDS.has(c) && !SIDE_IDS.has(c));
                        const isTaco = item.productId === 'taco-duo';
                        const isBurger = item.productId === 'burger-duo' || item.productId === 'burger-trio';
                        const sc: Record<string,number> = {};
                        salsas_.forEach((sId: string) => { sc[sId] = (sc[sId] || 0) + 1; });
                        const varNames = [...new Set<string>(salsas_)].map((sId: string) => {
                          const name = isTaco ? (tacoNames[sId] || sId) : isBurger ? (salsas.find((s: any) => s.id === sId)?.name || sId) : (salsas.find((s: any) => s.id === sId)?.name || sId);
                          return sc[sId] > 1 ? `${name} ×${sc[sId]}` : name;
                        });
                        const varStr = varNames.length === 0 ? '' : isTaco ? ` ${varNames.join(' y ')}` : ` x ${varNames.join(' y ')}`;
                        const itemIcon = isBurger ? '🍔' : item.category === 'fat' ? '🍗' : item.category === 'fit' ? '🥗' : isTaco ? '🌮' : '';
                        lines.push(<p key={`i-${idx}`} className="text-sm text-gray-900"><span className="font-bold">{q} {item.name}{itemIcon ? ` ${itemIcon}` : ''}</span>{varStr && <span className="font-normal text-gray-600">{varStr}</span>}</p>);
                        drinks.forEach((c: string, i: number) => {
                          lines.push(<p key={`d-${idx}-${i}`} className="text-sm text-gray-700">{q} {availableComplements[c]?.name || c}</p>);
                        });
                        sides.forEach((c: string, i: number) => {
                          lines.push(<p key={`s-${idx}-${i}`} className="text-sm text-gray-700">{q} {availableComplements[c]?.name || c}</p>);
                        });
                        if (extras.length > 0) {
                          const counts: Record<string, number> = {};
                          extras.forEach((c: string) => { counts[c] = (counts[c] || 0) + 1; });
                          Object.entries(counts).forEach(([cId, n], i) => {
                            const label = cId.startsWith('burger-salsa-') ? `Salsa: ${availableComplements[cId]?.name || cId}` : `+ ${n > 1 ? `${n}× ` : ''}${availableComplements[cId]?.name || cId}`;
                            lines.push(<p key={`e-${idx}-${i}`} className="text-xs text-gray-500">{label}</p>);
                          });
                        }
                      }
                    });
                    return lines;
                  })() : order.cart && Array.isArray(order.cart) && order.cart.length > 0 ? (
                    order.cart.map((item: any, idx: number) => (
                      <p key={idx} className="text-sm font-semibold text-gray-900">
                        {String(item.quantity || 1).padStart(2, '0')} {item.product?.name || item.name}
                      </p>
                    ))
                  ) : <p className="text-xs text-gray-400 italic">Sin productos</p>}
                </div>

                {/* Nota */}
                {order.notes && (
                  <div className="mx-4 mb-2 flex items-start gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    <span className="text-amber-500 text-sm flex-shrink-0 mt-0.5">⚠️</span>
                    <p className="text-xs font-semibold text-amber-800 leading-snug">{order.notes}</p>
                  </div>
                )}

                {/* Dirección */}
                <div className="mx-4 mb-2 space-y-0.5">
                  {order.address && order.address !== 'Recojo en tienda' && (
                    <p className="text-xs text-gray-500">{order.address}</p>
                  )}
                  {(order as any).deliveryCustomLocation && (
                    <p className="text-xs text-gray-400 italic">{(order as any).deliveryCustomLocation}</p>
                  )}
                  {(order as any).deliveryCost > 0 && (
                    <p className="text-xs text-gray-400">Delivery +S/{((order as any).deliveryCost || 0).toFixed(2)}</p>
                  )}
                </div>

                {/* ── TOTAL + PAGO ── */}
                <div className="mx-4 mb-3">
                  <div className="h-px bg-gray-100 mb-2" />
                  <div className="flex items-end justify-between gap-2">
                    <div>
                      <p className="text-[9px] font-black text-gray-400 uppercase tracking-widest mb-0.5">
                        Total{(order as any).deliveryCost > 0 ? ' · incl. delivery' : ''}
                      </p>
                      <p className="text-2xl font-black text-gray-900 tabular-nums leading-none">
                        S/{effectiveTotal.toFixed(2)}
                      </p>
                      {(order as any).couponDiscount > 0 && (
                        <p className="text-[9px] text-purple-500 font-semibold mt-0.5">cupón -{(order as any).couponDiscount}%</p>
                      )}
                      {(() => {
                        const items = (order as any).completedOrders;
                        if (!items) return null;
                        const seen2 = new Set<string>(); let s = 0;
                        items.forEach((it: any) => { if (it.comboGroupId && !seen2.has(it.comboGroupId)) { seen2.add(it.comboGroupId); s += (it.comboOriginalTotal || 0) - (it.comboPrice || 0); } });
                        return s > 0 ? <p className="text-[9px] text-amber-500 font-semibold mt-0.5">🔥 ahorro S/{s.toFixed(2)}</p> : null;
                      })()}
                    </div>
                    {/* ── PAGO ── */}
                    {(() => {
                      const pm = order.paymentMethod;
                      const isYapeAnticipado = pm === 'anticipado' || pm === 'yape' || pm === 'plin';
                      const isYapeEntrega    = pm === 'contraentrega-yape-plin';
                      const hasProof         = !!order.paymentProofPath;
                      const openVoucher = () => {
                        setSelectedVoucherPath(order.paymentProofPath || '');
                        setSelectedVoucherOrder(order);
                        setShowVoucherModal(true);
                      };

                      // Solo anticipado = pago adelantado → puede tener comprobante
                      if (isYapeAnticipado) {
                        return (
                          <div className="flex flex-col gap-1 min-w-[88px]">
                            <div className="rounded-xl px-3 py-2 text-center text-xs font-black bg-emerald-100 text-emerald-700 border border-emerald-200">
                              <p className="text-[10px]">✓ PAGADO</p>
                              <p className="text-[9px] font-medium opacity-70">Yape / Plin</p>
                            </div>
                            {hasProof ? (
                              <button
                                onClick={openVoucher}
                                className="rounded-xl px-2 py-1.5 text-center text-[10px] font-black bg-orange-50 text-[#F58424] border border-orange-200 hover:bg-orange-100 transition-all flex items-center justify-center gap-1"
                              >
                                🧾 Ver comprobante
                              </button>
                            ) : (
                              <div className="rounded-xl px-2 py-1.5 text-center text-[9px] font-bold bg-amber-50 text-amber-600 border border-amber-300">
                                ⚠ Sin comprobante
                              </div>
                            )}
                          </div>
                        );
                      }

                      // Yape/Plin al recibir
                      if (isYapeEntrega) {
                        return (
                          <div className="rounded-xl px-3 py-2 text-center text-xs font-black bg-amber-100 text-amber-700 border border-amber-200 min-w-[80px]">
                            <p>YAPE</p><p className="text-[9px] font-medium opacity-70">al recibir</p>
                          </div>
                        );
                      }

                      // Otros métodos de pago
                      return (
                        <div className={`rounded-xl px-3 py-2 text-center text-xs font-black min-w-[80px] ${
                          pm === 'tarjeta-mp'                    ? 'bg-blue-100    text-blue-700    border border-blue-200'   :
                          pm === 'contraentrega-efectivo-exacto' ? 'bg-orange-100  text-orange-700  border border-orange-200' :
                          pm === 'contraentrega-efectivo-cambio' ? 'bg-orange-100  text-orange-700  border border-orange-200' :
                          'bg-gray-100 text-gray-600 border border-gray-200'
                        }`}>
                          {pm === 'tarjeta-mp' ? (
                            <><p className="text-[10px]">✓ PAGADO</p><p className="text-[9px] font-medium opacity-70">Mercado Pago</p></>
                          ) : pm === 'contraentrega-efectivo-exacto' ? (
                            <><p>EFECTIVO</p><p className="text-[9px] font-medium opacity-70">exacto</p></>
                          ) : pm === 'contraentrega-efectivo-cambio' ? (
                            <><p>EFECTIVO</p>
                              {(order as any).cantoCancelo && (
                                <p className="text-[9px] font-medium opacity-70">
                                  vuelto S/{(parseFloat((order as any).cantoCancelo) - effectiveTotal).toFixed(2)}
                                </p>
                              )}
                            </>
                          ) : pm === 'efectivo' ? (
                            <p>EFECTIVO</p>
                          ) : <p className="text-[10px]">{pm}</p>}
                          {hasProof && (
                            <button
                              onClick={openVoucher}
                              className="mt-1 text-[9px] underline opacity-60 block w-full"
                            >ver comprobante</button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>

                {/* ── BOTÓN DE ACCIÓN ── */}
                {order.status === 'pending' && (
                  <div className="flex mt-auto">
                    <button onClick={() => updateOrderStatus(order.id, 'confirmed')} className="flex-1 bg-amber-500 hover:bg-amber-600 text-white py-3 text-sm font-black uppercase tracking-wide transition-all rounded-bl-2xl">
                      ✓ Confirmar pedido
                    </button>
                    <button onClick={() => updateOrderStatus(order.id, 'cancelled')} className="px-4 bg-amber-600 hover:bg-red-600 text-white/70 hover:text-white border-l border-amber-700 text-sm font-bold transition-all rounded-br-2xl">✕</button>
                  </div>
                )}
                {order.status === 'pendiente-verificacion' && (
                  <div className="flex mt-auto">
                    <button onClick={() => updateOrderStatus(order.id, 'confirmed')} className="flex-1 bg-[#F58424] hover:bg-orange-600 text-white py-3 text-sm font-black uppercase tracking-wide transition-all rounded-bl-2xl">
                      ✓ Verificar y confirmar
                    </button>
                    <button onClick={() => updateOrderStatus(order.id, 'cancelled')} className="px-4 bg-orange-700 hover:bg-red-600 text-white/70 hover:text-white border-l border-orange-800 text-sm font-bold transition-all rounded-br-2xl">✕</button>
                  </div>
                )}
                {order.status === 'programado' && (
                  <div className="flex mt-auto">
                    <button onClick={() => updateOrderStatus(order.id, 'confirmed')} className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white py-3 text-sm font-black uppercase tracking-wide transition-all rounded-bl-2xl">
                      ✓ Aceptar programado
                    </button>
                    <button onClick={() => updateOrderStatus(order.id, 'cancelled')} className="px-4 bg-indigo-700 hover:bg-red-600 text-white/70 hover:text-white border-l border-indigo-800 text-sm font-bold transition-all rounded-br-2xl">✕</button>
                  </div>
                )}
                {order.status === 'confirmed' && (
                  <div className="flex mt-auto">
                    <button onClick={() => updateOrderStatus(order.id, 'en-camino')} className="flex-1 bg-sky-500 hover:bg-sky-600 text-white py-3 text-sm font-black uppercase tracking-wide transition-all rounded-bl-2xl">
                      🛵 Enviar en camino
                    </button>
                    <button onClick={() => updateOrderStatus(order.id, 'cancelled')} className="px-4 bg-sky-600 hover:bg-red-600 text-white/70 hover:text-white border-l border-sky-700 text-sm font-bold transition-all rounded-br-2xl">✕</button>
                  </div>
                )}
                {order.status === 'en-camino' && (
                  <div className="flex mt-auto">
                    <button onClick={() => updateOrderStatus(order.id, 'delivered')} className="flex-1 bg-emerald-500 hover:bg-emerald-600 text-white py-3 text-sm font-black uppercase tracking-wide transition-all rounded-bl-2xl">
                      ✓ Marcar entregado
                    </button>
                    <button onClick={() => updateOrderStatus(order.id, 'cancelled')} className="px-4 bg-emerald-600 hover:bg-red-600 text-white/70 hover:text-white border-l border-emerald-700 text-sm font-bold transition-all rounded-br-2xl">✕</button>
                  </div>
                )}
                {order.status === 'delivered' && (
                  <div className="flex mt-auto">
                    <div className="flex-1 bg-emerald-50 text-emerald-600 py-2.5 text-xs font-black text-center uppercase tracking-wide rounded-bl-2xl">✓ Entregado</div>
                    <button onClick={async () => { if (!confirm('¿Eliminar?')) return; await authFetch(`/api/orders?id=${order.id}`, { method: 'DELETE' }); setOrders(prev => prev.filter(o => o.id !== order.id)); }}
                      className="px-4 bg-gray-50 hover:bg-red-50 text-gray-400 hover:text-red-400 border-l border-gray-100 text-xs transition-all rounded-br-2xl">🗑</button>
                  </div>
                )}
                {order.status === 'cancelled' && (
                  <div className="flex mt-auto">
                    <div className="flex-1 bg-red-50 text-red-400 py-2.5 text-xs font-black text-center uppercase tracking-wide rounded-bl-2xl">✕ Cancelado</div>
                    <button onClick={async () => { if (!confirm('¿Eliminar?')) return; await authFetch(`/api/orders?id=${order.id}`, { method: 'DELETE' }); setOrders(prev => prev.filter(o => o.id !== order.id)); }}
                      className="px-4 bg-gray-50 hover:bg-red-50 text-gray-400 hover:text-red-400 border-l border-gray-100 text-xs transition-all rounded-br-2xl">🗑</button>
                  </div>
                )}
              </div>
              );
            })}
          </div>
        )}
      </section>
        </>
      ) : activeTab === "customers" ? (
        /* Customers Tab */
        <>
          {/* Banner alertas cumpleaños */}
          {(() => {
            const todayList = birthdayAlerts?.today || [];
            const tomorrowList = birthdayAlerts?.tomorrow || [];
            if (!birthdayAlertsLoading && todayList.length === 0 && tomorrowList.length === 0) return null;
            return (
              <div className="px-6 pt-5 space-y-3">
                {birthdayAlertsLoading && (
                  <div className="bg-pink-50 border border-pink-100 rounded-xl px-4 py-3 flex items-center gap-2">
                    <span className="text-pink-400 animate-pulse">🎂</span>
                    <span className="text-xs text-pink-500 font-medium">Verificando cumpleaños...</span>
                  </div>
                )}
                {todayList.length > 0 && (
                  <div className="bg-gradient-to-r from-pink-50 to-rose-50 border border-pink-200 rounded-2xl px-5 py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xl">🎂</span>
                          <span className="text-sm font-black text-rose-700">
                            {todayList.length === 1 ? `${todayList[0].name} cumple años HOY` : `${todayList.length} clientes cumplen años HOY`}
                          </span>
                          <span className="bg-rose-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full animate-pulse">HOY</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {todayList.map((c: any) => {
                            const waMsg = (birthdayAlerts?.settings?.waTemplate || 'Hola {{nombre}}! Feliz cumpleanos desde Santo Dilema!')
                              .replace('{{nombre}}', c.name.split(' ')[0]);
                            return (
                              <div key={c.phone} className="flex items-center gap-2 bg-white border border-pink-100 rounded-xl px-3 py-1.5">
                                <span className="text-sm font-bold text-gray-900">{c.name}</span>
                                <span className="text-xs text-gray-400 font-mono">{c.phone}</span>
                                <a href={buildWhatsApp(c.phone, waMsg)} target="_blank" rel="noopener noreferrer"
                                   className="text-[10px] font-bold bg-green-100 text-green-700 hover:bg-green-200 px-2 py-0.5 rounded-full transition-all">
                                  💬 WA
                                </a>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      <button
                        disabled={bdSendingEmail}
                        onClick={async () => {
                          setBdSendingEmail(true);
                          setBdEmailResult(null);
                          try {
                            const r = await fetch('/api/birthday-alerts', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ customers: todayList, subject: `🎂 ${todayList.length > 1 ? todayList.length + ' clientes cumplen' : todayList[0].name + ' cumple'} años HOY — Santo Dilema` }),
                            });
                            const d = await r.json();
                            setBdEmailResult(d.success ? { ok: true, msg: `Email enviado a ${d.sentTo}` } : { ok: false, msg: d.error || 'Error' });
                          } finally { setBdSendingEmail(false); }
                        }}
                        className="flex-shrink-0 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold px-3 py-2 rounded-xl transition-all"
                      >
                        {bdSendingEmail ? '...' : '📧 Enviar alerta'}
                      </button>
                    </div>
                    {bdEmailResult && (
                      <p className={`text-[11px] font-bold mt-2 ${bdEmailResult.ok ? 'text-green-600' : 'text-red-500'}`}>
                        {bdEmailResult.ok ? '✓ ' : '✗ '}{bdEmailResult.msg}
                      </p>
                    )}
                  </div>
                )}
                {tomorrowList.length > 0 && (
                  <div className="bg-gradient-to-r from-amber-50 to-orange-50 border border-amber-200 rounded-2xl px-5 py-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-xl">🎁</span>
                          <span className="text-sm font-black text-amber-700">
                            {tomorrowList.length === 1 ? `${tomorrowList[0].name} cumple años MAÑANA` : `${tomorrowList.length} clientes cumplen años MAÑANA`}
                          </span>
                          <span className="bg-amber-500 text-white text-[10px] font-black px-2 py-0.5 rounded-full">MAÑANA</span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {tomorrowList.map((c: any) => (
                            <div key={c.phone} className="flex items-center gap-2 bg-white border border-amber-100 rounded-xl px-3 py-1.5">
                              <span className="text-sm font-bold text-gray-900">{c.name}</span>
                              <span className="text-xs text-gray-400 font-mono">{c.phone}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <button
                        disabled={bdSendingEmail}
                        onClick={async () => {
                          setBdSendingEmail(true);
                          setBdEmailResult(null);
                          try {
                            const r = await fetch('/api/birthday-alerts', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({ customers: tomorrowList, subject: `🎁 ${tomorrowList.length > 1 ? tomorrowList.length + ' clientes cumplen' : tomorrowList[0].name + ' cumple'} años MAÑANA — Santo Dilema` }),
                            });
                            const d = await r.json();
                            setBdEmailResult(d.success ? { ok: true, msg: `Email enviado a ${d.sentTo}` } : { ok: false, msg: d.error || 'Error' });
                          } finally { setBdSendingEmail(false); }
                        }}
                        className="flex-shrink-0 bg-amber-600 hover:bg-amber-700 disabled:opacity-50 text-white text-xs font-bold px-3 py-2 rounded-xl transition-all"
                      >
                        {bdSendingEmail ? '...' : '📧 Alerta previa'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {/* Customer Stats */}
          <section className="px-6 py-6">
            <div className="mb-4">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-lg font-black text-gray-900 flex items-center gap-2">
                  <span className="text-gray-700">👥</span> Clientes
                  <span className="text-xs font-normal text-gray-500 ml-1">— click para ver ficha completa</span>
                </h2>
                <button
                  onClick={() => setShowBirthdaySettings(s => !s)}
                  className={`text-xs font-bold px-3 py-1.5 rounded-lg border transition-all ${showBirthdaySettings ? 'bg-[#F58424] text-white border-gray-900' : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'}`}
                >
                  🎂 Configurar alertas
                </button>
              </div>

              {/* Panel de configuración de alertas */}
              {showBirthdaySettings && (
                <div className="mb-4 bg-white border border-gray-200 rounded-2xl p-5 space-y-4 shadow-sm">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-black text-gray-900">Configuración de alertas de cumpleaños</p>
                    <span className="text-[10px] text-gray-400">Los cambios se guardan automáticamente</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">Email destinatario de alertas</label>
                      <input
                        type="email"
                        value={bdSettingsForm.recipientEmail}
                        onChange={e => setBdSettingsForm(f => ({ ...f, recipientEmail: e.target.value }))}
                        placeholder="tucorreo@gmail.com"
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-900 focus:outline-none focus:border-[#F58424]"
                      />
                      <p className="text-[10px] text-gray-400 mt-1">Configurar BIRTHDAY_EMAIL_USER y BIRTHDAY_EMAIL_PASS en .env.local (Gmail)</p>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">Días de anticipación</label>
                      <select
                        value={bdSettingsForm.alertDaysBefore}
                        onChange={e => setBdSettingsForm(f => ({ ...f, alertDaysBefore: parseInt(e.target.value) }))}
                        className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-900 focus:outline-none focus:border-[#F58424]"
                      >
                        <option value={0}>El mismo día</option>
                        <option value={1}>1 día antes</option>
                        <option value={2}>2 días antes</option>
                        <option value={3}>3 días antes</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-1.5">Mensaje de WhatsApp para cumpleaños (editable)</label>
                    <textarea
                      value={bdSettingsForm.waTemplate}
                      onChange={e => setBdSettingsForm(f => ({ ...f, waTemplate: e.target.value }))}
                      rows={6}
                      placeholder="Hola {{nombre}}! Feliz cumpleanos..."
                      className="w-full px-3 py-2.5 bg-gray-50 border border-gray-200 rounded-lg text-sm text-gray-900 focus:outline-none focus:border-[#F58424] resize-none font-mono leading-relaxed"
                    />
                    <p className="text-[10px] text-gray-400 mt-1">Usa {'{{nombre}}'} para insertar el nombre del cliente automáticamente.</p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      disabled={bdSettingsSaving}
                      onClick={async () => {
                        setBdSettingsSaving(true);
                        try {
                          await fetch('/api/birthday-alerts', {
                            method: 'PATCH',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify(bdSettingsForm),
                          });
                          setBirthdayAlerts(prev => prev ? { ...prev, settings: { ...prev.settings, ...bdSettingsForm } } : prev);
                        } finally { setBdSettingsSaving(false); }
                      }}
                      className="flex-1 bg-[#F58424] hover:bg-orange-600 text-white font-bold text-sm py-2.5 rounded-xl transition-all disabled:opacity-50"
                    >
                      {bdSettingsSaving ? 'Guardando...' : '✓ Guardar configuración'}
                    </button>
                    <button onClick={() => setShowBirthdaySettings(false)} className="px-4 py-2.5 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold text-sm rounded-xl transition-all">
                      Cerrar
                    </button>
                  </div>
                </div>
              )}

            </div>
          </section>

          {/* Customers Table */}
          <section className="px-6 pb-12">

            <ClientesAdmin
              orders={orders}
              customerProfiles={customerProfiles}
              customers={customers}
              allCustomers={allCustomers}
              customerSegment={customerSegment}
              setCustomerSegment={setCustomerSegment}
              customerSegments={customerSegments}
              customerSearchTerm={customerSearchTerm}
              setCustomerSearchTerm={setCustomerSearchTerm}
              onSelectCustomer={setSelectedCustomer}
              loading={loading}
              getBirthdayBadge={getBirthdayBadge}
              buildWhatsApp={buildWhatsApp}
              birthdayAlerts={birthdayAlerts}
            />
          </section>
          {/* Dashboard CRM - integrado en tab Inicio */}
          {false && crmDashboard && (
            <section className="px-6 py-6 space-y-6">
              {/* 4 KPIs */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                <div className="bg-white rounded-xl border-2 border-[#F58424]/30 p-4 text-center">
                  <p className="text-3xl font-black text-gray-700">{crmDashboard!.total}</p>
                  <p className="text-xs text-gray-400 uppercase mt-1">Clientes totales</p>
                </div>
                <div className="bg-white rounded-xl border-2 border-green-500/40 p-4 text-center">
                  <p className="text-3xl font-black text-green-400">{crmDashboard!.repurchaseRate}%</p>
                  <p className="text-xs text-gray-400 uppercase mt-1">Tasa recompra</p>
                </div>
                <div className="bg-white rounded-xl border-2 border-amber-500/40 p-4 text-center">
                  <p className="text-3xl font-black text-amber-400">S/ {crmDashboard!.avgTicket.toFixed(0)}</p>
                  <p className="text-xs text-gray-400 uppercase mt-1">Ticket promedio</p>
                </div>
                <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                  <p className="text-3xl font-black text-gray-900">{crmDashboard!.avgFrequency}</p>
                  <p className="text-xs text-gray-400 uppercase mt-1">Pedidos/cliente</p>
                </div>
              </div>

              {/* Clientes en riesgo */}
              <div className="bg-white rounded-xl border-2 border-red-500/30 p-5">
                <h3 className="text-sm font-black text-red-400 uppercase tracking-wider mb-4">Clientes en riesgo — Lanzar reactivación</h3>
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: '30 días', seg: 'inactive30' },
                    { label: '60 días', seg: 'inactive60' },
                    { label: '90+ días', seg: 'inactive90' },
                  ].map(({ label, seg }) => (
                    <button key={seg}
                      onClick={() => { setCampaignSegment(seg); setShowCampaignModal(true); }}
                      className="bg-gray-100 border border-gray-200 hover:border-[#F58424] rounded-lg p-3 text-center transition-all">
                      <p className="text-2xl font-black text-gray-900">{(customerSegments as any)[seg]?.length ?? 0}</p>
                      <p className="text-xs text-gray-400 mt-1">Inactivos {label}</p>
                      <p className="text-xs text-gray-700 mt-1">Enviar WhatsApp →</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* Lanzar campaña por segmento */}
              <div className="bg-white rounded-xl border-2 border-gray-200 p-5">
                <h3 className="text-sm font-black text-gray-700 uppercase tracking-wider mb-4">Lanzar campaña WhatsApp</h3>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
                  {[
                    { label: '👑 VIP', seg: 'vip' },
                    { label: '✨ Nuevos', seg: 'new' },
                    { label: '🔁 Recurrentes', seg: 'recurrent' },
                    { label: '💤 Inactivos 30d', seg: 'inactive30' },
                    { label: '💤 Inactivos 60d', seg: 'inactive60' },
                    { label: '💀 Inactivos 90d', seg: 'inactive90' },
                  ].map(({ label, seg }) => (
                    <button key={seg}
                      onClick={() => { setCampaignSegment(seg); setShowCampaignModal(true); }}
                      className="bg-gray-100 border border-gray-200 hover:border-[#F58424] rounded-lg p-3 text-left transition-all">
                      <p className="text-gray-800 font-bold text-sm">{label}</p>
                      <p className="text-gray-500 text-xs">{(customerSegments as any)[seg]?.length ?? 0} clientes</p>
                      <p className="text-gray-700 text-xs mt-1">Generar mensajes →</p>
                    </button>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Cumpleaños - integrado como segmento en lista de clientes */}
          {false && crmDashboard && (
            <section className="px-6 py-6 space-y-4">
              {crmDashboard!.birthdaysToday.length > 0 && (
                <div className="bg-pink-900/20 border-2 border-pink-500 rounded-xl p-4">
                  <h3 className="text-pink-400 font-black text-sm uppercase mb-3">🎂 Cumpleaños hoy ({crmDashboard!.birthdaysToday.length})</h3>
                  {crmDashboard!.birthdaysToday.map((c: any) => (
                    <div key={c.phone} className="flex items-center justify-between bg-black/40 rounded-lg px-3 py-2 mb-2">
                      <div>
                        <p className="text-gray-800 font-bold text-sm">{c.name}</p>
                        <p className="text-gray-400 text-xs">{c.phone}</p>
                      </div>
                      <a href={buildWhatsApp(c.phone, getCampaignTemplate('birthday', c))}
                         target="_blank" rel="noopener noreferrer"
                         className="bg-green-700 hover:bg-green-600 text-white px-3 py-1.5 rounded text-xs font-bold">
                        Felicitar 🎉
                      </a>
                    </div>
                  ))}
                </div>
              )}
              <div className="bg-white rounded-xl border border-gray-200 p-4">
                <h3 className="text-gray-700 font-black text-sm uppercase mb-3">
                  Todos los cumpleaños registrados ({allCustomers.filter((c: any) => c.birthday).length})
                </h3>
                {allCustomers.filter((c: any) => c.birthday).length === 0 ? (
                  <p className="text-gray-500 text-sm text-center py-6">
                    Sin cumpleaños registrados. Edita un cliente en &quot;Clientes&quot; para añadir su cumpleaños.
                  </p>
                ) : (
                  [...allCustomers.filter((c: any) => c.birthday)]
                    .sort((a: any, b: any) => a.birthday.localeCompare(b.birthday))
                    .map((c: any) => {
                      const [mm, dd] = c.birthday.split('-');
                      const meses = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic'];
                      return (
                        <div key={c.phone} className="flex items-center gap-3 py-2 border-b border-gray-200 last:border-0">
                          <span className="text-xl font-black text-gray-700 w-8 text-center">{dd}</span>
                          <span className="text-gray-500 text-xs w-8">{meses[parseInt(mm)-1]}</span>
                          <span className="flex-1 text-gray-800 text-sm">{c.name}</span>
                          <span className="text-gray-500 text-xs">{c.phone}</span>
                        </div>
                      );
                    })
                )}
              </div>
            </section>
          )}
        </>
      ) : activeTab === "analytics" ? (
        /* Analytics Tab */
        <>
          {/* Date Filter - Only for Analytics */}
          <section className="px-6 pt-4">
            <div className="bg-white rounded-lg border-2 border-gray-200 p-4">
              <div className="flex flex-wrap items-center gap-3">
                {/* Quick period buttons */}
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wide">Período:</span>
                {(() => {
                  const todayStr = new Date().toISOString().split("T")[0];
                  const weekAgo = new Date(); weekAgo.setDate(weekAgo.getDate() - 6);
                  const weekStr = weekAgo.toISOString().split("T")[0];
                  const monthStart = new Date(); monthStart.setDate(1);
                  const monthStr = monthStart.toISOString().split("T")[0];
                  const periods = [
                    { label: "Hoy", from: todayStr, to: todayStr },
                    { label: "Esta semana", from: weekStr, to: todayStr },
                    { label: "Este mes", from: monthStr, to: todayStr },
                  ];
                  return periods.map(({ label, from, to }) => {
                    const isActive = isAnalyticsDateFiltered && analyticsDateFrom === from && analyticsDateTo === to;
                    return (
                      <button
                        key={label}
                        onClick={() => { setAnalyticsDateFrom(from); setAnalyticsDateTo(to); setIsAnalyticsDateFiltered(true); }}
                        className={`px-4 py-1.5 rounded-lg text-sm font-bold transition-all ${
                          isActive
                            ? "bg-[#F58424] text-white"
                            : "bg-gray-100 text-gray-600 hover:bg-gray-200 border border-gray-200"
                        }`}
                      >
                        {label}
                      </button>
                    );
                  });
                })()}

                {/* Divider */}
                <div className="w-px h-5 bg-gray-200 mx-1" />

                {/* Custom date pickers */}
                <div className="flex items-center gap-2">
                  <label className="text-xs text-gray-400">Desde:</label>
                  <input
                    type="date"
                    value={analyticsDateFrom}
                    onChange={(e) => setAnalyticsDateFrom(e.target.value)}
                    className="px-2 py-1.5 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none cursor-pointer [color-scheme:light]"
                    onClick={(e) => e.currentTarget.showPicker()}
                  />
                  <label className="text-xs text-gray-400">Hasta:</label>
                  <input
                    type="date"
                    value={analyticsDateTo}
                    onChange={(e) => setAnalyticsDateTo(e.target.value)}
                    className="px-2 py-1.5 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none cursor-pointer [color-scheme:light]"
                    onClick={(e) => e.currentTarget.showPicker()}
                  />
                  <button
                    onClick={applyAnalyticsDateFilter}
                    disabled={!analyticsDateFrom || !analyticsDateTo}
                    className="px-4 py-1.5 bg-[#F58424] hover:bg-orange-600 text-white rounded-lg text-sm font-bold transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Aplicar
                  </button>
                </div>

                {isAnalyticsDateFiltered && (
                  <button
                    onClick={clearAnalyticsDateFilter}
                    className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-lg text-sm transition-all"
                  >
                    ✕ Limpiar
                  </button>
                )}

                {isAnalyticsDateFiltered && analyticsDateFrom && analyticsDateTo && (
                  <span className="text-xs text-[#F58424] font-bold">
                    ✓ {new Date(analyticsDateFrom + "T12:00:00").toLocaleDateString("es-PE")} — {new Date(analyticsDateTo + "T12:00:00").toLocaleDateString("es-PE")}
                  </span>
                )}
              </div>
            </div>
          </section>

          <section className="px-6 py-8">
            {/* CARTELES PRINCIPALES */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
              {/* 1. VENTAS DEL DÍA */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 relative overflow-hidden">
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-[#F58424] rounded-b-xl opacity-70" />
                <p className="text-gray-500 text-xs font-bold mb-2 uppercase tracking-wide">💰 Ventas del Día</p>
                <p className="text-4xl font-black text-[#F58424]">S/ {analytics.dailySales.toFixed(2)}</p>
                <p className="text-gray-400 text-xs mt-2">
                  {isAnalyticsDateFiltered && analyticsDateFrom && analyticsDateTo ? `${new Date(analyticsDateFrom).toLocaleDateString("es-PE")} - ${new Date(analyticsDateTo).toLocaleDateString("es-PE")}` : new Date().toLocaleDateString("es-PE")}
                </p>
              </div>

              {/* 2. PEDIDOS ENTREGADOS DEL DÍA */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 relative overflow-hidden">
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-emerald-400 rounded-b-xl opacity-70" />
                <p className="text-gray-500 text-xs font-bold mb-2 uppercase tracking-wide">📦 Pedidos Entregados</p>
                <p className="text-4xl font-black text-emerald-600">{analytics.todayDeliveredOrdersCount}</p>
                <p className="text-gray-400 text-xs mt-2">
                  {isAnalyticsDateFiltered ? "Del período filtrado" : "Hoy"}
                </p>
              </div>

              {/* 3. ACUMULADO DEL MES */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 relative overflow-hidden">
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-sky-400 rounded-b-xl opacity-70" />
                <p className="text-gray-500 text-xs font-bold mb-2 uppercase tracking-wide">📊 Acumulado del Mes</p>
                <p className="text-4xl font-black text-gray-900">S/ {analytics.monthlySales.toFixed(2)}</p>
                <p className="text-gray-400 text-xs mt-2">
                  {analytics.currentMonthOrdersCount} pedidos
                </p>
              </div>

              {/* 4. TICKET PROMEDIO DEL DÍA */}
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 relative overflow-hidden">
                <div className="absolute bottom-0 left-0 right-0 h-1 bg-amber-400 rounded-b-xl opacity-70" />
                <p className="text-gray-500 text-xs font-bold mb-2 uppercase tracking-wide">🎫 Ticket Promedio</p>
                <p className="text-4xl font-black text-gray-900">S/ {analytics.todayAverageTicket.toFixed(2)}</p>
                <p className="text-gray-400 text-xs mt-2">
                  {isAnalyticsDateFiltered ? "Del período filtrado" : "Del día"} ({analytics.todayDeliveredOrdersCount} pedidos)
                </p>
              </div>
            </div>

            {/* SECCIÓN: PRODUCTOS ENTREGADOS DEL PERÍODO */}
            <div className="bg-white rounded-xl border-2 border-gray-200 p-6 mb-8">
              <h3 className="text-2xl font-black text-gray-700 mb-2">📦 Productos Entregados {isAnalyticsDateFiltered ? "del Período" : "del Mes"}</h3>
              <p className="text-gray-400 text-sm mb-4">
                Ranking de productos por cantidad vendida • Identifica los más y menos vendidos
              </p>
              {analytics.currentMonthProductsArray.length === 0 ? (
                <p className="text-gray-400 text-center py-8">No hay productos vendidos en este período</p>
              ) : (() => {
                // Calcular total de ingresos del período
                const totalRevenue = analytics.currentMonthProductsArray.reduce((sum: number, p: any) => sum + p.revenue, 0);

                return (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {analytics.currentMonthProductsArray.map((product: any, idx: number) => {
                      const isMostSold = idx === 0;
                      const isLeastSold = idx === analytics.currentMonthProductsArray.length - 1;
                      const revenuePercentage = totalRevenue > 0 ? (product.revenue / totalRevenue) * 100 : 0;

                      return (
                        <div
                          key={idx}
                          className={`bg-white rounded-xl p-4 border ${
                            isMostSold ? 'border-emerald-200 bg-emerald-50/40' :
                            isLeastSold ? 'border-red-100 bg-red-50/40' :
                            'border-gray-100'
                          }`}
                        >
                          <div className="flex items-start justify-between mb-2">
                            <span className={`text-3xl font-black ${
                              isMostSold ? 'text-green-400' :
                              isLeastSold ? 'text-red-400' :
                              'text-gray-400'
                            }`}>
                              #{idx + 1}
                            </span>
                            {isMostSold && <span className="text-xs bg-green-500 text-white px-2 py-1 rounded-full font-bold">🔥 MÁS VENDIDO</span>}
                            {isLeastSold && <span className="text-xs bg-red-500 text-white px-2 py-1 rounded-full font-bold">❄️ MENOS VENDIDO</span>}
                          </div>
                          <p className="text-gray-900 font-bold text-base mb-1">{product.name}</p>
                          <p className="text-gray-400 text-xs mb-3">{product.category}</p>
                          <div className="flex justify-between items-center mb-2">
                            <div>
                              <p className="text-xs text-gray-500">Cantidad</p>
                              <p className="text-xl font-black text-gray-900">{product.quantity}</p>
                            </div>
                            <div className="text-right">
                              <p className="text-xs text-gray-500">Ingresos</p>
                              <p className="text-xl font-black text-[#F58424]">S/ {product.revenue.toFixed(2)}</p>
                            </div>
                          </div>
                          <div className="mt-2 pt-2 border-t border-gray-200">
                            <div className="flex items-center justify-between">
                              <p className="text-xs text-gray-500">% del total</p>
                              <p className="text-sm font-black text-gray-700">{revenuePercentage.toFixed(1)}%</p>
                            </div>
                            <div className="bg-gray-100 rounded-full h-1.5 overflow-hidden mt-1">
                              <div
                                className="h-full bg-[#F58424]"
                                style={{ width: `${revenuePercentage}%` }}
                              ></div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
            </div>

            {/* SECCIÓN: SABORES DE MINI BURGERS DEL DÍA */}
            {analytics.burgerFlavorsSoldToday.length > 0 && (
              <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 mb-8">
                <h3 className="text-lg font-black text-gray-800 mb-1">🍔 Sabores de Mini Burgers {isAnalyticsDateFiltered ? "del Período" : "de Hoy"}</h3>
                <p className="text-gray-400 text-xs mb-4">Unidades individuales vendidas por sabor (un dúo con 2× Santo Smash = 2 unidades)</p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {analytics.burgerFlavorsSoldToday.map((flavor: any) => (
                    <div key={flavor.name} className="bg-orange-50 rounded-lg p-3 border border-orange-100 text-center">
                      <p className="text-2xl font-black text-[#F58424]">{flavor.quantity}</p>
                      <p className="text-xs font-bold text-gray-700 mt-1 leading-tight">{flavor.name}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* SECCIÓN: INSIGHTS DEL NEGOCIO */}
            <div className="mb-8">
              <h3 className="text-xl font-black text-gray-800 mb-4">📊 Insights del Negocio</h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {/* 1. MÉTODO DE PAGO MÁS USADO */}
                <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
                  <p className="text-gray-500 text-xs font-bold mb-2 uppercase tracking-wide">💳 Método de Pago Preferido</p>
                  <p className="text-2xl font-black text-gray-900 mb-1">
                    {analytics.mostUsedPaymentMethod.method === 'anticipado' ? '💰 Anticipado' :
                     analytics.mostUsedPaymentMethod.method === 'contraentrega-efectivo-exacto' ? '💵 Efectivo Exacto' :
                     analytics.mostUsedPaymentMethod.method === 'contraentrega-efectivo-cambio' ? '💵 Con Cambio' :
                     analytics.mostUsedPaymentMethod.method}
                  </p>
                  <p className="text-gray-400 text-xs mt-2">{analytics.mostUsedPaymentMethod.count} pedidos ({((analytics.mostUsedPaymentMethod.count / analytics.currentMonthOrdersCount) * 100).toFixed(0)}%)</p>
                </div>

                {/* 2. HORARIO PICO */}
                <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
                  <p className="text-gray-500 text-xs font-bold mb-2 uppercase tracking-wide">⏰ Horario Pico</p>
                  <p className="text-2xl font-black text-gray-900 mb-1">{analytics.peakHour}</p>
                  <p className="text-gray-400 text-xs mt-2">{analytics.peakHourCount} pedidos en esa hora</p>
                </div>

                {/* 3. TASA DE CONVERSIÓN */}
                <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6">
                  <p className="text-gray-500 text-xs font-bold mb-2 uppercase tracking-wide">📈 Tasa de Conversión</p>
                  <p className="text-3xl font-black text-gray-900 mb-1">{analytics.conversionRate.toFixed(1)}%</p>
                  <p className="text-gray-400 text-xs mt-2">Pedidos confirmados vs totales</p>
                </div>
              </div>
            </div>

            {/* SECCIÓN: DISTRIBUCIÓN DE MÉTODOS DE PAGO - formato filas */}
            <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-6 mb-8">
              <h3 className="text-base font-black text-gray-800 mb-4">💳 Distribución de Métodos de Pago</h3>
              <div className="space-y-3">
                {analytics.paymentMethodsArray.map((pm: any, idx: number) => (
                  <div key={idx} className="flex items-center gap-4">
                    <div className="w-44 flex-shrink-0">
                      <p className="text-gray-800 font-bold text-sm">
                        {pm.method === 'anticipado' ? '💰 Anticipado' :
                         pm.method === 'contraentrega-efectivo-exacto' ? '💵 Efectivo Exacto' :
                         pm.method === 'contraentrega-efectivo-cambio' ? '💵 Con Cambio' :
                         pm.method}
                      </p>
                    </div>
                    <div className="flex-1 bg-gray-100 rounded-full h-6 overflow-hidden">
                      <div
                        className="h-full bg-[#F58424] flex items-center justify-end pr-2 transition-all duration-300"
                        style={{ width: `${(pm.count / analytics.currentMonthOrdersCount) * 100}%` }}
                      >
                        <span className="text-white font-black text-xs">{pm.count}</span>
                      </div>
                    </div>
                    <div className="w-14 text-right flex-shrink-0">
                      <span className="text-gray-600 font-black text-sm">{((pm.count / analytics.currentMonthOrdersCount) * 100).toFixed(1)}%</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>



          </section>
        </>
      ) : activeTab === "financial" ? (
        /* Financial Tab */
        <>
          <section className="px-6 py-8">
            <h2 className="text-3xl font-black text-gray-700  mb-6">💰 Módulo Financiero</h2>

            {/* Sub-tabs del Módulo Financiero */}
            <div className="flex gap-2 mb-8 border-b-2 border-gray-100">
              <button
                onClick={() => setFinancialSection("dashboard")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  financialSection === "dashboard"
                    ? "text-[#F58424] border-b-4 border-[#F58424]"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                📊 Dashboard
              </button>
              <button
                onClick={() => setFinancialSection("purchases")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  financialSection === "purchases"
                    ? "text-[#F58424] border-b-4 border-[#F58424]"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                📋 Registros
              </button>
              <button
                onClick={() => setFinancialSection("costos")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  financialSection === "costos"
                    ? "text-[#F58424] border-b-4 border-[#F58424]"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                📐 Costos
              </button>
              <button
                onClick={() => setFinancialSection("inventario")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  financialSection === "inventario"
                    ? "text-[#F58424] border-b-4 border-[#F58424]"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                📦 Inventario
              </button>
              {/* Stock de Empaques ELIMINADO - Sistema ahora es 100% manual */}
            </div>

            {/* DASHBOARD FINANCIERO */}
            {financialSection === "dashboard" && (() => {
              // Normaliza: quita tildes, mayúsculas, espacios extra
              const normalize = (s: string) =>
                s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

              const saleProducts = products.filter((p: any) => p.type === "sale");

              // Filtrar pedidos entregados por fecha (excluir canjes de ventas reales)
              let deliveredOrders = orders.filter((o: any) =>
                !o.isCanje &&
                (o.status === "delivered" || o.status === "Entregado" || o.status?.toLowerCase() === "entregado")
              );

              if (isDashboardDateFiltered && dashboardDateFrom && dashboardDateTo) {
                deliveredOrders = deliveredOrders.filter((o: any) => {
                  const dateStr = new Date(o.createdAt).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
                  return dateStr >= dashboardDateFrom && dateStr <= dashboardDateTo;
                });
              }

              // Construir soldMap (igual que en Productos de Venta)
              const soldMap: Record<string, { qty: number; revenue: number }> = {};
              const addToSoldMap = (name: string, qty: number, revenue: number) => {
                const key = normalize(name);
                if (!key) return;
                if (!soldMap[key]) soldMap[key] = { qty: 0, revenue: 0 };
                soldMap[key].qty += qty;
                soldMap[key].revenue += revenue;
              };

              deliveredOrders.forEach((order: any) => {
                const items = order.completedOrders || order.cart || [];
                const couponFactor = 1 - (order.couponDiscount || 0) / 100;
                items.forEach((item: any) => {
                  // 1. Menú principal
                  const menuName = item.name || item.product?.name || "";
                  const qty = item.quantity || 0;
                  const price = (item.finalPrice ?? item.price ?? item.product?.price ?? 0) * couponFactor;
                  if (menuName) addToSoldMap(menuName, qty, price * qty);

                  // 2. Salsas
                  const itemSalsas: string[] = item.salsas || [];
                  itemSalsas.forEach((salsaId: string) => {
                    const salsa = salsas.find(s => s.id === salsaId);
                    if (salsa) addToSoldMap(salsa.name, 1, 0);
                  });

                  // 3. Complementos pagados
                  const compIds: string[] = item.complementIds || [];
                  compIds.forEach((compId: string) => {
                    const comp = availableComplements[compId];
                    if (comp) addToSoldMap(comp.name, 1, comp.price);
                  });
                });
              });

              // ============================================
              // FLUJO DE CAJA REAL - Dinero que entra vs sale
              // ============================================

              // 💰 INGRESOS: Dinero que entra (Ventas)
              const totalVentas = deliveredOrders.reduce((sum: number, order: any) => sum + (order.totalPrice || 0), 0);

              // 💸 EGRESOS: Dinero que sale (Compras REALES registradas)
              let filteredPurchases = inventory;
              if (isDashboardDateFiltered && dashboardDateFrom && dashboardDateTo) {
                filteredPurchases = inventory.filter((purchase: any) => {
                  const d = (purchase.purchaseDate || "").slice(0, 10);
                  return d >= dashboardDateFrom && d <= dashboardDateTo;
                });
              }

              // Separar COMPRAS REALES por categoría
              const comprasInsumos = filteredPurchases
                .filter(p => (p.category || "operativos") === "operativos")
                .reduce((sum: number, p: any) => sum + (p.totalAmount || 0), 0);

              const gastosFijos = filteredPurchases
                .filter(p => (p.category || "operativos") === "fijos")
                .reduce((sum: number, p: any) => sum + (p.totalAmount || 0), 0);

              const gastosPersonal = filteredPurchases
                .filter(p => (p.category || "operativos") === "personal")
                .reduce((sum: number, p: any) => sum + (p.totalAmount || 0), 0);

              const gastosMarketing = filteredPurchases
                .filter(p => (p.category || "operativos") === "marketing")
                .reduce((sum: number, p: any) => sum + (p.totalAmount || 0), 0);

              const totalCompras = comprasInsumos + gastosFijos + gastosPersonal + gastosMarketing;

              // 💰 CAJA CORRIENTE
              // El snapshot representa el saldo REAL en un momento dado.
              // Solo sumamos/restamos transacciones ocurridas DESPUÉS de ese momento exacto.
              const cajaSnapshot = cajaData?.snapshotBalance || 0;
              const cajaSnapshotDate = cajaData?.snapshotDate || "";
              const cajaSnapshotTs = cajaData?.snapshotCreatedAt || "";
              const ventasDesdeSnapshot = cajaSnapshotTs
                ? orders.filter((o: any) =>
                    !o.isCanje &&
                    (o.status === "delivered" || o.status === "Entregado" || o.status?.toLowerCase() === "entregado") &&
                    (o.createdAt || "") > cajaSnapshotTs
                  ).reduce((sum: number, o: any) => sum + (o.totalPrice || 0), 0)
                : 0;
              const pagosDesdeSnapshot = cajaSnapshotTs
                ? inventory.filter((p: any) =>
                    (p.createdAt || "") > cajaSnapshotTs
                  ).reduce((sum: number, p: any) => sum + (p.totalAmount || 0), 0)
                : 0;
              const cajaActual = cajaSnapshot + ventasDesdeSnapshot - pagosDesdeSnapshot;

              // 📊 INDICADORES DE FLUJO DE CAJA
              const cajaUtilidad = totalVentas - totalCompras; // Dinero real que queda
              const margenCaja = totalVentas > 0 ? (cajaUtilidad / totalVentas) * 100 : 0; // % de utilidad sobre ventas
              const recuperacionCapital = totalCompras > 0 ? (totalVentas / totalCompras) * 100 : 0; // Cuánto recuperaste de lo invertido
              const roi = totalCompras > 0 ? (cajaUtilidad / totalCompras) * 100 : 0; // Retorno sobre inversión


              // ── Ventas por día ──
              const dailySalesMap: Record<string, { count: number; revenue: number }> = {};
              deliveredOrders.forEach((o: any) => {
                const d = new Date(o.createdAt).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
                if (!dailySalesMap[d]) dailySalesMap[d] = { count: 0, revenue: 0 };
                dailySalesMap[d].count++;
                dailySalesMap[d].revenue += o.totalPrice || 0;
              });
              const dailySalesArr = Object.entries(dailySalesMap)
                .map(([date, v]) => ({ date, ...v }))
                .sort((a, b) => b.date.localeCompare(a.date))
                .slice(0, 14);
              const maxDayRev = Math.max(...dailySalesArr.map(d => d.revenue), 1);

              // ── Período anterior (para comparar tendencia) ──
              let prevVentas = 0, prevCompras = 0;
              if (isDashboardDateFiltered && dashboardDateFrom && dashboardDateTo) {
                const from  = new Date(dashboardDateFrom + "T00:00:00-05:00").getTime();
                const to    = new Date(dashboardDateTo   + "T23:59:59-05:00").getTime();
                const span  = to - from;
                const pFrom = new Date(from - span - 86400000).toLocaleDateString("en-CA");
                const pTo   = new Date(from - 86400000).toLocaleDateString("en-CA");
                prevVentas = orders
                  .filter((o: any) => !o.isCanje && ["delivered","Entregado"].includes(o.status || ""))
                  .filter((o: any) => { const d = new Date(o.createdAt).toLocaleDateString("en-CA",{timeZone:"America/Lima"}); return d>=pFrom && d<=pTo; })
                  .reduce((s: number, o: any) => s + (o.totalPrice || 0), 0);
                prevCompras = inventory
                  .filter((p: any) => { const d = (p.purchaseDate || "").slice(0,10); return d>=pFrom && d<=pTo; })
                  .reduce((s: number, p: any) => s + (p.totalAmount || 0), 0);
              }
              const dVentas  = prevVentas  > 0 ? ((totalVentas - prevVentas) / prevVentas) * 100 : null;
              const dCompras = prevCompras > 0 ? ((totalCompras - prevCompras) / prevCompras) * 100 : null;
              const dUtil    = prevVentas  > 0 || prevCompras > 0
                ? ((cajaUtilidad - (prevVentas - prevCompras)) / Math.max(Math.abs(prevVentas - prevCompras), 1)) * 100 : null;

              // ── Por pagar ──
              const porPagar   = inventory.filter((p: any) => !p.liquidado).reduce((s: number, p: any) => s + (p.totalAmount || 0), 0);
              const nPorPagar  = inventory.filter((p: any) => !p.liquidado).length;
              const ticket     = deliveredOrders.length > 0 ? totalVentas / deliveredOrders.length : 0;

              // ── Clientes únicos (normalización de teléfono) ──
              const normPhone = (raw: string): string => {
                let p = String(raw).replace(/[\s\-().+]/g, "");
                if (/^51\d{9}$/.test(p)) p = p.slice(2); // quitar código país Perú
                return p;
              };

              // Conteo de pedidos por teléfono normalizado dentro del período
              const phoneCountPeriod: Record<string, number> = {};
              deliveredOrders.forEach((o: any) => {
                const raw = (o.phone || o.customerPhone || "").trim();
                if (!raw) return;
                const key = normPhone(raw);
                if (!key) return;
                phoneCountPeriod[key] = (phoneCountPeriod[key] || 0) + 1;
              });

              const totalClientes = Object.keys(phoneCountPeriod).length;
              const clientesRepeat = Object.values(phoneCountPeriod).filter((n: any) => n >= 2).length;
              const pedidosRecurrentes = Object.values(phoneCountPeriod)
                .filter((n: any) => n >= 2)
                .reduce((s: number, n: any) => s + n, 0);
              const promedioRecurrente = clientesRepeat > 0 ? pedidosRecurrentes / clientesRepeat : 0;
              const pctRecurrencia    = totalClientes > 0 ? (clientesRepeat / totalClientes) * 100 : 0;
              const recBreakdown = { dos: 0, tres: 0, cuatroPlus: 0 };
              Object.values(phoneCountPeriod).forEach((n: any) => {
                if (n === 2) recBreakdown.dos++;
                else if (n === 3) recBreakdown.tres++;
                else if (n >= 4) recBreakdown.cuatroPlus++;
              });

              // ── Clientes nuevos: primera entrega en todo el historial dentro del período ──
              const deliveredStatuses = new Set(["delivered", "Entregado", "entregado"]);
              const firstDeliveryDate: Record<string, string> = {};
              orders
                .filter((o: any) => !o.isCanje && deliveredStatuses.has(o.status || ""))
                .forEach((o: any) => {
                  const raw = (o.phone || o.customerPhone || "").trim();
                  if (!raw) return;
                  const key = normPhone(raw);
                  if (!key) return;
                  const d = new Date(o.createdAt).toLocaleDateString("en-CA", { timeZone: "America/Lima" });
                  if (!firstDeliveryDate[key] || d < firstDeliveryDate[key]) firstDeliveryDate[key] = d;
                });

              const periodFrom = isDashboardDateFiltered && dashboardDateFrom ? dashboardDateFrom : "0000-01-01";
              const periodTo   = isDashboardDateFiltered && dashboardDateTo   ? dashboardDateTo   : "9999-12-31";
              let clientesNuevos = 0;
              Object.keys(phoneCountPeriod).forEach(phone => {
                const first = firstDeliveryDate[phone];
                if (first && first >= periodFrom && first <= periodTo) clientesNuevos++;
              });

              // ── Métodos de pago ──
              // Mapeo de valores reales del checkout a los 3 métodos mostrados
              const pmGroup = (raw: string): "yape" | "efectivo" | "tarjeta" | "otros" => {
                if (raw === "anticipado") return "yape";
                if (raw === "contraentrega" || raw === "contraentrega-efectivo-exacto" || raw === "contraentrega-efectivo-cambio") return "efectivo";
                if (raw === "tarjeta-mp") return "tarjeta";
                return "otros";
              };
              type PmEntry = { count: number; amount: number };
              const paymentMap: Record<string, PmEntry> = {
                yape: { count: 0, amount: 0 },
                efectivo: { count: 0, amount: 0 },
                tarjeta: { count: 0, amount: 0 },
                otros: { count: 0, amount: 0 },
              };
              const pmRawOtros = new Set<string>();
              deliveredOrders.forEach((o: any) => {
                const raw = (o.paymentMethod || "").trim();
                const grupo = pmGroup(raw);
                paymentMap[grupo].count++;
                paymentMap[grupo].amount += o.totalPrice || 0;
                if (grupo === "otros" && raw) pmRawOtros.add(raw);
              });

              // ── Top 5 productos más vendidos ──
              const prodQty: Record<string, number> = {};
              deliveredOrders.forEach((o: any) => {
                const items = o.completedOrders || o.cart || [];
                items.forEach((item: any) => {
                  const name = item.name || "";
                  if (!name) return;
                  prodQty[name] = (prodQty[name] || 0) + (item.quantity || 1);
                });
              });
              const topProds = Object.entries(prodQty)
                .sort((a: any, b: any) => b[1] - a[1])
                .slice(0, 5);

              return (
                <div className="space-y-4">

                  {/* ══ PERÍODO ══ */}
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex gap-0.5 bg-gray-100 rounded-lg p-0.5">
                      {([
                        { key:"today", label:"Hoy" },
                        { key:"month", label:"Este mes" },
                        { key:"all",   label:"Histórico" },
                      ] as const).map(p => {
                        const today = new Date().toLocaleDateString("en-CA",{timeZone:"America/Lima"});
                        const [y,m] = today.split("-").map(Number);
                        const firstDay = `${y}-${String(m).padStart(2,"0")}-01`;
                        const isActive =
                          p.key === "all"   ? !isDashboardDateFiltered :
                          p.key === "today" ? isDashboardDateFiltered && dashboardDateFrom === today && dashboardDateTo === today :
                          isDashboardDateFiltered && dashboardDateFrom === firstDay && dashboardDateTo === today;
                        return (
                          <button key={p.key}
                            onClick={() => {
                              if (p.key === "today") { setDashboardDateFrom(today); setDashboardDateTo(today); setIsDashboardDateFiltered(true); }
                              if (p.key === "month") { setDashboardDateFrom(firstDay); setDashboardDateTo(today); setIsDashboardDateFiltered(true); }
                              if (p.key === "all")   { setDashboardDateFrom(""); setDashboardDateTo(""); setIsDashboardDateFiltered(false); }
                            }}
                            className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${isActive ? "bg-white text-gray-900 shadow-sm" : "text-gray-500 hover:text-gray-700"}`}>
                            {p.label}
                          </button>
                        );
                      })}
                    </div>
                    <input type="date" value={dashboardDateFrom}
                      onChange={e => { setDashboardDateFrom(e.target.value); if (e.target.value && dashboardDateTo) setIsDashboardDateFiltered(true); }}
                      className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none bg-white" />
                    <span className="text-gray-300 text-xs">—</span>
                    <input type="date" value={dashboardDateTo}
                      onChange={e => { setDashboardDateTo(e.target.value); if (dashboardDateFrom && e.target.value) setIsDashboardDateFiltered(true); }}
                      className="px-2 py-1.5 border border-gray-200 rounded-lg text-xs text-gray-700 focus:outline-none bg-white" />
                    {isDashboardDateFiltered && (
                      <button onClick={() => { setDashboardDateFrom(""); setDashboardDateTo(""); setIsDashboardDateFiltered(false); }}
                        className="text-xs text-gray-400 hover:text-gray-600 ml-1">✕ limpiar</button>
                    )}
                  </div>

                  {/* ══ ROW 1: 4 KPI CARDS ══ */}
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">

                    {/* Ingresos */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Ingresos netos</p>
                      <p className="text-2xl font-black text-gray-900 tabular-nums leading-tight">S/ {totalVentas.toFixed(2)}</p>
                      <p className="text-xs text-gray-400 mt-1">{deliveredOrders.length} pedido{deliveredOrders.length !== 1 ? "s" : ""} entregado{deliveredOrders.length !== 1 ? "s" : ""}</p>
                      {dVentas !== null && (
                        <p className={`text-xs font-semibold mt-1 ${dVentas >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                          {dVentas >= 0 ? "▲" : "▼"} {Math.abs(dVentas).toFixed(1)}% vs anterior
                        </p>
                      )}
                    </div>

                    {/* Gastos */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Gastos totales</p>
                      <p className="text-2xl font-black text-gray-700 tabular-nums leading-tight">S/ {totalCompras.toFixed(2)}</p>
                      <p className="text-xs text-gray-400 mt-1">{filteredPurchases.length} registro{filteredPurchases.length !== 1 ? "s" : ""}</p>
                      {dCompras !== null && (
                        <p className={`text-xs font-semibold mt-1 ${dCompras <= 0 ? "text-emerald-600" : "text-red-500"}`}>
                          {dCompras >= 0 ? "▲" : "▼"} {Math.abs(dCompras).toFixed(1)}% vs anterior
                        </p>
                      )}
                    </div>

                    {/* Resultado */}
                    <div className={`rounded-xl p-4 border ${cajaUtilidad >= 0 ? "bg-emerald-50 border-emerald-200" : "bg-red-50 border-red-200"}`}>
                      <p className={`text-[10px] font-bold uppercase tracking-wider mb-1 ${cajaUtilidad >= 0 ? "text-emerald-600" : "text-red-500"}`}>
                        Resultado
                      </p>
                      <p className={`text-2xl font-black tabular-nums leading-tight ${cajaUtilidad >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                        {cajaUtilidad >= 0 ? "+" : ""}S/ {cajaUtilidad.toFixed(2)}
                      </p>
                      <p className="text-xs text-gray-500 mt-1">Margen {margenCaja.toFixed(1)}%</p>
                      {totalCompras > 0 && <p className="text-xs text-gray-400">ROI {roi.toFixed(0)}%</p>}
                    </div>

                    {/* Pedidos & Clientes */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Pedidos · Clientes</p>
                      <div className="flex items-end gap-3">
                        <p className="text-2xl font-black text-gray-900 leading-tight">{deliveredOrders.length}</p>
                        <p className="text-xs text-gray-400 mb-0.5">pedidos</p>
                      </div>
                      <p className="text-xs text-gray-500 mt-1">Ticket <strong className="text-gray-800 tabular-nums">S/ {ticket.toFixed(2)}</strong></p>
                      <p className="text-xs text-gray-400 mt-0.5">
                        {totalClientes} cliente{totalClientes !== 1 ? "s" : ""}
                        {clientesRepeat > 0 && <span className="text-emerald-600 ml-1">· {clientesRepeat} repiten</span>}
                      </p>
                    </div>
                  </div>

                  {/* ══ ROW 2: VENTAS POR DÍA + CLIENTES & PAGOS ══ */}
                  <div className="grid grid-cols-1 lg:grid-cols-5 gap-4">

                    {/* Ventas por día */}
                    <div className="lg:col-span-3 bg-white border border-gray-200 rounded-xl p-5">
                      <div className="flex items-center justify-between mb-4">
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider">Ventas por día</p>
                        {dailySalesArr.length > 1 && (
                          <span className="text-xs text-gray-400">
                            Promedio diario <strong className="text-gray-700 tabular-nums">S/ {(totalVentas / dailySalesArr.length).toFixed(0)}</strong>
                          </span>
                        )}
                      </div>
                      {dailySalesArr.length === 0 ? (
                        <p className="text-sm text-gray-400 py-8 text-center">Sin ventas en este período</p>
                      ) : (
                        <div className="space-y-2">
                          {dailySalesArr.map((day: any) => {
                            const barPct = (day.revenue / maxDayRev) * 100;
                            const dateLabel = new Date(day.date + "T12:00:00").toLocaleDateString("es-PE", { weekday:"short", day:"2-digit", month:"short" });
                            return (
                              <div key={day.date} className="flex items-center gap-3">
                                <span className="text-xs text-gray-400 w-24 shrink-0 capitalize">{dateLabel}</span>
                                <div className="flex-1 h-6 bg-gray-100 rounded overflow-hidden">
                                  <div className="h-full bg-emerald-400 rounded transition-all duration-500 flex items-center"
                                    style={{ width: `${Math.max(barPct, 1)}%`, paddingLeft: barPct > 12 ? "8px" : undefined }}>
                                    {barPct > 12 && <span className="text-[10px] font-bold text-white whitespace-nowrap tabular-nums">S/ {day.revenue.toFixed(0)}</span>}
                                  </div>
                                </div>
                                {barPct <= 12 && <span className="text-xs font-bold text-gray-700 shrink-0 tabular-nums">S/ {day.revenue.toFixed(0)}</span>}
                                <span className="text-[10px] text-gray-400 w-12 text-right shrink-0">{day.count} ped.</span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Clientes + Pagos */}
                    <div className="lg:col-span-2 flex flex-col gap-3">

                      {/* Clientes */}
                      <div className="bg-white border border-gray-200 rounded-xl p-4">
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Clientes</p>
                        <div className="grid grid-cols-3 gap-1 text-center">
                          {/* Clientes atendidos */}
                          <div>
                            <p className="text-xl font-black text-gray-900 tabular-nums">{totalClientes}</p>
                            <p className="text-[10px] text-gray-400 mt-0.5 leading-tight">Clientes<br/>atendidos</p>
                          </div>
                          {/* Recurrencia */}
                          <div>
                            <p className="text-xl font-black text-emerald-600 tabular-nums">{clientesRepeat}</p>
                            <p className="text-[10px] text-gray-400 mt-0.5">Recurrencia</p>
                            {clientesRepeat > 0 && (
                              <p className="text-[10px] text-gray-400 mt-0.5 leading-tight tabular-nums">
                                {pctRecurrencia.toFixed(1)}% · {promedioRecurrente.toFixed(1)} ped.
                              </p>
                            )}
                            {clientesRepeat > 0 && (
                              <details className="mt-1">
                                <summary className="text-[10px] text-gray-300 cursor-pointer hover:text-gray-500 select-none list-none">▸ desglose</summary>
                                <div className="text-[10px] text-gray-400 mt-1 bg-gray-50 rounded p-1.5 text-left space-y-0.5">
                                  <p>2 ped.: {recBreakdown.dos} cl.</p>
                                  <p>3 ped.: {recBreakdown.tres} cl.</p>
                                  <p>4+ ped.: {recBreakdown.cuatroPlus} cl.</p>
                                  <p className="text-gray-300 italic mt-0.5">En el período</p>
                                </div>
                              </details>
                            )}
                          </div>
                          {/* Clientes nuevos */}
                          <div>
                            <p className="text-xl font-black text-blue-500 tabular-nums">{clientesNuevos}</p>
                            <p className="text-[10px] text-gray-400 mt-0.5 leading-tight">Clientes<br/>nuevos</p>
                            <p className="text-[10px] text-gray-300 mt-0.5 italic leading-tight">Según historial disp.</p>
                          </div>
                        </div>
                      </div>

                      {/* Métodos de pago */}
                      <div className="bg-white border border-gray-200 rounded-xl p-4 flex-1">
                        <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Métodos de pago</p>
                        {totalVentas === 0 ? (
                          <p className="text-xs text-gray-400 text-center py-3">Sin datos</p>
                        ) : (
                          <div className="space-y-2">
                            {([ ["yape","Yape"], ["efectivo","Efectivo"], ["tarjeta","Tarjeta"] ] as [string,string][])
                              .map(([key, label]) => {
                                const data = paymentMap[key];
                                const pct = totalVentas > 0 ? (data.amount / totalVentas) * 100 : 0;
                                return (
                                  <div key={key} className="flex items-center gap-2">
                                    <span className="text-xs text-gray-500 w-16 shrink-0">{label}</span>
                                    <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                      <div className="h-full bg-blue-400 rounded-full transition-all duration-500"
                                        style={{ width: `${Math.min(pct, 100)}%` }} />
                                    </div>
                                    <span className="text-[10px] text-gray-400 w-8 text-right shrink-0">{pct.toFixed(0)}%</span>
                                    <span className="text-xs font-bold text-gray-700 w-16 text-right shrink-0 tabular-nums">S/ {data.amount.toFixed(0)}</span>
                                  </div>
                                );
                              })}
                            {paymentMap.otros.count > 0 && (
                              <p className="text-[10px] text-gray-300 pt-1 italic">
                                {paymentMap.otros.count} pedido{paymentMap.otros.count !== 1 ? "s" : ""} con método desconocido
                                {pmRawOtros.size > 0 && `: "${[...pmRawOtros].join('", "')}"`}
                              </p>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* ══ ROW 3: GASTOS + TOP PRODUCTOS + CAJA ══ */}
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">

                    {/* Desglose gastos */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Desglose de gastos</p>
                      {totalCompras === 0 ? (
                        <p className="text-xs text-gray-400 text-center py-6">Sin gastos en este período</p>
                      ) : (
                        <div className="space-y-2.5">
                          {[
                            { label:"Insumos / Op.",  value:comprasInsumos, bar:"bg-blue-400"   },
                            { label:"Fijos",           value:gastosFijos,    bar:"bg-violet-400" },
                            { label:"Personal",        value:gastosPersonal, bar:"bg-green-400"  },
                            { label:"Marketing",       value:gastosMarketing,bar:"bg-orange-400" },
                          ].filter(c => c.value > 0).map(c => {
                            const pct = (c.value / totalCompras) * 100;
                            return (
                              <div key={c.label} className="flex items-center gap-2">
                                <span className="text-xs text-gray-500 w-24 shrink-0">{c.label}</span>
                                <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                  <div className={`h-full ${c.bar} rounded-full transition-all duration-500`}
                                    style={{ width: `${pct}%` }} />
                                </div>
                                <span className="text-[10px] text-gray-400 w-7 text-right shrink-0">{pct.toFixed(0)}%</span>
                                <span className="text-xs font-bold text-gray-800 w-20 text-right shrink-0 tabular-nums">S/ {c.value.toFixed(2)}</span>
                              </div>
                            );
                          })}
                          <div className="pt-2 border-t border-gray-100 flex justify-between items-center">
                            <span className="text-xs font-bold text-gray-500">Total</span>
                            <span className="text-sm font-black text-gray-900 tabular-nums">S/ {totalCompras.toFixed(2)}</span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Top 5 productos */}
                    <div className="bg-white border border-gray-200 rounded-xl p-4">
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-3">Top productos vendidos</p>
                      {topProds.length === 0 ? (
                        <p className="text-xs text-gray-400 text-center py-6">Sin ventas en este período</p>
                      ) : (
                        <div className="space-y-3">
                          {topProds.map(([name, qty]: any, i: number) => {
                            const maxQty = (topProds[0] as any)[1];
                            return (
                              <div key={name} className="flex items-center gap-2">
                                <span className="text-[10px] font-black text-gray-300 w-4 shrink-0 text-right">{i + 1}</span>
                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center justify-between mb-1">
                                    <span className="text-xs font-semibold text-gray-700 truncate pr-2">{name}</span>
                                    <span className="text-xs font-bold text-gray-500 shrink-0 tabular-nums">{qty} und.</span>
                                  </div>
                                  <div className="h-1.5 bg-gray-100 rounded-full overflow-hidden">
                                    <div className="h-full bg-emerald-400 rounded-full transition-all duration-500"
                                      style={{ width: `${(qty / maxQty) * 100}%` }} />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Caja corriente */}
                    <div className={`border rounded-xl p-4 ${cajaActual >= 0 ? "bg-emerald-50 border-emerald-100" : "bg-red-50 border-red-100"}`}>
                      <p className="text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Caja corriente</p>
                      <p className={`text-2xl font-black tabular-nums mb-3 ${cajaActual >= 0 ? "text-emerald-700" : "text-red-600"}`}>
                        S/ {cajaActual.toFixed(2)}
                      </p>
                      {cajaData ? (
                        <div className="space-y-1.5 text-xs text-gray-500 mb-3">
                          <div className="flex justify-between">
                            <span>Base · {cajaData.snapshotDate}</span>
                            <span className="font-medium text-gray-700 tabular-nums">S/ {cajaSnapshot.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>+ Ventas</span>
                            <span className="text-emerald-600 font-medium tabular-nums">+S/ {ventasDesdeSnapshot.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span>− Pagos</span>
                            <span className="text-red-500 font-medium tabular-nums">−S/ {pagosDesdeSnapshot.toFixed(2)}</span>
                          </div>
                          {nPorPagar > 0 && (
                            <div className="flex justify-between pt-1 border-t border-gray-200/70">
                              <span className="text-amber-600">Por pagar ({nPorPagar})</span>
                              <span className="text-amber-600 font-medium tabular-nums">S/ {porPagar.toFixed(2)}</span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <p className="text-xs text-gray-400 mb-3">Configura el saldo inicial para llevar la caja.</p>
                      )}
                      {!cajaEditMode ? (
                        <button
                          onClick={() => { setCajaEditBalance(cajaData ? String(cajaData.snapshotBalance) : ""); setCajaEditDate(cajaData?.snapshotDate || new Date().toLocaleDateString("en-CA")); setCajaEditMode(true); }}
                          className="w-full py-1.5 border border-gray-200 bg-white rounded-lg text-xs font-semibold text-gray-500 hover:text-gray-800 transition-all">
                          {cajaData ? "Ajustar base" : "Configurar caja"}
                        </button>
                      ) : (
                        <div className="space-y-2">
                          <input type="number" step="0.01" value={cajaEditBalance} onChange={e => setCajaEditBalance(e.target.value)}
                            placeholder="Saldo base S/" className="w-full px-3 py-2 border border-gray-200 bg-white rounded-lg text-xs focus:outline-none" />
                          <input type="date" value={cajaEditDate} onChange={e => setCajaEditDate(e.target.value)}
                            className="w-full px-3 py-2 border border-gray-200 bg-white rounded-lg text-xs focus:outline-none" />
                          <div className="flex gap-2">
                            <button onClick={saveCajaSnapshot} className="flex-1 bg-[#F58424] text-white py-1.5 rounded-lg text-xs font-bold">Guardar</button>
                            <button onClick={() => setCajaEditMode(false)} className="px-3 py-1.5 bg-white border border-gray-200 text-gray-500 rounded-lg text-xs">✕</button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                </div>
              );
            })()}

            {/* REGISTROS */}
            {financialSection === "purchases" && (() => {
              // ── Categorías canónicas ─────────────────────────────────────
              const CANON_CATS = [
                { value: "operativos", label: "Operativos" },
                { value: "fijos",      label: "Fijos"      },
                { value: "personal",   label: "Personal"   },
                { value: "marketing",  label: "Marketing"  },
              ];
              const CAT_LABEL: Record<string, string> = Object.fromEntries(CANON_CATS.map(c => [c.value, c.label]));

              const pmLabel: Record<string, string> = {
                "plin-yape":"Yape/Plin", efectivo:"Efectivo", transferencia:"Transferencia", tarjeta:"Tarjeta",
              };

              // ── Filtrado ─────────────────────────────────────────────────
              let filtered = [...inventory].sort((a: any, b: any) =>
                (b.purchaseDate || "").localeCompare(a.purchaseDate || "")
              );
              if (inventoryCategoryFilter !== "all") {
                filtered = filtered.filter((p: any) => (p.category || "operativos") === inventoryCategoryFilter);
              }

              // ── Totales para cards ───────────────────────────────────────
              const total = filtered.reduce((s: number, p: any) => s + (p.totalAmount || 0), 0);
              const breakdown: Record<string, number> = {};
              for (const p of filtered) {
                const key = CAT_LABEL[p.category] ? p.category : "operativos";
                breakdown[key] = (breakdown[key] || 0) + (p.totalAmount || 0);
              }

              const tabs = [
                { key: "all",        label: "Todos"      },
                { key: "operativos", label: "Operativos" },
                { key: "fijos",      label: "Fijos"      },
                { key: "personal",   label: "Personal"   },
                { key: "marketing",  label: "Marketing"  },
              ];

              return (
                <div className="space-y-4">

                  {/* Filtros + botón nuevo */}
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div className="flex gap-0.5 bg-gray-100 rounded-lg p-0.5">
                      {tabs.map(tab => (
                        <button key={tab.key}
                          onClick={() => setInventoryCategoryFilter(tab.key)}
                          className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                            inventoryCategoryFilter === tab.key
                              ? "bg-white text-gray-900 shadow-sm"
                              : "text-gray-500 hover:text-gray-700"
                          }`}>
                          {tab.label}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => { setShowInventoryModal(true); setProductSearchTerms([""]); }}
                      className="bg-[#F58424] text-white px-4 py-2 rounded-lg text-xs font-bold hover:bg-orange-600 transition-all">
                      + Nuevo registro
                    </button>
                  </div>

                  {/* Cards resumen */}
                  <div className="flex gap-3 flex-wrap">
                    {/* Card 1: Total */}
                    <div className="bg-white border border-[#F58424] rounded-xl px-4 py-3 min-w-[140px]">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide">Total registrado</p>
                      <p className="text-lg font-black text-gray-900 tabular-nums mt-0.5">S/ {total.toFixed(2)}</p>
                    </div>
                    {/* Card 2: Desglose */}
                    <div className="bg-white border border-[#F58424] rounded-xl px-4 py-3 flex-1 min-w-[200px]">
                      <p className="text-[10px] font-bold text-gray-400 uppercase tracking-wide mb-1.5">Desglose</p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-x-6 gap-y-0.5">
                        {CANON_CATS.map(cat => (
                          <div key={cat.value} className="flex justify-between gap-2 text-xs">
                            <span className="text-gray-500">{cat.label}:</span>
                            <span className="font-bold text-gray-900 tabular-nums">S/ {(breakdown[cat.value] || 0).toFixed(2)}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Tabla */}
                  {filtered.length === 0 ? (
                    <div className="py-16 text-center text-sm text-gray-400">
                      Sin registros en esta categoría
                    </div>
                  ) : (() => {
                    const fmtD = (raw: any): string => {
                      if (!raw) return "Sin fecha";
                      const dp = String(raw).slice(0, 10);
                      if (!/^\d{4}-\d{2}-\d{2}$/.test(dp)) return "Sin fecha";
                      const [y, m, d] = dp.split("-");
                      return `${d}/${m}/${y}`;
                    };
                    const thCls = "px-3 py-2 text-left text-[10px] font-black text-gray-400 uppercase tracking-wider whitespace-nowrap";
                    const tdBase = "px-3 py-1.5";
                    return (
                      <div className="bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs" style={{ minWidth: "900px" }}>
                            <thead>
                              <tr className="bg-gray-50 border-b border-gray-200">
                                <th className={thCls}>Fecha</th>
                                <th className={thCls}>Tipo</th>
                                <th className={`${thCls} w-full`}>Descripción</th>
                                <th className={thCls} style={{ minWidth: "110px" }}>Proveedor</th>
                                <th className={`${thCls} text-right`}>Cant.</th>
                                <th className={thCls}>Unidad</th>
                                <th className={`${thCls} text-right`}>Total</th>
                                <th className={thCls}>Pago</th>
                                <th className={thCls}>Pagado por</th>
                                <th className={`${thCls} text-center`}>Liq.</th>
                                <th className={`${thCls} text-center`}></th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-gray-100">
                              {filtered.map((purchase: any) => {
                                const items = (purchase.items || []) as any[];
                                const isLiq = !!purchase.liquidado;
                                const pb = purchase.paidBy;
                                const paidByLabel = !pb ? "—"
                                  : (pb === "personal" || pb === "tarjeta-personal") ? (purchase.paidByName || "Personal")
                                  : pb === "negocio" ? "Negocio"
                                  : pb === "tarjeta-negocio" ? "T. negocio"
                                  : pb === "tarjeta" ? "Tarjeta"
                                  : pb;
                                const pmLab = pmLabel[purchase.paymentMethod as string] || purchase.paymentMethod || "—";
                                const rowCls = `transition-colors ${isLiq ? "opacity-50" : "hover:bg-gray-50"}`;
                                return items.map((item: any, idx: number) => (
                                  <tr key={`${purchase.id}-${idx}`}
                                    className={`${rowCls} ${idx > 0 ? "border-t border-dashed border-gray-100" : ""}`}>
                                    {idx === 0 && (
                                      <td rowSpan={items.length} className={`${tdBase} text-gray-400 whitespace-nowrap align-middle`}>
                                        {fmtD(purchase.purchaseDate)}
                                      </td>
                                    )}
                                    {idx === 0 && (
                                      <td rowSpan={items.length} className={`${tdBase} align-middle text-gray-800 whitespace-nowrap`}>
                                        {CAT_LABEL[purchase.category] || purchase.category}
                                      </td>
                                    )}
                                    <td className={`${tdBase} text-gray-800`}>{item.productName || "—"}</td>
                                    {idx === 0 && (
                                      <td rowSpan={items.length} className={`${tdBase} text-gray-500 align-middle`}>{purchase.supplier || "—"}</td>
                                    )}
                                    <td className={`${tdBase} text-right text-gray-700 tabular-nums`}>{item.quantity ?? "—"}</td>
                                    <td className={`${tdBase} text-gray-400 uppercase`}>{item.unit || "—"}</td>
                                    {idx === 0 && (
                                      <td rowSpan={items.length} className={`${tdBase} text-right font-bold text-gray-900 tabular-nums align-middle whitespace-nowrap`}>
                                        S/ {(purchase.totalAmount || 0).toFixed(2)}
                                      </td>
                                    )}
                                    {idx === 0 && (
                                      <td rowSpan={items.length} className={`${tdBase} text-gray-500 align-middle whitespace-nowrap`}>{pmLab}</td>
                                    )}
                                    {idx === 0 && (
                                      <td rowSpan={items.length} className={`${tdBase} text-gray-500 align-middle whitespace-nowrap`}>{paidByLabel}</td>
                                    )}
                                    {idx === 0 && (
                                      <td rowSpan={items.length} className={`${tdBase} text-center align-middle`}>
                                        <input
                                          type="checkbox"
                                          checked={isLiq}
                                          onChange={() => toggleLiquidado(purchase.id, isLiq)}
                                          className="w-3.5 h-3.5 cursor-pointer accent-[#F58424]"
                                        />
                                      </td>
                                    )}
                                    {idx === 0 && (
                                      <td rowSpan={items.length} className={`${tdBase} text-center align-middle`}>
                                        {!isLiq && (
                                          <div className="flex items-center justify-center gap-0.5">
                                            <button
                                              onClick={() => {
                                // Assign lineIds in memory for display only — NOT saved here.
                                // lineIds are persisted by the save action or by assign-lineids before reception.
                                const normalizedItems = (purchase.items || []).map((it: any) => ({ ...it, lineId: it.lineId || genLineId() }));
                                setEditingPurchase({ ...purchase, items: normalizedItems });
                                setShowInventoryEditModal(true);
                              }}
                                              title="Editar"
                                              className="w-6 h-6 flex items-center justify-center rounded hover:bg-gray-100 text-gray-300 hover:text-gray-600 transition-all">
                                              ✏️
                                            </button>
                                            <button
                                              onClick={() => handleDeleteInventory(purchase.id)}
                                              title="Eliminar"
                                              className="w-6 h-6 flex items-center justify-center rounded hover:bg-red-50 text-gray-300 hover:text-red-500 font-bold transition-all">
                                              ✕
                                            </button>
                                          </div>
                                        )}
                                      </td>
                                    )}
                                  </tr>
                                ));
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              );
            })()}


            {/* COSTOS Y MÁRGENES */}
            {financialSection === "costos" && (
              <CostosMargenesAdmin orders={orders} />
            )}

            {/* INVENTARIO */}
            {financialSection === "inventario" && (
              <InventarioAdmin />
            )}

            {/* PRODUCTOS DE VENTA */}
            {financialSection === "products" && (() => {
              // Normaliza: quita tildes, mayúsculas, espacios extra → "Dúo Dilema" = "DUO DILEMA" = "duo dilema"
              const normalize = (s: string) =>
                s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

              const saleProducts = products.filter((p: any) => p.type === "sale");

              // --- Rendimiento: cruzar catálogo con pedidos entregados (excluir canjes) ---
              let deliveredOrders = orders.filter((o: any) =>
                !o.isCanje &&
                (o.status === "delivered" || o.status === "Entregado" || o.status?.toLowerCase() === "entregado")
              );

              // Filtro por fechas
              if (isSalesDateFiltered && salesDateFrom && salesDateTo) {
                const fromDate = new Date(salesDateFrom + "T00:00:00-05:00");
                const toDate = new Date(salesDateTo + "T23:59:59-05:00");
                deliveredOrders = deliveredOrders.filter((o: any) => {
                  const orderDate = getPeruDate(o.createdAt);
                  return orderDate >= fromDate && orderDate <= toDate;
                });
              }
              // Mapa nombre normalizado → { qty, revenue, originalName }
              const soldMap: Record<string, { qty: number; revenue: number; originalName: string }> = {};
              const addToSoldMap = (name: string, qty: number, revenue: number) => {
                const key = normalize(name);
                if (!key) return;
                if (!soldMap[key]) soldMap[key] = { qty: 0, revenue: 0, originalName: name };
                soldMap[key].qty += qty;
                soldMap[key].revenue += revenue;
              };

              deliveredOrders.forEach((order: any) => {
                const items = order.completedOrders || order.cart || [];
                const couponFactor = 1 - (order.couponDiscount || 0) / 100;
                items.forEach((item: any) => {
                  // 1. Menú principal (Pequeño Dilema, Dúo Dilema, Santo Pecado, ensaladas)
                  const menuName = item.name || item.product?.name || "";
                  const qty = item.quantity || 0;
                  const price = (item.finalPrice ?? item.price ?? item.product?.price ?? 0) * couponFactor;
                  if (menuName) addToSoldMap(menuName, qty, price * qty);

                  // 2. Complementos y extras pagados (bebidas, papas extras, salsas extras)
                  // NO incluye salsas base que vienen con el menú
                  const compIds: string[] = item.complementIds || [];
                  compIds.forEach((compId: string) => {
                    const comp = availableComplements[compId];
                    if (comp) addToSoldMap(comp.name, 1, comp.price);
                  });
                });
              });

              // Construir filas de rendimiento: TODOS los productos vendidos
              const perfRowsMap = new Map<string, any>();

              // 1. Primero agregar productos del catálogo (con costo conocido)
              saleProducts.forEach((p: any) => {
                const key = normalize(p.name || "");
                const sold = soldMap[key] || { qty: 0, revenue: 0 };
                const cost = p.cost || 0;
                const totalCost = cost * sold.qty;
                const netProfit = sold.revenue - totalCost;
                const margin = cost > 0 ? (sold.qty > 0 ? (netProfit / totalCost) * 100 : ((p.price - cost) / cost) * 100) : 0;
                perfRowsMap.set(key, { ...p, sold: sold.qty, revenue: sold.revenue, totalCost, netProfit, margin });
              });

              // 2. Agregar items vendidos que NO están en el catálogo (complementos, extras)
              Object.keys(soldMap).forEach((key) => {
                if (!perfRowsMap.has(key)) {
                  const sold = soldMap[key];
                  const originalName = sold.originalName || key;

                  // Detectar venta histórica del día de apertura
                  const isHistoricalSale = originalName.toLowerCase().includes("venta") &&
                                          (originalName.toLowerCase().includes("apertura") ||
                                           originalName.toLowerCase().includes("histórica") ||
                                           originalName.toLowerCase().includes("historica"));

                  // Buscar en availableComplements o products sin filtrar
                  const complement = Object.values(availableComplements).find(
                    (c: any) => c && c.name && normalize(c.name) === key
                  );
                  const productMatch = products.find((p: any) => p && p.name && normalize(p.name) === key);

                  const product = complement || productMatch;

                  // Si es venta histórica, asignar 50% del revenue como costo
                  const cost = isHistoricalSale
                    ? (sold.revenue * 0.5) / sold.qty  // 50% del total como costo unitario
                    : (product?.cost || 0);

                  const price = product?.price || (sold.qty > 0 ? sold.revenue / sold.qty : 0);
                  const category = product?.category || "complemento";

                  const totalCost = cost * sold.qty;
                  const netProfit = sold.revenue - totalCost;
                  const margin = cost > 0 ? (sold.qty > 0 ? (netProfit / totalCost) * 100 : 0) : 0;

                  perfRowsMap.set(key, {
                    id: key,
                    name: originalName,
                    category,
                    price,
                    cost,
                    sold: sold.qty,
                    revenue: sold.revenue,
                    totalCost,
                    netProfit,
                    margin,
                    type: "sale"
                  });
                }
              });

              const perfRows = Array.from(perfRowsMap.values()).sort((a: any, b: any) => b.sold - a.sold);

              // KPIs globales - Calcular revenue directo de pedidos (más preciso)
              const totalRevenue = deliveredOrders.reduce((sum: number, order: any) => sum + (order.totalPrice || 0), 0);
              const totalCostAll = perfRows.reduce((s: number, r: any) => s + r.totalCost, 0);
              const totalProfit = totalRevenue - totalCostAll;
              // Margen promedio: solo productos con ventas
              const soldProducts = perfRows.filter((r: any) => r.sold > 0);
              const avgMargin = soldProducts.length > 0 ? soldProducts.reduce((s: number, r: any) => s + r.margin, 0) / soldProducts.length : 0;

              const catLabel: Record<string, string> = {
                fat: "🍗 FAT", fit: "🥗 FIT", bebida: "🥤 Bebida",
                complemento: "➕ Complemento", extra: "⚡ Extra",
                "extra-papas": "🍟 Extra Papas", "extra-salsas": "🌶️ Extra Salsas",
              };

              return (
                <div className="space-y-8">
                  {/* ── SECCIÓN 1: CATÁLOGO ── */}
                  <div>
                    <div className="flex justify-between items-center mb-4">
                      <h3 className="text-xl font-black text-gray-800">📋 Catálogo de Productos</h3>
                      <button
                        onClick={() => {
                          setEditingProduct(null);
                          setProductForm({ name: "", category: "fat", price: 0, cost: 0, active: true, stock: 0, minStock: 10, maxStock: 100, components: [] });
                          setShowProductModal(true);
                        }}
                        className="bg-[#F58424] hover:bg-orange-600 text-white px-4 py-2 rounded-lg font-bold transition-all text-sm"
                      >
                        + Nuevo Producto
                      </button>
                    </div>

                    <div className="bg-white rounded-xl border-2 border-gray-200 overflow-hidden">
                      <table className="w-full">
                        <thead className="bg-black/60 border-b-2 border-gray-200">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase">Producto</th>
                            <th className="px-4 py-3 text-left text-xs font-bold text-gray-700 uppercase hidden md:table-cell">Categoría</th>
                            <th className="px-4 py-3 text-right text-xs font-bold text-green-400 uppercase">Precio Venta</th>
                            <th className="px-4 py-3 text-right text-xs font-bold text-red-400 uppercase">Costo</th>
                            <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Margen</th>
                            <th className="px-4 py-3 text-center text-xs font-bold text-gray-700 uppercase">Acciones</th>
                          </tr>
                        </thead>
                        <tbody>
                          {saleProducts.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-6 py-10 text-center text-gray-500 text-sm">
                                Sin productos registrados. Usa "+ Nuevo Producto" para empezar.
                              </td>
                            </tr>
                          ) : (
                            saleProducts.map((product: any, idx: number) => {
                              const margin = (product.cost || 0) > 0
                                ? ((product.price - (product.cost || 0)) / (product.cost || 0)) * 100 : 0;
                              return (
                                <tr key={product.id} className={`border-b border-gray-100 hover:bg-orange-500/5 transition-all ${idx % 2 === 0 ? 'bg-gray-50' : ''}`}>
                                  <td className="px-4 py-3 text-gray-800 font-bold text-sm">{product.name}</td>
                                  <td className="px-4 py-3 hidden md:table-cell">
                                    <span className="text-xs text-gray-400">{catLabel[product.category] || product.category}</span>
                                  </td>
                                  <td className="px-4 py-3 text-right text-green-400 font-black text-sm">S/ {(product.price || 0).toFixed(2)}</td>
                                  <td className="px-4 py-3 text-right text-red-400 text-sm">S/ {(product.cost || 0).toFixed(2)}</td>
                                  <td className="px-4 py-3 text-right">
                                    <span className={`font-black text-sm ${margin >= 50 ? 'text-green-400' : margin >= 30 ? 'text-amber-400' : 'text-red-400'}`}>
                                      {margin.toFixed(1)}%
                                    </span>
                                  </td>
                                  <td className="px-4 py-3 text-center">
                                    <div className="flex gap-1 justify-center">
                                      <button onClick={() => openEditProduct(product)} className="bg-[#F58424] hover:bg-orange-600 text-white px-3 py-1 rounded text-xs font-bold">Editar</button>
                                      <button onClick={() => handleDeleteProduct(product.id)} className="bg-red-700 hover:bg-red-600 text-white px-3 py-1 rounded text-xs font-bold">Eliminar</button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* ── SECCIÓN 2: RENDIMIENTO DE VENTAS ── */}
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-xl font-black text-amber-400">📊 Rendimiento de Ventas (Pedidos Entregados)</h3>
                    </div>

                    {/* Filtro de fechas */}
                    <div className="bg-white rounded-lg border-2 border-amber-500/30 p-4 mb-5">
                      <div className="flex flex-col gap-3">
                        {/* Indicador período activo */}
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-gray-400">Mostrando:</span>
                          {isSalesDateFiltered && salesDateFrom && salesDateTo ? (
                            <span className="px-3 py-1 bg-amber-500/20 border border-amber-500/40 rounded-full text-amber-300 text-xs font-bold">
                              📅 {new Date(salesDateFrom + "T12:00:00").toLocaleDateString("es-PE", { day: '2-digit', month: 'short' })} - {new Date(salesDateTo + "T12:00:00").toLocaleDateString("es-PE", { day: '2-digit', month: 'short' })}
                            </span>
                          ) : (
                            <span className="px-3 py-1 bg-gray-200 border border-gray-300 rounded-full text-gray-500 text-xs font-bold">
                              📊 Histórico completo
                            </span>
                          )}
                        </div>

                        {/* Controles */}
                        <div className="flex flex-wrap items-center gap-2">
                          {/* Botones rápidos */}
                          <button
                            onClick={() => {
                              const today = new Date().toISOString().split('T')[0];
                              setSalesDateFrom(today);
                              setSalesDateTo(today);
                              setIsSalesDateFiltered(true);
                            }}
                            className="px-3 py-1.5 bg-[#F58424] hover:bg-orange-600 text-white rounded-lg font-bold text-xs"
                          >
                            Hoy
                          </button>
                          <button
                            onClick={() => {
                              const today = new Date();
                              const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
                              setSalesDateFrom(firstDay.toISOString().split('T')[0]);
                              setSalesDateTo(today.toISOString().split('T')[0]);
                              setIsSalesDateFiltered(true);
                            }}
                            className="px-3 py-1.5 bg-amber-700 hover:bg-amber-600 text-white rounded-lg font-bold text-xs"
                          >
                            Mes actual
                          </button>
                          <button
                            onClick={() => {
                              setIsSalesDateFiltered(false);
                              setSalesDateFrom("");
                              setSalesDateTo("");
                            }}
                            className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-lg font-bold text-xs"
                          >
                            Ver histórico
                          </button>

                          <div className="w-px h-6 bg-gray-200 mx-1"></div>

                          {/* Date pickers */}
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-gray-400">Desde:</label>
                            <input
                              type="date"
                              value={salesDateFrom}
                              onChange={(e) => setSalesDateFrom(e.target.value)}
                              className="px-2 py-1 text-xs rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none [color-scheme:light]"
                            />
                          </div>
                          <div className="flex items-center gap-2">
                            <label className="text-xs text-gray-400">Hasta:</label>
                            <input
                              type="date"
                              value={salesDateTo}
                              onChange={(e) => setSalesDateTo(e.target.value)}
                              className="px-2 py-1 text-xs rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none [color-scheme:light]"
                            />
                          </div>
                          <button
                            onClick={() => {
                              if (salesDateFrom && salesDateTo) setIsSalesDateFiltered(true);
                            }}
                            disabled={!salesDateFrom || !salesDateTo}
                            className="px-3 py-1.5 bg-[#F58424] hover:bg-orange-600 text-white rounded-lg font-bold text-xs disabled:opacity-40 disabled:cursor-not-allowed"
                          >
                            Aplicar
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* KPIs */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-5">
                      <div className="bg-white rounded-xl border border-green-500/40 p-4 text-center">
                        <p className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Ingresos Totales</p>
                        <p className="text-xl font-black text-green-400">S/ {totalRevenue.toFixed(2)}</p>
                      </div>
                      <div className="bg-white rounded-xl border border-red-500/40 p-4 text-center">
                        <p className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Costo Total</p>
                        <p className="text-xl font-black text-red-400">S/ {totalCostAll.toFixed(2)}</p>
                      </div>
                      <div className="bg-white rounded-xl border border-amber-500/40 p-4 text-center">
                        <p className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Utilidad Operativa</p>
                        <p className={`text-xl font-black ${totalProfit >= 0 ? 'text-amber-400' : 'text-red-400'}`}>S/ {totalProfit.toFixed(2)}</p>
                      </div>
                      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 text-center">
                        <p className="text-[10px] text-gray-400 uppercase tracking-wider mb-1">Margen Promedio</p>
                        <p className={`text-xl font-black ${avgMargin >= 50 ? 'text-green-400' : avgMargin >= 30 ? 'text-amber-400' : 'text-red-400'}`}>{avgMargin.toFixed(1)}%</p>
                      </div>
                    </div>

                    {/* Tabla de rendimiento */}
                    <div className="bg-white rounded-xl border-2 border-amber-500/30 overflow-hidden">
                      <table className="w-full">
                        <thead className="bg-black/60 border-b-2 border-amber-500/30">
                          <tr>
                            <th className="px-4 py-3 text-left text-xs font-bold text-amber-400 uppercase">Producto</th>
                            <th className="px-4 py-3 text-center text-xs font-bold text-amber-400 uppercase">Uds. Vendidas</th>
                            <th className="px-4 py-3 text-right text-xs font-bold text-green-400 uppercase">Ingresos</th>
                            <th className="px-4 py-3 text-right text-xs font-bold text-red-400 uppercase">Costo Total</th>
                            <th className="px-4 py-3 text-right text-xs font-bold text-amber-400 uppercase">Utilidad Operativa</th>
                            <th className="px-4 py-3 text-right text-xs font-bold text-gray-700 uppercase">Margen</th>
                          </tr>
                        </thead>
                        <tbody>
                          {perfRows.length === 0 ? (
                            <tr>
                              <td colSpan={6} className="px-6 py-10 text-center text-gray-500 text-sm">
                                Registra productos en el catálogo para ver el rendimiento.
                              </td>
                            </tr>
                          ) : (
                            perfRows.map((row: any, idx: number) => (
                              <tr key={row.id} className={`border-b border-amber-500/10 hover:bg-amber-500/5 transition-all ${idx % 2 === 0 ? 'bg-gray-50' : ''}`}>
                                <td className="px-4 py-3 text-gray-800 font-bold text-sm">{row.name}</td>
                                <td className="px-4 py-3 text-center">
                                  <span className="text-gray-700 font-black text-sm">{row.sold}</span>
                                </td>
                                <td className="px-4 py-3 text-right text-green-400 font-bold text-sm">S/ {row.revenue.toFixed(2)}</td>
                                <td className="px-4 py-3 text-right text-red-400 text-sm">S/ {row.totalCost.toFixed(2)}</td>
                                <td className="px-4 py-3 text-right">
                                  <span className={`font-black text-sm ${row.netProfit >= 0 ? 'text-amber-400' : 'text-red-500'}`}>
                                    S/ {row.netProfit.toFixed(2)}
                                  </span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                  <span className={`font-black text-sm ${row.margin >= 50 ? 'text-green-400' : row.margin >= 30 ? 'text-amber-400' : 'text-red-400'}`}>
                                    {row.margin.toFixed(1)}%
                                  </span>
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                        {perfRows.length > 0 && (
                          <tfoot className="border-t-2 border-amber-500/30 bg-black/40">
                            <tr>
                              <td className="px-4 py-3 text-gray-800 font-black text-sm">TOTAL</td>
                              <td className="px-4 py-3 text-center text-gray-700 font-black text-sm">
                                {perfRows.reduce((s: number, r: any) => s + r.sold, 0)}
                              </td>
                              <td className="px-4 py-3 text-right text-green-400 font-black text-sm">S/ {totalRevenue.toFixed(2)}</td>
                              <td className="px-4 py-3 text-right text-red-400 font-black text-sm">S/ {totalCostAll.toFixed(2)}</td>
                              <td className="px-4 py-3 text-right text-amber-400 font-black text-sm">S/ {totalProfit.toFixed(2)}</td>
                              <td className="px-4 py-3 text-right text-gray-700 font-black text-sm">{avgMargin.toFixed(1)}%</td>
                            </tr>
                          </tfoot>
                        )}
                      </table>
                    </div>
                  </div>
                </div>
              );
            })()}

            {/* STOCK DE EMPAQUES - ELIMINADO (Sistema ahora es 100% manual) */}
          </section>

          {/* Recipe Configuration Modal */}
          {showRecipeModal && editingRecipeProduct && (
            <div className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4 overflow-y-auto">
              <div className="bg-white rounded-xl border-2 border-orange-200 p-6 max-w-4xl w-full my-8 max-h-[90vh] overflow-y-auto">
                <div className="flex justify-between items-start mb-6">
                  <div>
                    <h3 className="text-2xl font-black text-gray-800">🧾 Configurar Receta</h3>
                    <p className="text-[#F58424] text-lg font-bold mt-1">{editingRecipeProduct.name}</p>
                    <p className="text-gray-400 text-sm mt-2">
                      Define qué empaques/insumos se usan para preparar este producto y en qué cantidades
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setShowRecipeModal(false);
                      setEditingRecipeProduct(null);
                      setRecipeComponents([]);
                    }}
                    className="text-gray-400 hover:text-gray-700 text-2xl font-bold"
                  >
                    ✕
                  </button>
                </div>

                {/* Components List */}
                <div className="space-y-3 mb-6">
                  <div className="flex justify-between items-center mb-3">
                    <h4 className="text-lg font-bold text-gray-800">Componentes de la Receta</h4>
                    <button
                      onClick={addRecipeComponent}
                      className="bg-[#F58424] hover:bg-orange-600 text-white px-4 py-2 rounded-lg font-bold transition-all text-sm"
                    >
                      + Agregar Componente
                    </button>
                  </div>

                  {recipeComponents.length === 0 ? (
                    <div className="bg-gray-50 rounded-lg border-2 border-gray-200 p-8 text-center">
                      <p className="text-gray-400 text-lg">No hay componentes configurados</p>
                      <p className="text-gray-500 text-sm mt-2">Haz clic en "Agregar Componente" para empezar</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {/* Header */}
                      <div className="grid grid-cols-12 gap-3 px-3 py-2 bg-gray-100 rounded-lg border border-gray-200">
                        <div className="col-span-4 text-xs font-bold text-gray-500">INGREDIENTE/EMPAQUE</div>
                        <div className="col-span-2 text-xs font-bold text-gray-500">CANTIDAD</div>
                        <div className="col-span-2 text-xs font-bold text-gray-500">UNIDAD</div>
                        <div className="col-span-3 text-xs font-bold text-gray-500">COSTO (S/)</div>
                        <div className="col-span-1 text-xs font-bold text-gray-500 text-center"></div>
                      </div>

                      {/* Components - MANUAL INPUT */}
                      {recipeComponents.map((component, idx) => (
                        <div key={idx} className="grid grid-cols-12 gap-3 items-center bg-gray-50 rounded-lg p-3 border border-gray-200">
                          {/* Nombre del ingrediente/empaque - INPUT MANUAL */}
                          <div className="col-span-4">
                            <input
                              type="text"
                              value={component.productName || ""}
                              onChange={(e) => updateRecipeComponent(idx, 'productName', e.target.value.toUpperCase())}
                              className="w-full px-3 py-2 rounded bg-white border border-gray-200 text-gray-900 text-sm focus:border-[#F58424] focus:outline-none"
                              placeholder="Ej: PECHUGA, CAJA, LECHUGA"
                            />
                          </div>

                          {/* Cantidad - INPUT MANUAL */}
                          <div className="col-span-2">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={component.quantity}
                              onChange={(e) => updateRecipeComponent(idx, 'quantity', parseFloat(e.target.value) || 0)}
                              className="w-full px-3 py-2 rounded bg-white border border-gray-200 text-gray-900 text-sm text-center focus:border-[#F58424] focus:outline-none"
                              placeholder="0"
                            />
                          </div>

                          {/* Unidad - SELECT MANUAL */}
                          <div className="col-span-2">
                            <select
                              value={component.unit || ""}
                              onChange={(e) => updateRecipeComponent(idx, 'unit', e.target.value)}
                              className="w-full px-3 py-2 rounded bg-white border border-gray-200 text-gray-900 text-sm focus:border-[#F58424] focus:outline-none"
                            >
                              <option value="">Seleccionar</option>
                              <option value="UNIDAD">UNIDAD</option>
                              <option value="KG">KG</option>
                              <option value="GRAMOS">GRAMOS</option>
                              <option value="LITROS">LITROS</option>
                              <option value="ML">ML</option>
                              <option value="CIENTO">CIENTO</option>
                              <option value="PAQUETE">PAQUETE</option>
                            </select>
                          </div>

                          {/* Costo - INPUT MANUAL */}
                          <div className="col-span-3">
                            <input
                              type="number"
                              step="0.01"
                              min="0"
                              value={component.cost || 0}
                              onChange={(e) => updateRecipeComponent(idx, 'cost', parseFloat(e.target.value) || 0)}
                              className="w-full px-3 py-2 rounded bg-white border border-gray-200 text-gray-900 text-sm focus:border-[#F58424] focus:outline-none"
                              placeholder="0.00"
                            />
                          </div>

                          {/* Delete Button */}
                          <div className="col-span-1 text-center">
                            <button
                              onClick={() => removeRecipeComponent(idx)}
                              className="text-red-400 hover:text-red-300 font-bold text-lg"
                              title="Eliminar componente"
                            >
                              ✕
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Costo Total de la Receta */}
                {recipeComponents.length > 0 && (
                  <div className="bg-gray-50 border-2 border-gray-200 rounded-lg p-4 mb-6">
                    <div className="flex justify-between items-center">
                      <div>
                        <p className="text-gray-400 text-sm font-semibold">Costo Total de la Receta</p>
                        <p className="text-xs text-gray-500 mt-1">{recipeComponents.length} componentes</p>
                      </div>
                      <p className="text-3xl font-black text-[#F58424]">
                        S/ {recipeComponents.reduce((sum, comp) => sum + (comp.cost || 0), 0).toFixed(2)}
                      </p>
                    </div>
                  </div>
                )}


                {/* Actions */}
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setShowRecipeModal(false);
                      setEditingRecipeProduct(null);
                      setRecipeComponents([]);
                    }}
                    className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 px-6 py-3 rounded-lg font-bold transition-all"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={saveRecipe}
                    className="flex-1 bg-[#F58424] hover:bg-orange-600 text-white px-6 py-3 rounded-lg font-bold transition-all"
                  >
                    ✓ Guardar Receta
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Product Modal - SIMPLE Y MANUAL */}
          {showProductModal && (() => {
            const price = productForm.price || 0;
            const cost = productForm.cost || 0;
            const margin = cost > 0 ? ((price - cost) / cost) * 100 : 0;
            return (
            <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4" onClick={() => { setShowProductModal(false); setEditingProduct(null); }}>
              <div className="bg-white rounded-xl border-2 border-[#F58424] p-6 max-w-md w-full" onClick={e => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-5">
                  <h3 className="text-xl font-black text-gray-700">
                    {editingProduct ? '✏️ Editar Producto' : '➕ Nuevo Producto'}
                  </h3>
                  <button onClick={() => { setShowProductModal(false); setEditingProduct(null); }} className="text-gray-400 hover:text-gray-700 text-xl">✕</button>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase mb-1">Nombre *</label>
                    <input
                      type="text"
                      value={productForm.name}
                      onChange={(e) => setProductForm({ ...productForm, name: e.target.value.toUpperCase() })}
                      className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none text-sm"
                      placeholder="Ej: PEQUEÑO DILEMA, COCA-COLA, EXTRA PAPAS"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 uppercase mb-1">Categoría *</label>
                    <select
                      value={productForm.category}
                      onChange={(e) => setProductForm({ ...productForm, category: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none text-sm"
                    >
                      <option value="fat">🍗 FAT (Alitas)</option>
                      <option value="fit">🥗 FIT (Ensaladas)</option>
                      <option value="bebida">🥤 Bebida</option>
                      <option value="complemento">➕ Complemento</option>
                      <option value="extra">⚡ Extra</option>
                      <option value="extra-papas">🍟 Extra Papas</option>
                      <option value="extra-salsas">🌶️ Extra Salsas</option>
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#F58424] uppercase mb-1">Precio de Venta (S/) *</label>
                      <input
                        type="number" step="0.01" min="0"
                        value={productForm.price}
                        onChange={(e) => setProductForm({ ...productForm, price: parseFloat(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-orange-200 text-gray-800 focus:border-[#F58424] focus:outline-none text-sm font-bold"
                        placeholder="0.00"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-red-400 uppercase mb-1">Costo (S/) *</label>
                      <input
                        type="number" step="0.01" min="0"
                        value={productForm.cost}
                        onChange={(e) => setProductForm({ ...productForm, cost: parseFloat(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-red-500/30 text-red-400 focus:border-red-400 focus:outline-none text-sm font-bold"
                        placeholder="0.00"
                      />
                    </div>
                  </div>

                  {/* Preview margen */}
                  {price > 0 && (
                    <div className={`rounded-lg px-4 py-2 text-center border ${margin >= 50 ? 'bg-green-900/20 border-green-500/30' : margin >= 30 ? 'bg-amber-900/20 border-amber-500/30' : 'bg-red-900/20 border-red-500/30'}`}>
                      <p className="text-xs text-gray-400">Margen calculado</p>
                      <p className={`text-2xl font-black ${margin >= 50 ? 'text-green-400' : margin >= 30 ? 'text-amber-400' : 'text-red-400'}`}>{margin.toFixed(1)}%</p>
                      <p className="text-xs text-gray-500">Utilidad por unidad: S/ {(price - cost).toFixed(2)}</p>
                    </div>
                  )}
                </div>

                <div className="flex gap-3 mt-5">
                  <button
                    onClick={() => { setShowProductModal(false); setEditingProduct(null); setProductForm({ name: "", category: "fat", price: 0, cost: 0, active: true, stock: 0, minStock: 10, maxStock: 100, components: [] }); }}
                    className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg font-bold text-sm"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={editingProduct ? handleUpdateProduct : handleCreateProduct}
                    className="flex-1 bg-white hover:bg-orange-600 text-gray-900 px-4 py-2 rounded-lg font-bold text-sm"
                  >
                    {editingProduct ? 'Guardar Cambios' : 'Crear Producto'}
                  </button>
                </div>
              </div>
            </div>
            );
          })()}

            {/* CANJES eliminado */}
            {false && (() => {
              const canjeOrders = orders.filter((o: any) => o.isCanje);
              const nonCanjeOrders = orders.filter((o: any) => !o.isCanje);

              return (
                <>
                  <div className="mb-6">
                    <h3 className="text-xl font-black text-orange-400 mb-1">🎁 Gestión de Canjes / Cortesías</h3>
                    <p className="text-gray-500 text-sm">
                      Las órdenes marcadas como canje <span className="text-orange-300 font-bold">no se contabilizan en las ventas</span>. Uso interno — el equipo de cocina no ve esta clasificación.
                    </p>
                  </div>

                  {/* Resumen */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-8">
                    <div className="bg-orange-500/10 rounded-xl border border-orange-500/30 p-4">
                      <p className="text-orange-400 text-xs font-black uppercase tracking-wider mb-1">Canjes hoy</p>
                      <p className="text-orange-400 text-3xl font-black">{analytics.dailyCanjeCount}</p>
                      <p className="text-orange-300 text-sm font-bold mt-1">S/ {(analytics.dailyCanjeValue || 0).toFixed(2)} valor referencial</p>
                    </div>
                    <div className="bg-orange-500/10 rounded-xl border border-orange-500/30 p-4">
                      <p className="text-orange-400 text-xs font-black uppercase tracking-wider mb-1">Canjes este mes</p>
                      <p className="text-orange-400 text-3xl font-black">{analytics.monthlyCanjeCount}</p>
                      <p className="text-orange-300 text-sm font-bold mt-1">S/ {(analytics.monthlyCanjeValue || 0).toFixed(2)} valor referencial</p>
                    </div>
                    <div className="bg-orange-500/10 rounded-xl border border-orange-500/30 p-4">
                      <p className="text-orange-400 text-xs font-black uppercase tracking-wider mb-1">Total histórico</p>
                      <p className="text-orange-400 text-3xl font-black">{analytics.totalCanjeCount}</p>
                      <p className="text-orange-300 text-sm font-bold mt-1">S/ {(analytics.totalCanjeValue || 0).toFixed(2)} valor referencial</p>
                    </div>
                  </div>

                  {/* Lista de canjes */}
                  {canjeOrders.length > 0 && (
                    <div className="mb-10">
                      <h4 className="text-sm font-black text-orange-400 uppercase tracking-wider mb-3">Órdenes marcadas como canje ({canjeOrders.length})</h4>
                      <div className="space-y-2">
                        {canjeOrders.map((order: any) => (
                          <div key={order.id} className="bg-white rounded-xl border border-orange-500/40 p-4 flex items-center justify-between gap-4">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-1 flex-wrap">
                                <span className="text-orange-400 font-black text-xs">🎁 CANJE</span>
                                <span className="text-gray-400 text-xs font-mono">{order.id}</span>
                                <span className="text-gray-500 text-xs">
                                  {new Date(order.createdAt).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}
                                </span>
                              </div>
                              <p className="text-gray-800 font-bold text-sm truncate">{order.name}</p>
                              {order.canjeNote && (
                                <p className="text-orange-300 text-xs mt-0.5 italic">"{order.canjeNote}"</p>
                              )}
                              <div className="flex flex-wrap gap-1 mt-1">
                                {(order.cart || []).slice(0, 3).map((item: any, idx: number) => (
                                  <span key={idx} className="text-xs text-gray-400 bg-gray-100 px-1.5 py-0.5 rounded">
                                    {item.name || item.product?.name} x{item.quantity}
                                  </span>
                                ))}
                              </div>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className="text-orange-400 font-black text-lg">S/ {(order.totalPrice || 0).toFixed(2)}</p>
                              <button
                                onClick={() => handleToggleCanje(order.id, false, "")}
                                className="text-xs text-gray-500 hover:text-gray-700 border border-gray-200 hover:border-gray-400 px-3 py-1 rounded-lg mt-1 font-bold"
                              >
                                ↩ Desmarcar
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Marcar órdenes como canje */}
                  <div>
                    <h4 className="text-sm font-black text-gray-400 uppercase tracking-wider mb-3">Marcar una orden como canje</h4>
                    <p className="text-gray-600 text-xs mb-4">Selecciona la orden y confirma para excluirla de las ventas.</p>
                    <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                      {nonCanjeOrders.slice(0, 50).map((order: any) => (
                        <div key={order.id} className="bg-white rounded-xl border border-gray-200 p-4 flex items-center justify-between gap-4">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <span className="text-gray-400 text-xs font-mono">{order.id}</span>
                              <span className="text-gray-500 text-xs">
                                {new Date(order.createdAt).toLocaleDateString('es-PE', { timeZone: 'America/Lima' })}
                              </span>
                              <span className={`text-xs px-1.5 py-0.5 rounded font-bold ${
                                order.status === 'delivered' ? 'bg-green-500/20 text-green-400' :
                                order.status === 'cancelled' ? 'bg-red-500/20 text-red-400' :
                                'bg-yellow-500/20 text-yellow-400'
                              }`}>{order.status}</span>
                            </div>
                            <p className="text-gray-800 font-bold text-sm truncate">{order.name}</p>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {(order.cart || []).slice(0, 3).map((item: any, idx: number) => (
                                <span key={idx} className="text-xs text-gray-500 bg-gray-100 px-1.5 py-0.5 rounded">
                                  {item.name || item.product?.name} x{item.quantity}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-gray-700 font-black text-sm">S/ {(order.totalPrice || 0).toFixed(2)}</p>
                            <button
                              onClick={() => { setCanjeModal({ orderId: order.id }); setCanjeNoteInput(""); }}
                              className="text-xs text-orange-400 border border-orange-500/40 hover:border-orange-400 px-3 py-1 rounded-lg mt-1 font-bold"
                            >
                              🎁 Marcar canje
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              );
            })()}

        </>
      ) : activeTab === "marketing" ? (
        /* Marketing Tab */
        <>
          <section className="px-6 py-8">
            <h2 className="text-3xl font-black text-gray-700  mb-6">Promociones</h2>

            {/* Sub-tabs */}
            <div className="flex gap-2 mb-8 border-b-2 border-gray-100">
              <button
                onClick={() => setMarketingSection("promotions")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  marketingSection === "promotions"
                    ? "text-[#F58424] border-b-4 border-[#F58424]"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                🎟️ Promociones y Cupones
              </button>
              <button
                onClick={() => setMarketingSection("campaigns")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  marketingSection === "campaigns"
                    ? "text-[#F58424] border-b-4 border-[#F58424]"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                📢 Campañas de Marketing
              </button>
              <button
                onClick={() => setMarketingSection("challenge")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  marketingSection === "challenge"
                    ? "text-red-400 border-b-4 border-red-500"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                🔥 Desafío del Cliente
              </button>
              <button
                onClick={() => setMarketingSection("ruleta")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  marketingSection === "ruleta"
                    ? "text-yellow-400 border-b-4 border-yellow-400"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                🎰 Ruleta
              </button>
              <button
                onClick={() => setMarketingSection("sorteo")}
                className={`px-6 py-3 font-bold transition-all text-sm ${
                  marketingSection === "sorteo"
                    ? "text-[#F58424] border-b-4 border-[#F58424]"
                    : "text-gray-400 hover:text-gray-700"
                }`}
              >
                🏆 Sorteo Mundial
              </button>
            </div>

            {marketingSection === "promotions" && (
              <>


                <div className="flex justify-between items-center mb-6">
                  <div>
                    <h3 className="text-2xl font-bold text-gray-900">Promociones Activas</h3>
                    <p className="text-gray-400 text-sm">Gestiona descuentos, cupones y ofertas especiales</p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingPromotion(null);
                      resetPromotionForm();
                      setShowPromotionModal(true);
                    }}
                    className="bg-[#F58424] hover:bg-orange-600 text-white px-6 py-3 rounded-lg font-bold transition-all transform hover:scale-105"
                  >
                    + Nueva Promoción
                  </button>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
                  <div className="bg-white rounded-xl border-2 border-gray-200 p-6">
                    <p className="text-gray-400 text-sm font-semibold">Total Promociones</p>
                    <p className="text-5xl font-black text-gray-900 mt-2">{promotions.length}</p>
                  </div>
                  <div className="bg-white rounded-xl border-2 border-green-500/50 p-6">
                    <p className="text-green-400 text-sm font-bold">Activas</p>
                    <p className="text-5xl font-black text-green-400 mt-2">
                      {promotions.filter((p) => p.active).length}
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border-2 border-amber-500/50 p-6">
                    <p className="text-amber-400 text-sm font-bold">Uso Total</p>
                    <p className="text-5xl font-black text-amber-400 mt-2">
                      {promotions.reduce((sum, p) => sum + (p.usageCount || 0), 0)}
                    </p>
                  </div>
                  <div className="bg-white rounded-xl border-2 border-red-500/50 p-6">
                    <p className="text-red-400 text-sm font-bold">Por Vencer (7 días)</p>
                    <p className="text-5xl font-black text-red-400 mt-2">
                      {promotions.filter((p) => {
                        const daysLeft = Math.ceil((new Date(p.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                        return daysLeft <= 7 && daysLeft >= 0;
                      }).length}
                    </p>
                  </div>
                </div>

                {/* Promotions List */}
                <div className="space-y-4">
                  {promotions.length === 0 ? (
                    <div className="text-center py-12 bg-white rounded-xl border border-gray-200 shadow-sm">
                      <p className="text-2xl text-gray-400">No hay promociones creadas</p>
                    </div>
                  ) : (
                    promotions.map((promo) => {
                      const isExpired = new Date(promo.endDate) < new Date();
                      const daysLeft = Math.ceil((new Date(promo.endDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24));
                      return (
                        <div key={promo.id} className={`bg-white rounded-xl border-2 p-6 transition-all ${promo.active ? 'border-gray-200 hover:border-[#F58424]' : 'border-gray-200 opacity-60'}`}>
                          <div className="flex justify-between items-start mb-4">
                            <div className="flex-1">
                              <div className="flex items-center gap-3 mb-2">
                                <h3 className="text-xl font-black text-gray-900">{promo.name}</h3>
                                <span className={`px-3 py-1 rounded-full text-xs font-bold ${
                                  promo.active ? 'bg-green-500/20 text-green-400 border border-green-500' : 'bg-gray-500/20 text-gray-400 border border-gray-500'
                                }`}>
                                  {promo.active ? 'Activa' : 'Inactiva'}
                                </span>
                                {promo.code && (
                                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-gray-100 text-gray-600 border border-gray-300">
                                    CÓDIGO: {promo.code}
                                  </span>
                                )}
                              </div>
                              <p className="text-gray-400 text-sm mb-3">{promo.description}</p>
                              <div className="flex gap-6 text-sm">
                                <div>
                                  <span className="text-gray-500">Tipo:</span>
                                  <span className="text-gray-800 font-bold ml-2">
                                    {promo.type === 'percentage' ? `${promo.value}% DESC` :
                                     promo.type === 'fixed' ? `S/ ${promo.value} DESC` :
                                     promo.type === 'shipping' ? 'Envío Gratis' : 'Combo'}
                                  </span>
                                </div>
                                {promo.minAmount > 0 && (
                                  <div>
                                    <span className="text-gray-500">Compra mín:</span>
                                    <span className="text-gray-800 font-bold ml-2">S/ {promo.minAmount}</span>
                                  </div>
                                )}
                                <div>
                                  <span className="text-gray-500">Segmento:</span>
                                  <span className="text-gray-800 font-bold ml-2 capitalize">{promo.targetSegment}</span>
                                </div>
                                <div>
                                  <span className="text-gray-500">Usado:</span>
                                  <span className="text-amber-400 font-bold ml-2">{promo.usageCount || 0} veces</span>
                                </div>
                              </div>
                            </div>
                            <div className="text-right">
                              {isExpired ? (
                                <span className="text-red-400 font-bold text-sm">Expirada</span>
                              ) : daysLeft <= 7 ? (
                                <span className="text-orange-400 font-bold text-sm">Vence en {daysLeft} días</span>
                              ) : (
                                <span className="text-green-400 font-bold text-sm">Vigente</span>
                              )}
                              <p className="text-xs text-gray-500 mt-1">
                                {new Date(promo.startDate).toLocaleDateString('es-PE')} - {new Date(promo.endDate).toLocaleDateString('es-PE')}
                              </p>
                              <div className="flex gap-2 mt-3">
                                <button
                                  onClick={() => openEditPromotion(promo)}
                                  className="bg-[#F58424] hover:bg-orange-600 text-white px-3 py-1 rounded text-xs font-bold transition-all"
                                >
                                  Editar
                                </button>
                                <button
                                  onClick={() => handleDeletePromotion(promo.id)}
                                  className="bg-red-600 hover:bg-red-500 text-white px-3 py-1 rounded text-xs font-bold transition-all"
                                >
                                  Eliminar
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}

            {marketingSection === "campaigns" && (
              <div className="bg-white rounded-xl border-2 border-gray-200 p-8">
                <div className="text-center py-12">
                  <h3 className="text-2xl font-bold text-gray-700 mb-4">Campañas Segmentadas</h3>
                  <p className="text-gray-400 mb-6">
                    Crea campañas de marketing dirigidas a segmentos específicos de clientes
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6 max-w-4xl mx-auto">
                    <div className="bg-gray-100 rounded-lg p-6 border border-gray-100">
                      <div className="text-4xl mb-3">👑</div>
                      <h4 className="text-lg font-bold text-gray-800 mb-2">Clientes VIP</h4>
                      <p className="text-sm text-gray-400 mb-4">Promociones exclusivas para tus mejores clientes</p>
                      <p className="text-2xl font-black text-gray-700">{customerSegments.vip.length} clientes</p>
                    </div>
                    <div className="bg-gray-100 rounded-lg p-6 border border-gray-100">
                      <div className="text-4xl mb-3">💤</div>
                      <h4 className="text-lg font-bold text-gray-800 mb-2">Clientes Inactivos</h4>
                      <p className="text-sm text-gray-400 mb-4">Recupera clientes que dejaron de comprar</p>
                      <p className="text-2xl font-black text-red-400">{customerSegments.inactive.length} clientes</p>
                    </div>
                    <div className="bg-gray-100 rounded-lg p-6 border border-gray-100">
                      <div className="text-4xl mb-3">✨</div>
                      <h4 className="text-lg font-bold text-gray-800 mb-2">Nuevos Clientes</h4>
                      <p className="text-sm text-gray-400 mb-4">Bienvenida y primera compra especial</p>
                      <p className="text-2xl font-black text-[#F58424]">{customerSegments.new.length} clientes</p>
                    </div>
                  </div>
                  <p className="text-xs text-gray-500 mt-8">
                    Las campañas se integran con las promociones activas para enviar ofertas personalizadas
                  </p>
                </div>
              </div>
            )}

            {marketingSection === "loyalty" && (
              <div className="bg-white rounded-xl border-2 border-gray-200 p-8">
                <div className="text-center py-12">
                  <h3 className="text-2xl font-bold text-gray-700 mb-4">Programa de Fidelización</h3>
                  <p className="text-gray-400 mb-8">
                    Sistema de puntos y recompensas para incentivar compras recurrentes
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-4xl mx-auto">
                    <div className="bg-gray-100 rounded-lg p-6 border border-amber-500/30 text-left">
                      <div className="flex items-center gap-3 mb-4">
                        <span className="text-4xl">⭐</span>
                        <h4 className="text-xl font-bold text-amber-400">Sistema de Puntos</h4>
                      </div>
                      <ul className="space-y-3 text-sm text-gray-500">
                        <li className="flex items-center gap-2">
                          <span className="text-amber-400">•</span>
                          <span>1 punto por cada S/ 10 gastado</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="text-amber-400">•</span>
                          <span>100 puntos = S/ 10 de descuento</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="text-amber-400">•</span>
                          <span>Puntos acumulables sin vencimiento</span>
                        </li>
                      </ul>
                    </div>
                    <div className="bg-orange-50 rounded-lg p-6 border border-orange-100 text-left">
                      <div className="flex items-center gap-3 mb-4">
                        <span className="text-4xl">🎁</span>
                        <h4 className="text-xl font-bold text-[#F58424]">Beneficios VIP</h4>
                      </div>
                      <ul className="space-y-3 text-sm text-gray-500">
                        <li className="flex items-center gap-2">
                          <span className="text-[#F58424]">•</span>
                          <span>Acceso anticipado a nuevos productos</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="text-[#F58424]">•</span>
                          <span>Envío gratis en compras mayores a S/ 50</span>
                        </li>
                        <li className="flex items-center gap-2">
                          <span className="text-[#F58424]">•</span>
                          <span>Descuentos exclusivos en cumpleaños</span>
                        </li>
                      </ul>
                    </div>
                  </div>
                  <div className="mt-8 p-6 bg-orange-50 rounded-lg border border-orange-100 max-w-2xl mx-auto">
                    <p className="text-gray-600 text-sm">
                      💡 <strong>Próximamente:</strong> Integración automática de puntos y niveles de fidelización con cada compra
                    </p>
                  </div>
                </div>
              </div>
            )}

            {marketingSection === "challenge" && (
              <div className="space-y-6">
                {/* Header */}
                <div className="bg-gradient-to-r from-red-900/30 to-orange-900/20 border-2 border-red-500/30 rounded-2xl p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-2xl font-black text-red-400 flex items-center gap-2">🔥 Desafío del Cliente — Marzo 2026</h3>
                      <p className="text-gray-400 text-sm mt-1">
                        Termómetro de ventas visible en las páginas FAT, FIT y Home. Sorteo: sábado 28 de marzo.
                      </p>
                    </div>
                    <div className={`px-3 py-1.5 rounded-full text-xs font-black ${challengeData.active ? 'bg-green-500/20 text-green-400 border border-green-500/30' : 'bg-gray-200/50 text-gray-400 border border-gray-300'}`}>
                      {challengeData.active ? '● ACTIVO' : '○ INACTIVO'}
                    </div>
                  </div>
                </div>

                {/* Progreso actual */}
                <div className="bg-white border border-gray-200 rounded-xl p-6">
                  <h4 className="text-gray-800 font-bold text-sm uppercase tracking-wider mb-4">📊 Progreso Actual</h4>
                  <div className="space-y-3">
                    {/* Barra */}
                    <div className="relative h-10 rounded-full overflow-hidden"
                      style={{ background: 'rgba(255,255,255,0.05)', border: '2px solid rgba(255,255,255,0.1)' }}>
                      <div className="absolute right-0 top-0 bottom-0 w-0.5 bg-yellow-400/60 z-10" />
                      <div
                        className="absolute left-0 top-0 bottom-0 rounded-full transition-all duration-1000"
                        style={{
                          width: `${Math.max(45, Math.min(45 + (challengeData.salesAmount / challengeData.goal) * 55, 100))}%`,
                          background: challengeData.salesAmount >= challengeData.goal
                            ? 'linear-gradient(to right, #f59e0b, #ef4444, #fbbf24)'
                            : 'linear-gradient(to right, #7f1d1d, #dc2626, #ef4444, #f87171)',
                        }}
                      />
                      <div className="absolute inset-0 flex items-center justify-center z-10">
                        <span className="text-gray-900 font-black text-sm drop-shadow-lg">
                          S/ {challengeData.salesAmount.toLocaleString()} / S/ {challengeData.goal.toLocaleString()}
                        </span>
                      </div>
                    </div>
                    <div className="flex justify-between text-xs text-gray-500 font-semibold">
                      <span>S/ 0</span>
                      <span className="text-yellow-400/70">🏆 Meta: S/ {challengeData.goal.toLocaleString()}</span>
                    </div>
                    <div className="grid grid-cols-3 gap-4 mt-4">
                      <div className="bg-gray-100 rounded-lg p-3 text-center">
                        <p className="text-gray-400 text-[10px] uppercase font-bold">Ventas actuales</p>
                        <p className="text-2xl font-black text-gray-900 mt-1">S/ {challengeData.salesAmount.toLocaleString()}</p>
                      </div>
                      <div className="bg-gray-100 rounded-lg p-3 text-center">
                        <p className="text-gray-400 text-[10px] uppercase font-bold">Progreso</p>
                        <p className="text-2xl font-black text-red-400 mt-1">{Math.round((challengeData.salesAmount / challengeData.goal) * 100)}%</p>
                      </div>
                      <div className="bg-gray-100 rounded-lg p-3 text-center">
                        <p className="text-gray-400 text-[10px] uppercase font-bold">Faltan</p>
                        <p className="text-2xl font-black text-amber-400 mt-1">S/ {Math.max(0, challengeData.goal - challengeData.salesAmount).toLocaleString()}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Actualizar ventas */}
                <div className="bg-white border border-gray-200 rounded-xl p-6">
                  <h4 className="text-gray-800 font-bold text-sm uppercase tracking-wider mb-4">✏️ Actualizar Ventas de Marzo</h4>
                  <p className="text-gray-500 text-xs mb-4">
                    Ingresa el monto total de ventas acumuladas en marzo. El termómetro se actualiza en tiempo real para todos los clientes.
                  </p>
                  <div className="flex gap-3">
                    <div className="flex-1 relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 font-bold">S/</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="10000"
                        placeholder="Ej: 2350.50"
                        value={challengeSalesInput}
                        onChange={e => setChallengeSalesInput(e.target.value)}
                        className="w-full bg-gray-100 border-2 border-gray-300 rounded-xl pl-9 pr-4 py-3 text-gray-900 text-lg font-bold focus:border-red-500 focus:outline-none transition-colors"
                      />
                    </div>
                    <button
                      onClick={async () => {
                        const amount = parseFloat(challengeSalesInput);
                        if (!isNaN(amount) && amount >= 0) {
                          await saveChallengeData({ salesAmount: amount });
                        }
                      }}
                      disabled={challengeSaving}
                      className="px-6 py-3 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-black rounded-xl transition-all hover:scale-105"
                    >
                      {challengeSaving ? 'Guardando...' : '🔥 Actualizar'}
                    </button>
                  </div>
                </div>

                {/* Activar / Desactivar + Meta */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-white border border-gray-200 rounded-xl p-5">
                    <h4 className="text-gray-800 font-bold text-sm uppercase tracking-wider mb-3">⚡ Estado del Desafío</h4>
                    <div className="flex gap-2">
                      <button
                        onClick={() => saveChallengeData({ active: true })}
                        disabled={challengeSaving || challengeData.active}
                        className="flex-1 py-2.5 rounded-lg font-bold text-sm transition-all bg-green-600 hover:bg-green-500 disabled:opacity-40 text-white"
                      >
                        ✅ Activar
                      </button>
                      <button
                        onClick={() => saveChallengeData({ active: false })}
                        disabled={challengeSaving || !challengeData.active}
                        className="flex-1 py-2.5 rounded-lg font-bold text-sm transition-all bg-gray-600 hover:bg-gray-500 disabled:opacity-40 text-white"
                      >
                        ⏸ Desactivar
                      </button>
                    </div>
                  </div>
                  <div className="bg-white border border-gray-200 rounded-xl p-5">
                    <h4 className="text-gray-800 font-bold text-sm uppercase tracking-wider mb-3">🎯 Meta de ventas</h4>
                    <div className="flex gap-2">
                      <div className="flex-1 relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm font-bold">S/</span>
                        <input
                          type="number"
                          step="100"
                          min="500"
                          defaultValue={challengeData.goal}
                          onBlur={e => {
                            const val = parseFloat(e.target.value);
                            if (!isNaN(val) && val > 0) saveChallengeData({ goal: val });
                          }}
                          className="w-full bg-gray-100 border border-gray-300 rounded-lg pl-8 pr-3 py-2.5 text-gray-900 text-sm font-bold focus:border-red-500 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Premio */}
                <div className="bg-gradient-to-r from-yellow-900/20 to-amber-900/10 border border-yellow-500/20 rounded-xl p-5">
                  <h4 className="text-yellow-300 font-bold text-sm uppercase tracking-wider mb-2">🏡 Premio del Sorteo</h4>
                  <p className="text-gray-900 font-black text-lg">Full Day en Casa de Campo</p>
                  <p className="text-gray-400 text-xs mt-1">Sorteo en vivo — Sábado 28 de Marzo 2026. Entre todos los clientes que compraron en marzo.</p>
                </div>
              </div>
            )}

            {marketingSection === "ruleta" && (() => {
              const RULETA_PRIZES = [
                { id: 0,  label: "8 Alitas + Papas",   color: "#ef4444" },
                { id: 1,  label: "20% Descuento",       color: "#f59e0b" },
                { id: 2,  label: "Dúo de Tacos",        color: "#059669" },
                { id: 3,  label: "Ensalada COBB",       color: "#0d9488" },
                { id: 4,  label: "8 Alitas + Papas",   color: "#dc2626" },
                { id: 5,  label: "20% Descuento",       color: "#b45309" },
                { id: 6,  label: "30% Descuento",       color: "#ec4899" },
                { id: 7,  label: "Ensalada Cryspi",     color: "#65a30d" },
                { id: 8,  label: "Taza SD",             color: "#d946ef" },
                { id: 9,  label: "20% Descuento",       color: "#d97706" },
                { id: 10, label: "Ensalada Cryspi",     color: "#16a34a" },
                { id: 11, label: "30% Descuento",       color: "#be185d" },
              ];

              const setForced = async (id: number | null) => {
                setRuletaSaving(true);
                try {
                  await fetch("/api/ruleta", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ forcedPrizeId: id }),
                  });
                  setForcedPrizeId(id);
                } catch {}
                setRuletaSaving(false);
              };

              const currentLabel = forcedPrizeId !== null
                ? RULETA_PRIZES.find(p => p.id === forcedPrizeId)?.label ?? "—"
                : null;

              return (
                <div className="space-y-6">
                  {/* Header */}
                  <div className="bg-gradient-to-r from-yellow-900/20 to-amber-900/10 border-2 border-yellow-500/30 rounded-2xl p-5">
                    <h3 className="text-xl font-black text-yellow-400 mb-1">🎰 Premio Forzado</h3>
                    <p className="text-gray-400 text-sm">
                      Elige el premio que saldrá en el <strong className="text-white">próximo giro</strong>. La ruleta vuelve a ser aleatoria automáticamente después.
                    </p>
                  </div>

                  {/* Estado actual */}
                  <div className={`rounded-xl border-2 p-5 flex items-center justify-between gap-4 ${
                    forcedPrizeId !== null
                      ? "bg-white border-yellow-400"
                      : "bg-gray-50 border-gray-200"
                  }`}>
                    <div>
                      <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-1">Próximo giro</p>
                      {ruletaLoading ? (
                        <p className="text-gray-400 text-sm">Cargando...</p>
                      ) : forcedPrizeId !== null ? (
                        <div className="flex items-center gap-2">
                          <span
                            className="w-3 h-3 rounded-full flex-shrink-0"
                            style={{ background: RULETA_PRIZES.find(p => p.id === forcedPrizeId)?.color }}
                          />
                          <p className="text-gray-900 font-black text-lg">{currentLabel}</p>
                        </div>
                      ) : (
                        <p className="text-gray-500 font-bold text-lg">Aleatorio</p>
                      )}
                    </div>
                    {forcedPrizeId !== null && (
                      <button
                        onClick={() => setForced(null)}
                        disabled={ruletaSaving}
                        className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-600 rounded-lg font-bold text-sm transition-all disabled:opacity-50"
                      >
                        {ruletaSaving ? "..." : "✕ Limpiar"}
                      </button>
                    )}
                  </div>

                  {/* Grid de premios */}
                  <div>
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Selecciona el premio a forzar</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {RULETA_PRIZES.map(p => {
                        const isSelected = forcedPrizeId === p.id;
                        return (
                          <button
                            key={p.id}
                            onClick={() => setForced(isSelected ? null : p.id)}
                            disabled={ruletaSaving}
                            style={{
                              borderColor: isSelected ? p.color : "transparent",
                              background: isSelected ? `${p.color}22` : "#f9fafb",
                              boxShadow: isSelected ? `0 0 0 2px ${p.color}` : "none",
                            }}
                            className="relative flex items-center gap-2.5 px-3 py-3 rounded-xl border-2 text-left transition-all active:scale-95 disabled:opacity-50 hover:border-gray-300"
                          >
                            <span
                              className="w-3 h-3 rounded-full flex-shrink-0"
                              style={{ background: p.color }}
                            />
                            <span className="text-gray-800 text-sm font-bold leading-tight">{p.label}</span>
                            {isSelected && (
                              <span className="absolute top-1.5 right-2 text-xs font-black" style={{ color: p.color }}>✓</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <p className="text-gray-500 text-xs">
                    ⚡ El cambio se aplica al instante. La ruleta solo leerá el forzado en el siguiente giro y luego retomará la distribución normal de premios.
                  </p>

                  {/* Reset sesión */}
                  <div className="border-t border-gray-200 pt-5">
                    <p className="text-xs font-bold text-gray-400 uppercase tracking-wider mb-3">Resetear sesión</p>
                    <div className="flex items-center justify-between gap-4 bg-gray-50 border border-gray-200 rounded-xl p-4">
                      <div>
                        <p className="text-gray-700 font-bold text-sm">Limpiar códigos de descuento usados</p>
                        <p className="text-gray-400 text-xs mt-0.5">Resetea los códigos SD20/SD30 generados para que puedan volver a crearse. Úsalo al inicio de cada evento.</p>
                      </div>
                      <button
                        onClick={async () => {
                          setRuletaSaving(true);
                          try {
                            await fetch("/api/ruleta", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({ action: "reset" }),
                            });
                            setForcedPrizeId(null);
                          } catch {}
                          setRuletaSaving(false);
                        }}
                        disabled={ruletaSaving}
                        className="flex-shrink-0 px-4 py-2.5 bg-red-600 hover:bg-red-500 disabled:opacity-50 text-white font-bold text-sm rounded-lg transition-all"
                      >
                        {ruletaSaving ? "..." : "🔄 Resetear"}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </section>

            {marketingSection === "sorteo" && (
              <SorteoMundialAdmin />
            )}

          {/* Promotion Modal */}
          {showPromotionModal && (
            <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4 overflow-y-auto">
              <div className="bg-white rounded-xl border-2 border-[#F58424] p-6 max-w-2xl w-full my-8">
                <h3 className="text-2xl font-black text-gray-700 mb-4">
                  {editingPromotion ? 'Editar Promoción' : 'Nueva Promoción'}
                </h3>
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1">Nombre</label>
                      <input
                        type="text"
                        value={promotionForm.name}
                        onChange={(e) => setPromotionForm({ ...promotionForm, name: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                        placeholder="Black Friday 2024"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1">Código de Cupón (opcional)</label>
                      <input
                        type="text"
                        value={promotionForm.code}
                        onChange={(e) => setPromotionForm({ ...promotionForm, code: e.target.value.toUpperCase() })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none uppercase"
                        placeholder="VERANO2024"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">Descripción</label>
                    <textarea
                      value={promotionForm.description}
                      onChange={(e) => setPromotionForm({ ...promotionForm, description: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                      rows={2}
                      placeholder="Descripción de la promoción"
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1">Tipo</label>
                      <select
                        value={promotionForm.type}
                        onChange={(e) => setPromotionForm({ ...promotionForm, type: e.target.value as any })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                      >
                        <option value="percentage">Porcentaje</option>
                        <option value="fixed">Monto Fijo</option>
                        <option value="shipping">Envío Gratis</option>
                        <option value="combo">Combo</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1">
                        {promotionForm.type === 'percentage' ? 'Porcentaje (%)' : 'Monto (S/)'}
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        value={promotionForm.value}
                        onChange={(e) => setPromotionForm({ ...promotionForm, value: parseFloat(e.target.value) || 0 })}
                        disabled={promotionForm.type === 'shipping'}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none disabled:opacity-50"
                        placeholder="10"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1">Compra Mínima</label>
                      <input
                        type="number"
                        step="0.01"
                        value={promotionForm.minAmount}
                        onChange={(e) => setPromotionForm({ ...promotionForm, minAmount: parseFloat(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                        placeholder="0"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-4">
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1">Fecha Inicio</label>
                      <input
                        type="date"
                        value={promotionForm.startDate}
                        onChange={(e) => setPromotionForm({ ...promotionForm, startDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [color-scheme:light]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1">Fecha Fin</label>
                      <input
                        type="date"
                        value={promotionForm.endDate}
                        onChange={(e) => setPromotionForm({ ...promotionForm, endDate: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [color-scheme:light]"
                      />
                    </div>
                    <div>
                      <label className="block text-sm font-bold text-gray-700 mb-1">Límite de Uso</label>
                      <input
                        type="number"
                        value={promotionForm.usageLimit}
                        onChange={(e) => setPromotionForm({ ...promotionForm, usageLimit: parseInt(e.target.value) || 0 })}
                        className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                        placeholder="0 = ilimitado"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-bold text-gray-700 mb-1">Segmento de Clientes</label>
                    <select
                      value={promotionForm.targetSegment}
                      onChange={(e) => setPromotionForm({ ...promotionForm, targetSegment: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-white border-2 border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                    >
                      <option value="all">Todos los clientes</option>
                      <option value="vip">Clientes VIP</option>
                      <option value="frequent">Clientes Frecuentes</option>
                      <option value="new">Clientes Nuevos</option>
                      <option value="inactive">Clientes Inactivos</option>
                      <option value="at_risk">Clientes en Riesgo</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={promotionForm.active}
                      onChange={(e) => setPromotionForm({ ...promotionForm, active: e.target.checked })}
                      className="w-4 h-4"
                    />
                    <label className="text-sm text-gray-600">Promoción activa</label>
                  </div>
                </div>
                <div className="flex gap-3 mt-6">
                  <button
                    onClick={() => {
                      setShowPromotionModal(false);
                      setEditingPromotion(null);
                      resetPromotionForm();
                    }}
                    className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 rounded-lg font-bold transition-all"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={editingPromotion ? handleUpdatePromotion : handleCreatePromotion}
                    disabled={!promotionForm.name || !promotionForm.startDate || !promotionForm.endDate}
                    className="flex-1 bg-white hover:bg-orange-600 text-gray-900 px-4 py-2 rounded-lg font-bold transition-all  disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {editingPromotion ? 'Guardar' : 'Crear Promoción'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      ) : activeTab === "carta" ? (
        /* Carta Tab — control de stock de menús */
        <section className="px-6 py-8">
          <h2 className="text-3xl font-black text-gray-700  mb-2">Stock de Carta</h2>
          <p className="text-gray-400 text-sm mb-8">
            Activa el sello <span className="text-red-400 font-bold">AGOTADO</span> para que los clientes no puedan pedir ese plato.
            El cambio se refleja en la carta al instante.
          </p>

          {/* FAT GROUP — Alitas, Salsas y Promociones */}
          <div className="bg-gray-50 rounded-2xl border border-red-500/20 p-6 mb-6">
            <h2 className="text-lg font-black text-red-400 mb-6 flex items-center gap-2 border-b border-red-500/20 pb-3">
              🥩 FAT — Alitas
            </h2>

            <div className="mb-6">
            <h3 className="text-sm font-black text-gray-400 uppercase tracking-widest mb-3">Productos</h3>
            {/* Stock FAT */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-6">
              {[
                { id: "pequeno-dilema", name: "Pequeño Dilema", defaultPrice: 22.00 },
                { id: "duo-dilema", name: "Dúo Dilema", defaultPrice: 34.00 },
                { id: "santo-pecado", name: "Santo Pecado", defaultPrice: 46.00 },
              ].map((item) => {
                const isSoldOut = !!menuStock[item.id];
                const isSaving = menuStockSaving === item.id;
                const hasDiscount = !!menuDiscounts[item.id];
                const isSavingDiscount = discountSaving === item.id;
                const isSavingPrice = priceSaving === item.id;
                const effectivePrice = menuPrices[item.id] || item.defaultPrice;
                return (
                  <div
                    key={item.id}
                    className={`bg-white rounded-xl border-2 p-5 transition-all ${
                      isSoldOut ? "border-red-600/60 opacity-70" : hasDiscount ? "border-amber-500/50" : "border-gray-200"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <p className="text-gray-800 font-bold text-base">{item.name}</p>
                        {hasDiscount ? (
                          <p className="text-xs mt-0.5">
                            <span className="text-gray-500 line-through">S/ {effectivePrice.toFixed(2)}</span>
                            <span className="text-amber-400 font-black ml-1.5">S/ {menuDiscounts[item.id].toFixed(2)}</span>
                          </p>
                        ) : (
                          <p className="text-amber-400 text-sm font-bold">S/ {effectivePrice.toFixed(2)}</p>
                        )}
                        {isSoldOut && <span className="text-red-400 text-xs font-black tracking-widest">AGOTADO</span>}
                      </div>
                      <button
                        onClick={() => toggleMenuStock(item.id, isSoldOut)}
                        disabled={isSaving}
                        className={`px-4 py-2 rounded-lg font-bold text-sm transition-all active:scale-95 ${
                          isSoldOut ? "bg-green-700 hover:bg-green-600 text-white" : "bg-red-700 hover:bg-red-600 text-white"
                        } ${isSaving ? "opacity-50 cursor-not-allowed" : ""}`}
                      >
                        {isSaving ? "..." : isSoldOut ? "Disponible" : "Agotar"}
                      </button>
                    </div>
                    {/* Precio real */}
                    <div className="flex gap-2 pt-3 border-t border-gray-200">
                      <input
                        type="number" step="0.50" min="0.50"
                        placeholder={`Precio real (actual: S/ ${effectivePrice.toFixed(2)})`}
                        value={priceInputs[item.id] || ''}
                        onChange={e => setPriceInputs(prev => ({ ...prev, [item.id]: e.target.value }))}
                        className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-red-400 focus:outline-none"
                      />
                      <button
                        onClick={() => savePrice(item.id, item.defaultPrice)}
                        disabled={isSavingPrice}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all bg-red-700 hover:bg-red-600 text-white ${isSavingPrice ? 'opacity-50' : ''}`}
                      >
                        {isSavingPrice ? '...' : '💰 Precio'}
                      </button>
                    </div>
                    {/* Precio oferta */}
                    <div className="flex gap-2 mt-2">
                      <input
                        type="number" step="0.50" min="0" max={effectivePrice - 0.5}
                        placeholder="Precio oferta (menor al real)"
                        value={discountInputs[item.id] || ''}
                        onChange={e => setDiscountInputs(prev => ({ ...prev, [item.id]: e.target.value }))}
                        className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-amber-500 focus:outline-none"
                      />
                      <button
                        onClick={() => saveDiscount(item.id, effectivePrice)}
                        disabled={isSavingDiscount}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all ${hasDiscount ? 'bg-amber-600 hover:bg-amber-500' : 'bg-gray-200 hover:bg-gray-600'} text-white ${isSavingDiscount ? 'opacity-50' : ''}`}
                      >
                        {isSavingDiscount ? '...' : hasDiscount ? '🏷️ Actualizar' : '🏷️ Oferta'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
            <div className="mt-6">
            <h3 className="text-sm font-black text-gray-400 uppercase tracking-widest mb-1">Salsas</h3>
            <p className="text-gray-500 text-xs mb-4">
              Al agotar una salsa los clientes no podrán seleccionarla al pedir. El cambio se refleja al instante.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {salsas.map((salsa) => {
                const stockId = `salsa-${salsa.id}`;
                const isSoldOut = !!menuStock[stockId];
                const isSaving = menuStockSaving === stockId;
                return (
                  <div
                    key={stockId}
                    className={`bg-white rounded-xl border-2 p-4 flex items-center justify-between transition-all ${
                      isSoldOut ? "border-red-600/60 opacity-70" : "border-amber-700/40"
                    }`}
                  >
                    <div>
                      <p className="text-gray-800 font-bold text-sm">{salsa.name}</p>
                      {isSoldOut && (
                        <span className="text-red-400 text-xs font-black tracking-widest">AGOTADO</span>
                      )}
                    </div>
                    <button
                      onClick={() => toggleMenuStock(stockId, isSoldOut)}
                      disabled={isSaving}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all active:scale-95 ${
                        isSoldOut
                          ? "bg-green-700 hover:bg-green-600 text-white"
                          : "bg-red-700 hover:bg-red-600 text-white"
                      } ${isSaving ? "opacity-50 cursor-not-allowed" : ""}`}
                    >
                      {isSaving ? "..." : isSoldOut ? "Disponible" : "Agotar"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

            {(() => {
            const FAT_SALSAS = [
              { id: 'barbecue', name: 'BBQ Ahumada' },
              { id: 'buffalo-picante', name: 'Santo Picante' },
              { id: 'ahumada', name: 'Acevichada Imperial' },
              { id: 'parmesano-ajo', name: 'Crispy Celestial' },
              { id: 'anticuchos', name: 'Parrillera' },
              { id: 'honey-mustard', name: 'Honey Mustard' },
              { id: 'teriyaki', name: 'Oriental Teriyaki' },
              { id: 'macerichada', name: 'Sweet & Sour' },
            ];
            const FAT_PRODUCTS = [
              { id: 'pequeno-dilema', name: 'Pequeño Dilema' },
              { id: 'duo-dilema', name: 'Dúo Dilema' },
              { id: 'santo-pecado', name: 'Santo Pecado' },
            ];
            return (
              <div className="mt-10">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h3 className="text-xl font-black text-gray-700 flex items-center gap-2">
                      🌶️ Promociones de Salsas FAT
                    </h3>
                    <p className="text-gray-500 text-xs mt-1">
                      Define combos de salsas con precio especial. Si el cliente selecciona las salsas indicadas, el precio baja automáticamente.
                    </p>
                  </div>
                  <button
                    onClick={() => {
                      setEditingPromo(null);
                      setPromoForm({ productId: 'pequeno-dilema', salsas: [], promoPrice: 0, active: true });
                      setShowSalsaPromoModal(true);
                    }}
                    className="bg-[#F58424] hover:bg-orange-600 text-white px-4 py-2 rounded-lg font-bold text-sm"
                  >
                    + Nueva promo
                  </button>
                </div>
                {salsaPromos.length === 0 ? (
                  <div className="bg-white rounded-xl border border-gray-200 p-6 text-center">
                    <p className="text-gray-500 text-sm">Sin promociones activas. Crea una para ofrecer precios especiales por combinación de salsas.</p>
                    <p className="text-gray-600 text-xs mt-2">Las promos hardcodeadas (Teriyaki S/18, Barbecue+Ahumada S/32, etc.) siguen activas como fallback.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {salsaPromos.map((promo: any) => {
                      const prodName = FAT_PRODUCTS.find(p => p.id === promo.productId)?.name || promo.productId;
                      return (
                        <div key={promo.id} className={`bg-white rounded-xl border-2 p-4 ${promo.active ? 'border-[#F58424]/40' : 'border-gray-200 opacity-60'}`}>
                          <div className="flex items-start justify-between mb-2">
                            <div>
                              <p className="text-gray-900 font-black text-sm">{prodName}</p>
                              <p className="text-gray-700 text-xl font-black">S/ {promo.promoPrice}</p>
                            </div>
                            <div className="flex gap-1">
                              <button onClick={() => {
                                setEditingPromo(promo);
                                setPromoForm({ productId: promo.productId, salsas: promo.salsas, promoPrice: promo.promoPrice, active: promo.active });
                                setShowSalsaPromoModal(true);
                              }} className="text-xs text-gray-500 hover:text-gray-700 border border-gray-200 hover:border-gray-400 px-2 py-1 rounded">Editar</button>
                              <button onClick={() => handleDeletePromo(promo.id)} className="text-xs text-red-400 hover:text-red-200 border border-red-900 hover:border-red-700 px-2 py-1 rounded">✕</button>
                            </div>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {promo.salsas.map((sId: string) => (
                              <span key={sId} className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                {FAT_SALSAS.find(s => s.id === sId)?.name || sId}
                              </span>
                            ))}
                          </div>
                          <p className={`text-[10px] mt-2 font-bold ${promo.active ? 'text-green-400' : 'text-gray-500'}`}>
                            {promo.active ? '● Activa' : '○ Inactiva'}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Modal crear/editar promo */}
                {showSalsaPromoModal && (
                  <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[200] p-4">
                    <div className="bg-white rounded-xl border-2 border-[#F58424] p-5 max-w-md w-full">
                      <h3 className="text-lg font-black text-gray-700 mb-4">
                        {editingPromo ? 'Editar Promo' : 'Nueva Promo de Salsas'}
                      </h3>

                      <div className="mb-4">
                        <label className="block text-xs font-bold text-gray-400 mb-1">Producto FAT</label>
                        <select
                          value={promoForm.productId}
                          onChange={e => setPromoForm({ ...promoForm, productId: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-gray-200 text-gray-900 text-sm"
                        >
                          {FAT_PRODUCTS.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                        </select>
                      </div>

                      <div className="mb-4">
                        <label className="block text-xs font-bold text-gray-400 mb-2">Salsas que activan la promo (todas deben estar seleccionadas)</label>
                        <div className="flex flex-wrap gap-2">
                          {FAT_SALSAS.map(s => {
                            const sel = promoForm.salsas.includes(s.id);
                            return (
                              <button key={s.id}
                                onClick={() => setPromoForm(f => ({
                                  ...f,
                                  salsas: sel ? f.salsas.filter(x => x !== s.id) : [...f.salsas, s.id]
                                }))}
                                className={`px-3 py-1 rounded-full text-xs font-bold border transition-all ${sel ? 'bg-amber-500 border-amber-400 text-black' : 'bg-gray-100 border-gray-200 text-gray-500 hover:border-amber-500'}`}>
                                {s.name}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      <div className="mb-4">
                        <label className="block text-xs font-bold text-gray-400 mb-1">Precio con promo (S/)</label>
                        <input
                          type="number" min="0" step="0.5"
                          value={promoForm.promoPrice || ''}
                          onChange={e => setPromoForm({ ...promoForm, promoPrice: parseFloat(e.target.value) || 0 })}
                          className="w-full px-3 py-2 rounded-lg bg-white border border-gray-200 text-gray-900 text-sm"
                          placeholder="ej: 18"
                        />
                      </div>

                      <div className="mb-5 flex items-center gap-3">
                        <button
                          onClick={() => setPromoForm(f => ({ ...f, active: !f.active }))}
                          className={`relative w-10 h-6 rounded-full transition-all ${promoForm.active ? 'bg-green-500' : 'bg-gray-200'}`}
                        >
                          <div className={`absolute top-1 w-4 h-4 rounded-full bg-white transition-all ${promoForm.active ? 'left-5' : 'left-1'}`} />
                        </button>
                        <span className="text-xs text-gray-400">{promoForm.active ? 'Activa' : 'Inactiva'}</span>
                      </div>

                      <div className="flex gap-2">
                        <button
                          onClick={handleSavePromo}
                          disabled={promoSaving || promoForm.salsas.length === 0 || !promoForm.promoPrice}
                          className="flex-1 bg-[#F58424] hover:bg-orange-600 disabled:opacity-50 text-white py-2 rounded-lg font-bold text-sm"
                        >
                          {promoSaving ? 'Guardando...' : 'Guardar'}
                        </button>
                        <button
                          onClick={() => { setShowSalsaPromoModal(false); setEditingPromo(null); }}
                          className="px-4 py-2 bg-gray-50 border border-gray-200 text-gray-600 rounded-lg text-sm"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}
          </div>

          {/* FIT */}
          <div>
            <h3 className="text-xl font-black text-gray-800 mb-4 flex items-center gap-2">
              🥗 Carta FIT
            </h3>
            {/* Stock FIT */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {[
                { id: "ensalada-clasica", name: "CLÁSICA FRESH BOWL", defaultPrice: 18.50 },
                { id: "ensalada-proteica", name: "CÉSAR POWER BOWL", defaultPrice: 22.50 },
                { id: "ensalada-caesar", name: "PROTEIN FIT BOWL", defaultPrice: 23.50 },
                { id: "ensalada-mediterranea", name: "TUNA FRESH BOWL", defaultPrice: 23.50 },
                { id: "cobb-supreme-bowl", name: "COBB SUPREME BOWL", defaultPrice: 22.50 },
                { id: "crispy-chicken-bowl", name: "CRISPY CHICKEN BOWL", defaultPrice: 22.50 },
                { id: "pasta-power-bowl", name: "PASTA POWER BOWL", defaultPrice: 22.50 },
              ].map((item) => {
                const isSoldOut = !!menuStock[item.id];
                const isSaving = menuStockSaving === item.id;
                const hasDiscount = !!menuDiscounts[item.id];
                const isSavingDiscount = discountSaving === item.id;
                const isSavingPrice = priceSaving === item.id;
                const effectivePrice = menuPrices[item.id] || item.defaultPrice;
                return (
                  <div
                    key={item.id}
                    className={`bg-white rounded-xl border-2 p-5 transition-all ${
                      isSoldOut ? "border-red-600/60 opacity-70" : hasDiscount ? "border-orange-300" : "border-gray-200"
                    }`}
                  >
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <p className="text-gray-800 font-bold text-base">{item.name}</p>
                        {hasDiscount ? (
                          <p className="text-xs mt-0.5">
                            <span className="text-gray-500 line-through">S/ {effectivePrice.toFixed(2)}</span>
                            <span className="text-[#F58424] font-black ml-1.5">S/ {menuDiscounts[item.id].toFixed(2)}</span>
                          </p>
                        ) : (
                          <p className="text-[#F58424] text-sm font-bold">S/ {effectivePrice.toFixed(2)}</p>
                        )}
                        {isSoldOut && <span className="text-red-400 text-xs font-black tracking-widest">AGOTADO</span>}
                      </div>
                      <button
                        onClick={() => toggleMenuStock(item.id, isSoldOut)}
                        disabled={isSaving}
                        className={`px-4 py-2 rounded-lg font-bold text-sm transition-all active:scale-95 ${
                          isSoldOut ? "bg-green-700 hover:bg-green-600 text-white" : "bg-red-700 hover:bg-red-600 text-white"
                        } ${isSaving ? "opacity-50 cursor-not-allowed" : ""}`}
                      >
                        {isSaving ? "..." : isSoldOut ? "Disponible" : "Agotar"}
                      </button>
                    </div>
                    {/* Precio real */}
                    <div className="flex gap-2 pt-3 border-t border-gray-200">
                      <input
                        type="number" step="0.50" min="0.50"
                        placeholder={`Precio real (actual: S/ ${effectivePrice.toFixed(2)})`}
                        value={priceInputs[item.id] || ''}
                        onChange={e => setPriceInputs(prev => ({ ...prev, [item.id]: e.target.value }))}
                        className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-[#F58424] focus:outline-none"
                      />
                      <button
                        onClick={() => savePrice(item.id, item.defaultPrice)}
                        disabled={isSavingPrice}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all bg-[#F58424] hover:bg-orange-600 text-white ${isSavingPrice ? 'opacity-50' : ''}`}
                      >
                        {isSavingPrice ? '...' : '💰 Precio'}
                      </button>
                    </div>
                    {/* Precio oferta */}
                    <div className="flex gap-2 mt-2">
                      <input
                        type="number" step="0.50" min="0" max={effectivePrice - 0.5}
                        placeholder="Precio oferta (menor al real)"
                        value={discountInputs[item.id] || ''}
                        onChange={e => setDiscountInputs(prev => ({ ...prev, [item.id]: e.target.value }))}
                        className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-[#F58424] focus:outline-none"
                      />
                      <button
                        onClick={() => saveDiscount(item.id, effectivePrice)}
                        disabled={isSavingDiscount}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all ${hasDiscount ? 'bg-[#F58424] hover:bg-orange-600' : 'bg-gray-400 hover:bg-gray-500'} text-white ${isSavingDiscount ? 'opacity-50' : ''}`}
                      >
                        {isSavingDiscount ? '...' : hasDiscount ? '🏷️ Actualizar' : '🏷️ Oferta'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* TACOS */}
          <div className="mt-10">
            <h3 className="text-xl font-black text-orange-400 mb-4 flex items-center gap-2">
              🌮 Carta Tacos
            </h3>

            {/* Precio del Dúo */}
            {(() => {
              const duoId = "taco-duo";
              const defaultPrice = 24.90;
              const hasDiscount = !!menuDiscounts[duoId];
              const isSavingDiscount = discountSaving === duoId;
              const isSavingPrice = priceSaving === duoId;
              const effectivePrice = menuPrices[duoId] || defaultPrice;
              return (
                <div className={`bg-white rounded-xl border-2 p-5 mb-6 max-w-md transition-all ${hasDiscount ? "border-orange-500/50" : "border-gray-200"}`}>
                  <p className="text-gray-900 font-bold text-base mb-1">DÚO DE TACOS</p>
                  {hasDiscount ? (
                    <p className="text-sm mb-3">
                      <span className="text-gray-500 line-through">S/ {effectivePrice.toFixed(2)}</span>
                      <span className="text-orange-400 font-black ml-1.5">S/ {menuDiscounts[duoId].toFixed(2)}</span>
                      <span className="text-gray-500 text-xs ml-2">(precio en oferta)</span>
                    </p>
                  ) : (
                    <p className="text-orange-400 text-sm font-bold mb-3">S/ {effectivePrice.toFixed(2)}</p>
                  )}
                  <div className="flex gap-2 pt-3 border-t border-gray-200">
                    <input
                      type="number" step="0.50" min="0.50"
                      placeholder={`Nuevo precio (actual: S/ ${effectivePrice.toFixed(2)})`}
                      value={priceInputs[duoId] || ''}
                      onChange={e => setPriceInputs(prev => ({ ...prev, [duoId]: e.target.value }))}
                      className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-orange-400 focus:outline-none"
                    />
                    <button
                      onClick={() => savePrice(duoId, defaultPrice)}
                      disabled={isSavingPrice}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs bg-orange-700 hover:bg-orange-600 text-white transition-all ${isSavingPrice ? 'opacity-50' : ''}`}
                    >
                      {isSavingPrice ? '...' : '💰 Guardar precio'}
                    </button>
                  </div>
                  <div className="flex gap-2 mt-2">
                    <input
                      type="number" step="0.50" min="0" max={effectivePrice - 0.5}
                      placeholder="Precio oferta (menor al actual)"
                      value={discountInputs[duoId] || ''}
                      onChange={e => setDiscountInputs(prev => ({ ...prev, [duoId]: e.target.value }))}
                      className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-orange-500 focus:outline-none"
                    />
                    <button
                      onClick={() => saveDiscount(duoId, effectivePrice)}
                      disabled={isSavingDiscount}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all ${hasDiscount ? 'bg-orange-600 hover:bg-orange-500' : 'bg-gray-200 hover:bg-gray-600'} text-white ${isSavingDiscount ? 'opacity-50' : ''}`}
                    >
                      {isSavingDiscount ? '...' : hasDiscount ? '🏷️ Actualizar oferta' : '🏷️ Poner oferta'}
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Agotado por sabor */}
            <p className="text-gray-400 text-xs mb-3 uppercase tracking-wide font-bold">Disponibilidad de sabores</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: "santo-crujiente", name: "CRUNCH SUPREME" },
                { id: "tex-dilema",      name: "TEX SUPREME" },
                { id: "santo-bacon",     name: "BACON DELUXE" },
              ].map((item) => {
                const isSoldOut = !!menuStock[item.id];
                const isSaving = menuStockSaving === item.id;
                return (
                  <div key={item.id} className={`bg-white rounded-xl border-2 p-4 flex items-center justify-between transition-all ${isSoldOut ? "border-red-600/60 opacity-70" : "border-orange-700/40"}`}>
                    <div>
                      <p className="text-gray-800 font-bold text-sm">{item.name}</p>
                      {isSoldOut && <span className="text-red-400 text-xs font-black tracking-widest">AGOTADO</span>}
                    </div>
                    <button
                      onClick={() => toggleMenuStock(item.id, isSoldOut)}
                      disabled={isSaving}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all active:scale-95 ${isSoldOut ? "bg-green-700 hover:bg-green-600 text-white" : "bg-red-700 hover:bg-red-600 text-white"} ${isSaving ? "opacity-50 cursor-not-allowed" : ""}`}
                    >
                      {isSaving ? "..." : isSoldOut ? "Disponible" : "Agotar"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* MINI BURGERS */}
          <div className="mt-10">
            <h3 className="text-xl font-black text-pink-400 mb-4 flex items-center gap-2">
              🍔 Mini Burgers
            </h3>

            {/* Precios Dúo y Trío */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-6">
              {[
                { id: "burger-duo",  name: "DÚO MINI BURGERS",  defaultPrice: 19.90 },
                { id: "burger-trio", name: "TRÍO MINI BURGERS", defaultPrice: 23.50 },
              ].map((item) => {
                const hasDiscount = !!menuDiscounts[item.id];
                const isSavingDiscount = discountSaving === item.id;
                const isSavingPrice = priceSaving === item.id;
                const effectivePrice = menuPrices[item.id] || item.defaultPrice;
                return (
                  <div key={item.id} className={`bg-white rounded-xl border-2 p-5 transition-all ${hasDiscount ? "border-pink-500/50" : "border-gray-200"}`}>
                    <p className="text-gray-900 font-bold text-base mb-1">{item.name}</p>
                    {hasDiscount ? (
                      <p className="text-sm mb-3">
                        <span className="text-gray-500 line-through">S/ {effectivePrice.toFixed(2)}</span>
                        <span className="text-pink-400 font-black ml-1.5">S/ {menuDiscounts[item.id].toFixed(2)}</span>
                        <span className="text-gray-500 text-xs ml-2">(precio en oferta)</span>
                      </p>
                    ) : (
                      <p className="text-pink-400 text-sm font-bold mb-3">S/ {effectivePrice.toFixed(2)}</p>
                    )}
                    <div className="flex gap-2 pt-3 border-t border-gray-200">
                      <input
                        type="number" step="0.50" min="0.50"
                        placeholder={`Nuevo precio (actual: S/ ${effectivePrice.toFixed(2)})`}
                        value={priceInputs[item.id] || ''}
                        onChange={e => setPriceInputs(prev => ({ ...prev, [item.id]: e.target.value }))}
                        className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-pink-400 focus:outline-none"
                      />
                      <button
                        onClick={() => savePrice(item.id, item.defaultPrice)}
                        disabled={isSavingPrice}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs bg-pink-700 hover:bg-pink-600 text-white transition-all ${isSavingPrice ? 'opacity-50' : ''}`}
                      >
                        {isSavingPrice ? '...' : '💰 Guardar precio'}
                      </button>
                    </div>
                    <div className="flex gap-2 mt-2">
                      <input
                        type="number" step="0.50" min="0" max={effectivePrice - 0.5}
                        placeholder="Precio oferta (menor al actual)"
                        value={discountInputs[item.id] || ''}
                        onChange={e => setDiscountInputs(prev => ({ ...prev, [item.id]: e.target.value }))}
                        className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-pink-500 focus:outline-none"
                      />
                      <button
                        onClick={() => saveDiscount(item.id, effectivePrice)}
                        disabled={isSavingDiscount}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all ${hasDiscount ? 'bg-pink-600 hover:bg-pink-500' : 'bg-gray-200 hover:bg-gray-600'} text-white ${isSavingDiscount ? 'opacity-50' : ''}`}
                      >
                        {isSavingDiscount ? '...' : hasDiscount ? '🏷️ Actualizar oferta' : '🏷️ Poner oferta'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Disponibilidad por sabor */}
            <p className="text-gray-400 text-xs mb-3 uppercase tracking-wide font-bold">Disponibilidad de sabores</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { id: "santo-smash",         name: "SANTO SMASH" },
                { id: "bacon-pecado",         name: "BACON PECADO" },
                { id: "chicken-grill",        name: "CHICKEN GRILL" },
                { id: "dilema-veggie",        name: "DILEMA VEGGIE" },
                { id: "marina-crunch",        name: "MARINA CRUNCH" },
                { id: "tentacion-tropical",   name: "TENTACIÓN TROPICAL" },
              ].map((flavor) => {
                const isSoldOut = !!menuStock[flavor.id];
                const isSaving = menuStockSaving === flavor.id;
                return (
                  <div key={flavor.id} className={`bg-white rounded-xl border-2 p-4 flex items-center justify-between transition-all ${isSoldOut ? "border-red-600/60 opacity-70" : "border-pink-700/40"}`}>
                    <div>
                      <p className="text-gray-800 font-bold text-sm">{flavor.name}</p>
                      {isSoldOut && <span className="text-red-400 text-xs font-black tracking-widest">AGOTADO</span>}
                    </div>
                    <button
                      onClick={() => toggleMenuStock(flavor.id, isSoldOut)}
                      disabled={isSaving}
                      className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all active:scale-95 ${isSoldOut ? "bg-green-700 hover:bg-green-600 text-white" : "bg-red-700 hover:bg-red-600 text-white"} ${isSaving ? "opacity-50 cursor-not-allowed" : ""}`}
                    >
                      {isSaving ? "..." : isSoldOut ? "Disponible" : "Agotar"}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* COMBOS */}
          <div className="mt-10">
            <h3 className="text-xl font-black text-violet-400 mb-4 flex items-center gap-2">
              🎁 Combos
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[
                { id: "combo-chiguan",      name: "Combo Chiguan",      defaultPrice: 20.00, includes: "4 alitas + Crunch Supreme Taco" },
                { id: "combo-perfecto",     name: "Combo Perfecto",     defaultPrice: 40.00, includes: "Pequeño Dilema + Ensalada FIT" },
                { id: "combo-especial",     name: "Combo Especial",     defaultPrice: 42.00, includes: "Pequeño Dilema + Dúo de Tacos" },
                { id: "combo-alitas",       name: "Combo Alitas",       defaultPrice: 52.00, includes: "Pequeño Dilema + Dúo Dilema" },
                { id: "combo-santo-dilema", name: "Combo Santo Dilema", defaultPrice: 76.00, includes: "Dúo Dilema + Ensalada FIT + Dúo Tacos" },
              ].map((item) => {
                const isSoldOut = !!menuStock[item.id];
                const isSaving = menuStockSaving === item.id;
                const hasDiscount = !!menuDiscounts[item.id];
                const isSavingDiscount = discountSaving === item.id;
                const isSavingPrice = priceSaving === item.id;
                const effectivePrice = menuPrices[item.id] || item.defaultPrice;
                return (
                  <div
                    key={item.id}
                    className={`bg-white rounded-xl border-2 p-5 transition-all ${
                      isSoldOut ? "border-red-600/60 opacity-70" : hasDiscount ? "border-violet-500/50" : "border-violet-700/30"
                    }`}
                  >
                    <div className="flex items-start justify-between mb-1">
                      <div className="flex-1 min-w-0 pr-2">
                        <p className="text-gray-800 font-bold text-base">{item.name}</p>
                        <p className="text-gray-500 text-[10px] mt-0.5">{item.includes}</p>
                        {hasDiscount ? (
                          <p className="text-xs mt-1">
                            <span className="text-gray-500 line-through">S/ {effectivePrice.toFixed(2)}</span>
                            <span className="text-violet-400 font-black ml-1.5">S/ {menuDiscounts[item.id].toFixed(2)}</span>
                          </p>
                        ) : (
                          <p className="text-violet-400 text-sm font-bold mt-1">S/ {effectivePrice.toFixed(2)}</p>
                        )}
                        {isSoldOut && <span className="text-red-400 text-xs font-black tracking-widest">AGOTADO</span>}
                      </div>
                      <button
                        onClick={() => toggleMenuStock(item.id, isSoldOut)}
                        disabled={isSaving}
                        className={`shrink-0 px-3 py-1.5 rounded-lg font-bold text-xs transition-all active:scale-95 ${
                          isSoldOut ? "bg-green-700 hover:bg-green-600 text-white" : "bg-red-700 hover:bg-red-600 text-white"
                        } ${isSaving ? "opacity-50 cursor-not-allowed" : ""}`}
                      >
                        {isSaving ? "..." : isSoldOut ? "Disponible" : "Agotar"}
                      </button>
                    </div>
                    <div className="flex gap-2 pt-3 border-t border-gray-200 mt-3">
                      <input
                        type="number" step="0.50" min="0.50"
                        placeholder={`Precio (actual: S/ ${effectivePrice.toFixed(2)})`}
                        value={priceInputs[item.id] || ""}
                        onChange={e => setPriceInputs(prev => ({ ...prev, [item.id]: e.target.value }))}
                        className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-violet-400 focus:outline-none"
                      />
                      <button
                        onClick={() => savePrice(item.id, item.defaultPrice)}
                        disabled={isSavingPrice}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs bg-violet-700 hover:bg-violet-600 text-white transition-all ${isSavingPrice ? "opacity-50" : ""}`}
                      >
                        {isSavingPrice ? "..." : "💰 Precio"}
                      </button>
                    </div>
                    <div className="flex gap-2 mt-2">
                      <input
                        type="number" step="0.50" min="0" max={effectivePrice - 0.5}
                        placeholder="Precio oferta (menor al real)"
                        value={discountInputs[item.id] || ""}
                        onChange={e => setDiscountInputs(prev => ({ ...prev, [item.id]: e.target.value }))}
                        className="flex-1 bg-gray-100 border border-gray-200 rounded-lg px-3 py-1.5 text-gray-900 text-xs focus:border-violet-500 focus:outline-none"
                      />
                      <button
                        onClick={() => saveDiscount(item.id, effectivePrice)}
                        disabled={isSavingDiscount}
                        className={`px-3 py-1.5 rounded-lg font-bold text-xs transition-all ${hasDiscount ? "bg-violet-600 hover:bg-violet-500" : "bg-gray-200 hover:bg-gray-600"} text-white ${isSavingDiscount ? "opacity-50" : ""}`}
                      >
                        {isSavingDiscount ? "..." : hasDiscount ? "🏷️ Actualizar" : "🏷️ Oferta"}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ) : activeTab === "security" ? (
        <section className="p-6 max-w-5xl mx-auto">
          <div className="flex items-center justify-between mb-6">
            <div>
              <h2 className="text-2xl font-black text-gray-900">Registro de Seguridad</h2>
              <p className="text-sm text-gray-500 mt-1">Eventos de seguridad en tiempo real (últimos 100)</p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={async () => {
                  if (!confirm("¿Revocar TODAS las sesiones activas? Esto cerrará todas las sesiones admin y operador inmediatamente.")) return;
                  const res = await authFetch("/api/auth", { method: "DELETE" });
                  if (res.ok) { alert("Todas las sesiones han sido revocadas. Esta sesión también se cerrará."); localStorage.removeItem("admin_token_v2"); window.location.href = "/admin/login"; }
                  else { alert("Error al revocar sesiones."); }
                }}
                className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-xl text-sm font-bold hover:bg-red-700 transition-all"
              >
                🔐 Revocar Sesiones
              </button>
              <button
                onClick={async () => {
                  setAuditLoading(true);
                  try {
                    const res = await authFetch("/api/audit-log?limit=100");
                    if (res.ok) { const data = await res.json(); setAuditLog(data.entries || []); }
                  } finally { setAuditLoading(false); }
                }}
                className="flex items-center gap-2 px-4 py-2 bg-gray-900 text-white rounded-xl text-sm font-bold hover:bg-gray-700 transition-all"
              >
                {auditLoading ? "Cargando..." : "↻ Actualizar"}
              </button>
            </div>
          </div>

          {/* ── Orders Kill Switch ─────────────────────────────────────────── */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
              <h3 className="font-bold text-gray-800 mb-1">Interruptor de Pedidos Web</h3>
              <p className="text-xs text-gray-500 mb-3">Activa o suspende los pedidos desde el backend sin despliegue. Se registra en auditoría.</p>
              {ordersPaused === null ? (
                <button onClick={async () => { const r = await authFetch("/api/orders-toggle"); if(r.ok){ const d = await r.json(); setOrdersPaused(d.paused); setOrdersPauseMessage(d.message || ""); }}} className="text-sm text-blue-600 font-semibold hover:underline">Cargar estado actual</button>
              ) : (
                <div className="space-y-2">
                  <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-bold ${ordersPaused ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"}`}>
                    <span className={`w-2 h-2 rounded-full ${ordersPaused ? "bg-red-500" : "bg-green-500"}`}></span>
                    {ordersPaused ? "SUSPENDIDOS" : "ACTIVOS"}
                  </div>
                  <input value={ordersPauseMessage} onChange={e => setOrdersPauseMessage(e.target.value)} placeholder="Mensaje para clientes..." className="w-full text-xs border border-gray-200 rounded-lg px-3 py-2 mt-2" />
                  <button onClick={async () => {
                    const newPaused = !ordersPaused;
                    if (!confirm(`¿${newPaused ? "SUSPENDER" : "REACTIVAR"} los pedidos web?`)) return;
                    const r = await authFetch("/api/orders-toggle", { method: "POST", body: JSON.stringify({ paused: newPaused, message: ordersPauseMessage }) });
                    if (r.ok) { const d = await r.json(); setOrdersPaused(d.state.paused); alert(newPaused ? "Pedidos suspendidos." : "Pedidos reactivados."); }
                  }} className={`w-full py-2 rounded-xl text-sm font-bold text-white transition-all ${ordersPaused ? "bg-green-600 hover:bg-green-700" : "bg-red-600 hover:bg-red-700"}`}>
                    {ordersPaused ? "▶ Reactivar Pedidos" : "⏸ Suspender Pedidos"}
                  </button>
                </div>
              )}
            </div>

            <div className="bg-white rounded-2xl border border-gray-200 p-5 shadow-sm">
              <h3 className="font-bold text-gray-800 mb-1">Autenticación MFA (TOTP)</h3>
              <p className="text-xs text-gray-500 mb-3">Autenticación de dos factores con Google/Microsoft Authenticator.</p>
              {mfaEnabled === null ? (
                <button onClick={async () => { const r = await authFetch("/api/mfa"); if(r.ok){ const d = await r.json(); setMfaEnabled(d.enabled); }}} className="text-sm text-blue-600 font-semibold hover:underline">Verificar estado MFA</button>
              ) : mfaEnabled ? (
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-bold bg-green-100 text-green-700 mb-3"><span className="w-2 h-2 rounded-full bg-green-500"></span>MFA ACTIVO</div>
                  <button onClick={async () => {
                    const code = prompt("Ingresa tu código TOTP actual para desactivar MFA:");
                    if (!code) return;
                    const r = await authFetch("/api/mfa", { method: "POST", body: JSON.stringify({ action: "disable", code }) });
                    const d = await r.json();
                    if (r.ok) { setMfaEnabled(false); setMfaMessage("MFA desactivado."); } else { setMfaMessage(d.error || "Error"); }
                  }} className="text-xs text-red-600 hover:underline font-semibold">Desactivar MFA</button>
                  {mfaMessage && <p className="text-xs text-gray-500 mt-1">{mfaMessage}</p>}
                </div>
              ) : mfaSetupData ? (
                <div className="space-y-3">
                  <p className="text-xs text-gray-600 font-semibold">1. Escanea este QR con tu app Authenticator:</p>
                  <img src={mfaSetupData.qrDataUrl} alt="MFA QR" className="w-40 h-40 rounded-lg border" />
                  <p className="text-xs text-gray-600 font-semibold">2. Códigos de respaldo (guárdalos ahora — no se mostrarán de nuevo):</p>
                  <div className="grid grid-cols-2 gap-1">{mfaSetupData.backupCodes.map((c,i) => <span key={i} className="font-mono text-xs bg-gray-100 px-2 py-1 rounded">{c}</span>)}</div>
                  <p className="text-xs text-gray-600 font-semibold">3. Confirma con el código de 6 dígitos:</p>
                  <div className="flex gap-2">
                    <input value={mfaConfirmCode} onChange={e=>setMfaConfirmCode(e.target.value)} placeholder="123456" maxLength={6} className="flex-1 border border-gray-300 rounded-lg px-3 py-2 text-sm font-mono" />
                    <button onClick={async () => {
                      const r = await authFetch("/api/mfa", { method: "POST", body: JSON.stringify({ action: "confirm", code: mfaConfirmCode }) });
                      const d = await r.json();
                      if (r.ok) { setMfaEnabled(true); setMfaSetupData(null); setMfaMessage("MFA activado."); } else { setMfaMessage(d.error || "Código incorrecto"); }
                    }} className="px-4 py-2 bg-green-600 text-white rounded-lg text-sm font-bold hover:bg-green-700">Activar</button>
                  </div>
                  {mfaMessage && <p className="text-xs text-red-500">{mfaMessage}</p>}
                </div>
              ) : (
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-sm font-bold bg-orange-100 text-orange-700 mb-3"><span className="w-2 h-2 rounded-full bg-orange-500"></span>MFA NO CONFIGURADO</div>
                  <button onClick={async () => {
                    const r = await authFetch("/api/mfa", { method: "POST", body: JSON.stringify({ action: "setup" }) });
                    if (r.ok) { const d = await r.json(); setMfaSetupData(d); setMfaMessage(""); }
                  }} className="block w-full py-2 bg-blue-600 text-white rounded-xl text-sm font-bold hover:bg-blue-700 mt-2">Configurar MFA</button>
                </div>
              )}
            </div>
          </div>

          {auditLog.length === 0 && !auditLoading && (
            <div className="text-center py-16 text-gray-400">
              <p className="text-4xl mb-3">🔒</p>
              <p className="font-semibold">Sin eventos registrados</p>
              <p className="text-sm mt-1">Haz clic en "Actualizar" para cargar el registro</p>
            </div>
          )}

          {auditLog.length > 0 && (
            <div className="bg-white rounded-2xl border border-gray-200 overflow-hidden shadow-sm">
              <table className="w-full text-sm">
                <thead className="bg-gray-50 border-b border-gray-200">
                  <tr>
                    <th className="text-left px-4 py-3 font-bold text-gray-500 text-xs uppercase">Hora</th>
                    <th className="text-left px-4 py-3 font-bold text-gray-500 text-xs uppercase">Evento</th>
                    <th className="text-left px-4 py-3 font-bold text-gray-500 text-xs uppercase">IP</th>
                    <th className="text-left px-4 py-3 font-bold text-gray-500 text-xs uppercase">Usuario</th>
                    <th className="text-left px-4 py-3 font-bold text-gray-500 text-xs uppercase">Detalle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {auditLog.map((entry, idx) => {
                    const isBad = ["LOGIN_FAILURE","LOGIN_BLOCKED","PRICE_TAMPER","RATE_LIMIT_PHONE","RATE_LIMIT_IP","UNAUTHORIZED_ACCESS"].includes(entry.event);
                    const isGood = entry.event === "LOGIN_SUCCESS";
                    return (
                      <tr key={idx} className={`${isBad ? "bg-red-50" : isGood ? "bg-green-50" : ""} hover:bg-gray-50 transition-colors`}>
                        <td className="px-4 py-3 text-xs font-mono text-gray-500 whitespace-nowrap">{entry.ts?.slice(0,19).replace("T"," ")}</td>
                        <td className="px-4 py-3">
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold ${
                            isBad ? "bg-red-100 text-red-700" :
                            isGood ? "bg-green-100 text-green-700" :
                            "bg-gray-100 text-gray-600"
                          }`}>{entry.event}</span>
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-gray-600">{entry.ip || "-"}</td>
                        <td className="px-4 py-3 text-xs text-gray-600">{entry.user || "-"}</td>
                        <td className="px-4 py-3 text-xs text-gray-500 max-w-xs truncate">{entry.meta ? JSON.stringify(entry.meta) : "-"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : activeTab === "ventas" ? (
        <section className="flex-1 overflow-hidden h-full">
          <VentaRapida
            authFetch={authFetch}
            onSaleCreated={() => setActiveTab("ventas-historial")}
          />
        </section>
      ) : activeTab === "ventas-historial" ? (
        <section className="flex-1 overflow-hidden h-full">
          <HistorialVentas
            authFetch={authFetch}
            onNewVenta={() => setActiveTab("ventas")}
          />
        </section>
      ) : null}

      {/* ==================== MODAL DE INVENTARIO (GLOBAL) ==================== */}
      {showInventoryModal && (
        <div className="fixed inset-0 bg-black/50 flex items-end sm:items-center justify-center z-[100] p-0 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full sm:max-w-2xl max-h-[96vh] overflow-y-auto shadow-2xl">

            {/* Header */}
            <div className="sticky top-0 bg-white border-b border-gray-100 px-6 py-4 flex items-center justify-between z-10">
              <div>
                <h3 className="text-base font-bold text-gray-900">Registrar gasto</h3>
                <p className="text-xs text-gray-400 mt-0.5">
                  {({
                    operativos: "Insumos y materiales de operación",
                    fijos: "Alquiler, servicios y gastos recurrentes",
                    personal: "Salarios y pagos a empleados",
                    marketing: "Publicidad, promociones y canjes",
                  } as Record<string,string>)[inventoryForm.category] || "Selecciona el tipo de gasto"}
                </p>
              </div>
              <button
                onClick={() => {
                  setShowInventoryModal(false);
                  setInventoryForm({ supplier: "", supplierRuc: "", supplierPhone: "", paymentMethod: "plin-yape", category: "operativos", receivedInStock: true, items: [newLineItem()], totalAmount: 0, purchaseDate: new Date().toISOString().split("T")[0] });
                  setProductSearchTerms([""]);
                  setActiveDropdownIndex(null);
                  setQuickSupplyIdx(null);
                }}
                className="w-8 h-8 flex items-center justify-center rounded-full bg-gray-100 hover:bg-gray-200 text-gray-500 text-sm font-bold transition-all"
              >
                ✕
              </button>
            </div>

            <div className="px-6 py-5 space-y-5">

              {/* TIPO DE GASTO */}
              <div>
                <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide mb-3">Tipo de gasto</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {([
                    { value: "operativos", label: "Operativos", desc: "Insumos", icon: "🛒" },
                    { value: "fijos", label: "Fijos", desc: "Alquiler, luz", icon: "🏢" },
                    { value: "personal", label: "Personal", desc: "Salarios", icon: "👥" },
                    { value: "marketing", label: "Marketing", desc: "Publicidad", icon: "📢" },
                  ] as const).map(cat => (
                    <button
                      key={cat.value}
                      onClick={() => { setInventoryForm({ ...inventoryForm, category: cat.value, receivedInStock: cat.value === "operativos", items: [newLineItem()], totalAmount: 0 }); setProductSearchTerms([""]); setQuickSupplyIdx(null); }}
                      className={`p-3 rounded-xl border-2 text-left transition-all ${
                        inventoryForm.category === cat.value
                          ? "border-gray-900 bg-gray-50"
                          : "border-gray-100 hover:border-gray-300 bg-white"
                      }`}
                    >
                      <div className="text-xl mb-1">{cat.icon}</div>
                      <p className="text-xs font-bold text-gray-900">{cat.label}</p>
                      <p className="text-xs text-gray-400">{cat.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* INFO BASE */}
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-3 sm:col-span-1">
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5">
                    {inventoryForm.category === "personal" ? "Nombre del empleado" : "Proveedor / A quién le pagaste"}
                  </label>
                  <input
                    type="text"
                    value={inventoryForm.supplier}
                    onChange={(e) => setInventoryForm({ ...inventoryForm, supplier: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                    placeholder={inventoryForm.category === "personal" ? "NOMBRE COMPLETO" : "MERCADO, WONG..."}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5">Fecha</label>
                  <input
                    type="date"
                    value={inventoryForm.purchaseDate}
                    onChange={(e) => setInventoryForm({ ...inventoryForm, purchaseDate: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [color-scheme:light]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-gray-500 mb-1.5">Pago</label>
                  <select
                    value={inventoryForm.paymentMethod}
                    onChange={(e) => setInventoryForm({ ...inventoryForm, paymentMethod: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                  >
                    <option value="plin-yape">Plin / Yape</option>
                    <option value="efectivo">Efectivo</option>
                    <option value="transferencia">Transferencia</option>
                    <option value="tarjeta">Tarjeta</option>
                  </select>
                </div>
              </div>

              {/* ===== OPERATIVOS ===== */}
              {inventoryForm.category === "operativos" && (
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Productos comprados</p>
                    <button
                      onClick={addInventoryItem}
                      className="text-xs font-bold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg transition-all"
                    >
                      + Añadir fila
                    </button>
                  </div>
                  <div className="grid grid-cols-[1fr_64px_80px_88px_28px] gap-2 px-1 mb-1">
                    <p className="text-xs font-semibold text-gray-400">Producto</p>
                    <p className="text-xs font-semibold text-gray-400 text-center">Cant.</p>
                    <p className="text-xs font-semibold text-gray-400 text-center">Unidad</p>
                    <p className="text-xs font-semibold text-gray-400 text-right">Total S/</p>
                    <span />
                  </div>
                  <div className="space-y-2">
                    {inventoryForm.items.map((item, idx) => {
                      const normStr = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
                      const searchTerm = productSearchTerms[idx] || "";
                      const q = normStr(searchTerm);
                      const matchingSupplies = q.length > 0 ? supplies.filter(s => normStr(s.name).includes(q)) : supplies;
                      const hasSupply = !!(item as any).supplyId;
                      const linkedSupply = hasSupply ? supplies.find(s => s.id === (item as any).supplyId) : null;
                      const unitsIn = item.quantity * Math.max(item.volume || 1, 1);
                      return (
                        <div key={idx} className="space-y-1">
                          <div className="grid grid-cols-[1fr_64px_80px_88px_28px] gap-2 items-start">
                            {/* Supply autocomplete */}
                            <div className="relative">
                              <input
                                type="text"
                                value={searchTerm}
                                onChange={(e) => {
                                  const terms = [...productSearchTerms]; terms[idx] = e.target.value; setProductSearchTerms(terms);
                                  updateInventoryItem(idx, "supplyId", "");
                                  updateInventoryItem(idx, "productName", e.target.value.toUpperCase());
                                  setActiveDropdownIndex(idx);
                                  setQuickSupplyIdx(null);
                                }}
                                onFocus={() => setActiveDropdownIndex(idx)}
                                onBlur={() => setTimeout(() => setActiveDropdownIndex(null), 200)}
                                className={`w-full px-3 py-2 text-sm rounded-lg bg-white border ${hasSupply ? "border-green-400" : "border-gray-200"} text-gray-900 focus:border-[#F58424] focus:outline-none pr-7`}
                                placeholder="Buscar insumo..."
                              />
                              {hasSupply && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-green-500 text-xs font-bold pointer-events-none">✓</span>}
                              {activeDropdownIndex === idx && (
                                <div className="absolute z-30 left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-lg shadow-xl max-h-44 overflow-y-auto">
                                  {matchingSupplies.slice(0, 8).map(s => (
                                    <button key={s.id} onMouseDown={() => {
                                      updateInventoryItem(idx, "supplyId", s.id);
                                      updateInventoryItem(idx, "productName", s.name);
                                      const terms = [...productSearchTerms]; terms[idx] = s.name; setProductSearchTerms(terms);
                                      setActiveDropdownIndex(null);
                                    }} className="w-full px-3 py-2 text-sm text-left hover:bg-orange-50 text-gray-800 flex items-center gap-2">
                                      <span className="text-orange-400">📦</span>
                                      <span className="flex-1">{s.name}</span>
                                      <span className="text-xs text-gray-400 shrink-0">{s.available} {s.unit}</span>
                                    </button>
                                  ))}
                                  {matchingSupplies.length === 0 && (
                                    <div className="px-3 py-2 text-xs text-gray-400 italic">Sin coincidencias</div>
                                  )}
                                  <button onMouseDown={() => { setQuickSupplyIdx(idx); setQuickSupplyUnit("unidades"); setActiveDropdownIndex(null); }}
                                    className="w-full px-3 py-2 text-xs text-left text-[#F58424] hover:bg-orange-50 border-t border-gray-100 font-bold">
                                    + Crear &ldquo;{searchTerm || "nuevo insumo"}&rdquo;
                                  </button>
                                </div>
                              )}
                            </div>
                            <input type="number" step="1" min="0"
                              value={item.quantity === 0 ? "" : item.quantity}
                              onChange={(e) => updateInventoryItem(idx, "quantity", parseInt(e.target.value) || 0)}
                              className="w-full px-2 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 text-center focus:border-[#F58424] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              placeholder="1" />
                            <select value={item.unit} onChange={(e) => updateInventoryItem(idx, "unit", e.target.value)}
                              className="w-full px-2 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none">
                              <option value="KG">KG</option>
                              <option value="UNIDAD">UND</option>
                              <option value="PAQUETE">PKT</option>
                              <option value="CAJA">CAJA</option>
                              <option value="BOLSA">BOLSA</option>
                              <option value="LITRO">LTR</option>
                              <option value="CIENTO">CIEN</option>
                            </select>
                            <input type="number" step="0.01" min="0"
                              value={item.unitCost === 0 ? "" : item.unitCost}
                              onChange={(e) => updateInventoryItem(idx, "unitCost", parseFloat(e.target.value) || 0)}
                              className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 text-right focus:border-[#F58424] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                              placeholder="0.00" />
                            {inventoryForm.items.length > 1 ? (
                              <button onClick={() => removeInventoryItem(idx)}
                                className="w-7 h-7 flex items-center justify-center rounded-lg bg-red-50 hover:bg-red-100 text-red-400 hover:text-red-600 text-xs font-bold transition-all">✕</button>
                            ) : <span />}
                          </div>
                          {/* Quick create inline */}
                          {quickSupplyIdx === idx && (
                            <div className="p-3 bg-blue-50 border border-blue-200 rounded-lg flex flex-wrap items-center gap-2 text-sm">
                              <span className="text-blue-700 font-semibold text-xs shrink-0">Crear insumo:</span>
                              <span className="text-gray-700 font-medium text-xs shrink-0">{searchTerm}</span>
                              <select value={quickSupplyUnit} onChange={e => setQuickSupplyUnit(e.target.value)}
                                className="px-2 py-1 text-xs rounded border border-blue-200 bg-white">
                                {["unidades","gramos","kilogramos","mililitros","litros","porciones","paquetes"].map(u => (
                                  <option key={u} value={u}>{u}</option>
                                ))}
                              </select>
                              <button disabled={quickSupplySaving} onMouseDown={async () => {
                                setQuickSupplySaving(true);
                                try {
                                  const res = await fetch("/api/supplies", {
                                    method: "POST", headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({ name: searchTerm, unit: quickSupplyUnit, initialQty: 0, minimum: 0 }),
                                  });
                                  if (res.ok) {
                                    const newS = await res.json();
                                    await loadSupplies();
                                    updateInventoryItem(idx, "supplyId", newS.id);
                                    updateInventoryItem(idx, "productName", newS.name);
                                    const terms = [...productSearchTerms]; terms[idx] = newS.name; setProductSearchTerms(terms);
                                    setQuickSupplyIdx(null);
                                  }
                                } finally { setQuickSupplySaving(false); }
                              }} className="px-3 py-1 bg-blue-600 text-white rounded text-xs font-bold hover:bg-blue-700 disabled:opacity-50 ml-auto">
                                {quickSupplySaving ? "..." : "Crear"}
                              </button>
                              <button onMouseDown={() => setQuickSupplyIdx(null)} className="px-2 py-1 text-gray-400 hover:text-gray-600 text-xs">✕</button>
                            </div>
                          )}
                          {/* Conversion hint: volume > 1 */}
                          {hasSupply && item.volume > 1 && item.quantity > 0 && (
                            <p className="text-xs text-green-600 ml-1">→ {unitsIn} {linkedSupply?.unit || "unidades"} al inventario</p>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {/* Compra recibida toggle */}
                  <label className={`flex items-center gap-3 px-3 py-2.5 rounded-xl border-2 cursor-pointer transition-all mt-3 ${inventoryForm.receivedInStock ? "border-green-400 bg-green-50" : "border-gray-200 bg-white"}`}>
                    <input type="checkbox" checked={inventoryForm.receivedInStock}
                      onChange={(e) => setInventoryForm({ ...inventoryForm, receivedInStock: e.target.checked })}
                      className="w-4 h-4 accent-green-600" />
                    <div className="flex-1">
                      <p className="text-sm font-bold text-gray-800">Compra recibida</p>
                      <p className="text-xs text-gray-400">Actualiza el inventario al guardar · Independiente del pago</p>
                    </div>
                    {inventoryForm.receivedInStock && <span className="text-green-500 font-bold text-sm">✓</span>}
                  </label>
                </div>
              )}

              {/* ===== FIJOS ===== */}
              {inventoryForm.category === "fijos" && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Concepto</p>
                  <div className="flex flex-wrap gap-2">
                    {["ALQUILER", "LUZ", "AGUA", "GAS", "INTERNET", "TELÉFONO", "OTRO"].map(opt => (
                      <button
                        key={opt}
                        onClick={() => {
                          const newItems = [...inventoryForm.items];
                          newItems[0] = { ...newItems[0], productName: opt, unit: "SERVICIO", quantity: 1, volume: 1 };
                          setInventoryForm({ ...inventoryForm, items: newItems });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${
                          inventoryForm.items[0]?.productName === opt
                            ? "bg-[#F58424] text-white border-[#F58424]"
                            : "bg-white text-gray-600 border-gray-200 hover:border-gray-400"
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                  {inventoryForm.items[0]?.productName === "OTRO" && (
                    <input
                      type="text"
                      value={(inventoryForm.items[0] as any)?.category || ""}
                      onChange={(e) => {
                        const newItems = [...inventoryForm.items];
                        (newItems[0] as any).category = e.target.value.toUpperCase();
                        setInventoryForm({ ...inventoryForm, items: newItems });
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                      placeholder="Describe el gasto..."
                    />
                  )}
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-1.5">Monto (S/)</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={inventoryForm.items[0]?.unitCost === 0 ? "" : inventoryForm.items[0]?.unitCost}
                      onChange={(e) => {
                        const amount = parseFloat(e.target.value) || 0;
                        const newItems = [...inventoryForm.items];
                        newItems[0] = { ...newItems[0], unitCost: amount, total: amount };
                        setInventoryForm({ ...inventoryForm, items: newItems, totalAmount: amount });
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                      placeholder="0.00"
                    />
                  </div>
                </div>
              )}

              {/* ===== PERSONAL ===== */}
              {inventoryForm.category === "personal" && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Detalle del pago</p>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1.5">Días trabajados</label>
                      <input
                        type="number"
                        min="0"
                        value={inventoryForm.items[0]?.quantity === 0 ? "" : inventoryForm.items[0]?.quantity}
                        onChange={(e) => {
                          const days = parseInt(e.target.value) || 0;
                          const dailyRate = inventoryForm.items[0]?.unitCost || 0;
                          const newItems = [...inventoryForm.items];
                          newItems[0] = { ...newItems[0], quantity: days, unit: "DÍA", volume: 1, total: days * dailyRate };
                          setInventoryForm({ ...inventoryForm, items: newItems, totalAmount: days * dailyRate });
                        }}
                        className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        placeholder="0"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1.5">Pago por día (S/)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={inventoryForm.items[0]?.unitCost === 0 ? "" : inventoryForm.items[0]?.unitCost}
                        onChange={(e) => {
                          const dailyRate = parseFloat(e.target.value) || 0;
                          const days = inventoryForm.items[0]?.quantity || 0;
                          const newItems = [...inventoryForm.items];
                          newItems[0] = { ...newItems[0], unitCost: dailyRate, unit: "DÍA", volume: 1, total: days * dailyRate };
                          setInventoryForm({ ...inventoryForm, items: newItems, totalAmount: days * dailyRate });
                        }}
                        className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        placeholder="0.00"
                      />
                    </div>
                  </div>
                  {(inventoryForm.items[0]?.quantity || 0) > 0 && (inventoryForm.items[0]?.unitCost || 0) > 0 && (
                    <div className="bg-gray-50 rounded-xl px-4 py-3 flex justify-between items-center">
                      <span className="text-xs text-gray-500">{inventoryForm.items[0]?.quantity} días × S/ {(inventoryForm.items[0]?.unitCost || 0).toFixed(2)}</span>
                      <span className="text-base font-black text-gray-900">S/ {inventoryForm.totalAmount.toFixed(2)}</span>
                    </div>
                  )}
                </div>
              )}

              {/* ===== MARKETING ===== */}
              {inventoryForm.category === "marketing" && (
                <div className="space-y-3">
                  <p className="text-xs font-semibold text-gray-400 uppercase tracking-wide">Detalle</p>
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-1.5">Descripción</label>
                    <input
                      type="text"
                      value={inventoryForm.items[0]?.productName || ""}
                      onChange={(e) => {
                        const newItems = [...inventoryForm.items];
                        newItems[0] = { ...newItems[0], productName: e.target.value.toUpperCase(), unit: "CAMPAÑA", quantity: 1, volume: 1 };
                        setInventoryForm({ ...inventoryForm, items: newItems });
                      }}
                      className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none"
                      placeholder="Instagram Ads, canje influencer, flyers..."
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-500 mb-1.5">Tipo</label>
                    <div className="flex gap-2">
                      {(["PAGO", "CANJE"] as const).map(tipo => (
                        <button
                          key={tipo}
                          onClick={() => {
                            const newItems = [...inventoryForm.items];
                            (newItems[0] as any).category = tipo;
                            setInventoryForm({ ...inventoryForm, items: newItems });
                          }}
                          className={`flex-1 py-2 rounded-lg text-xs font-bold border transition-all ${
                            (inventoryForm.items[0] as any)?.category === tipo
                              ? "bg-[#F58424] text-white border-[#F58424]"
                              : "bg-white text-gray-600 border-gray-200 hover:border-gray-400"
                          }`}
                        >
                          {tipo === "PAGO" ? "Pago en efectivo / transferencia" : "Canje por menús"}
                        </button>
                      ))}
                    </div>
                  </div>
                  {(inventoryForm.items[0] as any)?.category === "PAGO" && (
                    <div>
                      <label className="block text-xs font-semibold text-gray-500 mb-1.5">Monto pagado (S/)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={inventoryForm.items[0]?.unitCost === 0 ? "" : inventoryForm.items[0]?.unitCost}
                        onChange={(e) => {
                          const amount = parseFloat(e.target.value) || 0;
                          const newItems = [...inventoryForm.items];
                          newItems[0] = { ...newItems[0], unitCost: amount, total: amount };
                          setInventoryForm({ ...inventoryForm, items: newItems, totalAmount: amount });
                        }}
                        className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        placeholder="0.00"
                      />
                    </div>
                  )}
                  {(inventoryForm.items[0] as any)?.category === "CANJE" && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 mb-1.5">Cant. menús entregados</label>
                        <input
                          type="number"
                          min="0"
                          value={inventoryForm.items[0]?.quantity === 0 ? "" : inventoryForm.items[0]?.quantity}
                          onChange={(e) => {
                            const qty = parseInt(e.target.value) || 0;
                            const cost = inventoryForm.items[0]?.unitCost || 0;
                            const newItems = [...inventoryForm.items];
                            newItems[0] = { ...newItems[0], quantity: qty, total: qty * cost };
                            setInventoryForm({ ...inventoryForm, items: newItems, totalAmount: qty * cost });
                          }}
                          className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          placeholder="0"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-gray-500 mb-1.5">Costo por menú (S/)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          value={inventoryForm.items[0]?.unitCost === 0 ? "" : inventoryForm.items[0]?.unitCost}
                          onChange={(e) => {
                            const cost = parseFloat(e.target.value) || 0;
                            const qty = inventoryForm.items[0]?.quantity || 0;
                            const newItems = [...inventoryForm.items];
                            newItems[0] = { ...newItems[0], unitCost: cost, total: qty * cost };
                            setInventoryForm({ ...inventoryForm, items: newItems, totalAmount: qty * cost });
                          }}
                          className="w-full px-3 py-2 text-sm rounded-lg bg-white border border-gray-200 text-gray-900 focus:border-[#F58424] focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                          placeholder="0.00"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TOTAL + GUARDAR */}
              <div className="border-t border-gray-100 pt-4">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <p className="text-xs text-gray-400">Total a registrar</p>
                    {inventoryForm.category === "operativos" && (
                      <p className="text-xs text-gray-400">{inventoryForm.items.length} producto{inventoryForm.items.length !== 1 ? "s" : ""}</p>
                    )}
                  </div>
                  <p className="text-3xl font-black text-gray-900">S/ {inventoryForm.totalAmount.toFixed(2)}</p>
                </div>
                <div className="flex gap-3">
                  <button
                    onClick={() => {
                      setShowInventoryModal(false);
                      setInventoryForm({ supplier: "", supplierRuc: "", supplierPhone: "", paymentMethod: "plin-yape", category: "operativos", receivedInStock: true, items: [newLineItem()], totalAmount: 0, purchaseDate: new Date().toISOString().split("T")[0] });
                      setProductSearchTerms([""]);
                      setActiveDropdownIndex(null);
                      setQuickSupplyIdx(null);
                    }}
                    className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-3 text-sm rounded-xl font-bold transition-all"
                  >
                    Cancelar
                  </button>
                  <button
                    onClick={handleCreateInventory}
                    className="flex-1 bg-[#F58424] hover:bg-orange-600 text-white px-8 py-3 text-sm rounded-xl font-bold transition-all"
                  >
                    Guardar gasto
                  </button>
                </div>
              </div>

            </div>
          </div>
        </div>
      )}


      {/* Modal de Edición de Compra */}
      {showInventoryEditModal && editingPurchase && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[100] p-4">
          <div className="bg-white rounded-xl border-2 border-amber-500 p-4 max-w-5xl w-full max-h-[95vh] overflow-y-auto">
            <h3 className="text-xl font-black text-amber-400 mb-3">✏️ Editar Compra</h3>

            {/* Información Compacta en Grid */}
            <div className="grid grid-cols-1 md:grid-cols-5 gap-3 mb-3">
              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">RUC</label>
                <input
                  type="text"
                  defaultValue={editingPurchase.supplierRuc}
                  onChange={(e) => setEditingPurchase({ ...editingPurchase, supplierRuc: e.target.value })}
                  className="w-full px-2 py-1.5 text-sm rounded bg-white border border-gray-200 text-gray-900 focus:border-amber-400 focus:outline-none"
                  placeholder="20123456789"
                  maxLength={11}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-amber-400 mb-1">Nombre del proveedor *</label>
                <input
                  type="text"
                  defaultValue={editingPurchase.supplier}
                  onChange={(e) => setEditingPurchase({ ...editingPurchase, supplier: e.target.value.toUpperCase() })}
                  className="w-full px-2 py-1.5 text-sm rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none"
                  placeholder="Nombre proveedor"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-gray-400 mb-1">Teléfono</label>
                <input
                  type="tel"
                  defaultValue={editingPurchase.supplierPhone}
                  onChange={(e) => {
                    const value = e.target.value.replace(/\D/g, '');
                    setEditingPurchase({ ...editingPurchase, supplierPhone: value });
                  }}
                  className="w-full px-2 py-1.5 text-sm rounded bg-white border border-gray-200 text-gray-900 focus:border-amber-400 focus:outline-none"
                  maxLength={9}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-amber-400 mb-1">Fecha de compra *</label>
                <input
                  type="date"
                  defaultValue={editingPurchase.purchaseDate}
                  onChange={(e) => setEditingPurchase({ ...editingPurchase, purchaseDate: e.target.value })}
                  className="w-full px-2 py-1.5 text-sm rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none [color-scheme:light]"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-amber-400 mb-1">Método de pago *</label>
                <select
                  defaultValue={editingPurchase.paymentMethod}
                  onChange={(e) => setEditingPurchase({ ...editingPurchase, paymentMethod: e.target.value })}
                  className="w-full px-2 py-1.5 text-sm rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none"
                >
                  <option value="plin-yape">📱 Plin / Yape</option>
                  <option value="efectivo">💵 Efectivo</option>
                  <option value="transferencia">🏦 Transferencia</option>
                  <option value="tarjeta">💳 Tarjeta</option>
                </select>
              </div>
            </div>

            {/* Categoría del registro */}
            <div className="mb-3">
              <label className="block text-xs font-bold text-amber-400 mb-1">Categoría *</label>
              <div className="flex gap-2 flex-wrap">
                {[
                  { value: "operativos", label: "Operativos" },
                  { value: "fijos",      label: "Fijos"      },
                  { value: "personal",   label: "Personal"   },
                  { value: "marketing",  label: "Marketing"  },
                ].map(cat => (
                  <button
                    key={cat.value}
                    onClick={() => setEditingPurchase({ ...editingPurchase, category: cat.value })}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-all ${
                      (editingPurchase.category || "operativos") === cat.value
                        ? "bg-[#F58424] text-white border-[#F58424]"
                        : "bg-white text-gray-600 border-gray-200 hover:border-gray-400"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
                {!["operativos","fijos","personal","marketing"].includes(editingPurchase.category || "") && (
                  <span className="px-3 py-1.5 rounded-lg text-xs font-bold border border-amber-300 bg-amber-50 text-amber-700">
                    Sin clasificar → selecciona una categoría
                  </span>
                )}
              </div>
            </div>

            {/* Lista de Artículos */}
            <div className="mb-3">
              <div className="flex justify-between items-center mb-3">
                <h4 className="text-sm font-bold text-gray-800">📋 Artículos</h4>
              </div>

              {/* Encabezados de columnas */}
              <div className="bg-gray-100 rounded-lg p-2 mb-2">
                <div className="grid grid-cols-12 gap-2">
                  <div className="col-span-3">
                    <p className="text-xs font-bold text-amber-400">Producto</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-xs font-bold text-amber-400">Categoría</p>
                  </div>
                  <div className="col-span-1">
                    <p className="text-xs font-bold text-amber-400 text-center">Compra</p>
                  </div>
                  <div className="col-span-1">
                    <p className="text-xs font-bold text-amber-400">Und.</p>
                  </div>
                  <div className="col-span-1">
                    <p className="text-xs font-bold text-gray-500 text-center" title="Contenido por unidad de compra">x</p>
                  </div>
                  <div className="col-span-1">
                    <p className="text-xs font-bold text-gray-500 text-center" title="Stock total que ingresa">= Stock</p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-xs font-bold text-amber-400">Costo S/</p>
                  </div>
                  <div className="col-span-1">
                    <p className="text-xs font-bold text-amber-400">Total S/</p>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pr-1">
                {editingPurchase.items.map((item: any, idx: number) => (
                  <div key={idx} className="bg-gray-100 rounded p-2 border border-amber-500/20">
                    <div className="grid grid-cols-12 gap-2 items-center">
                      {/* Producto */}
                      <div className="col-span-12 md:col-span-3">
                        <input
                          type="text"
                          defaultValue={item.productName || ""}
                          onChange={(e) => {
                            const newItems = [...editingPurchase.items];
                            newItems[idx].productName = e.target.value.toUpperCase();
                            setEditingPurchase({ ...editingPurchase, items: newItems });
                          }}
                          className="w-full px-2 py-1.5 text-xs rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none"
                        />
                      </div>

                      {/* Categoría */}
                      <div className="col-span-12 md:col-span-2">
                        <select
                          defaultValue={item.category || ""}
                          onChange={(e) => {
                            const newItems = [...editingPurchase.items];
                            newItems[idx].category = e.target.value;
                            setEditingPurchase({ ...editingPurchase, items: newItems });
                          }}
                          className="w-full px-2 py-1.5 text-xs rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none"
                        >
                          <option value="">-- Tipo --</option>
                          <option value="INSUMO">🥘 INSUMO</option>
                          <option value="EMPAQUE">📦 EMPAQUE</option>
                          <option value="SERVICIO">⚡ SERVICIO</option>
                          <option value="UTENCILIO">🔧 UTENCILIO</option>
                        </select>
                      </div>

                      {/* Cantidad Comprada */}
                      <div className="col-span-3 md:col-span-1">
                        <input
                          type="number"
                          step="1"
                          defaultValue={item.quantity}
                          onChange={(e) => {
                            const newItems = [...editingPurchase.items];
                            const quantity = parseInt(e.target.value) || 0;
                            newItems[idx].quantity = quantity;
                            newItems[idx].total = quantity * newItems[idx].unitCost;
                            setEditingPurchase({ ...editingPurchase, items: newItems, totalAmount: newItems.reduce((sum, i) => sum + i.total, 0) });
                          }}
                          className="w-full px-2 py-1.5 text-xs rounded bg-white border border-amber-200 text-gray-900 text-center focus:border-amber-400 focus:outline-none font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </div>

                      {/* Unidad de Compra */}
                      <div className="col-span-4 md:col-span-1">
                        <select
                          defaultValue={item.unit}
                          onChange={(e) => {
                            const newItems = [...editingPurchase.items];
                            newItems[idx].unit = e.target.value;
                            setEditingPurchase({ ...editingPurchase, items: newItems });
                          }}
                          className="w-full px-1 py-1.5 text-xs rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none"
                        >
                          <option value="">-</option>
                          <option value="PAQUETE">PKT</option>
                          <option value="CAJA">CAJA</option>
                          <option value="BOLSA">BOLSA</option>
                          <option value="KG">KG</option>
                          <option value="UNIDAD">UND</option>
                          <option value="CIENTO">CIEN</option>
                        </select>
                      </div>

                      {/* Multiplicador (Contenido por unidad) */}
                      <div className="col-span-2 md:col-span-1">
                        <input
                          type="number"
                          step="1"
                          defaultValue={item.volume || 1}
                          onChange={(e) => {
                            const newItems = [...editingPurchase.items];
                            newItems[idx].volume = parseInt(e.target.value) || 1;
                            setEditingPurchase({ ...editingPurchase, items: newItems });
                          }}
                          title="Contenido por unidad. Ej: Si cada paquete tiene 100 bolsas, escribe 100"
                          className="w-full px-2 py-1.5 text-xs rounded bg-orange-50 border border-orange-200 text-gray-800 text-center focus:border-[#F58424] focus:outline-none font-bold [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </div>

                      {/* Stock Total (Auto-calculado) */}
                      <div className="col-span-3 md:col-span-1">
                        <div className="w-full px-2 py-1.5 text-xs rounded bg-orange-50 border border-orange-200 text-[#F58424] text-center font-black">
                          {(item.quantity * (item.volume || 1)).toLocaleString()}
                        </div>
                      </div>

                      {/* Costo Unitario */}
                      <div className="col-span-6 md:col-span-2">
                        <input
                          type="number"
                          step="0.01"
                          defaultValue={item.unitCost}
                          onChange={(e) => {
                            const newItems = [...editingPurchase.items];
                            const unitCost = parseFloat(e.target.value) || 0;
                            newItems[idx].unitCost = unitCost;
                            newItems[idx].total = newItems[idx].quantity * unitCost;
                            setEditingPurchase({ ...editingPurchase, items: newItems, totalAmount: newItems.reduce((sum, i) => sum + i.total, 0) });
                          }}
                          className="w-full px-2 py-1.5 text-xs rounded bg-white border border-amber-200 text-gray-900 focus:border-amber-400 focus:outline-none [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
                        />
                      </div>

                      {/* Total */}
                      <div className="col-span-6 md:col-span-1">
                        <div className="w-full px-2 py-1.5 text-xs rounded bg-amber-900/30 border border-amber-500/50 text-amber-400 font-black text-right">
                          {item.total.toFixed(2)}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Total */}
            <div className="bg-gradient-to-r from-amber-500/10 to-orange-500/10 rounded-lg p-3 border-2 border-amber-500/50 mb-3">
              <div className="flex justify-between items-center">
                <div>
                  <p className="text-xs text-gray-400">Total de la Compra</p>
                  <p className="text-xs text-gray-500">{editingPurchase.items.length} item(s)</p>
                </div>
                <div className="text-right">
                  <p className="text-2xl font-black text-amber-400">
                    S/ {editingPurchase.totalAmount.toFixed(2)}
                  </p>
                  <p className="text-xs text-gray-400">{editingPurchase.paymentMethod}</p>
                </div>
              </div>
            </div>

            {/* "Registrar recepción" — solo si es operativos y aún no recibida */}
            {editingPurchase.category === "operativos" && !editingPurchase.receivedInStock && (
              <div className="mb-3 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                <p className="text-xs font-semibold text-blue-700 mb-2">Esta compra aún no actualizó el inventario.</p>
                <button
                  onClick={async () => {
                    // Step 1: Persist lineIds for any items that lack them (server-confirmed identity)
                    // Uses server state; falls back to in-memory lineIds if assign-lineids fails.
                    let serverItems: any[] = editingPurchase.items || [];
                    try {
                      const assignRes = await fetch("/api/inventory/assign-lineids", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ purchaseId: editingPurchase.id }),
                      });
                      if (assignRes.ok) {
                        const { items: persistedItems } = await assignRes.json();
                        serverItems = persistedItems;
                        // Sync in-memory state with server-confirmed lineIds
                        setEditingPurchase((prev: any) => ({ ...prev, items: persistedItems }));
                      }
                    } catch (e) {
                      console.warn("assign-lineids failed, using in-memory items:", e);
                    }

                    const itemsWithSupply = serverItems.filter((it: any) => it.supplyId);
                    if (itemsWithSupply.length === 0) {
                      alert("Ninguna línea tiene un insumo vinculado. Vincula los insumos antes de registrar la recepción.");
                      return;
                    }

                    // Step 2: Per-line idempotency — stable lineId ref + legacy index ref for older movements
                    const movRes = await fetch("/api/supply-movements");
                    const existingMovs = movRes.ok ? await movRes.json() : [];
                    let linesReceived = 0;
                    let linesSkipped = 0;
                    for (let idx = 0; idx < serverItems.length; idx++) {
                      const item = serverItems[idx];
                      if (!item.supplyId) continue;
                      const stableRef = item.lineId
                        ? `${editingPurchase.id}-${item.lineId}`
                        : `${editingPurchase.id}-line-${idx}`;
                      const legacyRef = `${editingPurchase.id}-line-${idx}`;
                      const lineAlreadyDone = existingMovs.some((m: any) =>
                        (m.reference === stableRef || m.reference === legacyRef) && m.type === "entrada"
                      );
                      if (lineAlreadyDone) { linesSkipped++; continue; }
                      const unitsIn = item.quantity * Math.max(item.volume || 1, 1);
                      if (unitsIn <= 0) continue;
                      await fetch("/api/supply-movements", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          itemId: item.supplyId,
                          type: "entrada",
                          quantity: unitsIn,
                          date: (editingPurchase.purchaseDate || "").slice(0, 10),
                          notes: `Recepción: ${editingPurchase.supplier || "sin proveedor"}`,
                          reference: stableRef,
                        }),
                      }).catch(e => console.warn("supply-movement failed:", e));
                      linesReceived++;
                    }
                    if (linesReceived === 0 && linesSkipped > 0) {
                      alert("Todas las líneas ya fueron recibidas previamente. No se duplicará.");
                      return;
                    }
                    // Mark as received
                    const updatedPurchase = { ...editingPurchase, receivedInStock: true };
                    await authFetch("/api/inventory", {
                      method: "PUT",
                      body: JSON.stringify(updatedPurchase),
                    });
                    setEditingPurchase(updatedPurchase);
                    await loadInventory();
                    await loadSupplies();
                    alert("Recepción registrada. Inventario actualizado.");
                  }}
                  className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 text-sm rounded-lg font-bold transition-all"
                >
                  ✅ Registrar recepción — actualizar inventario
                </button>
              </div>
            )}
            {editingPurchase.category === "operativos" && editingPurchase.receivedInStock && (
              <div className="mb-3 px-3 py-2 bg-green-50 border border-green-200 rounded-lg text-xs text-green-700 font-semibold">
                ✓ Compra recibida — inventario actualizado
                {editingPurchase.category === "operativos" && (
                  <span className="ml-2 text-gray-400 font-normal">Para corregir cantidades usa Ajuste manual en Inventario.</span>
                )}
              </div>
            )}

            {/* Botones */}
            <div className="flex gap-2">
              <button
                onClick={() => {
                  setShowInventoryEditModal(false);
                  setEditingPurchase(null);
                }}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 px-4 py-2 text-sm rounded-lg font-bold transition-all"
              >
                ❌ Cancelar
              </button>
              <button
                onClick={async () => {
                  if (!VALID_CATEGORIES.includes(editingPurchase.category || "")) {
                    alert("Selecciona una categoría válida antes de guardar.");
                    return;
                  }
                  try {
                    const response = await fetch('/api/inventory', {
                      method: 'PUT',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(editingPurchase)
                    });
                    if (response.ok) {
                      const updatedInventory = await response.json();
                      setInventory(updatedInventory);
                      setShowInventoryEditModal(false);
                      setEditingPurchase(null);
                    }
                  } catch (error) {
                    console.error('Error al actualizar compra:', error);
                    alert('Error al actualizar la compra');
                  }
                }}
                className="flex-1 bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white px-4 py-2 text-sm rounded-lg font-bold transition-all transform hover:scale-105"
              >
                ✅ Guardar Cambios
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal para ver comprobante de pago — mejorado */}
      {showVoucherModal && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center z-50 p-4"
          onClick={() => setShowVoucherModal(false)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-lg max-h-[92vh] overflow-hidden flex flex-col shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-purple-600 to-purple-700 px-5 py-4 flex items-center justify-between flex-shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="text-xl">🟣</span>
                <div>
                  <p className="text-white font-black text-sm leading-tight">Comprobante Yape</p>
                  {selectedVoucherOrder && (
                    <p className="text-purple-200 text-[10px] font-medium leading-tight">
                      {selectedVoucherOrder.id} · {selectedVoucherOrder.name}
                    </p>
                  )}
                </div>
              </div>
              <button
                onClick={() => setShowVoucherModal(false)}
                className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 text-white font-bold transition-all flex items-center justify-center text-sm"
              >×</button>
            </div>

            {/* Datos del pedido */}
            {selectedVoucherOrder && (
              <div className="px-5 py-3 bg-orange-50 border-b border-orange-100 flex items-center justify-between flex-shrink-0">
                <div className="flex gap-4 text-xs text-gray-500">
                  <div>
                    <p className="font-semibold text-gray-400 uppercase tracking-wide text-[9px]">Pedido</p>
                    <p className="font-black text-gray-800">{selectedVoucherOrder.id}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-gray-400 uppercase tracking-wide text-[9px]">Cliente</p>
                    <p className="font-black text-gray-800">{selectedVoucherOrder.name}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-gray-400 uppercase tracking-wide text-[9px]">Total</p>
                    <p className="font-black text-[#F58424]">S/ {(selectedVoucherOrder.totalPrice || 0).toFixed(2)}</p>
                  </div>
                  <div>
                    <p className="font-semibold text-gray-400 uppercase tracking-wide text-[9px]">Hora</p>
                    <p className="font-black text-gray-800">
                      {new Date(selectedVoucherOrder.createdAt).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Imagen comprobante */}
            <div className="flex-1 overflow-auto p-4 bg-gray-50 flex items-center justify-center min-h-[200px]">
              {selectedVoucherPath ? (
                <img
                  src={selectedVoucherPath}
                  alt="Comprobante de pago"
                  className="max-w-full h-auto rounded-xl border border-gray-200 shadow-md object-contain"
                  style={{ maxHeight: '55vh' }}
                />
              ) : (
                <div className="text-center py-10">
                  <div className="text-5xl mb-3">📭</div>
                  <p className="text-gray-400 font-semibold text-sm">No hay comprobante disponible</p>
                  <p className="text-gray-300 text-xs mt-1">El cliente no adjuntó una captura de pago</p>
                </div>
              )}
            </div>

            {/* Acciones */}
            <div className="px-5 py-3 border-t border-gray-100 flex gap-2 flex-shrink-0 bg-white">
              {selectedVoucherPath && (
                <a
                  href={selectedVoucherPath}
                  download={`comprobante-${selectedVoucherOrder?.id || 'pedido'}.jpg`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 bg-[#F58424] hover:bg-orange-600 text-white rounded-xl py-2.5 text-xs font-black text-center transition-all"
                >
                  ⬇ Descargar
                </a>
              )}
              <button
                onClick={() => setShowVoucherModal(false)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-xl py-2.5 text-xs font-black transition-all"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmación - Venta Histórica */}
      {showHistoricalSaleModal && (
        <div
          className="fixed inset-0 bg-black/90 flex items-center justify-center z-50 p-4"
          onClick={() => setShowHistoricalSaleModal(false)}
        >
          <div
            className="bg-white rounded-xl border-2 border-orange-500 max-w-lg w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="text-2xl font-black text-orange-400 mb-4">
              📅 Registrar Venta Histórica
            </h3>
            <div className="bg-orange-900/20 border border-orange-500/30 rounded-lg p-4 mb-4">
              <p className="text-gray-600 text-sm mb-2">
                <strong>Fecha:</strong> 13 de febrero 2026 (Día de apertura)
              </p>
              <p className="text-gray-600 text-sm mb-2">
                <strong>Monto:</strong> S/ 250.00
              </p>
              <p className="text-gray-400 text-xs mt-3">
                ⚠️ Esta venta se perdió por un error del sistema y se recuperará con esta acción. Solo se registrará el monto total, sin detalle de pedidos individuales.
              </p>
            </div>
            <p className="text-gray-500 text-sm mb-6">
              Esta acción registrará la venta del día de apertura en el sistema para que se contabilice correctamente en los históricos y analytics.
            </p>
            <div className="flex gap-3">
              <button
                onClick={registerHistoricalSale}
                className="flex-1 bg-orange-600 hover:bg-orange-500 text-white px-6 py-3 rounded-lg font-bold transition-all"
              >
                ✅ Confirmar Registro
              </button>
              <button
                onClick={() => setShowHistoricalSaleModal(false)}
                className="px-6 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg font-bold transition-all"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal CRM Edit */}
      {showCrmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setShowCrmModal(false)}>
          <div className="bg-white rounded-xl border-2 border-[#F58424] w-full max-w-md p-6" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-black text-gray-700">Perfil CRM</h2>
              <button onClick={() => setShowCrmModal(false)} className="text-gray-400 hover:text-gray-700 text-xl">✕</button>
            </div>

            {/* Cumpleaños */}
            <div className="mb-4">
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1">Cumpleaños (DD/MM)</label>
              <input
                type="text"
                value={crmForm.birthday}
                onChange={e => {
                  const val = e.target.value.replace(/[^\d/]/g, '').slice(0, 5);
                  setCrmForm(f => ({ ...f, birthday: val }));
                }}
                placeholder="15/03"
                maxLength={5}
                className="w-full px-3 py-2 bg-gray-100 border border-gray-200 rounded-lg text-gray-900 text-sm focus:outline-none focus:border-[#F58424]"
              />
            </div>

            {/* Etiquetas */}
            <div className="mb-4">
              <label className="block text-xs font-bold text-gray-400 uppercase mb-2">Etiquetas</label>
              <div className="flex flex-wrap gap-2">
                {['vip', 'influencer', 'corporativo', 'fiel', 'problematico'].map(tag => (
                  <button key={tag}
                    onClick={() => setCrmForm(f => ({
                      ...f,
                      tags: f.tags.includes(tag) ? f.tags.filter(t => t !== tag) : [...f.tags, tag]
                    }))}
                    className={`px-3 py-1 rounded-full text-xs font-bold border transition-all ${
                      crmForm.tags.includes(tag)
                        ? 'bg-[#F58424] text-white border-[#F58424]'
                        : 'bg-gray-100 text-gray-400 border-gray-300 hover:border-[#F58424]'
                    }`}>
                    {tag}
                  </button>
                ))}
              </div>
            </div>

            {/* Notas */}
            <div className="mb-5">
              <label className="block text-xs font-bold text-gray-400 uppercase mb-1">Notas</label>
              <textarea
                value={crmForm.notes}
                onChange={e => setCrmForm(f => ({ ...f, notes: e.target.value.slice(0, 500) }))}
                placeholder="Preferencias, alergias, observaciones..."
                rows={3}
                className="w-full px-3 py-2 bg-gray-100 border border-gray-200 rounded-lg text-gray-900 text-sm resize-none focus:outline-none focus:border-[#F58424]"
              />
              <p className="text-[10px] text-gray-600 mt-1">{crmForm.notes.length}/500</p>
            </div>

            <div className="flex gap-3">
              <button
                onClick={handleCrmSave}
                disabled={crmSaving}
                className="flex-1 bg-white hover:bg-orange-600 disabled:opacity-50 text-gray-900 px-4 py-2 rounded-lg font-bold text-sm transition-all"
              >
                {crmSaving ? 'Guardando...' : 'Guardar'}
              </button>
              <button onClick={() => setShowCrmModal(false)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg font-bold text-sm transition-all">
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Campaña WhatsApp */}
      {showCampaignModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" onClick={() => setShowCampaignModal(false)}>
          <div className="bg-white rounded-xl border-2 border-[#F58424] w-full max-w-lg p-5 max-h-[90vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-black text-gray-700">Campaña WhatsApp</h2>
              <button onClick={() => setShowCampaignModal(false)} className="text-gray-400 hover:text-gray-700 text-xl">✕</button>
            </div>

            {/* Selector de segmento */}
            <div className="flex flex-wrap gap-2 mb-4">
              {[
                { label: 'VIP', seg: 'vip' },
                { label: 'Nuevos', seg: 'new' },
                { label: 'Recurrentes', seg: 'recurrent' },
                { label: 'Inac. 30d', seg: 'inactive30' },
                { label: 'Inac. 60d', seg: 'inactive60' },
                { label: 'Inac. 90d', seg: 'inactive90' },
              ].map(({ label, seg }) => (
                <button key={seg}
                  onClick={() => setCampaignSegment(seg)}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition-all ${
                    campaignSegment === seg ? 'bg-[#F58424] text-white' : 'bg-gray-100 text-gray-400 border border-gray-200 hover:border-[#F58424]'
                  }`}>
                  {label} ({(customerSegments as any)[seg]?.length ?? 0})
                </button>
              ))}
            </div>

            {/* Preview del mensaje */}
            <div className="bg-gray-100 rounded-lg p-3 mb-4 border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase mb-1">Vista previa del mensaje</p>
              <p className="text-xs text-gray-500 whitespace-pre-wrap">{getCampaignTemplate(campaignSegment, { name: 'Cliente' })}</p>
            </div>

            {/* Lista de clientes */}
            <div className="overflow-y-auto flex-1 max-h-72 space-y-2 pr-1">
              {((customerSegments as any)[campaignSegment] || []).length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-8">Sin clientes en este segmento</p>
              ) : (
                ((customerSegments as any)[campaignSegment] || []).map((c: any) => (
                  <div key={c.phone} className="flex items-center justify-between bg-gray-100 rounded-lg px-3 py-2">
                    <div>
                      <p className="text-gray-800 text-sm font-bold">{c.name}</p>
                      <p className="text-gray-500 text-xs">{c.phone}</p>
                    </div>
                    <a href={buildWhatsApp(c.phone, getCampaignTemplate(campaignSegment, c))}
                       target="_blank" rel="noopener noreferrer"
                       className="bg-green-700 hover:bg-green-600 text-white px-3 py-1.5 rounded text-xs font-bold whitespace-nowrap">
                      Enviar →
                    </a>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: confirmar canje */}
      {canjeModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[200] p-4">
          <div className="bg-white rounded-xl border-2 border-orange-500 p-5 max-w-sm w-full">
            <h3 className="text-lg font-black text-orange-400 mb-1">🎁 Marcar como Canje</h3>
            <p className="text-gray-400 text-sm mb-4">
              Esta orden <span className="text-orange-300 font-bold">no se contará en las ventas</span>. Quedará registrada en el módulo financiero para auditoría interna.
            </p>
            <input
              type="text"
              value={canjeNoteInput}
              onChange={e => setCanjeNoteInput(e.target.value)}
              placeholder="Motivo: Influencer @usuario, Cortesía proveedor..."
              className="w-full px-3 py-2 mb-4 rounded-lg bg-white border border-gray-200 text-gray-900 text-sm focus:outline-none focus:border-orange-500/50"
            />
            <div className="flex gap-2">
              <button
                onClick={() => handleToggleCanje(canjeModal.orderId, true, canjeNoteInput)}
                disabled={canjeSaving}
                className="flex-1 bg-orange-600 hover:bg-orange-700 disabled:opacity-50 text-white py-2 rounded-lg font-bold text-sm"
              >
                {canjeSaving ? "Guardando..." : "Confirmar Canje"}
              </button>
              <button
                onClick={() => setCanjeModal(null)}
                className="px-4 py-2 bg-gray-50 border border-gray-200 text-gray-600 rounded-lg text-sm hover:border-gray-400"
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      </main>
    </div>
  );
}
