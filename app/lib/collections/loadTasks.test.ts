/**
 * Loader-level Task List: real loadCollectionTasks, SQL/store only mocked.
 */
import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { buildTenantScope } from "../tenant-scope";
import type { CollectionsAgingInvoice } from "./aging";
import type { EligibleInvoiceLoadResult } from "./eligibleInvoices";
import type { FollowUpRow } from "./followUpStore";

const AA_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const AA = { id: AA_ID, tag: "aa", name: "AA" };
const FOLLOW_UP_AT = "2026-09-18";
const OWNER = "Pat";

const taggedAgingInvoice: CollectionsAgingInvoice = {
  invoiceNum: "AA-1001",
  invoiceDate: "2026-08-01",
  dueDate: "2026-08-15",
  dueDateUnknown: false,
  daysPastDue: 40,
  overdue: true,
  bucketId: "30-60",
  customerKey: "1001",
  customerName: "Shared Co",
  tenantTag: "aa",
  balance: 40,
  totalAmount: 40,
  terms: "N30",
  branch: "DAL",
  salesman: "CT",
  custPo: "",
  letterAssignment: null,
};

const agingBook: EligibleInvoiceLoadResult = {
  invoices: [taggedAgingInvoice],
  totals: {
    balance: 40,
    invoiceCount: 1,
    customerCount: 1,
    overdueBalance: 40,
    overdueInvoiceCount: 1,
    unknownDueDateBalance: 0,
    unknownDueDateInvoices: 0,
  },
  asOf: "2026-09-30",
  source: "eligible-open-ar",
  note: "test",
  truncated: false,
};

const storedFollowUp: FollowUpRow = {
  taskId: "cust:1001",
  followUpAt: FOLLOW_UP_AT,
  customerName: "Shared Co",
  source: "task",
};

const eligibleBox: { impl: () => Promise<EligibleInvoiceLoadResult> } = {
  impl: async function () {
    return agingBook;
  },
};

mock.module(new URL("./loadEligibleInvoices.ts", import.meta.url).href, {
  namedExports: {
    loadEligibleOpenArInvoices: function () {
      return eligibleBox.impl();
    },
  },
});

mock.module(new URL("./followUpStore.ts", import.meta.url).href, {
  namedExports: {
    loadFollowUpRows: async function () {
      return [storedFollowUp];
    },
  },
});

mock.module(new URL("./assignmentStore.ts", import.meta.url).href, {
  namedExports: {
    loadAssignmentMap: async function () {
      return { "1001": OWNER };
    },
  },
});

let loadCollectionTasks: typeof import("./loadTasks").loadCollectionTasks;

before(async function () {
  ({ loadCollectionTasks } = await import("./loadTasks.ts"));
});

test("single-tenant loader stamps an old-format follow-up onto a tagged aging row", async function () {
  const scope = buildTenantScope({
    tenants: [AA],
    salesmanByTenant: { aa: null },
    mode: "single",
  });
  assert.equal(scope.mode, "single");
  const loaded = await loadCollectionTasks({
    companyTag: "aa",
    tenantTags: scope.tenantTags,
    scope: scope,
    tenantId: scope.tenantIds,
  });
  assert.equal(loaded.tasks.length, 1, JSON.stringify(loaded.tasks));
  assert.equal(loaded.tasks[0].id, "cust:1001");
  assert.equal(loaded.tasks[0].customerKey, "1001");
  assert.equal(loaded.tasks[0].followUpAt, FOLLOW_UP_AT);
  assert.equal(loaded.tasks[0].owner, OWNER);
  assert.equal(loaded.tasks[0].source, "ar-aging");
});

test("loadCollectionTasks SQL sentinel never appears in the 200 error field", async function () {
  const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
  eligibleBox.impl = async function () {
    throw new Error(SENTINEL);
  };
  const original = console.error;
  console.error = function () {};
  try {
    const scope = buildTenantScope({
      tenants: [AA],
      salesmanByTenant: { aa: null },
      mode: "single",
    });
    const loaded = await loadCollectionTasks({
      companyTag: "aa",
      tenantTags: scope.tenantTags,
      scope: scope,
      tenantId: scope.tenantIds,
    });
    const dumped = JSON.stringify(loaded);
    assert.equal(loaded.agingUnavailable, true);
    assert.equal(loaded.error, "Failed to load eligible open AR invoices.");
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("SELECT") < 0, true);
  } finally {
    console.error = original;
    eligibleBox.impl = async function () {
      return agingBook;
    };
  }
});
