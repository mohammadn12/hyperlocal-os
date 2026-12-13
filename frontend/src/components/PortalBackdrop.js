"use client";

import React from "react";
import { usePathname } from "next/navigation";
import { useOS } from "@/context/OSContext";

const BACKDROP_BY_ROUTE = {
  "/": "/bg/customer.jpg",
  "/demo": "/bg/customer.jpg",
  "/merchant": "/bg/merchant.jpg",
  "/rider": "/bg/rider.jpg",
  "/admin": "/bg/admin.jpg",
};

export default function PortalBackdrop() {
  const pathname = usePathname() || "/";
  const { themeMode } = useOS();
  const isSunlight = themeMode === "sunlight";
  const imageUrl = BACKDROP_BY_ROUTE[pathname] || BACKDROP_BY_ROUTE["/"];

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden"
    >
      {/* Portal-Specific Atmospheric Backdrop Image */}
      <div
        className="absolute inset-0 scale-105 bg-cover bg-center bg-no-repeat transition-all duration-700"
        style={{
          backgroundImage: `url(${imageUrl})`,
          opacity: isSunlight ? 0.14 : 0.55,
        }}
      />

      {/* Theme-Adaptive Contrast Veil (Glassmorphic Night vs Outdoor Sunlight) */}
      <div
        className={`absolute inset-0 transition-colors duration-500 ${
          isSunlight
            ? "bg-gradient-to-b from-slate-50/92 via-white/90 to-slate-100/95"
            : "bg-gradient-to-b from-slate-950/75 via-slate-950/65 to-slate-950/85"
        }`}
      />
    </div>
  );
}
