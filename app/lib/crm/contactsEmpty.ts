/**
 * Contacts list empty / source-missing copy.
 * Honest states only — do not pretend filters failed when the CRM book is unset.
 * Customer-facing titles/bodies stay human; classify still reads internal API errors.
 */

import { crmAccountHref, CRM_CONTACTS_HREF } from "./routes";
import { crmUserFacingError } from "./userFacing";

export type ContactsEmptyKind =
  | "missing_url"
  | "missing_table"
  | "wrong_database"
  | "permission"
  | "error"
  | "account_empty"
  | "filtered_empty"
  | "no_rows";

export type ContactsEmptyTone = "empty" | "error";

export type ContactsEmptyView = {
  kind: ContactsEmptyKind;
  tone: ContactsEmptyTone;
  title: string;
  body: string;
};

export type ContactsEmptyInput = {
  error?: string | null;
  nteCustomerId?: string | null;
  partyType?: string | null;
  contactType?: string | null;
  name?: string | null;
  email?: string | null;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function hasContactListFilters(filters: {
  partyType?: string | null;
  contactType?: string | null;
  name?: string | null;
  email?: string | null;
}): boolean {
  return !!(
    text(filters.partyType) ||
    text(filters.contactType) ||
    text(filters.name) ||
    text(filters.email)
  );
}

export function classifyContactsSourceError(error?: string | null): ContactsEmptyKind | null {
  const msg = text(error);
  if (!msg) return null;
  if (/CRM_DATABASE_URL is not set/i.test(msg)) return "missing_url";
  if (/must use CRM_DATABASE_URL/i.test(msg) || /not DATABASE_URL/i.test(msg)) return "wrong_database";
  if (/TODO\(backend\)/i.test(msg) || /permission denied/i.test(msg)) return "permission";
  if (/public\.nte_contacts was not found/i.test(msg)) return "missing_table";
  return null;
}

export function contactsEmptyView(input: ContactsEmptyInput): ContactsEmptyView {
  const error = text(input.error);
  const sourceKind = classifyContactsSourceError(error);
  if (sourceKind === "missing_url") {
    return {
      kind: "missing_url",
      tone: "empty",
      title: "Contacts aren’t connected yet",
      body: "Ask Mike couldn’t reach the contacts book. Nothing was invented.",
    };
  }
  if (sourceKind === "wrong_database") {
    return {
      kind: "wrong_database",
      tone: "empty",
      title: "Contacts aren’t connected yet",
      body: "Contacts need the CRM book, not the BI book. Nothing was invented.",
    };
  }
  if (sourceKind === "permission") {
    return {
      kind: "permission",
      tone: "error",
      title: "Could not load contacts",
      body: crmUserFacingError(error, "You don’t have permission to view contacts right now."),
    };
  }
  if (sourceKind === "missing_table") {
    return {
      kind: "missing_table",
      tone: "empty",
      title: "Contacts aren’t available yet",
      body: "The contacts book isn’t ready. Try again later.",
    };
  }
  if (error) {
    return {
      kind: "error",
      tone: "error",
      title: "Could not load contacts",
      body: crmUserFacingError(error, "Could not load contacts."),
    };
  }

  const nteCustomerId = text(input.nteCustomerId);
  const filtered = hasContactListFilters(input);
  if (nteCustomerId) {
    return {
      kind: "account_empty",
      tone: "empty",
      title: "No contacts for this account",
      body: filtered
        ? "No contacts on this account match the current filters."
        : "This account has no contacts yet.",
    };
  }
  if (filtered) {
    return {
      kind: "filtered_empty",
      tone: "empty",
      title: "No matching contacts",
      body: "Nothing matches these filters.",
    };
  }
  return {
    kind: "no_rows",
    tone: "empty",
    title: "No contacts",
    body: "The contacts book is connected, and there is nothing to show.",
  };
}

export function contactsAccountHref(nteCustomerId?: string | null): string | null {
  return crmAccountHref(nteCustomerId);
}

export function contactsAllHref(): string {
  return CRM_CONTACTS_HREF;
}
