/**
 * Ask Mike Admin — Coder 1 shared contract. Coders 2–4 import from here.
 *
 *   import {
 *     ASK_MIKE_ADMIN_HREF,
 *     ASK_MIKE_ADMIN_DENIED_HREF,
 *     ASK_MIKE_ADMIN_API_PREFIX,
 *     ASK_MIKE_ADMIN_NAV,
 *     canAccessAskMikeAdmin,
 *     askMikeAdminHref,
 *     askMikeAdminApiHref,
 *     askMikeAdminNavActive,
 *     readyAskMikeAdminNav,
 *     askMikeAdminActor,
 *     isAskMikeAdminPath,
 *     isAskMikeAdminApiPath,
 *   } from "../../lib/auth/askMikeAdmin";
 *
 * Server-only page/API gates (do not import from client components):
 *
 *   import {
 *     requireAskMikeAdminPage,
 *     requireAskMikeAdminApi,
 *   } from "../../lib/auth/askMikeAdminGate";
 *
 * Gate is Auth.js session isMaster (same as requireMasterAdmin / crmAcl Master).
 * CRM book role=master is not enough. Do not invent a parallel auth system.
 * Ask Mike only. No warehouse-table ALTER. Stay off other product lines.
 */

import { sessionAllowsMaster } from "./productAccess";

export const ASK_MIKE_ADMIN_HREF = "/admin";
export const ASK_MIKE_ADMIN_USERS_HREF = "/admin/users";
export const ASK_MIKE_ADMIN_USAGE_HREF = "/admin/usage";
export const ASK_MIKE_ADMIN_DENIED_HREF = "/forbidden";
export const ASK_MIKE_ADMIN_LOGIN_HREF = "/login";
export const ASK_MIKE_ADMIN_API_PREFIX = "/api/admin";

export type AskMikeAdminOwner = "coder-1" | "coder-2" | "coder-3" | "coder-4";

export type AskMikeAdminNavItem = {
  id: string;
  name: string;
  path: string;
  /** Slice that owns the sub-page. Coders 2–4 append ready items. */
  owner: AskMikeAdminOwner;
  ready: boolean;
};

export type AskMikeAdminActor = {
  actorId: string;
  actorLabel: string;
  isMaster: boolean;
};

export type AskMikeAdminAccess = {
  isMaster?: boolean;
  is_master?: boolean;
};

export const ASK_MIKE_ADMIN_NAV: AskMikeAdminNavItem[] = [
  {
    id: "overview",
    name: "Overview",
    path: ASK_MIKE_ADMIN_HREF,
    owner: "coder-1",
    ready: true,
  },
  {
    id: "usage",
    name: "Usage",
    path: ASK_MIKE_ADMIN_USAGE_HREF,
    owner: "coder-4",
    ready: true,
  },
  {
    id: "tenants",
    name: "Tenants",
    path: ASK_MIKE_ADMIN_HREF + "/tenants",
    owner: "coder-2",
    ready: true,
  },
];

function textKey(value: unknown): string {
  return String(value == null ? "" : value).trim();
}

function pathMatchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(prefix + "/");
}

function adminSegment(value: unknown): string {
  return textKey(value).replace(/^\/+|\/+$/g, "");
}

/** Master login only. CRM role=master / tab grants do not open this shell. */
export function canAccessAskMikeAdmin(user?: AskMikeAdminAccess | null): boolean {
  return sessionAllowsMaster(user);
}

export function isAskMikeAdminPath(pathname: string): boolean {
  return pathMatchesPrefix(pathname || "", ASK_MIKE_ADMIN_HREF);
}

export function isAskMikeAdminApiPath(pathname: string): boolean {
  return pathMatchesPrefix(pathname || "", ASK_MIKE_ADMIN_API_PREFIX);
}

/** Build `/admin` or `/admin/{segment}` for Coder 2–4 pages. */
export function askMikeAdminHref(segment?: string): string {
  const extra = adminSegment(segment);
  return extra ? ASK_MIKE_ADMIN_HREF + "/" + extra : ASK_MIKE_ADMIN_HREF;
}

/** Build `/api/admin` or `/api/admin/{segment}` for Coder 2–4 APIs. */
export function askMikeAdminApiHref(segment?: string): string {
  const extra = adminSegment(segment);
  return extra ? ASK_MIKE_ADMIN_API_PREFIX + "/" + extra : ASK_MIKE_ADMIN_API_PREFIX;
}

export function readyAskMikeAdminNav(): AskMikeAdminNavItem[] {
  const out: AskMikeAdminNavItem[] = [];
  for (let i = 0; i < ASK_MIKE_ADMIN_NAV.length; i++) {
    if (ASK_MIKE_ADMIN_NAV[i].ready) out.push(ASK_MIKE_ADMIN_NAV[i]);
  }
  return out;
}

export function askMikeAdminNavActive(pathname: string, path: string, siblingPaths?: string[]): boolean {
  const current = pathname || "";
  if (path === ASK_MIKE_ADMIN_HREF) {
    if (current === ASK_MIKE_ADMIN_HREF || current === ASK_MIKE_ADMIN_HREF + "/") return true;
    const siblings = siblingPaths || readyAskMikeAdminNav().map(function (item) {
      return item.path;
    });
    for (let i = 0; i < siblings.length; i++) {
      const other = siblings[i];
      if (!other || other === ASK_MIKE_ADMIN_HREF) continue;
      if (current === other || current.startsWith(other + "/")) return false;
    }
    return isAskMikeAdminPath(current);
  }
  return current === path || current.startsWith(path + "/");
}

/** Actor id + label for admin writes. Same shape as crmAuthenticatedActor. */
export function askMikeAdminActor(opts?: {
  userId?: string | null;
  username?: string | null;
  name?: string | null;
  isMaster?: boolean;
  is_master?: boolean;
}): AskMikeAdminActor {
  const actorId = textKey(opts && opts.userId);
  const actorLabel = textKey(opts && opts.username) || textKey(opts && opts.name) || actorId;
  return {
    actorId: actorId,
    actorLabel: actorLabel,
    isMaster: canAccessAskMikeAdmin(opts),
  };
}

export function askMikeAdminPageDenyHref(loggedIn: boolean): string {
  return loggedIn ? ASK_MIKE_ADMIN_DENIED_HREF : ASK_MIKE_ADMIN_LOGIN_HREF;
}
