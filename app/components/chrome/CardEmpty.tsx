import type { ReactNode } from "react";
import type { IconName } from "../../lib/icons";
import Icon from "../icons/Icon";
import CardShell, { type CardShellTone } from "./CardShell";

export type CardEmptyProps = {
  kicker?: ReactNode;
  title?: ReactNode;
  children?: ReactNode;
  icon?: IconName;
  tone?: CardShellTone;
  className?: string;
};

/** Empty card that keeps the finished layout — personality copy stays, structure does not blank. */
export default function CardEmpty({
  kicker,
  title,
  children,
  icon,
  tone = "commentary",
  className,
}: CardEmptyProps) {
  return (
    <CardShell tone={tone} kicker={kicker} title={title} className={className}>
      <div className="flex items-start gap-3">
        {icon ? (
          <span className="icon-well icon-well-square shrink-0 text-commentary">
            <Icon name={icon} size={20} />
          </span>
        ) : null}
        <div className="text-sm leading-relaxed text-commentary">
          {children || "Nothing to show in this card yet."}
        </div>
      </div>
    </CardShell>
  );
}
