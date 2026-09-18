import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEMO_COMPANY_NAME,
  DEMO_COMPANY_SHORT,
  applyDemoOverlay,
  demoEnabledFromUser,
  demoHash,
  overlayBookModeLabel,
  overlayContactName,
  overlayContactParts,
  overlayCustomerName,
  overlaySalesmanCode,
  overlaySalesmanName,
  overlaySisterCompany,
  overlayTenantLabel,
} from "./overlay";

test("demo company is Mike's Supply House, never Northline", function () {
  assert.equal(DEMO_COMPANY_NAME, "Mike's Supply House");
  assert.equal(DEMO_COMPANY_SHORT, "MSH");
  assert.equal(DEMO_COMPANY_NAME.indexOf("Northline"), -1);
  const src = readFileSync(join(process.cwd(), "app/lib/demo/overlay.ts"), "utf8");
  assert.equal(src.indexOf("Northline"), -1);
});

test("Master-only gate: demoMode is ignored unless isMaster", function () {
  assert.equal(demoEnabledFromUser(null), false);
  assert.equal(demoEnabledFromUser({ isMaster: false, demoMode: true }), false);
  assert.equal(demoEnabledFromUser({ isMaster: true, demoMode: false }), false);
  assert.equal(demoEnabledFromUser({ isMaster: true, demoMode: true }), true);
  assert.equal(demoEnabledFromUser({ is_master: true, demoMode: true }), true);
});

test("same real id always maps to the same fictional customer", function () {
  const a = overlayCustomerName("cust-100");
  const b = overlayCustomerName("cust-100");
  const c = overlayCustomerName("CUST-100");
  const other = overlayCustomerName("cust-101");
  assert.equal(a, b);
  assert.equal(a, c);
  assert.notEqual(a, other);
  assert.match(a, /^(Alder|Beacon|Cedar|Dover|Elm|Flint|Grove|Harbor|Ivory|Juniper|Keel|Lumen|Maple|Oak|Pine|Quarry|Ridge|Stone|Timber|Umber|Vale|Willow|York) /);
  assert.equal(a.indexOf("Y&B"), -1);
});

test("contact and salesman overlays are deterministic and distinct", function () {
  assert.equal(overlayContactName("c1"), overlayContactName("c1"));
  assert.notEqual(overlayContactName("c1"), overlayContactName("c2"));
  const parts = overlayContactParts("c1");
  assert.equal(parts.name, parts.firstName + " " + parts.lastName);
  assert.equal(overlaySalesmanName("CT"), overlaySalesmanName("ct"));
  assert.notEqual(overlaySalesmanName("CT"), overlaySalesmanName("DMB"));
  assert.equal(overlaySalesmanCode("CT").slice(0, 3), "MSH");
  assert.equal(overlaySalesmanCode("*"), "*");
  assert.equal(overlaySalesmanName("all"), "all");
});

test("hash is stable for the same key", function () {
  assert.equal(demoHash("cust:abc"), demoHash("cust:abc"));
  assert.notEqual(demoHash("cust:abc"), demoHash("cust:abd"));
});

test("tenant chrome uses Mike's Supply House when demo is on", function () {
  assert.equal(overlayTenantLabel(true, "Y&B"), DEMO_COMPANY_NAME);
  assert.equal(overlayTenantLabel(false, "Y&B"), "Y&B");
  assert.equal(overlaySisterCompany("t-1"), overlaySisterCompany("t-1"));
  assert.notEqual(overlaySisterCompany("t-1"), overlaySisterCompany("t-2"));
});

test("salesperson book-mode badge overlays Inform codes only", function () {
  assert.equal(overlayBookModeLabel("Master · all"), "Master · all");
  assert.equal(overlayBookModeLabel("Manager · full book"), "Manager · full book");
  const overlaid = overlayBookModeLabel("Salesperson · CT+H");
  assert.match(overlaid, /^Salesperson · MSH[A-Z]{2}\+MSH[A-Z]{2}$/);
  assert.equal(overlaid.indexOf("CT"), -1);
});

