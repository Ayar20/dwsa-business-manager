"use client";

import React, { useState, useTransition } from "react";
import {
  X,
  Truck,
  Plus,
  Trash2,
  Package,
  Calculator,
  Building2,
  Check,
  AlertCircle,
  Loader2,
} from "lucide-react";
import {
  createRestockInvoice,
  type RestockItemInput,
  type CreateRestockInvoiceInput,
} from "@/app/actions/suppliers";
import type { Supplier, Product, SupplierInvoice } from "@/types/database";
import { formatCurrency } from "@/lib/utils";

interface NewRestockModalProps {
  isOpen: boolean;
  onClose: () => void;
  suppliers: Supplier[];
  products: Product[];
  onSuccess: (invoice: SupplierInvoice) => void;
  preselectedSupplierId?: string;
}

export function NewRestockModal({
  isOpen,
  onClose,
  suppliers,
  products,
  onSuccess,
  preselectedSupplierId,
}: NewRestockModalProps) {
  const [selectedSupplierId, setSelectedSupplierId] = useState(
    preselectedSupplierId || ""
  );
  const [customSupplierName, setCustomSupplierName] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState(
    `INV-${Date.now().toString().slice(-6)}`
  );
  const [items, setItems] = useState<RestockItemInput[]>([
    { productName: "", quantity: 1, unitCost: 0 },
  ]);
  const [paidAmount, setPaidAmount] = useState<string>("");
  const [paymentMethod, setPaymentMethod] = useState("Cash");
  const [autoUpdateInventory, setAutoUpdateInventory] = useState(true);
  const [notes, setNotes] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [isPending, startTransition] = useTransition();

  React.useEffect(() => {
    if (preselectedSupplierId) {
      setSelectedSupplierId(preselectedSupplierId);
    }
  }, [preselectedSupplierId, isOpen]);

  if (!isOpen) return null;

  // Calculate live totals
  const totalAmount = items.reduce(
    (sum, item) => sum + (Number(item.quantity) || 0) * (Number(item.unitCost) || 0),
    0
  );

  const cleanPaid = paidAmount === "" ? totalAmount : Math.max(0, Number(paidAmount) || 0);
  const remainingBalance = Math.max(0, totalAmount - cleanPaid);

  const handleProductSelect = (index: number, productId: string) => {
    const matched = products.find((p) => p.id === productId);
    if (!matched) return;

    setItems((prev) => {
      const copy = [...prev];
      copy[index] = {
        productId: matched.id,
        productName: matched.name,
        quantity: copy[index]?.quantity || 1,
        unitCost: matched.unit_cost || 0,
      };
      return copy;
    });
  };

  const handleItemChange = (
    index: number,
    field: keyof RestockItemInput,
    value: string | number
  ) => {
    setItems((prev) => {
      const copy = [...prev];
      copy[index] = { ...copy[index], [field]: value };
      return copy;
    });
  };

  const addItemRow = () => {
    setItems((prev) => [
      ...prev,
      { productName: "", quantity: 1, unitCost: 0 },
    ]);
  };

  const removeItemRow = (index: number) => {
    if (items.length <= 1) return;
    setItems((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    const selectedSupplier = suppliers.find((s) => s.id === selectedSupplierId);
    const finalSupplierName =
      selectedSupplier?.company_name ||
      selectedSupplier?.name ||
      customSupplierName.trim();

    if (!finalSupplierName) {
      setErrorMsg("Please select a supplier or enter a supplier company name.");
      return;
    }

    const validItems = items.filter(
      (item) => item.productName.trim() && item.quantity > 0
    );

    if (validItems.length === 0) {
      setErrorMsg("Please add at least one valid restock item with quantity.");
      return;
    }

    const payload: CreateRestockInvoiceInput = {
      supplierId: selectedSupplierId || undefined,
      supplierName: finalSupplierName,
      invoiceNumber: invoiceNumber.trim() || `REC-${Date.now().toString().slice(-6)}`,
      items: validItems,
      paidAmount: cleanPaid,
      paymentMethod,
      autoUpdateInventory,
      notes: notes.trim() || undefined,
    };

    startTransition(async () => {
      const res = await createRestockInvoice(payload);
      if (res.success && res.data) {
        onSuccess(res.data);
        onClose();
      } else {
        setErrorMsg(res.error || "Failed to create restock invoice.");
      }
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs overflow-y-auto">
      <div className="my-auto w-full max-w-2xl rounded-2xl bg-white p-5 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
              <Truck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Record Stock Inward / Restock Invoice
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Receive new goods, auto-update stock &amp; record supplier costs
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

        {errorMsg && (
          <div className="mt-3 rounded-xl bg-red-50 p-2.5 text-xs font-medium text-red-600 dark:bg-red-950/40 dark:text-red-400 border border-red-200 dark:border-red-900/50 shrink-0">
            {errorMsg}
          </div>
        )}

        {/* Scrollable Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto mt-4 space-y-4 pr-1">
          {/* Supplier & Invoice Info */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Supplier Vendor <span className="text-red-500">*</span>
              </label>
              <select
                value={selectedSupplierId}
                onChange={(e) => {
                  setSelectedSupplierId(e.target.value);
                  if (e.target.value) setCustomSupplierName("");
                }}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="">-- Choose Existing Supplier --</option>
                {suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.company_name ? `${s.company_name} (${s.name})` : s.name}
                  </option>
                ))}
              </select>

              {!selectedSupplierId && (
                <input
                  type="text"
                  value={customSupplierName}
                  onChange={(e) => setCustomSupplierName(e.target.value)}
                  placeholder="Or type vendor / company name..."
                  className="mt-2 w-full rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Supplier Invoice / Waybill #
              </label>
              <input
                type="text"
                value={invoiceNumber}
                onChange={(e) => setInvoiceNumber(e.target.value)}
                placeholder="e.g. WB-449102"
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>
          </div>

          {/* Line Items Table */}
          <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Package className="h-4 w-4 text-emerald-600" />
                <span>Restock Line Items</span>
              </span>
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 hover:text-emerald-700 dark:text-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Row</span>
              </button>
            </div>

            <div className="space-y-2">
              {items.map((item, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-12 gap-2 items-center bg-white dark:bg-slate-900 p-2 rounded-xl border border-slate-200 dark:border-slate-800"
                >
                  {/* Select Product or Type */}
                  <div className="col-span-12 sm:col-span-5">
                    <select
                      value={item.productId || ""}
                      onChange={(e) => handleProductSelect(idx, e.target.value)}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    >
                      <option value="">-- Catalog Item or Custom --</option>
                      {products
                        .filter((p) => !p.is_service)
                        .map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} (Cur: {p.quantity})
                          </option>
                        ))}
                    </select>
                    {!item.productId && (
                      <input
                        type="text"
                        placeholder="Item name..."
                        value={item.productName}
                        onChange={(e) =>
                          handleItemChange(idx, "productName", e.target.value)
                        }
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                      />
                    )}
                  </div>

                  {/* Quantity */}
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[10px] text-slate-400 block sm:hidden">
                      Qty
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={item.quantity || ""}
                      onChange={(e) =>
                        handleItemChange(
                          idx,
                          "quantity",
                          parseInt(e.target.value) || 0
                        )
                      }
                      placeholder="Qty"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-center font-bold text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  {/* Unit Cost */}
                  <div className="col-span-4 sm:col-span-2">
                    <label className="text-[10px] text-slate-400 block sm:hidden">
                      Cost
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      value={item.unitCost || ""}
                      onChange={(e) =>
                        handleItemChange(
                          idx,
                          "unitCost",
                          parseFloat(e.target.value) || 0
                        )
                      }
                      placeholder="Cost"
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs text-right font-medium text-slate-900 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                    />
                  </div>

                  {/* Line Total */}
                  <div className="col-span-3 sm:col-span-2 text-right">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {formatCurrency(
                        (Number(item.quantity) || 0) * (Number(item.unitCost) || 0)
                      )}
                    </span>
                  </div>

                  {/* Remove Button */}
                  <div className="col-span-1 text-right">
                    <button
                      type="button"
                      disabled={items.length <= 1}
                      onClick={() => removeItemRow(idx)}
                      className="rounded p-1 text-slate-400 hover:text-red-500 disabled:opacity-30"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex justify-between items-center pt-2 border-t border-slate-200 dark:border-slate-800">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Total Invoice Value:
              </span>
              <span className="text-base font-black text-emerald-600 dark:text-emerald-400">
                {formatCurrency(totalAmount)}
              </span>
            </div>
          </div>

          {/* Auto-update Inventory Checkbox */}
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50/60 p-2.5 dark:bg-emerald-950/30 border border-emerald-200/50 dark:border-emerald-900/40">
            <input
              type="checkbox"
              id="autoInventory"
              checked={autoUpdateInventory}
              onChange={(e) => setAutoUpdateInventory(e.target.checked)}
              className="h-4 w-4 rounded text-emerald-600 focus:ring-emerald-500"
            />
            <label
              htmlFor="autoInventory"
              className="text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              Automatically increment stock quantity and update cost price in inventory
            </label>
          </div>

          {/* Payment Details */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Amount Paid Now
              </label>
              <input
                type="number"
                min="0"
                step="any"
                value={paidAmount}
                onChange={(e) => setPaidAmount(e.target.value)}
                placeholder={totalAmount.toString()}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white font-bold"
              />
              <span className="text-[10px] text-slate-400">
                Default: full cash payment
              </span>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              >
                <option value="Cash">Cash</option>
                <option value="Bank Transfer">Bank Transfer</option>
                <option value="POS Card">POS Card</option>
                <option value="Cheque">Cheque</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Balance Due Later
              </label>
              <div className="mt-1 flex items-center h-[38px] px-3 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs sm:text-sm font-bold text-amber-600 dark:text-amber-400">
                {formatCurrency(remainingBalance)}
              </div>
            </div>
          </div>

          {/* Notes */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Waybill / Receiving Notes
            </label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Delivered by driver Adamu (Truck KJA 449)"
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs sm:text-sm text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isPending}
              className="flex-1 rounded-xl border border-slate-200 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="flex-1 flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white shadow-md hover:bg-emerald-700 disabled:opacity-50"
            >
              {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>Confirm &amp; Receive Restock</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
