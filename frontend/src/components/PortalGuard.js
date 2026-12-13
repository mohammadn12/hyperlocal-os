"use client";

import React, { useState } from "react";
import Link from "next/link";
import { KeyRound, Lock, ShieldCheck } from "lucide-react";
import { useOS } from "@/context/OSContext";

const ROLE_TITLES = {
  merchant: "Merchant Voice OS",
  rider: "Rider Live Radar",
  admin: "Global Admin HQ",
};

export default function PortalGuard({ requiredRole, children }) {
  const { apiBaseUrl, regionCode, authUser, loginWithToken, themeMode } = useOS();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const isSunlight = themeMode === "sunlight";
  const hasAccess = authUser?.role === requiredRole;

  if (hasAccess) {
    return <>{children}</>;
  }

  const handleInstantDemoLogin = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/demo-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: requiredRole, region_code: regionCode }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Demo login failed");
      loginWithToken(data.access_token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not authenticate");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg py-12">
      <div
        className={`rounded-3xl border p-8 text-center shadow-2xl ${
          isSunlight
            ? "border-slate-900/20 bg-white text-slate-950"
            : "border-white/15 bg-slate-900/85 text-slate-100 backdrop-blur-xl"
        }`}
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-400">
          <Lock className="h-7 w-7" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold">
          {ROLE_TITLES[requiredRole] || "Protected Portal"}
        </h1>
        <p className="mt-2 text-sm opacity-75">
          This dedicated portal requires an authenticated{" "}
          <strong className="uppercase text-emerald-400">{requiredRole}</strong> JWT
          session. Customers never see this route in production.
        </p>

        {authUser && authUser.role !== requiredRole && (
          <p className="mt-3 rounded-xl bg-amber-500/15 px-3 py-2 text-xs font-semibold text-amber-400">
            Currently signed in as {authUser.name} ({authUser.role}). Sign in as{" "}
            {requiredRole} to continue.
          </p>
        )}

        {error && (
          <p className="mt-3 text-xs font-semibold text-rose-400">{error}</p>
        )}

        <div className="mt-6 flex flex-col gap-3">
          <button
            type="button"
            disabled={loading}
            onClick={handleInstantDemoLogin}
            className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 text-sm font-extrabold text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            <KeyRound className="h-4 w-4" />
            {loading
              ? "Issuing JWT..."
              : `1-Click Demo Sign In as ${requiredRole.toUpperCase()} (${regionCode})`}
          </button>

          <div className="flex items-center justify-center gap-4 pt-2 text-xs opacity-75">
            <Link href="/" className="underline hover:text-emerald-400">
              Back to Customer Storefront
            </Link>
            <span>•</span>
            <Link href="/demo" className="inline-flex items-center gap-1 underline hover:text-emerald-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Open Demo Hub
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
