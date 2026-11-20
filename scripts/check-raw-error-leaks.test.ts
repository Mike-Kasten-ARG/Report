import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { checkRawErrorLeaks, FILE_ALLOWLIST, PREFIX_ALLOWLIST, SYMBOL_ALLOWLIST, scanSource } from "./check-raw-error-leaks.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

test("allowlist names the frozen helpers and exact-match UI box", function () {
  assert.equal(FILE_ALLOWLIST.has("app/lib/auth/masterNoTenantApi.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/lib/http/internalError.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/lib/tenant-scope.ts"), false);
  assert.equal(FILE_ALLOWLIST.has("app/api/filters/route.ts"), false);
  assert.equal(FILE_ALLOWLIST.has("app/components/admin/AskMikeAdminErrorState.tsx"), true);
  assert.equal(FILE_ALLOWLIST.has("app/api/admin/ar/invoices/route.ts"), false);
  assert.equal(FILE_ALLOWLIST.has("app/api/open-orders/route.ts"), false);
  assert.equal(FILE_ALLOWLIST.has("app/api/quotes/route.ts"), false);
  assert.equal(FILE_ALLOWLIST.has("app/api/me/email/route.ts"), false);
  assert.equal(FILE_ALLOWLIST.has("app/api/me/email/confirm/route.ts"), false);
  assert.equal(SYMBOL_ALLOWLIST.has("arErrorResponse"), true);
  assert.equal(SYMBOL_ALLOWLIST.has("filtersFailedResponse"), true);
  assert.equal(SYMBOL_ALLOWLIST.has("tenantScopeFailedResponse"), true);
  assert.equal(SYMBOL_ALLOWLIST.has("tenantAuthErrorResponse"), true);
  assert.equal(SYMBOL_ALLOWLIST.has("crmMasterClientErrorResponse"), true);
  assert.equal(SYMBOL_ALLOWLIST.has("managedTenantErrorResponse"), true);
  assert.equal(PREFIX_ALLOWLIST.length, 0);
  assert.equal(FILE_ALLOWLIST.has("app/api/admin/ar/"), false);
});

test("route JSON 500 with error.message is a leak", function () {
  const hits = scanSource(
    "app/api/sales/route.ts",
    `export async function GET() {
  try {
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}`
  );
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].kind, "route-json");
});

test("literal 4xx with error: msg is a leak", function () {
  const hits = scanSource(
    "app/api/table-views/route.ts",
    `catch (e: any) {
  const msg = e && e.message ? String(e.message) : "Failed";
  return NextResponse.json({ error: msg }, { status: 400 });
}`
  );
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].kind, "route-json-msg");
});

test("dbError: xDbSetupError(e) is a leak even on 200", function () {
  const hits = scanSource(
    "app/api/settings/theme/route.ts",
    `return NextResponse.json({
  themeId: null,
  dbError: themeDbSetupError(e),
});`
  );
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].kind, "route-json-dberror");
});

test("status: e.status does not make error: e.message safe", function () {
  const hits = scanSource(
    "app/api/crm/contacts/route.ts",
    `if (e instanceof ContactHygieneWriteError) {
  return NextResponse.json(
    { error: e.message, source: { env: "CRM_DATABASE_URL" } },
    { status: e.status }
  );
}`
  );
  assert.ok(hits.some(function (hit) { return hit.kind === "route-json"; }));
});

test("lastError: raw and dbError: msg are leaks", function () {
  const raw = scanSource("app/lib/briefing/settings.ts", `return { lastError: raw };`);
  assert.ok(raw.some(function (hit) { return hit.kind === "field-error"; }));
  const db = scanSource("app/lib/settings/theme.ts", `return { dbError: msg };`);
  assert.ok(db.some(function (hit) { return hit.kind === "field-error"; }));
});

test("lowercase error: e.message in app/lib is a leak", function () {
  const hits = scanSource(
    "app/lib/crm/contacts.ts",
    `export function sourceErrorResponse(e: any) {
  return NextResponse.json({ error: e.message }, { status: e.status });
}`
  );
  assert.ok(hits.some(function (hit) { return hit.kind === "lib-error-message"; }));
});

