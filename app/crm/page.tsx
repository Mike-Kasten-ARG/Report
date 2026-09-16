import ProductSwitcher from "../components/ProductSwitcher";

export default function CrmComingSoonPage() {
  return (
    <div
      className="relative flex min-h-dvh flex-col bg-m-dark text-m-text"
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

      <header className="relative z-10 shrink-0 px-4 py-4 sm:px-6">
        <ProductSwitcher variant="stacked" />
      </header>

      <main className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 pb-16 text-center">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">MCubed CRM</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-white sm:text-5xl">Coming soon</h1>
        <div className="mx-auto mt-6 h-px w-16 bg-m-accent" aria-hidden="true" />
        <p className="mt-6 max-w-md text-sm leading-relaxed text-m-text-muted">
          A dedicated CRM product is on the way. It will have its own sign-in — this page is a
          placeholder.
        </p>
      </main>
    </div>
  );
}
