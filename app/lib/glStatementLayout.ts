/**
 * Customer-saved statement layout definitions (P&L, Balance Sheet, Cash Flow).
 * Row order, sections, and show/hide live here. Account→line mapping stays
 * on StatementMapping. Do not invent Neon GL columns.
 */

import type { CashFlowStatement, CfSection } from "./glCashFlow";
import {
  defaultBsLayout,
  defaultPlLayout,
  type StatementKind,
  type StatementLayout,
  type StatementLayoutLine,
  type StatementLayoutSection,
  type StatementLineKind,
  type StatementMapping,
} from "./glStatement";

export type StatementLayoutKind = "pl" | "bs" | "cf";

export type StatementLayoutDefinition = StatementLayout & {
  kind: StatementLayoutKind;
};

const LINE_KINDS: Record<StatementLineKind, boolean> = {
  header: true,
  line: true,
  subtotal: true,
  total: true,
  spacer: true,
};

export function parseStatementLayoutKind(value: unknown): StatementLayoutKind {
  const t = String(value || "")
    .trim()
    .toLowerCase();
  if (t === "bs" || t === "balance" || t === "balance-sheet" || t === "balance sheet") return "bs";
  if (t === "cf" || t === "cash" || t === "cash-flow" || t === "cash flow" || t === "cashflow") return "cf";
  return "pl";
}

export function statementKindFromLayout(kind: StatementLayoutKind): StatementKind | null {
  if (kind === "cf") return null;
  return kind;
}

export function defaultCfLayout(): StatementLayoutDefinition {
  function line(
    id: string,
    label: string,
    sectionId: string,
    kind: StatementLineKind = "line"
  ): StatementLayoutLine {
    return { id: id, label: label, kind: kind, sectionId: sectionId, indent: kind === "header" ? 0 : 1 };
  }
  return {
    kind: "cf",
    name: "Ask Mike Cash Flow",
    sections: [
      { id: "operating", label: "Cash from operations" },
      { id: "investing", label: "Cash from investing" },
      { id: "financing", label: "Cash from financing" },
      { id: "other", label: "Unexplained residual" },
    ],
    lines: [
      line("operating-h", "Cash from operations", "operating", "header"),
      line("ni", "Net income", "operating"),
      line("dep", "Depreciation & amortization add-back", "operating"),
      line("ar", "Accounts receivable", "operating"),
      line("inv", "Inventory", "operating"),
      line("ppd", "Prepaid expenses", "operating"),
      line("oca", "Other current assets", "operating"),
      line("op_asset_other", "Other operating assets", "operating"),
      line("ap", "Accounts payable", "operating"),
      line("ccp", "Credit cards", "operating"),
      line("custdep", "Customer deposits", "operating"),
      line("prliab", "Payroll liabilities", "operating"),
      line("rentpay", "Rent payable", "operating"),
      line("accrexp", "Accrued expenses", "operating"),
      line("taxpay", "Taxes payable", "operating"),
      line("op_liab_other", "Other operating liabilities", "operating"),
      line("investing-h", "Cash from investing", "investing", "header"),
      line("ppe", "Property & equipment", "investing"),
      line("mkt", "Investments", "investing"),
      line("othast", "Other assets", "investing"),
      line("invest_other", "Other investing", "investing"),
      line("financing-h", "Cash from financing", "financing", "header"),
      line("np", "Notes & debt", "financing"),
      line("distrib", "Owner distributions / dividends", "financing"),
      line("owndrw", "Owner draws", "financing"),
      line("opbaleq", "Opening / contributed equity", "financing"),
      line("stdebt", "Short-term debt", "financing"),
      line("capital", "Capital contributions", "financing"),
      line("finance_other", "Other financing", "financing"),
      line("other-h", "Unexplained residual", "other", "header"),
      line("plug", "Unexplained residual", "other"),
    ],
  };
}

