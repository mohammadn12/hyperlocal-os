"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BadgeCheck, Store } from "lucide-react";
import { useOS } from "@/context/OSContext";

const REGION_DEFAULTS = {
  SA: { city: "Riyadh", lat: 24.7136, lng: 46.6753 },
  IN: { city: "Mumbai", lat: 19.076, lng: 72.8777 },
  GB: { city: "London", lat: 51.5072, lng: -0.1276 },
  US: { city: "New York", lat: 40.7128, lng: -74.006 },
  EU: { city: "Paris", lat: 48.8566, lng: 2.3522 },
  AE: { city: "Dubai", lat: 25.2048, lng: 55.2708 },
};

export default function MerchantRegisterPage() {
  const router = useRouter();
  const { apiBaseUrl, regionCode, loginWithToken, refreshShops, themeMode } = useOS();
  const defaults = REGION_DEFAULTS[regionCode] || REGION_DEFAULTS.SA;

  const [form, setForm] = useState({
    owner_name: "",
    phone: "",
    shop_name: "",
    category: "Grocery",
    region_code: regionCode || "SA",
    city: defaults.city,
    address_line: "",
    postal_or_short_code: "",
    landmark: "",
    license_number: "",
    per_unit_delivery_fee: "3.00",
    min_order_amount: "20.00",
    max_delivery_radius: "6.00",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const isSunlight = themeMode === "sunlight";
  const surface = isSunlight
    ? "border-slate-200 bg-white text-slate-950 shadow-sm"
    : "border-white/10 bg-slate-900/80 text-slate-100 backdrop-blur-xl shadow-2xl";

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const coords = REGION_DEFAULTS[form.region_code] || REGION_DEFAULTS.SA;
      const res = await fetch(`${apiBaseUrl}/api/merchants/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          lat: coords.lat,
          lng: coords.lng,
          per_unit_delivery_fee: Number(form.per_unit_delivery_fee || 3),
          min_order_amount: Number(form.min_order_amount || 20),
          max_delivery_radius: Number(form.max_delivery_radius || 6),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.detail || "Registration failed");
      loginWithToken(data.access_token, data.user);
      await refreshShops(form.region_code);
      router.push("/merchant");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not register shop");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Link
        href="/demo"
        className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-400 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Demo Hub
      </Link>

      <div className={`rounded-3xl border p-6 sm:p-8 ${surface}`}>
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-slate-950 shadow-lg">
            <Store className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-black">Merchant Self-Registration</h1>
            <p className="text-xs opacity-75">
              Register your store → Admin verifies your license/KYC → Go live for nearby customers.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 grid gap-3 text-xs sm:grid-cols-2">
          <input
            required
            placeholder="Owner Full Name"
            value={form.owner_name}
            onChange={(e) => setForm((p) => ({ ...p, owner_name: e.target.value }))}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />
          <input
            required
            placeholder="Mobile Phone (e.g. +966-55-888-1234)"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />
          <input
            required
            placeholder="Shop / Business Name"
            value={form.shop_name}
            onChange={(e) => setForm((p) => ({ ...p, shop_name: e.target.value }))}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />
          <input
            required
            placeholder="Category (Grocery, Bakery, Clinic...)"
            value={form.category}
            onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />
          <select
            value={form.region_code}
            onChange={(e) => {
              const rc = e.target.value;
              setForm((p) => ({
                ...p,
                region_code: rc,
                city: (REGION_DEFAULTS[rc] || REGION_DEFAULTS.SA).city,
              }));
            }}
            className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2.5 text-white"
          >
            <option value="SA">SA — Saudi Arabia (SAR / RTL)</option>
            <option value="IN">IN — India (INR / LTR)</option>
            <option value="GB">GB — UK (GBP / LTR)</option>
            <option value="US">US — USA (USD / LTR)</option>
            <option value="EU">EU — Europe (EUR / LTR)</option>
            <option value="AE">AE — UAE (AED / RTL)</option>
          </select>
          <input
            required
            placeholder="Commercial License / CR / FSSAI / GSTIN"
            value={form.license_number}
            onChange={(e) => setForm((p) => ({ ...p, license_number: e.target.value }))}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />
          <input
            required
            placeholder="City"
            value={form.city}
            onChange={(e) => setForm((p) => ({ ...p, city: e.target.value }))}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />
          <input
            placeholder="Postal / Saudi Short Address (e.g. RRRD4422)"
            value={form.postal_or_short_code}
            onChange={(e) => setForm((p) => ({ ...p, postal_or_short_code: e.target.value }))}
            className="rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />
          <input
            required
            placeholder="Full Street Address"
            value={form.address_line}
            onChange={(e) => setForm((p) => ({ ...p, address_line: e.target.value }))}
            className="sm:col-span-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />
          <input
            placeholder="Nearby Landmark"
            value={form.landmark}
            onChange={(e) => setForm((p) => ({ ...p, landmark: e.target.value }))}
            className="sm:col-span-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
          />

          {error && (
            <p className="sm:col-span-2 font-bold text-rose-400">{error}</p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="sm:col-span-2 mt-2 inline-flex items-center justify-center gap-2 rounded-2xl bg-emerald-500 py-3.5 text-sm font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
          >
            <BadgeCheck className="h-5 w-5" />
            {submitting ? "Submitting for Admin KYC..." : "Register Shop & Submit for KYC Verification"}
          </button>
        </form>
      </div>
    </div>
  );
}
