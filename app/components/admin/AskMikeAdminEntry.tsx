"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSession } from "next-auth/react";
import {
  ASK_MIKE_ADMIN_CHROME_LABEL,
  ASK_MIKE_ADMIN_HREF,
  ASK_MIKE_ADMIN_KICKER,
  canShowAskMikeAdminChrome,
  isAskMikeAdminPath,
} from "../../lib/auth/askMikeAdmin";
import Icon from "../icons/Icon";

type AskMikeAdminEntryProps = {
  variant?: "chip" | "nav";
  collapsed?: boolean;
  /** Optional override. Defaults to session Auth.js Master. */
  visible?: boolean;
  className?: string;
};

/**
 * Master-only Admin entry for app chrome (BI sidebar, CRM header, Collections).
 * Non-Master sessions get nothing — no disabled stub.
 */
export default function AskMikeAdminEntry({
  variant = "chip",
  collapsed = false,
  visible,
  className = "",
}: AskMikeAdminEntryProps) {
  const pathname = usePathname() || "";
  const { data } = useSession();
  const show =
    typeof visible === "boolean" ? visible : canShowAskMikeAdminChrome(data && data.user);
  if (!show) return null;

  const active = isAskMikeAdminPath(pathname);
  const extra = className ? " " + className : "";

  if (variant === "nav") {
    return (
      <Link
        href={ASK_MIKE_ADMIN_HREF}
        data-testid="ask-mike-admin-chrome-entry"
        aria-current={active ? "page" : undefined}
        aria-label={ASK_MIKE_ADMIN_KICKER}
        title={ASK_MIKE_ADMIN_KICKER}
        className={`flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
          active ? "bg-m-card text-m-text" : "text-m-text hover:bg-m-card/50 hover:text-m-text"
        }${extra}`}
      >
        <span className="icon-well icon-well-nav" aria-hidden="true">
          <Icon name="shield" size={20} />
        </span>
        {collapsed ? <span className="sr-only">{ASK_MIKE_ADMIN_CHROME_LABEL}</span> : <span>{ASK_MIKE_ADMIN_CHROME_LABEL}</span>}
      </Link>
    );
  }

  return (
    <Link
      href={ASK_MIKE_ADMIN_HREF}
      data-testid="ask-mike-admin-chrome-entry"
      aria-current={active ? "page" : undefined}
      aria-label={ASK_MIKE_ADMIN_KICKER}
      className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
        active ? "bg-m-card text-m-text" : "text-m-text hover:bg-m-card/50 hover:text-m-text"
      }${extra}`}
    >
      {ASK_MIKE_ADMIN_CHROME_LABEL}
    </Link>
  );
}
