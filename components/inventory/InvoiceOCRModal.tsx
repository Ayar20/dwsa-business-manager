"use client";

import React, { useState } from "react";
import {
  X,
  Camera,
  Sparkles,
  Loader2,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import { bulkImportProductsFromInvoice } from "@/app/actions/products";

interface InvoiceItemRow {
  name: string;
  quantity: number;
  unitCost: number;
  unitPrice: number;
  category: string;
  expiryDate?: string;
}

interface InvoiceOCRModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImported: () => void;
}

export function InvoiceOCRModal({
  isOpen,
  onClose,
  onImported,
}: InvoiceOCRModalProps) {
  const [scanning, setScanning] = useState(false);
  const [importing, setImporting] = useState(false);
  const [items, setItems] = useState<InvoiceItemRow[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  if (!isOpen) return null;

  /** Compress & resize image client-side so it always stays well below Groq's 4MB base64 limit */
  const compressImageToJpeg = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("File read failed"));
      reader.onload = () => {
        const img = new window.Image();
        img.onerror = () => resolve(String(reader.result || ""));
        img.onload = () => {
          const maxDim = 1400;
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          if (!ctx) {
            resolve(String(reader.result || ""));
            return;
          }
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.85));
        };
        img.src = String(reader.result || "");
      };
      reader.readAsDataURL(file);
    });
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setError("");
    setNotice("");
    setScanning(true);

    try {
      const compressedDataUrl = await compressImageToJpeg(file);
      setPreviewUrl(compressedDataUrl);

      const res = await fetch("/api/ai/scan-invoice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageBase64: compressedDataUrl,
          mimeType: "image/jpeg",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not scan invoice.");
      } else {
        if (data.message) setNotice(data.message);
        if (Array.isArray(data.items) && data.items.length > 0) {
          setItems(data.items);
          if (data.provider) {
            const fallbackNote = data.fallbackReason ? ` (Primary fallback: ${data.fallbackReason})` : "";
            setNotice(
              `Extracted ${data.items.length} item(s) using ${data.provider}. Review below and click "Import & Restock Inventory".${fallbackNote}`
            );
          }
        } else if (items.length === 0) {
          setItems([
            { name: "", quantity: 1, unitCost: 0, unitPrice: 0, category: "Dairy & Provisions" },
          ]);
        }
      }
    } catch {
      setError("Network error scanning invoice.");
    } finally {
      setScanning(false);
    }
  };

  const addEmptyRow = () => {
    setItems((prev) => [
      ...prev,
      { name: "", quantity: 1, unitCost: 0, unitPrice: 0, category: "Dairy & Provisions" },
    ]);
  };

  const updateRow = (idx: number, field: keyof InvoiceItemRow, value: string | number) => {
    setItems((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [field]: value } : row))
    );
  };

  const removeRow = (idx: number) => {
    setItems((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleImport = async () => {
    const valid = items.filter((i) => i.name.trim().length > 0 && i.quantity > 0);
    if (valid.length === 0) {
      setError("Add at least one valid product row before importing.");
      return;
    }

    setImporting(true);
    setError("");
    const res = await bulkImportProductsFromInvoice(valid);
    setImporting(false);

    if (res.success) {
      onImported();
      onClose();
      setItems([]);
      setPreviewUrl(null);
    } else {
      setError(res.error || "Failed to import items.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/65 backdrop-blur-xs animate-in fade-in">
      <div className="w-full max-w-3xl rounded-3xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900 max-h-[90dvh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-purple-100 p-2 text-purple-700 dark:bg-purple-950 dark:text-purple-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                Snap &amp; Ingest Supplier Invoice (AI OCR)
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Upload a photo of a paper supplier invoice to auto-populate stock &amp; cost prices
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Body */}
        <div className="mt-4 space-y-4 overflow-y-auto flex-1 min-h-0 pr-1 text-xs">
          {/* Upload / Camera Dropzone */}
          <label className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-purple-300 bg-purple-50/40 p-5 text-center cursor-pointer hover:bg-purple-50 transition-colors dark:border-purple-900/60 dark:bg-purple-950/10">
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />
            {scanning ? (
              <div className="flex flex-col items-center gap-2 text-purple-700 dark:text-purple-300">
                <Loader2 className="h-7 w-7 animate-spin" />
                <span className="font-bold">AI is reading invoice items &amp; prices...</span>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-1.5">
                <Camera className="h-7 w-7 text-purple-600 dark:text-purple-400" />
                <span className="font-bold text-slate-900 dark:text-slate-100">
                  {previewUrl ? "Tap to scan another invoice photo" : "Tap to Snap or Upload Supplier Invoice"}
                </span>
                <span className="text-[11px] text-slate-500">
                  Supports JPG, PNG, WebP receipts &amp; distributor waybills
                </span>
              </div>
            )}
          </label>

          {notice && (
            <div className="flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-amber-800 border border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl bg-red-50 p-3 text-red-700 border border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-900">
              <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {/* Editable Review Table */}
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-slate-800 dark:text-slate-200">
                Extracted / Bulk Restock Items ({items.length})
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={addEmptyRow}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Row</span>
                </button>
                {items.length > 0 && (
                  <button
                    type="button"
                    disabled={importing}
                    onClick={handleImport}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {importing ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                    <span>Import &amp; Restock ({items.length})</span>
                  </button>
                )}
              </div>
            </div>

            {items.length > 0 && (
              <div className="space-y-2">
                {items.map((row, idx) => (
                  <div
                    key={idx}
                    className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-xl border border-slate-200 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] text-slate-400 mb-0.5">Product Name</label>
                      <input
                        type="text"
                        value={row.name}
                        onChange={(e) => updateRow(idx, "name", e.target.value)}
                        placeholder="e.g. Peak Milk 400g"
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-0.5">Qty</label>
                      <input
                        type="number"
                        min="1"
                        value={row.quantity}
                        onChange={(e) => updateRow(idx, "quantity", parseInt(e.target.value || "1", 10))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] text-slate-400 mb-0.5">Unit Cost (₦)</label>
                      <input
                        type="number"
                        min="0"
                        value={row.unitCost}
                        onChange={(e) => updateRow(idx, "unitCost", parseFloat(e.target.value || "0"))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-white"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] text-slate-400 mb-0.5">Selling Price (₦)</label>
                      <input
                        type="number"
                        min="0"
                        value={row.unitPrice}
                        onChange={(e) => updateRow(idx, "unitPrice", parseFloat(e.target.value || "0"))}
                        className="w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-bold text-emerald-700 dark:border-slate-700 dark:bg-slate-950 dark:text-emerald-400"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end pt-3 sm:pt-0">
                      <button
                        type="button"
                        onClick={() => removeRow(idx)}
                        className="p-1.5 text-slate-400 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={importing || items.length === 0}
            onClick={handleImport}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2 text-xs font-bold text-white shadow-md hover:bg-emerald-700 disabled:opacity-50"
          >
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            <span>Import &amp; Restock Inventory</span>
          </button>
        </div>
      </div>
    </div>
  );
}
