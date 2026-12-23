"use client";

import React, { useEffect, useRef, useState, useCallback } from "react";
import { 
  X, 
  Camera, 
  Flashlight, 
  RefreshCw, 
  AlertCircle, 
  Barcode as BarcodeIcon, 
  QrCode,
  CheckCircle2,
  Keyboard
} from "lucide-react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { playScanBeep } from "@/lib/audio/beep";

interface BarcodeScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onScan: (barcode: string) => void;
  title?: string;
  subtitle?: string;
}

export function BarcodeScannerModal({
  isOpen,
  onClose,
  onScan,
  title = "Scan Supermarket Barcode or QR Code",
  subtitle = "Point your camera at the product barcode or QR code",
}: BarcodeScannerModalProps) {
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  const [hasTorch, setHasTorch] = useState(false);
  const [cameraFacing, setCameraFacing] = useState<"environment" | "user">("environment");
  const [isScanning, setIsScanning] = useState(false);
  const [lastScanned, setLastScanned] = useState<string | null>(null);
  const [manualCode, setManualCode] = useState("");
  const [showManualInput, setShowManualInput] = useState(false);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const scanLockRef = useRef(false);
  const readerElementId = "dwsa-barcode-scanner-view";

  const handleScanSuccess = useCallback(
    (decodedText: string) => {
      if (scanLockRef.current) return;
      scanLockRef.current = true;

      // Audio feedback & haptic vibration
      playScanBeep();
      if (typeof navigator !== "undefined" && navigator.vibrate) {
        navigator.vibrate([60]);
      }

      setLastScanned(decodedText);

      // Deliver decoded barcode
      onScan(decodedText.trim());

      // Cooldown to prevent multi-scan
      setTimeout(() => {
        scanLockRef.current = false;
      }, 1200);
    },
    [onScan]
  );

  const startScanner = useCallback(
    async (facingMode: "environment" | "user") => {
      setErrorMessage(null);
      setIsScanning(false);

      try {
        if (scannerRef.current) {
          try {
            await scannerRef.current.stop();
          } catch {
            // Scanner was not running
          }
        }

        const scanner = new Html5Qrcode(readerElementId, {
          formatsToSupport: [
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.EAN_8,
            Html5QrcodeSupportedFormats.UPC_A,
            Html5QrcodeSupportedFormats.UPC_E,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.CODE_39,
            Html5QrcodeSupportedFormats.CODE_93,
            Html5QrcodeSupportedFormats.ITF,
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.DATA_MATRIX,
          ],
          verbose: false,
          experimentalFeatures: {
            useBarCodeDetectorIfSupported: true,
          },
        });

        scannerRef.current = scanner;

        // Config optimized for retail packaging and handheld scanning
        const config = {
          fps: 15,
          qrbox: (viewfinderWidth: number, viewfinderHeight: number) => {
            const minDim = Math.min(viewfinderWidth, viewfinderHeight);
            const width = Math.floor(minDim * 0.85);
            // Rectangular area is ideal for 1D barcodes while still framing QR codes
            const height = Math.floor(width * 0.65);
            return { width, height };
          },
          aspectRatio: 1.0,
        };

        await scanner.start(
          { facingMode },
          config,
          (decodedText) => handleScanSuccess(decodedText),
          () => {
            // Frame callback (no barcode found in frame)
          }
        );

        setIsScanning(true);

        // Check if flashlight / torch is supported
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          const track = (scanner as any).getRunningTrackCameraCapabilities?.();
          if (track?.torchFeature?.isSupported?.()) {
            setHasTorch(true);
          }
        } catch {
          setHasTorch(false);
        }
      } catch (err: unknown) {
        console.warn("[BarcodeScanner] Camera init error:", err);
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("NotAllowedError") || msg.includes("Permission denied")) {
          setErrorMessage(
            "Camera permission was denied. Please allow camera access in your browser settings to scan barcodes."
          );
        } else if (msg.includes("NotFoundError") || msg.includes("No device found")) {
          setErrorMessage("No camera was detected on this device. You can type the barcode manually below.");
        } else {
          setErrorMessage("Could not start camera scanner. You can enter the barcode number manually below.");
        }
        setIsScanning(false);
      }
    },
    [handleScanSuccess]
  );

  const stopScanner = useCallback(async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        await scannerRef.current.clear();
      } catch {
        // Ignore stop error
      }
      scannerRef.current = null;
    }
    setIsScanning(false);
    setTorchOn(false);
    setHasTorch(false);
  }, []);

  // Toggle Torch
  const toggleTorch = async () => {
    if (!scannerRef.current || !hasTorch) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const track = (scannerRef.current as any).getRunningTrackCameraCapabilities?.();
      if (track?.torchFeature?.isSupported?.()) {
        const nextState = !torchOn;
        await track.torchFeature.apply(nextState);
        setTorchOn(nextState);
      }
    } catch (err) {
      console.warn("Could not toggle torch:", err);
    }
  };

  // Flip Camera
  const flipCamera = () => {
    const nextMode = cameraFacing === "environment" ? "user" : "environment";
    setCameraFacing(nextMode);
    startScanner(nextMode);
  };

  useEffect(() => {
    if (isOpen) {
      setLastScanned(null);
      scanLockRef.current = false;
      // Start after modal mount animation completes
      const timer = setTimeout(() => {
        startScanner(cameraFacing);
      }, 150);
      return () => clearTimeout(timer);
    } else {
      stopScanner();
    }
  }, [isOpen, cameraFacing, startScanner, stopScanner]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = manualCode.trim();
    if (!clean) return;
    playScanBeep();
    onScan(clean);
    setManualCode("");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative w-full max-w-md rounded-3xl bg-slate-900 border border-slate-800 text-white shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 border-b border-slate-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl bg-emerald-500/20 p-2 text-emerald-400">
              <BarcodeIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white leading-tight">{title}</h3>
              <p className="text-[11px] text-slate-400">{subtitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
            aria-label="Close Scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Viewfinder Area */}
        <div className="relative flex-1 bg-black flex flex-col items-center justify-center min-h-[300px] overflow-hidden">
          {/* HTML5 QR Code Mount Element */}
          <div
            id={readerElementId}
            className="w-full h-full [&_video]:w-full [&_video]:h-full [&_video]:object-cover"
          />

          {/* Animated Supermarket Laser Overlay (while scanning) */}
          {isScanning && !errorMessage && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
              {/* Target Aim Reticle */}
              <div className="relative w-72 h-44 rounded-2xl border-2 border-emerald-500/60 shadow-[0_0_20px_rgba(16,185,129,0.3)] flex items-center justify-center overflow-hidden">
                {/* Laser scan beam */}
                <div className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-red-500 to-transparent shadow-[0_0_12px_#ef4444] animate-pulse transition-all" />

                {/* Corner guide brackets */}
                <div className="absolute top-2 left-2 w-4 h-4 border-t-2 border-l-2 border-emerald-400" />
                <div className="absolute top-2 right-2 w-4 h-4 border-t-2 border-r-2 border-emerald-400" />
                <div className="absolute bottom-2 left-2 w-4 h-4 border-b-2 border-l-2 border-emerald-400" />
                <div className="absolute bottom-2 right-2 w-4 h-4 border-b-2 border-r-2 border-emerald-400" />

                <span className="text-[10px] uppercase font-bold tracking-widest text-emerald-300/80 bg-black/40 px-2 py-0.5 rounded-full backdrop-blur-xs">
                  Align Barcode / QR
                </span>
              </div>
            </div>
          )}

          {/* Camera Controls Bar (Overlaid on camera feed) */}
          <div className="absolute top-3 right-3 flex items-center gap-1.5 z-20">
            {hasTorch && (
              <button
                type="button"
                onClick={toggleTorch}
                className={`rounded-xl p-2 backdrop-blur-md transition-all ${
                  torchOn ? "bg-amber-400 text-black font-bold" : "bg-black/50 text-white hover:bg-black/70"
                }`}
                title="Toggle Torch / Flashlight"
              >
                <Flashlight className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={flipCamera}
              className="rounded-xl p-2 bg-black/50 text-white hover:bg-black/70 backdrop-blur-md transition-all"
              title="Switch Camera"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>

          {/* Error Message Display */}
          {errorMessage && (
            <div className="absolute inset-0 bg-slate-900 p-6 flex flex-col items-center justify-center text-center z-10 space-y-3">
              <AlertCircle className="h-10 w-10 text-amber-400" />
              <p className="text-xs text-slate-300 max-w-xs leading-relaxed">{errorMessage}</p>
              <button
                type="button"
                onClick={() => startScanner(cameraFacing)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 shadow-sm"
              >
                <Camera className="h-4 w-4" />
                <span>Retry Camera</span>
              </button>
            </div>
          )}

          {/* Last Scanned Feedback Toast */}
          {lastScanned && (
            <div className="absolute bottom-3 left-4 right-4 z-20 flex items-center justify-between rounded-xl bg-emerald-600/95 px-3 py-2 text-xs font-bold text-white backdrop-blur-md shadow-lg border border-emerald-400/40 animate-in fade-in slide-in-from-bottom duration-150">
              <div className="flex items-center gap-2 truncate">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span className="truncate">Scanned: {lastScanned}</span>
              </div>
              <span className="text-[10px] text-emerald-200 uppercase font-extrabold shrink-0">Captured</span>
            </div>
          )}
        </div>

        {/* Modal Footer & Manual Barcode Input Fallback */}
        <div className="p-4 border-t border-slate-800 bg-slate-900/95 space-y-3 shrink-0">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400 text-[11px] flex items-center gap-1.5">
              <QrCode className="h-3.5 w-3.5 text-emerald-400" />
              <span>Supports EAN-13, UPC, Code-128 &amp; QR</span>
            </span>
            <button
              type="button"
              onClick={() => setShowManualInput(!showManualInput)}
              className="text-[11px] font-semibold text-emerald-400 hover:text-emerald-300 flex items-center gap-1 transition-colors"
            >
              <Keyboard className="h-3 w-3" />
              <span>{showManualInput ? "Hide Keyboard" : "Type Barcode"}</span>
            </button>
          </div>

          {showManualInput && (
            <form onSubmit={handleManualSubmit} className="flex gap-2">
              <input
                type="text"
                placeholder="e.g. 6151100012345"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                autoFocus
                className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!manualCode.trim()}
                className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500 disabled:opacity-40 transition-all shrink-0"
              >
                Submit
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
