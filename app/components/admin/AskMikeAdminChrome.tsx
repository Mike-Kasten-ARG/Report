"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ASK_MIKE_ADMIN_HREF,
  ASK_MIKE_ADMIN_KICKER,
  askMikeAdminNavActive,
  readyAskMikeAdminNav,
} from "../../lib/auth/askMikeAdmin";
import AskMikeAdminEmptyState from "./AskMikeAdminEmptyState";

/** In-page Ask Mike Admin tabs. Coders 2–4 appear here when they mark nav items ready. */
export default function AskMikeAdminChrome() {
  const pathname = usePathname() || "";
  const items = readyAskMikeAdminNav();
  const siblingPaths = items.map(function (item) {
    return item.path;
  });

  return (
    <div className="mb-6 border-b border-m-border pb-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">{ASK_MIKE_ADMIN_KICKER}</p>
        <span className="rounded-full border border-m-border px-2 py-0.5 text-[11px] font-medium uppercase tracking-wide text-m-text-muted">
          Master only
        </span>
      </div>
      {items.length ? (
        <nav
          className="mt-3 flex min-h-11 items-center gap-1 overflow-x-auto"
          aria-label={ASK_MIKE_ADMIN_KICKER}
          data-testid="ask-mike-admin-nav"
          style={{ WebkitOverflowScrolling: "touch" }}
        >
          {items.map(function (item) {
            const active = askMikeAdminNavActive(pathname, item.path, siblingPaths);
            return (
              <Link
                key={item.id}
                href={item.path || ASK_MIKE_ADMIN_HREF}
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
      ) : (
        <div className="mt-3" data-testid="ask-mike-admin-nav">
          <AskMikeAdminEmptyState
            title="No admin pages are ready"
            body="Ask Mike Admin is open, but no operator pages are listed yet."
          />
        </div>
      )}
    </div>
  );
}
