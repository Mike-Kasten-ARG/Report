/**
 * Ask chat history is untrusted client input. Data answers never see it.
 * Turns that remain must match the server TenantScope + rep lock; the client
 * cannot vouch for a previous tenant's figures.
 */

import { uniqueSlsmanCodes } from "../auth/salesmanFilter";
import type { TenantScope } from "../tenant-scope";

export type AskChatMsg = {
  role: "user" | "assistant";
  content: string;
  tenantId?: string;
  salesman?: string;
  scopeKey?: string;
};

export type AskHistoryLeak = {
  names: string[];
  amounts: number[];
};

function str(value: unknown) {
  return String(value == null ? "" : value).trim();
}

function norm(value: unknown) {
  return str(value).toLowerCase();
}

export function askSessionScopeKey(
  scope?: TenantScope | null,
  salesman?: unknown
): string {
  const tags = (scope && Array.isArray(scope.tenantTags) ? scope.tenantTags : [])
    .map(function (tag) {
      return norm(tag);
    })
    .filter(Boolean)
    .sort();
  const lockParts: string[] = [];
  if (scope && scope.salesmanByTenant) {
    const keys = Object.keys(scope.salesmanByTenant).sort();
    for (let i = 0; i < keys.length; i++) {
      const tag = keys[i];
      const codes = scope.salesmanByTenant[tag];
      const token =
        codes == null ? "*" : uniqueSlsmanCodes(codes).slice().sort().join("+");
      lockParts.push(norm(tag) + "=" + token);
    }
  }
  const rep = norm(salesman);
  const repKey = !rep || rep === "all" ? "" : rep;
  return "tenants:" + tags.join(",") + "|lock:" + lockParts.join(",") + "|rep:" + repKey;
}

function parseTurns(value: unknown, limit?: number): AskChatMsg[] {
  if (!Array.isArray(value)) return [];
  const out: AskChatMsg[] = [];
  const cap = Number.isFinite(limit) && (limit as number) > 0 ? Math.floor(limit as number) : 8;
  const slice = value.slice(-cap);
  for (let i = 0; i < slice.length; i++) {
    const row = slice[i] as {
      role?: unknown;
      content?: unknown;
      tenantId?: unknown;
      salesman?: unknown;
      scopeKey?: unknown;
    };
    const role = row && row.role === "assistant" ? "assistant" : row && row.role === "user" ? "user" : null;
    if (!role) continue;
    const msg: AskChatMsg = { role: role, content: String(row.content || "") };
    const tenantId = str(row.tenantId);
    const salesman = str(row.salesman);
    const scopeKey = str(row.scopeKey);
    if (tenantId) msg.tenantId = tenantId;
    if (salesman) msg.salesman = salesman;
    if (scopeKey) msg.scopeKey = scopeKey;
    out.push(msg);
  }
  return out;
}

function tenantClaimMatches(claim: string, scope?: TenantScope | null) {
  const wanted = norm(claim);
  if (!wanted || !scope) return false;
  if (wanted === "all" || wanted === "combined") return scope.mode === "combined";
  if (scope.primary && (norm(scope.primary.id) === wanted || norm(scope.primary.tag) === wanted)) {
    return true;
  }
  for (let i = 0; i < scope.tenantIds.length; i++) {
    if (norm(scope.tenantIds[i]) === wanted) return true;
  }
  for (let i = 0; i < scope.tenantTags.length; i++) {
    if (norm(scope.tenantTags[i]) === wanted) return true;
  }
  return false;
}

function salesmanClaimMatches(claim: string, salesman?: unknown) {
  const left = norm(claim) || "all";
  const right = norm(salesman) || "all";
  return left === right;
}

/** Keep a turn only when its client tags match the server session. Untagged turns are dropped. */
export function historyTurnMatchesSession(
  turn: AskChatMsg,
  scope?: TenantScope | null,
  salesman?: unknown,
  sessionKey?: string
) {
  const key = str(turn.scopeKey);
  if (key && sessionKey && key === sessionKey) return true;
  const tenantId = str(turn.tenantId);
  const turnSalesman = str(turn.salesman);
  if (!tenantId && !turnSalesman && !key) return false;
  if (turnSalesman && !salesmanClaimMatches(turnSalesman, salesman)) return false;
  if (tenantId && !tenantClaimMatches(tenantId, scope)) return false;
  if (!tenantId) return false;
  return true;
}

