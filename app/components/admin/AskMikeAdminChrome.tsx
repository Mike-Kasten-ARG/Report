"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ASK_MIKE_ADMIN_HREF,
  askMikeAdminNavActive,
  readyAskMikeAdminNav,
} from "../../lib/auth/askMikeAdmin";

/** In-page Ask Mike Admin tabs. Coders 2–4 appear here when they mark nav items ready. */
export default function AskMikeAdminChrome() {
  const pathname = usePathname() || "";
  const items = readyAskMikeAdminNav();
  const siblingPaths = items.map(function (item) {
    return item.path;
  });

  return (
    <div className="mb-6">
      <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">Ask Mike Admin</p>
      <nav
        className="mt-3 flex min-h-11 items-center gap-1 overflow-x-auto"
        aria-label="Ask Mike Admin"
        data-testid="ask-mike-admin-nav"
      >
        {items.map(function (item) {
          const active = askMikeAdminNavActive(pathname, item.path, siblingPaths);
          return (
            <Link
              key={item.id}
              href={item.path || ASK_MIKE_ADMIN_HREF}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                active ? "bg-m-card text-white" : "text-m-text hover:bg-m-card/50 hover:text-white"
              }`}
            >
              {item.name}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
