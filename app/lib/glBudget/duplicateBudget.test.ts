import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { isClientError } from "../http/clientError";

const TENANT = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const BUDGET_ID = "11111111-1111-4111-8111-111111111111";
const DUP = 'duplicate key value violates unique constraint "gl_budget_tenant_name_year"';
const OTHER = "permission denied for table gl_budget";
let insertError: Error | null = new Error(DUP);
let updateError: Error | null = new Error(DUP);

function sqlText(strings: unknown) {
  if (Array.isArray(strings)) return strings.join(" ");
  return String(strings || "");
}

function taggedSql(strings: unknown) {
  const text = sqlText(strings);
  if (/INSERT INTO public\.gl_budget/i.test(text) && insertError) throw insertError;
  if (/UPDATE public\.gl_budget/i.test(text) && /SET\s+name/i.test(text) && updateError) throw updateError;
  if (/FROM public\.gl_budget b/i.test(text) && /b\.id/i.test(text)) {
    return Promise.resolve([
      {
        id: BUDGET_ID,
        tenant_id: TENANT,
        name: "FY26",
        fiscal_year: "2026",
        status: "draft",
        created_at: "2026-01-01T00:00:00.000Z",
        updated_at: "2026-01-01T00:00:00.000Z",
        version_kind: "original",
        scope_kind: "company",
        scope_company: "",
        scope_branch: "",
        scope_dept: "",
        scope_account: "",
        line_count: 0,
        total_amount: 0,
      },
    ]);
  }
  return Promise.resolve([]);
}

mock.module(new URL("../db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return taggedSql;
    },
  },
});

let createGlBudget: typeof import("./store").createGlBudget;
let updateGlBudget: typeof import("./store").updateGlBudget;
let duplicateBudgetError: typeof import("./store").duplicateBudgetError;
let resetGlBudgetPrefsCache: typeof import("./schema").resetGlBudgetPrefsCache;

before(async function () {
  const store = await import("./store.ts");
  const schema = await import("./schema.ts");
  createGlBudget = store.createGlBudget;
  updateGlBudget = store.updateGlBudget;
  duplicateBudgetError = store.duplicateBudgetError;
  resetGlBudgetPrefsCache = schema.resetGlBudgetPrefsCache;
});

afterEach(function () {
  resetGlBudgetPrefsCache();
  insertError = new Error(DUP);
  updateError = new Error(DUP);
});

test("duplicate budget copy is a ClientError-ready 400 without owner-setup.sql", function () {
  const copy = duplicateBudgetError("FY26", "2026", "working");
  assert.match(copy, /already exists for fiscal year 2026 \(working\)/);
  assert.match(copy, /pick a different version kind/);
  assert.equal(copy.indexOf("owner-setup.sql") < 0, true);
  assert.equal(copy.indexOf("TODO(backend)") < 0, true);
  assert.equal(copy.indexOf("GRANT") < 0, true);
});

test("createGlBudget duplicate key is a typed ClientError 400, not a plain Error", async function () {
  let thrown: unknown = null;
  try {
    await createGlBudget({
      tenantId: TENANT,
      name: "FY26",
      fiscalYear: "2026",
    });
  } catch (e) {
    thrown = e;
  }
  assert.equal(isClientError(thrown), true);
  if (!isClientError(thrown)) return;
  assert.equal(thrown.status, 400);
  assert.equal(thrown.name, "ClientError");
  assert.equal(thrown.message, duplicateBudgetError("FY26", "2026", "original"));
  assert.equal(thrown.message.indexOf("owner-setup.sql") < 0, true);
  assert.equal(thrown.name, "ClientError");
});

test("updateGlBudget duplicate key is a typed ClientError 400, not a plain Error", async function () {
  let thrown: unknown = null;
  try {
    await updateGlBudget({
      tenantId: TENANT,
      budgetId: BUDGET_ID,
      name: "FY26",
      fiscalYear: "2026",
    });
  } catch (e) {
    thrown = e;
  }
  assert.equal(isClientError(thrown), true);
  if (!isClientError(thrown)) return;
  assert.equal(thrown.status, 400);
  assert.equal(thrown.name, "ClientError");
  assert.equal(thrown.message, duplicateBudgetError("FY26", "2026", "original"));
  assert.equal(thrown.message.indexOf("owner-setup.sql") < 0, true);
});

test("createGlBudget and updateGlBudget non-uidx errors are not ClientError", async function () {
  insertError = new Error(OTHER);
  let created: unknown = null;
  try {
    await createGlBudget({
      tenantId: TENANT,
      name: "FY26",
      fiscalYear: "2026",
    });
  } catch (e) {
    created = e;
  }
  assert.equal(isClientError(created), false);
  assert.equal(String((created as Error).message || "").indexOf("already exists") < 0, true);
  assert.equal(String((created as Error).name || ""), "Error");

  updateError = new Error(OTHER);
  let updated: unknown = null;
  try {
    await updateGlBudget({
      tenantId: TENANT,
      budgetId: BUDGET_ID,
      name: "FY26",
      fiscalYear: "2026",
    });
  } catch (e) {
    updated = e;
  }
  assert.equal(isClientError(updated), false);
  assert.equal(String((updated as Error).message || "").indexOf("already exists") < 0, true);
});
