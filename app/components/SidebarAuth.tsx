"use client";

import { signOut, useSession } from "next-auth/react";
import { tenantLabelFromSession } from "../lib/auth/tenantFilter";
import { overlayTenantLabel } from "../lib/demo/overlay";
import { useDemoMode } from "../lib/demo/useDemoMode";

export default function SidebarAuth({ collapsed }: { collapsed: boolean }) {
  const { data, status } = useSession();
  const { enabled: demoMode } = useDemoMode();
  const user = data && data.user;

  if (status !== "authenticated" || !user) return null;

  const tenantLabel = overlayTenantLabel(demoMode, tenantLabelFromSession(user));

  return (
    <div className="p-4 border-t border-m-border shrink-0 space-y-2.5">
      {!collapsed ? (
        <>
          <p className="text-sm font-medium text-white truncate" title={user.username}>
            {user.username}
          </p>
          <p className="text-xs text-m-text-muted truncate" title={tenantLabel || "No tenant"}>
            {tenantLabel || "No tenant"}
          </p>
          <button
            type="button"
            onClick={function () {
              signOut({ callbackUrl: "/login" });
            }}
            className="ui-btn w-full"
          >
            Sign out
          </button>
        </>
      ) : (
        <button
          type="button"
          title="Sign out"
          onClick={function () {
            signOut({ callbackUrl: "/login" });
          }}
          className="flex h-11 w-full items-center justify-center rounded-lg text-m-text-muted hover:bg-m-card hover:text-white"
        >
          ⎋
        </button>
      )}
      {!collapsed ? <p className="text-[11px] text-m-text-muted/80">Ask Mike BI v1.0</p> : null}
    </div>
  );
}
