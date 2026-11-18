import assert from "node:assert/strict";
import { test } from "node:test";
import { checkRawErrorLeaks, FILE_ALLOWLIST, scanSource } from "./check-raw-error-leaks.mjs";

test("allowlist names the frozen helpers and exact-match UI box", function () {
  assert.equal(FILE_ALLOWLIST.has("app/api/me/email/route.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/api/filters/route.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/lib/mcubedAr/http.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/lib/openOrderCombinedFilters.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/lib/auth/masterNoTenantApi.ts"), true);
  assert.equal(FILE_ALLOWLIST.has("app/components/admin/AskMikeAdminErrorState.tsx"), true);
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
