"use client";

import { useEffect, useRef } from "react";
import { playScanBeep } from "@/lib/audio/beep";

interface UseHardwareBarcodeScannerOptions {
  onScan: (barcode: string) => void;
  enabled?: boolean;
  minBarcodeLength?: number;
  maxKeystrokeIntervalMs?: number;
}

/**
 * Listens for rapid input sequences from handheld USB / Bluetooth barcode scanners
 * commonly used in supermarket checkout counters and cash registers.
 */
export function useHardwareBarcodeScanner({
  onScan,
  enabled = true,
  minBarcodeLength = 3,
  maxKeystrokeIntervalMs = 60,
}: UseHardwareBarcodeScannerOptions) {
  const bufferRef = useRef<string>("");
  const lastKeyTimeRef = useRef<number>(0);

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't intercept control keys or function keys
      if (e.ctrlKey || e.altKey || e.metaKey) return;

      const currentTime = performance.now();
      const interval = currentTime - lastKeyTimeRef.current;
      lastKeyTimeRef.current = currentTime;

      // When Enter is pressed, check if we accumulated a fast barcode sequence
      if (e.key === "Enter") {
        const barcode = bufferRef.current.trim();
        bufferRef.current = "";

        if (barcode.length >= minBarcodeLength) {
          // If the focus was on a generic button or body, prevent default form submission
          const activeTag = document.activeElement?.tagName.toLowerCase();
          if (activeTag !== "textarea") {
            e.preventDefault();
          }

          playScanBeep();
          onScan(barcode);
        }
        return;
      }

      // Printable single character keys
      if (e.key.length === 1) {
        // If typing speed is slower than scanner threshold, reset buffer (it was a human typing)
        if (interval > maxKeystrokeIntervalMs && bufferRef.current.length > 0) {
          bufferRef.current = "";
        }

        bufferRef.current += e.key;

        // Auto-clear buffer if it gets too long without an Enter key
        if (bufferRef.current.length > 80) {
          bufferRef.current = "";
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [enabled, minBarcodeLength, maxKeystrokeIntervalMs, onScan]);
}
