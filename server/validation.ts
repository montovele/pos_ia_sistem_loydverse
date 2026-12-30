import { calculateRefundTotals } from "../src/sales-refund-utils";

export { calculateRefundTotals };

export type EmployeeRole = "admin" | "manager" | "cashier";

export type EmployeeInput = {
  name: string;
  username: string;
  email?: string;
  role: EmployeeRole;
  accessRoleId?: string | null;
  password?: string;
  pin?: string;
  loginPin?: string;
  clearLoginPin?: boolean;
  active?: boolean;
  storeIds?: number[];
};

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

export type CurrencyCode = "MXN" | "USD";
export type DiscountType = "percentage" | "amount";
export type DiscountInput = {
  name: string;
  discountType: DiscountType;
  value: number | null;
  restricted: boolean;
  storeIds: number[];
};

export type ModifierGroupInput = {
  name: string;
  required: boolean;
  minSelections: number;
  maxSelections: number;
  availableInAllStores: boolean;
  storeIds: number[];
  options: Array<{ id?: number; name: string; priceAdjustment: number }>;
};

const branchScopedOfficeOperations = new Set([
  "sales-daily",
  "cash-closures",
  "inventory-status",
  "operations-status",
  "backoffice-summary"
]);

export function validateCurrencyCode(value: unknown): ValidationResult<CurrencyCode> {
  if (value !== "MXN" && value !== "USD") {
    return { ok: false, error: "La moneda debe ser MXN o USD." };
  }
  return { ok: true, value };
}

export function isValidProductColor(value: unknown): value is string {
  return typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
}

export function authorizeOfficeQuerySources(sources: unknown, accessibleStoreCodes: readonly string[]) {
  if (!Array.isArray(sources) || sources.length < 1 || sources.length > 10) return false;
  const accessibleStores = new Set(accessibleStoreCodes);

  return sources.every((source) => {
    if (!source || typeof source !== "object" || Array.isArray(source)) return false;
    const record = source as Record<string, unknown>;
    if (typeof record.integration_id !== "string" || typeof record.operation_id !== "string") return false;
    const params = record.params;
    if (params === undefined) return !branchScopedOfficeOperations.has(record.operation_id);
    if (!params || typeof params !== "object" || Array.isArray(params)) return false;
    const requestedStore = (params as Record<string, unknown>).store_id;
    if (requestedStore !== undefined && (
      typeof requestedStore !== "string" || !accessibleStores.has(requestedStore)
    )) return false;
    return !branchScopedOfficeOperations.has(record.operation_id) ||
      (typeof requestedStore === "string" && accessibleStores.has(requestedStore));
  });
}

function roundCurrency(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function validateSplitPaymentTotal(payments: Array<{amount:number}>, total:number): ValidationResult<number> {
  if (!Array.isArray(payments) || payments.length === 0 || payments.length > 4) {
    return { ok:false, error:"Los pagos divididos deben incluir de 1 a 4 formas de pago." };
  }
  const sum = roundCurrency(payments.reduce((current, payment) =>
    current + (Number.isFinite(payment.amount) ? payment.amount : 0), 0));
  if (sum !== roundCurrency(total)) {
    return { ok:false, error:"Los importes de pago deben coincidir con el total de la venta." };
  }
  return { ok:true, value:sum };
}

export function validateCategoryName(value: unknown): ValidationResult<string> {
  if (typeof value !== "string") return { ok: false, error: "El nombre de la categoría debe ser texto." };
  const name = value.trim();
  if (name.length < 2 || name.length > 60) {
    return { ok: false, error: "El nombre de la categoría debe tener entre 2 y 60 caracteres." };
  }
  return { ok: true, value: name };
}

export function validateCategoryColor(value: unknown): ValidationResult<string> {
  if (!isValidProductColor(value)) {
    return { ok: false, error: "El color de la categoría no es válido." };
  }
  return { ok: true, value: value.toLowerCase() };
}

export function validateCategoryIds(value: unknown): ValidationResult<number[]> {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) {
    return { ok: false, error: "Selecciona entre 1 y 100 categorías." };
  }
  if (!value.every((id) => Number.isSafeInteger(id) && id > 0)) {
    return { ok: false, error: "La lista de categorías contiene identificadores no válidos." };
  }
  if (new Set(value).size !== value.length) {
    return { ok: false, error: "La lista de categorías contiene identificadores duplicados." };
  }
  return { ok: true, value };
}

