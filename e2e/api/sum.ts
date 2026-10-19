/**
 * Combined = sum of singles.
 * - Additive fields: combined === Σ singles (counts, currency)
 * - Ratios: recompute from summed numerator/denominator; never average ratios
 * - Abs: apply Math.abs after summing signed parts (N1)
 */

export type SumOp = "sum" | "ratio" | "abs-sum";

export type FieldRule = {
  path: string;
  op: SumOp;
  /** Dotted path of the numerator (ratio only). */
  num?: string;
  /** Dotted path of the denominator (ratio only). */
  den?: string;
  /** Multiply the quotient (default 1; use 100 for percents). */
  scale?: number;
};

export type ArrayRule = {
  /** Dotted path to an array. Empty string means the body itself is the array. */
  path: string;
  groupBy: string;
  additive: string[];
};

export type EndpointContract = {
  path: string;
  query?: string;
  fields: FieldRule[];
  arrays?: ArrayRule[];
  /** Extra statuses treated as a pass for this endpoint (e.g. 400 pick-one). */
  allowStatuses?: number[];
};

export type FieldMismatch = {
  path: string;
  op: SumOp;
  expected: number;
  actual: number | null;
  parts: number[];
};

export type SumResult = {
  ok: boolean;
  mismatches: FieldMismatch[];
};

const MONEY_EPS = 0.02;
const RATIO_EPS = 0.05;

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

export function expectedForRule(combined: unknown, parts: unknown[], rule: FieldRule): number {
  if (rule.op === "sum") return sumNumbers(numbersAt(parts, rule.path));
  if (rule.op === "abs-sum") return Math.abs(sumNumbers(numbersAt(parts, rule.path)));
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

export function assertFields(combined: unknown, parts: unknown[], rules: FieldRule[]): FieldMismatch[] {
  const mismatches: FieldMismatch[] = [];
  const list = Array.isArray(rules) ? rules : [];
  for (let i = 0; i < list.length; i++) {
    const rule = list[i];
    const expected = expectedForRule(combined, parts, rule);
    const actual = asNumber(getPath(combined, rule.path));
    const partValues =
      rule.op === "ratio"
        ? numbersAt(parts, rule.num || rule.path)
        : numbersAt(parts, rule.path);
    if (actual == null || !closeEnough(actual, expected, rule.op)) {
      mismatches.push(mismatch(rule, expected, actual, partValues));
    }
  }
  return mismatches;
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

export function assertArrays(combined: unknown, parts: unknown[], rules: ArrayRule[] | undefined): FieldMismatch[] {
  const mismatches: FieldMismatch[] = [];
  const list = Array.isArray(rules) ? rules : [];
  for (let r = 0; r < list.length; r++) {
    const rule = list[r];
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
    const ids = Object.keys(combinedGroups);
    for (let i = 0; i < ids.length; i++) {
      const id = ids[i];
      const combinedRow = combinedGroups[id][0];
      const partRows = partGroups[id] || [];
      for (let a = 0; a < rule.additive.length; a++) {
        const field = rule.additive[a];
        const fieldPath = (rule.path ? rule.path + "." : "") + id + "." + field;
        const expected = sumNumbers(numbersAt(partRows, field));
        const actual = asNumber(combinedRow[field]);
        if (actual == null || !closeEnough(actual, expected, "sum")) {
          mismatches.push({
            path: fieldPath,
            op: "sum",
            expected: expected,
            actual: actual,
            parts: numbersAt(partRows, field),
          });
        }
      }
    }
  }
  return mismatches;
}

export function assertCombinedEqualsSum(
  combined: unknown,
  parts: unknown[],
  contract: EndpointContract
): SumResult {
  const mismatches = assertFields(combined, parts, contract.fields).concat(
    assertArrays(combined, parts, contract.arrays)
  );
  return { ok: mismatches.length === 0, mismatches: mismatches };
}

export function formatMismatches(endpoint: string, result: SumResult): string {
  if (result.ok) return endpoint + ": ok";
  const lines = [endpoint + ": combined !== sum of singles"];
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
