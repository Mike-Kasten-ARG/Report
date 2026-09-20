"use client";

import Link from "next/link";
import { UiEmpty } from "../UiStates";
import CrmUiError from "./CrmUiError";
import {
  contactsAccountHref,
  contactsAllHref,
  type ContactsEmptyView,
} from "../../lib/crm/contactsEmpty";

export default function ContactsEmptyState({
  view,
  nteCustomerId,
  onClearFilters,
  onRetry,
}: {
  view: ContactsEmptyView;
  nteCustomerId?: string;
  onClearFilters?: () => void;
  onRetry?: () => void;
}) {
  if (view.tone === "error") {
    return <CrmUiError error={view.body} />;
  }

  const accountHref = contactsAccountHref(nteCustomerId);
  const showAccountActions = view.kind === "account_empty" && !!nteCustomerId;
  const showClear =
    !!onClearFilters && (view.kind === "filtered_empty" || view.kind === "account_empty");
  const showRetry =
    !!onRetry &&
    (view.kind === "missing_url" ||
      view.kind === "missing_table" ||
      view.kind === "wrong_database" ||
      view.kind === "error");

  return (
    <UiEmpty>
      <p className="text-base font-medium text-white">{view.title}</p>
      <p className="mx-auto mt-2 max-w-xl">{view.body}</p>
      {showAccountActions || showClear || showRetry ? (
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {showAccountActions && accountHref ? (
            <Link href={accountHref} className="ui-btn px-4">
              Open account
            </Link>
          ) : null}
          {showAccountActions ? (
            <Link href={contactsAllHref()} className="ui-btn px-4">
              View all contacts
            </Link>
          ) : null}
          {showClear ? (
            <button type="button" className="ui-btn px-4" onClick={onClearFilters}>
              Clear filters
            </button>
          ) : null}
          {showRetry ? (
            <button type="button" className="ui-btn px-4" onClick={onRetry}>
              Retry
            </button>
          ) : null}
        </div>
      ) : null}
    </UiEmpty>
  );
}