export function validateModifierGroupInput(
  value: unknown,
  activeStoreIds: readonly number[]
): ValidationResult<ModifierGroupInput> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Se requieren los datos del grupo de opciones." };
  }
  const input = value as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const required = input.required === undefined ? false : input.required;
  const minSelections = input.minSelections === undefined
    ? (required === true ? 1 : 0)
    : input.minSelections;
  const maxSelections = input.maxSelections === undefined ? 1 : input.maxSelections;
  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: "El nombre del grupo de opciones debe tener entre 2 y 80 caracteres." };
  }
  if (typeof required !== "boolean") {
    return { ok: false, error: "Indica si el grupo de opciones es obligatorio." };
  }
  if (typeof minSelections !== "number" || typeof maxSelections !== "number" ||
      !Number.isInteger(minSelections) || !Number.isInteger(maxSelections) ||
      minSelections < 0 || maxSelections < 1 || minSelections > maxSelections) {
    return { ok: false, error: "Los límites de selección de opciones no son válidos." };
  }
  if (!Array.isArray(input.options) || input.options.length < 1 || input.options.length > 50) {
    return { ok: false, error: "Cada grupo debe contener entre 1 y 50 opciones." };
  }
  const optionNames = new Set<string>();
  const optionIds = new Set<number>();
  const options: ModifierGroupInput["options"] = [];
  for (const rawOption of input.options) {
    if (!rawOption || typeof rawOption !== "object" || Array.isArray(rawOption)) {
      return { ok: false, error: "Una de las opciones no es válida." };
    }
    const option = rawOption as Record<string, unknown>;
    const optionName = typeof option.name === "string" ? option.name.trim() : "";
    const priceAdjustment = option.priceAdjustment;
    if (optionName.length < 1 || optionName.length > 80) {
      return { ok: false, error: "El nombre de cada opción debe tener entre 1 y 80 caracteres." };
    }
    if (typeof priceAdjustment !== "number" || !Number.isFinite(priceAdjustment) ||
        priceAdjustment < -100000000 || priceAdjustment > 100000000) {
      return { ok: false, error: "Los ajustes de precio de las opciones no son válidos." };
    }
    const normalizedName = optionName.toLowerCase();
    if (optionNames.has(normalizedName)) {
      return { ok: false, error: "Los nombres de las opciones deben ser únicos dentro del grupo." };
    }
    optionNames.add(normalizedName);
    let id: number | undefined;
    if (option.id !== undefined) {
      if (typeof option.id !== "number" || !Number.isSafeInteger(option.id) || option.id < 1 || optionIds.has(option.id)) {
        return { ok: false, error: "Los identificadores de las opciones no son válidos." };
      }
      id = option.id;
      optionIds.add(id);
    }
    options.push({ ...(id === undefined ? {} : { id }), name: optionName, priceAdjustment });
  }
  const availableInAllStores = input.availableInAllStores === undefined ? true : input.availableInAllStores;
  if (typeof availableInAllStores !== "boolean") {
    return { ok: false, error: "La disponibilidad por tienda no es válida." };
  }
  if (input.storeIds !== undefined && !Array.isArray(input.storeIds)) {
    return { ok: false, error: "La selección de tiendas no es válida." };
  }
  const rawStoreIds: unknown[] = input.storeIds === undefined ? [] : input.storeIds;
  const storeIds: number[] = [];
  for (const id of rawStoreIds) {
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id < 1) {
      return { ok: false, error: "La selección de tiendas contiene identificadores no válidos." };
    }
    storeIds.push(id);
  }
  if (new Set(storeIds).size !== storeIds.length) {
    return { ok: false, error: "La selección de tiendas contiene identificadores no válidos." };
  }
  const availableStoreSet = new Set(activeStoreIds);
  if (storeIds.some((id) => !availableStoreSet.has(id))) {
    return { ok: false, error: "Una o más tiendas seleccionadas no están disponibles." };
  }
  if (!availableInAllStores && storeIds.length === 0) {
    return { ok: false, error: "Selecciona al menos una tienda o habilita todas las tiendas." };
  }
  return {
    ok: true,
    value: {
      name,
      required,
      minSelections,
      maxSelections,
      availableInAllStores,
      storeIds: availableInAllStores ? [] : storeIds,
      options
    }
  };
}

