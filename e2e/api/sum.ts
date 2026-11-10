/**
 * Combined = sum of singles.
 * - Additive fields: combined === Σ singles (counts, currency)
 * - Ratios: recompute from summed numerator/denominator; never average ratios
 * - Abs: apply Math.abs after summing signed parts (N1)
 * - abs-per-tenant: if signed per-tenant values are exposed, compare
 *   abs(Σ signed); otherwise skip the sum (do not false-fail presented abs)
 */

export type SumOp = "sum" | "ratio" | "abs-sum" | "abs-per-tenant";

export type FieldRule = {
  path: string;
  op: SumOp;
  /** Dotted path of the numerator (ratio only). */
  num?: string;
  /** Dotted path of the denominator (ratio only). */
  den?: string;
  /** Multiply the quotient (default 1; use 100 for percents). */
  scale?: number;
  /** Sibling/row field holding signed values for abs-per-tenant. */
  signedPath?: string;
  skipSum?: boolean;
  skipReason?: string;
};

export type ArrayRule = {
  /** Dotted path to an array. Empty string means the body itself is the array. */
  path: string;
  groupBy: string;
  additive: string[];
  op?: SumOp;
  signedField?: string;
  skipSum?: boolean;
  skipReason?: string;
};

export type EndpointContract = {
  path: string;
  query?: string;
  fields: FieldRule[];
  arrays?: ArrayRule[];
  /** Extra statuses treated as a pass for this endpoint (e.g. 400 pick-one). */
  allowStatuses?: number[];
  /** Combined cash-flow begin/end must not be $0 when singles are non-zero. */
  cashFlowZeroGuard?: boolean;
};

export type FieldMismatch = {
  path: string;
  op: SumOp;
  expected: number;
  actual: number | null;
  parts: number[];
};

export type FieldSkip = {
  path: string;
  op: SumOp;
  comment: string;
};

export type SumResult = {
  ok: boolean;
  mismatches: FieldMismatch[];
  skips: FieldSkip[];
};

const MONEY_EPS = 0.02;
const RATIO_EPS = 0.05;

export const ABS_PER_TENANT_SKIP = "abs-per-tenant, skip sum";
export const NOT_SUMMABLE_TOP12 = "top-12 vendor sum, not summable across tenants";

export function getPath(value: unknown, path: string): unknown {
  if (!path) return value;
  const parts = path.split(".");
  let cur: unknown = value;
  for (let i = 0; i < parts.length; i++) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[parts[i]];
  }
  return cur;
}

export function asNumber(value: unknown): number | null {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n)) return null;
  return n;
}

export function numbersAt(parts: unknown[], path: string): number[] {
  const out: number[] = [];
  for (let i = 0; i < parts.length; i++) {
    const n = asNumber(getPath(parts[i], path));
    out.push(n == null ? 0 : n);
  }
  return out;
}

export function sumNumbers(values: number[]): number {
  let total = 0;
  for (let i = 0; i < values.length; i++) total += values[i];
  return total;
}

function rowHasSigned(row: Record<string, unknown>, signedField?: string): boolean {
  if (signedField && row[signedField] != null) return true;
  if (row.signed != null) return true;
  if (row.signedValue != null) return true;
  return false;
}

function signedNumber(row: Record<string, unknown>, field: string, signedField?: string): number {
  if (signedField && row[signedField] != null) {
    const n = asNumber(row[signedField]);
    return n == null ? 0 : n;
  }
  if (row.signed != null) {
    const n = asNumber(row.signed);
    return n == null ? 0 : n;
  }
  if (row.signedValue != null) {
    const n = asNumber(row.signedValue);
    return n == null ? 0 : n;
  }
  const n = asNumber(row[field]);
  return n == null ? 0 : n;
}

export function partsExposeSigned(
  parts: unknown[],
  arrayPath: string,
  signedField?: string
): boolean {
  for (let p = 0; p < parts.length; p++) {
    const rows = asRecords(arrayPath ? getPath(parts[p], arrayPath) : parts[p]);
    for (let r = 0; r < rows.length; r++) {
      if (rowHasSigned(rows[r], signedField)) return true;
    }
  }
  return false;
}

export function expectedForRule(combined: unknown, parts: unknown[], rule: FieldRule): number {
  if (rule.op === "sum") return sumNumbers(numbersAt(parts, rule.path));
  if (rule.op === "abs-sum") return Math.abs(sumNumbers(numbersAt(parts, rule.path)));
  if (rule.op === "abs-per-tenant") {
    const signedPath = rule.signedPath || rule.path;
    return Math.abs(sumNumbers(numbersAt(parts, signedPath)));
  }
  const numPath = rule.num || "";
  const denPath = rule.den || "";
  const num = sumNumbers(numbersAt(parts, numPath));
  const den = sumNumbers(numbersAt(parts, denPath));
  const scale = rule.scale == null ? 1 : rule.scale;
  if (!den) return 0;
  return (num / den) * scale;
}

