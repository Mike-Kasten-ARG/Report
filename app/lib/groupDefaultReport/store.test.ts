import test from "node:test";
import assert from "node:assert/strict";
import {
  clearGroupDefaultReport,
  getGroupDefaultReport,
  listGroupDefaultReports,
  probeGroupDefaultReportSchema,
  resetGroupDefaultReportProbeForTests,
  setGroupDefaultReport,
  setGroupDefaultReportSqlForTests,
} from "./store";

const TENANT = "11111111-1111-4111-8111-111111111111";
const USER = "user-1";

type Row = { group_key: string; report_key: string; updated_at: string };

function memorySql(opts?: { missing?: boolean; denied?: boolean }) {
  const rows = new Map<string, Row>();
  function key(userId: string, tenantId: string, groupKey: string) {
    return userId + "|" + tenantId + "|" + groupKey;
  }
  const sql = function (strings: TemplateStringsArray, ...values: unknown[]) {
    const query = String.raw({ raw: strings });
    if (opts && opts.missing) {
      throw new Error('relation "user_group_default_report" does not exist');
    }
    if (opts && opts.denied) {
      throw new Error("permission denied for table user_group_default_report");
    }
    if (query.indexOf("LIMIT 0") >= 0) return Promise.resolve([]);
    if (query.indexOf("INSERT INTO public.user_group_default_report") >= 0) {
      const userId = String(values[0]);
      const tenantId = String(values[1]);
      const groupKey = String(values[2]);
      const reportKey = String(values[3]);
      const row = {
        group_key: groupKey,
        report_key: reportKey,
        updated_at: new Date().toISOString(),
      };
      rows.set(key(userId, tenantId, groupKey), row);
      return Promise.resolve([row]);
    }
    if (query.indexOf("DELETE FROM public.user_group_default_report") >= 0) {
      const tenantId = String(values[0]);
      const userId = String(values[1]);
      const groupKey = String(values[2]);
      rows.delete(key(userId, tenantId, groupKey));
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
    throw new Error("unexpected query " + query);
  };
  return { sql: sql as any, rows: rows };
}

test.afterEach(function () {
  setGroupDefaultReportSqlForTests(null);
  resetGroupDefaultReportProbeForTests();
});

test("missing table degrades reads to no choice", async function () {
  setGroupDefaultReportSqlForTests(memorySql({ missing: true }).sql);
  assert.equal(await probeGroupDefaultReportSchema(), false);
  assert.equal(await getGroupDefaultReport(TENANT, USER, "invoice-dash"), null);
  assert.deepEqual(await listGroupDefaultReports(TENANT, USER), []);
});

test("permission denied on the table also degrades reads", async function () {
  setGroupDefaultReportSqlForTests(memorySql({ denied: true }).sql);
  assert.equal(await getGroupDefaultReport(TENANT, USER, "invoice-dash"), null);
});

test("set, replace, and clear stay scoped to user+tenant+group", async function () {
  setGroupDefaultReportSqlForTests(memorySql().sql);
  const saved = await setGroupDefaultReport({
    tenantId: TENANT,
    userId: USER,
    groupKey: "invoice-dash",
    reportKey: "margin",
  });
  assert.equal(saved.reportKey, "margin");
  const got = await getGroupDefaultReport(TENANT, USER, "invoice-dash");
  assert.equal(got && got.reportKey, "margin");

  await setGroupDefaultReport({
    tenantId: TENANT,
    userId: USER,
    groupKey: "invoice-dash",
    reportKey: "freight",
  });
  assert.equal((await getGroupDefaultReport(TENANT, USER, "invoice-dash"))?.reportKey, "freight");

  await setGroupDefaultReport({
    tenantId: TENANT,
    userId: USER,
    groupKey: "gl-dash",
    reportKey: "cash-flow",
  });
  const listed = await listGroupDefaultReports(TENANT, USER);
  assert.equal(listed.length, 2);

  await clearGroupDefaultReport(TENANT, USER, "invoice-dash");
  assert.equal(await getGroupDefaultReport(TENANT, USER, "invoice-dash"), null);
  assert.equal((await getGroupDefaultReport(TENANT, USER, "gl-dash"))?.reportKey, "cash-flow");
});

test("writes throw a setup error when the table is missing", async function () {
  setGroupDefaultReportSqlForTests(memorySql({ missing: true }).sql);
  await assert.rejects(
    function () {
      return setGroupDefaultReport({
        tenantId: TENANT,
        userId: USER,
        groupKey: "invoice-dash",
        reportKey: "margin",
      });
    },
    /TODO\(backend\): create public\.user_group_default_report/
  );
});
