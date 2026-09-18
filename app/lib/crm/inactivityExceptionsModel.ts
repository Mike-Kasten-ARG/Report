/**
 * CRM #6 manager inactivity exceptions — client-safe model.
 * Tenant week = Monday–Sunday in America/New_York
 * (Postgres: date_trunc('week', now() AT TIME ZONE 'America/New_York')).
 * Persistence / SQL lives in inactivityExceptions.ts. Not a pay object.
 */

import {
  canViewCrmManagerExceptions,
  isMasterSlsmanWildcard,
  parseCrmUserRole,
  uniqueSalesmanKeys,
  type CrmUserRole,
} from "../auth/crmRoles";
import { CRM_TODAY_TZ, crmLocalIsoDate, formatCrmDay } from "./activitiesMvpModel";

export const CRM_INACTIVITY_API = "/api/crm/exceptions/inactivity";
export const CRM_TENANT_WEEK_TZ = CRM_TODAY_TZ;
export const CRM_TENANT_WEEK_STARTS_ON = "monday" as const;

export type CrmMappedSalesmanUser = {
  userId: string;
  slsman: string[];
  role: CrmUserRole;
};

export type CrmDirectoryUser = {
  id: string;
  username: string;
  active?: boolean;
  isMaster?: boolean;
};

export type CrmSalespersonException = {
  userId: string;
  username: string;
  slsman: string[];
  /** Inform cust_num book from nte_so_h. Used for inactivity, not created_by. */
  bookCustNums?: string[];
  /** DISTINCT nte_so_h.cust_num on this slsman. Hermes smoke (YB): CT≈1, H≈97; master * is silent. */
  bookCustomerCount?: number;
};

export type CrmTenantWeek = {
  timezone: typeof CRM_TENANT_WEEK_TZ;
  startsOn: typeof CRM_TENANT_WEEK_STARTS_ON;
  asOf: string;
  weekStart: string;
  weekEnd: string;
  label: string;
};

export type CrmInactivityEmptyCopy = {
  title: string;
  body: string;
};

export type CrmInactivityPayload = {
  timezone: typeof CRM_TENANT_WEEK_TZ;
  startsOn: typeof CRM_TENANT_WEEK_STARTS_ON;
  asOf: string;
  weekStart: string;
  weekEnd: string;
  weekLabel: string;
  salespersonCount: number;
  activeCount: number;
  inactive: CrmSalespersonException[];
  empty: boolean;
  emptyCopy: CrmInactivityEmptyCopy | null;
};

