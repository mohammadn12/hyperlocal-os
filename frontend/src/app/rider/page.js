"use client";

import React from "react";
import PortalGuard from "@/components/PortalGuard";
import RiderView from "@/components/views/RiderView";

export default function RiderPortalPage() {
  return (
    <PortalGuard requiredRole="rider">
      <RiderView />
    </PortalGuard>
  );
}
