import Link from "next/link";
import { HELP_MODULES, featuredHelpLocation, helpArticleHref } from "../../lib/help/catalog";
import type { HelpLocation } from "../../lib/help/types";
import HelpArticleView from "./HelpArticleView";
import HelpAskButton from "./HelpAskButton";

function moduleTabClass(active: boolean) {
  return (
    "inline-flex min-h-11 shrink-0 items-center rounded-lg px-3 py-2 text-sm font-medium transition-colors " +
    (active ? "bg-m-card text-white" : "text-m-text hover:bg-m-card/50 hover:text-white")
  );
}

function articleLinkClass(active: boolean) {
  return (
    "block rounded-lg px-3 py-2.5 text-sm transition-colors min-h-11 " +
    (active ? "bg-m-accent/10 text-m-accent font-medium" : "text-m-text hover:bg-m-card/40 hover:text-white")
  );
}

export default function HelpDesk({ location }: { location?: HelpLocation | null }) {
  const resolved = location || featuredHelpLocation();
  const activeModule = resolved.module;
  const activeArticle = resolved.article;

  return (
    <div className="max-w-6xl">
      <p className="text-xs uppercase tracking-wide text-m-text-muted mb-1">Workspace</p>
      <h1 className="text-2xl font-bold text-white mb-1">Help</h1>
      <p className="text-sm text-m-text-muted mb-6">
        How to use Ask Mike BI, Ask Mike CRM, and Ask Mike Collections. Pick a product,
        then an article. Ask Mike BI has the full end-user catalog; CRM and Collections
        tabs stay on their own articles.
      </p>

      <nav
        className="flex min-h-11 items-center gap-1 overflow-x-auto pb-1"
        aria-label="Help modules"
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        {HELP_MODULES.map(function (module) {
          const active = module.id === activeModule.id;
          return (
            <Link
              key={module.id}
              href={helpArticleHref(module.id, module.articles[0].slug)}
              aria-current={active ? "page" : undefined}
              className={moduleTabClass(active)}
            >
              {module.name}
            </Link>
          );
        })}
      </nav>

      <div className="mt-6 grid gap-6 lg:grid-cols-[16.5rem_minmax(0,1fr)]">
        <aside className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">
            {activeModule.name}
          </p>
          <p className="mt-1 text-sm text-m-text-muted">{activeModule.blurb}</p>
          <ul className="mt-3 space-y-0.5">
            {activeModule.articles.map(function (article) {
              const href = helpArticleHref(activeModule.id, article.slug);
              const active = article.slug === activeArticle.slug;
              return (
                <li key={article.slug}>
                  <Link href={href} aria-current={active ? "page" : undefined} className={articleLinkClass(active)}>
                    {article.title}
                  </Link>
                </li>
              );
            })}
          </ul>
          {activeModule.screens.length ? (
            <div className="mt-5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-m-text-muted">In this module</p>
              <ul className="mt-2 space-y-0.5">
                {activeModule.screens.map(function (screen) {
                  return (
                    <li key={screen.path}>
                      <Link
                        href={screen.path}
                        className="block rounded-lg px-3 py-2 text-sm text-m-text hover:bg-m-card/40 hover:text-white min-h-11"
                      >
                        {screen.name}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <div className="mt-4">
            {activeModule.openKind === "ask-mike" ? (
              <HelpAskButton>Open Ask Mike</HelpAskButton>
            ) : (
              <Link href={activeModule.openHref} className="ui-btn-primary px-3">
                Open {activeModule.name}
              </Link>
            )}
          </div>
        </aside>
        <HelpArticleView module={activeModule} article={activeArticle} />
      </div>
    </div>
  );
}
