"use client";

import React, { useState, useEffect, useTransition } from "react";
import { X, Loader2, AlertCircle, Package, Wrench, TrendingUp, Barcode as BarcodeIcon } from "lucide-react";
import type { Product } from "@/types/database";
import { createProduct, updateProduct } from "@/app/actions/products";
import { BarcodeScannerModal } from "@/components/scanner/BarcodeScannerModal";
import { formatCurrency } from "@/lib/utils";

interface ProductModalProps {
  isOpen: boolean;
  onClose: () => void;
  product?: Product | null;
  onSaved: (product: Product) => void;
}

const PHYSICAL_PRESETS = [
  "Dairy & Provisions",
  "Grains & Flours",
  "Beverages",
  "Noodles & Pasta",
  "Cooking Oil & Spices",
  "Toiletries & Soaps",
  "Boutique & Fashion",
  "Baby Essentials",
  "Other",
];

const SERVICE_PRESETS = [
  "Hair & Grooming",
  "Tailoring & Alterations",
  "Laundry & Dry Cleaning",
  "Repairs & Maintenance",
  "Catering & Food Service",
  "Consulting & Professional Labour",
  "Cleaning & Domestic Services",
  "Beauty & Spa",
  "Other",
];

export function ProductModal({
  isOpen,
  onClose,
  product,
  onSaved,
}: ProductModalProps) {
  const isEditing = Boolean(product);

  const [isService, setIsService] = useState(false);
  const [name, setName] = useState("");
  const [category, setCategory] = useState("Dairy & Provisions");
  const [customCategory, setCustomCategory] = useState("");
  const [quantity, setQuantity] = useState("0");
  const [unitCost, setUnitCost] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const [barcode, setBarcode] = useState("");
  const [expiryDate, setExpiryDate] = useState("");
  const [reorderThreshold, setReorderThreshold] = useState("5");
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  const presets = isService ? SERVICE_PRESETS : PHYSICAL_PRESETS;

  useEffect(() => {
    if (product) {
      const itemIsService = Boolean(product.is_service);
      setIsService(itemIsService);
      setName(product.name);
      const activePresets = itemIsService ? SERVICE_PRESETS : PHYSICAL_PRESETS;
      if (activePresets.includes(product.category || "")) {
        setCategory(product.category || activePresets[0]);
        setCustomCategory("");
      } else {
        setCategory("Other");
        setCustomCategory(product.category || "");
      }
      setQuantity(String(product.quantity || 0));
      setUnitCost(String(product.unit_cost || 0));
      setUnitPrice(String(product.unit_price || 0));
      setBarcode(product.barcode || "");
      setExpiryDate(product.expiry_date || "");
      setReorderThreshold(String(product.reorder_threshold ?? 5));
    } else {
      setIsService(false);
      setName("");
      setCategory(PHYSICAL_PRESETS[0]);
      setCustomCategory("");
      setQuantity("0");
      setUnitCost("");
      setUnitPrice("");
      setBarcode("");
      setExpiryDate("");
      setReorderThreshold("5");
    }
    setError("");
  }, [product, isOpen]);

  if (!isOpen) return null;

  const cost = parseFloat(unitCost) || 0;
  const price = parseFloat(unitPrice) || 0;
  const margin = price - cost;
  const marginPercent = price > 0 ? Math.round((margin / price) * 100) : 0;

  const handleTypeSwitch = (serviceSelected: boolean) => {
    setIsService(serviceSelected);
    const newPresets = serviceSelected ? SERVICE_PRESETS : PHYSICAL_PRESETS;
    setCategory(newPresets[0]);
    setCustomCategory("");
    if (serviceSelected) {
      setQuantity("0");
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError(isService ? "Service name is required." : "Product name is required.");
      return;
    }

    const finalCategory = category === "Other" && customCategory.trim() 
      ? customCategory.trim() 
      : category;

    const qty = isService ? 0 : parseInt(quantity, 10);
    if (!isService && (isNaN(qty) || qty < 0)) {
      setError("Please enter a valid stock quantity (0 or more).");
      return;
    }

    if (isNaN(cost) || cost < 0) {
      setError("Please enter a valid cost price (or 0).");
      return;
    }

    if (isNaN(price) || price <= 0) {
      setError("Please enter a valid selling/service price.");
      return;
    }

    setError("");

    startTransition(async () => {
      if (isEditing && product) {
        const res = await updateProduct({
          id: product.id,
          name: name.trim(),
          category: finalCategory,
          quantity: qty,
          unitCost: cost,
          unitPrice: price,
          isService,
          barcode: barcode.trim() || undefined,
          expiryDate: expiryDate || undefined,
          reorderThreshold: parseInt(reorderThreshold || "5", 10),
        });

        if (res.success && res.data) {
          onSaved(res.data);
          onClose();
        } else {
          setError(res.error || "Failed to update item.");
        }
      } else {
        const res = await createProduct({
          name: name.trim(),
          category: finalCategory,
          quantity: qty,
          unitCost: cost,
          unitPrice: price,
          isService,
          barcode: barcode.trim() || undefined,
          expiryDate: expiryDate || undefined,
          reorderThreshold: parseInt(reorderThreshold || "5", 10),
        });

        if (res.success && res.data) {
          onSaved(res.data);
          onClose();
        } else {
          setError(res.error || "Failed to create item.");
        }
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
      <div 
        role="dialog"
        aria-modal="true"
        aria-labelledby="product-modal-title"
        className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 animate-in fade-in zoom-in-95 duration-150"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
          <div>
            <h2 id="product-modal-title" className="text-lg font-bold text-slate-900 dark:text-slate-100">
              {isEditing
                ? isService ? "Edit Service Details" : "Edit Product Details"
                : isService ? "Add New Service / Labour" : "Add New Stock Product"}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isService
                ? "Billable labour, salon service, tailoring, repair, or professional fees."
                : "Physical merchandise with cost price, selling price, and inventory tracking."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Item Type Switcher (Physical Goods vs Service) */}
        {!isEditing && (
          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800/60">
            <button
              type="button"
              onClick={() => handleTypeSwitch(false)}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-all ${
                !isService
                  ? "bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Package className="h-4 w-4" />
              <span>Physical Product</span>
            </button>
            <button
              type="button"
              onClick={() => handleTypeSwitch(true)}
              className={`flex items-center justify-center gap-2 rounded-lg py-2 text-xs font-bold transition-all ${
                isService
                  ? "bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-400"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              <Wrench className="h-4 w-4" />
              <span>Service / Labour</span>
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
            <AlertCircle className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
            <span>{error}</span>
          </div>
        )}

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Name */}
          <div>
            <label htmlFor="prod-name" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              {isService ? "Service / Job Name *" : "Product Name *"}
            </label>
            <input
              id="prod-name"
              type="text"
              required
              placeholder={
                isService
                  ? "e.g. Haircut & Beard Trim, Senator Suit Sewing, Phone Screen Repair"
                  : "e.g. Golden Penny Spaghetti 500g"
              }
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
            />
          </div>

          {/* Category & Quantity Grid */}
          <div className={`grid grid-cols-1 gap-3 ${!isService ? "sm:grid-cols-2" : ""}`}>
            <div>
              <label htmlFor="prod-category" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Category
              </label>
              <select
                id="prod-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
              >
                {presets.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            {category === "Other" && (
              <div>
                <label htmlFor="prod-custom-cat" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Custom Category Name
                </label>
                <input
                  id="prod-custom-cat"
                  type="text"
                  placeholder={isService ? "e.g. Bridal Glam, Car Wash" : "e.g. Hardware / Electricals"}
                  value={customCategory}
                  onChange={(e) => setCustomCategory(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            )}

            {!isService && (
              <div>
                <label htmlFor="prod-quantity" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Initial Stock Quantity
                </label>
                <input
                  id="prod-quantity"
                  type="number"
                  min="0"
                  step="1"
                  required
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            )}
          </div>

          {/* Expiry Date & Low Stock Threshold */}
          {!isService && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="prod-expiry" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Expiry Date (Optional)
                </label>
                <input
                  id="prod-expiry"
                  type="date"
                  value={expiryDate}
                  onChange={(e) => setExpiryDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
              <div>
                <label htmlFor="prod-threshold" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Low Stock Alert At
                </label>
                <input
                  id="prod-threshold"
                  type="number"
                  min="1"
                  step="1"
                  value={reorderThreshold}
                  onChange={(e) => setReorderThreshold(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
            </div>
          )}

          {/* Barcode / QR Code for Supermarket Packaging */}
          {!isService && (
            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="prod-barcode" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Barcode / QR Code (Optional)
                </label>
                <button
                  type="button"
                  onClick={() => setIsScannerOpen(true)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <BarcodeIcon className="h-3.5 w-3.5" />
                  <span>Scan with Camera</span>
                </button>
              </div>
              <div className="relative mt-1">
                <input
                  id="prod-barcode"
                  type="text"
                  placeholder="e.g. 6151100012345 (Scan packaging or type code)"
                  value={barcode}
                  onChange={(e) => setBarcode(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium font-mono text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                />
              </div>
              <p className="mt-1 text-[10px] text-slate-400">
                Enables instant scanning and adding to cart at the POS checkout counter.
              </p>
            </div>
          )}

          {/* Pricing Grid */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prod-cost" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isService ? "Direct Material Cost (₦)" : "Cost Price (₦)"}
              </label>
              <input
                id="prod-cost"
                type="number"
                min="0"
                step="0.01"
                placeholder="0.00"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
              />
              {isService && (
                <span className="text-[10px] text-slate-500 dark:text-slate-400 block mt-1 leading-tight">
                  Optional. E.g. packaging, detergent, starch per item. Leave ₦0 if tracked as general expenses.
                </span>
              )}
            </div>

            <div>
              <label htmlFor="prod-price" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {isService ? "Service Price / Charge (₦) *" : "Selling Price (₦) *"}
              </label>
              <input
                id="prod-price"
                type="number"
                min="0"
                step="0.01"
                required
                placeholder="0.00"
                value={unitPrice}
                onChange={(e) => setUnitPrice(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
              />
            </div>
          </div>

          {/* Profit Margin Preview Card */}
          <div className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-1 font-medium text-slate-600 dark:text-slate-400">
                <TrendingUp className="h-3.5 w-3.5 text-emerald-600" />
                {isService ? "Net Service Take-Home" : "Estimated Profit Margin"}
              </span>
              <span className={`font-bold ${margin >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-slate-900 dark:text-white"}`}>
                {margin >= 0 ? "+" : ""}{formatCurrency(margin)} ({marginPercent}%)
              </span>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 disabled:opacity-60 transition-all"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>
                {isPending 
                  ? "Saving..." 
                  : isEditing 
                  ? "Save Changes" 
                  : isService 
                  ? "Create Service" 
                  : "Create Product"}
              </span>
            </button>
          </div>
        </form>
      </div>

      {/* Camera Barcode / QR Scanner Modal */}
      <BarcodeScannerModal
        isOpen={isScannerOpen}
        onClose={() => setIsScannerOpen(false)}
        onScan={(code) => {
          setBarcode(code);
          setIsScannerOpen(false);
        }}
        title="Scan Item Barcode / QR"
        subtitle="Align product packaging barcode inside the frame"
      />
    </div>
  );
}
