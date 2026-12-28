// lib/billing-eligibility.ts
//
// Verificación centralizada de elegibilidad para emisión de comprobantes.
// Usado por TODAS las rutas de emisión — fuente única de verdad.
//
// Nuevos campos requeridos en pedidos:
//   mpVerificado  (boolean) — set server-side en autoEmitIfApplicable vía verifyMPPayment()
//   pagoRecibido  (boolean) — set por admin en "Confirmar entrega y cobro" (PATCH /api/orders)
//
// Reglas de oportunidad fiscal (Art. 5 RCP / SUNAT):
//   - Prepagado (yape/plin/anticipado/efectivo-en-caja): emitir al confirmar pago (status=confirmed)
//   - tarjeta-mp: emitir solo si pago verificado server-side (mpVerificado=true)
//   - Contraentrega: emitir solo cuando entregado Y cobro confirmado (pagoRecibido=true)

export const CONTRAENTREGA_METHODS = [
  "contraentrega",
  "contraentrega-efectivo",
  "contraentrega-yape-plin",
  "contraentrega-plin",
];

export const PREPAID_METHODS = [
  "anticipado",
  "tarjeta-mp",
  "yape",
  "plin",
  "efectivo-en-caja",
];

const UNCONFIRMED_STATUSES = new Set([
  "pending",
  "payment_pending",   // MP tarjeta pendiente de acreditación — no emitir
  "pendiente-verificacion",
  "programado",
]);

export type EligibilityResult =
  | { eligible: true }
  | { eligible: false; reason: string };

/**
 * Verifies a payment amount fully covers the order total.
 * Uses integer centavo arithmetic to avoid floating-point imprecision.
 * Zero tolerance — S/31.99 on a S/32.00 order is NOT fully paid.
 *
 * @param montoRecibido  Amount received (any type — validated internally)
 * @param totalPrice     Server-calculated order total in soles
 */
export function isCobradoCompleto(montoRecibido: unknown, totalPrice: number): boolean {
  if (montoRecibido === undefined || montoRecibido === null) return false;
  const monto = Number(montoRecibido);
  if (!isFinite(monto) || monto < 0) return false;
  // Integer centavos to avoid float imprecision (e.g. 31.1 * 100 = 3109.9999...)
  const montoCentavos = Math.round(monto * 100);
  const totalCentavos = Math.round(totalPrice * 100);
  return montoCentavos >= totalCentavos;
}

/**
 * Verifica si un pedido es elegible para emisión de comprobante.
 *
 * @param order   Objeto pedido desde storage
 * @param cajaId  Opcional: si se proporciona, solo pedidos de esta caja (o sin asignar)
 */
