"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { flushOfflineQueue, readOfflineQueue } from "@/lib/offlineQueue";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8002";

const WS_BASE_URL = API_BASE_URL.replace(/^http/i, "ws");

export const DEFAULT_REGION_PRESETS = {
  SA: {
    region_code: "SA",
    region_name: "Saudi Arabia (Riyadh)",
    flag: "🇸🇦",
    currency_code: "SAR",
    currency_symbol: "SAR",
    tax_label: "VAT",
    tax_rate: 0.15,
    distance_unit: "km",
    weight_unit: "kg",
    direction: "rtl",
    default_language: "ar",
    intl_locale: "ar-SA",
  },
  IN: {
    region_code: "IN",
    region_name: "India (Mumbai)",
    flag: "🇮🇳",
    currency_code: "INR",
    currency_symbol: "₹",
    tax_label: "GST",
    tax_rate: 0.05,
    distance_unit: "km",
    weight_unit: "kg",
    direction: "ltr",
    default_language: "hi",
    intl_locale: "en-IN",
  },
  US: {
    region_code: "US",
    region_name: "Global USD (New York)",
    flag: "🇺🇸",
    currency_code: "USD",
    currency_symbol: "$",
    tax_label: "Sales Tax",
    tax_rate: 0.08,
    distance_unit: "miles",
    weight_unit: "lb",
    direction: "ltr",
    default_language: "en",
    intl_locale: "en-US",
  },
  GB: {
    region_code: "GB",
    region_name: "United Kingdom (London)",
    flag: "🇬🇧",
    currency_code: "GBP",
    currency_symbol: "£",
    tax_label: "VAT",
    tax_rate: 0.2,
    distance_unit: "miles",
    weight_unit: "kg",
    direction: "ltr",
    default_language: "en",
    intl_locale: "en-GB",
  },
  EU: {
    region_code: "EU",
    region_name: "Europe (EUR)",
    flag: "🇪🇺",
    currency_code: "EUR",
    currency_symbol: "€",
    tax_label: "VAT",
    tax_rate: 0.19,
    distance_unit: "km",
    weight_unit: "kg",
    direction: "ltr",
    default_language: "en",
    intl_locale: "de-DE",
  },
  AE: {
    region_code: "AE",
    region_name: "UAE (Dubai)",
    flag: "🇦🇪",
    currency_code: "AED",
    currency_symbol: "AED",
    tax_label: "VAT",
    tax_rate: 0.05,
    distance_unit: "km",
    weight_unit: "kg",
    direction: "rtl",
    default_language: "ar",
    intl_locale: "ar-AE",
  },
};

const OSContext = createContext(null);

