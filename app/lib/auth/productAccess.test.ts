import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "fs";
import { dirname, join } from "path";
import { fileURLToPath } from "url";
import {
  BI_ONLY_SEED_COMPANY_TAGS,
  CRM_COMBINED_UNION,
  DEFAULT_TENANT_PRODUCT_FLAGS,
  MASTER_PRODUCT_FLAGS,
  PRODUCT_ACCESS_IDS,
  canAccessProduct,
  defaultProductIds,
  effectiveAllowedProducts,
  effectiveProductsForSelection,
  flagsToProductIds,
  isBiOnlySeedTag,
  masterProductIds,
  parseProductFlags,
  productIdsToFlags,
  sanitizeProductIds,
} from "./productAccess";
import {
  firstAllowedProductHref,
  gatedProductIdForPath,
  productsForSession,
  sessionCanAccessProductPath,
} from "../products";
import { COLLECTIONS_LANDING_HREF } from "../collections/routes";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

test("master always receives BI + CRM + Collections", function () {
  assert.deepEqual(masterProductIds(), ["bi", "crm", "collections"]);
  assert.deepEqual(effectiveAllowedProducts({ isMaster: true, allowedProducts: ["bi"] }), [
    "bi",
    "crm",
    "collections",
  ]);
  assert.equal(canAccessProduct({ isMaster: true, allowedProducts: [] }, "collections"), true);
  assert.deepEqual(
    productsForSession({ isMaster: true, allowedProducts: ["bi"] }).map(function (p) {
      return p.id;
    }),
    ["bi", "crm", "collections", "cycle-count", "truck-routing"]
  );
});

test("forced demo login receives BI + CRM + Collections without Master", function () {
  assert.deepEqual(effectiveAllowedProducts({ forceDemo: true, isMaster: false, allowedProducts: ["bi"] }), [
    "bi",
    "crm",
    "collections",
  ]);
  assert.deepEqual(effectiveAllowedProducts({ username: "demo", isMaster: false }), [
    "bi",
    "crm",
    "collections",
  ]);
  assert.equal(canAccessProduct({ forceDemo: true, isMaster: false, allowedProducts: [] }, "crm"), true);
  assert.equal(canAccessProduct({ forceDemo: true, isMaster: false, allowedProducts: [] }, "collections"), true);
});

test("missing allowedProducts defaults to BI only for non-master", function () {
  assert.deepEqual(defaultProductIds(), ["bi"]);
  assert.deepEqual(effectiveAllowedProducts({ isMaster: false }), ["bi"]);
  assert.deepEqual(effectiveAllowedProducts(null), ["bi"]);
  assert.deepEqual(
    productsForSession({ isMaster: false }).map(function (p) {
      return p.id;
    }),
    ["bi"]
  );
  assert.equal(canAccessProduct({ isMaster: false }, "crm"), false);
  assert.equal(canAccessProduct({ isMaster: false }, "bi"), true);
});

test("tenant flags hide CRM and Collections when unchecked", function () {
  assert.deepEqual(effectiveAllowedProducts({ isMaster: false, allowedProducts: ["bi"] }), ["bi"]);
  assert.deepEqual(
    productsForSession({ isMaster: false, allowedProducts: ["bi"] }).map(function (p) {
      return p.id;
    }),
    ["bi"]
  );
  assert.deepEqual(
    productsForSession({ isMaster: false, allowedProducts: ["bi", "crm"] }).map(function (p) {
      return p.id;
    }),
    ["bi", "crm"]
  );
  assert.deepEqual(
    productsForSession({ isMaster: false, allowedProducts: ["crm", "collections"] }).map(function (p) {
      return p.id;
    }),
    ["crm", "collections"]
  );
  assert.deepEqual(effectiveAllowedProducts({ isMaster: false, allowedProducts: [] }), []);
  assert.equal(firstAllowedProductHref({ isMaster: false, allowedProducts: [] }), "/no-access");
  assert.equal(firstAllowedProductHref({ isMaster: false, allowedProducts: ["crm"] }), "/crm");
  assert.equal(
    firstAllowedProductHref({ isMaster: false, allowedProducts: ["collections"] }),
    COLLECTIONS_LANDING_HREF
  );
});

