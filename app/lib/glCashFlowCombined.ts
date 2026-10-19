/**
 * Combined cash flow (B12 CPO follow-up).
 *
 * Row-level `sumGlPeriodsByAccount` is not sound here: the same GL number
 * can be cash in one tenant and something else in another (bf/cpg/sup).
 * That path produced $0 beginning/ending cash, a leftover residual, and
 * unmapped accounts such as 65500000 — plus the CoA "GLs do not align"
 * banner.
 *
 * Approach (a): per-tenant fan-out + TypeScript merge, same shape as #400
 * (`mergeArPaidSlices` / `presentArPaid`). Each tenant keeps its own CoA
 * and cash accounts. Then:
 *   - sum signed beginning cash, ending cash, and O/I/F
 *   - recompute residual / recon / waterfall after the sum (pitfall N1)
 *   - keep unmapped accounts per tenant (including 65500000)
 *
 * Combined CF therefore does not need identical charts of accounts, so the
 * CoA align banner is not attached.
 */

import { formatMoneyCompact } from "./format/display";
import {
  applyCashFlowLayout,
  type StatementLayoutDefinition,
} from "./glStatementLayout";
import {
  buildCashFlowStatement,
  cashFlowCashRecon,
  emptyCashFlowComparisons,
  type CashFlowCompLine,
  type CashFlowCompMoney,
  type CashFlowStatement,
  type CfLine,
  type CfMonthRow,
  type CfSection,
  type CfUnmappedAccount,
  type CfWaterfallRow,
} from "./glCashFlow";
import type { GlPeriod } from "./glLib";
import type { GlLoadScope } from "./glScope";

export type CashFlowSlice = {
  tag: string;
  statement: CashFlowStatement;
};

export type CombinedCashFlowPayload = CashFlowStatement & {
  combined: true;
  glsAlign: true;
  glAlignBanner: null;
};

function round2(n: number) {
  return Math.round((n || 0) * 100) / 100;
}

function compact(n: number) {
  return formatMoneyCompact(n, "$0");
}

function num(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

export function sliceGlLoadScope(load: GlLoadScope, index: number): GlLoadScope {
  const tag = String((load.tenantTags && load.tenantTags[index]) || "").trim();
  const id = String((load.tenantIds && load.tenantIds[index]) || "").trim();
  if (!tag || !id) {
    throw new Error("Select a tenant");
  }
  return {
    tenantTags: [tag],
    tenantIds: [id],
    cacheKey: ["cf-slice", id, tag].join(":"),
    mode: "single",
    primaryId: id,
    primaryTag: tag,
  };
}

function isResidualLine(line: CfLine | null | undefined) {
  if (!line) return false;
  return line.id === "plug" || line.kind === "residual";
}

function mergeGroups(into: CfLine["groups"], extra: CfLine["groups"]) {
  const rows = extra || [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let found = false;
    for (let j = 0; j < into.length; j++) {
      if (into[j].code === row.code) {
        into[j].amount = round2(into[j].amount + num(row.amount));
        found = true;
        break;
      }
    }
    if (!found) into.push({ code: row.code, desc: row.desc, amount: round2(num(row.amount)) });
  }
}

function mergeAccounts(into: NonNullable<CfLine["accounts"]>, extra: CfLine["accounts"]) {
  const rows = extra || [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let found = false;
    for (let j = 0; j < into.length; j++) {
      if (into[j].glNum === row.glNum && into[j].groupCode === row.groupCode) {
        into[j].amount = round2(into[j].amount + num(row.amount));
        into[j].begin = round2(into[j].begin + num(row.begin));
        into[j].end = round2(into[j].end + num(row.end));
        found = true;
        break;
      }
    }
    if (!found) {
      into.push({
        glNum: row.glNum,
        glDesc: row.glDesc,
        groupCode: row.groupCode,
        groupDesc: row.groupDesc,
        amount: round2(num(row.amount)),
        begin: round2(num(row.begin)),
        end: round2(num(row.end)),
      });
    }
  }
}

function mergeLines(parts: CfLine[][]): CfLine[] {
  const byId: Record<string, CfLine> = {};
  const order: string[] = [];
  for (let p = 0; p < parts.length; p++) {
    const lines = parts[p] || [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isResidualLine(line)) continue;
      if (!byId[line.id]) {
        byId[line.id] = {
          id: line.id,
          label: line.label,
          hint: line.hint,
          amount: 0,
          begin: 0,
          end: 0,
          groups: [],
          accounts: [],
          months: [],
          kind: line.kind,
        };
        order.push(line.id);
      }
      const hit = byId[line.id];
      hit.amount = round2(hit.amount + num(line.amount));
      hit.begin = round2(hit.begin + num(line.begin));
      hit.end = round2(hit.end + num(line.end));
      mergeGroups(hit.groups, line.groups);
      mergeAccounts(hit.accounts || [], line.accounts);
    }
  }
  return order.map(function (id) {
    return byId[id];
  });
}

