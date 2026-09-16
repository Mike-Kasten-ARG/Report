"use client";

import Link from "next/link";
import type { CrmContact } from "../../lib/crm/contacts";
import { contactAccountLabel, contactPrimaryLine } from "../../lib/crm/contactsSource";
import { contactAccountHref } from "../../lib/crm/routes";

/**
 * Primary line for Contacts list + drawer: contact name · account name, same row.
 */
export default function ContactNameWithAccount({
  contact,
  heading,
}: {
  contact: CrmContact;
  heading?: boolean;
}) {
  const account = contactAccountLabel(contact);
  const href = contactAccountHref(contact);
  const line = contactPrimaryLine(contact);
  const nameClass = heading
    ? "min-w-0 truncate text-lg font-semibold text-white"
    : "min-w-0 truncate font-medium text-white";
  const accountClass = heading
    ? "min-w-0 truncate text-lg font-semibold text-white/85 hover:text-m-accent hover:underline"
    : "min-w-0 truncate font-medium text-white/80 hover:text-m-accent hover:underline";
  const accountPlain = heading
    ? "min-w-0 truncate text-lg font-semibold text-white/85"
    : "min-w-0 truncate font-medium text-white/80";

  const inner = (
    <>
      <span className={nameClass}>{contact.name}</span>
      {account ? (
        <>
          <span className="shrink-0 text-m-text-muted" aria-hidden="true">
            ·
          </span>
          {href ? (
            <Link
              href={href}
              className={accountClass}
              onClick={function (event) {
                event.stopPropagation();
              }}
            >
              {account}
            </Link>
          ) : (
            <span className={accountPlain}>{account}</span>
          )}
        </>
      ) : null}
    </>
  );

  if (heading) {
    return (
      <h2 id="crm-contact-drawer-title" className="mt-1 flex min-w-0 items-baseline gap-2" title={line}>
        {inner}
      </h2>
    );
  }

  return (
    <div className="flex min-w-0 items-baseline gap-2" title={line}>
      {inner}
    </div>
  );
}
