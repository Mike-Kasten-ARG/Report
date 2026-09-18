import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { canViewCrmManagerExceptions, resolveCrmBookScope } from "../auth/crmRoles";
import {
  CRM_INACTIVITY_API,
  CRM_TENANT_WEEK_STARTS_ON,
  CRM_TENANT_WEEK_TZ,
  addCrmIsoDays,
  authorKey,
  buildInactivityPayload,
  crmTenantWeek,
  groupCrmUserSalesmanRows,
  inactivityEmptyCopy,
  inactiveSalespeople,
  listTenantSalespeople,
  mondayOnOrBefore,
  salespersonLoggedActivity,
} from "./inactivityExceptionsModel";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "..", "..");

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

test("tenant week is Monday–Sunday in America/New_York (date_trunc week)", function () {
  const friday = new Date("2026-09-18T16:00:00.000Z");
  const week = crmTenantWeek(friday);
  assert.equal(week.timezone, "America/New_York");
  assert.equal(CRM_TENANT_WEEK_TZ, "America/New_York");
  assert.equal(week.startsOn, "monday");
  assert.equal(CRM_TENANT_WEEK_STARTS_ON, "monday");
  assert.equal(week.asOf, "2026-09-18");
  assert.equal(mondayOnOrBefore("2026-09-18"), "2026-09-14");
  assert.equal(mondayOnOrBefore("2026-09-14"), "2026-09-14");
  assert.equal(mondayOnOrBefore("2026-09-13"), "2026-09-07");
  assert.equal(week.weekStart, "2026-09-14");
  assert.equal(week.weekEnd, "2026-09-20");
  assert.equal(addCrmIsoDays("2026-09-14", 6), "2026-09-20");
  assert.match(week.label, /Sep 14/);
  assert.match(week.label, /Sep 20/);
});

test("only mapped salespeople are inactivity candidates; manager/master/inactive drop out", function () {
  const mappings = groupCrmUserSalesmanRows([
    { userId: "u-sales", slsman: "CT", role: "salesperson" },
    { userId: "u-sales", slsman: "H", role: "salesperson" },
    { userId: "u-mgr", slsman: "GL", role: "manager" },
    { userId: "u-master", slsman: "*", role: "master" },
    { userId: "u-star", slsman: "*", role: "salesperson" },
    { userId: "u-login-master", slsman: "DMB", role: "salesperson" },
    { userId: "u-off", slsman: "ZZ", role: "salesperson" },
  ]);
  assert.deepEqual(
    mappings.map(function (row) {
      return { userId: row.userId, role: row.role, slsman: row.slsman };
    }),
    [
      { userId: "u-sales", role: "salesperson", slsman: ["CT", "H"] },
      { userId: "u-mgr", role: "manager", slsman: ["GL"] },
      { userId: "u-master", role: "master", slsman: ["*"] },
      { userId: "u-star", role: "master", slsman: ["*"] },
      { userId: "u-login-master", role: "salesperson", slsman: ["DMB"] },
      { userId: "u-off", role: "salesperson", slsman: ["ZZ"] },
    ]
  );
  const people = listTenantSalespeople(mappings, [
    { id: "u-sales", username: "lee", active: true },
    { id: "u-mgr", username: "pat", active: true },
    { id: "u-master", username: "mike", active: true, isMaster: true },
    { id: "u-login-master", username: "root", active: true, isMaster: true },
    { id: "u-off", username: "gone", active: false },
  ]);
  assert.deepEqual(people, [
    { userId: "u-sales", username: "lee", slsman: ["CT"] },
    { userId: "u-sales", username: "lee", slsman: ["H"] },
  ]);
});

test("inactivity is book-based on Inform cust_num, not created_by", function () {
  const leeCt = { userId: "u-sales", username: "Lee", slsman: ["CT"], bookCustNums: ["0000238"] };
  const leeH = { userId: "u-sales", username: "Lee", slsman: ["H"], bookCustNums: ["0004764"] };
  assert.equal(salespersonLoggedActivity(leeCt, ["lee"]), true);
  assert.equal(authorKey(" Lee "), "lee");
  const inactive = inactiveSalespeople([leeCt, leeH], ["0000238"]);
  assert.deepEqual(
    inactive.map(function (row) {
      return row.slsman[0];
    }),
    ["H"]
  );
});

test("payload empty states: everyone logged vs no salespeople", function () {
  const week = crmTenantWeek(new Date("2026-09-18T16:00:00.000Z"));
  const allLogged = buildInactivityPayload({
    week: week,
    salespeople: [{ userId: "u-sales", username: "lee", slsman: ["CT"], bookCustNums: ["0000238"] }],
    weekCustNums: ["0000238"],
  });
  assert.equal(allLogged.empty, true);
  assert.equal(allLogged.inactive.length, 0);
  assert.equal(allLogged.activeCount, 1);
  assert.deepEqual(allLogged.emptyCopy, inactivityEmptyCopy("all-logged"));
  assert.match(allLogged.emptyCopy && allLogged.emptyCopy.title ? allLogged.emptyCopy.title : "", /Everyone logged/i);

  const noneMapped = buildInactivityPayload({ week: week, salespeople: [], weekCustNums: [] });
  assert.equal(noneMapped.empty, true);
  assert.deepEqual(noneMapped.emptyCopy, inactivityEmptyCopy("no-salespeople"));

  const quiet = buildInactivityPayload({
    week: week,
    salespeople: [{ userId: "u-sales", username: "lee", slsman: ["CT"], bookCustNums: ["0000238"] }],
    weekCustNums: [],
  });
  assert.equal(quiet.empty, false);
  assert.equal(quiet.emptyCopy, null);
  assert.equal(quiet.inactive[0].username, "lee");
  assert.equal(quiet.inactive[0].bookCustomerCount, 1);
  assert.equal(quiet.inactive[0].bookCustNums, undefined);
});