function mergeSections(stmts: CashFlowStatement[]): CfSection[] {
  const ids: Array<CfSection["id"]> = ["operating", "investing", "financing", "other"];
  const out: CfSection[] = [];
  for (let s = 0; s < ids.length; s++) {
    const id = ids[s];
    const lines = mergeLines(
      stmts.map(function (stmt) {
        const section = (stmt.sections || []).find(function (row) {
          return row.id === id;
        });
        return section ? section.lines : [];
      })
    );
    if (!lines.length && id === "other") continue;
    const sample = stmts
      .map(function (stmt) {
        return (stmt.sections || []).find(function (row) {
          return row.id === id;
        });
      })
      .find(Boolean);
    const total = round2(
      lines.reduce(function (sum, line) {
        return sum + num(line.amount);
      }, 0)
    );
    out.push({
      id: id,
      title: (sample && sample.title) || id,
      total: total,
      lines: lines,
    });
  }
  return out;
}

function mergeMonthly(stmts: CashFlowStatement[]): CfMonthRow[] {
  const byKey: Record<string, CfMonthRow> = {};
  const order: string[] = [];
  for (let i = 0; i < stmts.length; i++) {
    const rows = stmts[i].monthly || [];
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      if (!byKey[row.key]) {
        byKey[row.key] = {
          key: row.key,
          month: row.month,
          operating: 0,
          investing: 0,
          financing: 0,
          other: 0,
          net: 0,
          endCash: 0,
        };
        order.push(row.key);
      }
      const hit = byKey[row.key];
      hit.operating = round2(hit.operating + num(row.operating));
      hit.investing = round2(hit.investing + num(row.investing));
      hit.financing = round2(hit.financing + num(row.financing));
      hit.other = round2(hit.other + num(row.other));
      hit.net = round2(hit.net + num(row.net));
      hit.endCash = round2(hit.endCash + num(row.endCash));
    }
  }
  order.sort();
  return order.map(function (key) {
    return byKey[key];
  });
}

function sumMoney(parts: Array<number | null | undefined>): number | null {
  let sum = 0;
  let any = false;
  for (let i = 0; i < parts.length; i++) {
    if (parts[i] == null || !Number.isFinite(Number(parts[i]))) continue;
    sum += Number(parts[i]);
    any = true;
  }
  return any ? round2(sum) : null;
}

function mergeCompMoney(rows: CashFlowCompMoney[]): CashFlowCompMoney {
  return {
    month: sumMoney(rows.map(function (row) { return row.month; })),
    quarter: sumMoney(rows.map(function (row) { return row.quarter; })),
    ytd: sumMoney(rows.map(function (row) { return row.ytd; })),
    priorYear: sumMoney(rows.map(function (row) { return row.priorYear; })),
  };
}

