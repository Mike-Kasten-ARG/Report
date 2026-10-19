import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { rowDrilldownHref, rowDrilldownQuery } from "./rowDrilldown";

test("combined AR open row drill href includes tenant= on the URL itself", function () {
  const cpg = rowDrilldownHref(
    { grain: "invoices", dash: "ar-open" },
    { invoiceNum: "325478", tenant: "cpg" }
  );
  assert.ok(cpg);
  assert.match(cpg, /\/ar-ap-dash\/drilldown/);
  assert.match(cpg, /metric=lines/);
  assert.match(cpg, /invoice=325478/);
  assert.match(cpg, /dash=ar-open/);
  assert.match(cpg, /[?&]tenant=cpg(?:&|$)/);
  assert.doesNotMatch(cpg, /tenant=all/);

  const bf = rowDrilldownHref(
    { grain: "invoices", dash: "ar-open" },
    { invoiceNum: "609269", tenantTag: "bf" }
  );
  assert.ok(bf);
  assert.match(bf, /invoice=609269/);
  assert.match(bf, /[?&]tenant=bf(?:&|$)/);
});

test("combined AR paid row drill href includes tenant= on the URL itself", function () {
  const cpg = rowDrilldownHref(
    { grain: "invoices", dash: "ar-paid" },
    { invoiceNum: "325478", tenant: "cpg" }
  );
  assert.ok(cpg);
  assert.match(cpg, /\/ar-ap-dash\/drilldown/);
  assert.match(cpg, /metric=lines/);
  assert.match(cpg, /invoice=325478/);
  assert.match(cpg, /dash=ar-paid/);
  assert.match(cpg, /[?&]tenant=cpg(?:&|$)/);

  const bf = rowDrilldownHref(
    { grain: "invoices", dash: "ar-paid" },
    { invoiceNum: "609269", tenant: "bf" }
  );
  assert.ok(bf);
  assert.match(bf, /invoice=609269/);
  assert.match(bf, /[?&]tenant=bf(?:&|$)/);
});

test("combined invoice-dash row drill href includes tenant= on the URL itself", function () {
  const cpg = rowDrilldownHref(
    { grain: "invoices", dash: "invoice" },
    { invoiceNum: "P22174", tenant: "cpg" }
  );
  assert.ok(cpg);
  assert.match(cpg, /\/invoice-dash\/drilldown/);
  assert.match(cpg, /metric=lines/);
  assert.match(cpg, /invoice=P22174/);
  assert.match(cpg, /[?&]tenant=cpg(?:&|$)/);
  assert.doesNotMatch(cpg, /tenant=all/);

  const bf = rowDrilldownHref(
    { grain: "invoices" },
    { invoiceNum: "628357", tenantTag: "BF" }
  );
  assert.ok(bf);
  assert.match(bf, /\/invoice-dash\/drilldown/);
  assert.match(bf, /invoice=628357/);
  assert.match(bf, /[?&]tenant=bf(?:&|$)/);
});

test("single-mode AR and invoice row drills have no tenant=", function () {
  const arOpen = rowDrilldownHref(
    { grain: "invoices", dash: "ar-open" },
    { invoiceNum: "325478" }
  );
  assert.ok(arOpen);
  assert.match(arOpen, /\/ar-ap-dash\/drilldown/);
  assert.match(arOpen, /invoice=325478/);
  assert.doesNotMatch(arOpen, /tenant=/);

  const arPaid = rowDrilldownHref(
    { grain: "invoices", dash: "ar-paid" },
    { invoiceNum: "609269", name: "Acme" }
  );
  assert.ok(arPaid);
  assert.doesNotMatch(arPaid, /tenant=/);

  const invoice = rowDrilldownHref(
    { grain: "invoices", dash: "invoice" },
    { invoiceNum: "P22174" }
  );
  assert.ok(invoice);
  assert.match(invoice, /\/invoice-dash\/drilldown/);
  assert.doesNotMatch(invoice, /tenant=/);

  const query = rowDrilldownQuery({ grain: "invoices", dash: "ar-open" }, { invoiceNum: "1" });
  assert.deepEqual(query, { dash: "ar-open", metric: "lines", invoice: "1" });
});

test("RawDataPage and DataTable stamp row tenant on drill hrefs", function () {
  const raw = readFileSync("app/components/RawDataPage.tsx", "utf8");
  assert.match(raw, /rowDrilldownQuery/);
  const table = readFileSync("app/components/DataTable.tsx", "utf8");
  assert.match(table, /withRowTenant/);
});
