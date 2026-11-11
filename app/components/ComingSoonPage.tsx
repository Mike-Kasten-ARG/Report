import { COMING_SOON_HEADING } from "../lib/comingSoon";

/**
 * Coming Soon body for Cycle Count / Truck Routing.
 * AppShell owns the module switcher and nav chrome (these products use chrome: "app").
 * Theme tokens (not hardcoded white) so Dark and Light both read.
 */

export default function ComingSoonPage({
  productName,
  body,
  heading = COMING_SOON_HEADING,
}: {
  productName: string;
  body: string;
  heading?: string;
}) {
  return (
    <div className="relative flex min-h-[70vh] flex-col items-center justify-center px-6 py-16 text-center text-m-text">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-[-6rem] top-[-4rem] h-80 w-80 rounded-full bg-m-accent-2/20 blur-3xl" />
        <div className="absolute bottom-[-5rem] right-[-3rem] h-72 w-72 rounded-full bg-m-accent/15 blur-3xl" />
      </div>

      <div className="relative z-10">
        <p className="text-xs font-medium uppercase tracking-[0.18em] text-m-accent">{productName}</p>
        <h1 className="mt-4 text-4xl font-semibold tracking-tight text-m-text sm:text-5xl">{heading}</h1>
        <div className="mx-auto mt-6 h-px w-16 bg-m-accent" aria-hidden="true" />
        <p className="mt-6 max-w-md text-sm leading-relaxed text-m-text-muted">{body}</p>
      </div>
    </div>
  );
}
