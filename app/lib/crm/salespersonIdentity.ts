/**
 * Ask Mike CRM coaching identity — alias → canonical rep.
 *
 * Durable source of truth is public.crm_user_salesman (users.id is canonical;
 * Inform slsman codes on that user are aliases). Extra owner/username fragments
 * that are not their own user rows are seeded below (tenant yb: yb / CT / H).
 *
 * Edit mappings:
 *   - Master Settings → CRM salesman (`/master-settings/crm-salesman`)
 *     via existing planUserMappings / replaceUserCrmSalesman
 *   - Extra aliases: CRM_REP_IDENTITY_SEEDS in this file
 *
 * Do not CREATE a parallel identity table. Do not ALTER NTE_*. Do not dual-write
 * Ask Mike Admin User master chrome (Coder 3 owns that slice).
 */

import { nteCompanyTagForBook, normalizeSalesmanKey, textKey, uniqueSalesmanKeys } from "../auth/crmRoles";
import type { CrmSalespersonException } from "./inactivityExceptionsModel";

export type CrmRepIdentitySeed = {
  /** Empty / omitted = every tenant. */
  tenantCompanyTags?: string[];
  /** Owner, slsman, username, or userId fragments that are the same person. */
  aliases: string[];
  /** Preferred owner/code label after rollup. */
  canonicalOwner?: string;
  canonicalUsername?: string;
  canonicalUserId?: string;
};

export type CrmRepIdentity = {
  key: string;
  owner: string;
  username: string;
  userId: string;
  slsman: string[];
  aliases: string[];
};

export type CrmRepCoverageRow = {
  owner: string;
  count: number;
  amount: number;
  weighted: number;
};

/**
 * Tenant yb ships one working rep whose book/login/owner rows split as
 * yb / CT / H. Coaching + leaderboard treat them as one person.
 * Reassign or add clusters here — do not invent a second table.
 */
export const CRM_REP_IDENTITY_SEEDS: CrmRepIdentitySeed[] = [
  {
    tenantCompanyTags: ["yb"],
    aliases: ["yb", "CT", "H", "Ct"],
    canonicalOwner: "CT",
  },
];

export function identityKey(value: unknown): string {
  return normalizeSalesmanKey(value);
}

export function coachingRepIdentitySeeds(tenantCompanyTag?: string | null): CrmRepIdentitySeed[] {
  const tag = identityKey(tenantCompanyTag);
  const out: CrmRepIdentitySeed[] = [];
  for (let i = 0; i < CRM_REP_IDENTITY_SEEDS.length; i++) {
    const seed = CRM_REP_IDENTITY_SEEDS[i];
    const tags = Array.isArray(seed.tenantCompanyTags) ? seed.tenantCompanyTags : [];
    if (!tags.length) {
      out.push(seed);
      continue;
    }
    for (let j = 0; j < tags.length; j++) {
      if (identityKey(tags[j]) === tag) {
        out.push(seed);
        break;
      }
    }
  }
  return out;
}

export function coachingIdentityTenantTag(opts?: {
  companyTag?: string | null;
  tenantId?: string | null;
}): string {
  return textKey(nteCompanyTagForBook(opts || {}));
}

function uniqueAliasKeys(values: unknown[]): string[] {
  return uniqueSalesmanKeys(values);
}

function firstLabel(values: string[], fallback: string): string {
  for (let i = 0; i < values.length; i++) {
    const value = textKey(values[i]);
    if (value && value !== "*") return value;
  }
  return fallback;
}

type Cluster = {
  parent: number;
  owner: string;
  username: string;
  userId: string;
  slsman: string[];
  aliases: string[];
};

export type CrmRepIdentityIndex = {
  clusters: CrmRepIdentity[];
  byAlias: Record<string, number>;
};

function rootOf(clusters: Cluster[], idx: number): number {
  let current = idx;
  while (clusters[current].parent !== current) current = clusters[current].parent;
  let walk = idx;
  while (walk !== current) {
    const next = clusters[walk].parent;
    clusters[walk].parent = current;
    walk = next;
  }
  return current;
}

