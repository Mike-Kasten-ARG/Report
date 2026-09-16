/**
 * Contacts list empty / source-missing copy.
 * Honest states only — do not pretend filters failed when CRM_DATABASE_URL is unset.
 */

import { crmAccountHref, CRM_CONTACTS_HREF } from "./routes";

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
      title: "CRM_DATABASE_URL is not set",
      body:
        "Contacts read public.nte_contacts through CRM_DATABASE_URL. That env var is missing, so this list cannot load. Not inventing rows.",
    };
  }
  if (sourceKind === "wrong_database") {
    return {
      kind: "wrong_database",
      tone: "empty",
      title: "CRM_DATABASE_URL must not be the BI database",
      body:
        "Contacts must use CRM_DATABASE_URL, not DATABASE_URL. The list cannot load until those URLs are different.",
    };
  }
  if (sourceKind === "permission") {
    return {
      kind: "permission",
      tone: "error",
      title: "CRM contacts permission denied",
      body: error,
    };
  }
  if (sourceKind === "missing_table") {
    return {
      kind: "missing_table",
      tone: "empty",
      title: "public.nte_contacts was not found",
      body: error,
    };
  }
  if (error) {
    return {
      kind: "error",
      tone: "error",
      title: "Could not load contacts",
      body: error,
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
        ? "public.nte_contacts has no rows with nteCustomerId " +
          nteCustomerId +
          " that also match the current filters."
        : "public.nte_contacts has no rows with nteCustomerId " + nteCustomerId + ".",
    };
  }
  if (filtered) {
    return {
      kind: "filtered_empty",
      tone: "empty",
      title: "No matching contacts",
      body: "Nothing in public.nte_contacts matches these filters.",
    };
  }
  return {
    kind: "no_rows",
    tone: "empty",
    title: "No contacts",
    body: "public.nte_contacts returned zero rows. The source is connected; there is nothing to show.",
  };
}

export function contactsAccountHref(nteCustomerId?: string | null): string | null {
  return crmAccountHref(nteCustomerId);
}

export function contactsAllHref(): string {
  return CRM_CONTACTS_HREF;
}