function mergeComparisons(stmts: CashFlowStatement[]) {
  const first = stmts[0] && stmts[0].comparisons ? stmts[0].comparisons : emptyCashFlowComparisons();
  const byId: Record<string, CashFlowCompLine> = {};
  const order: string[] = [];
  for (let i = 0; i < stmts.length; i++) {
    const lines = stmts[i].comparisons && stmts[i].comparisons.lines ? stmts[i].comparisons.lines : [];
    for (let l = 0; l < lines.length; l++) {
      const line = lines[l];
      if (line.id === "plug") continue;
      if (!byId[line.id]) {
        byId[line.id] = Object.assign({}, line, { money: { month: null, quarter: null, ytd: null, priorYear: null } });
        order.push(line.id);
      }
      byId[line.id].money = mergeCompMoney([byId[line.id].money, line.money]);
    }
  }
  return Object.assign({}, first, {
    lines: order.map(function (id) {
      return byId[id];
    }),
  });
}

function mergeUnmapped(parts: CashFlowSlice[]): CfUnmappedAccount[] {
  const out: CfUnmappedAccount[] = [];
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (!part) continue;
    const trust = part.statement.trust;
    const rows = trust && trust.unmappedAccounts ? trust.unmappedAccounts : [];
    for (let r = 0; r < rows.length; r++) {
      out.push(Object.assign({}, rows[r], { tenant: part.tag }));
    }
  }
  out.sort(function (a, b) {
    return Math.abs(num(b.amount)) - Math.abs(num(a.amount));
  });
  return out;
}

function buildWaterfall(
  begin: number,
  ops: number,
  inv: number,
  fin: number,
  other: number,
  end: number
): CfWaterfallRow[] {
  const rows: CfWaterfallRow[] = [];
  let cursor = begin;
  rows.push({ name: "Beginning cash", kind: "total", section: "cash", start: 0, end: begin, value: begin });
  function change(name: string, value: number, section: string) {
    if (section === "other" && Math.abs(value) < 0.5) return;
    const next = cursor + value;
    rows.push({
      name: name,
      kind: "change",
      section: section,
      start: cursor,
      end: next,
      value: value,
    });
    cursor = next;
  }
  change("Operations", ops, "operating");
  change("Investing", inv, "investing");
  change("Financing", fin, "financing");
  change("Residual", other, "other");
  rows.push({ name: "Ending cash", kind: "total", section: "cash", start: 0, end: end, value: end });
  return rows;
}

function makeStory(s: { beginCash: number; endCash: number; operating: number; investing: number; financing: number }) {
  const direction = s.endCash >= s.beginCash ? "rose" : "fell";
  function verb(n: number) {
    return n >= 0 ? "brought in" : "used";
  }
  return (
    "Cash " +
    direction +
    " from " +
    compact(s.beginCash) +
    " to " +
    compact(s.endCash) +
    ". Operations " +
    verb(s.operating) +
    " " +
    compact(Math.abs(s.operating)) +
    ", investing " +
    verb(s.investing) +
    " " +
    compact(Math.abs(s.investing)) +
    ", and financing " +
    verb(s.financing) +
    " " +
    compact(Math.abs(s.financing)) +
    "."
  );
}

function pickDrivers(sections: CfSection[]) {
  let source: { label: string; amount: number } | null = null;
  let use: { label: string; amount: number } | null = null;
  for (let s = 0; s < sections.length; s++) {
    const lines = sections[s].lines || [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (isResidualLine(line)) continue;
      if (line.amount > 0 && (!source || line.amount > source.amount)) {
        source = { label: line.label, amount: line.amount };
      }
      if (line.amount < 0 && (!use || line.amount < use.amount)) {
        use = { label: line.label, amount: line.amount };
      }
    }
  }
  return { source: source, use: use };
}

function attachResidual(sections: CfSection[], residual: number, note: string): CfSection[] {
  if (Math.abs(residual) < 0.5) return sections;
  const next = sections.slice();
  let other = next.find(function (row) {
    return row.id === "other";
  });
  if (!other) {
    other = { id: "other", title: "Other", total: 0, lines: [] };
    next.push(other);
  }
  const plug: CfLine = {
    id: "plug",
    label: "Unexplained residual",
    hint: note,
    amount: round2(residual),
    begin: 0,
    end: 0,
    groups: [],
    kind: "residual",
  };
  other.lines = (other.lines || []).filter(function (line) {
    return !isResidualLine(line);
  }).concat([plug]);
  other.total = round2(
    other.lines.reduce(function (sum, line) {
      return sum + num(line.amount);
    }, 0)
  );
  return next;
}