export function validateEmployeeInput(value: unknown, creating: boolean): ValidationResult<EmployeeInput> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "Se requieren los datos del empleado." };
  }
  const input = value as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const username = typeof input.username === "string" ? input.username.trim() : "";
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const role = input.role;
  const accessRoleId = input.accessRoleId;
  const password = typeof input.password === "string" ? input.password : "";
  const pin = typeof input.pin === "string" ? input.pin.trim() : "";
  const loginPin = typeof input.loginPin === "string" ? input.loginPin.trim() : "";

  if (name.length < 2 || name.length > 80) {
    return { ok: false, error: "El nombre debe tener entre 2 y 80 caracteres." };
  }
  if (!/^[A-Za-z0-9._-]{3,32}$/.test(username)) {
    return { ok: false, error: "El nombre de usuario debe tener de 3 a 32 caracteres: letras, números, puntos, guiones o guiones bajos." };
  }
  if (input.email !== undefined && typeof input.email !== "string") {
    return { ok: false, error: "El correo electrónico no es válido." };
  }
  if (email.length > 254 || (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
    return { ok: false, error: "Ingresa un correo electrónico válido de hasta 254 caracteres." };
  }
  if (role !== "admin" && role !== "manager" && role !== "cashier") {
    return { ok: false, error: "El rol debe ser administrador, gerente o cajero." };
  }
  if (accessRoleId !== undefined && accessRoleId !== null &&
    (typeof accessRoleId !== "string" || accessRoleId.length < 1 || accessRoleId.length > 80)) {
    return { ok: false, error: "El perfil de acceso no es válido." };
  }
  if (creating && password.length < 4) {
    return { ok: false, error: "La contraseña debe tener al menos 4 caracteres." };
  }
  if (password && password.length < 4) {
    return { ok: false, error: "La contraseña debe tener al menos 4 caracteres." };
  }
  if (password.length > 128) {
    return { ok: false, error: "La contraseña no debe superar los 128 caracteres." };
  }
  if (input.pin !== undefined && typeof input.pin !== "string") {
    return { ok: false, error: "El PIN debe ser texto de 4 a 6 dígitos." };
  }
  if (pin && !/^\d{4,6}$/.test(pin)) {
    return { ok: false, error: "El PIN debe contener entre 4 y 6 dígitos." };
  }
  if (input.loginPin !== undefined && typeof input.loginPin !== "string") {
    return { ok: false, error: "El PIN de acceso debe ser texto de 4 a 6 dígitos." };
  }
  if (loginPin && !/^\d{4,6}$/.test(loginPin)) {
    return { ok: false, error: "El PIN de acceso debe contener entre 4 y 6 dígitos." };
  }
  if (loginPin && role !== "cashier") {
    return { ok: false, error: "Solo los cajeros pueden tener un PIN de acceso al POS." };
  }
  if (input.clearLoginPin !== undefined && typeof input.clearLoginPin !== "boolean") {
    return { ok: false, error: "La opción para quitar el PIN de acceso no es válida." };
  }
  if (creating && input.clearLoginPin === true) {
    return { ok: false, error: "No hay un PIN de acceso que quitar al crear el empleado." };
  }
  if (input.clearLoginPin === true && loginPin) {
    return { ok: false, error: "No puedes cambiar y quitar el PIN de acceso al mismo tiempo." };
  }
  if (input.active !== undefined && typeof input.active !== "boolean") {
    return { ok: false, error: "El estado de actividad debe ser verdadero o falso." };
  }
  if (input.storeIds !== undefined && (
    !Array.isArray(input.storeIds) ||
    input.storeIds.some((storeId) => !Number.isSafeInteger(storeId) || Number(storeId) < 1)
  )) {
    return { ok:false, error:"Las sucursales asignadas no son válidas." };
  }

  return {
    ok: true,
    value: {
      name,
      username,
      ...(input.email !== undefined ? { email } : {}),
      role,
      ...(accessRoleId === null ? { accessRoleId: null } : typeof accessRoleId === "string" ? { accessRoleId } : {}),
      ...(password ? { password } : {}),
      ...(pin ? { pin } : {}),
      ...(loginPin ? { loginPin } : {}),
      ...(typeof input.clearLoginPin === "boolean" ? { clearLoginPin: input.clearLoginPin } : {}),
      ...(typeof input.active === "boolean" ? { active: input.active } : {}),
      ...(Array.isArray(input.storeIds) ? { storeIds:[...new Set(input.storeIds as number[])] } : {})
    }
  };
}

