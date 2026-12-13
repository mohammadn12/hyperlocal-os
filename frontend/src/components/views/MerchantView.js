"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  CheckCircle2,
  Clock,
  Flame,
  KeyRound,
  MessageCircle,
  Package,
  PauseCircle,
  PlayCircle,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Volume2,
  X,
} from "lucide-react";
import { useOS } from "@/context/OSContext";

function playMerchantChime() {
  if (typeof window === "undefined") return;
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return;
  try {
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    [587.33, 880.0].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + i * 0.12);
      gain.gain.setValueAtTime(0.001, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.14, now + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.3);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.32);
    });
  } catch {
    // Ignore
  }
}

function readOrderAloud(order, shopName, formatPrice, lang = "en") {
  playMerchantChime();
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const itemsText = (order.items || []).map((it) => `${it.qty} ${it.name}`).join(", ");
  const msg = `Incoming order ${order.id} for ${shopName}. ${itemsText}. Total ${formatPrice(
    order.total_amount
  )}.`;
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(msg);
  utter.lang = lang === "ar" ? "ar-SA" : lang === "hi" ? "hi-IN" : "en-US";
  window.speechSynthesis.speak(utter);
}

const WORKSPACE_TABS = [
  { id: "kanban", label: "Orders Kanban", icon: Clock },
  { id: "inventory", label: "Inventory & Snooze", icon: Package },
  { id: "khata", label: "Digital Khata", icon: BookOpen },
  { id: "alerts", label: "Demand Alerts", icon: Flame },
];

