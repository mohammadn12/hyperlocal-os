"use client";

import React, { useEffect } from "react";
import { CircleMarker, MapContainer, Popup, TileLayer, useMap } from "react-leaflet";
import "leaflet/dist/leaflet.css";

function RecenterMap({ center }) {
  const map = useMap();
  useEffect(() => {
    if (center && center.length === 2) {
      map.setView(center, 12, { animate: true });
    }
  }, [center, map]);
  return null;
}

const REGION_CENTERS = {
  SA: [24.7136, 46.6753],
  IN: [19.076, 72.8777],
  GB: [51.5072, -0.1276],
  US: [40.7128, -74.006],
  EU: [48.8566, 2.3522],
  AE: [25.2048, 55.2708],
};

export default function ShopMap({ shops, regionCode, activeShopId, onSelectShop, formatPrice }) {
  const center =
    shops && shops.length > 0
      ? [shops[0].lat, shops[0].lng]
      : REGION_CENTERS[regionCode] || REGION_CENTERS.SA;

  return (
    <div className="relative h-64 w-full overflow-hidden rounded-3xl border border-white/15 shadow-lg sm:h-72">
      <MapContainer
        center={center}
        zoom={12}
        scrollWheelZoom={false}
        style={{ height: "100%", width: "100%", zIndex: 1 }}
      >
        <RecenterMap center={center} />
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {(shops || []).map((shop) => {
          const isSelected = shop.id === activeShopId;
          return (
            <CircleMarker
              key={shop.id}
              center={[shop.lat, shop.lng]}
              radius={isSelected ? 12 : 9}
              pathOptions={{
                color: isSelected ? "#06b6d4" : "#10b981",
                fillColor: isSelected ? "#06b6d4" : "#10b981",
                fillOpacity: 0.85,
                weight: 3,
              }}
              eventHandlers={{
                click: () => onSelectShop && onSelectShop(shop.id),
              }}
            >
              <Popup>
                <div className="min-w-[160px] text-xs text-slate-900">
                  <div className="font-bold">{shop.name}</div>
                  <div className="text-slate-600">{shop.category}</div>
                  <div className="mt-1">
                    {shop.landmark || shop.address_line}
                  </div>
                  <div className="mt-1 font-semibold text-emerald-700">
                    Min: {formatPrice ? formatPrice(shop.min_order_amount) : shop.min_order_amount}
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