export function isEligibleForEmission(
  order: any,
  cajaId?: string
): EligibilityResult {
  if (!order) return { eligible: false, reason: "Pedido no encontrado" };

  const status        = order.status as string;
  const paymentMethod = order.paymentMethod as string;
  const existingComp  = order.comprobanteEmitido;

  // 1. Cualquier comprobante existente bloquea auto-reemisión
  if (existingComp) {
    const estado = existingComp.estado as string | undefined;
    if (estado === "baja" || estado === "baja_aceptada") {
      return {
        eligible: false,
        reason:   `Comprobante dado de baja (${existingComp.tipo} ${existingComp.serie}-${existingComp.numero}). Requiere acción explícita para sustituir.`,
      };
    }
    if (estado === "baja_rechazada" || estado === "baja_incierta") {
      return {
        eligible: false,
        reason:   `Baja en estado ${estado}. Debe resolver la baja antes de emitir nuevo comprobante.`,
      };
    }
    // Comprobante activo (emitido, pendiente, etc.)
    return {
      eligible: false,
      reason:   `Comprobante ya emitido: ${existingComp.tipo} ${existingComp.serie}-${existingComp.numero}`,
    };
  }

  // 2. Cancelados nunca reciben comprobante
  if (status === "cancelled") {
    return { eligible: false, reason: "Pedido cancelado" };
  }

  // 3. Estados sin pago confirmado
  if (UNCONFIRMED_STATUSES.has(status)) {
    return {
      eligible: false,
      reason:   `Estado "${status}" no confirma pago — no procede emisión`,
    };
  }

  // 4. Reglas por método de pago
  if (CONTRAENTREGA_METHODS.includes(paymentMethod)) {
    // Pago ocurre en entrega — exige status=delivered Y cobro confirmado
    if (status !== "delivered") {
      return {
        eligible: false,
        reason:   `Contraentrega requiere estado "delivered" (actual: "${status}")`,
      };
    }
    if (!order.pagoRecibido) {
      return {
        eligible: false,
        reason:   `Contraentrega sin cobro confirmado. Use "Confirmar entrega y cobro" en el pedido.`,
      };
    }
    // Cobro parcial — centavo exacto requerido (tolerancia cero)
    if (order.montoRecibido !== undefined) {
      const totalPrice = order.totalPrice ?? 0;
      if (!isCobradoCompleto(order.montoRecibido, totalPrice)) {
        return {
          eligible: false,
          reason:   `Cobro parcial: recibido S/${Number(order.montoRecibido || 0).toFixed(2)} de S/${totalPrice.toFixed(2)}. Completar el cobro antes de emitir.`,
        };
      }
    }
  } else if (PREPAID_METHODS.includes(paymentMethod)) {
    const confirmedStatuses = ["confirmed", "en-camino", "delivered"];
    if (!confirmedStatuses.includes(status)) {
      return {
        eligible: false,
        reason:   `Pago anticipado requiere estado confirmed/en-camino/delivered (actual: "${status}")`,
      };
    }
    // tarjeta-mp: exige verificación server-side (mpVerificado=true)
    if (paymentMethod === "tarjeta-mp" && !order.mpVerificado) {
      return {
        eligible: false,
        reason:   `Pago con tarjeta-mp requiere verificación backend (mpVerificado=false). Se intentará verificar automáticamente.`,
      };
    }
    // Cobro parcial — centavo exacto requerido (tolerancia cero)
    if (order.montoRecibido !== undefined) {
      const totalPrice = order.totalPrice ?? 0;
      if (!isCobradoCompleto(order.montoRecibido, totalPrice)) {
        return {
          eligible: false,
          reason:   `Cobro parcial: recibido S/${Number(order.montoRecibido || 0).toFixed(2)} de S/${totalPrice.toFixed(2)}. Completar el cobro antes de emitir.`,
        };
      }
    }
  } else {
    // Método desconocido / efectivo directo — requerir al menos confirmed
    const allowedStatuses = ["confirmed", "en-camino", "delivered"];
    if (!allowedStatuses.includes(status)) {
      return {
        eligible: false,
        reason:   `Método "${paymentMethod}" requiere confirmed/en-camino/delivered (actual: "${status}")`,
      };
    }
    // Cobro parcial — centavo exacto requerido (tolerancia cero)
    if (order.montoRecibido !== undefined) {
      const totalPrice = order.totalPrice ?? 0;
      if (!isCobradoCompleto(order.montoRecibido, totalPrice)) {
        return {
          eligible: false,
          reason:   `Cobro parcial: recibido S/${Number(order.montoRecibido || 0).toFixed(2)} de S/${totalPrice.toFixed(2)}. Completar el cobro antes de emitir.`,
        };
      }
    }
  }

  // 5. Asociación con caja
  if (cajaId) {
    const orderCajaId = order.cajaId as string | undefined;
    if (orderCajaId && orderCajaId !== cajaId) {
      return {
        eligible: false,
        reason:   `Pedido pertenece a caja "${orderCajaId}", no a "${cajaId}"`,
      };
    }
  }

  return { eligible: true };
}
