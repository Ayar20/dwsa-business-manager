"use client";

import React, { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, AlertCircle, Loader2, ArrowRight } from "lucide-react";
import { verifyEmailToken } from "@/app/actions/auth";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token") || "";

  const [status, setStatus] = useState<"loading" | "success" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      setStatus("error");
      setMessage("Missing verification token.");
      return;
    }

    verifyEmailToken(token)
      .then((res) => {
        if (res.success) {
          setStatus("success");
          setMessage(
            res.email
              ? `Your admin email (${res.email}) has been confirmed!`
              : "Your admin email has been confirmed!"
          );
        } else {
          setStatus("error");
          setMessage(res.error || "Invalid or expired confirmation link.");
        }
      })
      .catch(() => {
        setStatus("error");
        setMessage("Unable to verify email right now.");
      });
  }, [token]);

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm text-center space-y-4 dark:border-slate-800 dark:bg-slate-900">
      {status === "loading" && (
        <div className="py-6 flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
          <p className="text-xs text-slate-500">Confirming your store email...</p>
        </div>
      )}

      {status === "success" && (
        <>
          <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Store Setup Confirmed!
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">{message}</p>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-3 text-xs font-bold text-white shadow hover:bg-emerald-700"
            >
              <span>Continue to Store</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </>
      )}

      {status === "error" && (
        <>
          <AlertCircle className="mx-auto h-14 w-14 text-red-500" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            Confirmation Link Expired
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">{message}</p>
          <div className="pt-2">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-6 py-3 text-xs font-bold text-white hover:bg-black dark:bg-white dark:text-slate-900"
            >
              <span>Go to Sign In</span>
            </Link>
          </div>
        </>
      )}
    </div>
  );
}

export default function VerifyEmailPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-slate-50 px-4 py-10 dark:bg-slate-950">
      <div className="w-full max-w-md">
        <Suspense fallback={<div className="text-center text-xs text-slate-400">Loading...</div>}>
          <VerifyEmailContent />
        </Suspense>
      </div>
    </div>
  );
}
