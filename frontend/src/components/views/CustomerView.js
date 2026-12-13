"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import {
  ArrowRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Eye,
  Filter,
  Heart,
  KeyRound,
  Map as MapIcon,
  MapPin,
  MessageCircle,
  Minus,
  Navigation,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Trash2,
  Truck,
  X,
  Zap,
} from "lucide-react";
import { useOS } from "@/context/OSContext";

const ShopMap = dynamic(() => import("./ShopMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 w-full items-center justify-center rounded-3xl border border-white/10 bg-slate-900/50 text-xs opacity-70">
      Loading OpenStreetMap...
    </div>
  ),
});

const REGION_CUSTOMER_ID = { SA: 4, IN: 8, GB: 11, US: 14, EU: 11, AE: 4 };
const REGION_DEFAULT_GPS = {
  SA: { lat: 24.7136, lng: 46.6753 },
  IN: { lat: 19.065, lng: 72.83 },
  GB: { lat: 51.538, lng: -0.141 },
  US: { lat: 40.715, lng: -73.956 },
  EU: { lat: 48.8566, lng: 2.3522 },
  AE: { lat: 25.2048, lng: 55.2708 },
};
const ORDER_STEPS = ["pending", "preparing", "ready_for_pickup", "out_for_delivery", "delivered"];
const STEP_LABELS = {
  pending: "Placed",
  preparing: "Packing",
  ready_for_pickup: "Ready",
  out_for_delivery: "On the Way",
  delivered: "Delivered",
};

const COLLECTIONS = [
  {
    id: "Grocery",
    title: "Fresh Market & Dairy",
    subtitle: "Daily organic staples",
    image: "/store/prod-grocery.jpg",
  },
  {
    id: "Pantry",
    title: "Dates, Oils & Pantry",
    subtitle: "Specialty regional picks",
    image: "/store/prod-dates.jpg",
  },
  {
    id: "Bakery",
    title: "Artisan Bakery & Deli",
    subtitle: "Baked fresh every morning",
    image: "/store/prod-bakery.jpg",
  },
  {
    id: "Wellness",
    title: "Grooming & Wellness",
    subtitle: "Studios, clinics & care",
    image: "/store/prod-wellness.jpg",
  },
];

function getProductImage(item, shop) {
  const text = `${item?.name || ""} ${shop?.category || ""}`.toLowerCase();
  if (
    text.includes("date") ||
    text.includes("olive") ||
    text.includes("tea") ||
    text.includes("atta") ||
    text.includes("rice") ||
    text.includes("spice") ||
    text.includes("mango") ||
    text.includes("مانجو")
  ) {
    return "/store/prod-dates.jpg";
  }
  if (
    text.includes("bread") ||
    text.includes("khubz") ||
    text.includes("sourdough") ||
    text.includes("egg") ||
    text.includes("coffee") ||
    text.includes("bacon") ||
    text.includes("bakery") ||
    text.includes("deli")
  ) {
    return "/store/prod-bakery.jpg";
  }
  if (
    text.includes("haircut") ||
    text.includes("groom") ||
    text.includes("barber") ||
    text.includes("clinic") ||
    text.includes("vitamin") ||
    text.includes("consultation") ||
    text.includes("check") ||
    text.includes("health")
  ) {
    return "/store/prod-wellness.jpg";
  }
  return "/store/prod-grocery.jpg";
}

