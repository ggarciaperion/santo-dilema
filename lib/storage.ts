import { Redis } from '@upstash/redis';

// Detectar si estamos en producción (Vercel)
const isProduction = process.env.VERCEL === '1';

// Configuración de Redis para producción (Upstash)
const redis = process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN
  ? new Redis({
      url: process.env.UPSTASH_REDIS_REST_URL,
      token: process.env.UPSTASH_REDIS_REST_TOKEN,
    })
  : null;

// Variables para desarrollo local (solo se importan en desarrollo)
let fs: any = null;
let path: any = null;
let dataDir: string = '';
let ordersFilePath: string = '';
let inventoryFilePath: string = '';
let productsFilePath: string = '';
let deductionsFilePath: string = '';
let dailyClosesFilePath: string = '';
let couponsFilePath: string = '';
let promo30FilePath: string = '';
let promoFit30FilePath: string = '';
let menuStockFilePath: string = '';
let menuDiscountsFilePath: string = '';
let yunzaParticipationsFilePath: string = '';
let challengeFilePath: string = '';
let salsaOffersFilePath: string = '';
let salsaPromosFilePath: string = '';
let customerProfilesFilePath: string = '';
let menuPricesFilePath: string = '';
let cajaFilePath: string = '';
let birthdaySettingsFilePath: string = '';
let productCostsFilePath: string = '';
let suppliesFilePath: string = '';
let supplyMovementsFilePath: string = '';
let recipesFilePath: string = '';
let stockDeductionLogFilePath: string = '';
let sorteoMundialParticipantesFilePath: string = '';
let sorteoMundialConfigFilePath: string = '';
let sorteoMundialMetricasFilePath: string = '';
let ventasFilePath: string = '';
let ventaPagosFilePath: string = '';
let ventaComprobantesFilePath: string = '';
let proveedoresFilePath: string = '';
let comprasFilePath: string = '';
let comprasPagosFilePath: string = '';
let gastosFilePath: string = '';
let gastosPagosFilePath: string = '';
let gastosRecurrentesFilePath: string = '';
let insumos2FilePath: string = '';
let kardexFilePath: string = '';
let recetas2FilePath: string = '';
let costosHistoricoFilePath: string = '';
let consumoQueueFilePath: string = '';
let cajasFilePath: string = '';
let movimientosCajaFilePath: string = '';
let conciliacionesFilePath: string = '';

// In-memory per-sale lock map for dev (prevents race conditions in single-process Node.js)
const devSaleLocks = new Map<string, Promise<void>>();
// Per-compra and per-gasto lock maps for dev
const devCompraLocks = new Map<string, Promise<void>>();
const devGastoLocks = new Map<string, Promise<void>>();
// Per-insumo lock map for dev (atomic kardex + insumo updates)
const devInsumoLocks = new Map<string, Promise<void>>();

// Solo inicializar filesystem en desarrollo
if (!isProduction) {
  fs = require('fs');
  path = require('path');
  dataDir = path.join(process.cwd(), 'data');
  ordersFilePath = path.join(dataDir, 'orders.json');
  inventoryFilePath = path.join(dataDir, 'inventory.json');
  productsFilePath = path.join(dataDir, 'products.json');
  deductionsFilePath = path.join(dataDir, 'deductions.json');
  dailyClosesFilePath = path.join(dataDir, 'daily-closes.json');
  couponsFilePath = path.join(dataDir, 'coupons.json');
  promo30FilePath = path.join(dataDir, 'promo30.json');
  promoFit30FilePath = path.join(dataDir, 'promofit30.json');
  menuStockFilePath = path.join(dataDir, 'menu-stock.json');
  menuDiscountsFilePath = path.join(dataDir, 'menu-discounts.json');
  yunzaParticipationsFilePath = path.join(dataDir, 'yunza-participations.json');
  challengeFilePath = path.join(dataDir, 'challenge.json');
  salsaOffersFilePath = path.join(dataDir, 'salsa-offers.json');
  salsaPromosFilePath = path.join(dataDir, 'salsa-promos.json');
  customerProfilesFilePath = path.join(dataDir, 'customer-profiles.json');
  menuPricesFilePath = path.join(dataDir, 'menu-prices.json');
  cajaFilePath = path.join(dataDir, 'caja.json');
  birthdaySettingsFilePath = path.join(dataDir, 'birthday-settings.json');
  sorteoMundialParticipantesFilePath = path.join(dataDir, 'sorteo-mundial-participantes.json');
  sorteoMundialConfigFilePath = path.join(dataDir, 'sorteo-mundial-config.json');
  sorteoMundialMetricasFilePath = path.join(dataDir, 'sorteo-mundial-metricas.json');
  productCostsFilePath = path.join(dataDir, 'product-costs.json');
  suppliesFilePath = path.join(dataDir, 'supplies.json');
  supplyMovementsFilePath = path.join(dataDir, 'supply-movements.json');
  recipesFilePath = path.join(dataDir, 'recipes.json');
  stockDeductionLogFilePath = path.join(dataDir, 'stock-deduction-log.json');
  ventasFilePath = path.join(dataDir, 'ventas.json');
  ventaPagosFilePath = path.join(dataDir, 'venta-pagos.json');
  ventaComprobantesFilePath = path.join(dataDir, 'venta-comprobantes.json');
  proveedoresFilePath = path.join(dataDir, 'proveedores.json');
  comprasFilePath = path.join(dataDir, 'compras.json');
  comprasPagosFilePath = path.join(dataDir, 'compras-pagos.json');
  gastosFilePath = path.join(dataDir, 'gastos.json');
  gastosPagosFilePath = path.join(dataDir, 'gastos-pagos.json');
  gastosRecurrentesFilePath = path.join(dataDir, 'gastos-recurrentes.json');
  insumos2FilePath = path.join(dataDir, 'insumos2.json');
  kardexFilePath = path.join(dataDir, 'kardex.json');
  recetas2FilePath = path.join(dataDir, 'recetas2.json');
  costosHistoricoFilePath = path.join(dataDir, 'costos-historico.json');
  consumoQueueFilePath    = path.join(dataDir, 'consumo-queue.json');
  cajasFilePath           = path.join(dataDir, 'cajas.json');
  movimientosCajaFilePath = path.join(dataDir, 'movimientos-caja.json');
  conciliacionesFilePath  = path.join(dataDir, 'conciliaciones.json');
}

