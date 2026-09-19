import type { ReactNode } from "react";
import CardShell, { type CardShellTone } from "./CardShell";

export type CardLoadingProps = {
  kicker?: ReactNode;
  title?: ReactNode;
  rows?: number;
  tone?: CardShellTone;
  className?: string;
  /** Personality line while the structure stays up. */
  status?: string;
};

export default function CardLoading({
  kicker,
  title,
  rows = 3,
  tone = "default",
  className,
  status,
}: CardLoadingProps) {
  const lines = [];
  for (let i = 0; i < rows; i++) {
    lines.push(<div key={i} className={"ui-skel ui-skel-line " + (i === rows - 1 ? "w-1/2" : "w-full")} />);
  }
  return (
    <CardShell tone={tone} kicker={kicker} title={title} className={className}>
      <div className="space-y-2" role="status" aria-live="polite">
        {lines}
        {status ? <p className="sr-only">{status}</p> : null}
      </div>
    </CardShell>
  );
}
