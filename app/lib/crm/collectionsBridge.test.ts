import test from "node:test";
import assert from "node:assert/strict";
import {
  CRM_COLLECTIONS_AGING_HREF,
  CRM_COLLECTIONS_PROMISE_SUMMARY_PATH,
  CRM_COLLECTIONS_TASK_LIST_HREF,
  crmCollectionsAgingHref,
  crmCollectionsCustomerId,
  crmCollectionsLettersHref,
  crmCollectionsPromiseSummaryHref,
  crmCollectionsTaskListHref,
  parseCrmCollectionsPtpCounts,
} from "./collectionsBridge";

test("Collections customer id is cust_num / inform_customer_id, never nteCustomerId", function () {
  assert.equal(crmCollectionsCustomerId({ informCustomerId: "1001", accountNumber: "A-9" }), "1001");
  assert.equal(crmCollectionsCustomerId({ informCustomerId: "", accountNumber: "C9" }), "C9");
  assert.equal(crmCollectionsCustomerId({ informCustomerId: "Unknown" }), "");
  assert.equal(crmCollectionsCustomerId({ informCustomerId: "  " }), "");
  assert.equal(crmCollectionsCustomerId("1001"), "1001");
  assert.equal(crmCollectionsCustomerId(null), "");
});

test("Account detail deep-links Aging homepage, Letters customer, and Task List", function () {
  assert.equal(CRM_COLLECTIONS_AGING_HREF, "/collections/homepage");
  assert.equal(crmCollectionsAgingHref(), "/collections/homepage");
  assert.equal(CRM_COLLECTIONS_TASK_LIST_HREF, "/collections/task-list");
  assert.equal(crmCollectionsTaskListHref(), "/collections/task-list");
  assert.equal(crmCollectionsLettersHref({ customerId: "1001" }), "/collections/letters?customer=1001");
  assert.equal(
    crmCollectionsLettersHref({ customerId: "1001", bucket: "90-120" }),
    "/collections/letters?bucket=90-120&customer=1001"
  );
  assert.equal(
    crmCollectionsLettersHref({ customerId: "C9", bucket: "120+" }),
    "/collections/letters?bucket=120%2B&customer=C9"
  );
  assert.equal(crmCollectionsLettersHref({ customerId: "1001", bucket: "current" }), "/collections/letters?customer=1001");
  assert.equal(crmCollectionsLettersHref({ customerId: "Unknown" }), "/collections/letters");
  assert.equal(crmCollectionsLettersHref({}), "/collections/letters");
});

test("Open PTP reads GET /api/collections/promises/summary?customerId=", function () {
  assert.equal(CRM_COLLECTIONS_PROMISE_SUMMARY_PATH, "/api/collections/promises/summary");
  assert.equal(
    crmCollectionsPromiseSummaryHref("1001"),
    "/api/collections/promises/summary?customerId=1001"
  );
  assert.equal(crmCollectionsPromiseSummaryHref(""), "/api/collections/promises/summary");
  assert.equal(
    crmCollectionsPromiseSummaryHref("Acme / East"),
    "/api/collections/promises/summary?customerId=Acme%20%2F%20East"
  );
});

test("parseCrmCollectionsPtpCounts uses byCustomerId openPromiseCount / brokenPromiseCount", function () {
  const payload = {
    customers: [
      {
        customerId: "1001",
        openPromiseCount: 2,
        brokenPromiseCount: 1,
        pauseChase: true,
      },
    ],
    byCustomerId: {
      "1001": {
        customerId: "1001",
        openPromiseCount: 2,
        brokenPromiseCount: 1,
        pauseChase: true,
      },
    },
  };
  assert.deepEqual(parseCrmCollectionsPtpCounts(payload, "1001"), {
    customerId: "1001",
    openPromiseCount: 2,
    brokenPromiseCount: 1,
    pauseChase: true,
  });
  assert.deepEqual(parseCrmCollectionsPtpCounts(payload, "missing"), null);
  assert.equal(parseCrmCollectionsPtpCounts({ promises: [{ customerId: "1001" }] }, "1001"), null);
  assert.deepEqual(
    parseCrmCollectionsPtpCounts(
      {
        customers: [{ customerId: "C9", openPromiseCount: 0, brokenPromiseCount: 3 }],
      },
      "C9"
    ),
    {
      customerId: "C9",
      openPromiseCount: 0,
      brokenPromiseCount: 3,
      pauseChase: false,
    }
  );
});
