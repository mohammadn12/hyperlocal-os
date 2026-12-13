"use client";

import React from "react";
import PortalGuard from "@/components/PortalGuard";
import AdminView from "@/components/views/AdminView";

export default function AdminPortalPage() {
  return (
    <PortalGuard requiredRole="admin">
      <AdminView />
    </PortalGuard>
  );
}
