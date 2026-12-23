"use client";

import React, { useState, useEffect, useTransition } from "react";
import {
  Truck,
  Building2,
  Plus,
  Search,
  Phone,
  Mail,
  MapPin,
  FileText,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Clock,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Edit2,
  Trash2,
  MessageCircle,
  Package,
  ArrowRight,
  Loader2,
} from "lucide-react";
import {
  getSuppliers,
  getSupplierInvoices,
  deleteSupplier,
} from "@/app/actions/suppliers";
import { getProducts } from "@/app/actions/products";
import type { Supplier, SupplierInvoice, Product } from "@/types/database";
import { formatCurrency, cn } from "@/lib/utils";
import { NewSupplierModal } from "@/components/suppliers/NewSupplierModal";
import { NewRestockModal } from "@/components/suppliers/NewRestockModal";
import { SupplierPaymentModal } from "@/components/suppliers/SupplierPaymentModal";

export default function SuppliersPage() {
  const [activeTab, setActiveTab] = useState<"suppliers" | "invoices">("suppliers");
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [invoices, setInvoices] = useState<SupplierInvoice[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");

  // Expanded Invoices state for line items
  const [expandedInvoiceId, setExpandedInvoiceId] = useState<string | null>(null);

  // Modals state
  const [isSupplierModalOpen, setIsSupplierModalOpen] = useState(false);
  const [supplierToEdit, setSupplierToEdit] = useState<Supplier | null>(null);

  const [isRestockModalOpen, setIsRestockModalOpen] = useState(false);
  const [restockSupplierId, setRestockSupplierId] = useState<string | undefined>(undefined);

  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [paymentInvoice, setPaymentInvoice] = useState<SupplierInvoice | null>(null);

  const [isPending, startTransition] = useTransition();

  // Load data
  useEffect(() => {
    let mounted = true;
    Promise.all([getSuppliers(), getSupplierInvoices(), getProducts()]).then(
      ([supData, invData, prodData]) => {
        if (mounted) {
          setSuppliers(supData);
          setInvoices(invData);
          setProducts(prodData);
          setLoading(false);
        }
      }
    );

    return () => {
      mounted = false;
    };
  }, []);

  // Compute Summary Metrics
  const totalInvoiced = invoices.reduce((sum, inv) => sum + inv.total_amount, 0);
  const totalPaid = invoices.reduce((sum, inv) => sum + inv.paid_amount, 0);
  const totalPayables = Math.max(0, totalInvoiced - totalPaid);

  // Filter Suppliers
  const filteredSuppliers = suppliers.filter((s) => {
    const term = searchTerm.toLowerCase();
    return (
      s.name.toLowerCase().includes(term) ||
      (s.company_name && s.company_name.toLowerCase().includes(term)) ||
      (s.phone && s.phone.includes(term)) ||
      (s.address && s.address.toLowerCase().includes(term))
    );
  });

  // Filter Invoices
  const filteredInvoices = invoices.filter((inv) => {
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      inv.invoice_number.toLowerCase().includes(term) ||
      inv.supplier_name.toLowerCase().includes(term);
    const matchesStatus =
      statusFilter === "all" || inv.payment_status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleDeleteSupplier = (id: string, name: string) => {
    if (!confirm(`Are you sure you want to remove supplier "${name}"?`)) return;
    startTransition(async () => {
      const res = await deleteSupplier(id);
      if (res.success) {
        setSuppliers((prev) => prev.filter((s) => s.id !== id));
      }
    });
  };

  return (
    <div className="space-y-4 pb-20 md:pb-6">
      {/* Top Header & Action */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Truck className="h-6 w-6 text-emerald-600" />
            <span>Suppliers &amp; Restock Management</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
            Track vendor deliveries, restock inventory items, and manage supplier debts
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setRestockSupplierId(undefined);
              setIsRestockModalOpen(true);
            }}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 transition-all"
          >
            <Package className="h-4 w-4" />
            <span>Receive Restock</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSupplierToEdit(null);
              setIsSupplierModalOpen(true);
            }}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs sm:text-sm font-bold text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 transition-all"
          >
            <Plus className="h-4 w-4" />
            <span>New Supplier</span>
          </button>
        </div>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <Building2 className="h-4 w-4 text-blue-500" />
            <span>Suppliers</span>
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            {suppliers.length}
          </p>
          <span className="text-[10px] text-slate-400">Active vendor contacts</span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <FileText className="h-4 w-4 text-emerald-500" />
            <span>Invoices / POs</span>
          </div>
          <p className="mt-1 text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
            {invoices.length}
          </p>
          <span className="text-[10px] text-slate-400">Stock shipments recorded</span>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-3.5 dark:border-slate-800 dark:bg-slate-900 shadow-xs">
          <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400 text-xs font-semibold">
            <DollarSign className="h-4 w-4 text-purple-500" />
            <span>Total Invoiced</span>
          </div>
          <p className="mt-1 text-lg sm:text-xl font-black text-slate-900 dark:text-white truncate">
            {formatCurrency(totalInvoiced)}
          </p>
          <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
            Paid: {formatCurrency(totalPaid)}
          </span>
        </div>

        <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-3.5 dark:border-amber-900/40 dark:bg-amber-950/20 shadow-xs">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-semibold">
            <AlertCircle className="h-4 w-4 text-amber-600" />
            <span>Supplier Debt</span>
          </div>
          <p className="mt-1 text-lg sm:text-xl font-black text-amber-700 dark:text-amber-400 truncate">
            {formatCurrency(totalPayables)}
          </p>
          <span className="text-[10px] text-amber-600 dark:text-amber-500">
            Outstanding balance due
          </span>
        </div>
      </div>

      {/* Tabs & Search Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab("suppliers")}
            className={cn(
              "rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all",
              activeTab === "suppliers"
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            )}
          >
            Vendor Directory ({suppliers.length})
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("invoices")}
            className={cn(
              "rounded-xl px-4 py-2 text-xs sm:text-sm font-bold transition-all",
              activeTab === "invoices"
                ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900 shadow-sm"
                : "text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800"
            )}
          >
            Restock Invoices ({invoices.length})
          </button>
        </div>

        {/* Search & Filter */}
        <div className="flex items-center gap-2">
          <div className="relative flex-1 sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={
                activeTab === "suppliers"
                  ? "Search vendor by name, phone..."
                  : "Search by invoice #, vendor..."
              }
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            />
          </div>

          {activeTab === "invoices" && (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-900 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
            >
              <option value="all">All Status</option>
              <option value="unpaid">Unpaid</option>
              <option value="partial">Partial</option>
              <option value="paid">Paid</option>
            </select>
          )}
        </div>
      </div>

      {/* Content: TAB 1 - Supplier Directory */}
      {activeTab === "suppliers" && (
        <>
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
            </div>
          ) : filteredSuppliers.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
              <Building2 className="mx-auto h-10 w-10 text-slate-400" />
              <h3 className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-200">
                {searchTerm ? "No suppliers match your search" : "No suppliers registered yet"}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Add your wholesale distributors and manufacturers to track reorders.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSupplierToEdit(null);
                  setIsSupplierModalOpen(true);
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                <span>Add Your First Supplier</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredSuppliers.map((supplier) => (
                <div
                  key={supplier.id}
                  className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 shadow-xs flex flex-col justify-between hover:border-emerald-500/40 transition-colors"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                          {supplier.company_name || supplier.name}
                        </h3>
                        {supplier.company_name && (
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            Rep: {supplier.name}
                          </p>
                        )}
                      </div>
                      <span className="inline-flex rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                        {supplier.payment_terms}
                      </span>
                    </div>

                    <div className="mt-3 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                      {supplier.phone && (
                        <div className="flex items-center gap-2">
                          <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span>{supplier.phone}</span>
                        </div>
                      )}
                      {supplier.email && (
                        <div className="flex items-center gap-2">
                          <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{supplier.email}</span>
                        </div>
                      )}
                      {supplier.address && (
                        <div className="flex items-center gap-2">
                          <MapPin className="h-3.5 w-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{supplier.address}</span>
                        </div>
                      )}
                      {supplier.notes && (
                        <p className="mt-2 text-[11px] italic text-slate-400">
                          &ldquo;{supplier.notes}&rdquo;
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Action Buttons */}
                  <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1">
                      {supplier.phone && (
                        <>
                          <a
                            href={`tel:${supplier.phone}`}
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
                            title="Call vendor"
                          >
                            <Phone className="h-4 w-4" />
                          </a>
                          <a
                            href={`https://wa.me/${supplier.phone.replace(/[^0-9]/g, "")}?text=Hello%20${encodeURIComponent(supplier.name)},%20we%20want%20to%20place%20a%20restock%20order.`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-lg p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-950/60 dark:hover:text-emerald-400 transition-colors"
                            title="WhatsApp vendor"
                          >
                            <MessageCircle className="h-4 w-4" />
                          </a>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSupplierToEdit(supplier);
                          setIsSupplierModalOpen(true);
                        }}
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white transition-colors"
                        title="Edit vendor"
                      >
                        <Edit2 className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          handleDeleteSupplier(supplier.id, supplier.name)
                        }
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-950/50 transition-colors"
                        title="Delete vendor"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setRestockSupplierId(supplier.id);
                        setIsRestockModalOpen(true);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-emerald-600/10 px-2.5 py-1.5 text-xs font-bold text-emerald-600 hover:bg-emerald-600 hover:text-white dark:bg-emerald-950/40 dark:text-emerald-400 dark:hover:bg-emerald-600 dark:hover:text-white transition-all"
                    >
                      <Package className="h-3.5 w-3.5" />
                      <span>Restock</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}

      {/* Content: TAB 2 - Restock Invoices & POs */}
      {activeTab === "invoices" && (
        <>
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-7 w-7 animate-spin text-emerald-600" />
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center dark:border-slate-700">
              <Package className="mx-auto h-10 w-10 text-slate-400" />
              <h3 className="mt-2 text-sm font-bold text-slate-800 dark:text-slate-200">
                {searchTerm ? "No invoices match your filter" : "No restock invoices recorded"}
              </h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Record goods received to automatically increment inventory stock.
              </p>
              <button
                type="button"
                onClick={() => {
                  setRestockSupplierId(undefined);
                  setIsRestockModalOpen(true);
                }}
                className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
              >
                <Plus className="h-4 w-4" />
                <span>Record Stock Inward</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredInvoices.map((inv) => {
                const balanceDue = Math.max(0, inv.total_amount - inv.paid_amount);
                const isExpanded = expandedInvoiceId === inv.id;

                return (
                  <div
                    key={inv.id}
                    className="rounded-2xl border border-slate-200 bg-white p-3.5 sm:p-4 dark:border-slate-800 dark:bg-slate-900 shadow-xs"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                            #{inv.invoice_number}
                          </span>
                          <span
                            className={cn(
                              "rounded-full px-2 py-0.5 text-[10px] font-bold capitalize",
                              inv.payment_status === "paid"
                                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-400"
                                : inv.payment_status === "partial"
                                ? "bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-400"
                                : "bg-red-100 text-red-800 dark:bg-red-950/60 dark:text-red-400"
                            )}
                          >
                            {inv.payment_status}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            {new Date(inv.invoice_date).toLocaleDateString("en-GB", {
                              day: "numeric",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 font-semibold">
                          Supplier: {inv.supplier_name}
                        </p>
                      </div>

                      {/* Amounts & Pay Button */}
                      <div className="flex items-center gap-3 self-end sm:self-auto">
                        <div className="text-right">
                          <span className="text-xs sm:text-sm font-black text-slate-900 dark:text-white block">
                            {formatCurrency(inv.total_amount)}
                          </span>
                          {balanceDue > 0 ? (
                            <span className="text-[11px] font-bold text-amber-600 dark:text-amber-400 block">
                              Due: {formatCurrency(balanceDue)}
                            </span>
                          ) : (
                            <span className="text-[10px] font-semibold text-emerald-600 dark:text-emerald-400 block">
                              Fully Settled ✓
                            </span>
                          )}
                        </div>

                        {balanceDue > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setPaymentInvoice(inv);
                              setIsPaymentModalOpen(true);
                            }}
                            className="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-700 active:scale-95 transition-all shadow-xs"
                          >
                            Pay Balance
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedInvoiceId(isExpanded ? null : inv.id)
                          }
                          className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          title="Show line items"
                        >
                          {isExpanded ? (
                            <ChevronUp className="h-5 w-5" />
                          ) : (
                            <ChevronDown className="h-5 w-5" />
                          )}
                        </button>
                      </div>
                    </div>

                    {/* Expandable Line Items Table */}
                    {isExpanded && inv.items && inv.items.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800 animate-in fade-in duration-150">
                        <p className="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                          Received Line Items ({inv.items.length})
                        </p>
                        <div className="space-y-1">
                          {inv.items.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between text-xs py-1 px-2 rounded-lg bg-slate-50 dark:bg-slate-800/40 text-slate-700 dark:text-slate-300"
                            >
                              <span>
                                {item.product_name} &bull;{" "}
                                <span className="font-bold">{item.quantity} units</span> @{" "}
                                {formatCurrency(item.unit_cost)}
                              </span>
                              <span className="font-bold text-slate-900 dark:text-white">
                                {formatCurrency(item.total_cost)}
                              </span>
                            </div>
                          ))}
                        </div>
                        {inv.notes && (
                          <p className="mt-2 text-xs italic text-slate-500">
                            Note: {inv.notes}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Modals */}
      <NewSupplierModal
        isOpen={isSupplierModalOpen}
        onClose={() => setIsSupplierModalOpen(false)}
        supplierToEdit={supplierToEdit}
        onSuccess={(saved) => {
          setSuppliers((prev) => {
            const exists = prev.find((s) => s.id === saved.id);
            if (exists) {
              return prev.map((s) => (s.id === saved.id ? saved : s));
            }
            return [saved, ...prev];
          });
        }}
      />

      <NewRestockModal
        isOpen={isRestockModalOpen}
        onClose={() => setIsRestockModalOpen(false)}
        suppliers={suppliers}
        products={products}
        preselectedSupplierId={restockSupplierId}
        onSuccess={(created) => {
          setInvoices((prev) => [created, ...prev]);
          // Refresh products to update stock numbers
          getProducts().then(setProducts);
        }}
      />

      <SupplierPaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => setIsPaymentModalOpen(false)}
        invoice={paymentInvoice}
        onSuccess={(updated) => {
          setInvoices((prev) =>
            prev.map((i) => (i.id === updated.id ? { ...i, ...updated } : i))
          );
        }}
      />
    </div>
  );
}
