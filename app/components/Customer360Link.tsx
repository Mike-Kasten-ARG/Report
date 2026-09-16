import type { ReactNode } from "react";
import Link from "next/link";
import {
  customer360Href,
  customer360Id,
  type Customer360HrefInput,
} from "../lib/mikes360/customerHref";

const DEFAULT_CLASS =
  "inline-flex items-center gap-1.5 font-medium text-white hover:text-m-accent hover:underline underline-offset-2";

/**
 * In-app deep link to Mike's Customer 360 (`/mikes-360/customer?customer=`).
 * Collections Task List and calendar use this; Letters can pass `customerId`.
 * Renders plain text when no customer number is available.
 */
export default function Customer360Link({
  customerKey,
  customer,
  customerId,
  id,
  children,
  className,
  badge = true,
}: Customer360HrefInput & {
  children: ReactNode;
  className?: string;
  badge?: boolean;
}) {
  const input = { customerKey, customer, customerId, id };
  const key = customer360Id(input);
  if (!key) {
    return <span className={className}>{children}</span>;
  }
  return (
    <Link
      href={customer360Href(input)}
      className={className || DEFAULT_CLASS}
      title={"Open Customer 360 for " + key}
    >
      {children}
      {badge ? (
        <span className="text-[10px] font-medium uppercase tracking-wide text-m-accent">360</span>
      ) : null}
    </Link>
  );
}
