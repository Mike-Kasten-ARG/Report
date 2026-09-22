import type { ReactNode } from "react";
import Link from "next/link";
import {
  AUTH_COMPANY_LINE,
  AUTH_SUITE_NAME,
} from "../lib/brand";
import {
  LEGAL_CONTACT_EMAIL,
  LEGAL_EFFECTIVE_DATE,
} from "../lib/legal/publicPaths";
import BrandMark from "./BrandMark";

export const legalArticleClass =
  "legal-copy space-y-5 overflow-x-auto text-sm leading-relaxed text-m-text-muted " +
  "[&_a]:text-m-text-muted [&_a]:underline [&_a]:decoration-m-border [&_a]:underline-offset-2 hover:[&_a]:text-white " +
  "[&_h1]:mt-2 [&_h1]:text-2xl [&_h1]:font-semibold [&_h1]:tracking-tight [&_h1]:text-white " +
  "[&_h2]:mt-8 [&_h2]:text-base [&_h2]:font-semibold [&_h2]:tracking-tight [&_h2]:text-white [&_h2]:first:mt-0 " +
  "[&_h3]:mt-6 [&_h3]:text-sm [&_h3]:font-semibold [&_h3]:tracking-tight [&_h3]:text-white " +
  "[&_li]:leading-relaxed [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5 " +
  "[&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 " +
  "[&_hr]:my-8 [&_hr]:border-m-border " +
  "[&_strong]:font-semibold [&_strong]:text-white/90 " +
  "[&_code]:rounded [&_code]:bg-m-sidebar [&_code]:px-1 [&_code]:py-0.5 [&_code]:text-[13px] " +
  "[&_table]:w-full [&_table]:min-w-[36rem] [&_table]:border-collapse [&_table]:text-left " +
  "[&_th]:border [&_th]:border-m-border [&_th]:bg-m-sidebar [&_th]:px-3 [&_th]:py-2 [&_th]:align-top [&_th]:text-xs [&_th]:font-semibold [&_th]:text-white " +
  "[&_td]:border [&_td]:border-m-border [&_td]:px-3 [&_td]:py-2 [&_td]:align-top";

type LegalDocumentProps = {
  title?: string;
  children: ReactNode;
};

function LegalFooter() {
  const linkClass = "hover:text-m-text-muted";
  return (
    <footer className="mt-12 border-t border-m-border pt-6 text-xs leading-relaxed text-m-text-muted/70">
      <nav aria-label="Legal" className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Link href="/privacy" className={linkClass}>
          Privacy
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/terms" className={linkClass}>
          Terms
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/legal" className={linkClass}>
          Legal
        </Link>
        <span aria-hidden="true">·</span>
        <Link href="/login" className={linkClass}>
          Sign in
        </Link>
      </nav>
      <p className="mt-3">
        Questions:{" "}
        <a href={"mailto:" + LEGAL_CONTACT_EMAIL}>{LEGAL_CONTACT_EMAIL}</a>
        . {AUTH_SUITE_NAME}, {AUTH_COMPANY_LINE}.
      </p>
    </footer>
  );
}

export function LegalDocument({ title, children }: LegalDocumentProps) {
  return (
    <div
      className="relative min-h-dvh bg-m-dark text-m-text"
      style={{
        paddingTop: "env(safe-area-inset-top, 0px)",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
        paddingLeft: "env(safe-area-inset-left, 0px)",
        paddingRight: "env(safe-area-inset-right, 0px)",
      }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-[-6rem] top-[-4rem] h-80 w-80 rounded-full bg-m-accent-2/20 blur-3xl" />
        <div className="absolute bottom-[-5rem] right-[-3rem] h-72 w-72 rounded-full bg-m-accent/15 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
        <header className="mb-8">
          <Link href="/login" className="inline-flex items-center gap-3 text-m-text no-underline">
            <BrandMark variant="sidebar" size="md" alt={AUTH_SUITE_NAME + " logo"} />
            <span className="text-sm font-semibold tracking-tight text-white">{AUTH_SUITE_NAME}</span>
          </Link>
          {title ? (
            <>
              <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.16em] text-m-accent">
                DRAFT FOR COUNSEL REVIEW
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">{title}</h1>
              <p className="mt-3 text-sm leading-relaxed text-m-text-muted">
                {AUTH_SUITE_NAME} / Ask Mike, {AUTH_COMPANY_LINE}. Effective date: {LEGAL_EFFECTIVE_DATE}.
              </p>
            </>
          ) : null}
        </header>

        {title ? (
          <aside className="mb-8 rounded-xl border border-m-accent/25 bg-m-accent/10 px-4 py-3 text-sm leading-relaxed text-m-text-muted">
            <p>
              This page is a readable placeholder for counsel to replace. It is not a final,
              reviewed, or binding policy. Do not treat any statement here as a certification,
              audit result, or completed legal review.
            </p>
          </aside>
        ) : null}

        <article className={legalArticleClass}>{children}</article>

        <LegalFooter />
      </div>
    </div>
  );
}