export function validateDiscountInput(value: unknown): ValidationResult<DiscountInput> {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return { ok: false, error: "La configuración del descuento no es válida." };
  }
  const input = value as Record<string, unknown>;
  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 1 || name.length > 80) {
    return { ok: false, error: "El nombre debe tener entre 1 y 80 caracteres." };
  }
  if (input.discountType !== "percentage" && input.discountType !== "amount") {
    return { ok: false, error: "El tipo de descuento no es válido." };
  }
  const discountType = input.discountType;
  const valueInput = input.value === "" ? null : input.value;
  if (valueInput !== null && (
    typeof valueInput !== "number" ||
    !Number.isFinite(valueInput) ||
    valueInput < 0 ||
    valueInput > 100000000 ||
    (discountType === "percentage" && valueInput > 100)
  )) {
    return { ok: false, error: discountType === "percentage"
      ? "El porcentaje debe estar entre 0 y 100."
      : "El importe debe ser un monto igual o mayor que cero." };
  }
  if (typeof input.restricted !== "boolean") {
    return { ok: false, error: "Indica si el descuento requiere autorización por PIN." };
  }
  const storeIds = input.storeIds === undefined ? [] : input.storeIds;
  if (!Array.isArray(storeIds) || storeIds.some((storeId) =>
    !Number.isSafeInteger(storeId) || Number(storeId) < 1
  )) {
    return { ok: false, error: "Las tiendas asignadas no son válidas." };
  }
  return {
    ok: true,
    value: {
      name,
      discountType,
      value: valueInput as number | null,
      restricted: input.restricted,
      storeIds: [...new Set(storeIds as number[])]
    }
  };
}

export function validateDiscountIds(value: unknown): ValidationResult<number[]> {
  if (!Array.isArray(value) || value.length < 1 || value.length > 100) {
    return { ok: false, error: "Selecciona entre 1 y 100 descuentos." };
  }
  if (!value.every((id) => Number.isSafeInteger(id) && Number(id) > 0)) {
    return { ok: false, error: "La lista de descuentos contiene identificadores no válidos." };
  }
  const ids = value as number[];
  if (new Set(ids).size !== ids.length) {
    return { ok: false, error: "La lista de descuentos contiene identificadores duplicados." };
  }
  return { ok: true, value: ids };
}

export function calculateDiscountAmount(
  discountType: DiscountType,
  ruleValue: number | null,
  manualValue: number,
  eligibleAmount: number
): ValidationResult<number> {
  if (!Number.isFinite(eligibleAmount) || eligibleAmount < 0) {
    return { ok: false, error: "El subtotal disponible para el descuento no es válido." };
  }
  const rawValue = ruleValue === null
    ? manualValue
    : discountType === "percentage"
      ? eligibleAmount * ruleValue / 100
      : ruleValue;
  if (!Number.isFinite(rawValue) || rawValue < 0) {
    return { ok: false, error: "El valor del descuento no es válido." };
  }
  const amount = Math.min(rawValue, eligibleAmount);
  return { ok: true, value: Math.round((amount + Number.EPSILON) * 100) / 100 };
}