test("YB acceptance: same user_id lists CT and H separately when both books are quiet", function () {
  const week = crmTenantWeek(new Date("2026-09-18T16:00:00.000Z"));
  const hBook: string[] = [];
  for (let i = 1; i <= 97; i++) hBook.push("H" + String(i).padStart(6, "0"));
  const payload = buildInactivityPayload({
    week: week,
    salespeople: [
      { userId: "bb082dd1-shared", username: "lee", slsman: ["CT"], bookCustNums: ["0000238"] },
      { userId: "bb082dd1-shared", username: "lee", slsman: ["H"], bookCustNums: hBook },
    ],
    weekCustNums: [],
  });
  assert.equal(payload.empty, false);
  assert.equal(payload.salespersonCount, 2);
  assert.equal(payload.activeCount, 0);
  assert.deepEqual(
    payload.inactive.map(function (row) {
      return { slsman: row.slsman[0], bookCustomerCount: row.bookCustomerCount, userId: row.userId };
    }),
    [
      { slsman: "CT", bookCustomerCount: 1, userId: "bb082dd1-shared" },
      { slsman: "H", bookCustomerCount: 97, userId: "bb082dd1-shared" },
    ]
  );
});

test("manager and master can view exceptions; salesperson cannot", function () {
  assert.equal(canViewCrmManagerExceptions({ role: "manager" }), true);
  assert.equal(canViewCrmManagerExceptions({ role: "master" }), true);
  assert.equal(canViewCrmManagerExceptions({ role: "salesperson" }), false);
  assert.equal(canViewCrmManagerExceptions(null), false);
  assert.equal(canViewCrmManagerExceptions(resolveCrmBookScope({ isMaster: true })), true);
  assert.equal(canViewCrmManagerExceptions(resolveCrmBookScope({ rows: [{ slsman: "CT", role: "salesperson" }] })), false);
});

test("API and UI stay additive crm_* reads — no NTE ALTER, no commissions, salesperson-gated", function () {
  const model = read("app/lib/crm/inactivityExceptionsModel.ts");
  const store = read("app/lib/crm/inactivityExceptions.ts");
  const api = read("app/api/crm/exceptions/inactivity/route.ts");
  const panel = read("app/components/crm/CrmManagerExceptionsPanel.tsx");
  const home = read("app/components/crm/CrmHomepage.tsx");
  const homePage = read("app/crm/page.tsx");
  const today = read("app/crm/today/page.tsx");
  const blob = model + store + api + panel + home + homePage + today;
  assert.equal(CRM_INACTIVITY_API, "/api/crm/exceptions/inactivity");
  assert.match(api, /requireCrmManagerExceptionsApi/);
  assert.match(api, /Manager or master only|canViewCrmManagerExceptions|requireCrmManagerExceptionsApi/);
  assert.match(store, /crm_user_salesman/);
  assert.match(store, /crm_activities/);
  assert.match(store, /loadSoCustomerNums/);
  assert.match(store, /account_cust_num/);
  assert.match(store, /America\/New_York|CRM_TODAY_TZ/);
  assert.match(store, /AT TIME ZONE/);
  assert.match(store, /date_trunc|isUuidText/);
  assert.match(store, /Hermes smoke|bookCustomerCount|loadSoCustomerNums/);
  assert.doesNotMatch(store, /created_by/);
  assert.match(panel, /data-testid="crm-manager-exceptions"/);
  assert.match(panel, /userId \+ ":" \+ \(row\.slsman\[0\]/);
  assert.match(home, /showManagerExceptions/);
  assert.match(homePage, /canViewCrmManagerExceptions/);
  assert.match(today, /canViewCrmManagerExceptions/);
  assert.match(today, /CrmManagerExceptionsPanel/);
  const seed = read("scripts/crm-yb-inactivity-seed.sql");
  const normalize = read("scripts/crm-normalize-account-cust-num.sql");
  assert.match(seed, /0000238/);
  assert.match(seed, /0000189/);
  assert.match(seed, /0004764/);
  assert.match(seed, /0000137/);
  assert.match(seed, /0004399/);
  assert.match(seed, /account_cust_num/);
  assert.doesNotMatch(seed, /0006856/);
  assert.doesNotMatch(seed, /ALTER TABLE public\.nte_/i);
  assert.match(normalize, /UPDATE public\.crm_activities/);
  assert.doesNotMatch(normalize, /ALTER TABLE public\.nte_/i);
  assert.doesNotMatch(blob, /commission|SPIF|payout/i);
  assert.doesNotMatch(blob, /ALTER TABLE/i);
  assert.doesNotMatch(blob, /CREATE TABLE/i);
  assert.doesNotMatch(blob, /manager-strip/);
  assert.doesNotMatch(store, /FROM public\.nte_/);
  assert.doesNotMatch(api, /FROM public\.nte_/);
});