export function closeEnough(actual: number, expected: number, op: SumOp): boolean {
  const eps = op === "ratio" ? RATIO_EPS : MONEY_EPS;
  if (Math.abs(actual - expected) <= eps) return true;
  const mag = Math.max(Math.abs(actual), Math.abs(expected), 1);
  return Math.abs(actual - expected) / mag <= 0.001;
}

function mismatch(rule: FieldRule, expected: number, actual: number | null, parts: number[]): FieldMismatch {
  return {
    path: rule.path,
    op: rule.op,
    expected: expected,
    actual: actual,
    parts: parts,
  };
}

export function assertFields(
  combined: unknown,
  parts: unknown[],
  rules: FieldRule[]
): { mismatches: FieldMismatch[]; skips: FieldSkip[] } {
  const mismatches: FieldMismatch[] = [];
  const skips: FieldSkip[] = [];
  const list = Array.isArray(rules) ? rules : [];
  for (let i = 0; i < list.length; i++) {
    const rule = list[i];
    if (rule.op === "abs-per-tenant" && (rule.skipSum || !rule.signedPath)) {
      const signedPath = rule.signedPath;
      const expose = signedPath
        ? numbersAt(parts, signedPath).some(function (n, idx) {
            return getPath(parts[idx], signedPath) != null;
          })
        : false;
      if (!expose) {
        skips.push({
          path: rule.path,
          op: "abs-per-tenant",
          comment: rule.skipReason || ABS_PER_TENANT_SKIP,
        });
        continue;
      }
    }
    if (rule.skipSum) {
      skips.push({
        path: rule.path,
        op: rule.op,
        comment: rule.skipReason || ABS_PER_TENANT_SKIP,
      });
      continue;
    }
    const expected = expectedForRule(combined, parts, rule);
    const actual = asNumber(getPath(combined, rule.path));
    const partValues =
      rule.op === "ratio"
        ? numbersAt(parts, rule.num || rule.path)
        : numbersAt(parts, rule.signedPath || rule.path);
    if (actual == null || !closeEnough(actual, expected, rule.op)) {
      mismatches.push(mismatch(rule, expected, actual, partValues));
    }
  }
  return { mismatches: mismatches, skips: skips };
}

function asRecords(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  const out: Record<string, unknown>[] = [];
  for (let i = 0; i < value.length; i++) {
    if (value[i] && typeof value[i] === "object") out.push(value[i] as Record<string, unknown>);
  }
  return out;
}

function groupByKey(rows: Record<string, unknown>[], key: string): Record<string, Record<string, unknown>[]> {
  const out: Record<string, Record<string, unknown>[]> = {};
  for (let i = 0; i < rows.length; i++) {
    const id = String(rows[i][key] == null ? "" : rows[i][key]);
    if (!out[id]) out[id] = [];
    out[id].push(rows[i]);
  }
  return out;
}

function unionKeys(a: Record<string, unknown>, b: Record<string, unknown>): string[] {
  const seen: Record<string, boolean> = {};
  const out: string[] = [];
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  for (let i = 0; i < keysA.length; i++) {
    if (seen[keysA[i]]) continue;
    seen[keysA[i]] = true;
    out.push(keysA[i]);
  }
  for (let i = 0; i < keysB.length; i++) {
    if (seen[keysB[i]]) continue;
    seen[keysB[i]] = true;
    out.push(keysB[i]);
  }
  return out;
}

