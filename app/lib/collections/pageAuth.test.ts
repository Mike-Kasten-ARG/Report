import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { setSessionAuthForTests } from "../auth/sessionTenant";
import { requireCollectionsTenant } from "./letterAuth";
import { collectionsPageSelectTenantDenied } from "./pageAuth";

function read(rel: string) {
  return readFileSync(join(process.cwd(), rel), "utf8");
}

test.afterEach(function () {
  setSessionAuthForTests(null);
});

test("no-tenant Master Collections page is Select a tenant before any data fetch", async function () {
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "master-1",
        username: "master",
        isMaster: true,
        tenantId: "",
        tenantCompanyTag: "",
        allowedProducts: ["collections"],
      },
    };
  });
  assert.equal(await collectionsPageSelectTenantDenied(), true);

  const home = read("app/collections/page.tsx");
  const denied = home.indexOf("collectionsPageSelectTenantDenied");
  const load = home.indexOf("loadCollectionsHomepage");
  assert.ok(denied >= 0 && load >= 0 && denied < load);
  assert.match(home, /CrmSelectTenant/);

  const frame = read("app/components/CollectionsPageFrame.tsx");
  assert.match(frame, /CollectionsAccessGate/);
  const gate = read("app/components/collections/CollectionsAccessGate.tsx");
  assert.match(gate, /collectionsPageSelectTenantDenied/);
  assert.match(gate, /CrmSelectTenant/);

  const letters = read("app/collections/letters/page.tsx");
  const notes = read("app/collections/notes/page.tsx");
  const letterhead = read("app/collections/letterhead/page.tsx");
  assert.match(letters, /CollectionsAccessGate/);
  assert.match(notes, /CollectionsAccessGate/);
  assert.match(letterhead, /CollectionsAccessGate/);

  const letterTypes = read("app/collections/letter-types/page.tsx");
  assert.doesNotMatch(letterTypes, /CollectionsAccessGate/);
  assert.doesNotMatch(letterTypes, /CrmSelectTenant/);
});

test("no-tenant Master Collections tenant APIs are 403 Select a tenant with no data", async function () {
  let lookups = 0;
  setSessionAuthForTests(async function () {
    lookups += 1;
    return {
      user: {
        userId: "master-1",
        username: "master",
        isMaster: true,
        tenantId: "",
        tenantCompanyTag: "",
        allowedProducts: ["collections"],
      },
    };
  });
  const gated = await requireCollectionsTenant(new Request("http://local.test/api/collections/exceptions"));
  assert.equal(gated.ok, false);
  if (!gated.ok) {
    assert.equal(gated.response.status, 403);
    const body = await gated.response.json();
    assert.equal(body.error, "Select a tenant");
    assert.notEqual(body.error, "Forbidden");
  }
  assert.ok(lookups >= 1);

  const auth = read("app/lib/collections/letterAuth.ts");
  assert.match(auth, /error: "Select a tenant"/);
  assert.match(auth, /status: 403/);

  const mw = read("middleware.ts");
  const exemptions = read("app/lib/auth/masterNoTenantApi.ts");
  assert.match(mw, /isMaster && productId === "collections"/);
  assert.match(mw, /isMaster && productId === "crm" && !path\.startsWith\("\/api\/"\)/);
  assert.doesNotMatch(mw, /productId === "crm" \|\| productId === "collections"/);
  assert.doesNotMatch(exemptions, /\/api\/collections/);
});

test("Collections pages that load tenant data gate Select a tenant", function () {
  const pagesDir = join(process.cwd(), "app/collections");
  const files: string[] = [];
  function walk(dir: string) {
    const names = readdirSync(dir);
    for (let i = 0; i < names.length; i++) {
      const p = join(dir, names[i]);
      const st = statSync(p);
      if (st.isDirectory()) {
        walk(p);
        continue;
      }
      if (names[i] === "page.tsx") files.push(p);
    }
  }
  walk(pagesDir);
  assert.ok(files.length >= 8);
  const skipped: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(files[i], "utf8");
    const rel = files[i].slice(process.cwd().length + 1);
    if (/letter-types/.test(rel) || /aging\/page\.tsx/.test(rel)) {
      skipped.push(rel);
      continue;
    }
    if (rel === "app/collections/page.tsx") {
      assert.match(src, /collectionsPageSelectTenantDenied/, rel + " must deny no tenant before Collections SQL");
      assert.match(src, /CrmSelectTenant/, rel + " must show Select a tenant");
      continue;
    }
    assert.match(src, /CollectionsAccessGate|CollectionsPageFrame/, rel + " must gate Select a tenant before fetch");
  }
  assert.ok(skipped.length >= 2);
});