export default function CustomerView() {
  const {
    apiBaseUrl,
    regionCode,
    activeRegion,
    themeMode,
    accessibilityMode,
    shops,
    activeShopId,
    setActiveShopId,
    formatPrice,
    lastVoiceEvent,
    liveEvent,
  } = useOS();

  const [categoryFilter, setCategoryFilter] = useState("All");
  const [searchTerm, setSearchTerm] = useState("");
  const [crossShopMatches, setCrossShopMatches] = useState([]);
  const [customerGps, setCustomerGps] = useState(REGION_DEFAULT_GPS.SA);
  const [geoShops, setGeoShops] = useState([]);
  const [filteredShops, setFilteredShops] = useState([]);
  const [showMap, setShowMap] = useState(false);
  const [catalog, setCatalog] = useState([]);
  const [itemTypeFilter, setItemTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState("featured");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [wishlist, setWishlist] = useState({});
  const [quickViewItem, setQuickViewItem] = useState(null);
  const [quickViewQty, setQuickViewQty] = useState(1);
  const [cart, setCart] = useState([]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [landmark, setLandmark] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("cash_on_delivery");
  const [fulfillmentMode, setFulfillmentMode] = useState("platform_rider");
  const [subPreference, setSubPreference] = useState("call_me");
  const [submitting, setSubmitting] = useState(false);
  const [orderNotice, setOrderNotice] = useState("");
  const [activeOrder, setActiveOrder] = useState(null);

  const isSunlight = themeMode === "sunlight";
  const isEasyMode = accessibilityMode === "easy_icon_mode";
  const surface = isSunlight
    ? "border-slate-200 bg-white text-slate-950 shadow-sm"
    : "border-white/10 bg-slate-950/75 text-slate-100 backdrop-blur-xl shadow-2xl";

  useEffect(() => {
    setCustomerGps(REGION_DEFAULT_GPS[regionCode] || REGION_DEFAULT_GPS.SA);
  }, [regionCode]);

  // Fetch distance-aware verified shops using real Haversine coordinates
  useEffect(() => {
    fetch(
      `${apiBaseUrl}/api/shops?region_code=${encodeURIComponent(regionCode)}&lat=${customerGps.lat}&lng=${customerGps.lng}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.shops) setGeoShops(d.shops);
      })
      .catch(() => {});
  }, [apiBaseUrl, regionCode, customerGps, shops]);

  const publicShops = useMemo(() => {
    const src = geoShops.length > 0 ? geoShops : shops;
    return src.filter((s) => s.verification_status === "verified");
  }, [geoShops, shops]);

  useEffect(() => {
    let list = publicShops;
    if (categoryFilter !== "All") {
      const f = categoryFilter.toLowerCase();
      list = list.filter((s) => {
        const c = s.category.toLowerCase();
        if (f === "wellness") return c.includes("groom") || c.includes("health") || c.includes("clinic");
        if (f === "bakery") return c.includes("bakery") || c.includes("deli") || c.includes("grocery");
        if (f === "pantry") return c.includes("grocery") || c.includes("spice");
        return c.includes(f);
      });
      if (list.length === 0) list = publicShops;
    }
    if (searchTerm.trim()) {
      const q = searchTerm.trim().toLowerCase();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          (s.landmark || "").toLowerCase().includes(q)
      );
    }
    setFilteredShops(list);
  }, [publicShops, categoryFilter, searchTerm]);

  const activeShop = useMemo(
    () => publicShops.find((s) => s.id === activeShopId) || publicShops[0] || null,
    [publicShops, activeShopId]
  );

  const fetchCatalog = useCallback(async () => {
    if (!activeShop) {
      setCatalog([]);
      return;
    }
    try {
      const res = await fetch(`${apiBaseUrl}/api/catalog/${activeShop.id}`);
      if (res.ok) {
        const data = await res.json();
        setCatalog(data.items || []);
      }
    } catch {
      setCatalog([]);
    }
  }, [apiBaseUrl, activeShop]);

  useEffect(() => {
    fetchCatalog();
    setCart([]);
    if (activeShop) {
      setLandmark(
        activeShop.postal_or_short_code
          ? `${activeShop.postal_or_short_code} — Near ${activeShop.landmark || activeShop.city}`
          : activeShop.landmark || activeShop.city
      );
    }
  }, [activeShop, fetchCatalog, lastVoiceEvent, liveEvent]);

  const fetchCustomerOrders = useCallback(() => {
    const customerId = REGION_CUSTOMER_ID[regionCode] || 4;
    fetch(`${apiBaseUrl}/api/orders?customer_id=${customerId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.orders?.length) {
          setActiveOrder(data.orders[0]);
        } else {
          setActiveOrder(null);
        }
      })
      .catch(() => {});
  }, [apiBaseUrl, regionCode]);

  useEffect(() => {
    fetchCustomerOrders();
  }, [fetchCustomerOrders, liveEvent]);

  const displayedCatalog = useMemo(() => {
    let list = [...catalog];
    if (itemTypeFilter !== "all") {
      list = list.filter((i) => i.item_type === itemTypeFilter);
    }
    if (inStockOnly) {
      list = list.filter((i) => i.is_available);
    }
    if (sortBy === "price_asc") {
      list.sort((a, b) => Number(a.price) - Number(b.price));
    } else if (sortBy === "price_desc") {
      list.sort((a, b) => Number(b.price) - Number(a.price));
    }
    return list;
  }, [catalog, itemTypeFilter, inStockOnly, sortBy]);

  const handleBackendSearch = async (e) => {
    e.preventDefault();
    if (!searchTerm.trim()) {
      setCrossShopMatches([]);
      return;
    }
    try {
      const [shopRes, itemRes] = await Promise.all([
        fetch(
          `${apiBaseUrl}/api/shops?region_code=${encodeURIComponent(
            regionCode
          )}&search=${encodeURIComponent(searchTerm.trim())}&lat=${customerGps.lat}&lng=${customerGps.lng}`
        ),
        fetch(
          `${apiBaseUrl}/api/search/items?region_code=${encodeURIComponent(
            regionCode
          )}&q=${encodeURIComponent(searchTerm.trim())}&lat=${customerGps.lat}&lng=${customerGps.lng}`
        ),
      ]);
      if (shopRes.ok) {
        const data = await shopRes.json();
        setFilteredShops((data.shops || []).filter((s) => s.verification_status === "verified"));
      }
      if (itemRes.ok) {
        const iData = await itemRes.json();
        setCrossShopMatches(iData.results || []);
      }
    } catch {
      // Keep client filter
    }
  };

  const handleCancelOrder = async (orderId) => {
    const res = await fetch(`${apiBaseUrl}/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "cancelled" }),
    });
    if (res.ok) fetchCustomerOrders();
  };

  const handleRateOrder = async (orderId, stars) => {
    const res = await fetch(`${apiBaseUrl}/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ customer_rating: stars }),
    });
    if (res.ok) fetchCustomerOrders();
  };

  const toggleWishlist = (itemId) => {
    setWishlist((prev) => ({ ...prev, [itemId]: !prev[itemId] }));
  };

  const addToCart = (item, qtyToAdd = 1) => {
    if (!item.is_available) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.id === item.id);
      if (existing) {
        return prev.map((c) => (c.id === item.id ? { ...c, qty: c.qty + qtyToAdd } : c));
      }
      return [...prev, { ...item, qty: qtyToAdd }];
    });
  };

  const updateCartQty = (itemId, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.id === itemId ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const removeFromCart = (itemId) => {
    setCart((prev) => prev.filter((c) => c.id !== itemId));
  };

  const handleRepeatLastOrder = () => {
    if (!activeOrder?.items?.length) return;
    const restored = activeOrder.items.map((it, idx) => ({
      id: it.catalog_item_id || `repeat-${idx}`,
      catalog_item_id: it.catalog_item_id || null,
      name: it.name,
      price: Number(it.unit_price || 0),
      qty: Number(it.qty || 1),
      unit: "unit",
      is_available: true,
    }));
    setCart(restored);
    setDrawerOpen(true);
  };

  const cartCount = useMemo(() => cart.reduce((sum, i) => sum + i.qty, 0), [cart]);
  const subtotal = useMemo(
    () => cart.reduce((sum, item) => sum + Number(item.price) * item.qty, 0),
    [cart]
  );
  const deliveryFee =
    fulfillmentMode === "self_pickup"
      ? 0
      : activeShop
        ? Number(activeShop.per_unit_delivery_fee) * 2
        : 0;
  const taxAmount = subtotal * Number(activeRegion.tax_rate || 0);
  const platformFee = subtotal * 0.05;
  const totalAmount = subtotal + deliveryFee + taxAmount + platformFee;

  const handlePlaceOrder = async () => {
    if (!activeShop || cart.length === 0) return;
    setSubmitting(true);
    setOrderNotice("");
    try {
      const customerId = REGION_CUSTOMER_ID[regionCode] || 4;
      const res = await fetch(`${apiBaseUrl}/api/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customer_id: customerId,
          shop_id: activeShop.id,
          items: cart.map((c) =>
            typeof c.id === "number"
              ? { catalog_item_id: c.id, qty: c.qty }
              : { name: c.name, qty: c.qty, unit_price: c.price }
          ),
          customer_lat: customerGps.lat,
          customer_lng: customerGps.lng,
          payment_method: paymentMethod,
          fulfillment_mode: fulfillmentMode,
          substitution_preference: subPreference,
          delivery_landmark: landmark,
        }),
      });
      if (!res.ok) throw new Error(`Order failed (HTTP ${res.status})`);
      const data = await res.json();
      setActiveOrder(data.order);
      setCart([]);
      setDrawerOpen(false);
      setOrderNotice(
        `Order #${data.order.id} placed! Share 4-digit Delivery OTP ${data.order.delivery_otp} on arrival.`
      );
    } catch (err) {
      setOrderNotice(err instanceof Error ? err.message : "Failed to place order");
    } finally {
      setSubmitting(false);
    }
  };

  const whatsappHref = useMemo(() => {
    const shopName = activeShop?.name || "Hyperlocal Shop";
    const lines =
      cart.length > 0
        ? cart.map((c) => `• ${c.qty}x ${c.name} (${formatPrice(c.price)})`).join("\n")
        : "• Express order inquiry from hyperlocal-os";
    const text = `Hello ${shopName}! Order via hyperlocal-os:\n${lines}\nFulfillment: ${fulfillmentMode}\nTotal est: ${formatPrice(
      totalAmount
    )}\nLandmark: ${landmark || activeRegion.region_name}`;
    return `https://wa.me/?text=${encodeURIComponent(text)}`;
  }, [activeShop, cart, fulfillmentMode, formatPrice, totalAmount, landmark, activeRegion]);

  const activeStepIdx = activeOrder ? Math.max(0, ORDER_STEPS.indexOf(activeOrder.status)) : -1;

  return (
    <div className="space-y-10">
      {/* 1. Shopify Announcement Strip */}
      <div className="rounded-2xl bg-gradient-to-r from-emerald-500 via-teal-400 to-cyan-400 px-4 py-2 text-center text-[11px] font-black uppercase tracking-widest text-slate-950 shadow-md">
        Express 12-Min Local Delivery • Free Self-Pickup on All Orders • Voice Shopping in EN / AR / HI
      </div>

      {/* Live Active Order Tracker + Rider Live Info + Reject/Cancel + Delivery OTP */}
      {activeOrder && (
        <section className={`rounded-3xl border border-emerald-400/40 p-5 ${surface}`}>
          {activeOrder.status === "rejected" || activeOrder.status === "cancelled" ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div>
                <span className="rounded-full bg-rose-500/20 px-2.5 py-0.5 font-black uppercase text-rose-400">
                  Order #{activeOrder.id} • {activeOrder.status}
                </span>
                <p className="mt-1.5 font-bold">
                  {activeOrder.reject_reason
                    ? `Merchant reason: ${activeOrder.reject_reason}`
                    : "Order was cancelled."}
                  {activeOrder.payment_status === "refunded"
                    ? " • Online payment automatically refunded to your Wallet."
                    : ""}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-[11px] font-black uppercase text-emerald-400">
                      <Zap className="h-3 w-3" />
                      Order #{activeOrder.id} • {activeOrder.shop_name}
                    </span>
                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase">
                      {activeOrder.payment_status?.replaceAll("_", " ")}
                    </span>
                  </div>
                  <h2 className="mt-1 text-base font-black">
                    ETA ~{activeOrder.eta_mins || 15} mins ({activeOrder.distance_units}{" "}
                    {activeRegion.distance_unit}) • {formatPrice(activeOrder.total_amount)}
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeOrder.status === "pending" && (
                    <button
                      type="button"
                      onClick={() => handleCancelOrder(activeOrder.id)}
                      className="rounded-xl border border-rose-400/40 bg-rose-500/15 px-3 py-2 text-xs font-bold text-rose-300"
                    >
                      Cancel Order
                    </button>
                  )}
                  {activeOrder.status !== "delivered" && (
                    <div className="flex items-center gap-2.5 rounded-2xl border border-amber-400/40 bg-amber-500/15 px-4 py-2">
                      <KeyRound className="h-5 w-5 text-amber-400" />
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                          Delivery OTP
                        </div>
                        <div className="font-mono text-xl font-black tracking-widest text-amber-400">
                          {activeOrder.delivery_otp}
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Assigned Rider Live Name, Phone & Location Card */}
              {activeOrder.rider_name && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <Navigation className="h-4 w-4 text-cyan-400" />
                    <span>
                      <strong>Rider:</strong> {activeOrder.rider_name} ({activeOrder.rider_phone}) •{" "}
                      <strong className="text-cyan-300">
                        {activeOrder.rider_checkpoint || activeOrder.rider_offer_status}
                      </strong>
                    </span>
                  </div>
                  <a
                    href={`tel:${activeOrder.rider_phone}`}
                    className="inline-flex items-center gap-1 rounded-full bg-cyan-400 px-3 py-1 font-black text-slate-950"
                  >
                    <Phone className="h-3 w-3" />
                    Call Rider
                  </a>
                </div>
              )}

              <div className="mt-4 grid grid-cols-5 gap-2 text-center text-[11px]">
                {ORDER_STEPS.map((step, idx) => {
                  const done = idx <= activeStepIdx;
                  return (
                    <div key={step} className="space-y-1.5">
                      <div
                        className={`h-1.5 rounded-full transition-all ${
                          done ? "bg-emerald-400" : "bg-white/10"
                        }`}
                      />
                      <span className={done ? "font-bold text-emerald-400" : "opacity-50"}>
                        {STEP_LABELS[step]}
                      </span>
                    </div>
                  );
                })}
              </div>

              {/* Post-Delivery 1-5 Star Rating */}
              {activeOrder.status === "delivered" && !activeOrder.customer_rating && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
                  <span className="font-bold">Rate your delivery experience:</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => handleRateOrder(activeOrder.id, n)}
                        className="rounded-lg border border-amber-400/40 bg-amber-500/15 px-2.5 py-1 font-black text-amber-400 hover:bg-amber-400 hover:text-slate-950"
                      >
                        {n} ★
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* 2. Shopify Dawn / Prestige Full-Bleed Editorial Hero Banner */}
      <section className="relative overflow-hidden rounded-[2rem] border border-white/15 shadow-2xl">
        <div
          className="absolute inset-0 bg-cover bg-center transition-transform duration-1000 hover:scale-105"
          style={{ backgroundImage: "url(/store/hero-banner.jpg)" }}
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/70 to-slate-950/35" />

        <div className="relative flex min-h-[360px] flex-col justify-between p-6 text-white sm:min-h-[420px] sm:p-10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/40 px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              {activeRegion.flag} {activeRegion.region_name} Collection
            </span>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/45 px-4 py-1.5 text-xs font-bold backdrop-blur-md transition hover:bg-emerald-500 hover:text-slate-950"
            >
              <ShoppingBag className="h-4 w-4" />
              Bag ({cartCount}) • {formatPrice(totalAmount)}
            </button>
          </div>

          <div className="my-6 max-w-2xl space-y-4">
            <h1 className="text-3xl font-black leading-tight tracking-tight sm:text-5xl">
              Curated Neighborhood Essentials, Delivered Fresh.
            </h1>
            <p className="max-w-xl text-sm text-slate-200/90 sm:text-base">
              Shop directly from verified local markets, artisan bakeries, and neighborhood
              studios — live shelf stock, zero hidden markups, and hands-free voice checkout.
            </p>

            {/* Hero Spotlight Search + CTAs */}
            <div className="flex flex-col gap-3 pt-2 sm:flex-row">
              <form onSubmit={handleBackendSearch} className="relative flex-1">
                <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-300" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder={`Search fresh dates, sourdough, milk, clinics...`}
                  className="w-full rounded-full border border-white/25 bg-black/45 py-3 pe-24 ps-11 text-sm text-white placeholder:text-slate-300 backdrop-blur-md outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  className="absolute end-1.5 top-1/2 -translate-y-1/2 rounded-full bg-white px-4 py-2 text-xs font-black text-slate-950 transition hover:bg-emerald-400"
                >
                  Search
                </button>
              </form>

              <a
                href="#catalog-grid"
                className="inline-flex items-center justify-center gap-2 rounded-full bg-emerald-500 px-6 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg transition hover:bg-emerald-400"
              >
                Shop Collection
                <ArrowRight className="h-4 w-4" />
              </a>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-200/85">
            <span className="inline-flex items-center gap-1.5">
              <Clock className="h-3.5 w-3.5 text-emerald-400" />
              ~12 min delivery
            </span>
            {activeOrder && (
              <button
                type="button"
                onClick={handleRepeatLastOrder}
                className="inline-flex items-center gap-1 font-bold text-cyan-300 underline hover:text-cyan-200"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Repeat Last Order
              </button>
            )}
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-bold text-emerald-300 underline hover:text-emerald-200"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              Order via WhatsApp
            </a>
          </div>
        </div>
      </section>

      {orderNotice && (
        <div className="flex items-center justify-between rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-5 py-3 text-xs font-bold text-emerald-300">
          <span>{orderNotice}</span>
          <button type="button" onClick={() => setOrderNotice("")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Cross-Shop Item Finder Results (When searching items across nearest & farther shops) */}
      {crossShopMatches.length > 0 && (
        <section className={`rounded-3xl border border-cyan-400/30 p-5 ${surface}`}>
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-black uppercase tracking-wider text-cyan-400">
              Available Across {crossShopMatches.length} Verified Stores (Sorted Nearest First)
            </h3>
            <button
              type="button"
              onClick={() => setCrossShopMatches([])}
              className="text-xs opacity-70 hover:opacity-100"
            >
              Clear
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {crossShopMatches.map((m) => (
              <div
                key={`${m.shop_id}-${m.item.id}`}
                className="flex items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/5 p-3 text-xs"
              >
                <div>
                  <div className="font-bold">{m.item.name}</div>
                  <div className="text-[11px] opacity-75">
                    {m.shop_name} • {m.distance} {m.distance_unit} • ~{m.estimated_eta_mins}m
                  </div>
                  <div className="mt-0.5 font-black text-emerald-400">
                    {formatPrice(m.item.price)}
                    {!m.within_delivery_radius && (
                      <span className="ms-1 text-[10px] text-amber-400">(Self-Pickup Only)</span>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveShopId(m.shop_id);
                    setCrossShopMatches([]);
                  }}
                  className="shrink-0 rounded-xl bg-emerald-500 px-3 py-2 font-black text-slate-950"
                >
                  Shop Here
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. Shop by Collection (4-Column Studio Photography Editorial Grid) */}
      <section className="space-y-4">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
              Curated Departments
            </p>
            <h2 className="text-2xl font-black tracking-tight">Shop by Collection</h2>
          </div>
          {categoryFilter !== "All" && (
            <button
              type="button"
              onClick={() => setCategoryFilter("All")}
              className="text-xs font-bold text-emerald-400 underline"
            >
              View All Collections
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {COLLECTIONS.map((col) => {
            const active = categoryFilter === col.id;
            return (
              <button
                key={col.id}
                type="button"
                onClick={() => setCategoryFilter(active ? "All" : col.id)}
                className={`group relative aspect-[4/3] overflow-hidden rounded-3xl border text-start transition ${
                  active ? "border-emerald-400 ring-2 ring-emerald-400" : "border-white/10"
                }`}
              >
                <img
                  src={col.image}
                  alt={col.title}
                  className="h-full w-full object-cover transition duration-700 group-hover:scale-110"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/30 to-transparent" />
                <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                  <div className="text-xs opacity-75">{col.subtitle}</div>
                  <div className="mt-0.5 flex items-center justify-between">
                    <span className="text-sm font-black sm:text-base">{col.title}</span>
                    <ArrowRight className="h-4 w-4 transition group-hover:translate-x-1" />
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 4. Verified Local Storefronts Selector + Optional Live Map */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-cyan-400">
              Direct From Merchants
            </p>
            <h2 className="text-2xl font-black tracking-tight">
              Verified Local Storefronts ({filteredShops.length})
            </h2>
          </div>

          <button
            type="button"
            onClick={() => setShowMap((v) => !v)}
            className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-xs font-bold transition ${
              showMap
                ? "border-emerald-400 bg-emerald-500 text-slate-950"
                : "border-white/15 bg-white/5 hover:bg-white/10"
            }`}
          >
            <MapIcon className="h-4 w-4" />
            {showMap ? "Hide Store Map" : "Explore on Map"}
          </button>
        </div>

        {showMap && (
          <ShopMap
            shops={filteredShops}
            regionCode={regionCode}
            activeShopId={activeShop?.id}
            onSelectShop={setActiveShopId}
            formatPrice={formatPrice}
          />
        )}

        <div className="flex gap-3 overflow-x-auto pb-2">
          {filteredShops.map((shop) => {
            const selected = shop.id === activeShop?.id;
            return (
              <button
                key={shop.id}
                type="button"
                onClick={() => setActiveShopId(shop.id)}
                className={`min-w-[260px] shrink-0 rounded-2xl border p-4 text-start transition ${surface} ${
                  selected
                    ? "border-emerald-400 ring-2 ring-emerald-400"
                    : "hover:border-emerald-400/50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-400">
                    <BadgeCheck className="h-3.5 w-3.5" />
                    {shop.category}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs font-black text-amber-400">
                    <Star className="h-3.5 w-3.5 fill-amber-400" />
                    {shop.rating}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-black">{shop.name}</h3>
                <p className="mt-1 flex items-center gap-1 truncate text-xs opacity-70">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  {shop.city} • {shop.landmark || shop.address_line}
                </p>
                <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-[11px]">
                  <span className="font-semibold">
                    {shop.distance_from_customer != null
                      ? `${shop.distance_from_customer} ${shop.distance_unit} • ~${shop.estimated_eta_mins}m`
                      : `Min ${formatPrice(shop.min_order_amount)}`}
                  </span>
                  <span className={shop.is_open ? "font-black text-emerald-400" : "font-black text-rose-400"}>
                    {!shop.within_delivery_radius
                      ? "PICKUP ONLY"
                      : shop.is_open
                        ? selected
                          ? "ACTIVE STORE"
                          : "OPEN"
                        : "PAUSED"}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. Shopify Dawn / Prestige 4:5 Photography Product Grid */}
      {activeShop && (
        <section id="catalog-grid" className="space-y-5">
          <div className="flex flex-col gap-3 border-b border-white/10 pb-4 md:flex-row md:items-end md:justify-between">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                {activeShop.name} • Live Shelf Inventory
              </p>
              <h2 className="text-2xl font-black tracking-tight sm:text-3xl">
                Featured Products &amp; Services
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <div className="flex items-center rounded-full border border-white/10 bg-white/5 p-1">
                {[
                  { id: "all", label: "All" },
                  { id: "product", label: "Products" },
                  { id: "service", label: "Services" },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setItemTypeFilter(tab.id)}
                    className={`rounded-full px-3 py-1 font-bold transition ${
                      itemTypeFilter === tab.id
                        ? "bg-emerald-500 text-slate-950"
                        : "opacity-75 hover:opacity-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setInStockOnly((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full border px-3.5 py-1.5 font-bold transition ${
                  inStockOnly
                    ? "border-emerald-400 bg-emerald-500/20 text-emerald-400"
                    : "border-white/10 bg-white/5 opacity-80"
                }`}
              >
                <Filter className="h-3.5 w-3.5" />
                In Stock
              </button>

              <select
                aria-label="Sort products"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                className="rounded-full border border-white/15 bg-slate-900 px-3.5 py-1.5 font-semibold text-white outline-none"
              >
                <option value="featured">Sort: Featured</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>

          <div
            className={`grid gap-6 ${
              isEasyMode
                ? "grid-cols-1 sm:grid-cols-2"
                : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-4"
            }`}
          >
            {displayedCatalog.map((item) => {
              const inCart = cart.find((c) => c.id === item.id);
              const available = item.is_available;
              const isLiked = !!wishlist[item.id];
              const imgSrc = getProductImage(item, activeShop);

              return (
                <article
                  key={item.id}
                  className={`group flex flex-col overflow-hidden rounded-3xl border transition ${
                    !available ? "opacity-55" : "hover:-translate-y-1 hover:border-emerald-400/45"
                  } ${surface}`}
                >
                  {/* 4:5 Editorial Product Photograph */}
                  <div className="relative aspect-[4/5] w-full overflow-hidden bg-slate-900">
                    <img
                      src={imgSrc}
                      alt={item.name}
                      onClick={() => {
                        setQuickViewItem(item);
                        setQuickViewQty(1);
                      }}
                      className="h-full w-full cursor-pointer object-cover transition duration-700 group-hover:scale-105"
                    />
                    <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-black/20" />

                    {/* Top Badges */}
                    <span className="absolute start-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-white backdrop-blur-md">
                      {available ? item.item_type : "Sold Out"}
                    </span>

                    <div className="absolute end-3 top-3 flex flex-col gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleWishlist(item.id)}
                        aria-label="Toggle wishlist"
                        className="rounded-full bg-black/50 p-2 text-white backdrop-blur-md transition hover:scale-110"
                      >
                        <Heart
                          className={`h-4 w-4 ${
                            isLiked ? "fill-rose-500 text-rose-500" : "text-white"
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setQuickViewItem(item);
                          setQuickViewQty(1);
                        }}
                        aria-label="Quick view product"
                        className="rounded-full bg-black/50 p-2 text-white backdrop-blur-md transition hover:scale-110"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </div>

                    {/* Floating Quick-Add Action on Image */}
                    {available && (
                      <div className="absolute inset-x-3 bottom-3">
                        {inCart ? (
                          <div className="flex items-center justify-between rounded-full bg-slate-950/90 px-2 py-1.5 text-white shadow-xl backdrop-blur-md">
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, -1)}
                              className="rounded-full bg-white/15 p-1.5 hover:bg-white/25"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="text-xs font-black text-emerald-400">
                              {inCart.qty} in Bag
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(item.id, 1)}
                              className="rounded-full bg-emerald-500 p-1.5 text-slate-950"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(item)}
                            className="w-full rounded-full bg-white/95 py-2.5 text-xs font-black uppercase tracking-wider text-slate-950 shadow-xl backdrop-blur-md transition hover:bg-emerald-400"
                          >
                            + Quick Add
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Clean Shopify Product Typography */}
                  <div className="flex flex-1 flex-col justify-between p-4">
                    <div>
                      <div className="flex items-center justify-between text-[11px] opacity-65">
                        <span className="truncate font-semibold">{activeShop.name}</span>
                        <span className="inline-flex items-center gap-0.5 text-amber-400">
                          <Star className="h-3 w-3 fill-amber-400" />
                          {activeShop.rating}
                        </span>
                      </div>
                      <h3
                        onClick={() => {
                          setQuickViewItem(item);
                          setQuickViewQty(1);
                        }}
                        className="mt-1 cursor-pointer text-sm font-bold leading-snug hover:text-emerald-400"
                      >
                        {item.name}
                      </h3>
                    </div>

                    <div className="mt-3 flex items-baseline justify-between">
                      <span className="text-base font-black text-emerald-400">
                        {formatPrice(item.price)}
                      </span>
                      <span className="text-[11px] opacity-60">
                        per {item.unit} • {item.stock_qty} left
                      </span>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* 6. Shopify-Style Multi-Column Storefront Footer */}
      <footer className={`rounded-[2rem] border p-6 sm:p-8 ${surface}`}>
        <div className="grid gap-6 text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-2">
            <div className="text-base font-black">hyperlocal-os</div>
            <p className="opacity-70">
              Global, 100% open-source voice-first neighborhood commerce storefront with live
              merchant inventory and verified regional compliance.
            </p>
          </div>
          <div className="space-y-1.5">
            <div className="font-black uppercase tracking-wider opacity-80">Collections</div>
            {COLLECTIONS.map((c) => (
              <div key={c.id} className="opacity-70">
                {c.title}
              </div>
            ))}
          </div>
          <div className="space-y-1.5">
            <div className="font-black uppercase tracking-wider opacity-80">Buyer Protection</div>
            <div className="flex items-center gap-1.5 opacity-80">
              <ShieldCheck className="h-4 w-4 text-emerald-400" /> Verified Merchant Licenses
            </div>
            <div className="flex items-center gap-1.5 opacity-80">
              <KeyRound className="h-4 w-4 text-amber-400" /> 4-Digit Delivery OTP Handshake
            </div>
            <div className="flex items-center gap-1.5 opacity-80">
              <CheckCircle2 className="h-4 w-4 text-cyan-400" /> ZATCA / GST Compliant Invoices
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="font-black uppercase tracking-wider opacity-80">Active Region</div>
            <div className="font-bold text-emerald-400">
              {activeRegion.flag} {activeRegion.region_name}
            </div>
            <div className="opacity-70">
              Currency: {activeRegion.currency_code} • {activeRegion.tax_label}{" "}
              {Math.round((activeRegion.tax_rate || 0) * 100)}%
            </div>
            <div className="opacity-70">Layout: {activeRegion.direction.toUpperCase()}</div>
          </div>
        </div>
      </footer>

      {/* Floating Bag Bar (Positioned Cleanly Above Voice Orb) */}
      {cartCount > 0 && !drawerOpen && (
        <div className="pointer-events-auto fixed inset-x-0 bottom-44 z-50 mx-auto max-w-xl px-4">
          <button
            type="button"
            onClick={() => setDrawerOpen(true)}
            className="flex w-full items-center justify-between rounded-full bg-white px-6 py-3.5 text-slate-950 shadow-2xl transition hover:bg-emerald-400"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-slate-950 text-xs font-black text-white">
                {cartCount}
              </span>
              <span className="text-sm font-black">{formatPrice(totalAmount)}</span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-black uppercase tracking-wider">
              Open Shopping Bag <ArrowRight className="h-4 w-4" />
            </span>
          </button>
        </div>
      )}

      {/* Shopify Product Quick-View Modal */}
      {quickViewItem && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div
            className={`grid w-full max-w-2xl overflow-hidden rounded-3xl border shadow-2xl sm:grid-cols-2 ${
              isSunlight
                ? "border-slate-200 bg-white text-slate-950"
                : "border-white/15 bg-slate-950 text-slate-100"
            }`}
          >
            <div className="relative aspect-square sm:aspect-auto">
              <img
                src={getProductImage(quickViewItem, activeShop)}
                alt={quickViewItem.name}
                className="h-full w-full object-cover"
              />
            </div>
            <div className="flex flex-col justify-between p-6">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
                    {activeShop?.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQuickViewItem(null)}
                    className="rounded-lg p-1 hover:bg-white/10"
                  >
                    <X className="h-5 w-5" />
                  </button>
                </div>
                <h3 className="mt-2 text-2xl font-black">{quickViewItem.name}</h3>
                <div className="mt-2 text-xl font-black text-emerald-400">
                  {formatPrice(quickViewItem.price)}{" "}
                  <span className="text-xs font-normal opacity-70">/ {quickViewItem.unit}</span>
                </div>
                <p className="mt-3 text-xs leading-relaxed opacity-80">
                  {quickViewItem.description ||
                    `Sourced fresh from ${activeShop?.name} (${activeShop?.city}).`}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2 rounded-2xl border border-white/10 bg-white/5 p-3 text-[11px]">
                  <div>
                    <span className="opacity-60">Brand / Maker:</span>{" "}
                    <strong>{quickViewItem.brand_manufacturer || activeShop?.name}</strong>
                  </div>
                  <div>
                    <span className="opacity-60">Origin:</span>{" "}
                    <strong>{quickViewItem.country_of_origin || activeRegion.region_name}</strong>
                  </div>
                  <div>
                    <span className="opacity-60">Mfg Date:</span>{" "}
                    <strong>{quickViewItem.mfg_date || "Fresh Batch"}</strong>
                  </div>
                  <div>
                    <span className="opacity-60">Expiry Date:</span>{" "}
                    <strong>{quickViewItem.expiry_date || "See Pack"}</strong>
                  </div>
                  {quickViewItem.mrp && (
                    <div className="col-span-2">
                      <span className="opacity-60">MRP:</span>{" "}
                      <span className="line-through opacity-70">{formatPrice(quickViewItem.mrp)}</span>{" "}
                      <strong className="text-emerald-400">You Save!</strong>
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="flex items-center rounded-full border border-white/15 px-2 py-1">
                    <button
                      type="button"
                      onClick={() => setQuickViewQty((q) => Math.max(1, q - 1))}
                      className="p-1.5"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <span className="w-8 text-center text-sm font-black">{quickViewQty}</span>
                    <button
                      type="button"
                      onClick={() => setQuickViewQty((q) => q + 1)}
                      className="p-1.5"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={!quickViewItem.is_available}
                    onClick={() => {
                      addToCart(quickViewItem, quickViewQty);
                      setQuickViewItem(null);
                      setDrawerOpen(true);
                    }}
                    className="flex-1 rounded-full bg-emerald-500 py-3 text-xs font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
                  >
                    Add to Bag
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Full-Height Shopify Slide-Over Shopping Bag Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-[70] flex justify-end bg-black/70 backdrop-blur-sm">
          <div
            className={`flex h-full w-full max-w-md flex-col border-s shadow-2xl ${
              isSunlight
                ? "border-slate-200 bg-white text-slate-950"
                : "border-white/15 bg-slate-950 text-slate-100"
            }`}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
              <div>
                <h3 className="text-base font-black uppercase tracking-wider">
                  Your Bag ({cartCount})
                </h3>
                <p className="text-xs opacity-65">{activeShop?.name}</p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                className="rounded-full p-2 hover:bg-white/10"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Free Self-Pickup Savings Banner */}
            <div className="bg-emerald-500/15 px-6 py-2.5 text-center text-xs font-bold text-emerald-400">
              {fulfillmentMode === "self_pickup"
                ? "Free Self-Pickup unlocked — 0 delivery fee!"
                : "Tip: Select Self-Pickup below to save 100% on delivery fees."}
            </div>

            {/* Scrollable Line Items + Fulfillment Options */}
            <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5 text-xs">
              {cart.length === 0 ? (
                <div className="py-12 text-center opacity-70">
                  <ShoppingBag className="mx-auto h-10 w-10 opacity-40" />
                  <p className="mt-3 text-sm font-bold">Your shopping bag is empty.</p>
                </div>
              ) : (
                <>
                  <div className="space-y-3">
                    {cart.map((c) => (
                      <div
                        key={c.id}
                        className="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 p-3"
                      >
                        <img
                          src={getProductImage(c, activeShop)}
                          alt={c.name}
                          className="h-16 w-16 rounded-xl object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate font-bold">{c.name}</div>
                          <div className="mt-0.5 font-black text-emerald-400">
                            {formatPrice(Number(c.price) * c.qty)}
                          </div>
                          <div className="mt-2 flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateCartQty(c.id, -1)}
                              className="rounded-lg border border-white/15 p-1"
                            >
                              <Minus className="h-3 w-3" />
                            </button>
                            <span className="font-black">{c.qty}</span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(c.id, 1)}
                              className="rounded-lg border border-white/15 p-1"
                            >
                              <Plus className="h-3 w-3" />
                            </button>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => removeFromCart(c.id)}
                          className="rounded-lg p-1.5 text-rose-400 hover:bg-rose-500/15"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* 3-Mode Fulfillment */}
                  <div>
                    <div className="mb-1.5 font-bold uppercase tracking-wider opacity-75">
                      Fulfillment
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: "platform_rider", label: "Rider", icon: Truck },
                        { id: "merchant_fleet", label: "Shop Boy", icon: Store },
                        { id: "self_pickup", label: "Self-Pickup", icon: ShoppingBag },
                      ].map((mode) => {
                        const Icon = mode.icon;
                        return (
                          <button
                            key={mode.id}
                            type="button"
                            onClick={() => setFulfillmentMode(mode.id)}
                            className={`flex flex-col items-center gap-1 rounded-2xl border p-2.5 font-bold transition ${
                              fulfillmentMode === mode.id
                                ? "border-emerald-400 bg-emerald-500/20 text-emerald-400"
                                : "border-white/10 bg-white/5 opacity-75"
                            }`}
                          >
                            <Icon className="h-4 w-4" />
                            <span>{mode.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Substitution Rule */}
                  <div>
                    <div className="mb-1.5 font-bold uppercase tracking-wider opacity-75">
                      If Out of Stock
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {[
                        { id: "auto_replace", label: "Auto-Replace" },
                        { id: "call_me", label: "Call Me" },
                        { id: "remove_item", label: "Remove" },
                      ].map((pref) => (
                        <button
                          key={pref.id}
                          type="button"
                          onClick={() => setSubPreference(pref.id)}
                          className={`rounded-xl border py-2 font-bold transition ${
                            subPreference === pref.id
                              ? "border-cyan-400 bg-cyan-500/20 text-cyan-300"
                              : "border-white/10 bg-white/5 opacity-75"
                          }`}
                        >
                          {pref.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {fulfillmentMode !== "self_pickup" && (
                    <input
                      type="text"
                      value={landmark}
                      onChange={(e) => setLandmark(e.target.value)}
                      placeholder="Delivery landmark / Short Address"
                      className="w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2.5 outline-none"
                    />
                  )}
                </>
              )}
            </div>

            {/* Sticky Drawer Checkout Footer */}
            {cart.length > 0 && (
              <div className="space-y-3 border-t border-white/10 px-6 py-4 text-xs">
                <div className="space-y-1">
                  <div className="flex justify-between opacity-75">
                    <span>Subtotal</span>
                    <span>{formatPrice(subtotal)}</span>
                  </div>
                  <div className="flex justify-between opacity-75">
                    <span>Delivery</span>
                    <span>{deliveryFee === 0 ? "FREE" : formatPrice(deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between opacity-75">
                    <span>
                      {activeRegion.tax_label} ({Math.round((activeRegion.tax_rate || 0) * 100)}%)
                    </span>
                    <span>{formatPrice(taxAmount)}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 text-base font-black text-emerald-400">
                    <span>Total</span>
                    <span>{formatPrice(totalAmount)}</span>
                  </div>
                </div>

                <div className="flex gap-2">
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    className="rounded-full border border-white/15 bg-slate-900 px-3 py-2.5 text-white"
                  >
                    <option value="cash_on_delivery">COD</option>
                    <option value="mada_card">Mada / Card</option>
                    <option value="upi">UPI</option>
                    <option value="wallet">Wallet</option>
                  </select>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handlePlaceOrder}
                    className="flex-1 rounded-full bg-emerald-500 py-3 font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
                  >
                    {submitting ? "Processing..." : `Checkout • ${formatPrice(totalAmount)}`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