export function defaultLayoutForKind(kind: StatementLayoutKind): StatementLayoutDefinition {
  if (kind === "cf") return defaultCfLayout();
  const base = kind === "bs" ? defaultBsLayout() : defaultPlLayout();
  return {
    kind: kind,
    name: base.name,
    sections: base.sections.slice(),
    lines: base.lines.map(function (row) {
      return Object.assign({}, row);
    }),
  };
}

export function statementLayoutTitle(kind: StatementLayoutKind) {
  if (kind === "bs") return "Balance Sheet";
  if (kind === "cf") return "Cash Flow";
  return "Profit & Loss";
}

export function statementLayoutHref(kind: StatementLayoutKind) {
  if (kind === "bs") return "/gl-dash/statements/bs";
  if (kind === "cf") return "/gl-dash/cash-flow";
  return "/gl-dash/statements/pl";
}

function cloneLine(row: StatementLayoutLine): StatementLayoutLine {
  return {
    id: row.id,
    label: row.label,
    kind: LINE_KINDS[row.kind] ? row.kind : "line",
    sectionId: row.sectionId,
    indent: typeof row.indent === "number" ? row.indent : row.kind === "header" ? 0 : 1,
    groupCodes: row.groupCodes ? row.groupCodes.slice() : undefined,
    sumIds: row.sumIds ? row.sumIds.slice() : undefined,
    sign: row.sign,
    hidden: row.hidden === true,
  };
}

/**
 * Overlay a saved definition onto the default catalog so sumIds / groupCodes
 * stay intact. Unknown ids are dropped. Missing catalog lines are appended.
 */
export function normalizeLayoutDefinition(kind: StatementLayoutKind, raw: unknown): StatementLayoutDefinition {
  const base = defaultLayoutForKind(kind);
  const incoming = raw && typeof raw === "object" ? (raw as Partial<StatementLayoutDefinition>) : {};

  const sectionById: Record<string, StatementLayoutSection> = {};
  for (let i = 0; i < base.sections.length; i++) {
    sectionById[base.sections[i].id] = { id: base.sections[i].id, label: base.sections[i].label };
  }
  if (Array.isArray(incoming.sections)) {
    for (let i = 0; i < incoming.sections.length; i++) {
      const row = incoming.sections[i];
      if (!row || !row.id || !sectionById[row.id]) continue;
      const label = String(row.label || "").trim();
      if (label) sectionById[row.id] = { id: row.id, label: label };
    }
  }
  const seenSec: Record<string, boolean> = {};
  const sections: StatementLayoutSection[] = [];
  if (Array.isArray(incoming.sections)) {
    for (let i = 0; i < incoming.sections.length; i++) {
      const row = incoming.sections[i];
      if (!row || !row.id || !sectionById[row.id] || seenSec[row.id]) continue;
      sections.push(sectionById[row.id]);
      seenSec[row.id] = true;
    }
  }
  for (let i = 0; i < base.sections.length; i++) {
    if (!seenSec[base.sections[i].id]) sections.push(sectionById[base.sections[i].id]);
  }

  const lineById: Record<string, StatementLayoutLine> = {};
  for (let i = 0; i < base.lines.length; i++) {
    lineById[base.lines[i].id] = cloneLine(base.lines[i]);
  }
  if (Array.isArray(incoming.lines)) {
    for (let i = 0; i < incoming.lines.length; i++) {
      const row = incoming.lines[i];
      if (!row || !row.id || !lineById[row.id]) continue;
      const cur = lineById[row.id];
      const label = String(row.label || "").trim();
      const sectionId = String(row.sectionId || "").trim();
      lineById[row.id] = cloneLine({
        id: cur.id,
        label: label || cur.label,
        kind: cur.kind,
        sectionId: sectionById[sectionId] ? sectionId : cur.sectionId,
        indent: cur.indent,
        groupCodes: cur.groupCodes,
        sumIds: cur.sumIds,
        sign: cur.sign,
        hidden: row.hidden === true,
      });
    }
  }
  const seenLine: Record<string, boolean> = {};
  const lines: StatementLayoutLine[] = [];
  if (Array.isArray(incoming.lines)) {
    for (let i = 0; i < incoming.lines.length; i++) {
      const row = incoming.lines[i];
      if (!row || !row.id || !lineById[row.id] || seenLine[row.id]) continue;
      lines.push(lineById[row.id]);
      seenLine[row.id] = true;
    }
  }
  for (let i = 0; i < base.lines.length; i++) {
    if (!seenLine[base.lines[i].id]) lines.push(lineById[base.lines[i].id]);
  }

  const name = String(incoming.name || "").trim() || base.name;
  return { kind: kind, name: name, sections: sections, lines: lines };
}