test("dbError: msg, customBriefDbError: e.message, lastError: e.message, skipReason: e.message are leaks", function () {
  const dbMsg = scanSource(
    "app/api/settings/theme/route.ts",
    `return NextResponse.json({ dbError: msg });`
  );
  assert.ok(dbMsg.some(function (hit) { return hit.kind === "route-json-dberror"; }));
  const custom = scanSource(
    "app/api/briefing/settings/route.ts",
    `return NextResponse.json({ customBriefDbError: e.message });`
  );
  assert.ok(custom.some(function (hit) { return hit.kind === "route-json-dberror" || hit.kind === "field-error"; }));
  const last = scanSource(
    "app/lib/briefing/settings.ts",
    `return { lastError: e.message };`
  );
  assert.ok(last.some(function (hit) { return hit.kind === "field-error"; }));
  const skip = scanSource(
    "app/lib/predictive/crm.ts",
    `return { skipReason: e.message };`
  );
  assert.ok(skip.some(function (hit) { return hit.kind === "field-error"; }));
});

test("TODO + msg concat in a setup builder is a leak", function () {
  const hits = scanSource(
    "app/lib/reports/schema.ts",
    `export function reportsDbSetupError(e: any) {
  const msg = e && e.message ? String(e.message) : "";
  return (
    "TODO(backend): create public.mike_reports. " +
    msg
  );
}`
  );
  assert.ok(hits.some(function (hit) { return hit.kind === "todo-concat"; }));
});

test("TODO template concat of msg is a leak", function () {
  const hits = scanSource(
    "app/lib/reports/schema.ts",
    "export function reportsDbSetupError(e: any) {\n  const msg = e && e.message ? String(e.message) : \"\";\n  return `TODO(backend): create public.mike_reports. ${msg}`;\n}\n"
  );
  assert.ok(hits.some(function (hit) { return hit.kind === "todo-concat"; }));
});

test("error: xDbSetupError(e) is a leak", function () {
  const hits = scanSource(
    "app/api/briefing/settings/route.ts",
    `return NextResponse.json({ error: briefingDbSetupError(e) }, { status: 503 });`
  );
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].kind, "route-json-setupfn");
});

test("arrow function after an allowlisted helper is not skipped", function () {
  const hits = scanSource(
    "app/api/admin/ar/invoices/route.ts",
    `export function arErrorResponse(err: unknown) {
  if (err instanceof ArHttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  return NextResponse.json({ error: "Request failed" }, { status: 500 });
}

export const GET = async () => {
  try {
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
};`
  );
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].kind, "route-json");
});

test("nearby 400 does not excuse a 500 leak", function () {
  const hits = scanSource(
    "app/api/sales/route.ts",
    `catch (e: any) {
  if (e.message === "nope") return NextResponse.json({ error: "nope" }, { status: 400 });
  return NextResponse.json({ error: e.message }, { status: 500 });
}`
  );
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].kind, "route-json");
});

test("literal 503 with error: msg is a leak", function () {
  const hits = scanSource(
    "app/api/crm/accounts/route.ts",
    `const msg = crmErrorText(e, "Failed");
return NextResponse.json({ error: msg }, { status: 503 });`
  );
  assert.ok(hits.length >= 1);
  assert.equal(hits[0].kind, "route-json-msg");
});

test("symbol-level helper allowlist skips arErrorResponse", function () {
  const hits = scanSource(
    "app/api/admin/ar/invoices/route.ts",
    `export function arErrorResponse(err: unknown) {
  if (err instanceof ArHttpError) {
    return NextResponse.json({ error: err.message }, { status: err.status });
  }
  return NextResponse.json({ error: "Request failed" }, { status: 500 });
}`
  );
  assert.equal(hits.length, 0);
});

test("setup-status helper as JSON status is a leak unless 4xx/503 is literal", function () {
  const leak = scanSource(
    "app/api/collections/letter-types/route.ts",
    `return NextResponse.json({ error: message }, { status: collectionsSetupHttpStatus(message) });`
  );
  assert.ok(leak.length >= 1);
  assert.equal(leak[0].kind, "route-json-msg");
  const leak503 = scanSource(
    "app/api/collections/letter-types/route.ts",
    `if (collectionsSetupHttpStatus(message) === 503) {
  return NextResponse.json({ error: message }, { status: 503 });
}`
  );
  assert.ok(leak503.length >= 1);
  assert.equal(leak503[0].kind, "route-json-msg");
});

test("fail.error without a literal safe status is a leak", function () {
  const leak = scanSource(
    "app/api/ar/paid/route.ts",
    `return NextResponse.json({ error: fail.error }, { status: fail.status });`
  );
  assert.ok(leak.length >= 1);
  assert.equal(leak[0].kind, "route-json-loaded");
  const leak503 = scanSource(
    "app/api/ar/paid/route.ts",
    `return NextResponse.json({ error: fail.error }, { status: 503 });`
  );
  assert.ok(leak503.length >= 1);
  assert.equal(leak503[0].kind, "route-json-loaded");
});