export function mergeCashFlowStatements(parts: CashFlowSlice[]): CashFlowStatement {
  const kept = (parts || []).filter(function (part) {
    return !!(part && part.statement);
  });
  if (!kept.length) {
    throw new Error("No GL periods available for a cash flow statement.");
  }
  const stmts = kept.map(function (part) {
    return part.statement;
  });
  const beginCash = round2(
    stmts.reduce(function (sum, stmt) {
      return sum + num(stmt.beginCash);
    }, 0)
  );
  const endCash = round2(
    stmts.reduce(function (sum, stmt) {
      return sum + num(stmt.endCash);
    }, 0)
  );
  const operating = round2(
    stmts.reduce(function (sum, stmt) {
      return sum + num(stmt.operating);
    }, 0)
  );
  const investing = round2(
    stmts.reduce(function (sum, stmt) {
      return sum + num(stmt.investing);
    }, 0)
  );
  const financing = round2(
    stmts.reduce(function (sum, stmt) {
      return sum + num(stmt.financing);
    }, 0)
  );
  const netIncome = round2(
    stmts.reduce(function (sum, stmt) {
      return sum + num(stmt.netIncome);
    }, 0)
  );
  const depreciation = round2(
    stmts.reduce(function (sum, stmt) {
      return sum + num(stmt.depreciation);
    }, 0)
  );
  const roll = cashFlowCashRecon(beginCash, operating, investing, financing, endCash);
  const residual = roll.tieDiff;
  const unmappedAccounts = mergeUnmapped(kept);
  const residualBits: string[] = [];
  if (unmappedAccounts.length) {
    residualBits.push(
      "Unmapped GL accounts with activity: " +
        unmappedAccounts
          .map(function (row) {
            const gl = row.glNum ? row.glNum + " (" + row.groupCode + ")" : row.groupCode;
            return row.tenant ? row.tenant.toUpperCase() + " " + gl : gl;
          })
          .join(", ")
    );
  }
  const residualNote =
    Math.abs(residual) < 0.5 && !unmappedAccounts.length
      ? "Every cash movement landed on operating, investing, or financing. Every active GL account is on the O/I/F map."
      : residualBits.length
        ? residualBits.join(". ") +
          (unmappedAccounts.length
            ? ". Heuristics may have placed them on a section — they still need an explicit map entry."
            : ".")
        : "Leftover versus the change in cash after O/I/F. Not an invented reconciling bucket.";
  let sections = attachResidual(mergeSections(stmts), residual, residualNote);
  const otherSection = sections.find(function (row) {
    return row.id === "other";
  });
  const other = otherSection ? otherSection.total : 0;
  const drivers = pickDrivers(sections);
  const first = stmts[0];
  const priorParts = stmts.filter(function (stmt) {
    return !!stmt.prior;
  });
  const prior =
    priorParts.length > 0
      ? {
          asOf: priorParts[0].prior!.asOf,
          beginCash: round2(
            priorParts.reduce(function (sum, stmt) {
              return sum + num(stmt.prior && stmt.prior.beginCash);
            }, 0)
          ),
          endCash: round2(
            priorParts.reduce(function (sum, stmt) {
              return sum + num(stmt.prior && stmt.prior.endCash);
            }, 0)
          ),
          netChange: round2(
            priorParts.reduce(function (sum, stmt) {
              return sum + num(stmt.prior && stmt.prior.netChange);
            }, 0)
          ),
          operating: round2(
            priorParts.reduce(function (sum, stmt) {
              return sum + num(stmt.prior && stmt.prior.operating);
            }, 0)
          ),
          investing: round2(
            priorParts.reduce(function (sum, stmt) {
              return sum + num(stmt.prior && stmt.prior.investing);
            }, 0)
          ),
          financing: round2(
            priorParts.reduce(function (sum, stmt) {
              return sum + num(stmt.prior && stmt.prior.financing);
            }, 0)
          ),
          other: round2(
            priorParts.reduce(function (sum, stmt) {
              return sum + num(stmt.prior && stmt.prior.other);
            }, 0)
          ),
        }
      : null;
  const classifiedGroupCount = stmts.reduce(function (sum, stmt) {
    return sum + ((stmt.trust && stmt.trust.classifiedGroupCount) || 0);
  }, 0);
  return {
    year: first.year,
    priorYear: first.priorYear,
    asOf: first.asOf,
    asOfLabel: first.asOfLabel,
    beginKey: first.beginKey,
    beginLabel: first.beginLabel,
    beginCash: beginCash,
    endCash: endCash,
    periodActivity: roll.periodActivity,
    impliedEndCash: roll.impliedEndCash,
    netChange: round2(endCash - beginCash),
    operating: operating,
    investing: investing,
    financing: financing,
    other: other,
    netIncome: netIncome,
    depreciation: depreciation,
    ties: roll.ties,
    tieDiff: roll.tieDiff,
    recon:
      !roll.ties && Math.abs(other) >= 0.5
        ? Object.assign({}, roll.recon, {
            note:
              "Unexplained residual of " +
              compact(other) +
              " sits between classified period activity and the change in cash. " +
              roll.recon.note,
          })
        : roll.recon,
    story: makeStory({
      beginCash: beginCash,
      endCash: endCash,
      operating: operating,
      investing: investing,
      financing: financing,
    }),
    source: drivers.source,
    use: drivers.use,
    nonCash: stmts
      .reduce(function (rows: NonNullable<CashFlowStatement["nonCash"]>, stmt) {
        return rows.concat(stmt.nonCash || []);
      }, [])
      .reduce(function (rows: NonNullable<CashFlowStatement["nonCash"]>, item) {
        const hit = rows.find(function (row) {
          return row.id === item.id;
        });
        if (hit) {
          hit.amount = round2(hit.amount + num(item.amount));
          return rows;
        }
        rows.push(Object.assign({}, item));
        return rows;
      }, []),
    trust: {
      residual: other,
      residualNote: residualNote,
      unmappedGroups: [],
      unmappedAccounts: unmappedAccounts,
      classifiedGroupCount: classifiedGroupCount,
      skippedClosing: [],
    },
    sections: sections,
    waterfall: buildWaterfall(beginCash, operating, investing, financing, other, endCash),
    monthly: mergeMonthly(stmts),
    prior: prior,
    comparisons: mergeComparisons(stmts),
  };
}

