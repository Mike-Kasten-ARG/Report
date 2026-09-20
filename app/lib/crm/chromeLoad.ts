/**
 * Chrome-first CRM loads (same class as Letters #130 / 360 #98).
 * Paint shell + a lite list; defer COUNT / DISTINCT / full-book scans.
 */

export const CRM_ACCOUNTS_LITE_LIMIT = 80;
export const CRM_ACCOUNTS_FULL_LIMIT = 200;
export const CRM_CONTACTS_LITE_PAGE_SIZE = 50;
export const CRM_QUOTES_LITE_LIMIT = 80;
export const CRM_QUOTES_FULL_LIMIT = 200;

export function parseLiteFlag(value?: string | string[] | null): boolean {
  const raw = Array.isArray(value) ? value[0] : value;
  const text = String(raw == null ? "" : raw).trim().toLowerCase();
  return text === "1" || text === "true" || text === "yes";
}

export function sliceLiteList<T>(rows: T[], limit: number): { rows: T[]; truncated: boolean } {
  const cap = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 0;
  if (!cap) return { rows: [], truncated: rows.length > 0 };
  if (rows.length > cap) return { rows: rows.slice(0, cap), truncated: true };
  return { rows: rows, truncated: false };
}

/** When COUNT is skipped, estimate a total so pagination can still enable Next. */
export function liteTotalGuess(page: number, pageSize: number, rowCount: number, truncated: boolean): number {
  const safePage = page > 0 ? page : 1;
  const safeSize = pageSize > 0 ? pageSize : 1;
  const shown = (safePage - 1) * safeSize + Math.max(0, rowCount);
  return truncated ? shown + 1 : shown;
}

export function accountsEmptyCopy(
  q?: string | null,
  opts?: { owner?: string | null; scoped?: boolean }
): { title: string; body: string } {
  const query = String(q == null ? "" : q).trim();
  const owner = String(opts && opts.owner != null ? opts.owner : "").trim();
  if (query || owner) {
    return {
      title: "No matching accounts",
      body: query
        ? "Nothing in this book matches “" + query + "”" + (owner ? " for owner " + owner : "") + "."
        : "No accounts for owner " + owner + " in this book.",
    };
  }
  if (opts && opts.scoped) {
    return {
      title: "No accounts in this book",
      body: "Your assigned book has no accounts yet. Ask a manager if a customer should be on your list.",
    };
  }
  return {
    title: "No accounts yet",
    body: "This tenant has no rows in public.nte_customer yet. Search once accounts sync from Inform.",
  };
}

export function contactsEmptyCopy(opts: {
  q?: string | null;
  nteCustomerId?: string | null;
  filtered?: boolean;
}): { title: string; body: string } {
  const account = String(opts.nteCustomerId == null ? "" : opts.nteCustomerId).trim();
  if (account) {
    return {
      title: "No contacts on this account",
      body: "public.nte_contacts has no rows for nteCustomerId " + account + ".",
    };
  }
  if (opts.filtered || String(opts.q == null ? "" : opts.q).trim()) {
    return {
      title: "No matching contacts",
      body: "Nothing matches these filters. Clear them to see the full book, or try a different name or email.",
    };
  }
  return {
    title: "No contacts yet",
    body: "This tenant has no rows in public.nte_contacts yet. Filters stay available while the list loads.",
  };
}

export function activityEmptyCopy(): { title: string; body: string } {
  return {
    title: "No activity yet",
    body: "Calls, notes, and emails will land here. Open an account or contact to keep working the book.",
  };
}

export function quotesEmptyCopy(opts?: {
  q?: string | null;
  status?: string | null;
  owner?: string | null;
  scoped?: boolean;
}): { title: string; body: string } {
  const query = String(opts && opts.q != null ? opts.q : "").trim();
  const status = String(opts && opts.status != null ? opts.status : "").trim();
  const owner = String(opts && opts.owner != null ? opts.owner : "").trim();
  if (query || status || owner) {
    return {
      title: "No matching quotes",
      body: query
        ? "Nothing in this book matches “" + query + "”" + (status ? " (" + status + ")" : "") + (owner ? " for owner " + owner : "") + "."
        : owner
          ? "No" + (status ? " " + status : "") + " quotes for owner " + owner + " in this book."
          : "No " + status + " quotes in this book.",
    };
  }
  if (opts && opts.scoped) {
    return {
      title: "No quotes in this book",
      body: "Your assigned book has no warehouse quotes yet.",
    };
  }
  return {
    title: "No quotes yet",
    body: "This tenant has no rows in public.nte_quotes_h yet. Open and converted quotes will land here after Inform syncs.",
  };
}
