"use client";

import React, { useState, useCallback } from "react";
import { Bluetooth, BluetoothOff, Printer, Loader2 } from "lucide-react";
import {
  connectBluetoothPrinter,
  printReceipt,
  type BluetoothPrinterDevice,
  type PrintReceiptData,
} from "@/lib/bluetooth/thermalPrinter";
import { cn } from "@/lib/utils";

interface BluetoothPrintButtonProps {
  receiptData: PrintReceiptData | null;
  className?: string;
}

export function BluetoothPrintButton({
  receiptData,
  className,
}: BluetoothPrintButtonProps) {
  const [printer, setPrinter] = useState<BluetoothPrinterDevice | null>(null);
  const [status, setStatus] = useState<
    "idle" | "connecting" | "printing" | "success" | "error"
  >("idle");
  const [errorMsg, setErrorMsg] = useState("");

  const handleConnect = useCallback(async () => {
    setStatus("connecting");
    setErrorMsg("");
    try {
      const device = await connectBluetoothPrinter();
      setPrinter(device);
      setStatus("idle");

      // Auto-disconnect notification when device disconnects
      device.device.addEventListener("gattserverdisconnected", () => {
        setPrinter(null);
        setStatus("idle");
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Could not connect to printer";
      setErrorMsg(msg);
      setStatus("error");
      setTimeout(() => setStatus("idle"), 4000);
    }
  }, []);

  const handlePrint = useCallback(async () => {
    if (!printer || !receiptData) return;
    setStatus("printing");
    setErrorMsg("");
    try {
      await printReceipt(printer.characteristic, receiptData);
      setStatus("success");
      setTimeout(() => setStatus("idle"), 3000);
    } catch (err: unknown) {
      const msg =
        err instanceof Error ? err.message : "Print failed";
      setErrorMsg(msg);
      setStatus("error");
      // Printer may have disconnected
      setPrinter(null);
      setTimeout(() => setStatus("idle"), 4000);
    }
  }, [printer, receiptData]);

  const isConnected = printer !== null;

  if (status === "connecting") {
    return (
      <button
        disabled
        className={cn(
          "flex items-center gap-2 rounded-lg bg-blue-600/20 px-3 py-2 text-sm font-medium text-blue-400 border border-blue-500/30",
          className
        )}
      >
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Connecting…</span>
      </button>
    );
  }

  if (status === "printing") {
    return (
      <button
        disabled
        className={cn(
          "flex items-center gap-2 rounded-lg bg-emerald-600/20 px-3 py-2 text-sm font-medium text-emerald-400 border border-emerald-500/30",
          className
        )}
      >
        <Loader2 className="h-4 w-4 animate-spin" />
        <span>Printing…</span>
      </button>
    );
  }

  if (status === "success") {
    return (
      <button
        disabled
        className={cn(
          "flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium text-white",
          className
        )}
      >
        <Printer className="h-4 w-4" />
        <span>Printed ✓</span>
      </button>
    );
  }

  if (status === "error") {
    return (
      <button
        onClick={handleConnect}
        className={cn(
          "flex items-center gap-2 rounded-lg bg-red-600/20 px-3 py-2 text-sm font-medium text-red-400 border border-red-500/30",
          className
        )}
        title={errorMsg}
      >
        <BluetoothOff className="h-4 w-4" />
        <span>Retry Connect</span>
      </button>
    );
  }

  if (isConnected) {
    return (
      <button
        onClick={handlePrint}
        disabled={!receiptData}
        className={cn(
          "flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 active:scale-95 transition-all disabled:opacity-50",
          className
        )}
        title={`Printer: ${printer.device.name ?? "Bluetooth Printer"}`}
      >
        <Printer className="h-4 w-4" />
        <span>Print Receipt</span>
      </button>
    );
  }

  // Not connected — show connect button
  return (
    <button
      onClick={handleConnect}
      className={cn(
        "flex items-center gap-2 rounded-lg bg-zinc-700 px-3 py-2 text-sm font-medium text-zinc-300 hover:bg-zinc-600 hover:text-white active:scale-95 transition-all border border-zinc-600",
        className
      )}
      title="Connect to Bluetooth thermal printer"
    >
      <Bluetooth className="h-4 w-4" />
      <span>BT Printer</span>
    </button>
  );
}