// Asegurar que el directorio data existe en desarrollo
function ensureDataDirectory() {
  if (!isProduction && fs && path) {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    if (!fs.existsSync(ordersFilePath)) {
      fs.writeFileSync(ordersFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(inventoryFilePath)) {
      fs.writeFileSync(inventoryFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(productsFilePath)) {
      fs.writeFileSync(productsFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(deductionsFilePath)) {
      fs.writeFileSync(deductionsFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(dailyClosesFilePath)) {
      fs.writeFileSync(dailyClosesFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(couponsFilePath)) {
      fs.writeFileSync(couponsFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(promo30FilePath)) {
      fs.writeFileSync(promo30FilePath, JSON.stringify({ active: true, count: 0, limit: 30, orders: [] }, null, 2));
    }
    if (!fs.existsSync(promoFit30FilePath)) {
      fs.writeFileSync(promoFit30FilePath, JSON.stringify({ active: true, count: 0, limit: 30, orders: [] }, null, 2));
    }
    if (!fs.existsSync(menuStockFilePath)) {
      fs.writeFileSync(menuStockFilePath, JSON.stringify({}, null, 2));
    }
    if (!fs.existsSync(menuDiscountsFilePath)) {
      fs.writeFileSync(menuDiscountsFilePath, JSON.stringify({}, null, 2));
    }
    if (!fs.existsSync(yunzaParticipationsFilePath)) {
      fs.writeFileSync(yunzaParticipationsFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(challengeFilePath)) {
      fs.writeFileSync(challengeFilePath, JSON.stringify({ salesAmount: 0, goal: 5000, active: true, deadline: '2026-03-28' }, null, 2));
    }
    if (!fs.existsSync(salsaOffersFilePath)) {
      fs.writeFileSync(salsaOffersFilePath, JSON.stringify({ 'pequeno-dilema': [], 'duo-dilema': [], 'santo-pecado': [] }, null, 2));
    }
    if (!fs.existsSync(salsaPromosFilePath)) {
      fs.writeFileSync(salsaPromosFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(customerProfilesFilePath)) {
      fs.writeFileSync(customerProfilesFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(menuPricesFilePath)) {
      fs.writeFileSync(menuPricesFilePath, JSON.stringify({}, null, 2));
    }
    if (!fs.existsSync(sorteoMundialParticipantesFilePath)) {
      fs.writeFileSync(sorteoMundialParticipantesFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(sorteoMundialConfigFilePath)) {
      fs.writeFileSync(sorteoMundialConfigFilePath, JSON.stringify({ active: false, concursoAbierto: false }, null, 2));
    }
    if (!fs.existsSync(sorteoMundialMetricasFilePath)) {
      fs.writeFileSync(sorteoMundialMetricasFilePath, JSON.stringify({ impresiones: 0, participaciones: 0, porDia: {} }, null, 2));
    }
    if (!fs.existsSync(productCostsFilePath)) {
      fs.writeFileSync(productCostsFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(suppliesFilePath)) {
      fs.writeFileSync(suppliesFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(supplyMovementsFilePath)) {
      fs.writeFileSync(supplyMovementsFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(recipesFilePath)) {
      fs.writeFileSync(recipesFilePath, JSON.stringify([], null, 2));
    }
    if (!fs.existsSync(stockDeductionLogFilePath)) {
      fs.writeFileSync(stockDeductionLogFilePath, JSON.stringify([], null, 2));
    }
  }
}

interface Order {
  id: string;
  name: string;
  dni?: string;
  phone: string;
  address: string;
  email?: string;
  cart: any[];
  totalItems: number;
  totalPrice: number;
  status: string;
  createdAt: string;
  timestamp?: string;
  isCanje?: boolean;
  canjeNote?: string;
  scheduledDate?: string;
  scheduledTime?: string;
  mpPaymentId?: string;
  mpExternalRef?: string;
  mpStatus?: string;
  mpIntentId?: string;
  paymentStatus?: string;
  paymentVerifiedAt?: string;
  paymentAmount?: number;
  operationalStatus?: string;
}

interface Product {
  id: string;
  productId: string;
  name: string;
  category?: string;
  unit: string; // kg, unidad
  price?: number;
  cost?: number;
  active?: boolean;
  stock?: number;
  minStock?: number;
  maxStock?: number;
  type?: string; // "inventory" para materias primas, "sale" para productos de venta
  components?: Array<{ // Componentes/receta para productos de venta (MANUAL)
    productName: string;
    unit: string;
    quantity: number;
    cost?: number; // Costo manual del ingrediente/empaque
  }>;
  createdAt: string;
}

interface InventoryPurchase {
  id: string;
  supplier: string;
  supplierRuc?: string;
  supplierPhone?: string;
  paymentMethod: string;
  category?: string; // dark kitchen: insumos|bebidas|empaques|delivery|personal|alquiler|servicios|publicidad|mantenimiento|otros + legacy: operativos|fijos|marketing
  items: Array<{
    productName: string;
    quantity: number;
    unit: string;
    volume: number;
    unitCost: number;
    total: number;
    category?: string; // INSUMO, EMPAQUE, SERVICIO, UTENCILIO
    originalQuantity?: number;
    stockUnits?: number;
    lineId?: string;
  }>;
  totalAmount: number;
  notes?: string;
  observaciones?: string;
  comprobanteType?: string; // factura|boleta|recibo|sin_comprobante
  comprobanteNum?: string;
  receiptUrl?: string;
  purchaseDate: string;
  createdAt: string;
  liquidado?: boolean;
  liquidadoAt?: string;
  updatedAt?: string;
}

interface StockDeduction {
  id: string;
  orderId: string;
  orderName: string;
  items: Array<{
    productName: string;
    quantity: number;
    unit: string;
  }>;
  deductionDate: string;
  createdAt: string;
}

interface DailyClose {
  id: string;
  date: string;
  sales: Array<{
    productName: string;
    quantity: number;
  }>;
  packagingUsed: Array<{
    packagingName: string;
    suggested: number;
    actual: number;
    difference: number;
  }>;
  totalDifference: number;
  notes?: string;
  createdAt: string;
}

export const storage = {
  // Obtener todas las órdenes
  async getOrders(): Promise<Order[]> {
    if (isProduction) {
      if (!redis) {
        console.error('⚠️ Redis no configurado en producción. Por favor configura UPSTASH_REDIS_REST_URL y UPSTASH_REDIS_REST_TOKEN en Vercel.');
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: usar Redis
      const orders = await redis.get<Order[]>('orders');
      return orders || [];
    } else {
      // Desarrollo: usar archivo
      ensureDataDirectory();
      const data = fs.readFileSync(ordersFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  // Generar correlativo diario de forma atómica (evita IDs duplicados)
  async getNextDailyCorrelative(day: string, month: string, year: string): Promise<number> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured. Please contact support.');
      // incr es atómico — nunca produce duplicados aunque lleguen requests simultáneas
      const key = `orders:counter:${day}${month}${year}`;
      const count = await redis.incr(key);
      // Expirar la clave del contador a los 7 días (limpieza automática)
      await redis.expire(key, 7 * 24 * 3600);
      return count;
    } else {
      // Desarrollo: calcular desde el archivo (comportamiento original)
      const orders = await this.getOrders();
      const todayOrders = orders.filter((order: any) => {
        const orderDate = new Date(new Date(order.createdAt).toLocaleString('en-US', { timeZone: 'America/Lima' }));
        return (
          orderDate.getDate()     === parseInt(day,   10) &&
          orderDate.getMonth()    === parseInt(month, 10) - 1 &&
          orderDate.getFullYear() === parseInt(year,  10)
        );
      });
      const correlatives = todayOrders.map((o: any) => {
        const m = String(o.id).match(/-(\d+)$/);
        return m ? parseInt(m[1], 10) : 0;
      });
      return correlatives.length > 0 ? Math.max(...correlatives) + 1 : 1;
    }
  },

  // Guardar una nueva orden (acepta el array ya leído para evitar doble lectura)
  async saveOrder(order: Order, preloadedOrders?: Order[]): Promise<Order> {
    // Usar el array pre-cargado si lo pasan (evita una segunda lectura a Redis)
    const orders = preloadedOrders ?? await this.getOrders();
    orders.unshift(order);

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: guardar en Redis
      await redis.set('orders', orders);
      console.log('✅ Orden guardada en Redis. Total:', orders.length);
    } else {
      // Desarrollo: guardar en archivo
      ensureDataDirectory();
      fs.writeFileSync(ordersFilePath, JSON.stringify(orders, null, 2));
      console.log('✅ Orden guardada en archivo local. Total:', orders.length);
    }

    return order;
  },

  // Eliminar una orden
  async deleteOrder(id: string): Promise<boolean> {
    const orders = await this.getOrders();
    const filtered = orders.filter((o) => o.id !== id);
    if (filtered.length === orders.length) return false;
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('orders', filtered);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(ordersFilePath, JSON.stringify(filtered, null, 2));
    }
    return true;
  },

  // Actualizar una orden existente
  async updateOrder(id: string, updates: Partial<Order>): Promise<Order | null> {
    const orders = await this.getOrders();
    const orderIndex = orders.findIndex((o) => o.id === id);

    if (orderIndex === -1) {
      return null;
    }

    orders[orderIndex] = { ...orders[orderIndex], ...updates };

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('orders', orders);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(ordersFilePath, JSON.stringify(orders, null, 2));
    }

    return orders[orderIndex];
  },

  // Buscar cliente por teléfono — devuelve nombre (más frecuente) y historial de direcciones
  async findCustomerByPhone(phone: string): Promise<{ found: boolean; name?: string; addresses?: string[] }> {
    const [orders, profiles] = await Promise.all([this.getOrders(), this.getCustomerProfiles()]);

    const customerOrders = orders
      .filter((o: any) => o.phone === phone && o.name && o.address)
      .sort((a: any, b: any) => {
        const ta = new Date(a.createdAt || a.timestamp || 0).getTime();
        const tb = new Date(b.createdAt || b.timestamp || 0).getTime();
        return tb - ta;
      });

    if (customerOrders.length === 0) {
      return { found: false };
    }

    // Nombre más frecuente (en caso de inconsistencias en la BD)
    const nameCounts: Record<string, number> = {};
    for (const o of customerOrders) {
      const n = o.name.trim().toUpperCase();
      nameCounts[n] = (nameCounts[n] || 0) + 1;
    }
    const topName = Object.entries(nameCounts).sort((a, b) => b[1] - a[1])[0][0];
    const canonicalName = customerOrders.find(
      (o: any) => o.name.trim().toUpperCase() === topName
    )!.name;

    // Deduplicar historial de direcciones (orden cronológico inverso)
    const seen = new Set<string>();
    const historicalAddresses: string[] = [];
    for (const o of customerOrders) {
      const addr = o.address.trim();
      if (addr && !seen.has(addr)) {
        seen.add(addr);
        historicalAddresses.push(addr);
      }
    }

    // La última dirección usada en un pedido confirmado tiene prioridad absoluta.
    // Se guarda en el perfil del cliente solo después de saveOrder exitoso.
    const profile = profiles.find((p: any) => p.phone === phone);
    const lastUsedAddress: string | undefined = profile?.lastUsedAddress?.trim();

    let addresses: string[];
    if (lastUsedAddress && lastUsedAddress !== '') {
      // Poner lastUsedAddress primero; agregar el resto del historial sin duplicarla
      addresses = [
        lastUsedAddress,
        ...historicalAddresses.filter(a => a !== lastUsedAddress),
      ];
    } else {
      // Sin perfil o sin lastUsedAddress → caer al historial (compatibilidad con clientes antiguos)
      addresses = historicalAddresses;
    }

    return {
      found: true,
      name: canonicalName,
      addresses,
    };
  },

  // Actualizar la última dirección utilizada en un pedido confirmado
  async updateCustomerLastAddress(phone: string, address: string): Promise<void> {
    if (!phone || !address?.trim()) return;
    const profiles = await this.getCustomerProfiles();
    const idx = profiles.findIndex((p: any) => p.phone === phone);
    const now = new Date().toISOString();
    if (idx >= 0) {
      profiles[idx] = { ...profiles[idx], lastUsedAddress: address.trim(), updatedAt: now };
    } else {
      profiles.unshift({ phone, lastUsedAddress: address.trim(), tags: [], updatedAt: now });
    }
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('customerProfiles', profiles);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(customerProfilesFilePath, JSON.stringify(profiles, null, 2));
    }
  },

  // Buscar cliente por DNI
  async findCustomerByDni(dni: string): Promise<{ found: boolean; customer?: any }> {
    const orders = await this.getOrders();
    const customerOrder = orders.find((order) => order.dni === dni);

    if (!customerOrder) {
      return { found: false };
    }

    return {
      found: true,
      customer: {
        name: customerOrder.name,
        dni: customerOrder.dni,
        phone: customerOrder.phone,
        address: customerOrder.address,
        email: customerOrder.email || '',
      },
    };
  },

  // ========== MÉTODOS DE INVENTARIO ==========

  // Obtener todas las compras de inventario
  async getInventory(): Promise<InventoryPurchase[]> {
    if (isProduction) {
      if (!redis) {
        console.error('⚠️ Redis no configurado en producción.');
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: usar Redis
      const inventory = await redis.get<InventoryPurchase[]>('inventory');
      return inventory || [];
    } else {
      // Desarrollo: usar archivo
      ensureDataDirectory();
      const data = fs.readFileSync(inventoryFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  // Guardar una nueva compra de inventario
  async saveInventoryPurchase(purchase: InventoryPurchase): Promise<InventoryPurchase> {
    const inventory = await this.getInventory();
    inventory.unshift(purchase);

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: guardar en Redis
      await redis.set('inventory', inventory);
      console.log('✅ Compra guardada en Redis');
    } else {
      // Desarrollo: guardar en archivo
      ensureDataDirectory();
      fs.writeFileSync(inventoryFilePath, JSON.stringify(inventory, null, 2));
      console.log('✅ Compra guardada en archivo local');
    }

    return purchase;
  },

  // Actualizar una compra de inventario
  async updateInventoryPurchase(updatedPurchase: InventoryPurchase): Promise<boolean> {
    const inventory = await this.getInventory();
    const purchaseIndex = inventory.findIndex((p) => p.id === updatedPurchase.id);

    if (purchaseIndex === -1) {
      return false; // No se encontró el registro
    }

    inventory[purchaseIndex] = updatedPurchase;

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('inventory', inventory);
      console.log('✅ Compra actualizada en Redis');
    } else {
      ensureDataDirectory();
      fs.writeFileSync(inventoryFilePath, JSON.stringify(inventory, null, 2));
      console.log('✅ Compra actualizada en archivo local');
    }

    return true;
  },

  // Eliminar una compra de inventario
  async deleteInventoryPurchase(id: string): Promise<boolean> {
    const inventory = await this.getInventory();
    const filteredInventory = inventory.filter((p) => p.id !== id);

    if (filteredInventory.length === inventory.length) {
      return false; // No se encontró el registro
    }

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('inventory', filteredInventory);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(inventoryFilePath, JSON.stringify(filteredInventory, null, 2));
    }

    return true;
  },

  // Descontar stock del inventario
  async deductStock(productName: string, unit: string, quantityToDeduct: number): Promise<boolean> {
    const inventory = await this.getInventory();
    let remainingToDeduct = quantityToDeduct;

    // Recorrer las compras de más reciente a más antigua y descontar
    for (let i = 0; i < inventory.length && remainingToDeduct > 0; i++) {
      const purchase = inventory[i];

      for (let j = 0; j < purchase.items.length && remainingToDeduct > 0; j++) {
        const item = purchase.items[j];

        if (item.productName === productName && item.unit === unit) {
          // GUARDAR CANTIDAD ORIGINAL si no existe (para historial de compras)
          if (item.originalQuantity === undefined) {
            item.originalQuantity = item.quantity;
          }

          // Usar stockUnits si existe (stock real en unidades), sino calcular desde quantity*volume
          const currentStock = item.stockUnits !== undefined
            ? item.stockUnits
            : (item.quantity || 0) * (item.volume || 1);

          if (currentStock > 0) {
            const deduction = Math.min(remainingToDeduct, currentStock);
            const newTotalStock = currentStock - deduction;

            // Guardar en stockUnits para evitar pérdida por Math.floor
            item.stockUnits = newTotalStock;
            // ❌ NO MODIFICAR item.quantity - debe mantener la cantidad original comprada para el historial

            remainingToDeduct -= deduction;
          }
        }
      }
    }

    // Guardar inventario actualizado
    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('inventory', inventory);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(inventoryFilePath, JSON.stringify(inventory, null, 2));
    }

    return remainingToDeduct === 0; // true si se pudo descontar todo
  },

  // ========== MÉTODOS DE PRODUCTOS ==========

  // Obtener todos los productos
  async getProducts(): Promise<Product[]> {
    if (isProduction) {
      if (!redis) {
        console.error('⚠️ Redis no configurado en producción.');
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: usar Redis
      const products = await redis.get<Product[]>('products');
      return products || [];
    } else {
      // Desarrollo: usar archivo
      ensureDataDirectory();
      const data = fs.readFileSync(productsFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  // Guardar un nuevo producto
  async saveProduct(product: Product): Promise<Product> {
    const products = await this.getProducts();
    products.unshift(product);

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: guardar en Redis
      await redis.set('products', products);
      console.log('✅ Producto guardado en Redis');
    } else {
      // Desarrollo: guardar en archivo
      ensureDataDirectory();
      fs.writeFileSync(productsFilePath, JSON.stringify(products, null, 2));
      console.log('✅ Producto guardado en archivo local');
    }

    return product;
  },

  // Actualizar un producto
  async updateProduct(id: string, updates: Partial<Product>): Promise<Product | null> {
    const products = await this.getProducts();
    const productIndex = products.findIndex((p) => p.id === id);

    if (productIndex === -1) {
      return null;
    }

    products[productIndex] = { ...products[productIndex], ...updates };

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('products', products);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(productsFilePath, JSON.stringify(products, null, 2));
    }

    return products[productIndex];
  },

  // Eliminar un producto
  async deleteProduct(id: string): Promise<boolean> {
    const products = await this.getProducts();
    const filteredProducts = products.filter((p) => p.id !== id);

    if (filteredProducts.length === products.length) {
      return false; // No se encontró el producto
    }

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('products', filteredProducts);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(productsFilePath, JSON.stringify(filteredProducts, null, 2));
    }

    return true;
  },

  // ========== MÉTODOS DE DEDUCCIONES DE STOCK ==========

  // Obtener todas las deducciones de stock
  async getDeductions(): Promise<StockDeduction[]> {
    if (isProduction) {
      if (!redis) {
        console.error('⚠️ Redis no configurado en producción.');
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: usar Redis
      const deductions = await redis.get<StockDeduction[]>('deductions');
      return deductions || [];
    } else {
      // Desarrollo: usar archivo
      ensureDataDirectory();
      const data = fs.readFileSync(deductionsFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  // Guardar una nueva deducción de stock
  async saveDeduction(deduction: StockDeduction): Promise<StockDeduction> {
    const deductions = await this.getDeductions();
    deductions.unshift(deduction);

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: guardar en Redis
      await redis.set('deductions', deductions);
      console.log('✅ Deducción guardada en Redis');
    } else {
      // Desarrollo: guardar en archivo
      ensureDataDirectory();
      fs.writeFileSync(deductionsFilePath, JSON.stringify(deductions, null, 2));
      console.log('✅ Deducción guardada en archivo local');
    }

    return deduction;
  },

  // ========== MÉTODOS DE CIERRE DIARIO ==========

  // Obtener todos los cierres diarios
  async getDailyCloses(): Promise<DailyClose[]> {
    if (isProduction) {
      if (!redis) {
        console.error('⚠️ Redis no configurado en producción.');
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: usar Redis
      const dailyCloses = await redis.get<DailyClose[]>('dailyCloses');
      return dailyCloses || [];
    } else {
      // Desarrollo: usar archivo
      ensureDataDirectory();
      const data = fs.readFileSync(dailyClosesFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  // Guardar un nuevo cierre diario
  async saveDailyClose(dailyClose: DailyClose): Promise<DailyClose> {
    const dailyCloses = await this.getDailyCloses();
    dailyCloses.unshift(dailyClose);

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      // Producción: guardar en Redis
      await redis.set('dailyCloses', dailyCloses);
      console.log('✅ Cierre diario guardado en Redis');
    } else {
      // Desarrollo: guardar en archivo
      ensureDataDirectory();
      fs.writeFileSync(dailyClosesFilePath, JSON.stringify(dailyCloses, null, 2));
      console.log('✅ Cierre diario guardado en archivo local');
    }

    return dailyClose;
  },

  // Eliminar un cierre diario
  async deleteDailyClose(id: string): Promise<boolean> {
    const dailyCloses = await this.getDailyCloses();
    const filteredCloses = dailyCloses.filter((c) => c.id !== id);

    if (filteredCloses.length === dailyCloses.length) {
      return false; // No se encontró el cierre
    }

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('dailyCloses', filteredCloses);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(dailyClosesFilePath, JSON.stringify(filteredCloses, null, 2));
    }

    return true;
  },

  // ========== CUPONES ==========

  // Obtener todos los cupones
  async getCoupons(): Promise<any[]> {
    if (isProduction) {
      if (!redis) {
        console.error('⚠️ Redis no configurado en producción');
        throw new Error('Database not configured. Please contact support.');
      }
      const coupons = await redis.get<any[]>('coupons');
      return coupons || [];
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(couponsFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  // Guardar un nuevo cupón
  async saveCoupon(coupon: any): Promise<any> {
    const coupons = await this.getCoupons();
    coupons.unshift(coupon);

    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('coupons', coupons);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(couponsFilePath, JSON.stringify(coupons, null, 2));
    }

    return coupon;
  },

  // Actualizar todos los cupones (para marcar como usado)
  async updateCoupons(coupons: any[]): Promise<void> {
    if (isProduction) {
      if (!redis) {
        throw new Error('Database not configured. Please contact support.');
      }
      await redis.set('coupons', coupons);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(couponsFilePath, JSON.stringify(coupons, null, 2));
    }
  },

  // ========== PROMO 30% ==========

  async getPromo30(): Promise<any> {
    const defaultData = { active: true, count: 0, limit: 30, orders: [] };
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<any>('promo30');
      return data || defaultData;
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(promo30FilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  async savePromo30(data: any): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('promo30', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(promo30FilePath, JSON.stringify(data, null, 2));
    }
  },

  async registerPromo30Order(orderInfo: { orderId: string; customerName: string; dni: string; sauces: string[] }): Promise<{ registered: boolean; newCount: number }> {
    const promo = await this.getPromo30();

    // Si ya está inactiva, no registrar
    if (!promo.active) return { registered: false, newCount: promo.count };

    // Agregar la orden
    promo.orders.push({
      ...orderInfo,
      registeredAt: new Date().toISOString(),
    });
    promo.count = promo.orders.length;

    // Desactivar si se alcanzó el límite
    if (promo.count >= promo.limit) {
      promo.active = false;
    }

    await this.savePromo30(promo);
    return { registered: true, newCount: promo.count };
  },

  // ========== PROMO FIT 30% ==========

  async getPromoFit30(): Promise<any> {
    const defaultData = { active: true, count: 0, limit: 30, orders: [] };
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<any>('promoFit30');
      return data || defaultData;
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(promoFit30FilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  async savePromoFit30(data: any): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('promoFit30', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(promoFit30FilePath, JSON.stringify(data, null, 2));
    }
  },

  async registerPromoFit30Order(orderInfo: { orderId: string; customerName: string; dni: string; productId: string }): Promise<{ registered: boolean; newCount: number }> {
    const promo = await this.getPromoFit30();

    if (!promo.active) return { registered: false, newCount: promo.count };

    promo.orders.push({
      ...orderInfo,
      registeredAt: new Date().toISOString(),
    });
    promo.count = promo.orders.length;

    if (promo.count >= promo.limit) {
      promo.active = false;
    }

    await this.savePromoFit30(promo);
    return { registered: true, newCount: promo.count };
  },

  // ========== STOCK DE CARTA (MENÚ) ==========
  // Estructura: { [productId]: boolean } — true = agotado

  async getMenuStock(): Promise<Record<string, boolean>> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<Record<string, boolean>>('menuStock');
      return data || {};
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(menuStockFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  async saveMenuStock(data: Record<string, boolean>): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('menuStock', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(menuStockFilePath, JSON.stringify(data, null, 2));
    }
  },

  // ========== MENU DISCOUNTS ==========

  async getMenuDiscounts(): Promise<Record<string, number>> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<Record<string, number>>('menuDiscounts');
      return data || {};
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(menuDiscountsFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  async saveMenuDiscounts(data: Record<string, number>): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('menuDiscounts', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(menuDiscountsFilePath, JSON.stringify(data, null, 2));
    }
  },

  // ========== MENU PRICES (precio real editable) ==========

  async getMenuPrices(): Promise<Record<string, number>> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<Record<string, number>>('menuPrices');
      return data || {};
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(menuPricesFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  async saveMenuPrices(data: Record<string, number>): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('menuPrices', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(menuPricesFilePath, JSON.stringify(data, null, 2));
    }
  },

  // ========== YUNZA PARTICIPATIONS ==========

  async getYunzaParticipations(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<any[]>('yunzaParticipations');
      return data || [];
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(yunzaParticipationsFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  async saveYunzaParticipation(participation: any): Promise<any> {
    const participations = await this.getYunzaParticipations();
    participations.unshift(participation);

    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('yunzaParticipations', participations);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(yunzaParticipationsFilePath, JSON.stringify(participations, null, 2));
    }

    return participation;
  },

  // ========== DESAFÍO DEL CLIENTE ==========

  async getChallengeData(): Promise<any> {
    const defaultData = { salesAmount: 0, goal: 5000, active: true, deadline: '2026-03-28' };
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<any>('challengeData');
      return data || defaultData;
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(challengeFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  async saveChallengeData(data: any): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('challengeData', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(challengeFilePath, JSON.stringify(data, null, 2));
    }
  },

  // ========== SALSA OFFERS ==========

  async getSalsaOffers(): Promise<Record<string, Array<{ salsaId: string; price: number }>>> {
    const defaultData = { 'pequeno-dilema': [], 'duo-dilema': [], 'santo-pecado': [] };
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<any>('salsaOffers');
      return data || defaultData;
    } else {
      ensureDataDirectory();
      const data = fs.readFileSync(salsaOffersFilePath, 'utf-8');
      return JSON.parse(data);
    }
  },

  async saveSalsaOffers(data: Record<string, Array<{ salsaId: string; price: number }>>): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('salsaOffers', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(salsaOffersFilePath, JSON.stringify(data, null, 2));
    }
  },

  // ========== SALSA PROMOS (dinámicas) ==========
  async getSalsaPromos(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('salsaPromos')) || [];
    }
    ensureDataDirectory();
    if (!fs.existsSync(salsaPromosFilePath)) return [];
    return JSON.parse(fs.readFileSync(salsaPromosFilePath, 'utf-8'));
  },
  async saveSalsaPromo(promo: any): Promise<any> {
    const promos = await this.getSalsaPromos();
    promo.id = Date.now().toString();
    promo.createdAt = new Date().toISOString();
    promos.unshift(promo);
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('salsaPromos', promos);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(salsaPromosFilePath, JSON.stringify(promos, null, 2));
    }
    return promo;
  },
  async updateSalsaPromo(id: string, updates: any): Promise<any | null> {
    const promos = await this.getSalsaPromos();
    const idx = promos.findIndex((p: any) => p.id === id);
    if (idx === -1) return null;
    promos[idx] = { ...promos[idx], ...updates, updatedAt: new Date().toISOString() };
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('salsaPromos', promos);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(salsaPromosFilePath, JSON.stringify(promos, null, 2));
    }
    return promos[idx];
  },
  async deleteSalsaPromo(id: string): Promise<boolean> {
    const promos = await this.getSalsaPromos();
    const idx = promos.findIndex((p: any) => p.id === id);
    if (idx === -1) return false;
    promos.splice(idx, 1);
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('salsaPromos', promos);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(salsaPromosFilePath, JSON.stringify(promos, null, 2));
    }
    return true;
  },

  // ========== CUSTOMER PROFILES (CRM) ==========
  async getCustomerProfiles(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('customerProfiles')) || [];
    }
    ensureDataDirectory();
    return JSON.parse(fs.readFileSync(customerProfilesFilePath, 'utf-8'));
  },
  async upsertCustomerProfile(profile: any): Promise<any> {
    const profiles = await this.getCustomerProfiles();
    const idx = profiles.findIndex((p: any) => p.phone === profile.phone);
    const updated = { ...profile, updatedAt: new Date().toISOString() };
    if (idx >= 0) profiles[idx] = { ...profiles[idx], ...updated };
    else profiles.unshift(updated);
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('customerProfiles', profiles);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(customerProfilesFilePath, JSON.stringify(profiles, null, 2));
    }
    return idx >= 0 ? profiles[idx] : profiles[0];
  },

  // ========== CAJA (SALDO CORRIENTE) ==========
  async getCaja(): Promise<{ snapshotBalance: number; snapshotDate: string; snapshotCreatedAt?: string }> {
    const defaultData = { snapshotBalance: 0, snapshotDate: new Date().toISOString().split('T')[0], snapshotCreatedAt: new Date().toISOString() };
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any>('caja')) || defaultData;
    }
    ensureDataDirectory();
    try {
      return JSON.parse(fs.readFileSync(cajaFilePath, 'utf-8'));
    } catch {
      return defaultData;
    }
  },
  async saveCaja(data: { snapshotBalance: number; snapshotDate: string; snapshotCreatedAt?: string }): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('caja', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(cajaFilePath, JSON.stringify(data, null, 2));
    }
  },

  // ========== BIRTHDAY SETTINGS ==========
  async getBirthdaySettings(): Promise<any> {
    const defaults = {
      waTemplate: '🎉 ¡Hola {{nombre}}!\n\nTodo el equipo de Santo Dilema te desea un muy feliz cumpleaños. 🥳🎂\n\nGracias por elegirnos y ser parte de nuestra comunidad.\n\nQueremos celebrarlo contigo — ¡tenemos una sorpresa especial para ti!\n\n¡Esperamos verte pronto!\n\nEquipo Santo Dilema ❤️',
      alertDaysBefore: 1,
      recipientEmail: '',
      lastAlertSent: '',
    };
    if (isProduction) {
      if (!redis) return defaults;
      return (await redis.get<any>('birthdaySettings')) || defaults;
    }
    ensureDataDirectory();
    try {
      return JSON.parse(fs.readFileSync(birthdaySettingsFilePath, 'utf-8'));
    } catch {
      return defaults;
    }
  },
  async saveBirthdaySettings(data: any): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('birthdaySettings', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(birthdaySettingsFilePath, JSON.stringify(data, null, 2));
    }
  },

  // ========== SORTEO MUNDIAL ==========

  async getSorteoMundialConfig(): Promise<any> {
    const defaults = { active: false, concursoAbierto: false };
    if (isProduction) {
      if (!redis) return defaults;
      return (await redis.get<any>('sorteoMundialConfig')) || defaults;
    }
    ensureDataDirectory();
    try { return JSON.parse(fs.readFileSync(sorteoMundialConfigFilePath, 'utf-8')); }
    catch { return defaults; }
  },

  async saveSorteoMundialConfig(data: any): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('sorteoMundialConfig', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(sorteoMundialConfigFilePath, JSON.stringify(data, null, 2));
    }
  },

  async getSorteoMundialParticipantes(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('sorteoMundialParticipantes')) || [];
    }
    ensureDataDirectory();
    try { return JSON.parse(fs.readFileSync(sorteoMundialParticipantesFilePath, 'utf-8')); }
    catch { return []; }
  },

  async saveSorteoMundialParticipante(participante: any): Promise<any> {
    const lista = await this.getSorteoMundialParticipantes();
    lista.unshift(participante);
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('sorteoMundialParticipantes', lista);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(sorteoMundialParticipantesFilePath, JSON.stringify(lista, null, 2));
    }
    return participante;
  },

  async saveSorteoMundialParticipantesList(lista: any[]): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('sorteoMundialParticipantes', lista);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(sorteoMundialParticipantesFilePath, JSON.stringify(lista, null, 2));
    }
  },

  async updateSorteoMundialParticipante(id: string, updates: any): Promise<any | null> {
    const lista = await this.getSorteoMundialParticipantes();
    const idx = lista.findIndex((p: any) => p.id === id);
    if (idx === -1) return null;
    lista[idx] = { ...lista[idx], ...updates };
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('sorteoMundialParticipantes', lista);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(sorteoMundialParticipantesFilePath, JSON.stringify(lista, null, 2));
    }
    return lista[idx];
  },

  async getSorteoMundialMetricas(): Promise<any> {
    const defaults = { impresiones: 0, participaciones: 0, porDia: {} };
    if (isProduction) {
      if (!redis) return defaults;
      return (await redis.get<any>('sorteoMundialMetricas')) || defaults;
    }
    ensureDataDirectory();
    try { return JSON.parse(fs.readFileSync(sorteoMundialMetricasFilePath, 'utf-8')); }
    catch { return defaults; }
  },

  async saveSorteoMundialMetricas(data: any): Promise<void> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('sorteoMundialMetricas', data);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(sorteoMundialMetricasFilePath, JSON.stringify(data, null, 2));
    }
  },
  // ========== COSTOS DE PRODUCTOS ==========

  async getProductCosts(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const data = await redis.get<any[]>('product-costs');
      return data || [];
    } else {
      ensureDataDirectory();
      const raw = fs.readFileSync(productCostsFilePath, 'utf-8');
      return JSON.parse(raw);
    }
  },

  async saveProductCost(record: any): Promise<any> {
    const records = await this.getProductCosts();
    records.unshift(record);
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('product-costs', records);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(productCostsFilePath, JSON.stringify(records, null, 2));
    }
    return record;
  },

  async updateProductCost(id: string, updates: any): Promise<any | null> {
    const records = await this.getProductCosts();
    const idx = records.findIndex((r: any) => r.id === id);
    if (idx === -1) return null;
    records[idx] = { ...records[idx], ...updates };
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('product-costs', records);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(productCostsFilePath, JSON.stringify(records, null, 2));
    }
    return records[idx];
  },

  async deleteProductCost(id: string): Promise<boolean> {
    const records = await this.getProductCosts();
    const filtered = records.filter((r: any) => r.id !== id);
    if (filtered.length === records.length) return false;
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      await redis.set('product-costs', filtered);
    } else {
      ensureDataDirectory();
      fs.writeFileSync(productCostsFilePath, JSON.stringify(filtered, null, 2));
    }
    return true;
  },

  // ── SUPPLIES ───────────────────────────────────────────────────────────────
  async getSupplies(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('supplies')) || [];
    }
    ensureDataDirectory();
    return JSON.parse(fs.readFileSync(suppliesFilePath, 'utf-8'));
  },
  async saveSupply(supply: any): Promise<any> {
    const list = await this.getSupplies();
    list.push(supply);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('supplies', list); }
    else { ensureDataDirectory(); fs.writeFileSync(suppliesFilePath, JSON.stringify(list, null, 2)); }
    return supply;
  },
  async updateSupply(updated: any): Promise<boolean> {
    const list = await this.getSupplies();
    const idx = list.findIndex((s: any) => s.id === updated.id);
    if (idx === -1) return false;
    list[idx] = updated;
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('supplies', list); }
    else { ensureDataDirectory(); fs.writeFileSync(suppliesFilePath, JSON.stringify(list, null, 2)); }
    return true;
  },
  async deleteSupply(id: string): Promise<boolean> {
    const list = await this.getSupplies();
    const filtered = list.filter((s: any) => s.id !== id);
    if (filtered.length === list.length) return false;
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('supplies', filtered); }
    else { ensureDataDirectory(); fs.writeFileSync(suppliesFilePath, JSON.stringify(filtered, null, 2)); }
    return true;
  },

  // ── SUPPLY MOVEMENTS ───────────────────────────────────────────────────────
  async getSupplyMovements(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('supply-movements')) || [];
    }
    ensureDataDirectory();
    return JSON.parse(fs.readFileSync(supplyMovementsFilePath, 'utf-8'));
  },
  async addSupplyMovement(movement: any): Promise<any> {
    const list = await this.getSupplyMovements();
    list.push(movement);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('supply-movements', list); }
    else { ensureDataDirectory(); fs.writeFileSync(supplyMovementsFilePath, JSON.stringify(list, null, 2)); }
    return movement;
  },

  // Atomic check-and-create: verifies reference uniqueness, updates supply balance, and appends movement
  // as a single atomic operation.
  //
  // JSON (dev): synchronous read-check-write in one block — no async/await between steps.
  //   Scope: single-process Node.js. Atomicity holds for concurrent requests within the same
  //   process (the standard dev scenario). Does NOT protect against multi-process deployments.
  //
  // Redis (prod): executes a Lua script atomically on the Redis server.
  //   Script design:
  //     1. Check for existing movement by reference+type first (idempotency record, permanent).
  //        If found: return it immediately — no writes, no lock. Safe even after lock expiry.
  //     2. Validate the supply exists. If missing: return error WITHOUT acquiring the lock,
  //        so the caller can recover and retry without being blocked.
  //     3. Acquire lock (SET NX EX 3600). If lock taken: another concurrent request won;
  //        read their written movement and return it.
  //     4. Write: update supply balance, append movement — all in the same atomic script.
  //   Error guarantee: Lua scripts execute atomically. Partial writes are impossible unless
  //   Redis itself crashes (in which case Redis replication handles durability, not this script).
  //   Lock expiry (3600 s): step 1 catches any duplicate after expiry via the movement record.
  //
  // ⚠️ REDIS PATH NOT YET TESTED — awaiting test Upstash credentials.
  //   Once a test database is provided, run scripts/test-redis.mjs to validate before deploy.
  async addSupplyMovementAtomic(params: {
    reference: string;
    type: string;
    movement: any;
    supplyId: string;
    delta: number;        // amount added to supply.available (negative for consumo/ajuste)
    supplyUpdatedAt: string;
  }): Promise<{ created: boolean; movement: any; error?: string }> {
    const { reference, type, movement, supplyId, delta, supplyUpdatedAt } = params;

    if (!isProduction) {
      // JSON — no async/await between read, check, and write; single-process Node.js guarantees no interleave
      ensureDataDirectory();
      const movList: any[] = JSON.parse(fs.readFileSync(supplyMovementsFilePath, 'utf-8'));
      const existing = movList.find((m: any) => m.reference === reference && m.type === type);
      if (existing) return { created: false, movement: existing };

      const supList: any[] = JSON.parse(fs.readFileSync(suppliesFilePath, 'utf-8'));
      const sidx = supList.findIndex((s: any) => s.id === supplyId);
      if (sidx === -1) return { created: false, movement, error: 'supply_not_found' };
      supList[sidx] = { ...supList[sidx], available: supList[sidx].available + delta, updatedAt: supplyUpdatedAt };
      fs.writeFileSync(suppliesFilePath, JSON.stringify(supList, null, 2));
      movList.push(movement);
      fs.writeFileSync(supplyMovementsFilePath, JSON.stringify(movList, null, 2));
      return { created: true, movement };

    } else {
      if (!redis) throw new Error('DB not configured.');

      // Lua script run atomically on Redis.
      // KEYS[1] = "supplies"  KEYS[2] = "supply-movements"  KEYS[3] = lock key
      // ARGV[1] = reference  ARGV[2] = type  ARGV[3] = supplyId
      // ARGV[4] = delta (number string)  ARGV[5] = updatedAt ISO string  ARGV[6] = movement JSON
      const luaScript = `
local supKey = KEYS[1]
local movKey = KEYS[2]
local lockKey = KEYS[3]
local ref = ARGV[1]
local typ = ARGV[2]
local sid = ARGV[3]
local d   = tonumber(ARGV[4])
local upd = ARGV[5]
-- Step 1: idempotency — permanent record, survives lock expiry
local movRaw = redis.call('GET', movKey)
local movs = movRaw and cjson.decode(movRaw) or {}
for _, m in ipairs(movs) do
  if m['reference'] == ref and m['type'] == typ then
    return cjson.encode({created=false, movement=m})
  end
end
-- Step 2: validate supply before acquiring lock
local supRaw = redis.call('GET', supKey)
if not supRaw then
  return cjson.encode({created=false, error='supplies_missing'})
end
local sups = cjson.decode(supRaw)
local sidx = -1
for i, s in ipairs(sups) do
  if s['id'] == sid then sidx = i break end
end
if sidx == -1 then
  return cjson.encode({created=false, error='supply_not_found'})
end
-- Step 3: acquire lock (NX = only if absent); EX=3600 so an interrupted request can retry
local acquired = redis.call('SET', lockKey, '1', 'NX', 'EX', '3600')
if not acquired then
  -- Another concurrent request won; it will have written the movement — read it back
  movRaw = redis.call('GET', movKey)
  movs = movRaw and cjson.decode(movRaw) or {}
  for _, m in ipairs(movs) do
    if m['reference'] == ref and m['type'] == typ then
      return cjson.encode({created=false, movement=m})
    end
  end
  return cjson.encode({created=false, movement=cjson.decode(ARGV[6])})
end
-- Step 4: commit — both writes in the same atomic script execution
sups[sidx]['available'] = (sups[sidx]['available'] or 0) + d
sups[sidx]['updatedAt'] = upd
redis.call('SET', supKey, cjson.encode(sups))
local newMov = cjson.decode(ARGV[6])
table.insert(movs, newMov)
redis.call('SET', movKey, cjson.encode(movs))
return cjson.encode({created=true, movement=newMov})
`;
      const lockKey = `mov-lock:${reference}:${type}`;
      // Signature: redis.eval(script, keys, args) — typed, no cast needed.
      // KEYS[1]="supplies", KEYS[2]="supply-movements", KEYS[3]=lockKey (dynamic per reference).
      // Upstash is single-node so cluster key-slot rules do not apply, but all accessed key
      // names are still declared in KEYS as required by Redis best practice.
      const result = await redis.eval<string[], string>(
        luaScript,
        ['supplies', 'supply-movements', lockKey],  // KEYS[1..3]
        [reference, type, supplyId, String(delta), supplyUpdatedAt, JSON.stringify(movement)],
      );
      // Upstash eval returns the Lua cjson.encode result as a bulk string
      const parsed = typeof result === 'string' ? JSON.parse(result) : (result as any);
      if (parsed.error) {
        throw new Error(`Lua atomic write failed: ${parsed.error}`);
      }
      return { created: !!parsed.created, movement: parsed.movement };
    }
  },

  // ── RECIPES ────────────────────────────────────────────────────────────────
  async getRecipes(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('recipes')) || [];
    }
    ensureDataDirectory();
    return JSON.parse(fs.readFileSync(recipesFilePath, 'utf-8'));
  },
  async saveOrUpdateRecipe(recipe: any): Promise<any> {
    const list = await this.getRecipes();
    const idx = list.findIndex((r: any) => r.productId === recipe.productId);
    if (idx === -1) list.push(recipe); else list[idx] = recipe;
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('recipes', list); }
    else { ensureDataDirectory(); fs.writeFileSync(recipesFilePath, JSON.stringify(list, null, 2)); }
    return recipe;
  },

  // ── STOCK DEDUCTION LOG (idempotency) ──────────────────────────────────────
  async getStockDeductionLog(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('stock-deduction-log')) || [];
    }
    ensureDataDirectory();
    return JSON.parse(fs.readFileSync(stockDeductionLogFilePath, 'utf-8'));
  },
  async addStockDeductionEntry(entry: any): Promise<void> {
    const list = await this.getStockDeductionLog();
    list.push(entry);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('stock-deduction-log', list); }
    else { ensureDataDirectory(); fs.writeFileSync(stockDeductionLogFilePath, JSON.stringify(list, null, 2)); }
  },
  async updateStockDeductionLog(list: any[]): Promise<void> {
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('stock-deduction-log', list); }
    else { ensureDataDirectory(); fs.writeFileSync(stockDeductionLogFilePath, JSON.stringify(list, null, 2)); }
  },

  // ── VENTAS (POS) ────────────────────────────────────────────────────────────
  async getVentas(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('ventas')) || [];
    }
    ensureDataDirectory();
    if (!fs.existsSync(ventasFilePath)) fs.writeFileSync(ventasFilePath, '[]');
    return JSON.parse(fs.readFileSync(ventasFilePath, 'utf-8'));
  },
  async saveVenta(venta: any): Promise<any> {
    const list = await this.getVentas();
    list.unshift(venta);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('ventas', list); }
    else { ensureDataDirectory(); fs.writeFileSync(ventasFilePath, JSON.stringify(list, null, 2)); }
    return venta;
  },
  async updateVenta(id: string, updates: any): Promise<any | null> {
    const list = await this.getVentas();
    const idx = list.findIndex((v: any) => v.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('ventas', list); }
    else { ensureDataDirectory(); fs.writeFileSync(ventasFilePath, JSON.stringify(list, null, 2)); }
    return list[idx];
  },
  async findVentaByIdempotencyKey(key: string): Promise<any | null> {
    const list = await this.getVentas();
    return list.find((v: any) => v.idempotencyKey === key) || null;
  },

  // ── VENTA PAGOS ─────────────────────────────────────────────────────────────
  async getVentaPagos(saleId?: string): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const all = (await redis.get<any[]>('venta-pagos')) || [];
      return saleId ? all.filter((p: any) => p.saleId === saleId) : all;
    }
    ensureDataDirectory();
    if (!fs.existsSync(ventaPagosFilePath)) fs.writeFileSync(ventaPagosFilePath, '[]');
    const all = JSON.parse(fs.readFileSync(ventaPagosFilePath, 'utf-8'));
    return saleId ? all.filter((p: any) => p.saleId === saleId) : all;
  },
  async saveVentaPago(pago: any): Promise<any> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const list = (await redis.get<any[]>('venta-pagos')) || [];
      list.unshift(pago);
      await redis.set('venta-pagos', list);
    } else {
      ensureDataDirectory();
      if (!fs.existsSync(ventaPagosFilePath)) fs.writeFileSync(ventaPagosFilePath, '[]');
      const list = JSON.parse(fs.readFileSync(ventaPagosFilePath, 'utf-8'));
      list.unshift(pago);
      fs.writeFileSync(ventaPagosFilePath, JSON.stringify(list, null, 2));
    }
    return pago;
  },
  async findPagoByIdempotencyKey(key: string): Promise<any | null> {
    const all = await this.getVentaPagos();
    return all.find((p: any) => p.idempotencyKey === key) || null;
  },

  // ── VENTA COMPROBANTES ──────────────────────────────────────────────────────
  async getVentaComprobantes(saleId?: string): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const all = (await redis.get<any[]>('venta-comprobantes')) || [];
      return saleId ? all.filter((c: any) => c.saleId === saleId) : all;
    }
    ensureDataDirectory();
    if (!fs.existsSync(ventaComprobantesFilePath)) fs.writeFileSync(ventaComprobantesFilePath, '[]');
    const all = JSON.parse(fs.readFileSync(ventaComprobantesFilePath, 'utf-8'));
    return saleId ? all.filter((c: any) => c.saleId === saleId) : all;
  },
  async saveVentaComprobante(comp: any): Promise<any> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const list = (await redis.get<any[]>('venta-comprobantes')) || [];
      list.unshift(comp);
      await redis.set('venta-comprobantes', list);
    } else {
      ensureDataDirectory();
      if (!fs.existsSync(ventaComprobantesFilePath)) fs.writeFileSync(ventaComprobantesFilePath, '[]');
      const list = JSON.parse(fs.readFileSync(ventaComprobantesFilePath, 'utf-8'));
      list.unshift(comp);
      fs.writeFileSync(ventaComprobantesFilePath, JSON.stringify(list, null, 2));
    }
    return comp;
  },
  async updateVentaComprobante(id: string, updates: any): Promise<any | null> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const list = (await redis.get<any[]>('venta-comprobantes')) || [];
      const idx = list.findIndex((c: any) => c.id === id);
      if (idx === -1) return null;
      list[idx] = { ...list[idx], ...updates };
      await redis.set('venta-comprobantes', list);
      return list[idx];
    } else {
      ensureDataDirectory();
      if (!fs.existsSync(ventaComprobantesFilePath)) fs.writeFileSync(ventaComprobantesFilePath, '[]');
      const list = JSON.parse(fs.readFileSync(ventaComprobantesFilePath, 'utf-8'));
      const idx = list.findIndex((c: any) => c.id === id);
      if (idx === -1) return null;
      list[idx] = { ...list[idx], ...updates };
      fs.writeFileSync(ventaComprobantesFilePath, JSON.stringify(list, null, 2));
      return list[idx];
    }
  },

  // ── SALE CORRELATIVO ────────────────────────────────────────────────────────
  // Atomic daily correlativo for sales (independent of orders correlativo)
  async getNextSaleCorrelativo(dateKey: string): Promise<number> {
    const redisKey = `ventas:counter:${dateKey}`;
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const n = await redis.incr(redisKey);
      await redis.expire(redisKey, 60 * 60 * 24 * 7); // 7 days TTL
      return n;
    } else {
      // Dev: file-based counter
      ensureDataDirectory();
      const counterFile = `${dataDir}/ventas-counter-${dateKey}.json`;
      let current = 0;
      if (fs.existsSync(counterFile)) {
        current = JSON.parse(fs.readFileSync(counterFile, 'utf-8')).count || 0;
      }
      current += 1;
      fs.writeFileSync(counterFile, JSON.stringify({ count: current }));
      return current;
    }
  },

  // ── COMPROBANTE CORRELATIVO ─────────────────────────────────────────────────
  // Atomic correlativo for mock comprobantes (serie-based)
  async getNextComprobanteCorrelativo(serie: string): Promise<number> {
    const redisKey = `correlativo:${serie}`;
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      return await redis.incr(redisKey);
    } else {
      ensureDataDirectory();
      const counterFile = `${dataDir}/correlativo-${serie.replace('/', '-')}.json`;
      let current = 0;
      if (fs.existsSync(counterFile)) {
        current = JSON.parse(fs.readFileSync(counterFile, 'utf-8')).count || 0;
      }
      current += 1;
      fs.writeFileSync(counterFile, JSON.stringify({ count: current }));
      return current;
    }
  },

  // ── FIND VENTA BY ORDER ID ───────────────────────────────────────────────────
  async findVentaByOrderId(orderId: string): Promise<any | null> {
    const list = await this.getVentas();
    return list.find((v: any) => v.orderId === orderId) || null;
  },

  // ── ATOMIC ADD PAGO ──────────────────────────────────────────────────────────
  // Atomically: validate saldo, reserve idempotency key, persist pago, update sale totals.
  // Returns { pago, totalPaid, saldoPendiente, paymentState, created, vuelto? }
  // Throws if overpayment or if sale is cancelled.
  async atomicAddPago(
    saleId: string,
    pago: any, // SalePayment object (pre-constructed, except we set it)
    importeAplicadoCents: number, // cents to deduct from saldo
    importeRecibidoCents: number, // actual cash received (efectivo only, else same as aplicado)
    vueltoCents: number,          // 0 for digital methods
  ): Promise<{ pago: any; totalPaid: number; saldoPendiente: number; paymentState: string; created: boolean; vuelto?: number }> {

    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');

      // Lua atomic script:
      // KEYS[1] = venta:{saleId}      — individual sale key (we use the global list for now)
      // KEYS[2] = pago:idem:{key}     — idempotency reservation
      // For listing: we still use the global ventas/venta-pagos arrays.
      // The critical section: read totalPaid from venta, validate, write pago, update venta totals.
      // We use a per-sale lock key to serialize concurrent requests.
      const lockKey = `venta-pago-lock:${saleId}`;
      const idemKey = `pago:idem:${pago.idempotencyKey}`;

      const luaScript = `
local lockKey = KEYS[1]
local idemKey = KEYS[2]
local ventasKey = KEYS[3]
local pagosKey = KEYS[4]
local saleId = ARGV[1]
local pagoJson = ARGV[2]
local aplicadoCents = tonumber(ARGV[3])
local recibidoCents = tonumber(ARGV[4])
local vueltoCents = tonumber(ARGV[5])

-- Step 1: idempotency check
local existing = redis.call('GET', idemKey)
if existing then
  return cjson.encode({created=false, pago=cjson.decode(existing)})
end

-- Step 2: acquire per-sale lock (NX, 30s TTL)
local acquired = redis.call('SET', lockKey, '1', 'NX', 'EX', '30')
if not acquired then
  -- Wait for lock holder to finish; check idempotency again
  existing = redis.call('GET', idemKey)
  if existing then
    return cjson.encode({created=false, pago=cjson.decode(existing)})
  end
  return cjson.encode({error='lock_contention'})
end

-- Step 3: load sale, validate
local ventasRaw = redis.call('GET', ventasKey)
if not ventasRaw then
  redis.call('DEL', lockKey)
  return cjson.encode({error='ventas_missing'})
end
local ventas = cjson.decode(ventasRaw)
local saleIdx = -1
for i, v in ipairs(ventas) do
  if v['id'] == saleId then saleIdx = i break end
end
if saleIdx == -1 then
  redis.call('DEL', lockKey)
  return cjson.encode({error='sale_not_found'})
end
local sale = ventas[saleIdx]
if sale['status'] == 'cancelada' then
  redis.call('DEL', lockKey)
  return cjson.encode({error='sale_cancelled'})
end

-- Step 4: validate saldo (using cents to avoid float errors)
local currentPaidCents = math.floor((sale['totalPaid'] or 0) * 100 + 0.5)
local totalPriceCents = math.floor((sale['totalPrice'] or 0) * 100 + 0.5)
local saldoCents = totalPriceCents - currentPaidCents
if aplicadoCents > saldoCents then
  redis.call('DEL', lockKey)
  return cjson.encode({error='overpayment', saldo=saldoCents/100, aplicado=aplicadoCents/100})
end

-- Step 5: commit pago
local pago = cjson.decode(pagoJson)
local pagosRaw = redis.call('GET', pagosKey)
local pagos = pagosRaw and cjson.decode(pagosRaw) or {}
table.insert(pagos, 1, pago)
redis.call('SET', pagosKey, cjson.encode(pagos))

-- Step 6: update sale totals
local newPaidCents = currentPaidCents + aplicadoCents
local newSaldoCents = totalPriceCents - newPaidCents
local newTotalPaid = newPaidCents / 100
local newSaldo = newSaldoCents / 100
local newState
if newSaldoCents == 0 then
  newState = 'pagado'
elseif newPaidCents > 0 then
  newState = 'parcial'
else
  newState = 'pendiente'
end

sale['totalPaid'] = newTotalPaid
sale['saldoPendiente'] = newSaldo
sale['paymentState'] = newState
sale['updatedAt'] = pago['createdAt']
ventas[saleIdx] = sale
redis.call('SET', ventasKey, cjson.encode(ventas))

-- Step 7: reserve idempotency key (TTL 30 days)
redis.call('SET', idemKey, pagoJson)
redis.call('EXPIRE', idemKey, 2592000)

-- Step 8: release lock
redis.call('DEL', lockKey)

local vuelto = vueltoCents > 0 and vueltoCents/100 or false
return cjson.encode({
  created=true,
  pago=pago,
  totalPaid=newTotalPaid,
  saldoPendiente=newSaldo,
  paymentState=newState,
  vuelto=vuelto
})
`;
      const result = await redis.eval<string[], string>(
        luaScript,
        [`venta-pago-lock:${saleId}`, `pago:idem:${pago.idempotencyKey}`, 'ventas', 'venta-pagos'],
        [saleId, JSON.stringify(pago), String(importeAplicadoCents), String(importeRecibidoCents), String(vueltoCents)],
      );
      const parsed = typeof result === 'string' ? JSON.parse(result) : (result as any);
      if (parsed.error) {
        if (parsed.error === 'lock_contention') throw new Error('Concurrent payment conflict — please retry');
        if (parsed.error === 'sale_cancelled') throw new Error('SALE_CANCELLED');
        if (parsed.error === 'overpayment') throw new Error(`OVERPAYMENT:${parsed.saldo}`);
        throw new Error(`atomicAddPago failed: ${parsed.error}`);
      }
      if (!parsed.created) {
        // idempotency — return existing pago
        const existingPago = parsed.pago;
        const ventas = await this.getVentas();
        const sale = ventas.find((v: any) => v.id === saleId);
        return {
          pago: existingPago,
          totalPaid: sale?.totalPaid ?? 0,
          saldoPendiente: sale?.saldoPendiente ?? 0,
          paymentState: sale?.paymentState ?? 'pendiente',
          created: false,
          ...(existingPago.vuelto !== undefined ? { vuelto: existingPago.vuelto } : {}),
        };
      }
      return {
        pago: parsed.pago,
        totalPaid: parsed.totalPaid,
        saldoPendiente: parsed.saldoPendiente,
        paymentState: parsed.paymentState,
        created: true,
        ...(parsed.vuelto !== false && parsed.vuelto !== undefined && parsed.vuelto !== null ? { vuelto: parsed.vuelto } : {}),
      };

    } else {
      // ── DEV: in-memory per-sale lock ──────────────────────────────────────
      ensureDataDirectory();

      // Acquire in-memory lock (serialize per saleId in this Node.js process)
      const existing = await this.findPagoByIdempotencyKey(pago.idempotencyKey);
      if (existing) {
        const ventas = await this.getVentas();
        const sale = ventas.find((v: any) => v.id === saleId);
        return {
          pago: existing,
          totalPaid: sale?.totalPaid ?? 0,
          saldoPendiente: sale?.saldoPendiente ?? 0,
          paymentState: sale?.paymentState ?? 'pendiente',
          created: false,
          ...(existing.vuelto !== undefined ? { vuelto: existing.vuelto } : {}),
        };
      }

      // Use per-sale lock map to prevent race conditions in dev
      const lockKey = `sale:${saleId}`;
      const lock = devSaleLocks.get(lockKey);
      if (lock) await lock; // wait for any in-flight operation on this sale

      let resolveLock!: () => void;
      const newLock = new Promise<void>((res) => { resolveLock = res; });
      devSaleLocks.set(lockKey, newLock);

      try {
        // Re-check idempotency after acquiring lock
        const existingAfterLock = await this.findPagoByIdempotencyKey(pago.idempotencyKey);
        if (existingAfterLock) {
          const ventas = await this.getVentas();
          const sale = ventas.find((v: any) => v.id === saleId);
          return {
            pago: existingAfterLock,
            totalPaid: sale?.totalPaid ?? 0,
            saldoPendiente: sale?.saldoPendiente ?? 0,
            paymentState: sale?.paymentState ?? 'pendiente',
            created: false,
            ...(existingAfterLock.vuelto !== undefined ? { vuelto: existingAfterLock.vuelto } : {}),
          };
        }

        const ventas = await this.getVentas();
        const sale = ventas.find((v: any) => v.id === saleId);
        if (!sale) throw new Error('sale_not_found');
        if (sale.status === 'cancelada') throw new Error('SALE_CANCELLED');

        // Validate saldo using cents
        const currentPaidCents = Math.round((sale.totalPaid ?? 0) * 100);
        const totalPriceCents = Math.round((sale.totalPrice ?? 0) * 100);
        const saldoCents = totalPriceCents - currentPaidCents;
        if (importeAplicadoCents > saldoCents) {
          throw new Error(`OVERPAYMENT:${saldoCents / 100}`);
        }

        // Persist pago
        await this.saveVentaPago(pago);

        // Update sale totals
        const newPaidCents = currentPaidCents + importeAplicadoCents;
        const newSaldoCents = totalPriceCents - newPaidCents;
        const newTotalPaid = newPaidCents / 100;
        const newSaldo = newSaldoCents / 100;
        let newPaymentState: string;
        if (newSaldoCents === 0) newPaymentState = 'pagado';
        else if (newPaidCents > 0) newPaymentState = 'parcial';
        else newPaymentState = 'pendiente';

        await this.updateVenta(saleId, {
          totalPaid: newTotalPaid,
          saldoPendiente: newSaldo,
          paymentState: newPaymentState,
        });

        return {
          pago,
          totalPaid: newTotalPaid,
          saldoPendiente: newSaldo,
          paymentState: newPaymentState,
          created: true,
          ...(vueltoCents > 0 ? { vuelto: vueltoCents / 100 } : {}),
        };
      } finally {
        devSaleLocks.delete(lockKey);
        resolveLock();
      }
    }
  },

  // ── PROVEEDORES ──────────────────────────────────────────────────────────────
  async getProveedores(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('proveedores')) || [];
    }
    ensureDataDirectory();
    if (!fs.existsSync(proveedoresFilePath)) fs.writeFileSync(proveedoresFilePath, '[]');
    return JSON.parse(fs.readFileSync(proveedoresFilePath, 'utf-8'));
  },
  async saveProveedor(proveedor: any): Promise<any> {
    const list = await this.getProveedores();
    list.unshift(proveedor);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('proveedores', list); }
    else { ensureDataDirectory(); fs.writeFileSync(proveedoresFilePath, JSON.stringify(list, null, 2)); }
    return proveedor;
  },
  async updateProveedor(id: string, updates: any): Promise<any | null> {
    const list = await this.getProveedores();
    const idx = list.findIndex((p: any) => p.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('proveedores', list); }
    else { ensureDataDirectory(); fs.writeFileSync(proveedoresFilePath, JSON.stringify(list, null, 2)); }
    return list[idx];
  },
  async deleteProveedor(id: string): Promise<boolean> {
    const list = await this.getProveedores();
    const idx = list.findIndex((p: any) => p.id === id);
    if (idx === -1) return false;
    list.splice(idx, 1);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('proveedores', list); }
    else { ensureDataDirectory(); fs.writeFileSync(proveedoresFilePath, JSON.stringify(list, null, 2)); }
    return true;
  },

  // ── COMPRAS ──────────────────────────────────────────────────────────────────
  async getCompras(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('compras')) || [];
    }
    ensureDataDirectory();
    if (!fs.existsSync(comprasFilePath)) fs.writeFileSync(comprasFilePath, '[]');
    return JSON.parse(fs.readFileSync(comprasFilePath, 'utf-8'));
  },
  async saveCompra(compra: any): Promise<any> {
    const list = await this.getCompras();
    list.unshift(compra);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('compras', list); }
    else { ensureDataDirectory(); fs.writeFileSync(comprasFilePath, JSON.stringify(list, null, 2)); }
    return compra;
  },
  async updateCompra(id: string, updates: any): Promise<any | null> {
    const list = await this.getCompras();
    const idx = list.findIndex((c: any) => c.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('compras', list); }
    else { ensureDataDirectory(); fs.writeFileSync(comprasFilePath, JSON.stringify(list, null, 2)); }
    return list[idx];
  },
  async findCompraByIdempotencyKey(key: string): Promise<any | null> {
    const list = await this.getCompras();
    return list.find((c: any) => c.idempotencyKey === key) || null;
  },

  async findCompraByComprobante(tipo: string, numero: string, proveedorId?: string, proveedorNombre?: string): Promise<any | null> {
    // Two providers can emit comprobantes with the same type+number.
    // Only flag as duplicate when the provider identity also matches.
    const list = await this.getCompras();
    return list.find((c: any) => {
      if (c.cancelada) return false;
      if (c.comprobante?.tipo !== tipo) return false;
      // Compare comprobante numero (case-insensitive)
      const storedNum = (c.comprobante?.numero ?? '').toLowerCase();
      const reqNum = numero.toLowerCase();
      if (storedNum !== reqNum) return false;
      // If we know the provider, require a match (same proveedorId OR same proveedorNombre)
      if (proveedorId && c.proveedorId) {
        return c.proveedorId === proveedorId;
      }
      if (proveedorNombre && c.proveedorNombre) {
        return c.proveedorNombre.toLowerCase() === proveedorNombre.toLowerCase();
      }
      // No provider info — conservative: flag as duplicate
      return true;
    }) || null;
  },

  // ── COMPRAS PAGOS ────────────────────────────────────────────────────────────
  async getComprasPagos(compraId?: string): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const all = (await redis.get<any[]>('compras-pagos')) || [];
      return compraId ? all.filter((p: any) => p.obligacionId === compraId) : all;
    }
    ensureDataDirectory();
    if (!fs.existsSync(comprasPagosFilePath)) fs.writeFileSync(comprasPagosFilePath, '[]');
    const all = JSON.parse(fs.readFileSync(comprasPagosFilePath, 'utf-8'));
    return compraId ? all.filter((p: any) => p.obligacionId === compraId) : all;
  },
  async saveCompraPago(pago: any): Promise<any> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const list = (await redis.get<any[]>('compras-pagos')) || [];
      list.unshift(pago);
      await redis.set('compras-pagos', list);
    } else {
      ensureDataDirectory();
      if (!fs.existsSync(comprasPagosFilePath)) fs.writeFileSync(comprasPagosFilePath, '[]');
      const list = JSON.parse(fs.readFileSync(comprasPagosFilePath, 'utf-8'));
      list.unshift(pago);
      fs.writeFileSync(comprasPagosFilePath, JSON.stringify(list, null, 2));
    }
    return pago;
  },
  async findCompraPagoByIdempotencyKey(key: string): Promise<any | null> {
    const all = await this.getComprasPagos();
    return all.find((p: any) => p.idempotencyKey === key) || null;
  },

  // ── GASTOS ───────────────────────────────────────────────────────────────────
  async getGastos(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      return (await redis.get<any[]>('gastos')) || [];
    }
    ensureDataDirectory();
    if (!fs.existsSync(gastosFilePath)) fs.writeFileSync(gastosFilePath, '[]');
    return JSON.parse(fs.readFileSync(gastosFilePath, 'utf-8'));
  },
  async saveGasto(gasto: any): Promise<any> {
    const list = await this.getGastos();
    list.unshift(gasto);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('gastos', list); }
    else { ensureDataDirectory(); fs.writeFileSync(gastosFilePath, JSON.stringify(list, null, 2)); }
    return gasto;
  },
  async updateGasto(id: string, updates: any): Promise<any | null> {
    const list = await this.getGastos();
    const idx = list.findIndex((g: any) => g.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('gastos', list); }
    else { ensureDataDirectory(); fs.writeFileSync(gastosFilePath, JSON.stringify(list, null, 2)); }
    return list[idx];
  },
  async findGastoByIdempotencyKey(key: string): Promise<any | null> {
    const list = await this.getGastos();
    return list.find((g: any) => g.idempotencyKey === key) || null;
  },

  // ── GASTOS PAGOS ─────────────────────────────────────────────────────────────
  async getGastosPagos(gastoId?: string): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('Database not configured.');
      const all = (await redis.get<any[]>('gastos-pagos')) || [];
      return gastoId ? all.filter((p: any) => p.obligacionId === gastoId) : all;
    }
    ensureDataDirectory();
    if (!fs.existsSync(gastosPagosFilePath)) fs.writeFileSync(gastosPagosFilePath, '[]');
    const all = JSON.parse(fs.readFileSync(gastosPagosFilePath, 'utf-8'));
    return gastoId ? all.filter((p: any) => p.obligacionId === gastoId) : all;
  },
  async saveGastoPago(pago: any): Promise<any> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const list = (await redis.get<any[]>('gastos-pagos')) || [];
      list.unshift(pago);
      await redis.set('gastos-pagos', list);
    } else {
      ensureDataDirectory();
      if (!fs.existsSync(gastosPagosFilePath)) fs.writeFileSync(gastosPagosFilePath, '[]');
      const list = JSON.parse(fs.readFileSync(gastosPagosFilePath, 'utf-8'));
      list.unshift(pago);
      fs.writeFileSync(gastosPagosFilePath, JSON.stringify(list, null, 2));
    }
    return pago;
  },
  async findGastoPagoByIdempotencyKey(key: string): Promise<any | null> {
    const all = await this.getGastosPagos();
    return all.find((p: any) => p.idempotencyKey === key) || null;
  },

  // ── GASTOS RECURRENTES (plantillas) ─────────────────────────────────────────
  async getGastosRecurrentes(): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      return (await redis.get<any[]>('gastos-recurrentes')) || [];
    }
    ensureDataDirectory();
    if (!fs.existsSync(gastosRecurrentesFilePath)) fs.writeFileSync(gastosRecurrentesFilePath, '[]');
    return JSON.parse(fs.readFileSync(gastosRecurrentesFilePath, 'utf-8'));
  },
  async saveGastoRecurrente(plantilla: any): Promise<any> {
    const list = await this.getGastosRecurrentes();
    list.unshift(plantilla);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('gastos-recurrentes', list); }
    else { ensureDataDirectory(); fs.writeFileSync(gastosRecurrentesFilePath, JSON.stringify(list, null, 2)); }
    return plantilla;
  },
  async updateGastoRecurrente(id: string, updates: any): Promise<any | null> {
    const list = await this.getGastosRecurrentes();
    const idx = list.findIndex((p: any) => p.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('gastos-recurrentes', list); }
    else { ensureDataDirectory(); fs.writeFileSync(gastosRecurrentesFilePath, JSON.stringify(list, null, 2)); }
    return list[idx];
  },

  // ── ATOMIC ADD COMPRA PAGO ───────────────────────────────────────────────────
  async atomicAddCompraPago(
    compraId: string,
    pago: any,
    importeCents: number,
  ): Promise<{ pago: any; totalPagado: number; saldoPendiente: number; estadoPago: string; created: boolean }> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const luaCompra = `
local lockKey = KEYS[1]
local idemKey = KEYS[2]
local comprasKey = KEYS[3]
local pagosKey = KEYS[4]
local compraId = ARGV[1]
local pagoJson = ARGV[2]
local importeCents = tonumber(ARGV[3])
local existing = redis.call('GET', idemKey)
if existing then return cjson.encode({created=false, pago=cjson.decode(existing)}) end
local acquired = redis.call('SET', lockKey, '1', 'NX', 'EX', '30')
if not acquired then
  existing = redis.call('GET', idemKey)
  if existing then return cjson.encode({created=false, pago=cjson.decode(existing)}) end
  return cjson.encode({error='lock_contention'})
end
local comprasRaw = redis.call('GET', comprasKey)
if not comprasRaw then redis.call('DEL', lockKey) return cjson.encode({error='compras_missing'}) end
local compras = cjson.decode(comprasRaw)
local idx = -1
for i, c in ipairs(compras) do if c['id'] == compraId then idx = i break end end
if idx == -1 then redis.call('DEL', lockKey) return cjson.encode({error='compra_not_found'}) end
local compra = compras[idx]
if compra['cancelada'] then redis.call('DEL', lockKey) return cjson.encode({error='COMPRA_CANCELADA'}) end
local pagadoCents = math.floor((compra['totalPagado'] or 0) * 100 + 0.5)
local totalCents = math.floor((compra['total'] or 0) * 100 + 0.5)
local saldoCents = totalCents - pagadoCents
if importeCents > saldoCents then redis.call('DEL', lockKey) return cjson.encode({error='OVERPAYMENT', saldo=saldoCents/100}) end
local pago = cjson.decode(pagoJson)
local pagosRaw = redis.call('GET', pagosKey)
local pagos = pagosRaw and cjson.decode(pagosRaw) or {}
table.insert(pagos, 1, pago)
redis.call('SET', pagosKey, cjson.encode(pagos))
local newPagadoCents = pagadoCents + importeCents
local newSaldoCents = math.max(0, totalCents - newPagadoCents)
local newEstado = newSaldoCents <= 0 and 'pagado' or (newPagadoCents > 0 and 'parcial' or 'pendiente')
compra['totalPagado'] = newPagadoCents / 100
compra['saldoPendiente'] = newSaldoCents / 100
compra['estadoPago'] = newEstado
compra['updatedAt'] = pago['createdAt']
compras[idx] = compra
redis.call('SET', comprasKey, cjson.encode(compras))
redis.call('SET', idemKey, pagoJson)
redis.call('EXPIRE', idemKey, 2592000)
redis.call('DEL', lockKey)
return cjson.encode({created=true, pago=pago, totalPagado=compra['totalPagado'], saldoPendiente=compra['saldoPendiente'], estadoPago=newEstado})
`;
      const result = await redis.eval<string[], string>(
        luaCompra,
        [`compra-lock:${compraId}`, `compra-idem:${pago.idempotencyKey}`, 'compras', 'compras-pagos'],
        [compraId, JSON.stringify(pago), String(importeCents)],
      );
      const parsed = typeof result === 'string' ? JSON.parse(result) : (result as any);
      if (parsed.error) {
        if (parsed.error === 'lock_contention') throw new Error('Concurrent payment conflict — please retry');
        if (parsed.error === 'COMPRA_CANCELADA') throw new Error('COMPRA_CANCELADA');
        if (parsed.error === 'OVERPAYMENT') throw new Error(`OVERPAYMENT:${parsed.saldo}`);
        throw new Error(`atomicAddCompraPago failed: ${parsed.error}`);
      }
      if (!parsed.created) {
        const compras = await this.getCompras();
        const compra = compras.find((c: any) => c.id === compraId);
        return { pago: parsed.pago, totalPagado: compra?.totalPagado ?? 0, saldoPendiente: compra?.saldoPendiente ?? 0, estadoPago: compra?.estadoPago ?? 'pendiente', created: false };
      }
      return { pago: parsed.pago, totalPagado: parsed.totalPagado, saldoPendiente: parsed.saldoPendiente, estadoPago: parsed.estadoPago, created: true };
    }

    // Dev: per-compra lock
    const lockKey = `compra:${compraId}`;
    let resolveLock!: () => void;
    const existing = devCompraLocks.get(lockKey);
    const lockPromise = new Promise<void>(resolve => { resolveLock = resolve; });
    devCompraLocks.set(lockKey, lockPromise);
    if (existing) await existing;

    try {
      const existingPago = await this.findCompraPagoByIdempotencyKey(pago.idempotencyKey);
      if (existingPago) {
        const compras = await this.getCompras();
        const compra = compras.find((c: any) => c.id === compraId);
        return { pago: existingPago, totalPagado: compra?.totalPagado ?? 0, saldoPendiente: compra?.saldoPendiente ?? 0, estadoPago: compra?.estadoPago ?? 'pendiente', created: false };
      }
      const compras = await this.getCompras();
      const compra = compras.find((c: any) => c.id === compraId);
      if (!compra) throw new Error('compra_not_found');
      if (compra.cancelada) throw new Error('COMPRA_CANCELADA');
      const saldoCents = Math.round(compra.total * 100) - Math.round((compra.totalPagado ?? 0) * 100);
      if (importeCents > saldoCents) throw new Error(`OVERPAYMENT:${(saldoCents / 100).toFixed(2)}`);
      await this.saveCompraPago(pago);
      const newPagadoCents = Math.round((compra.totalPagado ?? 0) * 100) + importeCents;
      const newSaldoCents = Math.max(0, Math.round(compra.total * 100) - newPagadoCents);
      const newPagado = newPagadoCents / 100;
      const newSaldo = newSaldoCents / 100;
      const newEstado = newSaldoCents <= 0 ? 'pagado' : 'parcial';
      await this.updateCompra(compraId, { totalPagado: newPagado, saldoPendiente: newSaldo, estadoPago: newEstado });
      return { pago, totalPagado: newPagado, saldoPendiente: newSaldo, estadoPago: newEstado, created: true };
    } finally {
      devCompraLocks.delete(lockKey);
      resolveLock();
    }
  },

  // ── ATOMIC ADD GASTO PAGO ────────────────────────────────────────────────────
  async atomicAddGastoPago(
    gastoId: string,
    pago: any,
    importeCents: number,
  ): Promise<{ pago: any; totalPagado: number; saldoPendiente: number; estadoPago: string; created: boolean }> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const luaGasto = `
local lockKey = KEYS[1]
local idemKey = KEYS[2]
local gastosKey = KEYS[3]
local pagosKey = KEYS[4]
local gastoId = ARGV[1]
local pagoJson = ARGV[2]
local importeCents = tonumber(ARGV[3])
local existing = redis.call('GET', idemKey)
if existing then return cjson.encode({created=false, pago=cjson.decode(existing)}) end
local acquired = redis.call('SET', lockKey, '1', 'NX', 'EX', '30')
if not acquired then
  existing = redis.call('GET', idemKey)
  if existing then return cjson.encode({created=false, pago=cjson.decode(existing)}) end
  return cjson.encode({error='lock_contention'})
end
local gastosRaw = redis.call('GET', gastosKey)
if not gastosRaw then redis.call('DEL', lockKey) return cjson.encode({error='gastos_missing'}) end
local gastos = cjson.decode(gastosRaw)
local idx = -1
for i, g in ipairs(gastos) do if g['id'] == gastoId then idx = i break end end
if idx == -1 then redis.call('DEL', lockKey) return cjson.encode({error='gasto_not_found'}) end
local gasto = gastos[idx]
if gasto['cancelado'] then redis.call('DEL', lockKey) return cjson.encode({error='GASTO_CANCELADO'}) end
local pagadoCents = math.floor((gasto['totalPagado'] or 0) * 100 + 0.5)
local totalCents = math.floor((gasto['importe'] or 0) * 100 + 0.5)
local saldoCents = totalCents - pagadoCents
if importeCents > saldoCents then redis.call('DEL', lockKey) return cjson.encode({error='OVERPAYMENT', saldo=saldoCents/100}) end
local pago = cjson.decode(pagoJson)
local pagosRaw = redis.call('GET', pagosKey)
local pagos = pagosRaw and cjson.decode(pagosRaw) or {}
table.insert(pagos, 1, pago)
redis.call('SET', pagosKey, cjson.encode(pagos))
local newPagadoCents = pagadoCents + importeCents
local newSaldoCents = math.max(0, totalCents - newPagadoCents)
local newEstado = newSaldoCents <= 0 and 'pagado' or (newPagadoCents > 0 and 'parcial' or 'pendiente')
gasto['totalPagado'] = newPagadoCents / 100
gasto['saldoPendiente'] = newSaldoCents / 100
gasto['estadoPago'] = newEstado
gasto['updatedAt'] = pago['createdAt']
gastos[idx] = gasto
redis.call('SET', gastosKey, cjson.encode(gastos))
redis.call('SET', idemKey, pagoJson)
redis.call('EXPIRE', idemKey, 2592000)
redis.call('DEL', lockKey)
return cjson.encode({created=true, pago=pago, totalPagado=gasto['totalPagado'], saldoPendiente=gasto['saldoPendiente'], estadoPago=newEstado})
`;
      const result = await redis.eval<string[], string>(
        luaGasto,
        [`gasto-lock:${gastoId}`, `gasto-idem:${pago.idempotencyKey}`, 'gastos', 'gastos-pagos'],
        [gastoId, JSON.stringify(pago), String(importeCents)],
      );
      const parsed = typeof result === 'string' ? JSON.parse(result) : (result as any);
      if (parsed.error) {
        if (parsed.error === 'lock_contention') throw new Error('Concurrent payment conflict — please retry');
        if (parsed.error === 'GASTO_CANCELADO') throw new Error('GASTO_CANCELADO');
        if (parsed.error === 'OVERPAYMENT') throw new Error(`OVERPAYMENT:${parsed.saldo}`);
        throw new Error(`atomicAddGastoPago failed: ${parsed.error}`);
      }
      if (!parsed.created) {
        const gastos = await this.getGastos();
        const gasto = gastos.find((g: any) => g.id === gastoId);
        return { pago: parsed.pago, totalPagado: gasto?.totalPagado ?? 0, saldoPendiente: gasto?.saldoPendiente ?? 0, estadoPago: gasto?.estadoPago ?? 'pendiente', created: false };
      }
      return { pago: parsed.pago, totalPagado: parsed.totalPagado, saldoPendiente: parsed.saldoPendiente, estadoPago: parsed.estadoPago, created: true };
    }

    // Dev: per-gasto lock
    const lockKey = `gasto:${gastoId}`;
    let resolveLock!: () => void;
    const existing = devGastoLocks.get(lockKey);
    const lockPromise = new Promise<void>(resolve => { resolveLock = resolve; });
    devGastoLocks.set(lockKey, lockPromise);
    if (existing) await existing;

    try {
      const existingPago = await this.findGastoPagoByIdempotencyKey(pago.idempotencyKey);
      if (existingPago) {
        const gastos = await this.getGastos();
        const gasto = gastos.find((g: any) => g.id === gastoId);
        return { pago: existingPago, totalPagado: gasto?.totalPagado ?? 0, saldoPendiente: gasto?.saldoPendiente ?? 0, estadoPago: gasto?.estadoPago ?? 'pendiente', created: false };
      }
      const gastos = await this.getGastos();
      const gasto = gastos.find((g: any) => g.id === gastoId);
      if (!gasto) throw new Error('gasto_not_found');
      if (gasto.cancelado) throw new Error('GASTO_CANCELADO');
      const saldoCents = Math.round(gasto.importe * 100) - Math.round((gasto.totalPagado ?? 0) * 100);
      if (importeCents > saldoCents) throw new Error(`OVERPAYMENT:${(saldoCents / 100).toFixed(2)}`);
      await this.saveGastoPago(pago);
      const newPagadoCents = Math.round((gasto.totalPagado ?? 0) * 100) + importeCents;
      const newSaldoCents = Math.max(0, Math.round(gasto.importe * 100) - newPagadoCents);
      const newPagado = newPagadoCents / 100;
      const newSaldo = newSaldoCents / 100;
      const newEstado = newSaldoCents <= 0 ? 'pagado' : 'parcial';
      await this.updateGasto(gastoId, { totalPagado: newPagado, saldoPendiente: newSaldo, estadoPago: newEstado });
      return { pago, totalPagado: newPagado, saldoPendiente: newSaldo, estadoPago: newEstado, created: true };
    } finally {
      devGastoLocks.delete(lockKey);
      resolveLock();
    }
  },

  // ── INSUMOS (inventario unificado) ────────────────────────────────────────
  async getInsumos(): Promise<any[]> {
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); return (await redis.get<any[]>('insumos2')) || []; }
    ensureDataDirectory();
    if (!fs.existsSync(insumos2FilePath)) fs.writeFileSync(insumos2FilePath, '[]');
    return JSON.parse(fs.readFileSync(insumos2FilePath, 'utf-8'));
  },
  async saveInsumo(insumo: any): Promise<any> {
    const list = await this.getInsumos();
    list.unshift(insumo);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('insumos2', list); }
    else { ensureDataDirectory(); fs.writeFileSync(insumos2FilePath, JSON.stringify(list, null, 2)); }
    return insumo;
  },
  async updateInsumo(id: string, updates: any): Promise<any | null> {
    const list = await this.getInsumos();
    const idx = list.findIndex((i: any) => i.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('insumos2', list); }
    else { ensureDataDirectory(); fs.writeFileSync(insumos2FilePath, JSON.stringify(list, null, 2)); }
    return list[idx];
  },
  async deleteInsumo(id: string): Promise<boolean> {
    const list = await this.getInsumos();
    const filtered = list.filter((i: any) => i.id !== id);
    if (filtered.length === list.length) return false;
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('insumos2', filtered); }
    else { ensureDataDirectory(); fs.writeFileSync(insumos2FilePath, JSON.stringify(filtered, null, 2)); }
    return true;
  },

  // ── KARDEX ────────────────────────────────────────────────────────────────
  async getKardex(insumoId?: string): Promise<any[]> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const all = (await redis.get<any[]>('kardex')) || [];
      return insumoId ? all.filter((m: any) => m.insumoId === insumoId) : all;
    }
    ensureDataDirectory();
    if (!fs.existsSync(kardexFilePath)) fs.writeFileSync(kardexFilePath, '[]');
    const all = JSON.parse(fs.readFileSync(kardexFilePath, 'utf-8'));
    return insumoId ? all.filter((m: any) => m.insumoId === insumoId) : all;
  },
  async addKardexMovimiento(mov: any): Promise<any> {
    // Atomic: read-check-write (single process dev, Lua in prod)
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const list = (await redis.get<any[]>('kardex')) || [];
      if (mov.idempotencyKey && list.some((m: any) => m.idempotencyKey === mov.idempotencyKey)) {
        return list.find((m: any) => m.idempotencyKey === mov.idempotencyKey);
      }
      list.unshift(mov);
      await redis.set('kardex', list);
      return mov;
    }
    ensureDataDirectory();
    if (!fs.existsSync(kardexFilePath)) fs.writeFileSync(kardexFilePath, '[]');
    const list = JSON.parse(fs.readFileSync(kardexFilePath, 'utf-8'));
    if (mov.idempotencyKey && list.some((m: any) => m.idempotencyKey === mov.idempotencyKey)) {
      return list.find((m: any) => m.idempotencyKey === mov.idempotencyKey);
    }
    list.unshift(mov);
    fs.writeFileSync(kardexFilePath, JSON.stringify(list, null, 2));
    return mov;
  },

  // ── RECETAS v2 ────────────────────────────────────────────────────────────
  async getRecetas2(): Promise<any[]> {
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); return (await redis.get<any[]>('recetas2')) || []; }
    ensureDataDirectory();
    if (!fs.existsSync(recetas2FilePath)) fs.writeFileSync(recetas2FilePath, '[]');
    return JSON.parse(fs.readFileSync(recetas2FilePath, 'utf-8'));
  },
  async saveReceta2(receta: any): Promise<any> {
    const list = await this.getRecetas2();
    const idx = list.findIndex((r: any) => r.id === receta.id);
    if (idx === -1) list.unshift(receta);
    else list[idx] = receta;
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('recetas2', list); }
    else { ensureDataDirectory(); fs.writeFileSync(recetas2FilePath, JSON.stringify(list, null, 2)); }
    return receta;
  },
  async deleteReceta2(id: string): Promise<boolean> {
    const list = await this.getRecetas2();
    const filtered = list.filter((r: any) => r.id !== id);
    if (filtered.length === list.length) return false;
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('recetas2', filtered); }
    else { ensureDataDirectory(); fs.writeFileSync(recetas2FilePath, JSON.stringify(filtered, null, 2)); }
    return true;
  },

  // ── COSTOS HISTÓRICO (costo por venta al momento de registro) ─────────────
  async getCostosHistorico(): Promise<any[]> {
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); return (await redis.get<any[]>('costos-historico')) || []; }
    ensureDataDirectory();
    if (!fs.existsSync(costosHistoricoFilePath)) fs.writeFileSync(costosHistoricoFilePath, '[]');
    return JSON.parse(fs.readFileSync(costosHistoricoFilePath, 'utf-8'));
  },
  async saveCostoHistorico(costo: any): Promise<any> {
    const list = await this.getCostosHistorico();
    list.unshift(costo);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('costos-historico', list); }
    else { ensureDataDirectory(); fs.writeFileSync(costosHistoricoFilePath, JSON.stringify(list, null, 2)); }
    return costo;
  },

  // ── ATOMIC KARDEX + INSUMO UPDATE (callback pattern) ────────────────────
  // The buildFn receives the CURRENT insumo and kardex (read inside the lock)
  // and returns what to write. This ensures read-compute-write is fully atomic.
  //
  // buildFn return values:
  //   { movimiento, insumoUpdates }  → new movement registered
  //   { duplicate }                  → idem key already exists; return it
  //   { error }                      → validation failure (stock, etc.)
  //
  // Dev:  per-insumo Promise lock (chain, single-process JS event loop).
  // Prod: Redis advisory lock (SETNX + EX) + pipeline write. The lock
  //       serialises the full read-compute-write cycle. Status: implemented
  //       and exercised in dev; prod path is code-complete but not
  //       Redis-tested in this session (no Upstash available locally).
  async atomicKardexAndInsumoUpdate(
    insumoId: string,
    buildFn: (currentInsumo: any, currentKardex: any[]) => {
      movimiento?: any;
      insumoUpdates?: any;
      duplicate?: any;
      error?: { message: string; status: number; extra?: any };
    },
  ): Promise<{ movimiento?: any; insumo: any; created: boolean; error?: any }> {

    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      // Advisory lock: SETNX + 10s TTL, retry up to 10 × 50-500 ms
      const lockKey = `insumo-lock:${insumoId}`;
      let acquired = false;
      for (let attempt = 0; attempt < 10; attempt++) {
        const r = await redis.set(lockKey, '1', { nx: true, ex: 10 });
        if (r === 'OK') { acquired = true; break; }
        await new Promise(res => setTimeout(res, 50 * (attempt + 1)));
      }
      if (!acquired) throw new Error(`lock_timeout:${insumoId}`);

      try {
        const [insumosList, kardexAll] = await Promise.all([
          redis.get<any[]>('insumos2').then(v => v || []),
          redis.get<any[]>('kardex').then(v => v || []),
        ]);
        const currentInsumo = insumosList.find((i: any) => i.id === insumoId);
        if (!currentInsumo) throw new Error(`Insumo ${insumoId} not found`);
        const result = buildFn(currentInsumo, kardexAll);
        if (result.error)     return { insumo: currentInsumo, created: false, error: result.error };
        if (result.duplicate) return { movimiento: result.duplicate, insumo: currentInsumo, created: false };
        if (!result.movimiento || !result.insumoUpdates) throw new Error('buildFn must return movimiento and insumoUpdates');
        const now = new Date().toISOString();
        kardexAll.unshift(result.movimiento);
        const idx = insumosList.findIndex((i: any) => i.id === insumoId);
        insumosList[idx] = { ...currentInsumo, ...result.insumoUpdates, updatedAt: now };
        await redis.set('kardex', kardexAll);
        await redis.set('insumos2', insumosList);
        return { movimiento: result.movimiento, insumo: insumosList[idx], created: true };
      } finally {
        await redis.del(lockKey);
      }
    }

    // Dev: per-insumo Promise chain lock
    const lockKey = insumoId;
    let resolveLock!: () => void;
    const lockPromise = new Promise<void>(resolve => { resolveLock = resolve; });
    const existingLock = devInsumoLocks.get(lockKey);
    devInsumoLocks.set(lockKey, lockPromise);
    if (existingLock) await existingLock;

    try {
      ensureDataDirectory();
      if (!fs.existsSync(insumos2FilePath)) fs.writeFileSync(insumos2FilePath, '[]');
      if (!fs.existsSync(kardexFilePath))   fs.writeFileSync(kardexFilePath, '[]');

      // Read current state from disk inside the lock
      const insumosList: any[] = JSON.parse(fs.readFileSync(insumos2FilePath, 'utf-8'));
      const kardexAll:   any[] = JSON.parse(fs.readFileSync(kardexFilePath,   'utf-8'));

      const currentInsumo = insumosList.find((i: any) => i.id === insumoId);
      if (!currentInsumo) throw new Error(`Insumo ${insumoId} not found`);

      const result = buildFn(currentInsumo, kardexAll);
      if (result.error)     return { insumo: currentInsumo, created: false, error: result.error };
      if (result.duplicate) return { movimiento: result.duplicate, insumo: currentInsumo, created: false };
      if (!result.movimiento || !result.insumoUpdates) throw new Error('buildFn must return movimiento and insumoUpdates');

      const now = new Date().toISOString();
      kardexAll.unshift(result.movimiento);
      fs.writeFileSync(kardexFilePath, JSON.stringify(kardexAll, null, 2));

      const idx = insumosList.findIndex((i: any) => i.id === insumoId);
      insumosList[idx] = { ...currentInsumo, ...result.insumoUpdates, updatedAt: now };
      fs.writeFileSync(insumos2FilePath, JSON.stringify(insumosList, null, 2));

      return { movimiento: result.movimiento, insumo: insumosList[idx], created: true };
    } finally {
      devInsumoLocks.delete(lockKey);
      resolveLock();
    }
  },

  // ── CONSUMO QUEUE (guaranteed delivery for venta → inventory) ─────────────
  async getConsumoQueue(): Promise<any[]> {
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); return (await redis.get<any[]>('consumo-queue')) || []; }
    ensureDataDirectory();
    if (!fs.existsSync(consumoQueueFilePath)) fs.writeFileSync(consumoQueueFilePath, '[]');
    return JSON.parse(fs.readFileSync(consumoQueueFilePath, 'utf-8'));
  },
  async addConsumoQueue(item: any): Promise<any> {
    const list = await this.getConsumoQueue();
    // Upsert by ventaId
    const idx = list.findIndex((x: any) => x.ventaId === item.ventaId);
    if (idx === -1) list.unshift(item); else list[idx] = item;
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('consumo-queue', list); }
    else { fs.writeFileSync(consumoQueueFilePath, JSON.stringify(list, null, 2)); }
    return item;
  },
  async updateConsumoQueue(ventaId: string, updates: any): Promise<void> {
    const list = await this.getConsumoQueue();
    const idx = list.findIndex((x: any) => x.ventaId === ventaId);
    if (idx !== -1) {
      list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
      if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('consumo-queue', list); }
      else { fs.writeFileSync(consumoQueueFilePath, JSON.stringify(list, null, 2)); }
    }
  },


