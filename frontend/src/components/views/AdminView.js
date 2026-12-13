"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  BadgeCheck,
  DollarSign,
  Radio,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Store,
  TrendingUp,
} from "lucide-react";
import { useOS } from "@/context/OSContext";

const SIDEBAR_SECTIONS = [
  { id: "overview", label: "Overview & KPIs", icon: TrendingUp },
  { id: "kyc", label: "Merchant KYC Queue", icon: BadgeCheck },
  { id: "missed", label: "Missed Searches Radar", icon: AlertTriangle },
  { id: "events", label: "Live WebSocket Stream", icon: Radio },
];

export default function AdminView() {
  const {
    apiBaseUrl,
    regionCode,
    themeMode,
    refreshShops,
    formatPrice,
    authToken,
    liveEvent,
  } = useOS();

  const [section, setSection] = useState("overview");
  const [analytics, setAnalytics] = useState(null);
  const [allShops, setAllShops] = useState([]);
  const [eventLog, setEventLog] = useState([]);
  const [resetting, setResetting] = useState(false);
  const [notice, setNotice] = useState("");

  const isSunlight = themeMode === "sunlight";
  const cardSurface = isSunlight
    ? "border-slate-900/20 bg-white text-slate-950 shadow-sm"
    : "border-white/10 bg-slate-900/75 text-slate-100 backdrop-blur-xl";

  const loadAdminData = useCallback(async () => {
    try {
      const [anRes, shRes] = await Promise.all([
        fetch(`${apiBaseUrl}/api/admin/analytics`),
        fetch(`${apiBaseUrl}/api/shops`),
      ]);
      if (anRes.ok) setAnalytics(await anRes.json());
      if (shRes.ok) setAllShops((await shRes.json()).shops || []);
    } catch {
      // Keep state
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    loadAdminData();
  }, [loadAdminData, liveEvent]);

  useEffect(() => {
    if (liveEvent) {
      setEventLog((prev) => [liveEvent, ...prev].slice(0, 20));
    }
  }, [liveEvent]);

  const handleVerifyShop = async (shopId, nextStatus) => {
    setNotice("");
    const headers = { "Content-Type": "application/json" };
    if (authToken) headers.Authorization = `Bearer ${authToken}`;
    const res = await fetch(`${apiBaseUrl}/api/admin/shops/${shopId}/verify`, {
      method: "PATCH",
      headers,
      body: JSON.stringify({ verification_status: nextStatus }),
    });
    if (res.ok) {
      setNotice(`Shop #${shopId} status updated to ${nextStatus.toUpperCase()}.`);
      await Promise.all([loadAdminData(), refreshShops(regionCode)]);
    } else {
      const d = await res.json().catch(() => ({}));
      setNotice(d.detail || "KYC update failed");
    }
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setNotice("");
    try {
      const headers = {};
      if (authToken) headers.Authorization = `Bearer ${authToken}`;
      const res = await fetch(`${apiBaseUrl}/api/admin/reset-demo`, {
        method: "POST",
        headers,
      });
      if (!res.ok) throw new Error(`Reset failed (HTTP ${res.status})`);
      const data = await res.json();
      await Promise.all([loadAdminData(), refreshShops(regionCode)]);
      setNotice(
        `Global demo data restored (${data.seeded_counts?.shops} shops, ${data.seeded_counts?.orders} orders).`
      );
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Failed to reset demo data");
    } finally {
      setResetting(false);
    }
  };

  const pendingShops = allShops.filter((s) => s.verification_status !== "verified");

  return (
    <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
      {/* Stripe / Linear Command-Center Sidebar */}
      <aside className={`h-fit space-y-2 rounded-3xl border p-4 ${cardSurface}`}>
        <div className="mb-3 flex items-center gap-2 px-2">
          <ShieldCheck className="h-5 w-5 text-purple-400" />
          <span className="text-sm font-black">Control Tower</span>
        </div>
        {SIDEBAR_SECTIONS.map((item) => {
          const Icon = item.icon;
          const active = section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`flex w-full items-center justify-between rounded-2xl px-3 py-2.5 text-xs font-bold transition ${
                active
                  ? "bg-emerald-500 text-slate-950"
                  : "opacity-80 hover:bg-white/10"
              }`}
            >
              <span className="flex items-center gap-2">
                <Icon className="h-4 w-4" />
                {item.label}
              </span>
              {item.id === "kyc" && pendingShops.length > 0 && (
                <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] text-slate-950">
                  {pendingShops.length}
                </span>
              )}
            </button>
          );
        })}

        <div className="border-t border-white/10 pt-3">
          <button
            type="button"
            disabled={resetting}
            onClick={handleResetDemo}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-2xl bg-amber-400 px-3 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            <RotateCcw className={`h-3.5 w-3.5 ${resetting ? "animate-spin" : ""}`} />
            Reset Demo Data
          </button>
        </div>
      </aside>

      {/* Main Executive Workspace */}
      <div className="space-y-5">
        {notice && (
          <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-300">
            {notice}
          </div>
        )}

        {/* KPI Telemetry Strip (Always visible in Overview) */}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className={`rounded-3xl border p-5 ${cardSurface}`}>
            <div className="flex items-center justify-between text-xs opacity-70">
              <span>Total GMV</span>
              <DollarSign className="h-4 w-4 text-emerald-400" />
            </div>
            <div className="mt-2 text-2xl font-black text-emerald-400">
              {analytics ? formatPrice(analytics.total_gmv) : "—"}
            </div>
          </div>
          <div className={`rounded-3xl border p-5 ${cardSurface}`}>
            <div className="flex items-center justify-between text-xs opacity-70">
              <span>Platform Commission</span>
              <TrendingUp className="h-4 w-4 text-cyan-400" />
            </div>
            <div className="mt-2 text-2xl font-black text-cyan-400">
              {analytics ? formatPrice(analytics.platform_commission_revenue) : "—"}
            </div>
          </div>
          <div className={`rounded-3xl border p-5 ${cardSurface}`}>
            <div className="flex items-center justify-between text-xs opacity-70">
              <span>Active Shops</span>
              <Store className="h-4 w-4 text-amber-400" />
            </div>
            <div className="mt-2 text-2xl font-black">
              {analytics ? analytics.active_shops_count : "—"}
            </div>
          </div>
          <div className={`rounded-3xl border p-5 ${cardSurface}`}>
            <div className="flex items-center justify-between text-xs opacity-70">
              <span>Pending KYC</span>
              <BadgeCheck className="h-4 w-4 text-purple-400" />
            </div>
            <div className="mt-2 text-2xl font-black text-amber-400">{pendingShops.length}</div>
          </div>
        </div>

        {/* Merchant KYC Queue */}
        {(section === "overview" || section === "kyc") && (
          <section className={`rounded-3xl border p-5 ${cardSurface}`}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold">
                <BadgeCheck className="h-5 w-5 text-emerald-400" />
                Merchant KYC Verification Queue ({allShops.length} Global Shops)
              </h3>
              <button
                type="button"
                onClick={loadAdminData}
                className="rounded-xl border border-white/15 p-2 hover:bg-white/10"
              >
                <RefreshCw className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="space-y-2.5">
              {allShops.map((shop) => (
                <div
                  key={shop.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold">{shop.name}</span>
                      <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold">
                        {shop.region_code} • {shop.city}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-black uppercase ${
                          shop.verification_status === "verified"
                            ? "bg-emerald-500/20 text-emerald-400"
                            : "bg-amber-500/20 text-amber-400"
                        }`}
                      >
                        {shop.verification_status}
                      </span>
                    </div>
                    <div className="mt-0.5 opacity-70">
                      License: {shop.license_number || "N/A"} • {shop.address_line}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {shop.verification_status !== "verified" ? (
                      <button
                        type="button"
                        onClick={() => handleVerifyShop(shop.id, "verified")}
                        className="rounded-xl bg-emerald-500 px-3 py-1.5 font-black text-slate-950 hover:bg-emerald-400"
                      >
                        Approve KYC
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleVerifyShop(shop.id, "suspended")}
                        className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-1.5 font-bold text-rose-300"
                      >
                        Suspend
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Missed Searches Radar */}
        {(section === "overview" || section === "missed") && (
          <section className={`rounded-3xl border p-5 ${cardSurface}`}>
            <h3 className="mb-3 flex items-center gap-2 text-base font-bold">
              <AlertTriangle className="h-5 w-5 text-amber-400" />
              Missed Searches Radar
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-start text-xs">
                <thead>
                  <tr className="border-b border-white/10 opacity-70">
                    <th className="py-2 text-start">Query</th>
                    <th className="py-2 text-start">Region</th>
                    <th className="py-2 text-start">Requests</th>
                    <th className="py-2 text-start">UTC</th>
                  </tr>
                </thead>
                <tbody>
                  {(analytics?.top_missed_searches || []).map((row) => (
                    <tr key={row.id} className="border-b border-white/5">
                      <td className="py-2.5 font-bold">{row.query_text}</td>
                      <td className="py-2.5">{row.region_code}</td>
                      <td className="py-2.5 font-black text-amber-400">{row.count}</td>
                      <td className="py-2.5 font-mono opacity-70">{row.created_at_utc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Live WebSocket Event Ticker */}
        {section === "events" && (
          <section className={`rounded-3xl border p-5 ${cardSurface}`}>
            <h3 className="mb-3 flex items-center gap-2 text-base font-bold">
              <Activity className="h-5 w-5 text-emerald-400" />
              Live WebSocket Event Stream
            </h3>
            {eventLog.length === 0 ? (
              <p className="text-xs opacity-70">
                Listening on ws://localhost:8002/ws/events — place an order or run a voice command to watch live events stream in real time.
              </p>
            ) : (
              <ul className="space-y-2 font-mono text-xs">
                {eventLog.map((ev, idx) => (
                  <li key={idx} className="rounded-xl border border-white/10 bg-white/5 p-3">
                    <span className="font-bold text-emerald-400">{ev.type}</span> •{" "}
                    <span className="opacity-70">{ev.timestamp_utc}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
