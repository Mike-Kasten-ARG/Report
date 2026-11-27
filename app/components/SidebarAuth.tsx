"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { sessionCanEditProfileEmail } from "../lib/auth/profileEmailErrors";
import { PROFILE_HREF } from "../lib/auth/profileHref";
import { sidebarFooterTenantLabel, tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { PRODUCT_NAME } from "../lib/brand";
import { overlayTenantLabel } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";
import { signOutAndClearDash, useDashCacheSession } from "../lib/format/useDashCacheSession";

export default function SidebarAuth({
  collapsed,
  selectedTenantId,
  tenants,
  productName,
}: {
  collapsed: boolean;
  selectedTenantId?: string | null;
  tenants?: Array<{ id?: string | null; name?: string | null; companyTag?: string | null; displayLabel?: string | null }> | null;
  productName?: string | null;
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
  const showProfile = sessionCanEditProfileEmail(user);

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
          {showProfile ? (
            <Link href={PROFILE_HREF} className="ui-btn w-full text-center">
              Profile
            </Link>
          ) : null}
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
          {showProfile ? (
            <Link
              href={PROFILE_HREF}
              title="Profile"
              className="flex h-11 w-full items-center justify-center rounded-lg text-m-text-muted hover:bg-m-card hover:text-m-text"
            >
              P
            </Link>
          ) : null}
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
      {!collapsed ? (
        <p className="text-[11px] text-m-text-muted/80">{(productName || PRODUCT_NAME) + " v1.0"}</p>
      ) : null}
    </div>
  );
}
