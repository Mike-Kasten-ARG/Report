import React, { type ReactNode } from "react";

export type CardShellTone = "default" | "forecast" | "alert" | "commentary";

export type CardShellProps = {
  tone?: CardShellTone;
  kicker?: ReactNode;
  title?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  padded?: boolean;
};

const TONE_CLASS: Record<CardShellTone, string> = {
  default: "card-shell",
  forecast: "card-shell card-shell-forecast",
  alert: "card-shell card-shell-alert",
  commentary: "card-shell card-shell-commentary",
};

/**
 * Finished-card layout for P0 progressive loading.
 * Skeleton / empty / error must match this padding, radius, and kicker row.
 */
export default function CardShell({
  tone = "default",
  kicker,
  title,
  footer,
  children,
  className,
  padded = true,
}: CardShellProps) {
  return (
    <section className={TONE_CLASS[tone] + (className ? " " + className : "")}>
      <div className={padded ? "p-4 sm:p-5" : ""}>
        {kicker ? <p className="card-shell-kicker">{kicker}</p> : null}
        {title ? <div className="card-shell-title">{title}</div> : null}
        <div className={kicker || title ? "mt-3" : ""}>{children}</div>
        {footer ? <div className="card-shell-footer">{footer}</div> : null}
      </div>
    </section>
  );
}