export function layoutDefinitionFromMapping(mapping: unknown, kind: StatementLayoutKind): StatementLayoutDefinition {
  const row = mapping && typeof mapping === "object" ? (mapping as { definition?: unknown }) : {};
  return normalizeLayoutDefinition(kind, row.definition);
}

export function mappingWithDefinition(mapping: StatementMapping, definition: StatementLayoutDefinition) {
  return {
    groups: mapping.groups && typeof mapping.groups === "object" ? mapping.groups : {},
    accounts: mapping.accounts && typeof mapping.accounts === "object" ? mapping.accounts : {},
    definition: {
      kind: definition.kind,
      name: definition.name,
      sections: definition.sections,
      lines: definition.lines,
    },
  };
}

export function moveLayoutLine(layout: StatementLayoutDefinition, lineId: string, dir: -1 | 1): StatementLayoutDefinition {
  const next = normalizeLayoutDefinition(layout.kind, layout);
  const idx = next.lines.findIndex(function (row) {
    return row.id === lineId;
  });
  if (idx < 0) return next;
  const sectionId = next.lines[idx].sectionId;
  let dest = -1;
  if (dir < 0) {
    for (let i = idx - 1; i >= 0; i--) {
      if (next.lines[i].sectionId === sectionId) {
        dest = i;
        break;
      }
    }
  } else {
    for (let i = idx + 1; i < next.lines.length; i++) {
      if (next.lines[i].sectionId === sectionId) {
        dest = i;
        break;
      }
    }
  }
  if (dest < 0) return next;
  const swap = next.lines[idx];
  next.lines[idx] = next.lines[dest];
  next.lines[dest] = swap;
  return next;
}

export function moveLayoutSection(layout: StatementLayoutDefinition, sectionId: string, dir: -1 | 1): StatementLayoutDefinition {
  const next = normalizeLayoutDefinition(layout.kind, layout);
  const idx = next.sections.findIndex(function (row) {
    return row.id === sectionId;
  });
  const dest = idx + dir;
  if (idx < 0 || dest < 0 || dest >= next.sections.length) return next;
  const swap = next.sections[idx];
  next.sections[idx] = next.sections[dest];
  next.sections[dest] = swap;
  const order: Record<string, number> = {};
  for (let i = 0; i < next.sections.length; i++) order[next.sections[i].id] = i;
  next.lines.sort(function (a, b) {
    const sa = order[a.sectionId] != null ? order[a.sectionId] : 99;
    const sb = order[b.sectionId] != null ? order[b.sectionId] : 99;
    if (sa !== sb) return sa - sb;
    return 0;
  });
  return next;
}

export function setLineHidden(layout: StatementLayoutDefinition, lineId: string, hidden: boolean): StatementLayoutDefinition {
  const next = normalizeLayoutDefinition(layout.kind, layout);
  for (let i = 0; i < next.lines.length; i++) {
    if (next.lines[i].id === lineId) next.lines[i].hidden = hidden === true;
  }
  return next;
}

