"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  X,
  CreditCard,
  Building2,
  ExternalLink,
  CheckCircle2,
  Loader2,
  Copy,
  Check,
  Smartphone,
  QrCode,
  ShieldCheck,
} from "lucide-react";
import {
  verifyAndSettlePOSSale,
  initiateDynamicTransferAccount,
  type InitiatePOSPaystackInput,
  type DynamicTransferDetails,
} from "@/app/actions/paystack-pos";
import type { ReceiptData } from "@/types/receipt";
import { formatCurrency } from "@/lib/utils";
import { playScanBeep } from "@/lib/audio/beep";

interface PaystackPOSModalProps {
  isOpen: boolean;
  onClose: () => void;
  reference: string;
  authorizationUrl?: string;
  amount: number;
  input: InitiatePOSPaystackInput;
  onSuccess: (receipt: ReceiptData) => void;
}

export function PaystackPOSModal({
  isOpen,
  onClose,
  reference,
  authorizationUrl,
  amount,
  input,
  onSuccess,
}: PaystackPOSModalProps) {
  const [activeReference, setActiveReference] = useState(reference);
  const [transferDetails, setTransferDetails] = useState<DynamicTransferDetails | null>(null);
  const [loadingTransfer, setLoadingTransfer] = useState(false);
  const [copiedAcct, setCopiedAcct] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    setActiveReference(reference);
    setTransferDetails(null);
    setIsSuccess(false);
    setErrorMessage("");
  }, [reference, isOpen]);

  useEffect(() => {
    if (!isOpen || !activeReference || isSuccess) return;

    let attempts = 0;
    const maxAttempts = 120; // Poll for 5 minutes (every 2.5s)

    const poll = async () => {
      attempts++;
      try {
        const res = await verifyAndSettlePOSSale(activeReference, input);
        if (res.success && res.isPaid && res.receipt) {
          setIsSuccess(true);
          playScanBeep();
          if (timerRef.current) clearInterval(timerRef.current);
          setTimeout(() => {
            onSuccess(res.receipt!);
            onClose();
          }, 1200);
        }
      } catch (err) {
        console.warn("[PaystackPOSModal] Polling check:", err);
      }

      if (attempts >= maxAttempts && timerRef.current) {
        clearInterval(timerRef.current);
      }
    };

    timerRef.current = setInterval(poll, 2500);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isOpen, activeReference, isSuccess, input, onSuccess, onClose]);

  const handleGenerateTransferAccount = async () => {
    setLoadingTransfer(true);
    setErrorMessage("");
    try {
      const res = await initiateDynamicTransferAccount(input);
      if (res.success && res.transfer && res.reference) {
        setTransferDetails(res.transfer);
        setActiveReference(res.reference);
      } else if (res.authorizationUrl) {
        setErrorMessage("Instant virtual account is not enabled on this Paystack key; use Paystack Checkout below.");
      } else {
        setErrorMessage(res.error || "Could not generate dynamic transfer account.");
      }
    } catch {
      setErrorMessage("Network error generating transfer account.");
    } finally {
      setLoadingTransfer(false);
    }
  };

  if (!isOpen) return null;

  const handleOpenCheckout = () => {
    if (!authorizationUrl) return;
    const width = 450;
    const height = 650;
    const left = window.screen.width / 2 - width / 2;
    const top = window.screen.height / 2 - height / 2;
    window.open(
      authorizationUrl,
      "PaystackPOSWindow",
      `width=${width},height=${height},top=${top},left=${left},status=no,toolbar=no,menubar=no`
    );
  };

  const handleManualVerify = async () => {
    setIsVerifying(true);
    setErrorMessage("");
    try {
      const res = await verifyAndSettlePOSSale(activeReference, input);
      if (res.success && res.isPaid && res.receipt) {
        setIsSuccess(true);
        playScanBeep();
        setTimeout(() => {
          onSuccess(res.receipt!);
          onClose();
        }, 1000);
      } else {
        setErrorMessage(res.error || "Payment not yet received from bank network.");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Verification error";
      setErrorMessage(msg);
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCopyLink = () => {
    if (authorizationUrl) {
      navigator.clipboard.writeText(authorizationUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-3xl bg-white p-5 shadow-2xl dark:bg-slate-900 border border-slate-200 dark:border-slate-800 animate-in fade-in zoom-in-95 duration-150 text-center">
        {/* Header */}
        <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 font-black text-xs">
              P
            </div>
            <div className="text-left">
              <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                Paystack Live Checkout
              </h3>
              <p className="text-[10px] text-slate-500">
                Card &bull; Bank Transfer &bull; USSD &bull; QR
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Success State */}
        {isSuccess ? (
          <div className="py-8 animate-in zoom-in-90 duration-200">
            <CheckCircle2 className="mx-auto h-16 w-16 text-emerald-500 animate-bounce" />
            <h4 className="mt-3 text-lg font-black text-slate-900 dark:text-white">
              Payment Confirmed!
            </h4>
            <p className="text-xs font-bold text-emerald-600 dark:text-emerald-400 mt-1">
              {formatCurrency(amount)} received via Paystack
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              Generating receipt and updating register shift...
            </p>
          </div>
        ) : (
          <div className="py-4 space-y-4">
            {/* Amount Banner */}
            <div>
              <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                Total Amount Due
              </span>
              <span className="text-3xl font-black text-slate-900 dark:text-white block mt-0.5">
                {formatCurrency(amount)}
              </span>
            </div>

            {/* Dynamic Virtual Bank Transfer Account Display */}
            {transferDetails ? (
              <div className="rounded-2xl border-2 border-emerald-500/40 bg-emerald-50/40 p-4 text-left space-y-2.5 dark:bg-emerald-950/20">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    <Building2 className="h-3.5 w-3.5" />
                    <span>One-Time Transfer Account</span>
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-600">
                    <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                    Auto-verifying
                  </span>
                </div>

                <div className="rounded-xl bg-white p-3 border border-emerald-200 dark:bg-slate-950 dark:border-emerald-900/50">
                  <div className="text-[10px] text-slate-400 uppercase font-semibold">{transferDetails.bankName}</div>
                  <div className="flex items-center justify-between gap-2 mt-0.5">
                    <span className="font-mono text-2xl font-black tracking-wider text-slate-900 dark:text-white">
                      {transferDetails.accountNumber}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(transferDetails.accountNumber);
                        setCopiedAcct(true);
                        setTimeout(() => setCopiedAcct(false), 2000);
                      }}
                      className="rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] font-bold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950 dark:text-emerald-300"
                    >
                      {copiedAcct ? "Copied!" : "Copy"}
                    </button>
                  </div>
                  <div className="text-[11px] font-medium text-slate-500 mt-1">
                    {transferDetails.accountName} &bull; Exact: <strong>{formatCurrency(amount)}</strong>
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 dark:border-blue-900/40 dark:bg-blue-950/20 space-y-2.5">
                <div className="relative flex items-center justify-center h-10 w-10 mx-auto">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-blue-400 opacity-50" />
                  <span className="relative inline-flex rounded-full h-8 w-8 bg-blue-600 text-white items-center justify-center font-bold text-xs shadow-md">
                    ₦
                  </span>
                </div>
                <p className="text-xs font-bold text-blue-900 dark:text-blue-300">
                  Listening for live customer payment...
                </p>
                <button
                  type="button"
                  onClick={handleGenerateTransferAccount}
                  disabled={loadingTransfer}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60 transition-colors"
                >
                  {loadingTransfer ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Building2 className="h-3.5 w-3.5" />
                  )}
                  <span>Show Dynamic Bank Transfer Account</span>
                </button>
              </div>
            )}

            {/* Error notice if manual check failed */}
            {errorMessage && (
              <div className="rounded-xl bg-amber-50 p-2.5 text-xs font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-400 border border-amber-200 dark:border-amber-900">
                {errorMessage}
              </div>
            )}

            {/* Action Buttons */}
            <div className="space-y-2">
              <button
                type="button"
                onClick={handleOpenCheckout}
                className="w-full flex items-center justify-center gap-2 rounded-xl bg-blue-600 py-3 text-xs font-bold text-white shadow-md hover:bg-blue-700 active:scale-95 transition-all"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Open Paystack Customer Screen</span>
              </button>

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800 dark:text-slate-300"
                >
                  {copied ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                      <span className="text-emerald-600">Copied!</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleManualVerify}
                  disabled={isVerifying}
                  className="flex-1 flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white py-2 text-xs font-bold text-slate-800 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-200 disabled:opacity-50"
                >
                  {isVerifying ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-600" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                  )}
                  <span>Check Status</span>
                </button>
              </div>
            </div>

            {/* Reference */}
            <div className="text-[10px] text-slate-400 font-mono pt-1">
              Ref: {activeReference}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
