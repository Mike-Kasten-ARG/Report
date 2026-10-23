"use client";

import { useSession } from "next-auth/react";
import { sidebarFooterTenantLabel, tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { overlayTenantLabel } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import { signOutAndClearDash, useDashCacheSession } from "../lib/format/useDashCacheSession";
import ThemeToggle from "./ThemeToggle";

export default function SidebarAuth({
  collapsed,
  selectedTenantId,
  tenants,
}: {
  collapsed: boolean;
  selectedTenantId?: string | null;
  tenants?: Array<{ id?: string | null; name?: string | null; companyTag?: string | null; displayLabel?: string | null }> | null;
}) {
  const { data, status } = useSession();
  useDashCacheSession();
  const { enabled: demoMode } = useDemoMode();
  const user = data && data.user;

  if (status !== "authenticated" || !user) return null;

  const tenantLabel = overlayTenantLabel(
    demoMode,
    sidebarFooterTenantLabel({
      selectedTenantId: selectedTenantId,
      tenants: tenants,
      sessionLabel: tenantLabelFromSession(user),
    })
  );

  return (
    <div className="min-w-0 overflow-x-hidden p-4 border-t border-m-border shrink-0 space-y-2.5">
      {!collapsed ? (
        <>
          <p className="text-sm font-medium text-m-text truncate" title={user.username}>
            {user.username}
          </p>
          <p className="text-xs text-m-text-muted truncate" title={tenantLabel || "No tenant"}>
            {tenantLabel || "No tenant"}
          </p>
          <ThemeToggle />
          <button
            type="button"
            onClick={function () {
              signOutAndClearDash("/login");
            }}
            className="ui-btn w-full"
          >
            Sign out
          </button>
        </>
      ) : (
        <>
          <ThemeToggle compact />
          <button
            type="button"
            title="Sign out"
            onClick={function () {
              signOutAndClearDash("/login");
            }}
            className="flex h-11 w-full items-center justify-center rounded-lg text-m-text-muted hover:bg-m-card hover:text-m-text"
          >
            ⎋
          </button>
        </>
      )}
      {!collapsed ? <p className="text-[11px] text-m-text-muted/80">Ask Mike BI v1.0</p> : null}
    </div>
  );
}
