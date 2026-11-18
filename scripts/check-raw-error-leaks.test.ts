import assert from "node:assert/strict";
import { test } from "node:test";
import { checkRawErrorLeaks, FILE_ALLOWLIST, PREFIX_ALLOWLIST, scanSource } from "./check-raw-error-leaks.mjs";

test("allowlist names the frozen helpers and exact-match UI box", function () {
  assert.equal(FILE_ALLOWLIST.has("app/api/me/email/route.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/api/filters/route.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/lib/mcubedAr/http.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/lib/openOrderCombinedFilters.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/lib/auth/masterNoTenantApi.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/components/admin/AskMikeAdminErrorState.tsx"), true);
  assert.equal(FILE_ALLOWLIST.has("app/api/admin/ar/invoices/route.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/api/open-orders/route.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/api/quotes/route.ts"), true);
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

test("curated 400 with msg is allowed", function () {
  const hits = scanSource(
    "app/api/table-views/route.ts",
    `catch (e: any) {
  const msg = e && e.message ? String(e.message) : "Failed";
  return NextResponse.json({ error: msg }, { status: 400 });
}`
  );
  assert.equal(hits.length, 0);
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

test("CRM gated __status 4xx/503 is allowed", function () {
  const hits = scanSource(
    "app/api/crm/accounts/route.ts",
    `const msg = crmErrorText(e, "Failed");
const __status = crmRouteStatus(msg);
if (__status === 503 || __status < 500) {
  return NextResponse.json({ error: msg }, { status: __status });
}
return internalErrorResponse(e, "crm/accounts");`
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
  const ok = scanSource(
    "app/api/collections/letter-types/route.ts",
    `if (collectionsSetupHttpStatus(message) === 503) {
  return NextResponse.json({ error: message }, { status: 503 });
}`
  );
  assert.equal(ok.length, 0);
});

test("fail.error without a literal safe status is a leak", function () {
  const leak = scanSource(
    "app/api/ar/paid/route.ts",
    `return NextResponse.json({ error: fail.error }, { status: fail.status });`
  );
  assert.ok(leak.length >= 1);
  assert.equal(leak[0].kind, "route-json-loaded");
  const ok = scanSource(
    "app/api/ar/paid/route.ts",
    `return NextResponse.json({ error: fail.error }, { status: 503 });`
  );
  assert.equal(ok.length, 0);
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
