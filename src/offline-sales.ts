import type { OfflineSaleRecord } from "./types";

export interface OfflineProductConfiguration {
  key: string;
  scope: string;
  productId: number;
  modifierGroups: Array<{
    id: number;
    name: string;
    required: boolean;
    minSelections: number;
    maxSelections: number;
    options: Array<{ id: number; name: string; priceAdjustment: number }>;
  }>;
  variants: Array<{
    id: number;
    name: string;
    sku: string;
    priceAdjustment: number;
    stock: number;
    active?: number;
  }>;
}

const databaseName = "pandemana-pos-offline";
const databaseVersion = 1;
let databasePromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new Error("Este navegador no permite guardar ventas offline de forma segura."));
  }
  if (databasePromise) return databasePromise;
  databasePromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(databaseName, databaseVersion);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains("sales")) {
        database.createObjectStore("sales", { keyPath: "idempotencyKey" });
      }
      if (!database.objectStoreNames.contains("catalog")) {
        database.createObjectStore("catalog", { keyPath: "key" });
      }
    };
    request.onsuccess = () => {
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => {
      databasePromise = null;
      reject(request.error || new Error("No se pudo abrir el almacenamiento offline."));
    };
    request.onblocked = () => {
      databasePromise = null;
      reject(new Error("Cierra otras ventanas del POS para habilitar el almacenamiento offline."));
    };
  });
  return databasePromise;
}

function transact<T>(
  storeName: "sales" | "catalog",
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  return openDatabase().then((database) => new Promise((resolve, reject) => {
    let result: T;
    let settled = false;
    const fail = (error: DOMException | Error | null) => {
      if (settled) return;
      settled = true;
      reject(error || new Error("No se pudo completar una operación de almacenamiento offline."));
    };
    let transaction: IDBTransaction;
    try {
      transaction = database.transaction(storeName, mode);
      const request = operation(transaction.objectStore(storeName));
      request.onsuccess = () => { result = request.result; };
      request.onerror = () => fail(request.error);
      transaction.oncomplete = () => {
        if (settled) return;
        settled = true;
        resolve(result);
      };
      transaction.onerror = () => fail(transaction.error);
      transaction.onabort = () => fail(transaction.error);
    } catch (error) {
      fail(error instanceof Error ? error : new Error("No se pudo acceder al almacenamiento offline."));
    }
  }));
}

export function offlineSalesScope(userId: number, storeId: number) {
  return `${userId}:${storeId}`;
}

export function createOfflineReceiptNumber(timestamp: number, suffix: string) {
  return `OFF-${timestamp}-${suffix.replace(/[^a-zA-Z0-9]/g, "").slice(0, 10).toUpperCase()}`;
}

export function saveOfflineSale(record: OfflineSaleRecord) {
  return transact<IDBValidKey>("sales", "readwrite", (store) => store.put(record));
}

export function listOfflineSales() {
  return transact<OfflineSaleRecord[]>("sales", "readonly", (store) => store.getAll());
}

export function deleteOfflineSale(idempotencyKey: string) {
  return transact<undefined>("sales", "readwrite", (store) => store.delete(idempotencyKey));
}

export function saveOfflineProductConfiguration(configuration: OfflineProductConfiguration) {
  return transact<IDBValidKey>("catalog", "readwrite", (store) => store.put(configuration));
}

export function getOfflineProductConfiguration(scope: string, productId: number) {
  const key = `${scope}:${productId}`;
  return transact<OfflineProductConfiguration | undefined>("catalog", "readonly", (store) => store.get(key));
}
