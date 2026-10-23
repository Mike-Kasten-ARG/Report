/**
 * Combined / single-tenant CRM pipeline load for Ask Mike.
 * Reuses loadOpenOpportunitiesDash (same as GET /api/crm/opportunities/dash).
 * CRM-off tenants are dropped with a product-exclusion note. No new SQL.
 */

import type { CrmBookScope } from "../auth/crmRoles";
import type { SessionTenant } from "../auth/sessionTenant";
import { tenantUiLabel } from "../auth/tenantFilter";
import type { CrmTodayItem } from "../crm/activitiesMvpModel";
import { mergeOpenOpportunityRows } from "../crm/opportunitiesDash";
import type { loadOpenOpportunitiesDash } from "../crm/opportunitiesDashLoad";
import {
  narrowScopeByProductAccess,
  productExclusionPayloads,
  type ProductExclusion,
  type TenantScope,
} from "../tenant-scope";
import type { AskCrmPipelineBook } from "./crmAnswer";

export type AskCrmPipelineLoaders = {
  loadDash?: typeof loadOpenOpportunitiesDash;
  listFollowUps?: (opts: {
    tenantId: string;
    due?: unknown;
    limit?: number;
    scope?: CrmBookScope | null;
  }) => Promise<{ overdue: CrmTodayItem[]; followUps: CrmTodayItem[] }>;
  resolveBook?: (opts: {
    tenantId: string;
    companyTag: string;
    isMaster?: boolean;
  }) => Promise<CrmBookScope | null>;
  narrowCrmScope?: typeof narrowScopeByProductAccess;
};

export type AskCrmPipelineLoadInput = {
  tenantScope?: TenantScope | null;
  tenantId?: string | null;
  companyTag?: string | null;
  sessionTenant?: SessionTenant | null;
  isMaster?: boolean;
  crmScope?: CrmBookScope | null;
  now?: Date;
  includeFollowUps?: boolean;
  loaders?: AskCrmPipelineLoaders;
};

export type AskCrmPipelineLoadOk = {
  ok: true;
  book: AskCrmPipelineBook;
  tenantTags: string[];
};

export type AskCrmPipelineLoadErr = {
  ok: false;
  error: string;
  exclusions: AskCrmPipelineBook["exclusions"];
};

let testLoaders: AskCrmPipelineLoaders | null = null;

export function setAskCrmPipelineLoadersForTests(loaders: AskCrmPipelineLoaders | null) {
  testLoaders = loaders;
}

const LOCKED_EMPTY_BOOK: CrmBookScope = { role: "salesperson", salesmanKeys: [], customerNums: [] };

export async function loadAskCrmPipeline(
  input: AskCrmPipelineLoadInput
): Promise<AskCrmPipelineLoadOk | AskCrmPipelineLoadErr> {
  const loaders = Object.assign({}, input.loaders || {}, testLoaders || {});
  const loadDash =
    loaders.loadDash ||
    async function (opts: { tenantId: string; scope?: CrmBookScope | null; now?: Date }) {
      const mod = await import("../crm/opportunitiesDashLoad");
      return mod.loadOpenOpportunitiesDash(opts);
    };
  const listFollowUps =
    loaders.listFollowUps ||
    async function (opts: { tenantId: string; due?: unknown; limit?: number; scope?: CrmBookScope | null }) {
      const mod = await import("../crm/activitiesMvp");
      return mod.listCrmTodayFollowUps(opts);
    };
  const resolveBook =
    loaders.resolveBook ||
    async function () {
      return LOCKED_EMPTY_BOOK;
    };
  const narrow = loaders.narrowCrmScope || narrowScopeByProductAccess;

  let scope = input.tenantScope || null;
  let exclusions: ProductExclusion[] = [];
  if (scope) {
    const narrowed = await narrow(
      {
        isMaster: !!(input.sessionTenant && input.sessionTenant.isMaster) || !!input.isMaster,
        forceDemo: !!(input.sessionTenant && input.sessionTenant.forceDemo),
        username: input.sessionTenant && input.sessionTenant.username ? String(input.sessionTenant.username) : "",
        productsByTenant:
          input.sessionTenant && input.sessionTenant.productsByTenant
            ? input.sessionTenant.productsByTenant
            : undefined,
        tenantId: input.sessionTenant && input.sessionTenant.tenantId ? String(input.sessionTenant.tenantId) : "",
      },
      scope,
      "crm"
    );
    if (!narrowed) {
      const dropped = scope.tenants.map(function (row) {
        return {
          id: row.id,
          tag: row.tag,
          name: row.name,
          productId: "crm",
          productLabel: "CRM",
        };
      });
      return {
        ok: false,
        error: "CRM is not available for the selected tenants.",
        exclusions: productExclusionPayloads(dropped),
      };
    }
    scope = narrowed.scope;
    exclusions = narrowed.excluded || [];
  }

  const tenants = scope
    ? scope.tenants
    : input.tenantId
      ? [
          {
            id: String(input.tenantId),
            tag: String(input.companyTag || ""),
            name: String(input.companyTag || input.tenantId || ""),
          },
        ]
      : [];
  if (!tenants.length) {
    return { ok: false, error: "Select a tenant", exclusions: productExclusionPayloads(exclusions) };
  }

  const combined = tenants.length > 1;
  const slices: Array<{ tenantLabel?: string; opportunities: Awaited<ReturnType<typeof loadDash>>["opportunities"] }> =
    [];
  const followUps: CrmTodayItem[] = [];
  const tenantTags: string[] = [];

  for (let i = 0; i < tenants.length; i++) {
    const tenant = tenants[i];
    tenantTags.push(tenant.tag);
    const book =
      !combined && input.crmScope
        ? input.crmScope
        : await resolveBook({
            tenantId: tenant.id,
            companyTag: tenant.tag,
            isMaster: input.isMaster,
          });
    const loaded = await loadDash({
      tenantId: tenant.id,
      scope: book,
      now: input.now,
    });
    slices.push({
      tenantLabel: combined ? tenantUiLabel(tenant) : "",
      opportunities: loaded.opportunities,
    });
    if (input.includeFollowUps) {
      try {
        const today = await listFollowUps({
          tenantId: tenant.id,
          due: "overdue",
          limit: 50,
          scope: book,
        });
        const rows = today.overdue && today.overdue.length ? today.overdue : today.followUps;
        for (let f = 0; f < rows.length; f++) followUps.push(rows[f]);
      } catch {
        // Today follow-ups are optional; aging overdue still comes from the dash.
      }
    }
  }

  const dash = mergeOpenOpportunityRows(slices, input.now);
  return {
    ok: true,
    book: {
      dash: dash,
      followUps: followUps,
      exclusions: productExclusionPayloads(exclusions),
    },
    tenantTags: tenantTags,
  };
}
