"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Banknote,
  Bike,
  CheckCircle2,
  ExternalLink,
  KeyRound,
  MapPin,
  Navigation,
  Power,
  RefreshCw,
  Store,
  Zap,
} from "lucide-react";
import { useOS } from "@/context/OSContext";

const REGION_RIDER_ID = { SA: 5, IN: 9, GB: 12, US: 15, EU: 12, AE: 5 };

export default function RiderView() {
  const {
    apiBaseUrl,
    regionCode,
    activeRegion,
    themeMode,
    shops,
    formatPrice,
    lastVoiceEvent,
    liveEvent,
    authUser,
  } = useOS();

  const activeRiderId = Number(authUser?.sub || authUser?.id || REGION_RIDER_ID[regionCode] || 5);

  const [shiftOnline, setShiftOnline] = useState(true);
  const [orders, setOrders] = useState([]);
  const [allShopsMap, setAllShopsMap] = useState({});
  const [pinInputs, setPinInputs] = useState({});
  const [errorMap, setErrorMap] = useState({});
  const [updatingId, setUpdatingId] = useState(null);

  const isSunlight = themeMode === "sunlight";
  const cardSurface = isSunlight
    ? "border-slate-900/25 bg-white text-slate-950 shadow-sm"
    : "border-white/10 bg-slate-900/80 text-slate-100 backdrop-blur-xl";

  const loadQueue = useCallback(async () => {
    try {
      const [ordRes, shopsRes] = await Promise.all([
        fetch(`${apiBaseUrl}/api/orders`),
        fetch(`${apiBaseUrl}/api/shops`),
      ]);
      if (shopsRes.ok) {
        const map = {};
        ((await shopsRes.json()).shops || []).forEach((s) => {
          map[s.id] = s;
        });
        setAllShopsMap(map);
      }
      if (ordRes.ok) {
        setOrders((await ordRes.json()).orders || []);
      }
    } catch {
      // Retain state
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    loadQueue();
  }, [loadQueue, lastVoiceEvent, liveEvent]);

  const regionalOrders = useMemo(() => {
    const regionShopIds = new Set(shops.map((s) => s.id));
    const deliveryOnly = orders.filter((o) => o.fulfillment_mode !== "self_pickup");
    const filtered = deliveryOnly.filter((o) => regionShopIds.has(o.shop_id));
    return filtered.length > 0 ? filtered : deliveryOnly;
  }, [orders, shops]);

  const totalEarnings = useMemo(
    () =>
      regionalOrders.reduce(
        (sum, o) => sum + Number(o.delivery_fee || 0) + Number(o.surge_fee || 0),
        0
      ),
    [regionalOrders]
  );

  const codCashInHand = useMemo(
    () =>
      regionalOrders
        .filter((o) => o.payment_method === "cash_on_delivery" && o.status === "delivered")
        .reduce((sum, o) => sum + Number(o.total_amount || 0), 0),
    [regionalOrders]
  );

  const handleToggleShift = async () => {
    const next = !shiftOnline;
    setShiftOnline(next);
    await fetch(`${apiBaseUrl}/api/riders/${activeRiderId}/shift`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ is_online: next }),
    }).catch(() => {});
  };

  const handleRiderOfferAction = async (orderId, action, checkpoint) => {
    setUpdatingId(orderId);
    try {
      await fetch(`${apiBaseUrl}/api/orders/${orderId}/rider-action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          rider_id: activeRiderId,
          checkpoint,
        }),
      });
      await loadQueue();
    } finally {
      setUpdatingId(null);
    }
  };

  const handleAdvanceWithCode = async (order, nextStatus, codeField) => {
    setUpdatingId(order.id);
    setErrorMap((prev) => ({ ...prev, [order.id]: "" }));
    try {
      const riderId = REGION_RIDER_ID[regionCode] || 5;
      const body = { status: nextStatus, rider_id: riderId };
      const entered = (pinInputs[order.id] || "").trim();
      if (entered) {
        body[codeField] = entered;
      }
      const res = await fetch(`${apiBaseUrl}/api/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.detail || "Verification failed");
      }
      setPinInputs((prev) => ({ ...prev, [order.id]: "" }));
      await loadQueue();
    } catch (err) {
      setErrorMap((prev) => ({
        ...prev,
        [order.id]: err instanceof Error ? err.message : "Failed",
      }));
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Uber Driver / Dasher Outdoor Shift & Earnings HUD */}
      <div className={`flex flex-wrap items-center justify-between gap-4 rounded-3xl border p-5 ${cardSurface}`}>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleToggleShift}
            className={`inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-black transition ${
              shiftOnline
                ? "bg-emerald-500 text-slate-950 shadow-lg"
                : "bg-slate-700 text-slate-200"
            }`}
          >
            <Power className="h-5 w-5" />
            {shiftOnline ? "ONLINE • READY" : "OFFLINE"}
          </button>
          <div>
            <h2 className="text-lg font-black">Rider Radar ({activeRegion.region_code})</h2>
            <p className="text-xs opacity-75">
              High-contrast outdoor mode • Pickup PIN & Delivery OTP verified
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-2 text-center">
            <div className="text-[10px] font-bold uppercase opacity-80">Today&apos;s Earnings</div>
            <div className="text-lg font-black text-emerald-400">{formatPrice(totalEarnings)}</div>
          </div>
          <div className="rounded-2xl border border-amber-400/35 bg-amber-500/15 px-4 py-2 text-center">
            <div className="flex items-center justify-center gap-1 text-[10px] font-bold uppercase opacity-80">
              <Banknote className="h-3.5 w-3.5 text-amber-400" />
              COD Cash-in-Hand
            </div>
            <div className="text-lg font-black text-amber-400">{formatPrice(codCashInHand)}</div>
          </div>
          <button
            type="button"
            onClick={loadQueue}
            className="rounded-2xl border border-white/15 p-3 hover:bg-white/10"
            title="Refresh queue"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {!shiftOnline ? (
        <div className={`rounded-3xl border p-10 text-center ${cardSurface}`}>
          <Bike className="mx-auto h-10 w-10 opacity-40" />
          <p className="mt-3 text-sm font-bold opacity-75">
            You are currently OFFLINE. Tap the green switch above to start receiving nearby jobs.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {regionalOrders.map((order) => {
            const shop = allShopsMap[order.shop_id];
            const earnings = Number(order.delivery_fee || 0) + Number(order.surge_fee || 0);
            const isPickedUp = order.status === "out_for_delivery";
            const isDelivered = order.status === "delivered";
            const navUrl = shop
              ? `https://www.openstreetmap.org/?mlat=${shop.lat}&mlon=${shop.lng}#map=16/${shop.lat}/${shop.lng}`
              : "#";

            return (
              <div key={order.id} className={`rounded-3xl border p-5 ${cardSurface}`}>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[11px] font-black uppercase text-cyan-400">
                      Order #{order.id} • {order.status.replaceAll("_", " ")}
                    </span>
                    <h3 className="mt-2 flex items-center gap-1.5 text-base font-black">
                      <Store className="h-4 w-4 text-emerald-400" />
                      {shop ? shop.name : `Shop #${order.shop_id}`}
                    </h3>
                  </div>

                  <div className="text-end">
                    <div className="text-lg font-black text-emerald-400">{formatPrice(earnings)}</div>
                    {Number(order.surge_fee || 0) > 0 && (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-bold text-amber-400">
                        <Zap className="h-3 w-3" />+{formatPrice(order.surge_fee)} surge
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-3 space-y-2 rounded-2xl border border-white/10 bg-white/5 p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-1.5">
                      <MapPin className="h-4 w-4 shrink-0 text-emerald-400" />
                      <strong>Pickup:</strong>{" "}
                      {shop ? `${shop.postal_or_short_code || ""} ${shop.landmark || shop.address_line}` : "Shop Counter"}
                    </span>
                    {shop && (
                      <a
                        href={navUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-cyan-500/20 px-2 py-1 font-bold text-cyan-400"
                      >
                        Map <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                  <p className="flex items-center gap-1.5">
                    <Navigation className="h-4 w-4 shrink-0 text-cyan-400" />
                    <strong>Drop:</strong> {order.delivery_landmark || "Customer Pin"}
                  </p>
                  {order.payment_method === "cash_on_delivery" ? (
                    <p className="font-bold text-amber-400">
                      COD Order — Collect Cash: {formatPrice(order.total_amount)}
                    </p>
                  ) : (
                    <p className="font-bold text-emerald-400">
                      PAID ONLINE — Do Not Collect Cash
                    </p>
                  )}
                  {order.rider_checkpoint && (
                    <p className="text-cyan-300">
                      <strong>Live Checkpoint:</strong> {order.rider_checkpoint}
                    </p>
                  )}
                </div>

                {errorMap[order.id] && (
                  <p className="mt-2 text-xs font-bold text-rose-400">{errorMap[order.id]}</p>
                )}

                {/* Offered Job -> Accept or Reject (Auto-Reassign to Next Nearest Rider) */}
                {!isDelivered && order.rider_offer_status === "offered" && (
                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={updatingId === order.id}
                      onClick={() => handleRiderOfferAction(order.id, "accept")}
                      className="rounded-2xl bg-emerald-500 py-3 text-xs font-black text-slate-950 hover:bg-emerald-400"
                    >
                      Accept Delivery
                    </button>
                    <button
                      type="button"
                      disabled={updatingId === order.id}
                      onClick={() => handleRiderOfferAction(order.id, "reject")}
                      className="rounded-2xl border border-rose-400/40 bg-rose-500/15 py-3 text-xs font-black text-rose-300 hover:bg-rose-500/25"
                    >
                      Reject (Auto-Reassign)
                    </button>
                  </div>
                )}

                {/* Live Location Checkpoint Pings for Customer Tracking */}
                {!isDelivered && order.rider_offer_status !== "offered" && (
                  <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                    {["Arrived at Shop", "En Route to Drop", "Arriving in 2 mins"].map((cp) => (
                      <button
                        key={cp}
                        type="button"
                        onClick={() => handleRiderOfferAction(order.id, "update_location", cp)}
                        className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 font-bold text-cyan-300 hover:bg-cyan-500/25"
                      >
                        Ping: {cp}
                      </button>
                    ))}
                  </div>
                )}

                {/* Oversized 52px Outdoor Controls with Pickup PIN / Delivery OTP */}
                {!isDelivered && (
                  <div className="mt-4 space-y-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="h-4 w-4 shrink-0 text-amber-400" />
                      <input
                        type="text"
                        maxLength={4}
                        value={pinInputs[order.id] || ""}
                        onChange={(e) =>
                          setPinInputs((p) => ({ ...p, [order.id]: e.target.value }))
                        }
                        placeholder={
                          isPickedUp
                            ? `Customer Delivery OTP (demo: ${order.delivery_otp})`
                            : `Merchant Pickup PIN (demo: ${order.pickup_pin})`
                        }
                        className="flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 font-mono text-xs outline-none"
                      />
                    </div>

                    {!isPickedUp ? (
                      <button
                        type="button"
                        disabled={updatingId === order.id}
                        onClick={() =>
                          handleAdvanceWithCode(order, "out_for_delivery", "verify_pickup_pin")
                        }
                        className="w-full rounded-2xl bg-cyan-400 py-3.5 text-sm font-black text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
                      >
                        {updatingId === order.id ? "Verifying PIN..." : "Confirm Pickup & Start Trip"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={updatingId === order.id}
                        onClick={() =>
                          handleAdvanceWithCode(order, "delivered", "verify_delivery_otp")
                        }
                        className="w-full rounded-2xl bg-emerald-500 py-3.5 text-sm font-black text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                      >
                        {updatingId === order.id ? "Verifying OTP..." : "Confirm Delivered & Complete"}
                      </button>
                    )}
                  </div>
                )}

                {isDelivered && (
                  <div className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-2xl border border-emerald-400/30 bg-emerald-500/15 py-3 text-xs font-bold text-emerald-400">
                    <CheckCircle2 className="h-4 w-4" />
                    Delivered & Payout Settled
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
