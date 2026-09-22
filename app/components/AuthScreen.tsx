import type { ReactNode } from "react";
import Link from "next/link";
import {
  AUTH_COMPANY_LINE,
  AUTH_SUITE_NAME,
} from "../lib/brand";
import BrandMark from "./BrandMark";

export const authLabelClass =
  "mb-1.5 block text-xs font-medium uppercase tracking-[0.14em] text-m-text-muted";

export const authFieldClass =
  "w-full min-h-11 rounded-xl border border-m-border bg-m-dark px-3.5 text-base text-m-text placeholder:text-m-text-muted/70 transition-colors focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/35";

export const authButtonClass =
  "w-full min-h-11 rounded-xl bg-m-accent px-3 text-sm font-semibold text-m-on-accent transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/70 focus-visible:ring-offset-2 focus-visible:ring-offset-m-card";

type AuthScreenProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function AuthBrandMark(_props: { size?: "md" | "lg" } = {}) {
  return (
    <BrandMark
      variant="sidebar"
      size="xl"
      alt={AUTH_SUITE_NAME + " logo"}
    />
  );
}

function BrandCopy() {
  return (
    <>
      <h1 className="mt-6 text-3xl font-semibold tracking-tight text-white">{AUTH_SUITE_NAME}</h1>
      <p className="mt-3 max-w-sm text-sm leading-relaxed text-m-text-muted">
        AI tools for operators — one command center for the numbers that run the company.
      </p>
      <div className="mt-8 h-px w-16 bg-m-accent" aria-hidden="true" />
    </>
  );
}

function CompanyLine() {
  return <p className="text-xs tracking-wide text-m-text-muted">{AUTH_COMPANY_LINE}</p>;
}

function AuthLegalLinks() {
  const linkClass =
    "transition-colors hover:text-m-text-muted/70 focus-visible:text-m-text-muted/70 focus-visible:outline-none";
  return (
    <nav
      aria-label="Legal"
      className="mt-5 flex items-center justify-center gap-2 text-[11px] leading-none text-m-text-muted/40"
    >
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
    </nav>
  );
}

export function AuthScreen({ title, subtitle, children, footer }: AuthScreenProps) {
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

      <div className="relative grid min-h-dvh w-full lg:grid-cols-[minmax(20rem,0.9fr)_minmax(24rem,1.1fr)]">
        <aside className="relative hidden min-h-dvh flex-col justify-center border-r border-m-border bg-m-sidebar px-12 py-16 lg:flex xl:px-16">
          <AuthBrandMark size="lg" />
          <BrandCopy />
        </aside>

        <div className="flex items-center justify-center px-4 py-10 sm:px-8">
          <div className="w-full max-w-[24rem]">
            <header className="mb-8 text-center lg:hidden">
              <AuthBrandMark size="md" />
              <h1 className="mt-4 text-2xl font-semibold tracking-tight text-white">{AUTH_SUITE_NAME}</h1>
              <div className="mx-auto mt-5 h-px w-12 bg-m-accent" aria-hidden="true" />
            </header>

            <div className="rounded-2xl border border-m-border bg-m-card px-6 py-8 shadow-lg shadow-black/25 sm:px-8 sm:py-9">
              <div className="mb-7">
                <h2 className="text-xl font-semibold tracking-tight text-white">{title}</h2>
                {subtitle ? (
                  <p className="mt-2 text-sm leading-relaxed text-m-text-muted">{subtitle}</p>
                ) : null}
              </div>
              {children}
              <div className="mt-6 text-center">
                {footer ? <div className="mb-3">{footer}</div> : null}
                <CompanyLine />
              </div>
            </div>
            <AuthLegalLinks />
          </div>
        </div>
      </div>
    </div>
  );
}