test("typed UserEmailError guard does not skip a later raw error.message branch", function () {
  const hits = scanSource(
    "app/lib/admin/userEmailWrite.ts",
    `export function adminUserWriteErrorResponse(e: unknown, fallback: string) {
  if (isUserEmailError(e)) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  const message = e && e.message ? String(e.message) : fallback;
  return NextResponse.json({ error: e.message }, { status: 400 });
}`
  );
  assert.ok(
    hits.some(function (hit) {
      return hit.kind === "lib-error-message";
    })
  );
});

test("lastError: text, error: msg, and detail/warnings from messages are leaks", function () {
  const last = scanSource("app/lib/briefing/settings.ts", `return { lastError: text };`);
  assert.ok(
    last.some(function (hit) {
      return hit.kind === "field-error";
    })
  );
  const libMsg = scanSource(
    "app/lib/admin/userEmailWrite.ts",
    `export function dump(e: unknown) {
  const msg = e && (e as Error).message ? String((e as Error).message) : "x";
  return NextResponse.json({ error: msg }, { status: 400 });
}`
  );
  assert.ok(
    libMsg.some(function (hit) {
      return hit.kind === "lib-error-message";
    })
  );
  const detail = scanSource("app/lib/importHealth.ts", `errors.push({ detail: message, source: "x" });`);
  assert.ok(
    detail.some(function (hit) {
      return hit.kind === "field-error";
    })
  );
  const warnings = scanSource("app/lib/collections/loadHomepage.ts", `return { warnings: message };`);
  assert.ok(
    warnings.some(function (hit) {
      return hit.kind === "field-error";
    })
  );
});

test("TODO + orig and + String(e) concatenations are leaks", function () {
  const orig = scanSource(
    "app/lib/reports/schema.ts",
    `export function reportsDbSetupError(e: any) {
  const orig = e && e.message ? String(e.message) : "";
  return "TODO(backend): create public.mike_reports. " + orig;
}`
  );
  assert.ok(
    orig.some(function (hit) {
      return hit.kind === "todo-concat";
    })
  );
  const strE = scanSource(
    "app/lib/reports/schema.ts",
    `export function reportsDbSetupError(e: any) {
  return "TODO(backend): create public.mike_reports. " + String(e);
}`
  );
  assert.ok(
    strE.some(function (hit) {
      return hit.kind === "todo-concat";
    })
  );
});

test("same-line brace-less typed guard does not skip a raw error.message", function () {
  const hits = scanSource(
    "app/api/ask/route.ts",
    `catch (e) {
  if (e instanceof TenantAuthError) return NextResponse.json({ error: e.message }, { status: e.status });
  return NextResponse.json({ error: e.message }, { status: 500 });
}`
  );
  assert.ok(hits.some(function (hit) { return hit.kind === "route-json"; }));
});

test("summary concat of msg and provider data.error.message are leaks", function () {
  const summary = scanSource(
    "app/lib/importHealth.ts",
    `return { summary: "Extract failed: " + msg };`
  );
  assert.ok(summary.some(function (hit) { return hit.kind === "notes-from-error"; }));
  const provider = scanSource(
    "app/lib/ask/run.ts",
    `return { ok: false, error: data.error.message };`
  );
  assert.ok(provider.some(function (hit) { return hit.kind === "lib-error-message"; }));
  const routeProvider = scanSource(
    "app/api/ask/route.ts",
    `return NextResponse.json({ error: data.error.message }, { status: 500 });`
  );
  assert.ok(routeProvider.some(function (hit) { return hit.kind === "route-json-loaded"; }));
});

test("page-level error = e.message is a leak", function () {
  const hits = scanSource(
    "app/crm/opportunities/page.tsx",
    `} catch (e: any) {
  error = e.message;
}`
  );
  assert.ok(hits.some(function (hit) { return hit.kind === "page-error-assign"; }));
});

test("TenantAuthError status pass-through is allowed", function () {
  const hits = scanSource(
    "app/api/ask/route.ts",
    `catch (e) {
  if (e instanceof TenantAuthError) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
  throw e;
}`
  );
  assert.equal(hits.length, 0);
});

test("TSX {error.message} is a leak unless it is a sanitizing box", function () {
  const raw = scanSource("app/crm/opportunities/OpportunityEditor.tsx", `<p>{error.message}</p>`);
  assert.ok(raw.length >= 1);
  const boxed = scanSource(
    "app/crm/quotes/error.tsx",
    `return <CrmUiError title="Quotes" error={error && error.message ? error.message : "Failed"} />;`
  );
  assert.equal(boxed.length, 0);
});

