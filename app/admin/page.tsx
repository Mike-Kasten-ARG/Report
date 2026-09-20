import Link from "next/link";
import AskMikeAdminEmptyState from "../components/admin/AskMikeAdminEmptyState";
import AskMikeAdminPageHeader from "../components/admin/AskMikeAdminPageHeader";
import Icon, { IconWell } from "../components/icons/Icon";
import { ASK_MIKE_ADMIN_HREF, askMikeAdminOverviewTiles } from "../lib/auth/askMikeAdmin";

export const dynamic = "force-dynamic";

export default function AskMikeAdminPage() {
  const tiles = askMikeAdminOverviewTiles();

  return (
    <div>
      <AskMikeAdminPageHeader title="Operator workspace">
        Master-only pages for Ask Mike operators. Auth.js Master is required — a CRM book role or tab
        grant is not enough.
      </AskMikeAdminPageHeader>

      {tiles.length ? (
        <nav aria-label="Ask Mike Admin pages" className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
          {tiles.map(function (tile) {
            return (
              <Link
                key={tile.id}
                href={tile.path || ASK_MIKE_ADMIN_HREF}
                className="group flex min-h-[9.5rem] flex-col rounded-2xl border border-m-border bg-m-card p-5 transition-colors hover:border-m-accent/70 hover:bg-m-card/80 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent focus-visible:ring-offset-2 focus-visible:ring-offset-m-dark sm:p-6"
              >
                <IconWell name={tile.icon} size={24} className="mb-4" />
                <span className="text-lg font-semibold tracking-tight text-white">{tile.name}</span>
                <span className="mt-1.5 text-sm leading-relaxed text-m-text-muted">{tile.blurb}</span>
                <span className="mt-auto inline-flex items-center gap-0.5 pt-4 text-sm font-medium text-drill">
                  Open
                  <Icon name="chevron-right" size={16} className="transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            );
          })}
        </nav>
      ) : (
        <div className="mt-6">
          <AskMikeAdminEmptyState
            title="No admin pages are ready"
            body="Ask Mike Admin is open. Operator pages appear here when they are marked ready."
          />
        </div>
      )}

      <p className="mt-6 text-sm text-m-text-muted">
        Tenant and user administration that still lives under Master Settings stays at{" "}
        <Link href="/master-settings/tenants" className="text-m-accent hover:underline">
          Master Settings
        </Link>
        .
      </p>
    </div>
  );
}