function unionClusters(clusters: Cluster[], left: number, right: number, prefer?: { owner?: string; username?: string; userId?: string }) {
  const a = rootOf(clusters, left);
  const b = rootOf(clusters, right);
  if (a === b) {
    applyPrefer(clusters[a], prefer);
    return a;
  }
  clusters[b].parent = a;
  clusters[a].slsman = uniqueAliasKeys(clusters[a].slsman.concat(clusters[b].slsman));
  clusters[a].aliases = uniqueAliasKeys(clusters[a].aliases.concat(clusters[b].aliases));
  if (!clusters[a].userId) clusters[a].userId = clusters[b].userId;
  if (!clusters[a].username) clusters[a].username = clusters[b].username;
  if (!clusters[a].owner || clusters[a].owner === "Unassigned") clusters[a].owner = clusters[b].owner;
  applyPrefer(clusters[a], prefer);
  return a;
}

function applyPrefer(cluster: Cluster, prefer?: { owner?: string; username?: string; userId?: string }) {
  if (!prefer) return;
  if (prefer.userId) cluster.userId = prefer.userId;
  if (prefer.username) cluster.username = prefer.username;
  if (prefer.owner) cluster.owner = prefer.owner;
}

function clusterIdentity(cluster: Cluster): CrmRepIdentity {
  const slsman = uniqueAliasKeys(cluster.slsman);
  const owner = textKey(cluster.owner) || firstLabel(slsman, textKey(cluster.username) || textKey(cluster.userId) || "Unassigned");
  const username = textKey(cluster.username) || owner;
  const key = textKey(cluster.userId) || "canon:" + identityKey(owner);
  return {
    key: key,
    owner: owner,
    username: username,
    userId: textKey(cluster.userId),
    slsman: slsman,
    aliases: uniqueAliasKeys(cluster.aliases.concat(slsman).concat([cluster.userId, cluster.username, owner])),
  };
}

export function buildRepIdentityIndex(opts?: {
  salespeople?: Array<Pick<CrmSalespersonException, "userId" | "username" | "slsman">> | null;
  seeds?: CrmRepIdentitySeed[] | null;
}): CrmRepIdentityIndex {
  const people = Array.isArray(opts && opts.salespeople) ? opts!.salespeople! : [];
  const seeds = Array.isArray(opts && opts.seeds) ? opts!.seeds! : [];
  const clusters: Cluster[] = [];
  const byAlias: Record<string, number> = {};

  function remember(alias: unknown, idx: number, prefer?: { owner?: string; username?: string; userId?: string }) {
    const norm = identityKey(alias);
    if (!norm || norm === "*") return;
    if (byAlias[norm] == null) {
      byAlias[norm] = idx;
      clusters[idx].aliases = uniqueAliasKeys(clusters[idx].aliases.concat([textKey(alias)]));
      return;
    }
    const root = unionClusters(clusters, byAlias[norm], idx, prefer);
    byAlias[norm] = root;
  }

  function newCluster(partial: Partial<Cluster>): number {
    const idx = clusters.length;
    clusters.push({
      parent: idx,
      owner: textKey(partial.owner),
      username: textKey(partial.username),
      userId: textKey(partial.userId),
      slsman: uniqueAliasKeys(partial.slsman || []),
      aliases: uniqueAliasKeys(partial.aliases || []),
    });
    return idx;
  }

  for (let i = 0; i < people.length; i++) {
    const person = people[i];
    const codes = uniqueAliasKeys(Array.isArray(person.slsman) ? person.slsman : []);
    const idx = newCluster({
      userId: person.userId,
      username: person.username,
      owner: firstLabel(codes, textKey(person.username) || textKey(person.userId)),
      slsman: codes,
      aliases: [person.userId, person.username].concat(codes),
    });
    remember(person.userId, idx);
    remember(person.username, idx);
    for (let j = 0; j < codes.length; j++) remember(codes[j], idx);
  }

  for (let i = 0; i < seeds.length; i++) {
    const seed = seeds[i];
    const aliases = uniqueAliasKeys(seed.aliases || []);
    if (!aliases.length) continue;
    const prefer = {
      owner: textKey(seed.canonicalOwner),
      username: textKey(seed.canonicalUsername),
      userId: textKey(seed.canonicalUserId),
    };
    let idx = -1;
    for (let j = 0; j < aliases.length; j++) {
      const existing = byAlias[identityKey(aliases[j])];
      if (existing == null) continue;
      idx = idx < 0 ? existing : unionClusters(clusters, idx, existing, prefer);
    }
    if (idx < 0) {
      idx = newCluster({
        owner: prefer.owner || aliases[0],
        username: prefer.username,
        userId: prefer.userId,
        slsman: aliases.filter(function (code) {
          return identityKey(code) !== "yb";
        }),
        aliases: aliases,
      });
    } else {
      applyPrefer(clusters[rootOf(clusters, idx)], prefer);
    }
    const root = rootOf(clusters, idx);
    if (prefer.owner && clusters[root].slsman.indexOf(prefer.owner) < 0 && prefer.owner !== "*") {
      clusters[root].slsman = uniqueAliasKeys(clusters[root].slsman.concat([prefer.owner]));
    }
    for (let j = 0; j < aliases.length; j++) remember(aliases[j], root, prefer);
    if (prefer.userId) remember(prefer.userId, root, prefer);
    if (prefer.username) remember(prefer.username, root, prefer);
    if (prefer.owner) remember(prefer.owner, root, prefer);
  }

  const resolved: CrmRepIdentity[] = [];
  const rootToResolved: Record<number, number> = {};
  const aliasMap: Record<string, number> = {};
  for (let i = 0; i < clusters.length; i++) {
    if (clusters[i].parent !== i) continue;
    rootToResolved[i] = resolved.length;
    resolved.push(clusterIdentity(clusters[i]));
  }
  const aliasKeys = Object.keys(byAlias);
  for (let i = 0; i < aliasKeys.length; i++) {
    const root = rootOf(clusters, byAlias[aliasKeys[i]]);
    aliasMap[aliasKeys[i]] = rootToResolved[root];
  }

  return { clusters: resolved, byAlias: aliasMap };
}