export function assertArrays(
  combined: unknown,
  parts: unknown[],
  rules: ArrayRule[] | undefined
): { mismatches: FieldMismatch[]; skips: FieldSkip[] } {
  const mismatches: FieldMismatch[] = [];
  const skips: FieldSkip[] = [];
  const list = Array.isArray(rules) ? rules : [];
  for (let r = 0; r < list.length; r++) {
    const rule = list[r];
    const op: SumOp = rule.op || "sum";
    if (op === "abs-per-tenant" && (rule.skipSum || !partsExposeSigned(parts, rule.path, rule.signedField))) {
      skips.push({
        path: rule.path || rule.groupBy,
        op: "abs-per-tenant",
        comment: rule.skipReason || ABS_PER_TENANT_SKIP,
      });
      continue;
    }
    if (rule.skipSum) {
      skips.push({
        path: rule.path || rule.groupBy,
        op: op,
        comment: rule.skipReason || ABS_PER_TENANT_SKIP,
      });
      continue;
    }
    const combinedRows = asRecords(rule.path ? getPath(combined, rule.path) : combined);
    const combinedGroups = groupByKey(combinedRows, rule.groupBy);
    const partGroups: Record<string, Record<string, unknown>[]> = {};
    for (let p = 0; p < parts.length; p++) {
      const rows = asRecords(rule.path ? getPath(parts[p], rule.path) : parts[p]);
      const grouped = groupByKey(rows, rule.groupBy);
      const keys = Object.keys(grouped);
      for (let k = 0; k < keys.length; k++) {
        const id = keys[k];
        if (!partGroups[id]) partGroups[id] = [];
        partGroups[id].push.apply(partGroups[id], grouped[id]);
      }
    }
    const ids = unionKeys(combinedGroups, partGroups);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const combinedRow = combinedGroups[id] && combinedGroups[id][0];
      const partRows = partGroups[id] || [];
      for (let a = 0; a < rule.additive.length; a++) {
        const field = rule.additive[a];
        const fieldPath = (rule.path ? rule.path + "." : "") + id + "." + field;
        let expected = 0;
        const partValues: number[] = [];
        if (op === "abs-per-tenant") {
          for (let pr = 0; pr < partRows.length; pr++) {
            const n = signedNumber(partRows[pr], field, rule.signedField);
            partValues.push(n);
            expected += n;
          }
          expected = Math.abs(expected);
        } else {
          expected = sumNumbers(numbersAt(partRows, field));
          for (let pr = 0; pr < partRows.length; pr++) {
            partValues.push(asNumber(partRows[pr][field]) || 0);
          }
        }
        const actual = combinedRow ? asNumber(combinedRow[field]) : null;
        if (actual == null || !closeEnough(actual, expected, op === "abs-per-tenant" ? "abs-sum" : "sum")) {
          mismatches.push({
            path: fieldPath,
            op: op,
            expected: expected,
            actual: actual,
            parts: partValues,
          });
        }
      }
    }
  }
  return { mismatches: mismatches, skips: skips };
}

export function assertCashFlowBeginEnd(combined: unknown, parts: unknown[]): FieldMismatch[] {
  const cBegin = asNumber(getPath(combined, "beginCash"));
  const cEnd = asNumber(getPath(combined, "endCash"));
  const beginParts = numbersAt(parts, "beginCash");
  const endParts = numbersAt(parts, "endCash");
  const combinedZero = (cBegin == null || cBegin === 0) && (cEnd == null || cEnd === 0);
  if (!combinedZero) return [];
  let singleHasCash = false;
  for (let i = 0; i < beginParts.length; i++) {
    if (beginParts[i] !== 0 || endParts[i] !== 0) singleHasCash = true;
  }
  if (!singleHasCash) return [];
  return [
    {
      path: "beginCash/endCash",
      op: "sum",
      expected: sumNumbers(beginParts),
      actual: 0,
      parts: beginParts.concat(endParts),
    },
  ];
}

export function assertCombinedEqualsSum(
  combined: unknown,
  parts: unknown[],
  contract: EndpointContract
): SumResult {
  const fields = assertFields(combined, parts, contract.fields);
  const arrays = assertArrays(combined, parts, contract.arrays);
  let mismatches = fields.mismatches.concat(arrays.mismatches);
  if (contract.cashFlowZeroGuard) {
    mismatches = mismatches.concat(assertCashFlowBeginEnd(combined, parts));
  }
  return {
    ok: mismatches.length === 0,
    mismatches: mismatches,
    skips: fields.skips.concat(arrays.skips),
  };
}

export function formatMismatches(endpoint: string, result: SumResult): string {
  if (result.ok && !result.skips.length) return endpoint + ": ok";
  const lines = [endpoint + (result.ok ? ": ok" : ": combined !== sum of singles")];
  for (let i = 0; i < result.skips.length; i++) {
    const s = result.skips[i];
    lines.push("  skip " + s.path + " (" + s.op + ") " + s.comment);
  }
  for (let i = 0; i < result.mismatches.length; i++) {
    const m = result.mismatches[i];
    lines.push(
      "  " +
        m.path +
        " (" +
        m.op +
        ") expected " +
        m.expected +
        " actual " +
        m.actual +
        " parts=[" +
        m.parts.join(", ") +
        "]"
    );
  }
  return lines.join("\n");
}
