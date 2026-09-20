/**
 * Master-only CRM role switch. Preview salesperson / manager / admin books
 * without rewriting crm_user_salesman. Live lists still go through crmAcl.
 */

import {
  isCrmUserRole,
  parseCrmUserRole,
  uniqueSalesmanKeys,
  type CrmBookScope,
  type CrmUserRole,
} from "../auth/crmAcl";
import { CRM_CANONICAL_OWNERS } from "./ownerFilters";

export const CRM_PREVIEW_ROLE_COOKIE = "askmike-crm-preview-role";
export const CRM_PREVIEW_OWNERS_COOKIE = "askmike-crm-preview-owners";
export const CRM_PREVIEW_MAX_AGE = 604800;

export type CrmPreviewChoice = {
  id: string;
  role: CrmUserRole | "";
  owners: string[];
  label: string;
  title: string;
};

export const CRM_PREVIEW_CHOICES: CrmPreviewChoice[] = [
  {
    id: "live",
    role: "",
    owners: [],
    label: "Live book",
    title: "Signed-in crm_user_salesman book",
  },
  {
    id: "sales-h",
    role: "salesperson",
    owners: ["H"],
    label: "Salesperson · H",
    title: "Preview assigned accounts and opportunities for H",
  },
  {
    id: "sales-ct",
    role: "salesperson",
    owners: ["Ct"],
    label: "Salesperson · Ct",
    title: "Preview assigned accounts and opportunities for Ct",
  },
  {
    id: "sales-sb",
    role: "salesperson",
    owners: ["Sb"],
    label: "Salesperson · Sb",
    title: "Preview assigned accounts and opportunities for Sb",
  },
  {
    id: "manager",
    role: "manager",
    owners: CRM_CANONICAL_OWNERS.slice(),
    label: "Manager · H+Ct+Sb",
    title: "Preview the team book H, Ct, and Sb",
  },
  {
    id: "admin",
    role: "master",
    owners: [],
    label: "Admin · all",
    title: "Preview the full tenant book",
  },
];

export function canSwitchCrmRole(opts?: { isMaster?: boolean; role?: string | null }): boolean {
  if (opts && opts.isMaster) return true;
  return parseCrmUserRole(opts && opts.role) === "master";
}

export function parseCrmPreviewRole(value: unknown): CrmUserRole | "" {
  const raw = String(value == null ? "" : value).trim().toLowerCase();
  if (!raw || raw === "live" || raw === "off" || raw === "0") return "";
  if (raw === "admin") return "master";
  return isCrmUserRole(raw) ? raw : "";
}

export function parseCrmPreviewOwners(value: unknown): string[] {
  const raw = String(value == null ? "" : value).trim();
  if (!raw) return [];
  return uniqueSalesmanKeys(raw.split(/[+,]/));
}

export function matchCrmPreviewChoice(role: CrmUserRole | "", owners: string[]): CrmPreviewChoice {
  const keys = uniqueSalesmanKeys(owners).join("+").toLowerCase();
  for (let i = 0; i < CRM_PREVIEW_CHOICES.length; i++) {
    const choice = CRM_PREVIEW_CHOICES[i];
    if (choice.role !== role) continue;
    if (uniqueSalesmanKeys(choice.owners).join("+").toLowerCase() === keys) return choice;
  }
  if (!role) return CRM_PREVIEW_CHOICES[0];
  return {
    id: "custom",
    role: role,
    owners: uniqueSalesmanKeys(owners),
    label: role === "master" ? "Admin · all" : role === "manager" ? "Manager" : "Salesperson",
    title: "Preview " + role,
  };
}

export function crmPreviewChoiceById(id: string): CrmPreviewChoice {
  const key = String(id || "").trim().toLowerCase();
  for (let i = 0; i < CRM_PREVIEW_CHOICES.length; i++) {
    if (CRM_PREVIEW_CHOICES[i].id === key) return CRM_PREVIEW_CHOICES[i];
  }
  return CRM_PREVIEW_CHOICES[0];
}

function writeCookie(name: string, value: string) {
  try {
    document.cookie =
      name +
      "=" +
      encodeURIComponent(value) +
      "; Path=/; Max-Age=" +
      CRM_PREVIEW_MAX_AGE +
      "; SameSite=Lax";
  } catch {
    /* ignore */
  }
}

export function persistCrmRolePreview(choiceId: string) {
  const choice = crmPreviewChoiceById(choiceId);
  writeCookie(CRM_PREVIEW_ROLE_COOKIE, choice.role);
  writeCookie(CRM_PREVIEW_OWNERS_COOKIE, choice.owners.join(","));
}

function readCookie(name: string): string {
  if (typeof document === "undefined") return "";
  try {
    const parts = String(document.cookie || "").split(";");
    for (let i = 0; i < parts.length; i++) {
      const part = parts[i].trim();
      if (part.indexOf(name + "=") === 0) {
        return decodeURIComponent(part.slice(name.length + 1)).trim();
      }
    }
  } catch {
    /* ignore */
  }
  return "";
}

export function readClientCrmPreviewChoice(): CrmPreviewChoice {
  return matchCrmPreviewChoice(parseCrmPreviewRole(readCookie(CRM_PREVIEW_ROLE_COOKIE)), parseCrmPreviewOwners(readCookie(CRM_PREVIEW_OWNERS_COOKIE)));
}

export function applyCrmPreviewToScope(opts: {
  live: CrmBookScope;
  canSwitch?: boolean;
  previewRole?: CrmUserRole | "";
  previewOwners?: string[] | null;
}): { scope: CrmBookScope; preview: boolean; needsCustomerNums: boolean } {
  if (!opts.canSwitch || !opts.previewRole) {
    return { scope: opts.live, preview: false, needsCustomerNums: false };
  }
  if (opts.previewRole === "master") {
    return {
      scope: { role: "master", salesmanKeys: null, customerNums: null },
      preview: true,
      needsCustomerNums: false,
    };
  }
  const owners = uniqueSalesmanKeys(opts.previewOwners);
  if (opts.previewRole === "manager" && !owners.length) {
    return {
      scope: { role: "manager", salesmanKeys: null, customerNums: null },
      preview: true,
      needsCustomerNums: false,
    };
  }
  return {
    scope: {
      role: opts.previewRole,
      salesmanKeys: owners,
      customerNums: owners.length ? [] : [],
    },
    preview: true,
    needsCustomerNums: true,
  };
}
