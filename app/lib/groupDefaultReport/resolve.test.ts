import test from "node:test";
import assert from "node:assert/strict";
import { resolveGroupDefaultHref, resolveStoredDefaults } from "./resolve";
import {
  resetGroupDefaultReportProbeForTests,
  setGroupDefaultReport,
  setGroupDefaultReportSqlForTests,
} from "./store";

const TENANT = "11111111-1111-4111-8111-111111111111";
const USER = "user-1";

type Row = { group_key: string; report_key: string; updated_at: string };

function memorySql() {
  const rows = new Map<string, Row>();
  function key(userId: string, tenantId: string, groupKey: string) {
    return userId + "|" + tenantId + "|" + groupKey;
  }
  const sql = function (strings: TemplateStringsArray, ...values: unknown[]) {
    const query = String.raw({ raw: strings });
    if (query.indexOf("LIMIT 0") >= 0) return Promise.resolve([]);
    if (query.indexOf("INSERT INTO public.user_group_default_report") >= 0) {
      const row = {
        group_key: String(values[2]),
        report_key: String(values[3]),
        updated_at: new Date().toISOString(),
      };
      rows.set(key(String(values[0]), String(values[1]), String(values[2])), row);
      return Promise.resolve([row]);
    }
    if (query.indexOf("DELETE FROM public.user_group_default_report") >= 0) {
      rows.delete(key(String(values[1]), String(values[0]), String(values[2])));
      return Promise.resolve([]);
    }
    if (query.indexOf("SELECT group_key, report_key") >= 0) {
      const tenantId = String(values[0]);
      const userId = String(values[1]);
      const groupKey = values[2] != null ? String(values[2]) : "";
      const out: Row[] = [];
      rows.forEach(function (row, k) {
        if (k.indexOf(userId + "|" + tenantId + "|") !== 0) return;
        if (groupKey && row.group_key !== groupKey) return;
        out.push(row);
      });
      return Promise.resolve(out);
    }
    return Promise.resolve([]);
  };
  return { sql: sql as any, rows: rows };
}

test.afterEach(function () {
  setGroupDefaultReportSqlForTests(null);
  resetGroupDefaultReportProbeForTests();
});

test("resolveGroupDefaultHref falls back and clears a stale stored report", async function () {
  const mem = memorySql();
  setGroupDefaultReportSqlForTests(mem.sql);
  await setGroupDefaultReport({
    tenantId: TENANT,
    userId: USER,
    groupKey: "invoice-dash",
    reportKey: "gone",
  });
  const decided = await resolveGroupDefaultHref(
    { tenantId: TENANT, userId: USER, isMaster: true },
    "invoice-dash"
  );
  assert.equal(decided.href, "/invoice-dash/overview");
  assert.equal(decided.stale, true);
  assert.equal(mem.rows.size, 0);
});

test("resolveStoredDefaults drops disallowed groups without changing allowed ones", function () {
  const rows = [
    { groupKey: "invoice-dash", reportKey: "margin", updatedAt: "2026-09-26T00:00:00.000Z" },
    { groupKey: "gl-dash", reportKey: "overview", updatedAt: "2026-09-26T00:00:00.000Z" },
  ];
  const resolved = resolveStoredDefaults(
    { tenantId: TENANT, userId: USER, allowedTabs: ["invoice-dash"] },
    rows
  );
  assert.equal(resolved.length, 1);
  assert.equal(resolved[0].groupKey, "invoice-dash");
  assert.equal(resolved[0].href, "/invoice-dash/margin");
});
