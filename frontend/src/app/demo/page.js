"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bike,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
} from "lucide-react";
import { useOS } from "@/context/OSContext";

const PORTAL_CARDS = [
  {
    role: "customer",
    route: "/",
    title: "Customer Super-App",
    badge: "Public Route: /",
    icon: ShoppingBag,
    color: "from-emerald-400 to-teal-500",
    highlights: [
      "Blinkit-style sticky cart & inline +/- stepper",
      "3-Mode Fulfillment (Delivery / Shop Boy / Self-Pickup)",
      "Live Order Stepper + 4-Digit Delivery OTP",
    ],
  },
  {
    role: "merchant",
    route: "/merchant",
    title: "Merchant Voice OS",
    badge: "Protected Route: /merchant",
    icon: Store,
    color: "from-amber-400 to-orange-500",
    highlights: [
      "Toast-style 3-Column Kanban Order Board + Prep SLA",
      "1-Tap Item Snooze + Multilingual Voice Snooze",
      "Digital Khata + ZATCA Phase-1 / GST QR Standee",
    ],
  },
  {
    role: "rider",
    route: "/rider",
    title: "Rider Live Radar",
    badge: "Protected Route: /rider",
    icon: Bike,
    color: "from-cyan-400 to-blue-500",
    highlights: [
      "Outdoor Sunlight HUD + Online/Offline Shift Toggle",
      "4-Digit Pickup PIN & Delivery OTP Handshake",
      "Today's Earnings + COD Cash-in-Hand Tracker",
    ],
  },
  {
    role: "admin",
    route: "/admin",
    title: "Global Admin HQ",
    badge: "RBAC Route: /admin",
    icon: ShieldCheck,
    color: "from-purple-400 to-indigo-500",
    highlights: [
      "Command-Center Sidebar + Live KPI Telemetry",
      "Merchant KYC Approve / Suspend Queue",
      "Live WebSocket Event Ticker + Missed Searches Radar",
    ],
  },
];

export default function DemoHubPage() {
  const router = useRouter();
  const { apiBaseUrl, regionCode, setRegionCode, loginWithToken, themeMode } = useOS();
  const [launching, setLaunching] = useState(null);

  const isSunlight = themeMode === "sunlight";
  const cardSurface = isSunlight
    ? "border-slate-900/20 bg-white text-slate-950 shadow-sm"
    : "border-white/10 bg-slate-900/75 text-slate-100 backdrop-blur-xl";

  const launchPortal = async (card) => {
    setLaunching(card.role);
    try {
      const res = await fetch(`${apiBaseUrl}/api/auth/demo-login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role: card.role, region_code: regionCode }),
      });
      if (res.ok) {
        const data = await res.json();
        loginWithToken(data.access_token, data.user);
      }
      router.push(card.route);
    } finally {
      setLaunching(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className={`rounded-3xl border p-6 sm:p-8 ${cardSurface}`}>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-black uppercase text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              hyperlocal-os v2.0 • Interactive Demo Hub
            </span>
            <h1 className="mt-3 text-2xl font-black tracking-tight sm:text-3xl">
              4 Strictly Isolated Portals. One Open-Source Core.
            </h1>
            <p className="mt-1.5 max-w-2xl text-sm opacity-75">
              In production, Customers, Merchants, Riders, and Admins never share a page.
              Use this dedicated <code>/demo</code> launcher to auto-authenticate via HS256 JWT
              and jump straight into any persona across Riyadh, Mumbai, London, or New York.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {["SA", "IN", "GB", "US"].map((rc) => (
              <button
                key={rc}
                type="button"
                onClick={() => setRegionCode(rc)}
                className={`rounded-xl px-3.5 py-2 text-xs font-black transition ${
                  regionCode === rc
                    ? "bg-emerald-500 text-slate-950"
                    : "border border-white/15 bg-white/5 hover:bg-white/10"
                }`}
              >
                {rc}
              </button>
            ))}
            <Link
              href="/merchant/register"
              className="rounded-xl border border-amber-400/40 bg-amber-500/15 px-3.5 py-2 text-xs font-black text-amber-300 hover:bg-amber-500/25"
            >
              + Register New Merchant
            </Link>
          </div>
        </div>
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        {PORTAL_CARDS.map((card) => {
          const Icon = card.icon;
          return (
            <div key={card.role} className={`flex flex-col justify-between rounded-3xl border p-6 ${cardSurface}`}>
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${card.color} text-slate-950 shadow-lg`}
                  >
                    <Icon className="h-6 w-6" />
                  </div>
                  <span className="rounded-full border border-white/15 bg-white/5 px-3 py-1 font-mono text-[11px] font-bold">
                    {card.badge}
                  </span>
                </div>

                <h2 className="mt-4 text-xl font-black">{card.title}</h2>
                <ul className="mt-3 space-y-1.5 text-xs opacity-80">
                  {card.highlights.map((h) => (
                    <li key={h}>• {h}</li>
                  ))}
                </ul>
              </div>

              <button
                type="button"
                disabled={launching === card.role}
                onClick={() => launchPortal(card)}
                className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3 text-sm font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
              >
                {launching === card.role
                  ? "Signing in & launching..."
                  : `Launch ${card.title} (${regionCode})`}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
