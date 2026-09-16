import type { ReactNode } from "react";

export const authLabelClass =
  "mb-1.5 block text-xs font-medium uppercase tracking-wide text-m-text-muted";

export const authFieldClass =
  "w-full min-h-11 rounded-lg border border-m-border bg-m-dark px-3.5 text-base text-m-text placeholder:text-m-text-muted/70 focus:border-m-accent focus:outline-none focus:ring-2 focus:ring-m-accent/35";

export const authButtonClass =
  "w-full min-h-11 rounded-lg bg-m-accent px-3 text-sm font-semibold text-m-on-accent hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-m-accent/60 focus-visible:ring-offset-2 focus-visible:ring-offset-m-card";

type AuthScreenProps = {
  title: string;
  subtitle?: string;
  children: ReactNode;
  footer?: ReactNode;
};

export function AuthBrandMark() {
  return (
    <img
      src="/mcubed-bi-logo.png"
      alt="MCubed BI logo"
      width={112}
      height={112}
      decoding="async"
      fetchPriority="high"
      className="mx-auto h-24 w-24 object-contain sm:h-28 sm:w-28"
    />
  );
}

export function AuthScreen({ title, subtitle, children, footer }: AuthScreenProps) {
  return (
    <div
      className="relative flex min-h-dvh items-center justify-center bg-m-dark px-4 py-8"
      style={{
        paddingTop: "max(2rem, env(safe-area-inset-top, 0px))",
        paddingBottom: "max(2rem, env(safe-area-inset-bottom, 0px))",
        paddingLeft: "max(1rem, env(safe-area-inset-left, 0px))",
        paddingRight: "max(1rem, env(safe-area-inset-right, 0px))",
      }}
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-[-6rem] h-72 w-72 -translate-x-1/2 rounded-full bg-m-accent-2/25 blur-3xl" />
        <div className="absolute bottom-[-3rem] right-[-1.5rem] h-56 w-56 rounded-full bg-m-accent/15 blur-3xl" />
      </div>

      <div className="relative w-full max-w-[24rem] sm:max-w-md">
        <div className="rounded-2xl border border-m-border bg-m-card px-6 py-8 shadow-lg shadow-black/25 sm:px-8 sm:py-10">
          <header className="mb-8 text-center">
            <AuthBrandMark />
            <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white">MCubed BI</h1>
            <p className="mt-1.5 text-sm leading-relaxed text-m-text-muted">{title}</p>
            {subtitle ? (
              <p className="mt-2 text-sm leading-relaxed text-m-text-muted">{subtitle}</p>
            ) : null}
          </header>
          {children}
          {footer ? <div className="mt-5 text-center">{footer}</div> : null}
        </div>
      </div>
    </div>
  );
}
