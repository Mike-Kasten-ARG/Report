/**
 * Combined GL statement layout (B12).
 *
 * Combined mode never uses one tenant's saved layout as-is.
 *
 * Rule (documented):
 *  1. Skeleton is always the Ask Mike default catalog. groupCodes / sumIds /
 *     sign stay on the default line ids (`normalizeLayoutDefinition`).
 *  2. If no tenant has a saved layout, use that default + empty mapping.
 *  3. Otherwise union each tenant's saved mapping by group code (and by
 *     account number). When tenants disagree on the line id for the same
 *     group/account, drop the override so `defaultLineIdForGroup` applies.
 *  4. Presentation: show a line unless every saved layout hides it. Labels,
 *     section, and order come from the first tenant (scope order) that has a
 *     saved layout.
 *
 * `?layout=` is honored in single-tenant only. Combined always unions actives.
 * The existing GL-mismatch / alignment banners are unchanged.
 */

import { emptyMapping, type StatementLayoutSource, type StatementMapping } from "./glStatement";
import {
  defaultLayoutForKind,
  normalizeLayoutDefinition,
  type StatementLayoutDefinition,
  type StatementLayoutKind,
} from "./glStatementLayout";
import { loadActiveStatementLayout, type SavedStatementLayout } from "./glStatement/store";

export type CombinedLayoutPart = {
  tenantId: string;
  tag?: string;
  mapping: StatementMapping;
  definition: StatementLayoutDefinition;
  name: string;
};

export type CombinedStatementLayout = {
  mapping: StatementMapping;
  layout: StatementLayoutDefinition;
  layoutName: string;
  saved: boolean;
  source: StatementLayoutSource;
};

function normKey(value: unknown) {
  return String(value || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, " ");
}

function unionMapField(maps: StatementMapping[], field: "groups" | "accounts"): Record<string, string> {
  const votes: Record<string, Record<string, number>> = {};
  for (let i = 0; i < maps.length; i++) {
    const row = maps[i] && maps[i][field] ? maps[i][field] : {};
    const keys = Object.keys(row);
    for (let k = 0; k < keys.length; k++) {
      const key = normKey(keys[k]);
      const lineId = String(row[keys[k]] || "").trim();
      if (!key || !lineId) continue;
      if (!votes[key]) votes[key] = {};
      votes[key][lineId] = (votes[key][lineId] || 0) + 1;
    }
  }
  const out: Record<string, string> = {};
  const keys = Object.keys(votes);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    const lineIds = Object.keys(votes[key]);
    if (lineIds.length === 1) out[key] = lineIds[0];
  }
  return out;
}

export function mergeStatementLayoutsByGroupCode(
  kind: StatementLayoutKind,
  parts: CombinedLayoutPart[]
): CombinedStatementLayout {
  const saved = (parts || []).filter(function (part) {
    return part && part.definition;
  });
  if (!saved.length) {
    const layout = defaultLayoutForKind(kind);
    return {
      mapping: emptyMapping(),
      layout: layout,
      layoutName: layout.name,
      saved: false,
      source: "default",
    };
  }
  const mappings = saved.map(function (part) {
    return part.mapping || emptyMapping();
  });
  const mapping: StatementMapping = {
    groups: unionMapField(mappings, "groups"),
    accounts: unionMapField(mappings, "accounts"),
  };
  let layout = normalizeLayoutDefinition(kind, saved[0].definition);
  const hideVotes: Record<string, { hide: number; show: number }> = {};
  for (let p = 0; p < saved.length; p++) {
    const lines = saved[p].definition && saved[p].definition.lines ? saved[p].definition.lines : [];
    for (let i = 0; i < lines.length; i++) {
      const id = String(lines[i].id || "").trim();
      if (!id) continue;
      if (!hideVotes[id]) hideVotes[id] = { hide: 0, show: 0 };
      if (lines[i].hidden === true) hideVotes[id].hide += 1;
      else hideVotes[id].show += 1;
    }
  }
  for (let i = 0; i < layout.lines.length; i++) {
    const vote = hideVotes[layout.lines[i].id];
    layout.lines[i].hidden = !!(vote && vote.hide > 0 && vote.show === 0);
  }
  return {
    mapping: mapping,
    layout: layout,
    layoutName: "Combined · union of saved layouts",
    saved: true,
    source: "union",
  };
}

export async function resolveCombinedStatementLayout(opts: {
  tenantIds: string[];
  kind: StatementLayoutKind;
}): Promise<CombinedStatementLayout> {
  const ids = Array.isArray(opts.tenantIds) ? opts.tenantIds.filter(Boolean) : [];
  const loaded = await Promise.all(
    ids.map(function (tenantId) {
      return loadActiveStatementLayout(tenantId, opts.kind).catch(function () {
        return null;
      });
    })
  );
  const parts: CombinedLayoutPart[] = [];
  for (let i = 0; i < loaded.length; i++) {
    const saved: SavedStatementLayout | null = loaded[i];
    if (!saved || saved.kind !== opts.kind) continue;
    parts.push({
      tenantId: ids[i],
      mapping: saved.mapping,
      definition: saved.definition,
      name: saved.name,
    });
  }
  return mergeStatementLayoutsByGroupCode(opts.kind, parts);
}
