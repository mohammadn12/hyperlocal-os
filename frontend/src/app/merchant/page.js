"use client";

import React from "react";
import PortalGuard from "@/components/PortalGuard";
import MerchantView from "@/components/views/MerchantView";

export default function MerchantPortalPage() {
  return (
    <PortalGuard requiredRole="merchant">
      <MerchantView />
    </PortalGuard>
  );
}
