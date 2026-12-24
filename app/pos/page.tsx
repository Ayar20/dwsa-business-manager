"use client";

import React, { useState, useEffect, useTransition, useCallback } from "react";
import {
  Search,
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  Check,
  CreditCard,
  Banknote,
  Building2,
  AlertCircle,
  Package,
  Phone,
  User,
  Loader2,
  Receipt as ReceiptIcon,
  Wrench,
  Barcode as BarcodeIcon,
  LockOpen,
  Lock,
  ArrowDownRight,
  Smartphone,
  QrCode
} from "lucide-react";
import { getProducts, getProductsResult } from "@/app/actions/products";
import { getReceiptContext } from "@/app/actions/settings";
import { lagosToday, lagosReceiptDateTime } from "@/lib/lagos-date";
import { checkoutPOS, type POSCartItem } from "@/app/actions/pos";
import { getActiveShift, type LiveShiftSummary } from "@/app/actions/shifts";
import { lookupCustomerByPhone } from "@/app/actions/customers";
import { initiatePOSPaystackPayment } from "@/app/actions/paystack-pos";
import { ReceiptModal } from "@/components/receipt/ReceiptModal";
import { OfflineSyncBanner } from "@/components/pos/OfflineSyncBanner";
import { BarcodeScannerModal } from "@/components/scanner/BarcodeScannerModal";
import { StartShiftModal } from "@/components/pos/StartShiftModal";
import { CloseShiftModal } from "@/components/pos/CloseShiftModal";
import { CashDropModal } from "@/components/pos/CashDropModal";
import { ShiftZReportModal } from "@/components/pos/ShiftZReportModal";
import { PaystackPOSModal } from "@/components/pos/PaystackPOSModal";
import { useHardwareBarcodeScanner } from "@/lib/hooks/useHardwareBarcodeScanner";
import { playScanBeep, playErrorBeep } from "@/lib/audio/beep";
import {
  queueOfflineSale,
  cacheProductsLocally,
  getCachedProducts,
} from "@/lib/offline/db";
import { generateReceiptNumber } from "@/lib/receipt";
import type { Product, CashierShift, Customer } from "@/types/database";
import type { ReceiptContext } from "@/types/receipt";
import type { PaymentMethod, ReceiptData } from "@/types/receipt";
import { formatCurrency, cn } from "@/lib/utils";