export function resolveRepIdentity(index: CrmRepIdentityIndex, owner: unknown): CrmRepIdentity {
  const raw = textKey(owner) || "Unassigned";
  const norm = identityKey(raw);
  const hit = norm ? index.byAlias[norm] : undefined;
  if (hit != null && index.clusters[hit]) return index.clusters[hit];
  return {
    key: "raw:" + norm,
    owner: raw,
    username: raw,
    userId: "",
    slsman: raw === "Unassigned" ? [] : [raw],
    aliases: raw === "Unassigned" ? [] : [raw],
  };
}

export function rollupCoverageByOwner(
  rows: CrmRepCoverageRow[] | null | undefined,
  index: CrmRepIdentityIndex
): CrmRepCoverageRow[] {
  const list = Array.isArray(rows) ? rows : [];
  const byKey: Record<string, CrmRepCoverageRow> = {};
  const order: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const row = list[i];
    const ident = resolveRepIdentity(index, row.owner);
    if (!byKey[ident.key]) {
      byKey[ident.key] = { owner: ident.owner, count: 0, amount: 0, weighted: 0 };
      order.push(ident.key);
    }
    byKey[ident.key].count += row.count || 0;
    byKey[ident.key].amount += row.amount || 0;
    byKey[ident.key].weighted += row.weighted || 0;
  }
  const out: CrmRepCoverageRow[] = [];
  for (let i = 0; i < order.length; i++) out.push(byKey[order[i]]);
  out.sort(function (a, b) {
    if (b.amount !== a.amount) return b.amount - a.amount;
    return a.owner.localeCompare(b.owner);
  });
  return out;
}

export function listCoachingIdentityRows(index: CrmRepIdentityIndex): CrmRepIdentity[] {
  const out = index.clusters.slice();
  out.sort(function (a, b) {
    const left = a.username.toLowerCase();
    const right = b.username.toLowerCase();
    if (left < right) return -1;
    if (left > right) return 1;
    return a.owner.localeCompare(b.owner);
  });
  return out;
}
