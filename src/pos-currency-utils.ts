export type PosCurrencyCode = "MXN" | "USD";

export function currencyMultiplier(from: PosCurrencyCode, to: PosCurrencyCode, usdToMxn: number) {
  if (!Number.isFinite(usdToMxn) || usdToMxn <= 0) {
    throw new Error("El tipo de cambio USD/MXN debe ser un número positivo.");
  }
  if (from === to) return 1;
  return from === "USD" ? usdToMxn : 1 / usdToMxn;
}

export function convertCurrencyAmount(
  amount: number,
  from: PosCurrencyCode,
  to: PosCurrencyCode,
  usdToMxn: number
) {
  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("El importe debe ser un número igual o mayor que cero.");
  }
  const converted = amount * currencyMultiplier(from, to, usdToMxn);
  return Math.round((converted + Number.EPSILON) * 100) / 100;
}