export function presentCombinedCashFlow(
  parts: CashFlowSlice[],
  extra?: Record<string, unknown>
): CombinedCashFlowPayload {
  const payload: CombinedCashFlowPayload = Object.assign({}, mergeCashFlowStatements(parts), extra || {}, {
    combined: true as const,
    glsAlign: true as const,
    glAlignBanner: null,
  });
  return payload;
}

export async function fanOutCashFlowStatements(opts: {
  load: GlLoadScope;
  year: number;
  month: number | null;
  layout?: StatementLayoutDefinition | null;
  loadPeriods: (slice: GlLoadScope) => Promise<GlPeriod[]>;
  finish?: (statement: CashFlowStatement, periods: GlPeriod[], tag: string) => CashFlowStatement;
}): Promise<CashFlowSlice[]> {
  const jobs: Array<Promise<CashFlowSlice | null>> = [];
  for (let i = 0; i < opts.load.tenantTags.length; i++) {
    const slice = sliceGlLoadScope(opts.load, i);
    jobs.push(
      opts.loadPeriods(slice).then(function (periods) {
        let statement = buildCashFlowStatement(periods, opts.year, opts.month);
        if (!statement) return null;
        if (opts.layout) statement = applyCashFlowLayout(statement, opts.layout);
        if (opts.finish) statement = opts.finish(statement, periods, slice.primaryTag);
        return { tag: slice.primaryTag, statement: statement };
      })
    );
  }
  const parts = await Promise.all(jobs);
  const kept: CashFlowSlice[] = [];
  for (let i = 0; i < parts.length; i++) {
    if (parts[i]) kept.push(parts[i] as CashFlowSlice);
  }
  return kept;
}