export function OSProvider({ children }) {
  const [role, setRole] = useState("customer");
  const [regionCode, setRegionCode] = useState("SA");
  const [regions, setRegions] = useState(DEFAULT_REGION_PRESETS);
  const [themeMode, setThemeMode] = useState("night");
  const [accessibilityMode, setAccessibilityMode] = useState("standard");
  const [tourDismissed, setTourDismissed] = useState(false);

  const [shops, setShops] = useState([]);
  const [loadingShops, setLoadingShops] = useState(false);
  const [activeShopId, setActiveShopId] = useState(1);
  const [voiceHistory, setVoiceHistory] = useState([]);
  const [lastVoiceEvent, setLastVoiceEvent] = useState(null);

  // Real-time WebSocket + Offline PWA + OTP/JWT Auth state
  const [wsConnected, setWsConnected] = useState(false);
  const [liveEvent, setLiveEvent] = useState(null);
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [authUser, setAuthUser] = useState(null);
  const [authToken, setAuthToken] = useState(null);

  const activeRegion = useMemo(
    () => regions[regionCode] || DEFAULT_REGION_PRESETS.SA,
    [regions, regionCode]
  );

  // Restore saved JWT auth session + register offline-first Service Worker
  useEffect(() => {
    if (typeof window === "undefined") return;
    setIsOnline(navigator.onLine);
    setOfflineQueueCount(readOfflineQueue().length);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }

    const savedToken = window.localStorage.getItem("hyperlocal_os_jwt");
    if (savedToken) {
      fetch(`${API_BASE_URL}/api/auth/me`, {
        headers: { Authorization: `Bearer ${savedToken}` },
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (data?.user) {
            setAuthToken(savedToken);
            setAuthUser(data.user);
          }
        })
        .catch(() => {});
    }
  }, []);

  // Sync live region presets from FastAPI backend
  useEffect(() => {
    let active = true;
    fetch(`${API_BASE_URL}/api/regions`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data?.regions) return;
        const merged = { ...DEFAULT_REGION_PRESETS };
        Object.entries(data.regions).forEach(([code, preset]) => {
          merged[code] = {
            ...(DEFAULT_REGION_PRESETS[code] || {}),
            ...preset,
          };
        });
        setRegions(merged);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  // Automatically update document dir ('rtl' vs 'ltr'), lang, and theme attribute
  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dir = activeRegion.direction || "ltr";
    document.documentElement.lang = activeRegion.default_language || "en";
    document.documentElement.dataset.theme = themeMode;
    document.documentElement.dataset.a11y = accessibilityMode;
  }, [activeRegion, themeMode, accessibilityMode]);

  const refreshShops = useCallback(
    async (overrideRegion) => {
      const targetRegion = overrideRegion || regionCode;
      setLoadingShops(true);
      try {
        const res = await fetch(
          `${API_BASE_URL}/api/shops?region_code=${encodeURIComponent(targetRegion)}`
        );
        if (res.ok) {
          const data = await res.json();
          const list = data.shops || [];
          setShops(list);
          if (list.length > 0) {
            setActiveShopId((prev) =>
              list.some((s) => s.id === prev) ? prev : list[0].id
            );
          }
        }
      } catch {
        // Retain previous state offline
      } finally {
        setLoadingShops(false);
      }
    },
    [regionCode]
  );

  useEffect(() => {
    refreshShops(regionCode);
  }, [regionCode, refreshShops]);

  // Auto-flush offline voice queue when connectivity returns
  const syncOfflineQueue = useCallback(async () => {
    const res = await flushOfflineQueue(API_BASE_URL);
    setOfflineQueueCount(res.remaining);
    if (res.flushed > 0) {
      refreshShops(regionCode);
    }
    return res;
  }, [regionCode, refreshShops]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handleOnline = () => {
      setIsOnline(true);
      syncOfflineQueue();
    };
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [syncOfflineQueue]);

  // Real-time WebSocket connection to /ws/events
  useEffect(() => {
    if (typeof window === "undefined") return;
    let ws = null;
    let reconnectTimer = null;
    let closed = false;

    const connect = () => {
      if (closed) return;
      try {
        ws = new WebSocket(`${WS_BASE_URL}/ws/events`);
        ws.onopen = () => setWsConnected(true);
        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data);
            if (parsed.type && parsed.type !== "pong") {
              setLiveEvent(parsed);
              if (["shop_toggled", "demo_reset"].includes(parsed.type)) {
                refreshShops(regionCode);
              }
            }
          } catch {
            // Ignore malformed messages
          }
        };
        ws.onclose = () => {
          setWsConnected(false);
          if (!closed) {
            reconnectTimer = setTimeout(connect, 4000);
          }
        };
        ws.onerror = () => {
          setWsConnected(false);
        };
      } catch {
        setWsConnected(false);
      }
    };

    connect();
    return () => {
      closed = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (ws) {
        try {
          ws.close();
        } catch {
          // Ignore
        }
      }
    };
  }, [regionCode, refreshShops]);

  const formatPrice = useCallback(
    (amount) => {
      const numeric = Number(amount ?? 0);
      const locale =
        activeRegion.intl_locale ||
        (activeRegion.direction === "rtl" ? "ar-SA" : "en-US");
      try {
        return new Intl.NumberFormat(locale, {
          style: "currency",
          currency: activeRegion.currency_code || "USD",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(numeric);
      } catch {
        return `${activeRegion.currency_symbol || "$"}${numeric.toFixed(2)}`;
      }
    },
    [activeRegion]
  );

  const recordVoiceEvent = useCallback(
    (event) => {
      setLastVoiceEvent(event);
      setVoiceHistory((prev) => [event, ...prev].slice(0, 12));
      refreshShops(regionCode);
    },
    [regionCode, refreshShops]
  );

  const loginWithToken = useCallback((token, user) => {
    setAuthToken(token);
    setAuthUser(user);
    if (typeof window !== "undefined") {
      window.localStorage.setItem("hyperlocal_os_jwt", token);
    }
    if (user?.role && ["customer", "merchant", "rider", "admin"].includes(user.role)) {
      setRole(user.role);
    }
  }, []);

  const logout = useCallback(() => {
    setAuthToken(null);
    setAuthUser(null);
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("hyperlocal_os_jwt");
    }
  }, []);

  const toggleThemeMode = useCallback(() => {
    setThemeMode((prev) => (prev === "night" ? "sunlight" : "night"));
  }, []);

  const toggleAccessibilityMode = useCallback(() => {
    setAccessibilityMode((prev) =>
      prev === "standard" ? "easy_icon_mode" : "standard"
    );
  }, []);

  const value = useMemo(
    () => ({
      apiBaseUrl: API_BASE_URL,
      role,
      setRole,
      regionCode,
      setRegionCode,
      regions,
      activeRegion,
      themeMode,
      setThemeMode,
      toggleThemeMode,
      accessibilityMode,
      setAccessibilityMode,
      toggleAccessibilityMode,
      tourDismissed,
      setTourDismissed,
      shops,
      loadingShops,
      refreshShops,
      activeShopId,
      setActiveShopId,
      voiceHistory,
      lastVoiceEvent,
      recordVoiceEvent,
      formatPrice,
      wsConnected,
      liveEvent,
      isOnline,
      offlineQueueCount,
      setOfflineQueueCount,
      syncOfflineQueue,
      authUser,
      authToken,
      loginWithToken,
      logout,
    }),
    [
      role,
      regionCode,
      regions,
      activeRegion,
      themeMode,
      toggleThemeMode,
      accessibilityMode,
      toggleAccessibilityMode,
      tourDismissed,
      shops,
      loadingShops,
      refreshShops,
      activeShopId,
      voiceHistory,
      lastVoiceEvent,
      recordVoiceEvent,
      formatPrice,
      wsConnected,
      liveEvent,
      isOnline,
      offlineQueueCount,
      syncOfflineQueue,
      authUser,
      authToken,
      loginWithToken,
      logout,
    ]
  );

  return <OSContext.Provider value={value}>{children}</OSContext.Provider>;
}

export function useOS() {
  const ctx = useContext(OSContext);
  if (!ctx) {
    throw new Error("useOS must be used within an OSProvider");
  }
  return ctx;
}
