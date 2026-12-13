"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bike,
  Clock,
  Globe,
  Hand,
  KeyRound,
  LayoutGrid,
  LogOut,
  Moon,
  Radio,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Sun,
  WifiOff,
  X,
} from "lucide-react";
import { useOS } from "@/context/OSContext";

const PORTAL_META = {
  "/": { label: "Customer Storefront", icon: ShoppingBag, accent: "text-emerald-400" },
  "/merchant": { label: "Merchant Voice OS", icon: Store, accent: "text-amber-400" },
  "/merchant/register": { label: "Merchant Onboarding", icon: Store, accent: "text-amber-400" },
  "/rider": { label: "Rider Live Radar", icon: Bike, accent: "text-cyan-400" },
  "/admin": { label: "Global Admin HQ", icon: ShieldCheck, accent: "text-purple-400" },
  "/demo": { label: "Interactive Demo Hub", icon: LayoutGrid, accent: "text-emerald-400" },
};

const DEMO_ACCOUNTS = [
  { label: "Riyadh Customer", phone: "+966-55-333-4401" },
  { label: "Riyadh Merchant", phone: "+966-50-111-2201" },
  { label: "Riyadh Rider", phone: "+966-54-777-8801" },
  { label: "Global Admin", phone: "+1-555-000-0001" },
];