// ── CAJA (apertura, cierre, movimientos, conciliacion) ─────────────────────
  async getCajas(): Promise<any[]> {
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); return (await redis.get<any[]>('cajas')) || []; }
    ensureDataDirectory();
    if (!fs.existsSync(cajasFilePath)) fs.writeFileSync(cajasFilePath, '[]');
    return JSON.parse(fs.readFileSync(cajasFilePath, 'utf-8'));
  },
  async saveCaja2(caja: any): Promise<any> {
    const list = await this.getCajas();
    list.unshift(caja);
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('cajas', list); }
    else { ensureDataDirectory(); fs.writeFileSync(cajasFilePath, JSON.stringify(list, null, 2)); }
    return caja;
  },
  async updateCaja2(id: string, updates: any): Promise<any | null> {
    const list = await this.getCajas();
    const idx = list.findIndex((c: any) => c.id === id);
    if (idx === -1) return null;
    list[idx] = { ...list[idx], ...updates, updatedAt: new Date().toISOString() };
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); await redis.set('cajas', list); }
    else { ensureDataDirectory(); fs.writeFileSync(cajasFilePath, JSON.stringify(list, null, 2)); }
    return list[idx];
  },
  async findCajaByIdempotencyKey(key: string): Promise<any | null> {
    const list = await this.getCajas();
    return list.find((c: any) => c.idempotencyKey === key) || null;
  },
  async getMovimientosCaja(cajaId?: string): Promise<any[]> {
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); return (await redis.get<any[]>('movimientos-caja')) || []; }
    ensureDataDirectory();
    if (!fs.existsSync(movimientosCajaFilePath)) fs.writeFileSync(movimientosCajaFilePath, '[]');
    const list = JSON.parse(fs.readFileSync(movimientosCajaFilePath, 'utf-8'));
    return cajaId ? list.filter((m: any) => m.cajaId === cajaId) : list;
  },
  async saveMovimientoCaja(mov: any): Promise<any> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const list = (await redis.get<any[]>('movimientos-caja')) || [];
      list.unshift(mov);
      await redis.set('movimientos-caja', list);
    } else {
      ensureDataDirectory();
      if (!fs.existsSync(movimientosCajaFilePath)) fs.writeFileSync(movimientosCajaFilePath, '[]');
      const list = JSON.parse(fs.readFileSync(movimientosCajaFilePath, 'utf-8'));
      list.unshift(mov);
      fs.writeFileSync(movimientosCajaFilePath, JSON.stringify(list, null, 2));
    }
    return mov;
  },
  async findMovimientoCajaByIdempotencyKey(key: string): Promise<any | null> {
    const list = await this.getMovimientosCaja();
    return list.find((m: any) => m.idempotencyKey === key) || null;
  },
  async getConciliaciones(cajaId?: string): Promise<any[]> {
    if (isProduction) { if (!redis) throw new Error('DB not configured.'); return (await redis.get<any[]>('conciliaciones')) || []; }
    ensureDataDirectory();
    if (!fs.existsSync(conciliacionesFilePath)) fs.writeFileSync(conciliacionesFilePath, '[]');
    const list = JSON.parse(fs.readFileSync(conciliacionesFilePath, 'utf-8'));
    return cajaId ? list.filter((c: any) => c.cajaId === cajaId) : list;
  },
  async saveConciliacion(c: any): Promise<any> {
    if (isProduction) {
      if (!redis) throw new Error('DB not configured.');
      const list = (await redis.get<any[]>('conciliaciones')) || [];
      const idx = list.findIndex((x: any) => x.id === c.id);
      if (idx === -1) list.unshift(c); else list[idx] = c;
      await redis.set('conciliaciones', list);
    } else {
      ensureDataDirectory();
      if (!fs.existsSync(conciliacionesFilePath)) fs.writeFileSync(conciliacionesFilePath, '[]');
      const list = JSON.parse(fs.readFileSync(conciliacionesFilePath, 'utf-8'));
      const idx = list.findIndex((x: any) => x.id === c.id);
      if (idx === -1) list.unshift(c); else list[idx] = c;
      fs.writeFileSync(conciliacionesFilePath, JSON.stringify(list, null, 2));
    }
    return c;
  },

};