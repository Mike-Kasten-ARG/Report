import assert from "node:assert/strict";
import { test } from "node:test";
import { GL_BUDGET_CLIENT_400 } from "../glBudget/httpError";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "./internalError";
import { clientError } from "./clientError";
import { curatedRouteErrorResponse, isTodoOrPermissionSetup, publicDbSetupMessage } from "./curatedRouteError";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const REGEX_WORD = "customerId amount required";
const SETUP = "TODO(backend): create public.gl_budget as the database owner.";
const PUBLIC = "Budgets aren't available yet. An administrator needs to finish setup.";

async function readJson(res: Response) {
  return res.json() as Promise<{ error?: string; code?: string; dbError?: string }>;
}

test("SQL sentinel on a setup throw is 503 curated copy", async function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const res = curatedRouteErrorResponse(new Error(SETUP + " " + SENTINEL), "gl/budgets", {
      client400: GL_BUDGET_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: PUBLIC,
    });
    const body = await readJson(res);
    const dumped = JSON.stringify(body);
    assert.equal(res.status, 503);
    assert.equal(body.error, PUBLIC);
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("SELECT") < 0, true);
    assert.equal(dumped.indexOf("TODO(backend)") < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("regex-word raw DB error is a generic 500, not a 400", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    const res = curatedRouteErrorResponse(new Error(REGEX_WORD), "gl/budgets", {
      client400: GL_BUDGET_CLIENT_400,
      isSetup: isTodoOrPermissionSetup,
      setupCopy: PUBLIC,
    });
    const body = await readJson(res);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf("customerId") < 0, true);
    assert.equal(JSON.stringify(body).indexOf("required") < 0, true);
  } finally {
    console.error = original;
  }
});

test("typed ClientError and exact allowlisted strings stay 400", async function () {
  const named = curatedRouteErrorResponse(new Error("Budget name is required"), "gl/budgets", {
    client400: GL_BUDGET_CLIENT_400,
  });
  assert.equal(named.status, 400);
  assert.equal((await readJson(named)).error, "Budget name is required");

  const dup = curatedRouteErrorResponse(
    clientError(400, 'A budget named "FY26" already exists for fiscal year 2026 (working).'),
    "gl/budgets",
    { client400: GL_BUDGET_CLIENT_400 }
  );
  assert.equal(dup.status, 400);
  assert.match((await readJson(dup)).error || "", /already exists/);
});

test("unknown SQL sentinel is a generic 500", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    const res = curatedRouteErrorResponse(new Error(SENTINEL), "table-views", {
      client400: new Set(["viewId is required", "View name is required"]),
      isSetup: isTodoOrPermissionSetup,
      setupCopy: PUBLIC,
    });
    const body = await readJson(res);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(JSON.stringify(body).indexOf("zz_sentinel_c") < 0, true);
  } finally {
    console.error = original;
  }
});

test("publicDbSetupMessage never returns the sentinel", function () {
  const original = console.error;
  console.error = function () {};
  try {
    const copy = publicDbSetupMessage(new Error(SENTINEL), "settings/theme", "Color scheme preferences aren't available yet.");
    assert.equal(copy.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(copy.indexOf("SELECT") < 0, true);
    assert.equal(copy.indexOf("TODO(backend)") < 0, true);
  } finally {
    console.error = original;
  }
});
