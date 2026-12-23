"use client";

import React, { useState } from "react";
import {
  X,
  Sparkles,
  MessageCircle,
  Copy,
  Check,
  Package,
  Building2,
  AlertTriangle,
  SlidersHorizontal,
} from "lucide-react";
import type { Product, Supplier } from "@/types/database";
import { getProductSalesVelocity, type ProductVelocity } from "@/app/actions/products";
import { formatCurrency } from "@/lib/utils";

interface ReorderItemState {
  productId: string;
  name: string;
  currentStock: number;
  reorderQty: number;
  daysUntilRunout?: number | null;
  selected: boolean;
}

interface SmartReorderModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  suppliers: Supplier[];
  storeName?: string;
  storeAddress?: string;
  onConvertToRestock?: (selectedItems: { productId: string; productName: string; quantity: number; unitCost: number }[], supplierId?: string) => void;
}

export function SmartReorderModal({
  isOpen,
  onClose,
  products,
  suppliers,
  storeName = "Store",
  storeAddress = "",
  onConvertToRestock,
}: SmartReorderModalProps) {
  const [threshold, setThreshold] = useState<number>(5);
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>("");
  const [copied, setCopied] = useState(false);

  // Filter low-stock products based on threshold + 30-day velocity runout prediction
  const [reorderItems, setReorderItems] = useState<ReorderItemState[]>([]);
  const [velocityMap, setVelocityMap] = useState<Record<string, ProductVelocity>>({});

  React.useEffect(() => {
    if (isOpen) {
      getProductSalesVelocity().then(setVelocityMap).catch(() => {});
    }
  }, [isOpen]);

  // Update reorder items whenever products, threshold, or velocity changes
  React.useEffect(() => {
    const lowStock = products
      .filter((p) => {
        if (p.is_service) return false;
        const vel = velocityMap[p.name.trim().toLowerCase()];
        const daysLeft = vel && vel.dailyVelocity > 0 ? p.quantity / vel.dailyVelocity : null;
        return p.quantity <= Math.max(threshold, p.reorder_threshold ?? 5) || (daysLeft !== null && daysLeft <= 7);
      })
      .map((p) => {
        const vel = velocityMap[p.name.trim().toLowerCase()];
        const daysLeft =
          vel && vel.dailyVelocity > 0 ? Math.max(0, Math.round(p.quantity / vel.dailyVelocity)) : null;
        // Recommend enough for 14 days of velocity or threshold * 3 (minimum 5)
        const velocityNeed = vel ? Math.ceil(vel.dailyVelocity * 14) - p.quantity : 0;
        const recommended = Math.max(5, threshold * 3 - p.quantity, velocityNeed);
        return {
          productId: p.id,
          name: p.name,
          currentStock: p.quantity,
          reorderQty: recommended,
          daysUntilRunout: daysLeft,
          selected: true,
        };
      });
    setReorderItems(lowStock);
  }, [products, threshold, isOpen, velocityMap]);

  if (!isOpen) return null;

  const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId);

  const selectedList = reorderItems.filter((i) => i.selected);

  // Generate WhatsApp Message
  const generateWhatsAppMessage = () => {
    const today = new Date().toLocaleDateString("en-NG", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });

    const supplierGreeting = selectedSupplier
      ? `Dear ${selectedSupplier.company_name || selectedSupplier.name},`
      : "Dear Supplier,";

    const itemsText = selectedList
      .map(
        (item, index) =>
          `${index + 1}. *${item.name}* - Order: *${item.reorderQty} units* (Current Stock: ${item.currentStock})`
      )
      .join("\n");

    const addressText = storeAddress ? `\n📍 Delivery Address: ${storeAddress}` : "";

    return `📦 *RESTOCK PURCHASE ORDER*\n*${storeName}*\n📅 Date: ${today}\n\n${supplierGreeting}\nKindly supply the following replenishment items:\n\n${itemsText}\n${addressText}\n\nKindly confirm availability and dispatch schedule. Thank you!`;
  };

  const messageText = generateWhatsAppMessage();

  const handleCopy = () => {
    navigator.clipboard.writeText(messageText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const handleSendWhatsApp = () => {
    const phone = selectedSupplier?.phone
      ? selectedSupplier.phone.replace(/[^0-9]/g, "")
      : "";
    const url = phone
      ? `https://wa.me/${phone}?text=${encodeURIComponent(messageText)}`
      : `https://wa.me/?text=${encodeURIComponent(messageText)}`;
    window.open(url, "_blank");
  };

  const handleConvert = () => {
    if (!onConvertToRestock) return;
    const items = selectedList.map((item) => {
      const prod = products.find((p) => p.id === item.productId);
      return {
        productId: item.productId,
        productName: item.name,
        quantity: item.reorderQty,
        unitCost: prod?.unit_cost || 0,
      };
    });
    onConvertToRestock(items, selectedSupplierId || undefined);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-purple-50 text-purple-600 dark:bg-purple-950/60 dark:text-purple-400">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <span>Smart Reorder Engine</span>
                <span className="rounded-full bg-purple-100 px-2 py-0.5 text-[10px] font-bold text-purple-700 dark:bg-purple-950 dark:text-purple-300">
                  AI Reorder
                </span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Detect low-stock goods &amp; generate formatted WhatsApp purchase sheets
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto mt-4 space-y-4 pr-1">
          {/* Controls: Threshold & Supplier */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 p-3 rounded-xl dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Low Stock Threshold
              </label>
              <div className="mt-1 flex items-center gap-2">
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={threshold}
                  onChange={(e) => setThreshold(Math.max(1, parseInt(e.target.value) || 1))}
                  className="w-20 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  units or fewer
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Target Supplier (Optional)
              </label>
              <select
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">-- Generic Order Sheet --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.company_name || s.name} {s.phone ? `(${s.phone})` : ""}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Low Stock Items List */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Items Needing Restock ({reorderItems.length})
              </span>
              <button
                type="button"
                onClick={() => {
                  const allSelected = reorderItems.every((i) => i.selected);
                  setReorderItems((prev) =>
                    prev.map((i) => ({ ...i, selected: !allSelected }))
                  );
                }}
                className="text-[11px] font-semibold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
              >
                {reorderItems.every((i) => i.selected) ? "Deselect All" : "Select All"}
              </button>
            </div>

            {reorderItems.length === 0 ? (
              <div className="rounded-xl border border-dashed border-emerald-300 bg-emerald-50/50 p-6 text-center dark:border-emerald-900/50 dark:bg-emerald-950/20">
                <Check className="mx-auto h-8 w-8 text-emerald-600" />
                <p className="mt-1.5 text-xs font-bold text-emerald-900 dark:text-emerald-300">
                  All inventory healthy!
                </p>
                <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                  No products have stock equal to or less than {threshold} units.
                </p>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                {reorderItems.map((item, index) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-2 p-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setReorderItems((prev) =>
                            prev.map((it, idx) =>
                              idx === index ? { ...it, selected: checked } : it
                            )
                          );
                        }}
                        className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-white truncate">
                          {item.name}
                        </p>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`text-[10px] font-bold ${
                              item.currentStock <= 0
                                ? "text-red-500"
                                : "text-amber-500"
                            }`}
                          >
                            {item.currentStock <= 0 ? "Out of stock" : `${item.currentStock} left`}
                          </span>
                          {item.daysUntilRunout !== null && item.daysUntilRunout !== undefined && (
                            <span className="rounded bg-purple-50 px-1.5 py-0.5 text-[9px] font-bold text-purple-700 dark:bg-purple-950/60 dark:text-purple-300">
                              ~{item.daysUntilRunout}d runout
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="text-[10px] text-slate-400">Order:</span>
                      <input
                        type="number"
                        min="1"
                        value={item.reorderQty}
                        onChange={(e) => {
                          const val = Math.max(1, parseInt(e.target.value) || 1);
                          setReorderItems((prev) =>
                            prev.map((it, idx) =>
                              idx === index ? { ...it, reorderQty: val } : it
                            )
                          );
                        }}
                        className="w-16 rounded-lg border border-slate-200 bg-white px-2 py-1 text-center font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* WhatsApp Message Preview */}
          {selectedList.length > 0 && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                WhatsApp Order Sheet Preview
              </label>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/20 p-3 font-mono text-[11px] text-slate-800 dark:text-emerald-200 whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto">
                {messageText}
              </div>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            Close
          </button>

          <button
            type="button"
            onClick={handleCopy}
            disabled={selectedList.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 disabled:opacity-40"
          >
            {copied ? (
              <>
                <Check className="h-4 w-4 text-emerald-600" />
                <span className="text-emerald-600">Copied!</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4" />
                <span>Copy Order Sheet</span>
              </>
            )}
          </button>

          {onConvertToRestock && (
            <button
              type="button"
              onClick={handleConvert}
              disabled={selectedList.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl bg-purple-600 px-3.5 py-2.5 text-xs font-bold text-white shadow-sm hover:bg-purple-700 active:scale-95 disabled:opacity-40"
            >
              <Package className="h-4 w-4" />
              <span>Create Restock PO</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleSendWhatsApp}
            disabled={selectedList.length === 0}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 disabled:opacity-40 transition-all"
          >
            <MessageCircle className="h-4 w-4" />
            <span>Send via WhatsApp</span>
          </button>
        </div>
      </div>
    </div>
  );
}