test("setup builders return prefix-only copy, not TODO + raw", function () {
  const files = [
    "app/lib/reports/schema.ts",
    "app/lib/dashboards/schema.ts",
    "app/lib/auth/crmRolesStore.ts",
    "app/lib/auth/productAccessStore.ts",
    "app/lib/auth/tabPermissions.ts",
    "app/lib/auth/userSalesmanScope.ts",
    "app/lib/auth/crmUserAccess.ts",
    "app/lib/importHealthStore.ts",
    "app/lib/glStatement/store.ts",
    "app/lib/askSendToMe/store.ts",
    "app/lib/crm/assignmentStore.ts",
    "app/lib/crm/contactOverrides.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const rel = files[i];
    const src = readFileSync(join(root, rel), "utf8");
    const hits = scanSource(rel, src);
    assert.equal(
      hits.filter(function (hit) {
        return hit.kind === "todo-concat";
      }).length,
      0,
      rel
    );
    assert.match(src, /todoSetupMessage/);
    assert.doesNotMatch(src, /\+\s*\(msg\s*\?\s*" "\s*\+\s*msg/);
  }
});

test("error: message, brace-less typed if, || guards, dbError: errText, and raw concatenations are leaks", function () {
  const libMsg = scanSource(
    "app/lib/admin/userEmailWrite.ts",
    `export function dump(e: unknown) {
  const message = e && (e as Error).message ? String((e as Error).message) : "x";
  return NextResponse.json({ error: message }, { status: 400 });
}`
  );
  assert.ok(libMsg.some(function (hit) { return hit.kind === "lib-error-message"; }));

  const braceless = scanSource(
    "app/api/ask/route.ts",
    `catch (e) {
  if (e instanceof TenantAuthError)
    return NextResponse.json({ error: e.message }, { status: e.status });
  return NextResponse.json({ error: e.message }, { status: 500 });
}`
  );
  assert.ok(braceless.some(function (hit) { return hit.kind === "route-json"; }));

  const orGuard = scanSource(
    "app/api/ask/route.ts",
    `catch (e) {
  if (e instanceof TenantAuthError || e.message) {
    return NextResponse.json({ error: e.message }, { status: e.status });
  }
}`
  );
  assert.ok(orGuard.some(function (hit) { return hit.kind === "route-json"; }));

  const errText = scanSource(
    "app/api/settings/theme/route.ts",
    `return NextResponse.json({ dbError: errText });`
  );
  assert.ok(errText.some(function (hit) { return hit.kind === "route-json-dberror"; }));

  const warnings = scanSource(
    "app/lib/collections/loadHomepage.ts",
    `return { warnings: [label + e.message] };`
  );
  assert.ok(warnings.some(function (hit) { return hit.kind === "warnings-concat"; }));

  const todoJoin = scanSource(
    "app/lib/reports/schema.ts",
    `return [TODO, msg].join(" ");`
  );
  assert.ok(todoJoin.some(function (hit) { return hit.kind === "todo-concat"; }));

  const detail = scanSource(
    "app/lib/importHealth.ts",
    `return { error: e.detail, hint: e.hint, notes: e.cause };`
  );
  assert.ok(detail.some(function (hit) { return hit.kind === "detail-hint-cause"; }));

  const notes = scanSource(
    "app/lib/audit.ts",
    `return { notes: e.message, summary: String(err) };`
  );
  assert.ok(notes.some(function (hit) { return hit.kind === "notes-from-error"; }));
});

test("CRM clientError second arg must be a string literal or curated constant", function () {
  const leak = scanSource(
    "app/lib/crm/activity.ts",
    `throw clientError(400, err.message);\nthrow clientError(404, orig);`
  );
  assert.ok(
    leak.some(function (hit) {
      return hit.kind === "crm-client-error-dynamic";
    })
  );
  const ok = scanSource(
    "app/lib/crm/activity.ts",
    `throw clientError(400, "entityId is invalid");\nthrow clientError(404, "Account not found");`
  );
  assert.equal(
    ok.some(function (hit) {
      return hit.kind === "crm-client-error-dynamic";
    }),
    false
  );
  const outside = scanSource("app/lib/auth/users.ts", `throw clientError(400, err.message);`);
  assert.equal(
    outside.some(function (hit) {
      return hit.kind === "crm-client-error-dynamic";
    }),
    false
  );
});

test("repo scan has no raw error leaks", function () {
  const hits = checkRawErrorLeaks();
  assert.deepEqual(
    hits,
    [],
    hits
      .map(function (hit) {
        return hit.rel + " [" + hit.kind + "] " + hit.snippet;
      })
      .join("\n")
  );
});