export default function TopBar() {
  const pathname = usePathname() || "/";
  const {
    apiBaseUrl,
    regionCode,
    setRegionCode,
    regions,
    activeRegion,
    themeMode,
    toggleThemeMode,
    accessibilityMode,
    toggleAccessibilityMode,
    wsConnected,
    isOnline,
    offlineQueueCount,
    syncOfflineQueue,
    authUser,
    loginWithToken,
    logout,
  } = useOS();

  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [phoneInput, setPhoneInput] = useState("+966-55-333-4401");
  const [otpInput, setOtpInput] = useState("");
  const [demoOtpHint, setDemoOtpHint] = useState("");
  const [authError, setAuthError] = useState("");

  const isSunlight = themeMode === "sunlight";
  const isEasyMode = accessibilityMode === "easy_icon_mode";
  const portal = PORTAL_META[pathname] || PORTAL_META["/"];
  const PortalIcon = portal.icon;

  const handleRequestOtp = async (phoneOverride) => {
    const targetPhone = (phoneOverride || phoneInput).trim();
    setPhoneInput(targetPhone);
    setAuthError("");
    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/request-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: targetPhone }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "OTP request failed");
      setDemoOtpHint(data.demo_otp);
      setOtpInput(data.demo_otp);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Could not send OTP");
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setAuthError("");
    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: phoneInput.trim(), otp: otpInput.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "OTP verification failed");
      loginWithToken(data.access_token, data.user);
      setAuthModalOpen(false);
      setDemoOtpHint("");
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : "Verification failed");
    }
  };

  return (
    <header
      className={`sm:sticky sm:top-0 z-40 border-b transition-colors ${
        isSunlight
          ? "border-slate-900/20 bg-white/95 text-slate-950 backdrop-blur-md"
          : "border-white/10 bg-slate-950/85 text-slate-100 backdrop-blur-xl"
      }`}
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        {/* Left: Brand + Active Portal Context (Strictly Isolated — No Cross-Role Clutter!) */}
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 font-black text-slate-950 shadow-lg">
              HO
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-base font-extrabold tracking-tight">
                  hyperlocal-os
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 text-[11px] font-bold ${portal.accent}`}
                >
                  <PortalIcon className="h-3.5 w-3.5" />
                  {portal.label}
                </span>
                <span
                  title={wsConnected ? "Real-time WebSocket live" : "Reconnecting WebSocket"}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                    wsConnected
                      ? "bg-emerald-500/20 text-emerald-400"
                      : "bg-slate-500/20 text-slate-400"
                  }`}
                >
                  <Radio className="h-3 w-3" />
                  {wsConnected ? "LIVE" : "SYNC"}
                </span>
              </div>
              {pathname === "/" ? (
                <p className="flex items-center gap-1 text-xs opacity-75">
                  <Clock className="h-3 w-3 text-emerald-400" />
                  Delivering in ~12 mins • {activeRegion.region_name}
                </p>
              ) : (
                <p className="text-xs opacity-70">
                  {activeRegion.flag} {activeRegion.region_name} • {activeRegion.direction.toUpperCase()} •{" "}
                  {activeRegion.currency_code}
                </p>
              )}
            </div>
          </Link>
        </div>

        {/* Right: Region Pill + Theme + Easy Icon + Offline Queue + Auth + Discreet Demo Hub */}
        <div className="flex flex-wrap items-center gap-2">
          {(!isOnline || offlineQueueCount > 0) && (
            <button
              type="button"
              onClick={syncOfflineQueue}
              className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-400"
            >
              <WifiOff className="h-3.5 w-3.5" />
              {offlineQueueCount > 0 ? `Queued (${offlineQueueCount})` : "Offline"}
            </button>
          )}

          {/* Region / Language Selector Pill */}
          <label
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold ${
              isSunlight
                ? "border-slate-900/25 bg-slate-100 text-slate-950"
                : "border-white/15 bg-slate-900/90 text-slate-100"
            }`}
          >
            <Globe className="h-3.5 w-3.5 text-emerald-400" />
            <select
              aria-label="Select Global Region Preset"
              value={regionCode}
              onChange={(e) => setRegionCode(e.target.value)}
              className="cursor-pointer bg-transparent outline-none"
            >
              {Object.values(regions).map((r) => (
                <option
                  key={r.region_code}
                  value={r.region_code}
                  className="bg-slate-900 text-slate-100"
                >
                  {r.flag || ""} {r.region_code} — {r.currency_code} ({r.direction.toUpperCase()})
                </option>
              ))}
            </select>
          </label>

          {/* Sunlight / Night Toggle */}
          <button
            type="button"
            onClick={toggleThemeMode}
            title="Toggle Sunlight / Night Theme"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              isSunlight
                ? "border-slate-900/25 bg-slate-900 text-white hover:bg-slate-800"
                : "border-white/15 bg-white/5 text-amber-300 hover:bg-white/10"
            }`}
          >
            {isSunlight ? <Moon className="h-3.5 w-3.5" /> : <Sun className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{isSunlight ? "Night" : "Sunlight"}</span>
          </button>

          {/* Easy Icon + Voice Mode */}
          <button
            type="button"
            onClick={toggleAccessibilityMode}
            title="Toggle Easy Icon + Voice Mode"
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
              isEasyMode
                ? "border-emerald-400 bg-emerald-500 text-slate-950 shadow-md"
                : isSunlight
                  ? "border-slate-900/25 bg-slate-100 text-slate-900 hover:bg-slate-200"
                  : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
            }`}
          >
            <Hand className="h-3.5 w-3.5" />
            <span className="hidden md:inline">
              {isEasyMode ? "Easy Mode: ON" : "Easy Mode"}
            </span>
          </button>

          {/* OTP / JWT Auth Pill */}
          {authUser ? (
            <button
              type="button"
              onClick={logout}
              title="Sign out"
              className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-bold text-emerald-400 hover:bg-emerald-500/25"
            >
              <span>
                {authUser.name} ({authUser.role})
              </span>
              <LogOut className="h-3.5 w-3.5" />
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                isSunlight
                  ? "border-slate-900/25 bg-slate-100 text-slate-900 hover:bg-slate-200"
                  : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5 text-emerald-400" />
              Sign In
            </button>
          )}

          {/* Discreet Demo Hub Launcher Link */}
          {pathname !== "/demo" && (
            <Link
              href="/demo"
              className="inline-flex items-center gap-1 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1.5 text-[11px] font-bold text-cyan-400 hover:bg-cyan-500/20"
            >
              <Sparkles className="h-3 w-3" />
              Demo Hub
            </Link>
          )}
        </div>
      </div>

      {/* Role-Based OTP/JWT Login Modal */}
      {authModalOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-white/15 bg-slate-950 p-6 text-slate-100 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">OTP + JWT Sign In</h3>
              <button
                type="button"
                onClick={() => setAuthModalOpen(false)}
                className="rounded-lg p-1 hover:bg-white/10"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Tap a seeded demo account to auto-generate a 6-digit OTP and sign in with an HS256 JWT.
            </p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              {DEMO_ACCOUNTS.map((acc) => (
                <button
                  key={acc.phone}
                  type="button"
                  onClick={() => handleRequestOtp(acc.phone)}
                  className="rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                >
                  {acc.label}
                </button>
              ))}
            </div>

            <form onSubmit={handleVerifyOtp} className="mt-4 space-y-3 text-xs">
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="Phone number"
                  className="flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-white outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleRequestOtp()}
                  className="rounded-xl bg-cyan-400 px-3 py-2 font-bold text-slate-950"
                >
                  Send OTP
                </button>
              </div>

              {demoOtpHint && (
                <div className="rounded-xl bg-emerald-500/15 px-3 py-2 text-emerald-300">
                  Demo OTP generated: <strong className="font-mono">{demoOtpHint}</strong>
                </div>
              )}

              <input
                type="text"
                required
                value={otpInput}
                onChange={(e) => setOtpInput(e.target.value)}
                placeholder="Enter 6-digit OTP"
                className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 font-mono text-white outline-none"
              />

              {authError && <p className="font-semibold text-rose-400">{authError}</p>}

              <button
                type="submit"
                className="w-full rounded-xl bg-emerald-500 py-2.5 font-extrabold text-slate-950 hover:bg-emerald-400"
              >
                Verify OTP & Sign In
              </button>
            </form>
          </div>
        </div>
      )}
    </header>
  );
}