function text(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

export function authorKey(value: unknown): string {
  return text(value).toLowerCase();
}

export function addCrmIsoDays(iso: string, days: number): string {
  const raw = text(iso);
  const y = parseInt(raw.slice(0, 4), 10);
  const m = parseInt(raw.slice(5, 7), 10);
  const d = parseInt(raw.slice(8, 10), 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return raw;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = String(dt.getUTCFullYear());
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return yy + "-" + mm + "-" + dd;
}

export function crmTenantWeekLabel(weekStart: string, weekEnd: string): string {
  const start = formatCrmDay(weekStart);
  const end = formatCrmDay(weekEnd);
  if (!start || start === "—" || !end || end === "—") return weekStart + " – " + weekEnd;
  return start + " – " + end;
}

/**
 * Monday on or before an America/New_York calendar ISO date.
 * Same start as Postgres date_trunc('week', ts AT TIME ZONE 'America/New_York').
 */
export function mondayOnOrBefore(iso: string): string {
  const raw = text(iso);
  const y = parseInt(raw.slice(0, 4), 10);
  const m = parseInt(raw.slice(5, 7), 10);
  const d = parseInt(raw.slice(8, 10), 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return raw;
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const daysBack = dow === 0 ? 6 : dow - 1;
  return addCrmIsoDays(raw, -daysBack);
}

/** Monday–Sunday containing as-of, in America/New_York (date_trunc week). */
export function crmTenantWeek(now?: Date): CrmTenantWeek {
  const asOf = crmLocalIsoDate(now);
  const weekStart = mondayOnOrBefore(asOf);
  const weekEnd = addCrmIsoDays(weekStart, 6);
  return {
    timezone: CRM_TENANT_WEEK_TZ,
    startsOn: CRM_TENANT_WEEK_STARTS_ON,
    asOf: asOf,
    weekStart: weekStart,
    weekEnd: weekEnd,
    label: crmTenantWeekLabel(weekStart, weekEnd),
  };
}

export function groupCrmUserSalesmanRows(
  rows: Array<{ userId?: unknown; slsman?: unknown; role?: unknown }> | null | undefined
): CrmMappedSalesmanUser[] {
  const list = Array.isArray(rows) ? rows : [];
  const byUser: Record<string, { slsman: unknown[]; roles: unknown[] }> = {};
  const order: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const userId = text(row && row.userId);
    if (!userId) continue;
    if (!byUser[userId]) {
      byUser[userId] = { slsman: [], roles: [] };
      order.push(userId);
    }
    if (row && row.slsman != null) byUser[userId].slsman.push(row.slsman);
    if (row && row.role != null) byUser[userId].roles.push(row.role);
  }
  const out: CrmMappedSalesmanUser[] = [];
  for (let i = 0; i < order.length; i++) {
    const userId = order[i];
    const packed = byUser[userId];
    let role: CrmUserRole = "salesperson";
    for (let j = 0; j < packed.slsman.length; j++) {
      if (isMasterSlsmanWildcard(packed.slsman[j])) {
        role = "master";
        break;
      }
    }
    for (let j = 0; j < packed.roles.length && role !== "master"; j++) {
      const next = parseCrmUserRole(packed.roles[j]);
      if (next === "master") {
        role = "master";
        break;
      }
      if (next === "manager") role = "manager";
    }
    out.push({
      userId: userId,
      slsman: uniqueSalesmanKeys(packed.slsman),
      role: role,
    });
  }
  return out;
}

export function listTenantSalespeople(
  mappings: CrmMappedSalesmanUser[],
  users?: CrmDirectoryUser[] | null
): CrmSalespersonException[] {
  const byId: Record<string, CrmDirectoryUser> = {};
  const directory = Array.isArray(users) ? users : [];
  for (let i = 0; i < directory.length; i++) {
    const user = directory[i];
    const id = text(user && user.id);
    if (id) byId[id] = user;
  }
  const out: CrmSalespersonException[] = [];
  for (let i = 0; i < mappings.length; i++) {
    const mapped = mappings[i];
    if (mapped.role !== "salesperson") continue;
    const user = byId[mapped.userId];
    if (user && user.isMaster) continue;
    if (user && user.active === false) continue;
    const codes = mapped.slsman.filter(function (code) {
      return code && code !== "*";
    });
    if (!codes.length) continue;
    for (let j = 0; j < codes.length; j++) {
      out.push({
        userId: mapped.userId,
        username: text(user && user.username) || mapped.userId,
        slsman: [codes[j]],
      });
    }
  }
  out.sort(function (a, b) {
    const left = a.username.toLowerCase();
    const right = b.username.toLowerCase();
    if (left < right) return -1;
    if (left > right) return 1;
    const leftCode = (a.slsman[0] || "").toLowerCase();
    const rightCode = (b.slsman[0] || "").toLowerCase();
    if (leftCode < rightCode) return -1;
    if (leftCode > rightCode) return 1;
    return a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0;
  });
  return out;
}

export function salespersonAuthorKeys(person: Pick<CrmSalespersonException, "userId" | "username">): string[] {
  const keys = [authorKey(person.userId), authorKey(person.username)];
  const out: string[] = [];
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (!key || seen[key]) continue;
    seen[key] = true;
    out.push(key);
  }
  return out;
}

export function authorKeySet(authors: Iterable<unknown>): Record<string, boolean> {
  const set: Record<string, boolean> = {};
  const iter = authors == null ? [] : Array.from(authors);
  for (let i = 0; i < iter.length; i++) {
    const key = authorKey(iter[i]);
    if (key) set[key] = true;
  }
  return set;
}

export function salespersonLoggedActivity(
  person: Pick<CrmSalespersonException, "userId" | "username">,
  authors: Iterable<unknown>
): boolean {
  const set = authorKeySet(authors);
  const keys = salespersonAuthorKeys(person);
  for (let i = 0; i < keys.length; i++) {
    if (set[keys[i]]) return true;
  }
  return false;
}

/** Primary join: Inform cust_num on the slsman book vs crm_activities.account_cust_num. */
export function salespersonBookHasActivity(
  bookCustNums: Iterable<unknown> | null | undefined,
  weekCustNums: Iterable<unknown>
): boolean {
  const week = authorKeySet(weekCustNums);
  const book = bookCustNums == null ? [] : Array.from(bookCustNums);
  for (let i = 0; i < book.length; i++) {
    const key = authorKey(book[i]);
    if (key && week[key]) return true;
  }
  return false;
}

export function inactiveSalespeople(
  people: CrmSalespersonException[],
  weekCustNums: Iterable<unknown>
): CrmSalespersonException[] {
  const out: CrmSalespersonException[] = [];
  for (let i = 0; i < people.length; i++) {
    if (!salespersonBookHasActivity(people[i].bookCustNums, weekCustNums)) out.push(people[i]);
  }
  return out;
}

export function inactivityEmptyCopy(kind: "all-logged" | "no-salespeople"): CrmInactivityEmptyCopy {
  if (kind === "no-salespeople") {
    return {
      title: "No salespeople on this book",
      body: "When salespeople are mapped for this tenant, anyone with zero CRM activities this week shows up here.",
    };
  }
  return {
    title: "Everyone logged activity this week",
    body: "All mapped salespeople have at least one CRM activity on their book in this tenant week.",
  };
}

export function buildInactivityPayload(opts: {
  week: CrmTenantWeek;
  salespeople: CrmSalespersonException[];
  weekCustNums: Iterable<unknown>;
}): CrmInactivityPayload {
  const inactive = inactiveSalespeople(opts.salespeople, opts.weekCustNums).map(function (row) {
    const book = Array.isArray(row.bookCustNums) ? row.bookCustNums : [];
    return {
      userId: row.userId,
      username: row.username,
      slsman: row.slsman,
      bookCustomerCount: book.length,
    };
  });
  const salespersonCount = opts.salespeople.length;
  const empty = inactive.length === 0;
  let emptyCopy: CrmInactivityEmptyCopy | null = null;
  if (empty) {
    emptyCopy = inactivityEmptyCopy(salespersonCount ? "all-logged" : "no-salespeople");
  }
  return {
    timezone: opts.week.timezone,
    startsOn: opts.week.startsOn,
    asOf: opts.week.asOf,
    weekStart: opts.week.weekStart,
    weekEnd: opts.week.weekEnd,
    weekLabel: opts.week.label,
    salespersonCount: salespersonCount,
    activeCount: salespersonCount - inactive.length,
    inactive: inactive,
    empty: empty,
    emptyCopy: emptyCopy,
  };
}

export { canViewCrmManagerExceptions };
