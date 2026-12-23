"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import {
  Printer,
  Share2,
  Copy,
  Check,
  X,
  CreditCard,
  Banknote,
  Send,
  Building2,
  Smartphone,
  Bluetooth
} from "lucide-react";
import type { ReceiptData, PaymentMethod } from "@/types/receipt";
import { formatWhatsAppReceipt, getWhatsAppShareUrl } from "@/lib/receipt";
import { printViaRawBT, printViaWebBluetooth } from "@/lib/thermal-printer";
import { formatCurrency } from "@/lib/utils";

interface ReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  receipt: ReceiptData | null;
}

export function ReceiptModal({
  isOpen,
  onClose,
  receipt: initialReceipt,
}: ReceiptModalProps) {
  const [customerPhone, setCustomerPhone] = useState(initialReceipt?.customerPhone || "");
  const [customerName, setCustomerName] = useState(initialReceipt?.customerName || "");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(initialReceipt?.paymentMethod || "Cash");
  const [copied, setCopied] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const [btPrinting, setBtPrinting] = useState(false);
  const [btError, setBtError] = useState<string | null>(null);

  useEffect(() => {
    if (initialReceipt) {
      setCustomerName(initialReceipt.customerName || "");
      setCustomerPhone(initialReceipt.customerPhone || "");
      setPaymentMethod(initialReceipt.paymentMethod || "Cash");
    }
  }, [initialReceipt]);

  useEffect(() => {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      setCanShare(true);
    }
  }, []);

  if (!isOpen || !initialReceipt) return null;

  // Active updated receipt object reflecting user inputs
  const currentReceipt: ReceiptData = {
    ...initialReceipt,
    customerName: customerName.trim() || initialReceipt.customerName || undefined,
    customerPhone: customerPhone.trim() || initialReceipt.customerPhone || undefined,
    paymentMethod: paymentMethod || initialReceipt.paymentMethod || "Cash",
    items: initialReceipt.items || [],
  };

  const handleRawBTPrint = () => {
    printViaRawBT(currentReceipt, 32);
  };

  const handleBluetoothPrint = async () => {
    setBtPrinting(true);
    setBtError(null);
    const res = await printViaWebBluetooth(currentReceipt, 32);
    setBtPrinting(false);
    if (!res.success && res.error) {
      setBtError(res.error);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleWhatsAppShare = () => {
    const url = getWhatsAppShareUrl(currentReceipt, customerPhone);
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleSmsShare = () => {
    const receiptUrl = `https://www.dwsabizmanager.xyz/r/${currentReceipt.receiptNumber}`;
    const body = `${currentReceipt.storeName}: Thank you for your purchase of ${formatCurrency(currentReceipt.total)} (${currentReceipt.paymentMethod}). View verified digital receipt: ${receiptUrl}`;
    const cleanPhone = customerPhone.replace(/[^0-9+]/g, "");
    const smsHref = cleanPhone
      ? `sms:${cleanPhone}?body=${encodeURIComponent(body)}`
      : `sms:?body=${encodeURIComponent(body)}`;
    window.location.href = smsHref;
  };

  const handleCopyText = async () => {
    try {
      const text = formatWhatsAppReceipt(currentReceipt);
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy:", err);
    }
  };

  const handleNativeShare = async () => {
    try {
      const text = formatWhatsAppReceipt(currentReceipt);
      await navigator.share({
        title: `Receipt #${currentReceipt.receiptNumber}`,
        text: text,
      });
    } catch {
      // User cancelled share or not supported
    }
  };

  return (
    <div className="receipt-modal-overlay fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200">
      {/* Modal Container */}
      <div className="receipt-modal-container relative w-full max-w-3xl max-h-[90dvh] flex flex-col rounded-3xl bg-white shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {/* Modal Top Bar */}
        <div className="no-print flex items-center justify-between border-b border-slate-100 px-6 py-4 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/40">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400">
              <Building2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Customer Sales Receipt
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Print 80mm thermal slip or send directly to customer WhatsApp
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="receipt-modal-body flex-1 overflow-y-auto p-4 sm:p-6 pb-12 sm:pb-6 grid grid-cols-1 md:grid-cols-12 gap-6">
          {/* LEFT: Printable Thermal Slip (58mm/80mm layout) */}
          <div className="receipt-print-wrapper md:col-span-7 flex justify-center">
            <div
              id="printable-receipt"
              className="w-full max-w-[340px] bg-white text-slate-900 border border-slate-300 dark:border-slate-700 rounded-2xl p-5 shadow-md font-mono text-xs select-text relative"
            >
              {/* Receipt Header */}
              <div className="text-center space-y-1 pb-3 border-b border-dashed border-slate-300">
                {currentReceipt.storeLogo && (
                  <div className="flex justify-center mb-1.5">
                    <div className="relative h-12 w-12 rounded-full overflow-hidden border border-slate-200 bg-white">
                      <Image
                        src={currentReceipt.storeLogo}
                        alt="Store Logo"
                        fill
                        className="object-contain p-1"
                        unoptimized
                      />
                    </div>
                  </div>
                )}
                <h3 className="font-extrabold text-sm tracking-tight text-slate-900 uppercase">
                  {currentReceipt.storeName}
                </h3>
                {currentReceipt.storeAddress && (
                  <p className="text-[11px] text-slate-600 leading-tight">
                    {currentReceipt.storeAddress}
                  </p>
                )}
                {currentReceipt.storePhone && (
                  <p className="text-[11px] text-slate-600">
                    Tel: {currentReceipt.storePhone}
                  </p>
                )}
              </div>

              {/* Receipt Metadata */}
              <div className="py-2.5 border-b border-dashed border-slate-300 space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="text-slate-500">Receipt No:</span>
                  <span className="font-bold text-slate-900">
                    #{currentReceipt.receiptNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Date &amp; Time:</span>
                  <span className="text-slate-800">
                    {currentReceipt.date} {currentReceipt.time}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Cashier:</span>
                  <span className="text-slate-800">{currentReceipt.cashierName}</span>
                </div>
                {currentReceipt.customerName && (
                  <div className="flex justify-between">
                    <span className="text-slate-500">Customer:</span>
                    <span className="font-semibold text-slate-900">
                      {currentReceipt.customerName}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-slate-500">Payment:</span>
                  <span className="font-semibold text-emerald-700">
                    {currentReceipt.paymentMethod}
                  </span>
                </div>
              </div>

              {/* Line Items Table */}
              <div className="py-3 border-b border-dashed border-slate-300 space-y-2">
                <div className="flex justify-between font-bold text-[10px] uppercase text-slate-500 tracking-wider">
                  <span>Item &amp; Qty</span>
                  <span>Total</span>
                </div>
                {currentReceipt.items && currentReceipt.items.length > 0 ? (
                  currentReceipt.items.map((item, idx) => (
                    <div key={idx} className="space-y-0.5">
                      <div className="flex justify-between items-start">
                        <span className="font-semibold text-slate-900 pr-2">
                          {item.name}
                        </span>
                        <span className="font-bold shrink-0 text-slate-900">
                          {formatCurrency(item.total, currentReceipt.currency)}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {item.quantity} x {formatCurrency(item.unitPrice, currentReceipt.currency)}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between items-start py-1">
                    <span className="font-semibold text-slate-900">
                      Sales Transaction
                    </span>
                    <span className="font-bold shrink-0 text-slate-900">
                      {formatCurrency(currentReceipt.total, currentReceipt.currency)}
                    </span>
                  </div>
                )}
              </div>

              {/* Totals */}
              <div className="py-3 border-b border-dashed border-slate-300 space-y-1 text-xs">
                {currentReceipt.discount && currentReceipt.discount > 0 ? (
                  <>
                    <div className="flex justify-between text-slate-600">
                      <span>Subtotal</span>
                      <span>{formatCurrency(currentReceipt.subtotal, currentReceipt.currency)}</span>
                    </div>
                    <div className="flex justify-between text-slate-900 font-bold">
                      <span>Discount</span>
                      <span>-{formatCurrency(currentReceipt.discount, currentReceipt.currency)}</span>
                    </div>
                  </>
                ) : null}
                <div className="flex justify-between items-baseline pt-1">
                  <span className="font-extrabold text-sm text-slate-900 uppercase">
                    Grand Total
                  </span>
                  <span className="font-black text-base text-emerald-700">
                    {formatCurrency(currentReceipt.total, currentReceipt.currency)}
                  </span>
                </div>
              </div>

              {/* Thermal Barcode Mock & Footer */}
              <div className="pt-3 text-center space-y-2">
                {/* Visual Barcode bars */}
                <div className="flex justify-center items-center gap-0.5 h-6 opacity-85">
                  {Array.from({ length: 38 }).map((_, i) => (
                    <div
                      key={i}
                      className={`h-full bg-slate-900 barcode-bar ${
                        i % 4 === 0 ? "w-1" : i % 2 === 0 ? "w-0.5" : "w-[1px]"
                      }`}
                    />
                  ))}
                </div>
                <p className="text-[10px] text-slate-600 uppercase tracking-widest font-semibold">
                  *{currentReceipt.receiptNumber}*
                </p>
                <p className="text-[10px] text-slate-500 italic">
                  {currentReceipt.notes || "Thank you for your patronage! Goods sold in good condition are not returnable."}
                </p>
              </div>
            </div>
          </div>

          {/* RIGHT: Customer Details & Actions */}
          <div className="no-print md:col-span-5 flex flex-col justify-between space-y-5">
            <div className="space-y-4">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Receipt Customization
              </h4>

              {/* Customer WhatsApp Number */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Customer WhatsApp Phone
                </label>
                <div className="relative flex items-center">
                  <Smartphone className="absolute left-3 h-4 w-4 text-emerald-600" />
                  <input
                    type="tel"
                    placeholder="e.g. 0802 345 6789 or +234..."
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 bg-white py-2 pl-9 pr-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-500">
                  Nigerian local prefix (080...) will auto-convert to +234.
                </p>
              </div>

              {/* Customer Name */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Customer Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Alhaji Musa"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 bg-white py-2 px-3 text-xs font-medium text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              {/* Payment Method Selector */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Payment Method
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {(["Cash", "Bank Transfer", "POS / Card", "Credit"] as PaymentMethod[]).map(
                    (pm) => (
                      <button
                        key={pm}
                        type="button"
                        onClick={() => setPaymentMethod(pm)}
                        className={`flex items-center gap-1.5 rounded-xl border p-2 text-xs font-semibold transition-all ${
                          paymentMethod === pm
                            ? "border-emerald-500 bg-emerald-50 text-emerald-900 dark:border-emerald-500 dark:bg-emerald-950/40 dark:text-emerald-300"
                            : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                        }`}
                      >
                        {pm === "Cash" && <Banknote className="h-3.5 w-3.5 text-emerald-600" />}
                        {pm === "POS / Card" && <CreditCard className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                        {pm === "Bank Transfer" && <Building2 className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                        {pm === "Credit" && <Smartphone className="h-3.5 w-3.5 text-slate-900 dark:text-white" />}
                        <span>{pm}</span>
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2.5 pt-4 border-t border-slate-100 dark:border-slate-800">
              {/* WhatsApp & SMS Share Buttons */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleWhatsAppShare}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2.5 text-xs font-bold text-white shadow-md hover:bg-emerald-700 active:scale-95 transition-all"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={handleSmsShare}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-3 py-2.5 text-xs font-bold text-white shadow-md hover:bg-black active:scale-95 transition-all dark:bg-slate-800 dark:hover:bg-slate-700"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>SMS Receipt</span>
                </button>
              </div>

              {/* Print Receipt Button */}
              <button
                type="button"
                onClick={handlePrint}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-xs font-bold text-slate-800 shadow-sm hover:bg-slate-50 active:scale-95 transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
              >
                <Printer className="h-4 w-4 text-slate-600 dark:text-slate-300" />
                <span>Standard Print (Ctrl + P)</span>
              </button>

              {/* Direct Bluetooth / Android RawBT Thermal Slip Button */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleRawBTPrint}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-200 active:scale-95 transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                  title="Direct print to Android RawBT service"
                >
                  <Smartphone className="h-3.5 w-3.5" />
                  <span>RawBT POS</span>
                </button>

                <button
                  type="button"
                  onClick={handleBluetoothPrint}
                  disabled={btPrinting}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2 text-xs font-bold text-slate-800 hover:bg-slate-200 active:scale-95 transition-all dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700 disabled:opacity-50"
                  title="Pair directly via Web Bluetooth"
                >
                  <Bluetooth className="h-3.5 w-3.5 text-emerald-600" />
                  <span>{btPrinting ? "Connecting..." : "Bluetooth"}</span>
                </button>
              </div>

              {btError && (
                <div className="rounded-xl border border-slate-300 bg-slate-100 p-2.5 text-[11px] text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-white">
                  <div className="flex items-start justify-between gap-1">
                    <p className="font-semibold text-slate-900 dark:text-white">Bluetooth Status</p>
                    <button
                      type="button"
                      onClick={() => setBtError(null)}
                      className="text-slate-500 hover:text-black dark:hover:text-white text-xs font-bold px-1"
                    >
                      ×
                    </button>
                  </div>
                  <p className="mt-0.5 leading-snug">{btError}</p>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                {/* Copy Text Button */}
                <button
                  type="button"
                  onClick={handleCopyText}
                  className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition-colors"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-600">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Text</span>
                    </>
                  )}
                </button>

                {/* Web Share (Mobile) */}
                {canShare ? (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition-colors"
                  >
                    <Share2 className="h-3.5 w-3.5" />
                    <span>Share...</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onClose}
                    className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300 transition-colors"
                  >
                    <span>Done</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
