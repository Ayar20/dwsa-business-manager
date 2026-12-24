"use client";

import React, { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { ShieldCheck, ShieldOff, Loader2, AlertCircle, CheckCircle2, KeyRound } from "lucide-react";
import {
  getTwoFactorStatus,
  beginTwoFactorEnrollment,
  confirmTwoFactorEnrollment,
  disableTwoFactor,
  type TwoFactorStatus,
} from "@/app/actions/two-factor";

/**
 * Account security: TOTP two-factor enrolment for the signed-in user.
 * The secret/QR is shown once during enrolment; recovery codes are shown
 * once after confirmation and stored only as hashes on the server.
 */
export default function AccountSecurityPage() {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();

  const load = () => {
    getTwoFactorStatus().then(setStatus).catch(() =>
      setStatus({ success: false, error: "Unable to load security status." })
    );
  };
  useEffect(load, []);

  const begin = () => {
    setError(""); setMessage("");
    startTransition(async () => {
      const res = await beginTwoFactorEnrollment(password);
      if (!res.success || !res.secret || !res.otpauthUrl) {
        setError(res.error || "Unable to start enrolment.");
        return;
      }
      setSecret(res.secret);
      setQrDataUrl(await QRCode.toDataURL(res.otpauthUrl, { width: 220, margin: 1 }));
      setMessage("Scan the QR code with your authenticator app, then enter the 6-digit code it shows.");
    });
  };

  const confirm = () => {
    setError(""); setMessage("");
    startTransition(async () => {
      const res = await confirmTwoFactorEnrollment(code);
      if (!res.success) {
        setError(res.error || "Code did not match.");
        return;
      }
      setRecoveryCodes(res.recoveryCodes || []);
      setSecret(null); setQrDataUrl(null); setCode(""); setPassword("");
      setMessage("Two-factor authentication is now enabled for your account.");
      load();
    });
  };

  const disable = () => {
    setError(""); setMessage("");
    startTransition(async () => {
      const res = await disableTwoFactor({ password, code });
      if (!res.success) {
        setError(res.error || "Unable to disable 2FA.");
        return;
      }
      setCode(""); setPassword(""); setRecoveryCodes(null);
      setMessage("Two-factor authentication has been disabled.");
      load();
    });
  };

  const inputClass =
    "mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none focus:border-emerald-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
  const buttonClass =
    "inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-60";

  return (
    <div className="mx-auto max-w-2xl space-y-6 px-4 py-8">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 dark:text-white">
          <ShieldCheck className="h-5 w-5 text-emerald-600" /> Account Security
        </h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Two-factor authentication (2FA) adds a one-time code from your
          authenticator app on top of your password when you sign in.
        </p>
        <Link href="/settings" className="mt-2 inline-block text-xs font-semibold text-emerald-600 hover:underline">
          ← Back to Settings
        </Link>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> <span>{error}</span>
        </div>
      )}
      {message && (
        <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> <span>{message}</span>
        </div>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        {!status ? (
          <p className="flex items-center gap-2 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading security status…
          </p>
        ) : !status.success ? (
          <p className="text-sm text-slate-600 dark:text-slate-300">{status.error}</p>
        ) : status.envManaged ? (
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
            This is the platform superadmin account. Its two-factor
            authentication is controlled by the{" "}
            <code className="font-mono text-xs">SUPERADMIN_TOTP_SECRET</code>{" "}
            server environment variable and is currently{" "}
            <strong>{status.enabled ? "enabled" : "not set"}</strong>. Set it
            to a base32 TOTP secret in Vercel to require an authenticator
            code at superadmin sign-in.
          </p>
        ) : status.enabled && !recoveryCodes ? (
          <div className="space-y-4">
            <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-4 w-4" /> Two-factor authentication is enabled.
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Unused recovery codes remaining: {status.recoveryCodesRemaining ?? 0}.
              Each recovery code works once if you lose your authenticator.
            </p>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Current password
              <input type="password" autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} className={inputClass} />
            </label>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Authenticator or recovery code
              <input inputMode="text" autoComplete="one-time-code" value={code}
                onChange={(e) => setCode(e.target.value)} className={inputClass} />
            </label>
            <button type="button" onClick={disable} disabled={isPending || !password || !code}
              className="inline-flex items-center gap-2 rounded-xl border border-red-300 px-4 py-2.5 text-sm font-bold text-red-700 hover:bg-red-50 disabled:opacity-60 dark:border-red-800 dark:text-red-300 dark:hover:bg-red-950/40">
              <ShieldOff className="h-4 w-4" /> Disable two-factor authentication
            </button>
          </div>
        ) : recoveryCodes ? (
          <div className="space-y-3">
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <KeyRound className="h-4 w-4 text-emerald-600" /> Save your recovery codes now
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              They are shown only this once. Keep them somewhere safe — each
              one can sign you in once if you lose your authenticator app.
            </p>
            <ul className="grid grid-cols-2 gap-2 font-mono text-sm">
              {recoveryCodes.map((c) => (
                <li key={c} className="rounded-lg bg-slate-50 px-3 py-2 text-center dark:bg-slate-950">{c}</li>
              ))}
            </ul>
          </div>
        ) : secret ? (
          <div className="space-y-4">
            {qrDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={qrDataUrl} alt="QR code for authenticator app enrolment" className="mx-auto h-52 w-52 rounded-xl border border-slate-200 bg-white p-2" />
            )}
            <p className="text-center text-xs text-slate-500 dark:text-slate-400">
              Or enter this key manually:{" "}
              <code className="break-all font-mono font-bold text-slate-800 dark:text-slate-100">{secret}</code>
            </p>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              6-digit code from your authenticator app
              <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className={inputClass} />
            </label>
            <button type="button" onClick={confirm} disabled={isPending || code.length !== 6} className={buttonClass}>
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Confirm and enable 2FA
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Two-factor authentication is <strong>not enabled</strong> yet.
              You will need an authenticator app (for example Google
              Authenticator, Microsoft Authenticator or Authy).
            </p>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
              Confirm your current password to begin
              <input type="password" autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} className={inputClass} />
            </label>
            <button type="button" onClick={begin} disabled={isPending || !password} className={buttonClass}>
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Set up two-factor authentication
            </button>
          </div>
        )}
      </div>

      <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        Note for DWSA operations: 2FA secrets are encrypted with a key derived
        from the server session secret. If that secret is rotated, users must
        re-enrol 2FA.
      </p>
    </div>
  );
}