test("applyDemoOverlay rewrites identity fields and leaves dollars and ids", function () {
  const payload = applyDemoOverlay({
    accounts: [
      {
        nteCustomerId: "n1",
        name: "Acme Supply",
        accountNumber: "A100",
        salesman: "CT",
        phone: "555-0100",
      },
    ],
    customers: [{ id: "C9", name: "Beta Co", invoiceCount: 2, balance: 440.5, invoices: [] }],
    contact: {
      id: "p1",
      firstName: "Pat",
      lastName: "Lee",
      name: "Pat Lee",
      contactName: "Pat Lee",
      accountName: "Acme Supply",
      nteCustomerId: "n1",
      email: "pat@acme.test",
    },
    letterhead: { senderName: "Y&B", logoUrl: "https://cdn.example/x.png" },
    salesmen: ["CT", "DMB"],
    selectedSalesman: "CT",
    kpis: { sales: 128000.25, gp: 41000 },
  });

  assert.equal(payload.accounts[0].nteCustomerId, "n1");
  assert.equal(payload.accounts[0].accountNumber, "A100");
  assert.equal(payload.accounts[0].phone, "555-0100");
  assert.notEqual(payload.accounts[0].name, "Acme Supply");
  assert.equal(payload.accounts[0].name, overlayCustomerName("n1"));
  assert.equal(payload.accounts[0].salesman, overlaySalesmanName("CT"));
  assert.equal(payload.customers[0].balance, 440.5);
  assert.equal(payload.customers[0].name, overlayCustomerName("C9"));
  assert.equal(payload.contact.firstName, overlayContactParts("p1").firstName);
  assert.equal(payload.contact.lastName, overlayContactParts("p1").lastName);
  assert.equal(payload.contact.accountName, overlayCustomerName("n1"));
  assert.equal(payload.contact.email, "pat@acme.test");
  assert.equal(payload.letterhead.senderName, DEMO_COMPANY_NAME);
  assert.deepEqual(payload.salesmen, ["CT", "DMB"]);
  assert.equal(payload.selectedSalesman, "CT");
  assert.equal(payload.kpis.sales, 128000.25);
});

test("360 identity overlays customer vs salesman without touching grades", function () {
  const customer = applyDemoOverlay({
    identity: { cust: "1001", name: "Real Co", salesman: "Dana Miles", branch: "ATL", letter: "A", letterLabel: "Strong" },
  });
  assert.equal(customer.identity.cust, "1001");
  assert.equal(customer.identity.name, overlayCustomerName("1001"));
  assert.equal(customer.identity.salesman, overlaySalesmanName("Dana Miles"));
  assert.equal(customer.identity.letter, "A");

  const salesman = applyDemoOverlay({
    identity: { name: "Dana Miles", code: "CT", letter: "B", letterLabel: "Watch" },
  });
  assert.equal(salesman.identity.name, overlaySalesmanName("CT"));
  assert.equal(salesman.identity.code, overlaySalesmanCode("CT"));
  assert.equal(salesman.identity.letter, "B");
});

test("AR / collections customer field overlays; account numbers stay", function () {
  const ar = applyDemoOverlay({
    rows: [{ customer: "Young Electric", custNum: "4401", salesman: "CT", balance: 88.2 }],
  });
  assert.equal(ar.rows[0].custNum, "4401");
  assert.equal(ar.rows[0].balance, 88.2);
  assert.equal(ar.rows[0].customer, overlayCustomerName("4401"));
  assert.equal(ar.rows[0].salesman, overlaySalesmanName("CT"));
  assert.notEqual(ar.rows[0].customer, "Young Electric");
});

test("scorecard keeps salesman filter key and overlays name/code", function () {
  const payload = applyDemoOverlay({
    salespeople: [{ salesman: "CT", name: "Dana Miles", code: "CT", sales: 12, score: 71 }],
    selected: { salesman: "CT", name: "Dana Miles", code: "CT", score: 71, ytd: 900 },
  });
  assert.equal(payload.salespeople[0].salesman, "CT");
  assert.equal(payload.salespeople[0].name, overlaySalesmanName("CT"));
  assert.equal(payload.salespeople[0].code, overlaySalesmanCode("CT"));
  assert.equal(payload.selected.salesman, "CT");
  assert.equal(payload.selected.name, overlaySalesmanName("CT"));
  assert.equal(payload.salespeople[0].sales, 12);
});

test("invoice variance parent by overlays row names and leaves ids", function () {
  const customers = applyDemoOverlay({
    by: "customer",
    rows: [{ id: "1001", name: "Young Electric", current: 10, prior: 8, invoices: 2 }],
  });
  assert.equal(customers.rows[0].id, "1001");
  assert.equal(customers.rows[0].name, overlayCustomerName("1001"));
  assert.equal(customers.rows[0].current, 10);

  const salesmen = applyDemoOverlay({
    by: "salesman",
    rows: [{ id: "Dana Miles", name: "Dana Miles", current: 10, prior: 8, invoices: 2 }],
  });
  assert.equal(salesmen.rows[0].id, "Dana Miles");
  assert.equal(salesmen.rows[0].name, overlaySalesmanName("Dana Miles"));
});

