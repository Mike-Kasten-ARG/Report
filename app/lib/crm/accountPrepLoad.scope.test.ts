import assert from "node:assert/strict";
import { before, test } from "node:test";
import { mock } from "node:test";
import type { CrmAccount } from "./accountsModel";
import type { CrmBookScope } from "../auth/crmRoles";

const TENANT_A = "57baba9b-11f3-4fb2-af43-a0354a48421b";
const CUST_NUM = "1001";
const BOOK_ACCOUNT: CrmAccount = {
  nteCustomerId: "15f130a1-65a2-45c3-8368-7c6f2acca868",
  name: "Acme",
  accountNumber: CUST_NUM,
  informCustomerId: CUST_NUM,
  status: "Active",
  phone: "",
  email: "",
  creditHold: false,
};

const accountLookups: unknown[] = [];
const listLookups: unknown[] = [];

mock.module(new URL("./accounts.ts", import.meta.url).href, {
  namedExports: {
    getCrmAccount: async function (opts: unknown) {
      accountLookups.push(opts);
      return BOOK_ACCOUNT;
    },
    listCrmAccounts: async function (opts: unknown) {
      listLookups.push(opts);
      return [BOOK_ACCOUNT];
    },
  },
});

let prepLoad: typeof import("./accountPrepLoad.ts");

before(async function () {
  prepLoad = await import("./accountPrepLoad.ts");
});

test("resolveCrmPrepAccount returns null when scope is missing and does not look up accounts", async function () {
  accountLookups.length = 0;
  listLookups.length = 0;
  const row = await prepLoad.resolveCrmPrepAccount({
    tenantId: TENANT_A,
    companyTag: "yb",
    accountId: CUST_NUM,
    demoMode: false,
    scope: null as unknown as CrmBookScope,
  });
  assert.equal(row, null);
  assert.equal(accountLookups.length, 0);
  assert.equal(listLookups.length, 0);
});