export default function POSTerminalPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [mobileTab, setMobileTab] = useState<"products" | "cart">("products");
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [scanNotice, setScanNotice] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Shift & Cash Drawer State
  const [activeShift, setActiveShift] = useState<CashierShift | null>(null);
  const [isStartShiftOpen, setIsStartShiftOpen] = useState(false);
  const [isCloseShiftOpen, setIsCloseShiftOpen] = useState(false);
  const [isCashDropOpen, setIsCashDropOpen] = useState(false);
  const [isZReportOpen, setIsZReportOpen] = useState(false);
  const [lastClosedShift, setLastClosedShift] = useState<CashierShift | null>(null);
  const [closedShiftSummary, setClosedShiftSummary] = useState<LiveShiftSummary | null>(null);

  // Cart State
  const [cart, setCart] = useState<POSCartItem[]>([]);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Cash");
  const [customerName, setCustomerName] = useState("");
  const [customerPhone, setCustomerPhone] = useState("");
  const [customerProfile, setCustomerProfile] = useState<Customer | null>(null);
  const [discount, setDiscount] = useState("");
  const [redeemedPoints, setRedeemedPoints] = useState(0);
  const [isCreditSale, setIsCreditSale] = useState(false);
  const [creditDueDate, setCreditDueDate] = useState("");

  // Paystack Live POS State
  const [isPaystackModalOpen, setIsPaystackModalOpen] = useState(false);
  const [paystackRef, setPaystackRef] = useState("");
  const [paystackAuthUrl, setPaystackAuthUrl] = useState("");

  // Receipt & Checkout State
  const [isPending, startTransition] = useTransition();
  const [checkoutReceipt, setCheckoutReceipt] = useState<ReceiptData | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [successNotice, setSuccessNotice] = useState("");
  const [receiptContext, setReceiptContext] = useState<ReceiptContext | null>(null);
  const [catalogNotice, setCatalogNotice] = useState("");

  useEffect(() => {
    let mounted = true;
    getReceiptContext().then((ctx) => { if (mounted) setReceiptContext(ctx); }).catch(() => {});
    getProductsResult()
      .then(async (res) => {
        if (!mounted) return;
        if (res.success) {
          setProducts(res.data);
          cacheProductsLocally(res.data);
        } else {
          const localCached = await getCachedProducts();
          if (localCached.length > 0) {
            setProducts(localCached);
            setCatalogNotice("Could not refresh inventory — showing the last saved catalog. Stock counts may be out of date.");
          } else {
            setCatalogNotice(res.error || "Could not load inventory.");
          }
        }
        setLoadingProducts(false);
      })
      .catch(async () => {
        const localCached = await getCachedProducts();
        if (mounted && localCached.length > 0) {
          setProducts(localCached);
          setCatalogNotice("You appear to be offline — showing the last saved catalog. Stock counts may be out of date.");
        } else if (mounted) {
          setCatalogNotice("Could not load inventory and no saved catalog is available on this device.");
        }
        if (mounted) setLoadingProducts(false);
      });

    // Check active register shift
    getActiveShift().then((shift) => {
      if (mounted) setActiveShift(shift);
    });

    return () => {
      mounted = false;
    };
  }, []);

  // Lookup VIP Customer on Phone Input
  useEffect(() => {
    const cleanPhone = customerPhone.trim().replace(/[^0-9+]/g, "");
    if (cleanPhone.length >= 7) {
      lookupCustomerByPhone(cleanPhone).then((profile) => {
        if (profile) {
          setCustomerProfile(profile);
          if (!customerName) setCustomerName(profile.full_name);
        } else {
          setCustomerProfile(null);
        }
      });
    } else {
      setCustomerProfile(null);
    }
  }, [customerPhone, customerName]);

  // Filter products
  const categories = Array.from(
    new Set(products.map((p) => p.category).filter(Boolean))
  ) as string[];

  const filteredProducts = products.filter((p) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      p.name.toLowerCase().includes(term) ||
      (p.category && p.category.toLowerCase().includes(term)) ||
      (p.barcode && p.barcode.toLowerCase().includes(term));
    const matchesCategory =
      selectedCategory === "all" || p.category === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  // Cart operations with available stock safeguards
  const addToCart = useCallback((product: Product) => {
    if (!product.is_service && product.expiry_date && product.expiry_date < lagosToday()) {
      playErrorBeep();
      setScanNotice({
        type: "error",
        message: `"${product.name}" expired on ${product.expiry_date} and cannot be sold.`,
      });
      setTimeout(() => setScanNotice(null), 3500);
      return;
    }
    if (!product.is_service && product.quantity <= 0) {
      playErrorBeep();
      setScanNotice({
        type: "error",
        message: `"${product.name}" is completely out of stock!`,
      });
      setTimeout(() => setScanNotice(null), 3000);
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        if (!product.is_service && existing.quantity >= product.quantity) {
          playErrorBeep();
          setScanNotice({
            type: "error",
            message: `Cannot add more. Only ${product.quantity} in stock for "${product.name}"!`,
          });
          setTimeout(() => setScanNotice(null), 3000);
          return prev;
        }
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          quantity: 1,
          unitPrice: product.unit_price,
        },
      ];
    });
  }, []);

  // Supermarket Barcode & QR Code scan handler (supports camera & handheld USB/BT scanners)
  const handleBarcodeScanned = useCallback(
    (scannedCode: string) => {
      const code = scannedCode.trim().toLowerCase();
      if (!code) return;

      const matched = products.find(
        (p) =>
          (p.barcode && p.barcode.trim().toLowerCase() === code) ||
          p.id.toLowerCase() === code
      );

      if (matched) {
        if (!matched.is_service && matched.quantity <= 0) {
          playErrorBeep();
          setScanNotice({
            type: "error",
            message: `"${matched.name}" is out of stock!`,
          });
          setTimeout(() => setScanNotice(null), 3500);
          return;
        }

        playScanBeep();
        addToCart(matched);
        setScanNotice({
          type: "success",
          message: `Scanned: ${matched.name} (${formatCurrency(matched.unit_price)})`,
        });
        setTimeout(() => setScanNotice(null), 3000);
      } else {
        playErrorBeep();
        setScanNotice({
          type: "error",
          message: `No product found for barcode "${scannedCode}".`,
        });
        setTimeout(() => setScanNotice(null), 4000);
      }
    },
    [products, addToCart]
  );

  // Global listener for handheld supermarket USB/Bluetooth barcode guns
  useHardwareBarcodeScanner({
    onScan: handleBarcodeScanned,
    enabled: true,
  });

  const updateCartQuantity = (productId: string | undefined, delta: number) => {
    if (!productId) return;
    const prod = products.find((p) => p.id === productId);
    setCart((prev) =>
      prev
        .map((item) => {
          if (item.productId === productId) {
            const newQty = item.quantity + delta;
            if (delta > 0 && prod && !prod.is_service && newQty > prod.quantity) {
              playErrorBeep();
              setScanNotice({
                type: "error",
                message: `Cannot exceed available stock (${prod.quantity} units) for "${prod.name}"!`,
              });
              setTimeout(() => setScanNotice(null), 3000);
              return item;
            }
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as POSCartItem[]
    );
  };

  const removeFromCart = (productId: string | undefined) => {
    setCart((prev) => prev.filter((item) => item.productId !== productId));
  };

  const clearCart = () => {
    setCart([]);
    setDiscount("");
    setRedeemedPoints(0);
    setCustomerName("");
    setCustomerPhone("");
    setIsCreditSale(false);
    setCreditDueDate("");
    setErrorMessage("");
    setMobileTab("products");
  };

  // Calculations
  const subtotal = cart.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
  const parsedDiscount = Math.max(0, parseFloat(discount) || 0);
  const grandTotal = Math.max(0, subtotal - parsedDiscount);

  const handleCheckout = () => {
    if (cart.length === 0) {
      setErrorMessage("Please add at least one product to the cart.");
      return;
    }

    if (parsedDiscount > subtotal) {
      setErrorMessage("Discount cannot be more than the cart subtotal.");
      return;
    }
    if (isCreditSale && !customerName.trim()) {
      setErrorMessage("Customer name is required for credit / debt sales.");
      return;
    }

    setErrorMessage("");

    // Paystack Live Checkout Modal flow
    if (paymentMethod === "Paystack" && !isCreditSale) {
      startTransition(async () => {
        const initRes = await initiatePOSPaystackPayment({
          items: cart,
          amount: grandTotal,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          discount: parsedDiscount,
        });

        if (initRes.success && initRes.reference) {
          setPaystackRef(initRes.reference);
          setPaystackAuthUrl(initRes.authorizationUrl || "");
          setIsPaystackModalOpen(true);
        } else {
          setErrorMessage(initRes.error || "Failed to initiate Paystack checkout.");
        }
      });
      return;
    }

    startTransition(async () => {
      // One receipt reference per checkout attempt: retries and the offline
      // queue replay it, and the server dedupes on it.
      const clientReceiptNumber = generateReceiptNumber();
      const checkoutPayload = {
        items: cart,
        paymentMethod: (isCreditSale ? "Credit" : paymentMethod) as PaymentMethod,
        customerName: customerName.trim() || undefined,
        customerPhone: customerPhone.trim() || undefined,
        discount: parsedDiscount,
        loyaltyPointsRedeemed: redeemedPoints,
        isCreditSale,
        creditDueDate: creditDueDate || undefined,
        clientReceiptNumber,
      };

      const queueOffline = async (): Promise<boolean> => {
        const now = new Date();
        const { date, time } = lagosReceiptDateTime(now);
        const localReceipt: ReceiptData = {
          receiptNumber: clientReceiptNumber,
          date,
          time,
          storeName: receiptContext?.storeName || "Store (offline)",
          storeAddress: receiptContext?.address,
          storePhone: receiptContext?.phone,
          storeEmail: receiptContext?.email,
          storeLogo: receiptContext?.logoUrl || "/icon-192.png",
          currency: receiptContext?.currency || "NGN",
          cashierName: receiptContext?.cashierName || "Cashier",
          items: cart.map((c) => ({
            name: c.name,
            quantity: c.quantity,
            unitPrice: c.unitPrice,
            total: c.quantity * c.unitPrice,
          })),
          subtotal,
          discount: parsedDiscount,
          total: grandTotal,
          paymentMethod: isCreditSale ? "Credit" : paymentMethod,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          notes: "OFFLINE — queued on this device, not yet recorded. It will sync when connection returns.",
        };
        try {
          await queueOfflineSale({
            id: `offline-${clientReceiptNumber}`,
            timestamp: now.toISOString(),
            input: checkoutPayload,
            receiptNumber: clientReceiptNumber,
            synced: false,
          });
        } catch {
          setErrorMessage("Could not save this sale on the device. Do not clear the cart — reconnect and try again.");
          return false;
        }
        setCheckoutReceipt(localReceipt);
        setIsReceiptOpen(true);
        setSuccessNotice("Offline: sale queued on this device, not yet recorded.");
        clearCart();
        return true;
      };

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        await queueOffline();
        return;
      }

      try {
        const res = await checkoutPOS(checkoutPayload);
        if (res.success && res.receipt) {
          setCheckoutReceipt(res.receipt);
          setIsReceiptOpen(true);
          setSuccessNotice(res.alreadyRecorded ? "Sale was already recorded — showing the original receipt." : "Sale recorded!");
          clearCart();
          getProducts().then((prods) => {
            setProducts(prods);
            cacheProductsLocally(prods);
          });
          setTimeout(() => setSuccessNotice(""), 4000);
        } else {
          setErrorMessage(res.error || "Failed to process sale.");
        }
      } catch {
        // Ambiguous network failure: queue with the same receipt reference.
        // If the server did record it, sync returns the original receipt
        // instead of recording the sale twice.
        await queueOffline();
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
            Fast POS Checkout Counter
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Quick multi-item retail sales, customer credit logging, and instant receipts.
          </p>
        </div>

        <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
          {/* Shift Drawer Balancing Controls */}
          {activeShift ? (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                <span className="truncate max-w-[120px] sm:max-w-none">{activeShift.cashier_name}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsCashDropOpen(true)}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 shadow-xs"
                title="Record mid-shift cash payout / drop"
              >
                <ArrowDownRight className="h-3.5 w-3.5 text-amber-500" />
                <span className="hidden sm:inline">Cash Drop</span>
              </button>
              <button
                type="button"
                onClick={() => setIsCloseShiftOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white hover:bg-black dark:bg-white dark:text-black dark:hover:bg-slate-100 shadow-xs active:scale-95 transition-all"
                title="Close register & audit cash drawer"
              >
                <Lock className="h-3.5 w-3.5" />
                <span>Close Shift</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setIsStartShiftOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3 py-1.5 text-xs font-bold text-white shadow-xs hover:bg-black dark:bg-white dark:text-black dark:hover:bg-slate-100 active:scale-95 transition-all"
              title="Open cash drawer float and start cashier shift"
            >
              <LockOpen className="h-3.5 w-3.5 text-emerald-400" />
              <span>Start Shift / Till</span>
            </button>
          )}

          <OfflineSyncBanner />

          {scanNotice && (
            <div
              className={`flex items-center gap-2 rounded-xl px-3 py-1.5 text-xs font-bold animate-in fade-in ${
                scanNotice.type === "success"
                  ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                  : "bg-red-100 text-red-800 dark:bg-red-950/80 dark:text-red-300 border border-red-200 dark:border-red-900"
              }`}
            >
              {scanNotice.type === "success" ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-500" />
              )}
              <span>{scanNotice.message}</span>
            </div>
          )}

          {successNotice && (
            <div className="flex items-center gap-2 rounded-xl bg-emerald-100 px-3 py-1.5 text-xs font-bold text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 animate-in fade-in">
              <Check className="h-4 w-4 text-emerald-600" />
              <span>{successNotice}</span>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Tab Switcher (Visible only on mobile/tablet < lg) */}
      <div className="flex lg:hidden rounded-2xl bg-slate-100 p-1 dark:bg-slate-800">
        <button
          type="button"
          onClick={() => setMobileTab("products")}
          className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold transition-all ${
            mobileTab === "products"
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
              : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
          }`}
        >
          <Package className="h-4 w-4" />
          <span>Catalog ({filteredProducts.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("cart")}
          className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xl text-xs font-bold transition-all ${
            mobileTab === "cart"
              ? "bg-white text-slate-900 shadow-sm dark:bg-slate-700 dark:text-white"
              : "text-slate-500 hover:text-slate-900 dark:text-slate-400"
          }`}
        >
          <ShoppingCart className="h-4 w-4" />
          <span>Cart ({cart.reduce((sum, i) => sum + i.quantity, 0)})</span>
          {cart.length > 0 && (
            <span className="ml-1 rounded-full bg-emerald-600 px-1.5 py-0.2 text-[10px] text-white">
              {formatCurrency(grandTotal)}
            </span>
          )}
        </button>
      </div>

      {catalogNotice && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          {catalogNotice}
        </div>
      )}

      {/* Main Grid: Products (Left) + Cart (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start pb-8">
        {/* LEFT: Product Catalog (7 cols) */}
        <div className={cn("lg:col-span-7 space-y-4", mobileTab !== "products" && "hidden lg:block")}>
          {/* Search & Barcode Scan Bar */}
          <div className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                placeholder="Search products or scan barcode..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full rounded-2xl border border-slate-200 bg-white py-2.5 pl-10 pr-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsScannerOpen(true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-2xl bg-emerald-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all shrink-0"
                title="Open Camera Barcode & QR Scanner"
              >
                <BarcodeIcon className="h-4 w-4" />
                <span>Scan Barcode / QR</span>
              </button>

              {/* Category Filter */}
              <select
                value={selectedCategory}
                onChange={(e) => setSelectedCategory(e.target.value)}
                className="rounded-2xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Products Grid */}
          {loadingProducts ? (
            <div className="flex h-64 items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 text-xs text-slate-500">
              <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              <span>Loading store inventory...</span>
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
              <Package className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
              <h3 className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-200">
                No matching products found
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Try searching with another keyword or clear filters.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {filteredProducts.map((p) => {
                const inCart = cart.find((i) => i.productId === p.id);
                const isExpired = !p.is_service && Boolean(p.expiry_date) && p.expiry_date! < lagosToday();
                const isOutOfStock = isExpired || (!p.is_service && p.quantity <= 0);

                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    disabled={isOutOfStock}
                    className={`relative flex flex-col justify-between text-left p-3.5 rounded-2xl border transition-all text-xs ${
                      inCart
                        ? "border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/20 shadow-sm"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-sm dark:border-slate-800 dark:bg-slate-900"
                    } ${isOutOfStock ? "opacity-50 cursor-not-allowed" : "active:scale-[0.98]"}`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-400 uppercase tracking-wider line-clamp-1">
                          {p.is_service && <Wrench className="h-3 w-3 text-emerald-600 shrink-0" />}
                          {p.category || (p.is_service ? "Service" : "General")}
                        </span>
                        {inCart && (
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                            {inCart.quantity}
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
                        {p.name}
                      </h4>
                      {p.barcode && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-[10px] text-slate-400 font-mono truncate max-w-full">
                          <BarcodeIcon className="h-3 w-3 shrink-0 text-slate-400" />
                          <span className="truncate">{p.barcode}</span>
                        </p>
                      )}
                    </div>

                    <div className="mt-3 flex items-baseline justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                      <span className="font-extrabold text-emerald-700 dark:text-emerald-400">
                        {formatCurrency(p.unit_price)}
                      </span>
                      {p.is_service ? (
                        <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                          Service
                        </span>
                      ) : isExpired ? (
                        <span className="inline-flex items-center rounded-md bg-red-100 px-1.5 py-0.5 text-[9px] font-bold text-red-800 dark:bg-red-950/80 dark:text-red-300">
                          Expired {p.expiry_date}
                        </span>
                      ) : p.quantity <= 0 ? (
                        <span className="inline-flex items-center rounded-md bg-red-100 px-1.5 py-0.5 text-[9px] font-bold text-red-800 dark:bg-red-950/80 dark:text-red-300">
                          Out of stock
                        </span>
                      ) : p.quantity <= (p.reorder_threshold ?? 5) ? (
                        <span className="inline-flex items-center rounded-md bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-950/80 dark:text-amber-300">
                          {p.quantity} left (Low)
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400">
                          {p.quantity} left
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* RIGHT: Live Cart & Checkout (5 cols) */}
        <div className={cn("lg:col-span-5 rounded-3xl border border-slate-200 bg-white p-4 sm:p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-4 sm:space-y-5", mobileTab !== "cart" && "hidden lg:block")}>
          {/* Cart Header */}
          <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileTab("products")}
                className="lg:hidden p-1 -ml-1 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                title="Back to Catalog"
              >
                ←
              </button>
              <ShoppingCart className="h-5 w-5 text-emerald-600 shrink-0" />
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100">
                Current Sale Cart
              </h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {cart.reduce((sum, i) => sum + i.quantity, 0)}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMobileTab("products")}
                className="lg:hidden text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline"
              >
                + Add Items
              </button>
              {cart.length > 0 && (
                <button
                  type="button"
                  onClick={clearCart}
                  className="text-xs font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white hover:underline"
                >
                  Clear
                </button>
              )}
            </div>
          </div>

          {/* Cart Items List */}
          {cart.length === 0 ? (
            <div className="py-12 text-center">
              <ShoppingCart className="mx-auto h-10 w-10 text-slate-300 dark:text-slate-600" />
              <p className="mt-2 text-xs font-semibold text-slate-600 dark:text-slate-400">
                Cart is empty
              </p>
              <p className="text-[11px] text-slate-400">
                Tap items on the left to start building a sales receipt.
              </p>
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 space-y-1">
              {cart.map((item) => (
                <div key={item.productId} className="flex items-center justify-between py-2 text-xs">
                  <div className="min-w-0 flex-1 pr-2">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {item.name}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      {formatCurrency(item.unitPrice)} each
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700">
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.productId, -1)}
                        className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Minus className="h-3 w-3 text-slate-600 dark:text-slate-300" />
                      </button>
                      <span className="w-6 text-center font-bold text-slate-800 dark:text-slate-200">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.productId, 1)}
                        className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Plus className="h-3 w-3 text-slate-600 dark:text-slate-300" />
                      </button>
                    </div>

                    <span className="w-16 text-right font-bold text-slate-900 dark:text-slate-100">
                      {formatCurrency(item.quantity * item.unitPrice)}
                    </span>

                    <button
                      type="button"
                      onClick={() => removeFromCart(item.productId)}
                      className="p-1 text-slate-400 hover:text-slate-900 dark:hover:text-white transition-colors"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Payment Method & Customer Options */}
          <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
            {/* Payment Method Buttons */}
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Payment Method
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5">
                {(["Cash", "POS / Card", "Bank Transfer", "Paystack"] as PaymentMethod[]).map((pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(pm);
                      setIsCreditSale(false);
                    }}
                    className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-semibold transition-all ${
                      !isCreditSale && paymentMethod === pm
                        ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300 font-bold shadow-xs"
                        : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                    }`}
                  >
                    {pm === "Cash" && <Banknote className="h-3.5 w-3.5" />}
                    {pm === "POS / Card" && <CreditCard className="h-3.5 w-3.5" />}
                    {pm === "Bank Transfer" && <Building2 className="h-3.5 w-3.5" />}
                    {pm === "Paystack" && <Smartphone className="h-3.5 w-3.5 text-blue-500" />}
                    <span>{pm === "Paystack" ? "Paystack Live" : pm}</span>
                  </button>
                ))}

                {/* Credit / Debt Toggle */}
                <button
                  type="button"
                  onClick={() => setIsCreditSale(!isCreditSale)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold transition-all ${
                    isCreditSale
                      ? "border-black bg-black text-white dark:border-white dark:bg-white dark:text-black shadow-sm"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  <span>Credit / Debt</span>
                </button>
              </div>
            </div>

            {/* Credit Sale Banner */}
            {isCreditSale && (
              <div className="rounded-xl border border-slate-300 bg-slate-100 p-3 text-xs dark:border-slate-700 dark:bg-slate-800 space-y-2">
                <div className="flex items-center gap-1.5 text-slate-900 dark:text-white font-bold">
                  <AlertCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  <span>Customer Debt Sale (Owo Onigbese)</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  This transaction will automatically be recorded into your <strong>Customer Debtors Book</strong>.
                </p>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-0.5">
                    Expected Due Date
                  </label>
                  <input
                    type="date"
                    min={lagosToday()}
                    value={creditDueDate}
                    onChange={(e) => setCreditDueDate(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white py-1.5 px-3 text-xs focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-white"
                  />
                </div>
              </div>
            )}

            {/* Customer Information */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Customer Name {isCreditSale && <span className="text-emerald-600 dark:text-emerald-400 font-bold">*</span>}
                </label>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="e.g. Alhaji Musa"
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  Customer WhatsApp
                </label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="tel"
                    placeholder="e.g. 0803 123 4567"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-8 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>
            </div>

            {/* VIP Customer Loyalty Status Card */}
            {customerProfile && (
              <div className="rounded-xl border border-purple-200 bg-purple-50/70 p-2.5 dark:border-purple-900/50 dark:bg-purple-950/30 flex items-center justify-between text-xs animate-in fade-in">
                <div>
                  <div className="flex items-center gap-1.5">
                    <span className="rounded-full bg-purple-600 px-2 py-0.5 text-[9px] font-black text-white">
                      VIP {customerProfile.vip_tier}
                    </span>
                    <span className="font-bold text-slate-800 dark:text-slate-200">
                      {customerProfile.visits_count} visits
                    </span>
                  </div>
                  <p className="text-[10px] text-purple-700 dark:text-purple-300 font-semibold mt-0.5">
                    {customerProfile.loyalty_points} Loyalty Pts available
                  </p>
                </div>

                {customerProfile.loyalty_points >= 20 && (
                  <button
                    type="button"
                    onClick={() => {
                      // 1 pt = ₦5 discount, applied to the subtotal
                      const maxDiscount = Math.min(subtotal, customerProfile.loyalty_points * 5);
                      const ptsUsed = Math.ceil(maxDiscount / 5);
                      setDiscount(maxDiscount.toString());
                      setRedeemedPoints(ptsUsed);
                    }}
                    className="rounded-lg bg-purple-600 px-2 py-1 text-[10px] font-bold text-white hover:bg-purple-700 shadow-xs active:scale-95 transition-all shrink-0"
                    title="Redeem points for instant discount"
                  >
                    Redeem Pts
                  </button>
                )}
              </div>
            )}

            {/* Discount */}
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                Discount (Optional)
              </label>
              <input
                type="number"
                placeholder="₦ 0.00"
                value={discount}
                min={0}
                max={subtotal}
                onChange={(e) => { setDiscount(e.target.value); setRedeemedPoints(0); }}
                className="w-full rounded-xl border border-slate-200 bg-white py-1.5 px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Totals Summary */}
          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1.5 text-xs">
            <div className="flex justify-between text-slate-500">
              <span>Subtotal</span>
              <span>{formatCurrency(subtotal)}</span>
            </div>
            {parsedDiscount > 0 && (
              <div className="flex justify-between text-slate-900 dark:text-white font-bold">
                <span>Discount</span>
                <span>-{formatCurrency(parsedDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline pt-1 border-t border-slate-200 dark:border-slate-800">
              <span className="font-extrabold text-sm uppercase text-slate-900 dark:text-slate-100">
                Total Due
              </span>
              <span className="font-black text-xl text-emerald-700 dark:text-emerald-400">
                {formatCurrency(grandTotal)}
              </span>
            </div>
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="rounded-xl border border-slate-300 bg-slate-100 p-2.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              {errorMessage}
            </div>
          )}

          {/* Checkout Button */}
          <button
            type="button"
            onClick={handleCheckout}
            disabled={isPending || cart.length === 0}
            className={`w-full inline-flex items-center justify-center gap-2 rounded-2xl py-3 text-xs font-bold text-white shadow-md active:scale-95 transition-all disabled:opacity-50 disabled:pointer-events-none sm:text-sm ${
              isCreditSale
                ? "bg-slate-900 hover:bg-black text-white dark:bg-white dark:text-black dark:hover:bg-slate-100"
                : "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30"
            }`}
          >
            {isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Processing Sale...</span>
              </>
            ) : (
              <>
                <ReceiptIcon className="h-4 w-4" />
                <span>
                  {isCreditSale ? "Confirm Credit Sale & Issue Receipt" : "Complete Sale & Print Receipt"}
                </span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Mobile Floating Sticky Cart Bar */}
      {mobileTab === "products" && cart.length > 0 && (
        <div className="fixed bottom-20 left-3 right-3 z-40 lg:hidden animate-in slide-in-from-bottom duration-200">
          <button
            type="button"
            onClick={() => setMobileTab("cart")}
            className="w-full flex items-center justify-between rounded-2xl bg-emerald-600 px-4 py-3 text-xs sm:text-sm font-bold text-white shadow-xl shadow-emerald-950/40 border border-emerald-500/30 active:scale-98 transition-all"
          >
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/25 text-xs font-extrabold">
                {cart.reduce((sum, i) => sum + i.quantity, 0)}
              </span>
              <span>View Cart &amp; Checkout</span>
            </div>
            <span className="text-sm font-black">{formatCurrency(grandTotal)} →</span>
          </button>
        </div>
      )}

      {/* Printable Thermal Receipt & WhatsApp Modal */}
      <ReceiptModal
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
        receipt={checkoutReceipt}
      />

      {/* Supermarket Barcode & QR Code Camera Scanner Modal */}
      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={handleBarcodeScanned}
        title="Supermarket Barcode / QR Scanner"
        subtitle="Align product barcode or shelf QR code in the viewfinder"
      />

      {/* Start Shift / Open Cash Drawer Modal */}
      <StartShiftModal
        isOpen={isStartShiftOpen}
        onClose={() => setIsStartShiftOpen(false)}
        onShiftStarted={(newShift) => setActiveShift(newShift)}
      />

      {/* Mid-day Cash Payout / Drop Modal */}
      {activeShift && (
        <CashDropModal
          isOpen={isCashDropOpen}
          onClose={() => setIsCashDropOpen(false)}
          shiftId={activeShift.id}
          onDropRecorded={(drop) => {
            setActiveShift((prev) =>
              prev
                ? {
                    ...prev,
                    cash_drops: prev.cash_drops + drop.amount,
                    expected_cash: prev.expected_cash - drop.amount,
                  }
                : null
            );
          }}
        />
      )}

      {/* Close Shift & Drawer Balancing Modal */}
      {activeShift && (
        <CloseShiftModal
          isOpen={isCloseShiftOpen}
          onClose={() => setIsCloseShiftOpen(false)}
          shiftId={activeShift.id}
          onShiftClosed={(closedShift, shiftSummary) => {
            setActiveShift(null);
            setLastClosedShift(closedShift);
            setClosedShiftSummary(shiftSummary);
            setIsZReportOpen(true);
          }}
        />
      )}

      {/* End-of-Day Register Z-Report Audit Slip Modal */}
      <ShiftZReportModal
        isOpen={isZReportOpen}
        onClose={() => setIsZReportOpen(false)}
        shift={lastClosedShift}
        summary={closedShiftSummary}
      />

      {/* Paystack Live POS Customer Checkout Modal */}
      <PaystackPOSModal
        isOpen={isPaystackModalOpen}
        onClose={() => setIsPaystackModalOpen(false)}
        reference={paystackRef}
        authorizationUrl={paystackAuthUrl}
        amount={grandTotal}
        input={{
          items: cart,
          amount: grandTotal,
          customerName: customerName.trim() || undefined,
          customerPhone: customerPhone.trim() || undefined,
          discount: parsedDiscount,
        }}
        onSuccess={(receipt) => {
          setCheckoutReceipt(receipt);
          setIsReceiptOpen(true);
          setSuccessNotice("Sale recorded!");
          clearCart();
          getProducts().then((p) => {
            setProducts(p);
            cacheProductsLocally(p);
          });
          setTimeout(() => setSuccessNotice(""), 3000);
        }}
      />
    </div>
  );
}