test("YB and MG are the BI-only seed tags", function () {
  assert.deepEqual(BI_ONLY_SEED_COMPANY_TAGS.slice(), ["yb", "mg"]);
  assert.equal(isBiOnlySeedTag("YB"), true);
  assert.equal(isBiOnlySeedTag(" mg "), true);
  assert.equal(isBiOnlySeedTag("acme"), false);
  assert.deepEqual(DEFAULT_TENANT_PRODUCT_FLAGS, { bi: true, crm: false, collections: false });
  assert.deepEqual(MASTER_PRODUCT_FLAGS, { bi: true, crm: true, collections: true });
});

test("flag parse / sanitize stay on the three product ids", function () {
  assert.deepEqual(PRODUCT_ACCESS_IDS.slice(), ["bi", "crm", "collections"]);
  assert.deepEqual(sanitizeProductIds(["crm", "nope", "crm", "bi"]), ["crm", "bi"]);
  assert.deepEqual(flagsToProductIds({ bi: true, crm: false, collections: true }), ["bi", "collections"]);
  assert.deepEqual(productIdsToFlags(["crm"]), { bi: false, crm: true, collections: false });
  assert.deepEqual(productIdsToFlags(null), DEFAULT_TENANT_PRODUCT_FLAGS);
  assert.deepEqual(parseProductFlags({ bi: true, crm: true, collections: false }), {
    bi: true,
    crm: true,
    collections: false,
  });
  assert.deepEqual(parseProductFlags({ products: { bi: false, crm: true, collections: true } }), {
    bi: false,
    crm: true,
    collections: true,
  });
  assert.deepEqual(parseProductFlags({ allowedProducts: ["collections"] }), {
    bi: false,
    crm: false,
    collections: true,
  });
});

test("gatedProductIdForPath covers product pages/APIs and skips shared chrome", function () {
  assert.equal(gatedProductIdForPath("/crm"), "crm");
  assert.equal(gatedProductIdForPath("/crm/accounts"), "crm");
  assert.equal(gatedProductIdForPath("/api/crm/contacts"), "crm");
  assert.equal(gatedProductIdForPath("/collections"), "collections");
  assert.equal(gatedProductIdForPath("/api/collections/aging"), "collections");
  assert.equal(gatedProductIdForPath("/"), "bi");
  assert.equal(gatedProductIdForPath("/bi"), "bi");
  assert.equal(gatedProductIdForPath("/invoice-dash/overview"), "bi");
  assert.equal(gatedProductIdForPath("/api/orders"), "bi");
  assert.equal(gatedProductIdForPath("/login"), null);
  assert.equal(gatedProductIdForPath("/login/select-tenant"), null);
  assert.equal(gatedProductIdForPath("/no-access"), null);
  assert.equal(gatedProductIdForPath("/forbidden"), null);
  assert.equal(gatedProductIdForPath("/admin"), null);
  assert.equal(gatedProductIdForPath("/api/admin/users"), null);
  assert.equal(gatedProductIdForPath("/master-settings/tenants"), null);
  assert.equal(gatedProductIdForPath("/api/master-settings/tenants"), null);
  assert.equal(gatedProductIdForPath("/api/settings/theme"), null);
  assert.equal(gatedProductIdForPath("/profile"), null);
  assert.equal(gatedProductIdForPath("/api/me/email"), null);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["crm"] }, "/profile"), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["crm"] }, "/api/me/email"), true);
  assert.equal(gatedProductIdForPath("/cycle-count"), null);
  assert.equal(gatedProductIdForPath("/truck-routing"), null);
  assert.equal(sessionCanAccessProductPath({ isMaster: true }, "/cycle-count"), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi"] }, "/cycle-count"), false);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi"] }, "/truck-routing"), false);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi"] }, "/crm"), false);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["crm"] }, "/crm"), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: true, allowedProducts: ["bi"] }, "/collections"), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi"] }, "/login"), true);
});

