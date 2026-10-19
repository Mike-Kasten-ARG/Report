/**
 * Combined GL statement budgets (B12).
 *
 * Combined budget columns sum each tenant's matching FY budget where one
 * exists. A tenant with no matching budget is omitted from the sum and listed
 * on `missingBudgetBanner`. Single-tenant still picks one header (unchanged).
 *
 * Per-budget-id actuals stay owner-scoped via `glLoadScopeForBudget`.
 */

import { listGlBudgetLines, listGlBudgets, type GlBudgetHeader, type GlBudgetLine } from "app/lib/glBudget";
import { missingBudgetBanner } from "./glCopy";
import {
  pickStatementBudget,
  type StatementBudgetLine,
  type StatementBudgetPick,
} from "./glStatement";
import type { GlLoadScope } from "./glScope";

export type CombinedStatementBudget = {
  id: string | null;
  name: string | null;
  lines: StatementBudgetLine[];
  missingTenants: string[];
  missingBanner: string | null;
  sources: { tenantId: string; tag: string; budgetId: string; name: string }[];
  /** Explicit ?budget= on combined: actuals must be owner-scoped (M6). */
  ownerOnly: boolean;
};

export function ownerBudgetLabel(tag: string, name?: string | null): string {
  const owner = String(tag || "").trim().toUpperCase() || "TENANT";
  const extra = String(name || "").trim();
  return extra ? "Budget: " + owner + " only · " + extra : "Budget: " + owner + " only";
}

/** Avoid "Budget Budget: CPG only" when the name already starts with Budget. */
export function statementBudgetChromeLabel(name?: string | null): string {
  const text = String(name || "").trim();
  if (!text) return "";
  if (/^budget\b/i.test(text)) return text;
  return "Budget " + text;
}

export function ownerScopeChip(ownerTag?: string | null): string {
  const tag = String(ownerTag || "").trim().toUpperCase();
  return tag ? tag + " only" : "Owner tenant only";
}

function lineKey(line: { glNum?: string; groupCode?: string; period?: number }) {
  return [
    String(line.glNum || "").trim(),
    String(line.groupCode || "").trim().toUpperCase(),
    String(line.period || 0),
  ].join("\0");
}

export function mergeStatementBudgetLines(parts: StatementBudgetLine[][]): StatementBudgetLine[] {
  const map: Record<string, StatementBudgetLine> = {};
  const order: string[] = [];
  for (let p = 0; p < parts.length; p++) {
    const rows = parts[p] || [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      const key = lineKey(row);
      if (!map[key]) {
        map[key] = {
          glNum: row.glNum,
          groupCode: row.groupCode,
          period: row.period,
          amount: 0,
          grain: row.grain,
        };
        order.push(key);
      }
      map[key].amount += Number(row.amount) || 0;
    }
  }
  return order.map(function (key) {
    return map[key];
  });
}

export function tenantsMissingBudgets(
  load: Pick<GlLoadScope, "tenantIds" | "tenantTags">,
  budgets: Array<{ tenantId?: string | null }>,
  fiscalYear?: number | null
): string[] {
  const have: Record<string, boolean> = {};
  for (let i = 0; i < budgets.length; i++) {
    const id = String(budgets[i] && budgets[i].tenantId ? budgets[i].tenantId : "")
      .trim()
      .toLowerCase();
    if (id) have[id] = true;
  }
  const missing: string[] = [];
  for (let i = 0; i < load.tenantIds.length; i++) {
    const id = String(load.tenantIds[i] || "").trim().toLowerCase();
    if (!id || have[id]) continue;
    missing.push(String(load.tenantTags[i] || "").trim() || id);
  }
  void fiscalYear;
  return missing;
}

function toStatementLines(raw: GlBudgetLine[]): StatementBudgetLine[] {
  return raw.map(function (line): StatementBudgetLine {
    return {
      glNum: line.glNum,
      groupCode: line.groupCode,
      period: line.period,
      amount: line.amount,
    };
  });
}

