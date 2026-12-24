"use client";

import React, { useState, useEffect, useTransition } from "react";
import { 
  Package, 
  Plus, 
  Search, 
  ArrowUpDown, 
  CheckCircle2, 
  AlertTriangle,
  Edit2,
  Trash2,
  PlusCircle,
  MinusCircle,
  Loader2,
  Receipt,
  Wrench,
  Barcode as BarcodeIcon,
  Sparkles,
  Printer,
  CheckSquare,
  Camera,
  CalendarClock
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import type { Product, Supplier } from "@/types/database";
import type { ReceiptData, ReceiptContext } from "@/types/receipt";
import { getProducts, getProductsResult, adjustStock, deleteProduct } from "@/app/actions/products";
import { checkoutPOS } from "@/app/actions/pos";
import { lagosToday, addDaysToDateString } from "@/lib/lagos-date";
import { getSuppliers } from "@/app/actions/suppliers";
import { getReceiptContext } from "@/app/actions/settings";
import { ProductModal } from "@/components/inventory/ProductModal";
import { ReceiptModal } from "@/components/receipt/ReceiptModal";
import { BarcodeScannerModal } from "@/components/scanner/BarcodeScannerModal";
import { SmartReorderModal } from "@/components/inventory/SmartReorderModal";
import { BarcodePrintModal } from "@/components/inventory/BarcodePrintModal";
import { InvoiceOCRModal } from "@/components/inventory/InvoiceOCRModal";

export default function InventoryPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedType, setSelectedType] = useState<"all" | "goods" | "services">("all");
  const [sortBy, setSortBy] = useState<"name" | "quantity" | "margin" | "price">("name");
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("asc");
  const [isScannerOpen, setIsScannerOpen] = useState(false);

  // Modal State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [isReorderOpen, setIsReorderOpen] = useState(false);
  const [isInvoiceOCROpen, setIsInvoiceOCROpen] = useState(false);
  const [showExpiringOnly, setShowExpiringOnly] = useState(false);
  const [showLowStockOnly, setShowLowStockOnly] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);

  // Receipt Modal State
  const [receiptContext, setReceiptContext] = useState<ReceiptContext | null>(null);
  const [selectedReceipt, setSelectedReceipt] = useState<ReceiptData | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);

  // Barcode & QR Label Printing State
  const [isBarcodePrintOpen, setIsBarcodePrintOpen] = useState(false);
  const [selectedForPrint, setSelectedForPrint] = useState<Product[]>([]);
  const [batchSelectedIds, setBatchSelectedIds] = useState<Set<string>>(new Set());

  const [, startTransition] = useTransition();

  // Load products & receipt context on mount
  useEffect(() => {
    let mounted = true;

    // Check query params for tab switching (e.g. ?type=services from drawer)
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const typeParam = params.get("type");
      if (typeParam === "services" || typeParam === "goods" || typeParam === "all") {
        setSelectedType(typeParam);
      }
      if (params.get("print") === "1") {
        setIsBarcodePrintOpen(true);
      }
    }

    getReceiptContext().then((ctx) => {
      if (mounted) setReceiptContext(ctx);
    });
    getSuppliers().then((sups) => {
      if (mounted) setSuppliers(sups);
    });
    getProductsResult()
      .then((res) => {
        if (!mounted) return;
        setIsOwner(res.isOwner);
        if (res.success) setProducts(res.data);
        else setLoadError(res.error || "Could not load inventory.");
        setLoading(false);
      })
      .catch(() => {
        if (mounted) {
          setLoadError("Could not load inventory. Check your connection and try again.");
          setLoading(false);
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const handleQuickSellAndReceipt = (product: Product) => {
    setActionError("");
    if (!product.is_service && product.expiry_date && product.expiry_date < lagosToday()) {
      setActionError(`"${product.name}" expired on ${product.expiry_date} and cannot be sold.`);
      return;
    }
    if (!product.is_service && product.quantity <= 0) {
      setActionError(`Cannot sell "${product.name}" — product is out of stock.`);
      return;
    }
    const input = prompt(
      product.is_service
        ? `Enter count/sessions of "${product.name}" to bill:`
        : `Enter quantity of "${product.name}" to sell:`,
      "1"
    );
    if (!input) return;
    const qty = Number(input);
    if (!Number.isInteger(qty) || qty <= 0) {
      setActionError("Please enter a valid whole-number quantity.");
      return;
    }
    if (!product.is_service && qty > product.quantity) {
      setActionError(`Only ${product.quantity} in stock for "${product.name}". Sell at most that quantity, or restock first.`);
      return;
    }
    // Record through POS so stock, ledger and the stored receipt agree.
    // The receipt is shown only after the server confirms the sale.
    startTransition(async () => {
      const res = await checkoutPOS({
        items: [{ productId: product.id, name: product.name, quantity: qty, unitPrice: product.unit_price }],
        paymentMethod: "Cash",
      });
      if (res.success && res.receipt) {
        setSelectedReceipt(res.receipt);
        setIsReceiptOpen(true);
        if (!product.is_service) {
          setProducts((prev) =>
            prev.map((p) => (p.id === product.id ? { ...p, quantity: Math.max(0, p.quantity - qty) } : p))
          );
        }
      } else {
        setActionError(res.error || "Sale was not recorded. Please try again.");
      }
    });
  };

  const handleOpenAdd = () => {
    setEditingProduct(null);
    setIsModalOpen(true);
  };

  const handleOpenEdit = (p: Product) => {
    setEditingProduct(p);
    setIsModalOpen(true);
  };

  const handleProductSaved = (savedProduct: Product) => {
    setProducts((prev) => {
      const idx = prev.findIndex((p) => p.id === savedProduct.id);
      if (idx >= 0) {
        const copy = [...prev];
        copy[idx] = savedProduct;
        return copy;
      }
      return [savedProduct, ...prev];
    });
  };

  const handleQuickAdjust = (product: Product, delta: number) => {
    setActionError("");
    startTransition(async () => {
      const res = await adjustStock(product.id, delta);
      if (res.success && res.data) {
        setProducts((prev) => prev.map((p) => (p.id === product.id ? res.data! : p)));
      } else {
        setActionError(res.error || "Stock was not changed.");
      }
    });
  };

  const handleDelete = (productId: string, productName: string) => {
    if (!confirm(`Are you sure you want to remove "${productName}" from your inventory?`)) {
      return;
    }
    setActionError("");
    startTransition(async () => {
      const res = await deleteProduct(productId);
      if (res.success) {
        setProducts((prev) => prev.filter((p) => p.id !== productId));
      } else {
        setActionError(res.error || "Product was not deleted.");
      }
    });
  };

  // Derive categories list for filter
  const categories = Array.from(
    new Set(products.map((p) => p.category).filter(Boolean))
  ) as string[];

  // Low Stock & Expiry Date Radar
  const lowStockProducts = products.filter(
    (p) => !p.is_service && p.quantity <= (p.reorder_threshold ?? 5)
  );
  const thirtyDaysFromNowStr = addDaysToDateString(lagosToday(), 30);
  const expiringProducts = products.filter(
    (p) => !p.is_service && p.expiry_date && p.expiry_date <= thirtyDaysFromNowStr
  );

  // Filter & Sort
  const filtered = products
    .filter((p) => {
      const term = searchTerm.toLowerCase();
      const matchesSearch =
        p.name.toLowerCase().includes(term) ||
        (p.category && p.category.toLowerCase().includes(term)) ||
        (p.barcode && p.barcode.toLowerCase().includes(term));
      const matchesCategory =
        selectedCategory === "all" || p.category === selectedCategory;
      const matchesType =
        selectedType === "all" ||
        (selectedType === "services" ? Boolean(p.is_service) : !p.is_service);
      const matchesExpiry =
        !showExpiringOnly ||
        (!p.is_service && Boolean(p.expiry_date) && p.expiry_date! <= thirtyDaysFromNowStr);
      const matchesLowStock =
        !showLowStockOnly ||
        (!p.is_service && p.quantity <= (p.reorder_threshold ?? 5));
      return matchesSearch && matchesCategory && matchesType && matchesExpiry && matchesLowStock;
    })
    .sort((a, b) => {
      let comp = 0;
      if (sortBy === "name") {
        comp = a.name.localeCompare(b.name);
      } else if (sortBy === "quantity") {
        comp = a.quantity - b.quantity;
      } else if (sortBy === "price") {
        comp = a.unit_price - b.unit_price;
      } else if (sortBy === "margin") {
        const marginA = a.unit_price - a.unit_cost;
        const marginB = b.unit_price - b.unit_cost;
        comp = marginA - marginB;
      }
      return sortOrder === "asc" ? comp : -comp;
    });

  const toggleSort = (field: "name" | "quantity" | "margin" | "price") => {
    if (sortBy === field) {
      setSortOrder((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortOrder("asc");
    }
  };

  const handleToggleSelectProduct = (productId: string) => {
    setBatchSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  };

  const handleToggleSelectAll = () => {
    if (batchSelectedIds.size === filtered.length && filtered.length > 0) {
      setBatchSelectedIds(new Set());
    } else {
      setBatchSelectedIds(new Set(filtered.map((p) => p.id)));
    }
  };

  const handleOpenPrintModal = (itemsToPrint?: Product[]) => {
    if (itemsToPrint && itemsToPrint.length > 0) {
      setSelectedForPrint(itemsToPrint);
    } else if (batchSelectedIds.size > 0) {
      const selected = products.filter((p) => batchSelectedIds.has(p.id));
      setSelectedForPrint(selected.length > 0 ? selected : filtered);
    } else {
      setSelectedForPrint(filtered);
    }
    setIsBarcodePrintOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 sm:text-2xl">
            Stock &amp; Services Catalog
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 sm:text-sm">
            Manage physical products, billable services, labour rates, and selling prices.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
          <button
            type="button"
            onClick={() => handleOpenPrintModal()}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-800 shadow-2xs hover:bg-slate-50 active:scale-95 transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            title="Generate and print barcode/QR stickers for shelf tags & products"
          >
            <BarcodeIcon className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Print Labels {batchSelectedIds.size > 0 ? `(${batchSelectedIds.size})` : ""}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsInvoiceOCROpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-700 shadow-xs hover:bg-emerald-100 active:scale-95 transition-all dark:border-emerald-900/50 dark:bg-emerald-950/40 dark:text-emerald-300"
            title="Snap or upload a supplier invoice to auto-import stock"
          >
            <Camera className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <span>Snap Invoice (AI)</span>
          </button>

          <button
            type="button"
            onClick={() => setIsReorderOpen(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-purple-200 bg-purple-50 px-3.5 py-2.5 text-xs font-bold text-purple-700 shadow-xs hover:bg-purple-100 active:scale-95 transition-all dark:border-purple-900/50 dark:bg-purple-950/40 dark:text-purple-300"
          >
            <Sparkles className="h-4 w-4 text-purple-600 dark:text-purple-400" />
            <span>Smart Reorder</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-emerald-700 active:scale-95 transition-all"
          >
            <Plus className="h-4 w-4" />
            <span>Add Item / Service</span>
          </button>
        </div>
      </div>

      {(loadError || actionError) && (
        <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs font-semibold text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          {loadError || actionError}
        </div>
      )}
      {!loading && !isOwner && !loadError && (
        <div className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
          You are signed in as staff: you can view stock and sell, but only the store owner can add or edit products, change prices or adjust stock. Cost prices are hidden.
        </div>
      )}

      {/* Batch Selection Action Bar */}
      {batchSelectedIds.size > 0 && (
        <div className="flex items-center justify-between rounded-xl bg-slate-900 text-white px-4 py-2.5 shadow-lg dark:bg-slate-800 animate-in fade-in slide-in-from-top-2 duration-200">
          <div className="flex items-center gap-2 text-xs font-bold">
            <CheckSquare className="h-4 w-4 text-emerald-400" />
            <span>
              {batchSelectedIds.size}{" "}
              {batchSelectedIds.size === 1 ? "product" : "products"} selected for barcode printing
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleOpenPrintModal()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 shadow-xs transition-colors"
            >
              <Printer className="h-3.5 w-3.5" />
              <span>Print Stickers</span>
            </button>
            <button
              type="button"
              onClick={() => setBatchSelectedIds(new Set())}
              className="text-xs text-slate-400 hover:text-white px-2 py-1"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Low Stock Alert Banner */}
      {lowStockProducts.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-200">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 text-red-600 dark:text-red-400 shrink-0" />
            <span>
              <strong>Low Stock Alert:</strong> {lowStockProducts.length}{" "}
              {lowStockProducts.length === 1 ? "item is" : "items are"} at or below its low stock alert level.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowLowStockOnly((v) => !v)}
            className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors shrink-0 ${
              showLowStockOnly
                ? "bg-red-700 text-white"
                : "bg-white text-red-800 border border-red-300 hover:bg-red-100 dark:bg-slate-900 dark:text-red-300 dark:border-red-800"
            }`}
          >
            {showLowStockOnly ? "Show All Items" : "Filter Low Stock"}
          </button>
        </div>
      )}

      {/* Expiry Date Radar Banner */}
      {expiringProducts.length > 0 && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/30 dark:text-amber-200">
          <div className="flex items-center gap-2.5">
            <CalendarClock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>
              <strong>Expiry Date Radar:</strong> {expiringProducts.length}{" "}
              {expiringProducts.length === 1 ? "product is" : "products are"} expired or expiring within 30 days.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setShowExpiringOnly((v) => !v)}
            className={`rounded-lg px-3 py-1.5 text-[11px] font-bold transition-colors shrink-0 ${
              showExpiringOnly
                ? "bg-amber-700 text-white"
                : "bg-white text-amber-800 border border-amber-300 hover:bg-amber-100 dark:bg-slate-900 dark:text-amber-300 dark:border-amber-800"
            }`}
          >
            {showExpiringOnly ? "Show All Items" : "Filter Expiring Items"}
          </button>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search by name, category, or barcode..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-4 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-100 sm:text-sm"
          />
        </div>

        <div className="flex items-center gap-2">
          {/* Scan Barcode to Filter */}
          <button
            type="button"
            onClick={() => setIsScannerOpen(true)}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 shadow-sm transition-all shrink-0"
            title="Scan physical product barcode to find in catalog"
          >
            <BarcodeIcon className="h-4 w-4" />
            <span className="hidden sm:inline">Scan to Find</span>
          </button>

          {/* Type Filter */}
          <div className="relative">
            <select
              value={selectedType}
              onChange={(e) => setSelectedType(e.target.value as "all" | "goods" | "services")}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              <option value="all">All Types</option>
              <option value="goods">📦 Physical Goods</option>
              <option value="services">⚡ Services &amp; Labour</option>
            </select>
          </div>

          {/* Category Filter */}
          <div className="relative">
            <select
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            >
              <option value="all">All Categories ({products.length})</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          {/* Sort Selector */}
          <button
            type="button"
            onClick={() => toggleSort("quantity")}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
            title="Sort by Stock Quantity"
          >
            <ArrowUpDown className="h-4 w-4" />
            <span className="hidden sm:inline">Sort Stock</span>
          </button>
        </div>
      </div>

      {/* Products Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="flex h-48 items-center justify-center gap-2 text-xs text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
            <span>Loading inventory catalog...</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <Package className="h-12 w-12 text-slate-300 dark:text-slate-600" />
            <h3 className="mt-3 text-sm font-bold text-slate-800 dark:text-slate-200">
              No products found
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              {searchTerm || selectedCategory !== "all"
                ? "Try adjusting your search or category filter."
                : "Your inventory is currently empty. Add your first product!"}
            </p>
            <button
              onClick={handleOpenAdd}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white shadow hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" />
              <span>Add First Product</span>
            </button>
          </div>
        ) : (
          <>
            {/* Mobile Card View (phones & small tablets) */}
            <div className="divide-y divide-slate-100 dark:divide-slate-800 md:hidden">
              {filtered.map((item) => {
                const isLow = item.quantity <= (item.reorder_threshold ?? 5);
                const margin = item.unit_price - item.unit_cost;
                const marginPercent = item.unit_price > 0 ? Math.round((margin / item.unit_price) * 100) : 0;
                const isSelected = batchSelectedIds.has(item.id);

                return (
                  <div key={`mob-${item.id}`} className={`p-3.5 space-y-2.5 transition-colors ${isSelected ? "bg-emerald-50/50 dark:bg-emerald-950/20" : "hover:bg-slate-50/50 dark:hover:bg-slate-800/30"}`}>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectProduct(item.id)}
                          className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer shrink-0 mt-0.5"
                          title="Select item for label printing"
                        />
                        {item.is_service ? (
                          <Wrench className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <Package className="h-4 w-4 text-slate-400 shrink-0 mt-0.5" />
                        )}
                        <div className="min-w-0">
                          <h4 className="font-bold text-slate-900 dark:text-slate-100 text-xs sm:text-sm truncate">
                            {item.name}
                          </h4>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            <span className="text-[10px] text-slate-400">
                              {item.category || "Uncategorized"}
                            </span>
                            {item.is_service && (
                              <span className="rounded bg-emerald-100 text-emerald-800 text-[9px] font-bold px-1.5 py-0.2 dark:bg-emerald-950 dark:text-emerald-300">
                                Service
                              </span>
                            )}
                            {item.barcode && (
                              <span className="inline-flex items-center gap-1 rounded bg-slate-100 dark:bg-slate-800 px-1.5 py-0.2 text-[9px] font-mono text-slate-500 dark:text-slate-400">
                                <BarcodeIcon className="h-2.5 w-2.5" />
                                <span>{item.barcode}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Selling Price */}
                      <div className="text-right shrink-0">
                        <span className="font-black text-xs sm:text-sm text-emerald-700 dark:text-emerald-400">
                          {formatCurrency(item.unit_price)}
                        </span>
                        {item.cost_visible && (
                          <p className="text-[10px] text-slate-400">
                            Cost: {item.cost_visible ? formatCurrency(item.unit_cost) : "—"}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Stock level & Quick Adjustments */}
                    <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800/60 text-xs">
                      <div className="flex items-center gap-2">
                        {item.is_service ? (
                          <span className="text-[11px] text-slate-400 italic">Billable service</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleQuickAdjust(item, -1)}
                              disabled={item.quantity <= 0}
                              title="Decrease 1"
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                            >
                              <MinusCircle className="h-4 w-4" />
                            </button>
                            <span
                              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                                isLow
                                    ? "bg-black text-white dark:bg-white dark:text-black"
                                  : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                              }`}
                            >
                              {isLow ? (
                                <AlertTriangle className="h-3 w-3" />
                              ) : (
                                <CheckCircle2 className="h-3 w-3" />
                              )}
                              {item.quantity} in stock
                            </span>
                            <button
                              type="button"
                              onClick={() => handleQuickAdjust(item, 1)}
                              title="Quick Restock +1"
                              className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800"
                            >
                              <PlusCircle className="h-4 w-4" />
                            </button>
                          </div>
                        )}
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleQuickSellAndReceipt(item)}
                          disabled={!item.is_service && item.quantity <= 0}
                          title={item.is_service ? "Bill Service & Issue Receipt" : "Sell & Issue Receipt"}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-40 shadow-xs transition-colors"
                        >
                          <Receipt className="h-3 w-3" />
                          <span>{item.is_service ? "Bill" : "Sell"}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenPrintModal([item])}
                          title="Print Barcode Stickers"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800"
                        >
                          <BarcodeIcon className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(item)}
                          title="Edit"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(item.id, item.name)}
                          title="Delete"
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table View */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-slate-100 bg-slate-50/75 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
                  <tr>
                    <th className="px-3 py-3 w-8 text-center">
                      <input
                        type="checkbox"
                        checked={filtered.length > 0 && batchSelectedIds.size === filtered.length}
                        onChange={handleToggleSelectAll}
                        className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                        title="Select / deselect all items"
                      />
                    </th>
                    <th 
                      onClick={() => toggleSort("name")}
                      className="cursor-pointer px-4 py-3 hover:text-emerald-600"
                    >
                      Product Name {sortBy === "name" && (sortOrder === "asc" ? "▲" : "▼")}
                    </th>
                    <th className="px-4 py-3">Category</th>
                    <th 
                      onClick={() => toggleSort("quantity")}
                      className="cursor-pointer px-4 py-3 text-center hover:text-emerald-600"
                    >
                      In Stock {sortBy === "quantity" && (sortOrder === "asc" ? "▲" : "▼")}
                    </th>
                    <th className="px-4 py-3 text-right">Cost Price</th>
                    <th 
                      onClick={() => toggleSort("price")}
                      className="cursor-pointer px-4 py-3 text-right hover:text-emerald-600"
                    >
                      Selling Price {sortBy === "price" && (sortOrder === "asc" ? "▲" : "▼")}
                    </th>
                    <th 
                      onClick={() => toggleSort("margin")}
                      className="cursor-pointer px-4 py-3 text-right hover:text-emerald-600"
                    >
                      Est. Margin {sortBy === "margin" && (sortOrder === "asc" ? "▲" : "▼")}
                    </th>
                    <th className="px-4 py-3 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filtered.map((item) => {
                    const isLow = item.quantity <= (item.reorder_threshold ?? 5);
                    const margin = item.unit_price - item.unit_cost;
                    const marginPercent = item.unit_price > 0 ? Math.round((margin / item.unit_price) * 100) : 0;
                    const isSelected = batchSelectedIds.has(item.id);

                    return (
                      <tr key={item.id} className={`transition-colors ${isSelected ? "bg-emerald-50/40 dark:bg-emerald-950/20" : "hover:bg-slate-50/50 dark:hover:bg-slate-800/30"}`}>
                        <td className="px-3 py-3 text-center">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleSelectProduct(item.id)}
                            className="rounded text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100">
                          <div className="flex items-center gap-2">
                            {item.is_service ? (
                              <Wrench className="h-4 w-4 text-emerald-600 shrink-0" />
                            ) : (
                              <Package className="h-4 w-4 text-slate-400 shrink-0" />
                            )}
                            <div className="flex flex-col">
                              <div className="flex items-center gap-2">
                                <span>{item.name}</span>
                                {item.is_service && (
                                  <span className="rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold px-1.5 py-0.5 dark:bg-emerald-950 dark:text-emerald-300">
                                    Service
                                  </span>
                                )}
                              </div>
                              {item.barcode && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-400 mt-0.5">
                                  <BarcodeIcon className="h-3 w-3" />
                                  <span>{item.barcode}</span>
                                </span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-slate-500 dark:text-slate-400">
                          {item.category || "Uncategorized"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          {item.is_service ? (
                            <span className="text-xs font-medium text-slate-400 dark:text-slate-500">
                              —
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleQuickAdjust(item, -1)}
                                disabled={item.quantity <= 0}
                                title="Decrease 1"
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800"
                              >
                                <MinusCircle className="h-3.5 w-3.5" />
                              </button>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${
                                  isLow
                                    ? "bg-black text-white dark:bg-white dark:text-black"
                                    : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                                }`}
                              >
                                {isLow ? (
                                  <AlertTriangle className="h-3 w-3" />
                                ) : (
                                  <CheckCircle2 className="h-3 w-3" />
                                )}
                                {item.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => handleQuickAdjust(item, 1)}
                                title="Quick Restock +1"
                                className="rounded p-0.5 text-slate-400 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800"
                              >
                                <PlusCircle className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-600 dark:text-slate-300">
                          {item.cost_visible ? formatCurrency(item.unit_cost) : "—"}
                        </td>
                        <td className="px-4 py-3 text-right font-bold text-slate-900 dark:text-slate-100">
                          {formatCurrency(item.unit_price)}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                          {item.cost_visible ? `+${formatCurrency(margin)} (${marginPercent}%)` : "—"}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleQuickSellAndReceipt(item)}
                              disabled={!item.is_service && item.quantity <= 0}
                              title={item.is_service ? "Bill Service & Issue Receipt" : "Sell & Issue Receipt"}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2 py-1 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-400 dark:hover:bg-emerald-950 disabled:opacity-40 transition-colors"
                            >
                              <Receipt className="h-3 w-3" />
                              <span>{item.is_service ? "Bill" : "Sell"}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenPrintModal([item])}
                              title="Print Barcode / QR Label"
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-emerald-600 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
                            >
                              <BarcodeIcon className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenEdit(item)}
                              title="Edit Product"
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(item.id, item.name)}
                              title="Delete Product"
                              className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Add / Edit Product Modal */}
      <ProductModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        product={editingProduct}
        onSaved={handleProductSaved}
      />

      {/* Quick Sell Thermal Receipt & WhatsApp Share Modal */}
      <ReceiptModal
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
        receipt={selectedReceipt}
      />

      {/* Barcode & QR Code Scanner to Find Products */}
      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={(code) => {
          setSearchTerm(code);
          setIsScannerOpen(false);
        }}
        title="Scan Barcode to Find Item"
        subtitle="Align product packaging barcode to look up in catalog"
      />

      {/* Smart Reorder & WhatsApp Sheet Modal */}
      <SmartReorderModal
        isOpen={isReorderOpen}
        onClose={() => setIsReorderOpen(false)}
        products={products}
        suppliers={suppliers}
        storeName={receiptContext?.storeName}
        storeAddress={receiptContext?.address}
      />

      {/* Barcode & QR Label Printing Modal */}
      <BarcodePrintModal
        isOpen={isBarcodePrintOpen}
        onClose={() => setIsBarcodePrintOpen(false)}
        selectedProducts={selectedForPrint}
        allProducts={products}
        storeName={receiptContext?.storeName}
        currency={receiptContext?.currency || "NGN"}
        onProductUpdated={(updated) => handleProductSaved(updated)}
      />

      {/* AI Supplier Invoice OCR Modal */}
      <InvoiceOCRModal
        isOpen={isInvoiceOCROpen}
        onClose={() => setIsInvoiceOCROpen(false)}
        onImported={() => {
          getProducts().then((data) => {
            setProducts(Array.isArray(data) ? data : []);
          });
        }}
      />
    </div>
  );
}