test("effectiveProductsForSelection is per-selection and does not widen CRM", function () {
  const A = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const B = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
  const productsByTenant = { [A]: ["crm", "collections"], [B]: ["bi"] };
  assert.equal(CRM_COMBINED_UNION, false);
  assert.deepEqual(
    effectiveProductsForSelection({ productsByTenant: productsByTenant, selection: "all", activeTenantId: A }),
    ["bi", "crm", "collections"]
  );
  assert.deepEqual(
    effectiveProductsForSelection({ productsByTenant: productsByTenant, selection: "all", activeTenantId: B }),
    ["bi", "collections"]
  );
  assert.deepEqual(
    effectiveProductsForSelection({ productsByTenant: productsByTenant, selection: A, activeTenantId: A }),
    ["crm", "collections"]
  );
  assert.deepEqual(
    effectiveProductsForSelection({ productsByTenant: productsByTenant, selection: B, activeTenantId: B }),
    ["bi"]
  );
  assert.deepEqual(
    effectiveProductsForSelection({ productsByTenant: { [A]: [], [B]: [] }, selection: "all", activeTenantId: A }),
    []
  );
  assert.deepEqual(
    effectiveProductsForSelection({ productsByTenant: { [A]: ["crm"] }, selection: "all", activeTenantId: A }),
    ["crm"]
  );
  assert.deepEqual(
    effectiveProductsForSelection({ productsByTenant: {}, selection: "all", activeTenantId: A }),
    []
  );
  assert.deepEqual(
    effectiveProductsForSelection({ productsByTenant: { [A]: ["crm", "collections"] }, selection: "missing" }),
    []
  );
  assert.deepEqual(
    effectiveProductsForSelection({ isMaster: true, productsByTenant: { [A]: ["bi"] }, selection: "all" }),
    ["bi", "crm", "collections"]
  );
  assert.deepEqual(
    effectiveProductsForSelection({ forceDemo: true, productsByTenant: { [A]: ["bi"] }, selection: A }),
    ["bi", "crm", "collections"]
  );

  const firstOff = effectiveProductsForSelection({
    productsByTenant: { [A]: [], [B]: ["bi"] },
    selection: "all",
    activeTenantId: A,
  });
  assert.deepEqual(firstOff, ["bi"]);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: firstOff }, "/"), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: firstOff }, "/api/ar/open"), true);
  assert.equal(firstAllowedProductHref({ isMaster: false, allowedProducts: [] }), "/no-access");
  assert.equal(canAccessProduct({ isMaster: false, allowedProducts: [] }, "bi"), false);
});

test("owner SQL is probe-before-CREATE, no nte_* ALTER, and seeds YB/MG", function () {
  const store = readFileSync(join(root, "app/lib/auth/productAccessStore.ts"), "utf8");
  const sql = readFileSync(join(root, "app/lib/auth/productAccess.sql"), "utf8");
  const probe = store.indexOf("SELECT 1 FROM public.tenant_product_access LIMIT 0");
  const create = store.indexOf("CREATE TABLE IF NOT EXISTS public.tenant_product_access");
  assert.ok(probe >= 0, "missing probe");
  assert.ok(create >= 0, "missing CREATE");
  assert.ok(probe < create, "must probe before CREATE");
  assert.equal(store.indexOf("ALTER TABLE"), -1);
  assert.doesNotMatch(store, /nte_/i);
  assert.match(sql, /CREATE TABLE IF NOT EXISTS public\.tenant_product_access/);
  assert.match(sql, /GRANT SELECT, INSERT, UPDATE, DELETE ON public\.tenant_product_access TO authenticator/);
  assert.match(sql, /LOWER\(TRIM\(t\.company_tag\)\) IN \('yb', 'mg'\)/);
  assert.match(sql, /ON CONFLICT \(tenant_id\) DO NOTHING/);
  assert.doesNotMatch(sql, /ALTER TABLE public\.nte_/i);
  assert.match(store, /TODO\(backend\): create public\.tenant_product_access/);
});

test("Tenants tab and middleware enforce product access, not UI-hide only", function () {
  const page = readFileSync(join(root, "app/master-settings/tenants/page.tsx"), "utf8");
  const middleware = readFileSync(join(root, "middleware.ts"), "utf8");
  const switcher = readFileSync(join(root, "app/components/ProductSwitcher.tsx"), "utf8");
  assert.match(page, /Authentication \/ product access/);
  assert.match(page, /Master login \/ access/);
  assert.match(page, /Master always has BI \+ CRM \+ Collections/);
  assert.match(page, /PRODUCT_ACCESS_IDS/);
  assert.match(page, /locked/);
  assert.match(middleware, /gatedProductIdForPath/);
  assert.match(middleware, /canAccessProduct/);
  assert.doesNotMatch(middleware, /isMasterOnlyAppPath/);
  assert.match(switcher, /allowedProducts/);
  assert.match(readFileSync(join(root, "app/bi/layout.tsx"), "utf8"), /requireProductPage\("bi"\)/);
  assert.match(readFileSync(join(root, "app/crm/layout.tsx"), "utf8"), /requireProductPage\("crm"\)/);
  assert.match(readFileSync(join(root, "app/collections/layout.tsx"), "utf8"), /requireProductPage\("collections"\)/);
});
