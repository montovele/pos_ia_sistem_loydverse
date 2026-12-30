export interface Product {
  id: number;
  name: string;
  sku?: string;
  price: number;
  variablePrice?: boolean;
  isDemo?: boolean;
  category: string | null;
  color1: string;
  color2: string;
  stock: number;
  trackStock?: boolean;
  unitCode?: string;
  packageUnitCode?: string;
  packageFactor?: number;
  taxIds?: number[];
}

export interface ProductVariant {
  id: number;
  name: string;
  sku: string;
  priceAdjustment: number;
  variablePrice?: boolean;
  stock: number;
  active?: number;
}

export interface CartLine {
  product: Product;
  quantity: number;
  unitPriceOverride?: number | null;
  discount: number;
  modifiers: Array<{optionId:number;name:string;priceAdjustment:number}>;
  variant: ProductVariant | null;
}

export interface Sale {
  id: string;
  storeId?: number;
  receiptNumber: string;
  currency: "MXN" | "USD";
  lines: Array<{
    saleLineId: number;
    productId: number | null;
    name: string;
    quantity: number;
    unitCode?: string;
    unitPrice: number;
    discount?: number;
    refundedQuantity: number;
    modifiers?: Array<{optionId:number;name:string;priceAdjustment:number}>;
    variant?: {variantId:number;name:string;sku:string;priceAdjustment:number}|null;
  }>;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  paymentMethod: string;
  orderType?: string;
  payments?: Array<{
    method:string;
    amount:number;
    cashReceived:number|null;
    changeGiven:number;
    tenderAmount?:number;
    tenderCurrency?:"MXN"|"USD";
    exchangeRate?:number;
    tenderCashReceived?:number|null;
    tenderChangeGiven?:number;
  }>;
  status: "completed" | "partially_refunded" | "refunded";
  createdAt: string;
  customerName?: string;
  note?: string;
  pointsEarned?: number;
  pointsRedeemed?: number;
  employeeId?: number | null;
  employeeName?: string | null;
  refundedAmount?: number;
  offlinePending?: boolean;
}

export interface OfflineSaleSnapshot {
  version: 1;
  userId: number;
  storeId: number;
  receiptNumber: string;
  currency: "MXN" | "USD";
  expectedLines: Array<{
    productId: number;
    productName: string;
    variantId: number | null;
    variantName: string | null;
    modifierOptions: Array<{ optionId: number; name: string }>;
    quantity: number;
    unitPrice: number;
    stock: number;
    trackStock?: boolean;
  }>;
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  stockReviewed: boolean;
}

export interface OfflineSalePayload {
  lines: Array<{
    productId: number;
    variantId?: number;
    quantity: number;
    unitPriceOverride?: number;
    modifierOptionIds: number[];
    discount: number;
  }>;
  discount: number;
  discountId: number | null;
  paymentMethod: "Cash";
  payments?: Array<{ method: "Cash"; amount: number; cashReceived?: number }>;
  taxRate: number;
  customerName: string;
  currency: "MXN" | "USD";
  note: string;
  cashReceived: number | null;
  loyaltyRedeemPoints: 0;
  orderType: string;
}

export interface OfflineSaleRecord {
  idempotencyKey: string;
  scope: string;
  userId: number;
  storeId: number;
  createdAt: string;
  status: "pending" | "review";
  lastError?: string;
  payload: OfflineSalePayload;
  snapshot: OfflineSaleSnapshot;
}

export interface DiscountRule {
  id: number;
  name: string;
  discountType: "percentage" | "amount";
  value: number | null;
  restricted: boolean;
  active: number;
  storeIds: number[];
  createdAt: string;
  updatedAt: string;
}
