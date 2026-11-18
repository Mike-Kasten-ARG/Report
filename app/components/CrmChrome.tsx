"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import { sessionCanEditProfileEmail } from "../lib/auth/profileEmailErrors";
import { PROFILE_HREF } from "../lib/auth/profileHref";
import { signOutAndClearDash, useDashCacheSession } from "../lib/format/useDashCacheSession";
import { CRM_NAV, crmNavActive } from "../lib/crm/nav";
import CrmAskMikeDesk, { CrmAskMikeButton } from "./CrmAskMikeDesk";
import AskMikeAdminEntry from "./admin/AskMikeAdminEntry";
import ProductSwitcher from "./ProductSwitcher";
import CrmRoleSwitch from "./crm/CrmRoleSwitch";
import { DemoChromeCluster } from "./DemoModeControls";
import TenantSwitcher from "./TenantSwitcher";

function CrmSessionControls() {
  const { data, status } = useSession();
  useDashCacheSession();
  const user = data && data.user;

  if (status !== "authenticated" || !user) return null;

  return (
    <div className="flex min-w-0 shrink-0 items-center justify-end gap-2">
      <p className="hidden max-w-[10rem] truncate text-sm font-medium text-m-text sm:block" title={user.username}>
        {user.username}
      </p>
      {sessionCanEditProfileEmail(user) ? (
        <Link href={PROFILE_HREF} className="ui-btn px-3">
          Profile
        </Link>
      ) : null}
      <TenantSwitcher className="ui-input w-auto min-w-[7rem] max-w-[9rem] sm:max-w-[12rem]" />
      <CrmAskMikeButton />
      <button
        type="button"
        onClick={function () {
          signOutAndClearDash("/login");
        }}
        className="ui-btn px-3"
      >
        Sign out
      </button>
    </div>
  );
}

/** Shared CRM chrome. Home / Accounts / Contacts / Activity / Audit pages own their bodies. */
export default function CrmChrome({ bookModeBadge }: { bookModeBadge?: ReactNode }) {
  const pathname = usePathname() || "";

  return (
    <header
      className="sticky top-0 z-20 border-b border-m-border bg-m-sidebar/95 backdrop-blur-md"
      style={{ paddingTop: "env(safe-area-inset-top, 0px)" }}
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-2 sm:px-6">
        <ProductSwitcher variant="inline" compactMark className="min-w-0 max-w-[11rem] sm:max-w-none" />
        {bookModeBadge}
        <CrmRoleSwitch />
        <AskMikeAdminEntry variant="chip" />
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
          <DemoChromeCluster />
          <CrmSessionControls />
        </div>
      </div>
      <nav
        className="flex min-h-11 items-center gap-1 overflow-x-auto px-3 pb-2 sm:px-6"
        aria-label="CRM"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {CRM_NAV.map(function (item) {
          const active = crmNavActive(pathname, item.path);
          return (
            <Link
              key={item.id}
              href={item.path}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active ? "bg-m-card text-m-text" : "text-m-text hover:bg-m-card/50 hover:text-m-text"
              }`}
            >
              {item.name}
            </Link>
          );
        })}
      </nav>
      <CrmAskMikeDesk />
    </header>
  );
}
