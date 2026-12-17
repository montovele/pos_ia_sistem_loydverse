export type RefundPaymentMethod = string;

export interface RefundPaymentAllocation {
  method: RefundPaymentMethod;
  amount: number;
}

const paymentMethodOrder: Record<string, number> = {
  Cash: 0,
  Card: 1,
  Other: 2
};

function comparePaymentMethods(left: string, right: string) {
  const leftOrder = paymentMethodOrder[left] ?? 3;
  const rightOrder = paymentMethodOrder[right] ?? 3;
  return leftOrder - rightOrder || left.localeCompare(right);
}

function cents(value: number) {
  return Math.round((value + Number.EPSILON) * 100);
}

export function calculateRefundTotals(
  sale: { subtotal: number; discount: number; tax: number; total: number },
  refundSubtotal: number,
  priorRefundAmount: number,
  isFinalRefund: boolean
) {
  const discount = sale.subtotal > 0
    ? Math.round((sale.discount * refundSubtotal / sale.subtotal + Number.EPSILON) * 100) / 100
    : 0;
  const discountedSubtotal = sale.subtotal - sale.discount;
  const tax = discountedSubtotal > 0
    ? Math.round((sale.tax * (refundSubtotal - discount) / discountedSubtotal + Number.EPSILON) * 100) / 100
    : 0;
  const remainingAmount = Math.round((sale.total - priorRefundAmount + Number.EPSILON) * 100) / 100;
  const amount = isFinalRefund
    ? remainingAmount
    : Math.min(remainingAmount, Math.round((refundSubtotal - discount + tax + Number.EPSILON) * 100) / 100);
  return { amount, subtotal: refundSubtotal, discount, tax };
}

export function allocateRefundPayments(
  amount: number,
  originalPayments: Array<{ method: string; amount: number }>
): RefundPaymentAllocation[] {
  const totalCents = cents(amount);
  if (!Number.isSafeInteger(totalCents) || totalCents <= 0) return [];

  const weights = new Map<RefundPaymentMethod, number>();
  for (const payment of originalPayments) {
    if (typeof payment.method !== "string" || !payment.method.trim() ||
      !Number.isFinite(payment.amount) || payment.amount <= 0) continue;
    const method = payment.method.trim();
    weights.set(method, (weights.get(method) || 0) + payment.amount);
  }
  if (!weights.size) weights.set("Other", 1);
  const totalWeight = Array.from(weights.values()).reduce((sum, weight) => sum + weight, 0);
  if (!Number.isFinite(totalWeight) || totalWeight <= 0) return [];

  const shares = Array.from(weights, ([method, weight]) => {
    const exactCents = totalCents * weight / totalWeight;
    const baseCents = Math.floor(exactCents);
    return { method, baseCents, remainder: exactCents - baseCents };
  }  ).sort((left, right) =>
    right.remainder - left.remainder || comparePaymentMethods(left.method, right.method)
  );
  let remainingCents = totalCents - shares.reduce((sum, share) => sum + share.baseCents, 0);
  for (let index = 0; remainingCents > 0; index = (index + 1) % shares.length) {
    shares[index].baseCents += 1;
    remainingCents -= 1;
  }
  return shares
    .filter((share) => share.baseCents > 0)
    .sort((left, right) => comparePaymentMethods(left.method, right.method))
    .map(({ method, baseCents }) => ({ method, amount: baseCents / 100 }));
}

export function validateRefundPaymentAllocations(
  value: unknown,
  refundAmount: number,
  allowedMethods?: ReadonlySet<string>
): { ok: true; value: RefundPaymentAllocation[] } | { ok: false; error: string } {
  if (!Array.isArray(value) || value.length === 0 || value.length > 4) {
    return { ok: false, error: "Indica entre uno y cuatro métodos para el reembolso." };
  }
  const allocations: RefundPaymentAllocation[] = [];
  const methods = new Set<RefundPaymentMethod>();
  for (const entry of value) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      return { ok: false, error: "Los métodos del reembolso no son válidos." };
    }
    const candidate = entry as Record<string, unknown>;
    const method = typeof candidate.method === "string" ? candidate.method.trim() : "";
    const amount = candidate.amount;
    if (!method || method.length > 60 || (allowedMethods && !allowedMethods.has(method))) {
      return { ok: false, error: "Selecciona un método de reembolso válido." };
    }
    if (methods.has(method)) {
      return { ok: false, error: "Cada método de reembolso solo puede incluirse una vez." };
    }
    if (typeof amount !== "number" || !Number.isFinite(amount) || amount <= 0 || cents(amount) <= 0) {
      return { ok: false, error: "Cada importe de reembolso debe ser mayor que cero." };
    }
    methods.add(method);
    allocations.push({ method, amount: cents(amount) / 100 });
  }
  if (allocations.reduce((sum, allocation) => sum + cents(allocation.amount), 0) !== cents(refundAmount)) {
    return { ok: false, error: "La suma de los métodos debe coincidir con el importe del reembolso." };
  }
  return {
    ok: true,
    value: allocations.sort((left, right) => comparePaymentMethods(left.method, right.method))
  };
}
