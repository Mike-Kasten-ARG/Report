import assert from "node:assert/strict";
import { test } from "node:test";
import { CRM_ROLES_SETUP_ERROR } from "./crmRolesStore";
import { CRM_ROLES_SETUP_PUBLIC, CRM_SALESMAN_SETUP_PUBLIC, crmMasterClientErrorResponse } from "./crmMasterHttp";
import { CRM_SALESMAN_WRITE_ERROR } from "./crmSalesmanAdmin";
import { PRODUCT_ACCESS_SETUP_PUBLIC, managedTenantErrorResponse } from "./managedTenantHttp";
import { PRODUCT_ACCESS_SETUP_ERROR } from "./productAccessStore";
import {
  TENANT_SLUG_SPACES,
  TENANT_SLUG_TAKEN,
  TENANT_TAG_HAS_DATA,
  TENANTS_WRITE_SETUP_PUBLIC,
  tenantsWriteSetupError,
} from "./tenantMaster";
import { INTERNAL_ERROR_CODE, INTERNAL_ERROR_MESSAGE } from "../http/internalError";

const SQL = "relation public.nte_invoice_h does not exist LEAK-SQL-STACK at Object.query";

async function readJson(res: Response) {
  return res.json() as Promise<{ error?: string; code?: string }>;
}

test("crm master catch keeps validation 400s and hides SQL", async function () {
  const required = crmMasterClientErrorResponse(new Error("userId is required"), "master-settings/crm-salesman");
  const requiredBody = await readJson(required);
  assert.equal(required.status, 400);
  assert.equal(requiredBody.error, "userId is required");

  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const leaked = crmMasterClientErrorResponse(new Error(SQL), "master-settings/crm-salesman");
    const body = await readJson(leaked);
    assert.equal(leaked.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
    assert.equal(JSON.stringify(body).indexOf(SQL) < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("managed tenant catch keeps curated 400s and hides SQL", async function () {
  const dup = managedTenantErrorResponse(
    new Error("A tenant with that company tag or slug already exists"),
    "admin/tenants"
  );
  const dupBody = await readJson(dup);
  assert.equal(dup.status, 400);
  assert.equal(dupBody.error, "A tenant with that company tag or slug already exists");

  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const leaked = managedTenantErrorResponse(new Error(SQL), "admin/tenants");
    const body = await readJson(leaked);
    assert.equal(leaked.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(JSON.stringify(body).indexOf(SQL) < 0, true);
  } finally {
    console.error = original;
  }
});

test("empty tenant PATCH is 400 name, slug, companyTag, active, or products is required", async function () {
  const res = managedTenantErrorResponse(
    new Error("name, slug, companyTag, active, or products is required"),
    "admin/tenants/id"
  );
  const body = await readJson(res);
  assert.equal(res.status, 400);
  assert.equal(body.error, "name, slug, companyTag, active, or products is required");
  assert.equal(body.code, undefined);
});

test("products is required stays a tenant 400", async function () {
  const res = managedTenantErrorResponse(new Error("products is required"), "admin/tenants/id");
  const body = await readJson(res);
  assert.equal(res.status, 400);
  assert.equal(body.error, "products is required");
});

test("slug taken and tag-has-data stay curated 400s without internals", async function () {
  const spaces = managedTenantErrorResponse(new Error(TENANT_SLUG_SPACES), "admin/tenants/id");
  const spacesBody = await readJson(spaces);
  assert.equal(spaces.status, 400);
  assert.equal(spacesBody.error, TENANT_SLUG_SPACES);

  const slug = managedTenantErrorResponse(new Error(TENANT_SLUG_TAKEN), "admin/tenants/id");
  const slugBody = await readJson(slug);
  assert.equal(slug.status, 400);
  assert.equal(slugBody.error, TENANT_SLUG_TAKEN);

  const tag = managedTenantErrorResponse(new Error(TENANT_TAG_HAS_DATA), "admin/tenants/id");
  const tagBody = await readJson(tag);
  assert.equal(tag.status, 400);
  assert.equal(tagBody.error, TENANT_TAG_HAS_DATA);
  assert.equal(String(tagBody.error).indexOf("nte_") < 0, true);
});

test("tenant GRANT setup is 503 curated copy without extra SQL", async function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const write = managedTenantErrorResponse(new Error(tenantsWriteSetupError(new Error(SQL))), "admin/tenants");
    const writeBody = await readJson(write);
    assert.equal(write.status, 503);
    assert.equal(writeBody.error, TENANTS_WRITE_SETUP_PUBLIC);
    assert.equal(String(writeBody.error).indexOf(SQL) < 0, true);

    const products = managedTenantErrorResponse(
      new Error(PRODUCT_ACCESS_SETUP_ERROR + " " + SQL),
      "admin/tenants"
    );
    const productsBody = await readJson(products);
    assert.equal(products.status, 503);
    assert.equal(productsBody.error, PRODUCT_ACCESS_SETUP_PUBLIC);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});

test("unknown tenant throws including sql.transaction stay 500", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    const res = managedTenantErrorResponse(new Error("sql.transaction is required"), "admin/tenants/id");
    const body = await readJson(res);
    assert.equal(res.status, 500);
    assert.equal(body.error, INTERNAL_ERROR_MESSAGE);
    assert.equal(body.code, INTERNAL_ERROR_CODE);
  } finally {
    console.error = original;
  }
});

test("GET and PATCH agree: User is not on this tenant is 403", async function () {
  const res = crmMasterClientErrorResponse(new Error("User is not on this tenant"), "admin/crm-users/id");
  const body = await readJson(res);
  assert.equal(res.status, 403);
  assert.equal(body.error, "User is not on this tenant");
  assert.equal(body.code, undefined);
});

test("crm master GRANT setup is 503 curated copy without extra SQL", async function () {
  const logged: unknown[] = [];
  const original = console.error;
  console.error = function () {
    logged.push(Array.prototype.slice.call(arguments));
  };
  try {
    const roles = crmMasterClientErrorResponse(
      new Error(CRM_ROLES_SETUP_ERROR + " " + SQL),
      "master-settings/crm-salesman"
    );
    const rolesBody = await readJson(roles);
    assert.equal(roles.status, 503);
    assert.equal(rolesBody.error, CRM_ROLES_SETUP_PUBLIC);
    assert.equal(String(rolesBody.error).indexOf(SQL) < 0, true);

    const write = crmMasterClientErrorResponse(
      new Error(CRM_SALESMAN_WRITE_ERROR + " " + SQL),
      "master-settings/crm-salesman"
    );
    const writeBody = await readJson(write);
    assert.equal(write.status, 503);
    assert.equal(writeBody.error, CRM_SALESMAN_SETUP_PUBLIC);
    assert.equal(JSON.stringify(writeBody).indexOf(SQL) < 0, true);
    assert.ok(logged.length >= 1);
  } finally {
    console.error = original;
  }
});
