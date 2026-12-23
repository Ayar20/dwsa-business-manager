import type { POSCheckoutInput } from "@/app/actions/pos";
import type { Product } from "@/types/database";

export interface QueuedOfflineSale {
  id: string; // e.g. "offline-1731308400000"
  timestamp: string;
  input: POSCheckoutInput;
  receiptNumber: string;
  synced: boolean;
}

const DB_NAME = "dwsa_offline_db";
const DB_VERSION = 1;
const SALES_STORE = "offline_sales";
const PRODUCTS_STORE = "cached_products";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === "undefined" || !("indexedDB" in window)) {
      return reject(new Error("IndexedDB is not supported on this platform."));
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(SALES_STORE)) {
        db.createObjectStore(SALES_STORE, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(PRODUCTS_STORE)) {
        db.createObjectStore(PRODUCTS_STORE, { keyPath: "id" });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/**
 * Saves a sale to local IndexedDB queue when offline.
 */
export async function queueOfflineSale(sale: QueuedOfflineSale): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SALES_STORE, "readwrite");
    const store = tx.objectStore(SALES_STORE);
    const req = store.put(sale);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

/**
 * Retrieves all pending offline sales waiting to be synchronized with the server.
 */
export async function getPendingOfflineSales(): Promise<QueuedOfflineSale[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SALES_STORE, "readonly");
      const store = tx.objectStore(SALES_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

/**
 * Removes a successfully synchronized sale from the offline queue.
 */
export async function removeSyncedSale(id: string): Promise<void> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(SALES_STORE, "readwrite");
      const store = tx.objectStore(SALES_STORE);
      const req = store.delete(id);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch (err) {
    console.warn("Failed to delete synced sale from local queue:", err);
  }
}

/**
 * Caches product catalog locally for fast offline POS product search.
 */
export async function cacheProductsLocally(products: Product[]): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction(PRODUCTS_STORE, "readwrite");
    const store = tx.objectStore(PRODUCTS_STORE);
    store.clear();
    for (const prod of products) {
      store.put(prod);
    }
  } catch (err) {
    console.warn("Failed to cache products locally:", err);
  }
}

/**
 * Retrieves locally cached product catalog when network is disconnected.
 */
export async function getCachedProducts(): Promise<Product[]> {
  try {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(PRODUCTS_STORE, "readonly");
      const store = tx.objectStore(PRODUCTS_STORE);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

/**
 * Wipes all locally cached offline sales and products from IndexedDB.
 * Invoked on logout to prevent cross-account data leakage on shared retail workstations.
 */
export async function clearOfflineData(): Promise<void> {
  try {
    const db = await openDb();
    const tx = db.transaction([SALES_STORE, PRODUCTS_STORE], "readwrite");
    tx.objectStore(SALES_STORE).clear();
    tx.objectStore(PRODUCTS_STORE).clear();
  } catch (err) {
    console.warn("Failed to clear offline data from local storage:", err);
  }
}