export function setLineSection(layout: StatementLayoutDefinition, lineId: string, sectionId: string): StatementLayoutDefinition {
  const next = normalizeLayoutDefinition(layout.kind, layout);
  const ok = next.sections.some(function (row) {
    return row.id === sectionId;
  });
  if (!ok) return next;
  const idx = next.lines.findIndex(function (row) {
    return row.id === lineId && row.kind === "line";
  });
  if (idx < 0) return next;
  next.lines[idx].sectionId = sectionId;
  const moved = next.lines.splice(idx, 1)[0];
  let insertAt = next.lines.length;
  for (let i = next.lines.length - 1; i >= 0; i--) {
    if (next.lines[i].sectionId === sectionId) {
      insertAt = i + 1;
      break;
    }
  }
  next.lines.splice(insertAt, 0, moved);
  return next;
}

export function setLineLabel(layout: StatementLayoutDefinition, lineId: string, label: string): StatementLayoutDefinition {
  const next = normalizeLayoutDefinition(layout.kind, layout);
  const name = String(label || "").trim();
  if (!name) return next;
  for (let i = 0; i < next.lines.length; i++) {
    if (next.lines[i].id === lineId) next.lines[i].label = name;
  }
  return next;
}

export function setSectionLabel(layout: StatementLayoutDefinition, sectionId: string, label: string): StatementLayoutDefinition {
  const next = normalizeLayoutDefinition(layout.kind, layout);
  const name = String(label || "").trim();
  if (!name) return next;
  for (let i = 0; i < next.sections.length; i++) {
    if (next.sections[i].id === sectionId) next.sections[i].label = name;
  }
  for (let i = 0; i < next.lines.length; i++) {
    if (next.lines[i].sectionId === sectionId && next.lines[i].kind === "header") {
      next.lines[i].label = name;
    }
  }
  return next;
}

export function visibleLayoutLines(layout: StatementLayoutDefinition) {
  return layout.lines.filter(function (row) {
    return row.hidden !== true;
  });
}

export function applyCashFlowLayout(statement: CashFlowStatement, layout: StatementLayoutDefinition): CashFlowStatement {
  const hidden: Record<string, boolean> = {};
  const lineOrder: Record<string, number> = {};
  const sectionOrder: Record<string, number> = {};
  const lineLabel: Record<string, string> = {};
  const sectionLabel: Record<string, string> = {};
  for (let i = 0; i < layout.sections.length; i++) {
    sectionOrder[layout.sections[i].id] = i;
    sectionLabel[layout.sections[i].id] = layout.sections[i].label;
  }
  for (let i = 0; i < layout.lines.length; i++) {
    lineOrder[layout.lines[i].id] = i;
    if (layout.lines[i].hidden) hidden[layout.lines[i].id] = true;
    lineLabel[layout.lines[i].id] = layout.lines[i].label;
  }

  const sections: CfSection[] = statement.sections
    .slice()
    .sort(function (a, b) {
      const ia = sectionOrder[a.id] != null ? sectionOrder[a.id] : 99;
      const ib = sectionOrder[b.id] != null ? sectionOrder[b.id] : 99;
      return ia - ib;
    })
    .map(function (section) {
      const lines = section.lines
        .filter(function (row) {
          return !hidden[row.id];
        })
        .slice()
        .sort(function (a, b) {
          const ia = lineOrder[a.id] != null ? lineOrder[a.id] : 999;
          const ib = lineOrder[b.id] != null ? lineOrder[b.id] : 999;
          return ia - ib;
        })
        .map(function (row) {
          return lineLabel[row.id] ? Object.assign({}, row, { label: lineLabel[row.id] }) : row;
        });
      return Object.assign({}, section, {
        title: sectionLabel[section.id] || section.title,
        lines: lines,
      });
    });

  const comparisons = statement.comparisons
    ? Object.assign({}, statement.comparisons, {
        lines: (statement.comparisons.lines || [])
          .filter(function (row) {
            return !hidden[row.id];
          })
          .map(function (row) {
            return lineLabel[row.id] ? Object.assign({}, row, { label: lineLabel[row.id] }) : row;
          }),
      })
    : statement.comparisons;

  return Object.assign({}, statement, { sections: sections, comparisons: comparisons });
}
