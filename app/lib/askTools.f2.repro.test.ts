import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { parseYearMonth } from "./parseYearMonth";
import { buildTenantScope } from "./tenant-scope";

type Call = { text: string; values: unknown[] };
const calls: Call[] = [];
function rec(s: any, values: unknown[]) {
  const parts = typeof s === "string" ? [s] : Array.from(s as string[]);
  calls.push({ text: parts.join("$?"), values });
}
const SCHEMA_ROWS: any[] = [];
for (const c of ["tenant_id","po_num","po_date","vendor_num","vname","buyer","branch","whse","status","open_amt","total_amt","req_date","est_del","loaded_at"]) SCHEMA_ROWS.push({ table_name: "nte_po_h", column_name: c });
for (const c of ["tenant_id","po_num","PROD","PROD.DESC","QTY.ORD","QTY.RCV","QTY.OPEN","PRICE","LINE.EXT","WHSE","COMPLETE","LINE#"]) SCHEMA_ROWS.push({ table_name: "nte_po_d", column_name: c });
for (const c of ["tenant_id","po_num","rcvng_num","rec_date","PROD","QTY.RCV","EXT.AMT","UNIT.COST","vname","vendor_num","branch","whse","ap_invoice","loaded_at"]) SCHEMA_ROWS.push({ table_name: "nte_po_receipts", column_name: c });
function createSql() {
  const sql: any = function (s: any, ...values: unknown[]) {
    if (typeof s === "string") rec(s, Array.isArray(values[0]) ? (values[0] as unknown[]) : values);
    else rec(s, values);
    const t = typeof s === "string" ? s : Array.from(s as string[]).join("");
    if (/information_schema\.columns/.test(t)) return Promise.resolve(SCHEMA_ROWS);
    return Promise.resolve([]);
  };
  sql.query = (t: string, p?: unknown[]) => { rec(t, p || []); return Promise.resolve([]); };
  sql.unsafe = (t: string) => t;
  sql.transaction = async (qs: Promise<unknown>[]) => Promise.all(qs);
  return sql;
}
mock.module(new URL("./db.ts", import.meta.url).href, { namedExports: { getSql: createSql, parseYearMonth } });
mock.module(new URL("./demo/session.ts", import.meta.url).href, {
  namedExports: { sessionDemoEnabled: async () => false, demoJson: (x: any) => x, isDemoSession: async () => false },
});
let runAskTool: any;
before(async () => { ({ runAskTool } = await import("./askTools")); });
afterEach(() => { calls.length = 0; });

const BF = { id: "a", tag: "bf", name: "BF" }, CPG = { id: "b", tag: "cpg", name: "CPG" }, YB = { id: "c", tag: "yb", name: "YB" };
function ctx(companyTag: string | null, tenantScope: any) {
  return { request: new Request("http://local.test/api/ask"), companyTag, tenantScope, year: "2026", month: "all", salesman: "all", branch: "all",
    allowedTabs: null, hasGlAccess: true, isMaster: false, salesmanScope: null };
}
const TOOLS: [string, Record<string, unknown>][] = [
  ["get_salesman_360", { salesman: "07" }],
  ["get_product_line_360", { productLine: "BX" }],
  ["get_customer_360", { customer: "C100" }],
  ["get_vendor_360", { vendor: "V100" }],
  ["get_vendor_360", {}],
  ["get_customer_360", {}],
  ["get_salesman_360", {}],
  ["get_product_line_360", {}],
  ["get_returns_overview", {}],
  ["get_inventory_overview", {}],
  ["get_inventory_shorts", {}],
  ["get_inventory_gmroi", {}],
  ["get_operations_overview", {}],
  ["get_ops_backorders", {}],
  ["get_purchasing_overview", {}],
  ["get_purchasing_late_inbound", {}],
  ["get_predictions", { kind: "sales" }],
  ["get_predictions", { kind: "cash" }],
  ["get_predictions", { kind: "purchasing" }],
];
const NTE0 = /\bpublic\.nte_|\bnte_[a-z_]+\b/i;
const NTE = { test: (t: string) => NTE0.test(t) && !/information_schema/.test(t) };
function analyse(label: string) {
  const nte = calls.filter((c) => NTE.test(c.text));
  const unscoped = nte.filter((c) => /IS NULL OR[\s\S]{0,60}tenant_id/i.test(c.text) || !/tenant_id/i.test(c.text));
  const bound = new Set<string>();
  for (const c of nte) for (const v of c.values) {
    if (Array.isArray(v)) v.forEach((x) => {
      if (typeof x === "string" && /^(bf|cpg|yb|__tenant_mismatch__)$/i.test(x)) bound.add(x);
    });
    else if (typeof v === "string" && /^(bf|cpg|yb|__tenant_mismatch__)$/i.test(v)) bound.add(v);
  }
  const inlineYb = nte.some((c) => /'yb'/i.test(c.text));
  const nullTagParam = nte.some((c) => /\$\?::text IS NULL OR[\s\S]{0,40}tenant_id/i.test(c.text));
  console.log(`[${label}] sql=${calls.length} nte=${nte.length} unscoped=${unscoped.length} nullTagPredicate=${nullTagParam} tags=${JSON.stringify(Array.from(bound).sort())} inlineYb=${inlineYb}`);
  if (process.env.Z454_DUMP && label.startsWith(process.env.Z454_DUMP)) for (const c of calls) console.log("   SQL: " + c.text.replace(/\s+/g, " ").slice(0, 400) + " PARAMS=" + JSON.stringify(c.values).slice(0, 200));
  for (const u of unscoped.slice(0, 3)) console.log("   UNSCOPED: " + u.text.replace(/\s+/g, " ").slice(0, 220));
  return { nte, unscoped, bound, inlineYb };
}
for (const [name, args] of TOOLS) {
  const id = name + (args.kind ? ":" + args.kind : "") + (Object.keys(args).length ? "" : "(list)");
  test(`${id} combined bf+cpg never reads yb / all`, async () => {
    const r = await runAskTool(name, ctx(null, buildTenantScope({ tenants: [BF, CPG], mode: "combined" })), args);
    const a = analyse(id + " combined ok=" + r.ok + (r.ok ? "" : " err=" + r.error));
    assert.ok(a.nte.length > 0, "tool ran tenant SQL");
    assert.equal(a.unscoped.length, 0, "unscoped tenant SQL");
    assert.ok(!a.bound.has("yb") && !a.inlineYb, "yb bound");
    assert.ok(a.bound.has("bf") && a.bound.has("cpg"), "bf,cpg bound");
  });
  test(`${id} single yb as main`, async () => {
    const r = await runAskTool(name, ctx("yb", buildTenantScope({ tenants: [YB], mode: "single" })), args);
    const a = analyse(id + " single ok=" + r.ok);
    assert.equal(a.unscoped.length, 0);
    assert.deepEqual(Array.from(a.bound).filter((x) => x !== "yb"), []);
  });
  test(`${id} empty scope denies before SQL`, async () => {
    const r1 = await runAskTool(name, ctx(null, { mode: "combined", tenantTags: [], tenantIds: [], tenants: [] }), args);
    const r2 = await runAskTool(name, ctx("all", { mode: "combined", tenantTags: ["", " "], tenantIds: [], tenants: [] }), args);
    const a = analyse(id + " empty ok=" + r1.ok + "/" + r2.ok + " err=" + (r1.error || ""));
    assert.equal(r1.ok, false); assert.equal(r2.ok, false);
    assert.equal(a.nte.length, 0, "no tenant SQL on empty scope");
  });
}
