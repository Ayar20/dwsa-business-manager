"use client";

import React, { useState, useEffect, useTransition } from "react";
import Link from "next/link";
import { 
  ArrowLeft, 
  ArrowUpRight, 
  ArrowDownRight, 
  Check, 
  Loader2, 
  Package, 
  AlertTriangle,
  Receipt as ReceiptIcon,
  Plus,
  Banknote,
  CreditCard,
  Building2,
  Smartphone
} from "lucide-react";
import { createTransaction } from "@/app/actions/transactions";
import { getProducts } from "@/app/actions/products";
import { getReceiptContext } from "@/app/actions/settings";
import type { Product } from "@/types/database";
import type { ReceiptData, ReceiptContext, PaymentMethod } from "@/types/receipt";
import { lagosToday, lagosReceiptDateTime } from "@/lib/lagos-date";
import { ReceiptModal } from "@/components/receipt/ReceiptModal";
import { formatCurrency } from "@/lib/utils";

export default function NewTransactionPage() {
  const [type, setType] = useState<"income" | "expense">("income");
  const [saleMode, setSaleMode] = useState<"inventory" | "custom">("inventory");
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [quantitySold, setQuantitySold] = useState<number>(1);

  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState("Sales");
  const [description, setDescription] = useState("");
  const [date, setDate] = useState(lagosToday());
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("Cash");
  const [submitted, setSubmitted] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  // Receipt state
  const [receiptContext, setReceiptContext] = useState<ReceiptContext | null>(null);
  const [generatedReceipt, setGeneratedReceipt] = useState<ReceiptData | null>(null);
  const [isReceiptOpen, setIsReceiptOpen] = useState(false);

  useEffect(() => {
    // Deep link: /transactions/new?type=expense opens on the expense form.
    const typeParam = new URLSearchParams(window.location.search).get("type");
    if (typeParam === "expense" || typeParam === "income") {
      setType(typeParam);
      setCategory(typeParam === "expense" ? "Other Expense" : "Sales");
    }
    getReceiptContext().then((ctx) => {
      setReceiptContext(ctx);
    });

    getProducts().then((data) => {
      setProducts(data);
      if (data.length > 0) {
        setSelectedProductId(data[0].id);
        setAmount(String(data[0].unit_price));
        setDescription(`1x ${data[0].name}`);
      } else {
        setSaleMode("custom");
      }
    });
  }, []);

  const handleProductSelect = (productId: string) => {
    setSelectedProductId(productId);
    const prod = products.find((p) => p.id === productId);
    if (prod) {
      setAmount(String(prod.unit_price * quantitySold));
      setDescription(`${quantitySold}x ${prod.name}`);
    }
  };

  const handleQuantityChange = (qty: number) => {
    const validQty = Math.max(1, qty);
    setQuantitySold(validQty);
    const prod = products.find((p) => p.id === selectedProductId);
    if (prod) {
      setAmount(String(prod.unit_price * validQty));
      setDescription(`${validQty}x ${prod.name}`);
    }
  };

  const incomeCategories = [
    "Sales",
    "Customer Credit Payback",
    "Wholesale Bulk Order",
    "Other Inflow",
  ];

  const expenseCategories = [
    "Stock Purchase / Restock",
    "Generator Fuel & Petrol",
    "Transport & Keke Delivery",
    "Shop Rent / Levies",
    "Packaging & Bags",
    "Staff Wage / Feeding",
    "Shop Maintenance",
    "Other Expense",
  ];

  const selectedProduct = products.find((p) => p.id === selectedProductId);
  const isStockLowOrZero = selectedProduct && selectedProduct.quantity < quantitySold;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      setErrorMessage("Please enter a valid amount greater than zero.");
      return;
    }

    setErrorMessage("");
    startTransition(async () => {
      const res = await createTransaction({
        type,
        category,
        amount: parsedAmount,
        description: description.trim() || undefined,
        date,
        productId: type === "income" && saleMode === "inventory" ? selectedProductId : undefined,
        quantitySold: type === "income" && saleMode === "inventory" ? quantitySold : undefined,
        paymentMethod: paymentMethod,
      });

      if (res.success) {
        if (type === "income" && res.data?.receipt_number) {
          const { date: receiptDate, time: receiptTime } = lagosReceiptDateTime();
          const items =
            saleMode === "inventory" && selectedProduct
              ? [
                  {
                    name: selectedProduct.name,
                    quantity: quantitySold,
                    unitPrice: selectedProduct.unit_price,
                    total: parsedAmount,
                  },
                ]
              : [
                  {
                    name: description.trim() || category,
                    quantity: 1,
                    unitPrice: parsedAmount,
                    total: parsedAmount,
                  },
                ];

          const receipt: ReceiptData = {
            receiptNumber: res.data.receipt_number,
            date: receiptDate,
            time: receiptTime,
            storeName: receiptContext?.storeName || "Store",
            storeAddress: receiptContext?.address,
            storePhone: receiptContext?.phone,
            storeEmail: receiptContext?.email,
            storeLogo: receiptContext?.logoUrl || "/icon-192.png",
            currency: receiptContext?.currency || "NGN",
            cashierName: receiptContext?.cashierName || "Cashier",
            paymentMethod: paymentMethod,
            items,
            subtotal: parsedAmount,
            discount: 0,
            total: parsedAmount,
          };

          setGeneratedReceipt(receipt);
        }

        setSubmitted(true);
      } else {
        setErrorMessage(res.error || "Failed to record transaction.");
      }
    });
  };

  return (
    <div className="max-w-xl mx-auto space-y-6">
      {/* Top Header */}
      <div className="flex items-center gap-3">
        <Link
          href="/transactions"
          className="rounded-xl border border-slate-200 bg-white p-2 text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200"
        >
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Record Transaction
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Log immediate shop revenue or operational expense
          </p>
        </div>
      </div>

      {submitted ? (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-6 text-center dark:border-emerald-900/60 dark:bg-emerald-950/30 space-y-4">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/30">
            <Check className="h-7 w-7" />
          </div>
          <div>
            <h3 className="text-lg font-bold text-emerald-950 dark:text-emerald-100">
              Transaction Recorded Successfully!
            </h3>
            <p className="mt-1 text-xs text-emerald-700 dark:text-emerald-400">
              Your real-time P&amp;L ledger and stock balance have been updated.
            </p>
          </div>

          {generatedReceipt && (
            <div className="pt-2">
              <button
                type="button"
                onClick={() => setIsReceiptOpen(true)}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-xs font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 transition-all sm:text-sm"
              >
                <ReceiptIcon className="h-4 w-4" />
                <span>View, Print &amp; WhatsApp Receipt</span>
              </button>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5 pt-2 border-t border-emerald-200/60 dark:border-emerald-900/40">
            <button
              type="button"
              onClick={() => {
                setSubmitted(false);
                setAmount("");
                setDescription("");
                setGeneratedReceipt(null);
              }}
              className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Record Another Transaction</span>
            </button>
            <Link
              href="/transactions"
              className="w-full sm:w-auto inline-flex items-center justify-center rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-semibold text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
            >
              Return to Ledger
            </Link>
          </div>
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900 space-y-5"
        >
          {/* Income vs Expense Toggle */}
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            <button
              type="button"
              onClick={() => {
                setType("income");
                setCategory("Sales");
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold transition-all ${
                type === "income"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              }`}
            >
              <ArrowUpRight className="h-4 w-4" />
              <span>Income / Sale</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setType("expense");
                setCategory("Generator Fuel & Petrol");
              }}
              className={`flex items-center justify-center gap-2 rounded-lg py-2.5 text-xs font-bold transition-all ${
                type === "expense"
                  ? "bg-black text-white dark:bg-white dark:text-black shadow-sm"
                  : "text-slate-600 hover:text-slate-900 dark:text-slate-300"
              }`}
            >
              <ArrowDownRight className="h-4 w-4" />
              <span>Expense</span>
            </button>
          </div>

          {/* If Income: Toggle between Inventory Checkout vs Custom Inflow */}
          {type === "income" && (
            <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3 dark:border-emerald-950 dark:bg-emerald-950/20">
              <div className="flex items-center justify-between pb-2">
                <span className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                  <Package className="h-4 w-4 text-emerald-600" />
                  Sale Source
                </span>
                <div className="flex rounded-lg bg-white p-0.5 text-xs font-semibold shadow-xs dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800">
                  <button
                    type="button"
                    onClick={() => {
                      setSaleMode("inventory");
                      if (selectedProduct) {
                        setAmount(String(selectedProduct.unit_price * quantitySold));
                        setDescription(`${quantitySold}x ${selectedProduct.name}`);
                      }
                    }}
                    className={`rounded-md px-2.5 py-1 text-[11px] ${
                      saleMode === "inventory"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    From Stock Inventory
                  </button>
                  <button
                    type="button"
                    onClick={() => setSaleMode("custom")}
                    className={`rounded-md px-2.5 py-1 text-[11px] ${
                      saleMode === "custom"
                        ? "bg-emerald-600 text-white"
                        : "text-slate-600 dark:text-slate-400"
                    }`}
                  >
                    Custom Inflow / Credit
                  </button>
                </div>
              </div>

              {saleMode === "inventory" && (
                <div className="mt-3 space-y-3 pt-2 border-t border-emerald-200/50 dark:border-emerald-900/50">
                  <div>
                    <label htmlFor="inventory-product" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Select Item Sold
                    </label>
                    <select
                      id="inventory-product"
                      value={selectedProductId}
                      onChange={(e) => handleProductSelect(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                    >
                      {products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — In Stock: {p.quantity} ({formatCurrency(p.unit_price)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="quantity-sold" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Quantity Sold
                    </label>
                    <input
                      id="quantity-sold"
                      type="number"
                      min="1"
                      step="1"
                      value={quantitySold}
                      onChange={(e) => handleQuantityChange(parseInt(e.target.value, 10) || 1)}
                      className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
                    />
                  </div>

                  {isStockLowOrZero && (
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                      <AlertTriangle className="h-3.5 w-3.5 text-slate-900 dark:text-white" />
                      <span>Note: Only {selectedProduct?.quantity} units currently registered in stock.</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Amount Input */}
          <div>
            <label htmlFor="amount" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Amount (₦ NGN) *
            </label>
            <div className="relative mt-1">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-bold text-slate-400">
                ₦
              </span>
              <input
                id="amount"
                type="number"
                step="0.01"
                min="0"
                required
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white py-3 pl-8 pr-4 text-lg font-bold text-slate-900 placeholder:text-slate-300 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Category Selector */}
          <div>
            <label htmlFor="category" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Category
            </label>
            <select
              id="category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
            >
              {(type === "income" ? incomeCategories : expenseCategories).map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          {/* Mode of Payment */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Mode of Payment
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(["Cash", "POS / Card", "Bank Transfer", "Credit"] as PaymentMethod[]).map((pm) => (
                <button
                  key={pm}
                  type="button"
                  onClick={() => setPaymentMethod(pm)}
                  className={`flex items-center justify-center gap-1.5 rounded-xl border py-2 px-2 text-xs font-semibold transition-all ${
                    paymentMethod === pm
                      ? "border-emerald-600 bg-emerald-50 text-emerald-900 dark:bg-emerald-950/60 dark:text-emerald-300 font-bold shadow-xs"
                      : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
                  }`}
                >
                  {pm === "Cash" && <Banknote className="h-3.5 w-3.5 text-emerald-600" />}
                  {pm === "POS / Card" && <CreditCard className="h-3.5 w-3.5 text-blue-600" />}
                  {pm === "Bank Transfer" && <Building2 className="h-3.5 w-3.5 text-purple-600" />}
                  {pm === "Credit" && <Smartphone className="h-3.5 w-3.5 text-amber-600" />}
                  <span>{pm}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Description */}
          <div>
            <label htmlFor="description" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Description / Items Details
            </label>
            <input
              id="description"
              type="text"
              placeholder={type === "income" ? "e.g. 2 bags of rice + 1 tin custard" : "e.g. Fuel for generator or transport"}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
            />
          </div>

          {/* Transaction Date */}
          <div>
            <label htmlFor="date" className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Date
            </label>
            <input
              id="date"
              type="date"
              max={lagosToday()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs font-medium text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100 sm:text-sm"
            />
          </div>

          {/* Error Message */}
          {errorMessage && (
            <div className="rounded-xl border border-slate-300 bg-slate-100 p-3 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
              {errorMessage}
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={isPending}
            className={`flex w-full items-center justify-center gap-2 rounded-xl py-3 text-xs font-bold text-white shadow-md transition-all active:scale-95 disabled:opacity-60 disabled:pointer-events-none sm:text-sm ${
              type === "income"
                ? "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/30"
                : "bg-black hover:bg-slate-800 dark:bg-white dark:text-black dark:hover:bg-slate-100 shadow-sm"
            }`}
          >
            {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            <span>
              {isPending
                ? "Saving to Database..."
                : type === "income"
                ? "Save Income Record"
                : "Save Expense Record"}
            </span>
          </button>
        </form>
      )}

      {/* Printable Thermal Slip & WhatsApp Share Modal */}
      <ReceiptModal
        isOpen={isReceiptOpen}
        onClose={() => setIsReceiptOpen(false)}
        receipt={generatedReceipt}
      />
    </div>
  );
}