export default function MerchantView() {
  const {
    apiBaseUrl,
    activeRegion,
    themeMode,
    shops,
    activeShopId,
    setActiveShopId,
    refreshShops,
    lastVoiceEvent,
    liveEvent,
    formatPrice,
  } = useOS();

  const activeShop = useMemo(
    () => shops.find((s) => s.id === activeShopId) || shops[0] || null,
    [shops, activeShopId]
  );

  const [activeTab, setActiveTab] = useState("kanban");
  const [catalog, setCatalog] = useState([]);
  const [orders, setOrders] = useState([]);
  const [khata, setKhata] = useState({ entries: [], net_outstanding: 0 });
  const [demandAlerts, setDemandAlerts] = useState([]);
  const [riders, setRiders] = useState([]);
  const [complianceInvoice, setComplianceInvoice] = useState(null);
  const [adjustDrafts, setAdjustDrafts] = useState({});
  const [newItem, setNewItem] = useState({
    name: "",
    price: "",
    unit: "kg",
    stock_qty: "10",
    item_type: "product",
    brand_manufacturer: "",
    mfg_date: "",
    expiry_date: "",
    country_of_origin: "",
    image_url: "",
    description: "",
  });
  const [newKhata, setNewKhata] = useState({ customer_name: "", amount: "", entry_type: "credit", note: "" });
  const [qrOpen, setQrOpen] = useState(false);

  const isSunlight = themeMode === "sunlight";
  const cardSurface = isSunlight
    ? "border-slate-900/20 bg-white text-slate-950 shadow-sm"
    : "border-white/10 bg-slate-900/75 text-slate-100 backdrop-blur-xl";

  const loadMerchantData = useCallback(async () => {
    if (!activeShop) return;
    try {
      const [catRes, ordRes, khataRes, alertRes, ridersRes] = await Promise.all([
        fetch(`${apiBaseUrl}/api/catalog/${activeShop.id}`),
        fetch(`${apiBaseUrl}/api/orders?shop_id=${activeShop.id}`),
        fetch(`${apiBaseUrl}/api/khata/${activeShop.id}`),
        fetch(`${apiBaseUrl}/api/merchant/demand-alerts/${activeShop.id}`),
        fetch(`${apiBaseUrl}/api/riders`),
      ]);
      if (catRes.ok) setCatalog((await catRes.json()).items || []);
      if (ordRes.ok) {
        const loadedOrders = (await ordRes.json()).orders || [];
        setOrders(loadedOrders);
        if (loadedOrders.length > 0) {
          fetch(`${apiBaseUrl}/api/compliance/invoice/${loadedOrders[0].id}`)
            .then((r) => (r.ok ? r.json() : null))
            .then((d) => setComplianceInvoice(d?.invoice || null))
            .catch(() => {});
        }
      }
      if (khataRes.ok) setKhata(await khataRes.json());
      if (alertRes.ok) setDemandAlerts((await alertRes.json()).alerts || []);
      if (ridersRes.ok) setRiders((await ridersRes.json()).riders || []);
    } catch {
      // Keep state
    }
  }, [apiBaseUrl, activeShop]);

  useEffect(() => {
    loadMerchantData();
  }, [loadMerchantData, lastVoiceEvent, liveEvent]);

  useEffect(() => {
    if (
      liveEvent?.type === "order_created" &&
      activeShop &&
      liveEvent.data?.order?.shop_id === activeShop.id
    ) {
      readOrderAloud(
        liveEvent.data.order,
        activeShop.name,
        formatPrice,
        activeRegion.default_language
      );
    }
  }, [liveEvent, activeShop, formatPrice, activeRegion.default_language]);

  const handleToggleStoreOpen = async () => {
    if (!activeShop) return;
    await fetch(`${apiBaseUrl}/api/shops/${activeShop.id}/status`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_open: !activeShop.is_open }),
    });
    refreshShops();
  };

  const handleUpdateOrder = async (orderId, patch) => {
    playMerchantChime();
    await fetch(`${apiBaseUrl}/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    loadMerchantData();
  };

  const handleToggleSnoozeItem = async (item) => {
    if (!activeShop) return;
    await fetch(`${apiBaseUrl}/api/catalog/${activeShop.id}/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_available: !item.is_available }),
    });
    loadMerchantData();
  };

  const handleManualAssignRider = async (orderId, riderId) => {
    if (!riderId) return;
    await fetch(`${apiBaseUrl}/api/orders/${orderId}/rider-action`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "manual_assign", rider_id: Number(riderId) }),
    });
    loadMerchantData();
  };

  const handleAddCatalog = async (e) => {
    e.preventDefault();
    if (!activeShop || !newItem.name.trim() || !newItem.price) return;
    const res = await fetch(`${apiBaseUrl}/api/catalog/${activeShop.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: newItem.name.trim(),
        item_type: newItem.item_type,
        price: Number(newItem.price),
        unit: newItem.unit || "unit",
        stock_qty: Number(newItem.stock_qty || 10),
        brand_manufacturer: newItem.brand_manufacturer || null,
        mfg_date: newItem.mfg_date || null,
        expiry_date: newItem.expiry_date || null,
        country_of_origin: newItem.country_of_origin || null,
        image_url: newItem.image_url || null,
        description: newItem.description || null,
      }),
    });
    if (res.ok) {
      setNewItem({
        name: "",
        price: "",
        unit: "kg",
        stock_qty: "10",
        item_type: "product",
        brand_manufacturer: "",
        mfg_date: "",
        expiry_date: "",
        country_of_origin: "",
        image_url: "",
        description: "",
      });
      loadMerchantData();
    }
  };

  const handleAddKhata = async (e) => {
    e.preventDefault();
    if (!activeShop || !newKhata.customer_name.trim() || !newKhata.amount) return;
    const res = await fetch(`${apiBaseUrl}/api/khata/${activeShop.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        customer_name: newKhata.customer_name.trim(),
        amount: Number(newKhata.amount),
        entry_type: newKhata.entry_type,
        note: newKhata.note || "Counter entry",
      }),
    });
    if (res.ok) {
      setNewKhata({ customer_name: "", amount: "", entry_type: "credit", note: "" });
      loadMerchantData();
    }
  };

  const handleQuickStockDemand = async (alertItem) => {
    if (!activeShop) return;
    const res = await fetch(`${apiBaseUrl}/api/catalog/${activeShop.id}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: alertItem.query_text,
        item_type: "product",
        price: alertItem.suggested_price || 15,
        unit: "unit",
        stock_qty: 20,
      }),
    });
    if (res.ok) loadMerchantData();
  };

  const newOrders = orders.filter((o) => ["pending", "confirmed"].includes(o.status));
  const prepOrders = orders.filter((o) => o.status === "preparing");
  const readyOrders = orders.filter((o) =>
    ["ready_for_pickup", "out_for_delivery", "delivered"].includes(o.status)
  );
  const todayRevenue = orders.reduce((s, o) => s + Number(o.total_amount || 0), 0);

  if (!activeShop) {
    return (
      <div className={`rounded-3xl border p-8 text-center ${cardSurface}`}>
        <p className="text-sm opacity-80">Select a region with shops (SA, IN, GB, US).</p>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Pending Admin KYC Notice for Self-Registered Shops */}
      {activeShop.verification_status !== "verified" && (
        <div className="rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-3 text-xs font-bold text-amber-300">
          Your shop ({activeShop.name}) is currently{" "}
          <span className="uppercase">{activeShop.verification_status}</span>. Once Admin approves
          your license ({activeShop.license_number}) in <code>/admin</code>, customers will see your
          storefront live!
        </div>
      )}

      {/* POS Top Operations Strip */}
      <div className={`flex flex-wrap items-center justify-between gap-3 rounded-3xl border p-4 ${cardSurface}`}>
        <div className="flex flex-wrap items-center gap-3">
          <select
            aria-label="Select Merchant Shop"
            value={activeShop.id}
            onChange={(e) => setActiveShopId(Number(e.target.value))}
            className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm font-bold text-white"
          >
            {shops.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({s.city})
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleToggleStoreOpen}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-extrabold transition ${
              activeShop.is_open
                ? "bg-emerald-500/20 text-emerald-400 hover:bg-amber-500/20 hover:text-amber-300"
                : "bg-rose-500/20 text-rose-400 hover:bg-emerald-500/20 hover:text-emerald-400"
            }`}
          >
            {activeShop.is_open ? (
              <>
                <PauseCircle className="h-4 w-4" />
                OPEN • Tap to Pause 15m
              </>
            ) : (
              <>
                <PlayCircle className="h-4 w-4" />
                PAUSED • Tap to Re-Open
              </>
            )}
          </button>

          <div className="hidden items-center gap-3 text-xs sm:flex">
            <span className="rounded-xl bg-white/5 px-3 py-1.5 font-bold">
              Sales: <span className="text-emerald-400">{formatPrice(todayRevenue)}</span>
            </span>
            <span className="rounded-xl bg-white/5 px-3 py-1.5 font-bold">
              Khata Due: <span className="text-amber-400">{formatPrice(khata.net_outstanding || 0)}</span>
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadMerchantData}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold hover:bg-white/10"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Sync
          </button>
          <button
            type="button"
            onClick={() => setQrOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-2 text-xs font-extrabold text-slate-950 hover:bg-emerald-400"
          >
            <QrCode className="h-4 w-4" />
            Counter QR & Tax Invoice
          </button>
        </div>
      </div>

      {/* POS Workspace Tab Switcher */}
      <div className="flex flex-wrap gap-2">
        {WORKSPACE_TABS.map((t) => {
          const Icon = t.icon;
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-extrabold transition ${
                active
                  ? "bg-emerald-500 text-slate-950 shadow-md"
                  : isSunlight
                    ? "bg-white text-slate-800 border border-slate-200"
                    : "bg-white/5 text-slate-300 hover:bg-white/10"
              }`}
            >
              <Icon className="h-4 w-4" />
              {t.label}
              {t.id === "kanban" && newOrders.length > 0 && (
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] text-white">
                  {newOrders.length}
                </span>
              )}
              {t.id === "alerts" && demandAlerts.length > 0 && (
                <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] text-slate-950">
                  {demandAlerts.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Toast/Deliverect 3-Column Kanban Order Board */}
      {activeTab === "kanban" && (
        <div className="grid gap-4 lg:grid-cols-3">
          {/* Column 1: New / Incoming */}
          <div className={`rounded-3xl border border-amber-400/30 p-4 ${cardSurface}`}>
            <h3 className="mb-3 flex items-center justify-between text-sm font-black uppercase tracking-wider text-amber-400">
              <span>1. New / Incoming</span>
              <span>{newOrders.length}</span>
            </h3>
            <div className="space-y-3">
              {newOrders.length === 0 && (
                <p className="text-xs opacity-60">No new incoming orders.</p>
              )}
              {newOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-2xl border-2 border-amber-400/50 bg-amber-500/10 p-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black">Order #{ord.id}</span>
                    <button
                      type="button"
                      onClick={() =>
                        readOrderAloud(ord, activeShop.name, formatPrice, activeRegion.default_language)
                      }
                      className="rounded-lg bg-emerald-500/20 p-1.5 text-emerald-400"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                  </div>
                  <div className="mt-1 text-[11px] font-bold uppercase text-cyan-400">
                    {ord.fulfillment_mode.replace("_", " ")} • Sub: {ord.substitution_preference}
                  </div>
                  <div className="mt-1.5 rounded-xl bg-black/25 p-2 text-[11px]">
                    <div>
                      <strong>Customer:</strong> {ord.customer_name} ({ord.customer_phone})
                    </div>
                    <div className="opacity-80">
                      <strong>Address:</strong> {ord.delivery_landmark || "Self-Pickup"}
                    </div>
                  </div>
                  <ul className="mt-2 space-y-1">
                    {(ord.items || []).map((it, i) => (
                      <li key={i} className="font-semibold">
                        {it.qty}x {it.name}
                      </li>
                    ))}
                  </ul>
                  <div className="mt-2 space-y-0.5 rounded-xl bg-white/5 p-2 text-[11px]">
                    <div className="flex justify-between font-black text-emerald-400">
                      <span>Your Payout:</span>
                      <span>{formatPrice(ord.merchant_payout ?? ord.subtotal)}</span>
                    </div>
                    <div className="flex justify-between opacity-75">
                      <span>
                        Payment ({ord.payment_status === "paid_online" ? "PAID ONLINE" : "COD"}):
                      </span>
                      <span>{formatPrice(ord.total_amount)}</span>
                    </div>
                  </div>
                  <div className="mt-2 flex gap-1.5">
                    <input
                      type="number"
                      step="0.01"
                      placeholder="Adjust subtotal"
                      value={adjustDrafts[ord.id] || ""}
                      onChange={(e) =>
                        setAdjustDrafts((p) => ({ ...p, [ord.id]: e.target.value }))
                      }
                      className="w-28 rounded-lg border border-white/15 bg-black/30 px-2 py-1 text-[11px] outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!adjustDrafts[ord.id]) return;
                        handleUpdateOrder(ord.id, {
                          adjusted_subtotal: Number(adjustDrafts[ord.id]),
                        });
                        setAdjustDrafts((p) => ({ ...p, [ord.id]: "" }));
                      }}
                      className="rounded-lg bg-white/15 px-2 py-1 text-[11px] font-bold hover:bg-white/25"
                    >
                      Adjust Price
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateOrder(ord.id, {
                          status: "rejected",
                          reject_reason: "Shop busy / item unavailable",
                        })
                      }
                      className="ms-auto rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-bold text-rose-300 hover:bg-rose-500/35"
                    >
                      Reject
                    </button>
                  </div>
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5">
                    {[10, 15, 30].map((mins) => (
                      <button
                        key={mins}
                        type="button"
                        onClick={() =>
                          handleUpdateOrder(ord.id, { status: "preparing", prep_time_mins: mins })
                        }
                        className="rounded-xl bg-emerald-500 py-2.5 font-black text-slate-950 hover:bg-emerald-400"
                      >
                        Accept {mins}m
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Column 2: Preparing */}
          <div className={`rounded-3xl border border-cyan-400/30 p-4 ${cardSurface}`}>
            <h3 className="mb-3 flex items-center justify-between text-sm font-black uppercase tracking-wider text-cyan-400">
              <span>2. Preparing</span>
              <span>{prepOrders.length}</span>
            </h3>
            <div className="space-y-3">
              {prepOrders.length === 0 && (
                <p className="text-xs opacity-60">No orders currently packing.</p>
              )}
              {prepOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-cyan-400/40 bg-cyan-500/10 p-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black">Order #{ord.id}</span>
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-bold text-emerald-400">
                      SLA {ord.prep_time_mins}m
                    </span>
                  </div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div className="h-full w-2/3 bg-emerald-400" />
                  </div>
                  <ul className="mt-2 space-y-1">
                    {(ord.items || []).map((it, i) => (
                      <li key={i}>
                        {it.qty}x {it.name}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => handleUpdateOrder(ord.id, { status: "ready_for_pickup" })}
                    className="mt-3 w-full rounded-xl bg-cyan-400 py-3 font-black text-slate-950 hover:bg-cyan-300"
                  >
                    Mark Ready for Pickup
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Column 3: Ready / Dispatched (Shows 4-Digit Pickup PIN!) */}
          <div className={`rounded-3xl border border-emerald-400/30 p-4 ${cardSurface}`}>
            <h3 className="mb-3 flex items-center justify-between text-sm font-black uppercase tracking-wider text-emerald-400">
              <span>3. Ready / Handover</span>
              <span>{readyOrders.length}</span>
            </h3>
            <div className="space-y-3">
              {readyOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="rounded-2xl border border-white/10 bg-white/5 p-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-black">Order #{ord.id}</span>
                    <span className="rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-bold uppercase text-emerald-400">
                      {ord.status.replaceAll("_", " ")}
                    </span>
                  </div>

                  {ord.status !== "delivered" && (
                    <div className="mt-2 flex items-center justify-between rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 py-2">
                      <span className="flex items-center gap-1 font-bold text-amber-300">
                        <KeyRound className="h-4 w-4" />
                        Rider Pickup PIN
                      </span>
                      <span className="font-mono text-lg font-black tracking-widest text-amber-400">
                        {ord.pickup_pin}
                      </span>
                    </div>
                  )}

                  <div className="mt-2 space-y-1 opacity-80">
                    <div>
                      {ord.fulfillment_mode.replace("_", " ")} • Payout{" "}
                      <strong className="text-emerald-400">
                        {formatPrice(ord.merchant_payout ?? ord.subtotal)}
                      </strong>
                    </div>
                    {ord.rider_name && (
                      <div className="text-cyan-300">
                        Rider: <strong>{ord.rider_name}</strong> ({ord.rider_offer_status})
                      </div>
                    )}
                    {ord.status === "ready_for_pickup" && ord.fulfillment_mode === "platform_rider" && riders.length > 0 && (
                      <select
                        defaultValue=""
                        onChange={(e) => handleManualAssignRider(ord.id, e.target.value)}
                        className="mt-1.5 w-full rounded-lg border border-white/15 bg-slate-900 px-2 py-1.5 text-[11px] text-white"
                      >
                        <option value="">Manual Re-Assign Rider...</option>
                        {riders.map((r) => (
                          <option key={r.id} value={r.id}>
                            {r.name} ({r.is_online ? "Online" : "Offline"})
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: Inventory & 1-Tap Item Snooze (86-ing) */}
      {activeTab === "inventory" && (
        <section className={`rounded-3xl border p-5 ${cardSurface}`}>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">
              Inventory & 1-Tap Snooze ({catalog.length}) — Or Say &ldquo;Almarai milk khatam ho gaya&rdquo;
            </h2>
          </div>

          <form onSubmit={handleAddCatalog} className="mb-5 grid grid-cols-2 gap-2 sm:grid-cols-6">
            <input
              type="text"
              required
              placeholder="Item or service name"
              value={newItem.name}
              onChange={(e) => setNewItem((p) => ({ ...p, name: e.target.value }))}
              className="col-span-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              type="number"
              step="0.01"
              required
              placeholder="Price"
              value={newItem.price}
              onChange={(e) => setNewItem((p) => ({ ...p, price: e.target.value }))}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              type="text"
              placeholder="Unit (kg/pack)"
              value={newItem.unit}
              onChange={(e) => setNewItem((p) => ({ ...p, unit: e.target.value }))}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <select
              value={newItem.item_type}
              onChange={(e) => setNewItem((p) => ({ ...p, item_type: e.target.value }))}
              className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="product">Product</option>
              <option value="service">Service</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item
            </button>
            <input
              type="text"
              placeholder="Brand / Manufacturer"
              value={newItem.brand_manufacturer}
              onChange={(e) => setNewItem((p) => ({ ...p, brand_manufacturer: e.target.value }))}
              className="col-span-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              type="text"
              placeholder="Mfg Date (YYYY-MM-DD)"
              value={newItem.mfg_date}
              onChange={(e) => setNewItem((p) => ({ ...p, mfg_date: e.target.value }))}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              type="text"
              placeholder="Expiry Date (YYYY-MM-DD)"
              value={newItem.expiry_date}
              onChange={(e) => setNewItem((p) => ({ ...p, expiry_date: e.target.value }))}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              type="text"
              placeholder="Origin / Photo URL"
              value={newItem.country_of_origin}
              onChange={(e) => setNewItem((p) => ({ ...p, country_of_origin: e.target.value }))}
              className="col-span-2 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              type="text"
              placeholder="Product description (ingredients, weight, storage details...)"
              value={newItem.description}
              onChange={(e) => setNewItem((p) => ({ ...p, description: e.target.value }))}
              className="col-span-2 sm:col-span-6 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
          </form>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {catalog.map((item) => (
              <div
                key={item.id}
                className={`flex items-center justify-between gap-2 rounded-2xl border p-3.5 text-xs ${
                  !item.is_available
                    ? "border-rose-500/30 bg-rose-500/10"
                    : isSunlight
                      ? "border-slate-200 bg-slate-50"
                      : "border-white/10 bg-white/5"
                }`}
              >
                <div>
                  <div className="font-bold">{item.name}</div>
                  <div className="mt-0.5 font-bold text-emerald-400">
                    {formatPrice(item.price)} / {item.unit}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleSnoozeItem(item)}
                  className={`rounded-xl px-3 py-2 text-[11px] font-black transition ${
                    item.is_available
                      ? "bg-emerald-500/20 text-emerald-400 hover:bg-rose-500/20 hover:text-rose-400"
                      : "bg-rose-500 text-white hover:bg-emerald-500 hover:text-slate-950"
                  }`}
                >
                  {item.is_available ? "IN STOCK" : "SNOOZED (OOS)"}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: Digital Khata */}
      {activeTab === "khata" && (
        <section className={`rounded-3xl border p-5 ${cardSurface}`}>
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-base font-bold">Digital Khata Ledger</h2>
            <span className="rounded-full bg-amber-500/20 px-3 py-1 text-xs font-black text-amber-400">
              Net Due: {formatPrice(khata.net_outstanding || 0)}
            </span>
          </div>

          <form onSubmit={handleAddKhata} className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <input
              type="text"
              required
              placeholder="Customer name"
              value={newKhata.customer_name}
              onChange={(e) => setNewKhata((p) => ({ ...p, customer_name: e.target.value }))}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <input
              type="number"
              step="0.01"
              required
              placeholder="Amount"
              value={newKhata.amount}
              onChange={(e) => setNewKhata((p) => ({ ...p, amount: e.target.value }))}
              className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs outline-none"
            />
            <select
              value={newKhata.entry_type}
              onChange={(e) => setNewKhata((p) => ({ ...p, entry_type: e.target.value }))}
              className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value="credit">Credit (Due)</option>
              <option value="debit">Debit (Paid)</option>
            </select>
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-extrabold text-slate-950"
            >
              + Record
            </button>
          </form>

          <div className="space-y-2">
            {(khata.entries || []).map((entry) => {
              const reminderText = `Hello ${entry.customer_name}, reminder from ${activeShop.name}: ${entry.entry_type} ${formatPrice(entry.amount)} (${entry.note || "Khata"}).`;
              return (
                <div
                  key={entry.id}
                  className="flex items-center justify-between rounded-2xl border border-white/10 bg-white/5 px-4 py-3 text-xs"
                >
                  <div>
                    <div className="font-bold">{entry.customer_name}</div>
                    <div className="opacity-70">{entry.note}</div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span
                      className={`font-black ${
                        entry.entry_type === "credit" ? "text-amber-400" : "text-emerald-400"
                      }`}
                    >
                      {entry.entry_type === "credit" ? "+" : "-"}
                      {formatPrice(entry.amount)}
                    </span>
                    <a
                      href={`https://wa.me/?text=${encodeURIComponent(reminderText)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 py-1 font-bold text-emerald-400"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      Remind
                    </a>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 4: Smart Demand-Gap Alerts */}
      {activeTab === "alerts" && (
        <section className={`rounded-3xl border border-amber-400/30 p-5 ${cardSurface}`}>
          <h2 className="mb-4 text-base font-bold">
            Smart Demand-Gap Alerts ({activeShop.region_code})
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {demandAlerts.map((alert) => (
              <div
                key={alert.id}
                className="flex items-center justify-between rounded-2xl border border-amber-400/25 bg-amber-500/10 p-4 text-xs"
              >
                <div>
                  <div className="font-bold">{alert.query_text}</div>
                  <div className="mt-0.5 opacity-75">
                    {alert.count} searches • Suggested {formatPrice(alert.suggested_price)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleQuickStockDemand(alert)}
                  className="rounded-xl bg-amber-400 px-3 py-2 font-black text-slate-950"
                >
                  + Stock
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Printable Counter QR & ZATCA/GST Invoice Modal */}
      {qrOpen && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border border-slate-300 bg-white p-6 text-slate-950 shadow-2xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-700">
                Printable Counter QR & Tax Invoice
              </span>
              <button
                type="button"
                onClick={() => setQrOpen(false)}
                className="rounded-lg p-1 hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="mt-4 rounded-2xl border-2 border-dashed border-slate-300 p-5 text-center">
              <h3 className="text-xl font-black">{activeShop.name}</h3>
              <p className="text-xs text-slate-600">
                {activeShop.city} • {activeShop.postal_or_short_code || activeShop.landmark}
              </p>
              <div className="mx-auto my-4 inline-block rounded-2xl border-4 border-slate-900 bg-white p-3">
                <svg viewBox="0 0 21 21" className="h-36 w-36" aria-label="Shop QR Code">
                  <rect width="21" height="21" fill="#ffffff" />
                  <path
                    fill="#0f172a"
                    d="M1,1h7v7h-7z M2,2v5h5v-5z M3,3h3v3h-3z M13,1h7v7h-7z M14,2v5h5v-5z M15,3h3v3h-3z M1,13h7v7h-7z M2,14v5h5v-5z M3,15h3v3h-3z M9,2h2v2h-2z M10,5h2v2h-2z M9,9h3v3h-3z M13,10h2v2h-2z M16,9h3v2h-3z M10,13h2v3h-2z M13,14h3v2h-3z M17,13h3v3h-3z M14,17h2v3h-2z M18,17h2v3h-2z"
                  />
                </svg>
              </div>
              <div className="mt-3 rounded-xl bg-slate-100 p-3 text-start font-mono text-[11px] text-slate-800">
                <div className="font-bold">
                  {complianceInvoice?.compliance_standard || "TAX RECEIPT PREVIEW"}
                </div>
                <div>License: {activeShop.license_number || "VERIFIED-LOCAL"}</div>
                <div>
                  Tax: {activeRegion.tax_label} ({Math.round((activeRegion.tax_rate || 0) * 100)}%) •{" "}
                  {activeRegion.currency_code}
                </div>
                {complianceInvoice?.zatca_phase1_tlv_base64 && (
                  <div className="mt-1.5 break-all rounded bg-white p-1.5 text-[10px] text-emerald-800">
                    <strong>ZATCA TLV Base64:</strong> {complianceInvoice.zatca_phase1_tlv_base64}
                  </div>
                )}
                {complianceInvoice?.gst_breakdown && (
                  <div className="mt-1.5 rounded bg-white p-1.5 text-[10px] text-emerald-800">
                    <strong>GST Split:</strong> CGST {formatPrice(complianceInvoice.gst_breakdown.cgst_amount)} + SGST{" "}
                    {formatPrice(complianceInvoice.gst_breakdown.sgst_amount)}
                  </div>
                )}
              </div>
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-950 px-4 py-2 text-xs font-bold text-white"
              >
                <Printer className="h-4 w-4" />
                Print Standee
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