export async function loadCombinedStatementBudget(
  load: GlLoadScope,
  fiscalYear: number,
  pick: string | null | StatementBudgetPick
): Promise<CombinedStatementBudget> {
  const empty: CombinedStatementBudget = {
    id: null,
    name: null,
    lines: [],
    missingTenants: [],
    missingBanner: null,
    sources: [],
    ownerOnly: false,
  };
  if (!load || !load.tenantIds || !load.tenantIds.length) return empty;
  try {
    const budgets = await listGlBudgets(load.tenantIds);
    if (load.mode !== "combined" || load.tenantIds.length < 2) {
      const picked = pickStatementBudget(budgets, fiscalYear, pick);
      if (!picked) return empty;
      const raw = await listGlBudgetLines(picked.tenantId || load.tenantIds[0], picked.id);
      const versionLabel = picked.versionKind && picked.versionKind !== "original" ? " · " + picked.versionKind : "";
      return {
        id: picked.id,
        name: picked.name + versionLabel,
        lines: toStatementLines(raw),
        missingTenants: [],
        missingBanner: null,
        sources: [
          {
            tenantId: picked.tenantId,
            tag: load.primaryTag,
            budgetId: picked.id,
            name: picked.name,
          },
        ],
        ownerOnly: false,
      };
    }

    const explicit =
      pick && typeof pick === "object" ? String(pick.budgetId || "").trim() : String(pick || "").trim();
    if (explicit) {
      const picked = pickStatementBudget(budgets, fiscalYear, pick);
      if (!picked) return empty;
      const raw = await listGlBudgetLines(picked.tenantId || load.tenantIds[0], picked.id);
      const versionLabel = picked.versionKind && picked.versionKind !== "original" ? " · " + picked.versionKind : "";
      let ownerTag = "";
      const ownerId = String(picked.tenantId || "").trim().toLowerCase();
      for (let i = 0; i < load.tenantIds.length; i++) {
        if (String(load.tenantIds[i] || "").trim().toLowerCase() === ownerId) {
          ownerTag = String(load.tenantTags[i] || "").trim();
          break;
        }
      }
      if (!ownerTag) ownerTag = load.primaryTag;
      return {
        id: picked.id,
        name: ownerBudgetLabel(ownerTag, picked.name + versionLabel),
        lines: toStatementLines(raw),
        missingTenants: [],
        missingBanner: null,
        sources: [
          {
            tenantId: picked.tenantId,
            tag: ownerTag,
            budgetId: picked.id,
            name: picked.name,
          },
        ],
        ownerOnly: true,
      };
    }

    const parts: StatementBudgetLine[][] = [];
    const sources: CombinedStatementBudget["sources"] = [];
    const names: string[] = [];
    const have: Record<string, boolean> = {};
    for (let i = 0; i < load.tenantIds.length; i++) {
      const tenantId = load.tenantIds[i];
      const tag = String(load.tenantTags[i] || "").trim();
      const owned: GlBudgetHeader[] = [];
      for (let b = 0; b < budgets.length; b++) {
        if (String(budgets[b].tenantId || "").trim().toLowerCase() === String(tenantId || "").trim().toLowerCase()) {
          owned.push(budgets[b]);
        }
      }
      const picked = pickStatementBudget(owned, fiscalYear, pick);
      if (!picked) continue;
      have[String(tenantId || "").trim().toLowerCase()] = true;
      const raw = await listGlBudgetLines(picked.tenantId || tenantId, picked.id);
      parts.push(toStatementLines(raw));
      const versionLabel = picked.versionKind && picked.versionKind !== "original" ? " · " + picked.versionKind : "";
      names.push((tag ? tag.toUpperCase() + " · " : "") + picked.name + versionLabel);
      sources.push({
        tenantId: picked.tenantId || tenantId,
        tag: tag,
        budgetId: picked.id,
        name: picked.name,
      });
    }
    const missing = tenantsMissingBudgets(load, sources);
    return {
      id: sources.length === 1 ? sources[0].budgetId : sources.length ? "combined" : null,
      name: names.length ? names.join(" + ") : null,
      lines: mergeStatementBudgetLines(parts),
      missingTenants: missing,
      missingBanner: missingBudgetBanner(missing),
      sources: sources,
      ownerOnly: false,
    };
  } catch {
    return empty;
  }
}

export function budgetDisplayForTenant(
  tenants: Array<{ id: string; tag: string; name: string }>,
  budget: { tenantId?: string | null; scope?: { company?: string | null } | null }
): { companyTag: string; name: string } {
  const wanted = String(budget && budget.tenantId ? budget.tenantId : "")
    .trim()
    .toLowerCase();
  for (let i = 0; i < tenants.length; i++) {
    if (String(tenants[i].id || "").trim().toLowerCase() === wanted) {
      return { companyTag: tenants[i].tag, name: tenants[i].name };
    }
  }
  const company = String(budget && budget.scope && budget.scope.company ? budget.scope.company : "").trim();
  if (company) {
    for (let i = 0; i < tenants.length; i++) {
      if (String(tenants[i].tag || "").trim().toLowerCase() === company.toLowerCase()) {
        return { companyTag: tenants[i].tag, name: tenants[i].name };
      }
    }
    return { companyTag: company, name: company };
  }
  return { companyTag: "", name: "" };
}
