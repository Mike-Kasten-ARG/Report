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

test("applyDemoOverlay covers aging, scorecard, AR, and opportunity titles", function () {
  const aging = applyDemoOverlay({
    customers: [
      {
        customerKey: "C100",
        customerName: "Young & Bros Electric",
        salesman: "Dana Miles",
        balance: 880.25,
        invoiceCount: 3,
        invoices: [],
      },
    ],
  });
  assert.equal(aging.customers[0].customerKey, "C100");
  assert.equal(aging.customers[0].balance, 880.25);
  assert.equal(aging.customers[0].customerName, overlayCustomerName("C100"));
  assert.equal(aging.customers[0].salesman, overlaySalesmanName("Dana Miles"));
  assert.equal(aging.customers[0].customerName.indexOf("Young"), -1);

  const scorecard = applyDemoOverlay({
    customers: [{ cust: "4401", name: "Real Supply", sales: 12000 }],
    selected: { salesman: "Pat Lee", name: "Pat Lee", code: "CT", sales: 9900 },
  });
  assert.equal(scorecard.customers[0].cust, "4401");
  assert.equal(scorecard.customers[0].name, overlayCustomerName("4401"));
  assert.equal(scorecard.selected.name, overlaySalesmanName("CT"));
  assert.equal(scorecard.selected.salesman, overlaySalesmanName("Pat Lee"));
  assert.equal(scorecard.selected.code, overlaySalesmanCode("CT"));
  assert.equal(scorecard.selected.sales, 9900);

  const ar = applyDemoOverlay({
    invoices: [{ customer: "Acme Lighting", customerId: "A1", balance: 40, invoiceNum: "INV-9" }],
  });
  assert.equal(ar.invoices[0].customer, overlayCustomerName("A1"));
  assert.equal(ar.invoices[0].invoiceNum, "INV-9");

  const opp = applyDemoOverlay({
    opportunity: {
      id: "opp-1",
      name: "Acme Lighting lighting upgrade",
      accountName: "Acme Lighting",
      nteCustomerId: "n9",
      stage: "Quote",
      amount: 2500,
    },
  });
  assert.equal(opp.opportunity.nteCustomerId, "n9");
  assert.equal(opp.opportunity.accountName, overlayCustomerName("n9"));
  assert.equal(opp.opportunity.name.indexOf("Acme Lighting"), -1);
  assert.match(opp.opportunity.name, /lighting upgrade$/);
  assert.equal(opp.opportunity.amount, 2500);
  assert.equal(opp.opportunity.stage, "Quote");
});

test("applyDemoOverlay strips Y&B brand tokens from prose", function () {
  const ask = applyDemoOverlay({
    answer: "Y&B YTD sales are $12.8M versus last year.",
    sources: ["Warehouse invoice header"],
  });
  assert.equal(ask.answer.indexOf("Y&B"), -1);
  assert.match(ask.answer, /Mike's Supply House/);
  assert.match(ask.answer, /\$12\.8M/);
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

test("filter customer string arrays stay real; overdue display names overlay", function () {
  const payload = applyDemoOverlay({
    customers: ["Acme Lighting", "Beta Co"],
    selectedCustomer: "Acme Lighting",
    overdue: [{ name: "Acme Lighting", total: 88.5, count: 2, pct: 40 }],
  });
  assert.deepEqual(payload.customers, ["Acme Lighting", "Beta Co"]);
  assert.equal(payload.selectedCustomer, "Acme Lighting");
  assert.equal(payload.overdue[0].name, overlayCustomerName("Acme Lighting"));
  assert.equal(payload.overdue[0].total, 88.5);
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
  assert.match(controls, /demo-mode-rail/);
  assert.match(controls, /DemoSidebarSlot/);
  assert.match(chrome, /DemoChromeCluster/);
  assert.match(sidebar, /DemoSidebarSlot/);
  assert.match(sidebar, /compactMark/);
  assert.doesNotMatch(sidebar, /ProductSwitcher[\s\S]{0,180}overflow-hidden/);
  assert.match(collections, /DemoSidebarSlot/);
  assert.doesNotMatch(sidebar, /showLabels \? <DemoChromeCluster/);
  assert.doesNotMatch(collections, /showLabels \? <DemoChromeCluster/);
  assert.match(auth, /resolveMasterDemoMode/);
  assert.match(auth, /writeDemoCookie/);
  assert.doesNotMatch(controls + chrome + sidebar + collections, /Northline/);
  assert.doesNotMatch(controls, /Y&B/);
  assert.doesNotMatch(controls, /commission/i);
  assert.match(controls, /z-30/);
});

test("Filters group summary overlays tenant name while Demo is on", function () {
  const filters = readFileSync(join(process.cwd(), "app/components/SidebarFilters.tsx"), "utf8");
  assert.match(filters, /tenantOptionLabel\(currentTenant, demoMode, selectedTenantId\)/);
  assert.match(filters, /demoMode\s*\?\s*DEMO_COMPANY_NAME/);
});

test("demo overlay never ALTERs warehouse tables", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/demo/overlay.ts"), "utf8");
  assert.doesNotMatch(src, /ALTER\s+TABLE/i);
  assert.doesNotMatch(src, /CREATE\s+TABLE/i);
  assert.doesNotMatch(src, /ALTER\s+TABLE\s+(?:public\.)?nte_/i);
});