test("inactivity exceptions hide username and slsman codes", function () {
  const payload = applyDemoOverlay({
    inactive: [{ userId: "u1", username: "dmiles", slsman: ["CT", "H"] }],
  });
  assert.equal(payload.inactive[0].userId, "u1");
  assert.equal(payload.inactive[0].username, overlaySalesmanName("dmiles"));
  assert.deepEqual(payload.inactive[0].slsman, [overlaySalesmanCode("CT"), overlaySalesmanCode("H")]);
});

test("sales chart keeps drill key when a display name is present", function () {
  const payload = applyDemoOverlay({
    salesman: "Dana Miles",
    name: "Dana Miles",
    total: 5000,
    count: 3,
  });
  assert.equal(payload.salesman, "Dana Miles");
  assert.equal(payload.name, overlaySalesmanName("Dana Miles"));
  assert.equal(payload.total, 5000);
});

test("Master chrome ships Demo toggle and Mike's Supply House wordmark", function () {
  const root = process.cwd();
  const chrome = readFileSync(join(root, "app/components/CrmChrome.tsx"), "utf8");
  const sidebar = readFileSync(join(root, "app/components/Sidebar.tsx"), "utf8");
  const collections = readFileSync(join(root, "app/components/CollectionsShell.tsx"), "utf8");
  const controls = readFileSync(join(root, "app/components/DemoModeControls.tsx"), "utf8");
  const auth = readFileSync(join(root, "auth.ts"), "utf8");
  assert.match(controls, /Mike(?:'s|&apos;s) Supply House/);
  assert.match(controls, /demo-mode-badge/);
  assert.match(controls, /demo-mode-toggle/);
  assert.match(chrome, /DemoChromeCluster/);
  assert.match(sidebar, /DemoChromeCluster/);
  assert.match(collections, /DemoChromeCluster/);
  assert.match(auth, /resolveMasterDemoMode/);
  assert.match(auth, /writeDemoCookie/);
  assert.doesNotMatch(controls + chrome + sidebar + collections, /Northline/);
  assert.doesNotMatch(controls, /Y&B/);
  assert.doesNotMatch(controls, /commission/i);
  assert.match(controls, /isolate/);
  assert.match(controls, /z-30/);
  assert.match(controls, /layout\?: "inline" \| "rail"/);
  assert.match(sidebar, /layout="rail"/);
  assert.match(collections, /layout="rail"/);
  assert.match(sidebar, /flex flex-col gap-2[\s\S]*?DemoChromeCluster compact layout="rail"/);
  assert.match(collections, /flex flex-col gap-2[\s\S]*?DemoChromeCluster compact layout="rail"/);
});

test("Filters group summary overlays tenant name while Demo is on", function () {
  const filters = readFileSync(join(process.cwd(), "app/components/SidebarFilters.tsx"), "utf8");
  assert.match(filters, /tenantOptionLabel\(currentTenant, demoMode, selectedTenantId\)/);
  assert.match(filters, /demoMode\s*\?\s*DEMO_COMPANY_NAME/);
  assert.match(filters, /demoMode \? overlaySalesmanName\(selectedSalesman\) : selectedSalesman/);
});

test("AR overdue grain overlays customer names", function () {
  const payload = applyDemoOverlay({
    overdue: [{ name: "Young Electric", total: 1200, count: 3, pct: 40 }],
  });
  assert.equal(payload.overdue[0].name, overlayCustomerName("Young Electric"));
  assert.equal(payload.overdue[0].total, 1200);
});

test("identity-bearing list APIs use demoJson", function () {
  const root = process.cwd();
  const files = [
    "app/api/sales/route.ts",
    "app/api/customer-scorecard/route.ts",
    "app/api/salesperson-scorecard/route.ts",
    "app/api/invoice/variance/route.ts",
    "app/api/quotes/customers/route.ts",
    "app/api/ar/open/route.ts",
    "app/api/drilldown/route.ts",
    "app/api/returns/lines/route.ts",
    "app/api/collections/tasks/route.ts",
    "app/api/collections/over-promise/route.ts",
    "app/lib/collections/agingApi.ts",
    "app/api/crm/exceptions/inactivity/route.ts",
    "app/api/crm/orders/[id]/route.ts",
    "app/api/crm/opportunities/[id]/route.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    const src = readFileSync(join(root, files[i]), "utf8");
    assert.match(src, /demoJson/, files[i] + " must return demoJson");
  }
});

test("demo overlay never ALTERs warehouse tables", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/demo/overlay.ts"), "utf8");
  assert.doesNotMatch(src, /ALTER\s+TABLE/i);
  assert.doesNotMatch(src, /CREATE\s+TABLE/i);
  assert.doesNotMatch(src, /ALTER\s+TABLE\s+(?:public\.)?nte_/i);
});