const PERSON_NAME = /\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)+\b/g;
const COMMA_AMOUNT = /(?<![A-Za-z0-9.])-?\d{1,3}(?:,\d{3})+(?:\.\d+)?(?![A-Za-z0-9.])/g;
const COMPACT_AMOUNT =
  /\$?\(?-?\d+(?:\.\d+)?\)?\s*(?:million|thousand|[KkMm])\b/g;

function pushUniqueName(out: string[], value: string) {
  const text = str(value);
  if (!text || text.length < 3) return;
  const key = text.toLowerCase();
  for (let i = 0; i < out.length; i++) {
    if (out[i].toLowerCase() === key) return;
  }
  out.push(text);
}

function pushUniqueAmount(out: number[], value: number) {
  if (!Number.isFinite(value)) return;
  for (let i = 0; i < out.length; i++) {
    if (out[i] === value) return;
  }
  out.push(value);
}

function parseCompactAmount(raw: string): number | null {
  const text = String(raw || "").trim();
  const m = text.match(/(-?\d+(?:\.\d+)?)\s*(million|thousand|[KkMm])\b/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const unit = m[2].toLowerCase();
  if (unit === "million" || unit === "m") return n * 1e6;
  if (unit === "thousand" || unit === "k") return n * 1e3;
  return null;
}

function parseCommaAmount(raw: string): number | null {
  const neg = raw.charAt(0) === "-" || raw.indexOf("(") >= 0;
  const digits = raw.replace(/[^0-9.]/g, "");
  if (!digits) return null;
  const n = Number(digits);
  if (!Number.isFinite(n)) return null;
  return neg ? -n : n;
}

export function extractAskHistoryLeak(history: unknown): AskHistoryLeak {
  const turns = parseTurns(history);
  const names: string[] = [];
  const amounts: number[] = [];
  for (let i = 0; i < turns.length; i++) {
    const text = String(turns[i].content || "");
    PERSON_NAME.lastIndex = 0;
    let person: RegExpExecArray | null;
    while ((person = PERSON_NAME.exec(text))) pushUniqueName(names, person[0]);
    COMMA_AMOUNT.lastIndex = 0;
    let comma: RegExpExecArray | null;
    while ((comma = COMMA_AMOUNT.exec(text))) {
      const n = parseCommaAmount(comma[0]);
      if (n != null) pushUniqueAmount(amounts, n);
    }
    COMPACT_AMOUNT.lastIndex = 0;
    let compact: RegExpExecArray | null;
    while ((compact = COMPACT_AMOUNT.exec(text))) {
      const n = parseCompactAmount(compact[0]);
      if (n != null) pushUniqueAmount(amounts, n);
    }
  }
  return { names: names, amounts: amounts };
}

/**
 * Data answers (tool-backed numbers) drop history entirely so a prior tenant's
 * figures cannot be copied. Conversational turns keep only matching scope.
 */
export function selectAskHistory(
  value: unknown,
  opts: {
    dataAnswer: boolean;
    scope?: TenantScope | null;
    salesman?: unknown;
    sessionKey?: string;
    /** Default 8 (model context). Send-to-me passes 50. Does not change matching. */
    limit?: number;
  }
): { forModel: AskChatMsg[]; leak: AskHistoryLeak; raw: AskChatMsg[] } {
  const raw = parseTurns(value, opts.limit);
  const leak = extractAskHistoryLeak(raw);
  if (opts.dataAnswer) return { forModel: [], leak: leak, raw: raw };
  const sessionKey = opts.sessionKey || askSessionScopeKey(opts.scope, opts.salesman);
  const forModel: AskChatMsg[] = [];
  for (let i = 0; i < raw.length; i++) {
    if (historyTurnMatchesSession(raw[i], opts.scope, opts.salesman, sessionKey)) {
      forModel.push({ role: raw[i].role, content: raw[i].content });
    }
  }
  return { forModel: forModel, leak: leak, raw: raw };
}
