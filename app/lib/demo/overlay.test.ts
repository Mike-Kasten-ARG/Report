import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEMO_COMPANY_NAME,
  DEMO_COMPANY_SHORT,
  accountMatchesDemoOverlayName,
  applyDemoOverlay,
  demoEnabledFromUser,
  demoEnabledFromUserOrHint,
  demoHash,
  overlayBookModeLabel,
  overlayContactName,
  overlayContactParts,
  overlayCustomerName,
  overlayCustomerNamesForAccount,
  pickAccountByDemoOverlayName,
  overlayDealTitle,
  overlayEmail,
  overlayFilterOption,
  overlayPhone,
  overlayProductLine,
  overlayProductLinePickerLabel,
  isDemoSalesmanDisplayName,
  overlaySalesmanCode,
  overlaySalesmanName,
  overlaySalesmanQueryValue,
  resolveInformBuyer,
  resolveInformCustomer,
  resolveInformSalesman,
  resolveInformVendor,
  resolveInformWriter,
  DEMO_UNKNOWN_VENDOR,
  DEMO_UNKNOWN_CUSTOMER,
  overlayVendorAlias,
  overlayVendorPickerLabel,
  overlayCustomerFilterAlias,
  overlayReferenceText,
  overlaySisterCompany,
  overlaySku,
  overlayTenantLabel,
  overlayTenantLeadIn,
  overlayVendorName,
} from "./overlay";
import { formatDate, pickDisplayDate } from "../format/display";
import { overlayProductLineAlias } from "./productLineAlias";
import {
  rememberVendorCandidates,
  resetVendorAliasMapForTests,
  setOverlayVendorCompanyTag,
} from "./vendorAlias";
import {
  rememberCustomerCandidates,
  resetCustomerFilterAliasForTests,
  setOverlayCustomerCompanyTag,
} from "./customerFilterAlias";
import { formatWhyDownNarrative } from "../bi/whyDown";
import { makePrediction } from "../predictive/format";
import {
  predictCrmContactGap,
  predictCrmPipelineSlip,
  predictCrmProspectStall,
} from "../predictive/crmPredict";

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
  assert.equal(demoEnabledFromUserOrHint({ isMaster: true, demoMode: false }, true), true);
  assert.equal(demoEnabledFromUserOrHint({ isMaster: true, demoMode: false }, false), false);
  assert.equal(demoEnabledFromUserOrHint({ isMaster: false, demoMode: true }, true), false);
  assert.equal(demoEnabledFromUserOrHint({ isMaster: true, demoMode: true }, false), true);
});

test("forced demo user overlay is on without Master and ignores demoMode false", function () {
  assert.equal(demoEnabledFromUser({ forceDemo: true, isMaster: false, demoMode: false }), true);
  assert.equal(demoEnabledFromUser({ force_demo: true, username: "pat" }), true);
  assert.equal(demoEnabledFromUser({ username: "demo", demoMode: false }), true);
  assert.equal(demoEnabledFromUserOrHint({ forceDemo: true, isMaster: false, demoMode: false }, false), true);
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
  const avery = overlaySalesmanName("NATHAN WEISS");
  assert.equal(isDemoSalesmanDisplayName(avery), true);
  assert.equal(isDemoSalesmanDisplayName("NATHAN WEISS"), false);
  assert.equal(overlaySalesmanQueryValue("NATHAN WEISS"), avery);
  assert.equal(overlaySalesmanQueryValue(avery), avery);
  assert.equal(overlaySalesmanQueryValue("all"), "all");
  assert.equal(resolveInformSalesman(avery, ["LEE", "NATHAN WEISS"]), "NATHAN WEISS");
  assert.equal(resolveInformSalesman("NATHAN WEISS", ["NATHAN WEISS"]), "NATHAN WEISS");
  assert.equal(resolveInformSalesman("all", ["NATHAN WEISS"]), "all");
});

test("hash is stable for the same key", function () {
  assert.equal(demoHash("cust:abc"), demoHash("cust:abc"));
  assert.notEqual(demoHash("cust:abc"), demoHash("cust:abd"));
});

test("tenant chrome uses Mike's Supply House when demo is on", function () {
  assert.equal(overlayTenantLabel(true, "Y&B"), DEMO_COMPANY_NAME);
  assert.equal(overlayTenantLabel(false, "Y&B"), "Y&B");
  assert.equal(overlayTenantLeadIn(true, "Y&B"), DEMO_COMPANY_NAME + ". ");
  assert.equal(overlayTenantLeadIn(false, "Y&B"), "Y&B. ");
  assert.equal(overlayTenantLeadIn(true, ""), DEMO_COMPANY_NAME + ". ");
  assert.equal(overlayTenantLeadIn(false, ""), "");
  assert.equal(
    overlayTenantLeadIn(true, "Y&B") + "Choose a destination — only workspaces you can access are shown.",
    "Mike's Supply House. Choose a destination — only workspaces you can access are shown."
  );
  assert.equal(overlaySisterCompany("t-1"), overlaySisterCompany("t-1"));
  assert.notEqual(overlaySisterCompany("t-1"), overlaySisterCompany("t-2"));
});

test("salesperson book-mode badge overlays Inform codes only", function () {
  assert.equal(overlayBookModeLabel("Master · all"), "Master · all");
  assert.equal(overlayBookModeLabel("Admin · all"), "Admin · all");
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
  assert.equal(opp.opportunity.name, overlayDealTitle("opp-1"));
  assert.equal(opp.opportunity.name.indexOf("Acme Lighting"), -1);
  assert.equal(opp.opportunity.name.indexOf("ANY BREAKERS"), -1);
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
  assert.equal(payload.accounts[0].phone, overlayPhone("n1"));
  assert.notEqual(payload.accounts[0].phone, "555-0100");
  assert.notEqual(payload.accounts[0].name, "Acme Supply");
  assert.equal(payload.accounts[0].name, overlayCustomerName("n1"));
  assert.equal(payload.accounts[0].salesman, overlaySalesmanName("CT"));
  assert.equal(payload.customers[0].balance, 440.5);
  assert.equal(payload.customers[0].name, overlayCustomerName("C9"));
  assert.equal(payload.contact.firstName, overlayContactParts("p1").firstName);
  assert.equal(payload.contact.lastName, overlayContactParts("p1").lastName);
  assert.equal(payload.contact.accountName, overlayCustomerName("n1"));
  assert.equal(payload.contact.email, overlayEmail("p1"));
  assert.equal(payload.contact.email.indexOf("acme.test"), -1);
  assert.equal(payload.contact.email.indexOf("yblighting"), -1);
  assert.equal(payload.letterhead.senderName, DEMO_COMPANY_NAME);
  assert.deepEqual(payload.salesmen, ["CT", "DMB"]);
  assert.equal(payload.selectedSalesman, "CT");
  assert.equal(payload.kpis.sales, 128000.25);
});

test("contact field overrides keep real email/phone/title under Demo overlay", function () {
  const payload = applyDemoOverlay({
    contact: {
      id: "p1",
      firstName: "Pat",
      lastName: "Lee",
      name: "Pat Lee",
      email: "buyer@acme.test",
      phone: "404-555-0199",
      title: "Buyer",
      emailSource: "override",
      phoneSource: "override",
      titleSource: "override",
    },
  });
  assert.equal(payload.contact.email, "buyer@acme.test");
  assert.equal(payload.contact.phone, "404-555-0199");
  assert.equal(payload.contact.title, "Buyer");
  assert.equal(payload.contact.name, overlayContactParts("p1").name);
  assert.equal(payload.contact.emailSource, "override");
});

test("filter customer string arrays overlay; overdue display names overlay", function () {
  const payload = applyDemoOverlay({
    customers: ["Acme Lighting", "Beta Co"],
    selectedCustomer: "Acme Lighting",
    overdue: [{ name: "Acme Lighting", total: 88.5, count: 2, pct: 40 }],
  });
  assert.deepEqual(payload.customers, [
    overlayCustomerFilterAlias("Acme Lighting"),
    overlayCustomerFilterAlias("Beta Co"),
  ]);
  assert.equal(payload.selectedCustomer, overlayCustomerFilterAlias("Acme Lighting"));
  assert.equal(payload.overdue[0].name, overlayCustomerName("Acme Lighting"));
  assert.equal(payload.overdue[0].total, 88.5);
  const named = applyDemoOverlay({
    selectedCustomer: "00000001",
    selectedCustomerName: "Acme Lighting",
  });
  assert.equal(named.selectedCustomer, overlayCustomerFilterAlias("00000001"));
  assert.equal(named.selectedCustomerName, overlayCustomerName("00000001"));
  assert.notEqual(named.selectedCustomerName, "Acme Lighting");
  const keyed = applyDemoOverlay({
    overdue: [{ name: "Acme Lighting", cust: "00000001", total: 88.5, count: 2, pct: 40, tenant: "bf" }],
  });
  assert.equal(keyed.overdue[0].cust, "00000001");
  assert.equal(keyed.overdue[0].tenant, "bf");
  assert.equal(keyed.overdue[0].total, 88.5);
  assert.equal(keyed.overdue[0].name, overlayCustomerName("00000001"));
  assert.notEqual(keyed.overdue[0].name, "Acme Lighting");
});

test("invoice drilldown camelCase name keys overlay; dollars and ids stay real", function () {
  const realCustomer = "M.R. ELECTRIC";
  const realSalesman = "SHLOMO BRAVER";
  const realVendor = "EATONCORPORATION";
  const payload = applyDemoOverlay({
    grain: "invoices",
    rows: [
      {
        invoiceNum: "INV-1001",
        custNum: "0000189",
        custNm: realCustomer,
        custName: realCustomer,
        salesman: realSalesman,
        slmnName: realSalesman,
        slmnNameFull: realSalesman,
        slmn_name: realSalesman,
        vendor: realVendor,
        vendorNm: realVendor,
        shipToName: realCustomer,
        ship_to_name: realCustomer,
        shiptoName: realCustomer,
        lineExt: 880.25,
        mdseAmt: 880.25,
      },
    ],
  });
  const row = payload.rows[0];
  assert.equal(row.custNum, "0000189");
  assert.equal(row.invoiceNum, "INV-1001");
  assert.equal(row.lineExt, 880.25);
  assert.equal(row.mdseAmt, 880.25);
  assert.equal(row.custNm, overlayCustomerName("0000189"));
  assert.notEqual(row.custNm, realCustomer);
  assert.equal(row.custName, overlayCustomerName("0000189"));
  assert.notEqual(row.custName, realCustomer);
  assert.equal(row.salesman, overlaySalesmanName(realSalesman));
  assert.equal(row.slmnName, overlaySalesmanName(realSalesman));
  assert.equal(row.slmnNameFull, overlaySalesmanName(realSalesman));
  assert.equal(row.slmn_name, overlaySalesmanName(realSalesman));
  assert.equal(row.vendor, overlayVendorAlias(realVendor));
  assert.equal(row.vendorNm, overlayVendorName(realVendor));
  assert.equal(row.shipToName, overlayCustomerName("0000189"));
  assert.equal(row.ship_to_name, overlayCustomerName("0000189"));
  assert.equal(row.shiptoName, overlayCustomerName("0000189"));
  assert.equal(JSON.stringify(payload).indexOf(realCustomer), -1);
  assert.equal(JSON.stringify(payload).indexOf(realSalesman), -1);
  assert.equal(JSON.stringify(payload).indexOf(realVendor), -1);
});

test("Customer 360 variance and scorecard name fields overlay", function () {
  const real = "M.R. ELECTRIC";
  const variance = applyDemoOverlay({
    customer: "0000189",
    customerName: real,
    customerTotal: { ytd: 672000, invoices: 479, products: 400 },
  });
  assert.equal(variance.customer, "0000189");
  assert.equal(variance.customerName, overlayCustomerName("0000189"));
  assert.notEqual(variance.customerName, real);
  assert.equal(variance.customerTotal.ytd, 672000);
  const scorecard = applyDemoOverlay({
    selected: { cust: "0000189", name: real, ytd: 672000, letter: "A" },
    identity: { cust: "0000189", name: real, salesman: "Hank", letter: "A" },
    mikeBrief: { headline: "YTD for " + real, text: real + " is soft.", health: "Strained" },
  });
  assert.equal(scorecard.selected.name, overlayCustomerName("0000189"));
  assert.equal(scorecard.identity.name, overlayCustomerName("0000189"));
  assert.equal(scorecard.mikeBrief.headline.indexOf(real), -1);
  assert.equal(scorecard.mikeBrief.text.indexOf(real), -1);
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
  assert.match(controls, /data-demo-forced/);
  assert.match(controls, /showToggle \? <DemoToggle/);
  assert.match(controls, /demo-mode-rail/);
  assert.match(controls, /DemoSidebarSlot/);
  assert.match(chrome, /DemoChromeCluster/);
  assert.match(sidebar, /DemoSidebarSlot/);
  assert.match(sidebar, /compactMark/);
  assert.doesNotMatch(sidebar, /ProductSwitcher[\s\S]{0,180}overflow-hidden/);
  assert.match(collections, /DemoSidebarSlot/);
  assert.doesNotMatch(sidebar, /showLabels \? <DemoChromeCluster/);
  assert.doesNotMatch(collections, /showLabels \? <DemoChromeCluster/);
  assert.match(auth, /resolveSessionDemoMode/);
  assert.match(auth, /isForcedDemoUser/);
  assert.match(auth, /writeDemoCookie/);
  const hint = readFileSync(join(root, "app/lib/demo/useDemoMode.ts"), "utf8");
  const layout = readFileSync(join(root, "app/layout.tsx"), "utf8");
  const shell = readFileSync(join(root, "app/components/AppShell.tsx"), "utf8");
  assert.match(hint, /useDemoModeHint/);
  assert.match(hint, /readRawClientDemoValue/);
  assert.match(hint, /resolveClientDemoMode/);
  assert.match(layout, /initialDemoMode/);
  assert.match(layout, /DEMO_COOKIE/);
  assert.match(layout, /isForcedDemoUser/);
  assert.match(shell, /DemoModeHintProvider/);
  assert.doesNotMatch(controls + chrome + sidebar + collections, /Northline/);
  assert.doesNotMatch(controls, /Y&B/);
  assert.doesNotMatch(controls, /commission/i);
  assert.match(controls, /z-30/);
});

test("Filters group summary overlays tenant name while Demo is on", function () {
  const filters = readFileSync(join(process.cwd(), "app/components/SidebarFilters.tsx"), "utf8");
  assert.match(filters, /tenantOptionLabel\(currentTenant, demoMode, selectedTenantId\)/);
  assert.match(filters, /demoMode\s*\?\s*DEMO_COMPANY_NAME/);
  assert.match(filters, /dimensionChipLabels\(selectedProductLines, productLineOptions, demoMode, overlayProductLinePickerLabel\)/);
});

test("BI home destination subtitle overlays Mike's Supply House while Demo is on", function () {
  const home = readFileSync(join(process.cwd(), "app/components/HomeLaunchpad.tsx"), "utf8");
  const page = readFileSync(join(process.cwd(), "app/page.tsx"), "utf8");
  assert.match(home, /useDemoMode/);
  assert.match(home, /overlayTenantLeadIn/);
  assert.match(home, /tenantLabelFromSession/);
  assert.match(home, /Choose a destination/);
  assert.doesNotMatch(home, /tenantName \? tenantName \+ "\. "/);
  assert.match(page, /DEMO_COOKIE/);
  assert.match(page, /demoEnabledFromUserOrHint/);
  assert.match(page, /overlayTenantLabel/);
});

test("filter controls prefer API display labels and keep option values", function () {
  const controls = readFileSync(join(process.cwd(), "app/components/OpenOrderControls.tsx"), "utf8");
  assert.match(controls, /function optionValue/);
  assert.match(controls, /rec\.value \|\| rec\.id/);
  assert.match(controls, /overlayFilterOption/);
});

test("emails, phones, vendors, SKU prefixes, and softness labels overlay", function () {
  assert.equal(overlayEmail("p1"), overlayEmail("p1"));
  assert.match(overlayEmail("p1"), /@msh\.example$/);
  assert.notEqual(overlayEmail("matty@yblighting.com"), "matty@yblighting.com");
  assert.match(overlayPhone("n1"), /^\(555\) /);
  assert.equal(overlayVendorName("3M"), overlayVendorName("3M"));
  assert.notEqual(overlayVendorName("3M"), "3M");
  assert.notEqual(overlayVendorName("ABB"), overlayVendorName("Acuity"));
  assert.equal(overlayProductLine("EATON"), overlayProductLine("EATON"));
  assert.notEqual(overlayProductLine("EATON"), "EATON");
  assert.notEqual(overlayProductLine("LITTELFUSE"), overlayProductLine("MCAL"));
  assert.equal(overlayFilterOption("Vendor", "3M"), overlayVendorPickerLabel("3M"));
  assert.equal(overlayFilterOption("Product Line", "EATON"), overlayProductLinePickerLabel("EATON"));
  assert.equal(overlayFilterOption("Price Group", "APELIO"), overlayProductLinePickerLabel("APELIO"));
  assert.equal(overlayFilterOption("Customer", "A ELECTRICAL SUPPLY CORP"), overlayCustomerName("A ELECTRICAL SUPPLY CORP"));
  assert.equal(overlayFilterOption("Writer", "CHAIM KLEIN"), overlaySalesmanName("CHAIM KLEIN"));
  assert.equal(overlayFilterOption("Buyer", "Pat"), overlaySalesmanName("Pat"));
  assert.equal(
    overlayFilterOption("Customer", overlayCustomerName("A ELECTRICAL SUPPLY CORP")),
    overlayCustomerName("A ELECTRICAL SUPPLY CORP")
  );
  assert.equal(overlayFilterOption("Writer", overlaySalesmanName("CHAIM KLEIN")), overlaySalesmanName("CHAIM KLEIN"));
  assert.equal(overlaySku("ACU-1234").indexOf("ACU"), -1);
  assert.match(overlaySku("ACU-1234"), /1234/);

  const payload = applyDemoOverlay({
    vendors: ["3M", "ABB", "Acuity"],
    selectedVendor: "3M",
    rows: [{ vendor: "3M", name: "3M", letter: "A", sales: 88 }],
    accounts: [{ nteCustomerId: "n2", name: "Young Electric", email: "matty@yblighting.com", phone: "404-555-0199" }],
    opportunity: { id: "opp-9", name: "ANY BREAKERS", accountName: "Acme", nteCustomerId: "n9", stage: "Open", amount: 10 },
    softness: {
      nteCustomerId: "n9",
      customerName: "Acme",
      reason: "EATON -$12.3K",
      topDownLine: { label: "EATON", productLine: "EATON", ytd: 10, lytd: 40, delta: -30 },
    },
  });
  assert.deepEqual(payload.vendors, [overlayVendorAlias("3M"), overlayVendorAlias("ABB"), overlayVendorAlias("Acuity")]);
  assert.equal(payload.selectedVendor, overlayVendorAlias("3M"));
  assert.equal(payload.rows[0].vendor, "3M");
  assert.equal(payload.rows[0].name, overlayVendorName("3M"));
  assert.equal(payload.rows[0].sales, 88);
  assert.equal(payload.accounts[0].email, overlayEmail("n2"));
  assert.equal(payload.accounts[0].phone, overlayPhone("n2"));
  assert.equal(payload.opportunity.name, overlayDealTitle("opp-9"));
  assert.equal(payload.opportunity.name.indexOf("ANY BREAKERS"), -1);
  assert.equal(payload.opportunity.name.indexOf("NET POWER"), -1);
  assert.equal(payload.softness.topDownLine.label, overlayProductLine("EATON"));
  assert.equal(payload.softness.topDownLine.productLine, overlayProductLineAlias("EATON"));
  assert.equal(payload.softness.reason.indexOf("EATON"), -1);
  assert.match(payload.softness.reason, /\$12\.3K/);
});

test("product-line filter lists alias values and overlay display labels", function () {
  const payload = applyDemoOverlay({
    productLines: ["3M", "ABB", "EATON REBA", "LITTELFUSE"],
    priceGroups: ["APELIO"],
    selectedProductLine: "3M",
    vendors: ["EATONCORPORATION", "ELECTROCABLESUSA"],
    selectedVendor: "EATONCORPORATION",
  });
  assert.equal(payload.selectedProductLine, overlayProductLineAlias("3M"));
  assert.notEqual(payload.selectedProductLine, "3M");
  assert.equal(payload.selectedVendor, overlayVendorAlias("EATONCORPORATION"));
  assert.deepEqual(payload.vendors, [
    overlayVendorAlias("EATONCORPORATION"),
    overlayVendorAlias("ELECTROCABLESUSA"),
  ]);
  assert.equal(payload.productLines.length, 4);
  assert.equal(payload.productLines[0].value, overlayProductLineAlias("3M"));
  assert.notEqual(payload.productLines[0].value, "3M");
  assert.equal(payload.productLines[0].label, overlayProductLinePickerLabel("3M"));
  assert.notEqual(payload.productLines[0].label, "3M");
  assert.ok(payload.productLines[0].label.indexOf(overlayProductLine("3M")) >= 0);
  assert.ok(payload.productLines[0].label.indexOf(overlayProductLineAlias("3M")) >= 0);
  assert.equal(payload.productLines[2].value, overlayProductLineAlias("EATON REBA"));
  assert.equal(payload.productLines[2].label, overlayProductLinePickerLabel("EATON REBA"));
  assert.equal(payload.productLines[2].label.indexOf("EATON"), -1);
  assert.equal(payload.productLines[2].value.indexOf("EATON"), -1);
  assert.equal(payload.priceGroups[0].value, overlayProductLineAlias("APELIO"));
  assert.equal(payload.priceGroups[0].label, overlayProductLinePickerLabel("APELIO"));
  assert.equal(payload.productLines[1].value, overlayProductLineAlias("ABB"));
  assert.notEqual(payload.productLines[1].value, "ABB");
  assert.notEqual(payload.productLines[1].label, "ABB");
});

test("Demo overlay rewrites follow-ups, drill subtitles, SKUs, and descriptions", function () {
  const payload = applyDemoOverlay({
    selectedProductLine: "AMAZON",
    identity: { name: "AMAZON", letter: "A", skus: 2, customers: 1 },
    mikeBrief: {
      followUps: [
        { label: "Line health", question: "How healthy is product line AMAZON and what should I do next?" },
      ],
      drivers: ["Top SKU 3M-1700-3/4X60FT"],
    },
    subtitle: "2026-01-01 to 2026-10-18 · Product Line: AMAZON",
    title: "Invoice lines",
    inventory: {
      topValue: [{ prod: "3M-1700-3/4X60FT", prodDesc: "3M vinyl tape", value: 99 }],
    },
    rows: [
      { prod: "KRALOY", prodDesc: "KRALOY conduit", salesman: "CHAIM KLEIN", vendor: "RACO", lineExt: 8 },
      { prod: "MCAL-100", prodDesc: "MCAL fitting", lineExt: 10 },
    ],
    hrefs: { lines: "/invoice-dash/drilldown?metric=lines&productLine=AMAZON&product=3M-1700-3/4X60FT" },
  });
  const json = JSON.stringify(payload);
  ["AMAZON", "3M", "KRALOY", "MCAL", "RACO", "CHAIM"].forEach(function (brand) {
    assert.equal(json.indexOf(brand), -1, "leaked " + brand);
  });
  assert.ok(payload.mikeBrief.followUps[0].question.indexOf(overlayProductLineAlias("AMAZON")) >= 0);
  assert.ok(payload.subtitle.indexOf(overlayProductLineAlias("AMAZON")) >= 0);
  assert.equal(payload.inventory.topValue[0].prod, overlaySku("3M-1700-3/4X60FT"));
  assert.equal(payload.rows[0].prod, overlaySku("KRALOY"));
  const href = decodeURIComponent(payload.hrefs.lines);
  assert.ok(href.indexOf(overlayProductLineAlias("AMAZON")) >= 0);
  assert.ok(href.indexOf(overlaySku("3M-1700-3/4X60FT")) >= 0);
  assert.equal(payload.inventory.topValue[0].value, 99);
});

test("purchasing top-vendor chart labels overlay; dollars stay real", function () {
  const payload = applyDemoOverlay({
    topVendors: [
      { label: "EATONCORPORATION", value: 128400.5, count: 9 },
      { label: "ELECTROCABLESUSA", value: 88000, count: 4 },
      { label: "MERSEN / AD", value: 41000, count: 2 },
    ],
    catalogs: { vendors: ["EATONCORPORATION", "CHEMELEXLLC"], buyers: ["Pat"], warehouses: ["ATL"] },
    kpis: { openPoValue: 257400.5 },
  });
  assert.equal(payload.topVendors[0].value, 128400.5);
  assert.equal(payload.topVendors[0].count, 9);
  assert.equal(payload.topVendors[0].label, overlayVendorName("EATONCORPORATION"));
  assert.notEqual(payload.topVendors[0].label, "EATONCORPORATION");
  assert.equal(payload.topVendors[0].label.indexOf("EATON"), -1);
  assert.equal(payload.topVendors[1].label, overlayVendorName("ELECTROCABLESUSA"));
  assert.equal(payload.topVendors[2].label, overlayVendorName("MERSEN / AD"));
  assert.deepEqual(payload.catalogs.vendors, [
    overlayVendorAlias("EATONCORPORATION"),
    overlayVendorAlias("CHEMELEXLLC"),
  ]);
  assert.equal(payload.catalogs.buyers[0], overlaySalesmanName("Pat"));
  assert.notEqual(payload.catalogs.buyers[0], "Pat");
  assert.equal(payload.kpis.openPoValue, 257400.5);
});

test("product-line chooser and 360 identity overlay names and alias ids", function () {
  const payload = applyDemoOverlay({
    productLines: [
      { id: "SIEMENS", name: "SIEMENS" },
      { id: "HUBBELL", name: "HUBBELL" },
    ],
    selectedProductLine: "SIEMENS",
    identity: { name: "SIEMENS", letter: "B", letterLabel: "Watch", score: 72, skus: 12, customers: 4 },
  });
  assert.equal(payload.selectedProductLine, overlayProductLineAlias("SIEMENS"));
  assert.notEqual(payload.selectedProductLine, "SIEMENS");
  assert.equal(payload.productLines[0].id, overlayProductLineAlias("SIEMENS"));
  assert.notEqual(payload.productLines[0].id, "SIEMENS");
  assert.equal(payload.productLines[0].name, overlayProductLinePickerLabel("SIEMENS"));
  assert.notEqual(payload.productLines[0].name, "SIEMENS");
  assert.equal(payload.productLines[1].id, overlayProductLineAlias("HUBBELL"));
  assert.equal(payload.productLines[1].name, overlayProductLinePickerLabel("HUBBELL"));
  assert.equal(payload.identity.name, overlayProductLine("SIEMENS"));
  assert.equal(payload.identity.letter, "B");
  assert.equal(payload.identity.score, 72);
});

test("Demo invoice lines and hrefs alias product-line codes", function () {
  const payload = applyDemoOverlay({
    rows: [{ prodLine: "3M", productLine: "ABB", qty: 4, ext: 120 }],
    hrefs: {
      invoices: "/invoice-dash/drilldown?productLine=COPPERWELD&line=CEMENTEX&priceGroup=AMAZON",
    },
  });
  assert.equal(payload.rows[0].prodLine, overlayProductLineAlias("3M"));
  assert.equal(payload.rows[0].productLine, overlayProductLineAlias("ABB"));
  assert.equal(payload.rows[0].qty, 4);
  assert.equal(payload.rows[0].ext, 120);
  assert.equal(payload.hrefs.invoices.indexOf("COPPERWELD"), -1);
  assert.equal(payload.hrefs.invoices.indexOf("CEMENTEX"), -1);
  assert.equal(payload.hrefs.invoices.indexOf("AMAZON"), -1);
  assert.equal(payload.hrefs.invoices.indexOf("productLine=" + overlayProductLineAlias("COPPERWELD")) >= 0, true);
  assert.equal(payload.hrefs.invoices.indexOf("line=" + overlayProductLineAlias("CEMENTEX")) >= 0, true);
  assert.equal(payload.hrefs.invoices.indexOf("priceGroup=" + overlayProductLineAlias("AMAZON")) >= 0, true);
});

test("meeting Brief payload overlays account name in headline and text", function () {
  const payload = applyDemoOverlay({
    nteCustomerId: "0000238",
    accountName: "1 ARBOR LLC",
    informCustomerId: "0000238",
    salesman: "Dana Miles",
    headline: "60-second brief for 1 ARBOR LLC.",
    text: "60-second brief for 1 ARBOR LLC. YTD $1.0M vs prior.",
    brief: {
      opener: "60-second brief for 1 ARBOR LLC.",
      text: "60-second brief for 1 ARBOR LLC. YTD $1.0M vs prior.",
    },
  });
  const overlaid = overlayCustomerName("0000238");
  assert.equal(payload.accountName, overlaid);
  assert.notEqual(payload.accountName, "1 ARBOR LLC");
  assert.equal(payload.salesman, overlaySalesmanName("Dana Miles"));
  assert.equal(payload.nteCustomerId, "0000238");
  assert.equal(payload.headline.indexOf("1 ARBOR LLC"), -1);
  assert.equal(payload.text.indexOf("1 ARBOR LLC"), -1);
  assert.equal(payload.brief.opener.indexOf("1 ARBOR LLC"), -1);
  assert.equal(payload.brief.text.indexOf("1 ARBOR LLC"), -1);
  assert.match(payload.headline, new RegExp(overlaid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(payload.brief.opener, new RegExp(overlaid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(payload.brief.text, new RegExp(overlaid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("Ask Mike meeting-prep tool JSON overlays the account-header name, not an Inform-name alias", function () {
  const informName = "1 ARBOR LLC";
  const nteCustomerId = "0000238";
  const headerName = overlayCustomerName(nteCustomerId);
  const informAlias = overlayCustomerName(informName);
  assert.notEqual(headerName, informAlias);
  const opener = "60-second brief for " + informName + ".";
  const missingIds = applyDemoOverlay({
    ok: true,
    data: {
      accountName: informName,
      headline: opener,
      text: opener,
      brief: { opener: opener, text: opener },
    },
  });
  assert.equal(missingIds.data.accountName, informAlias);
  const withIds = applyDemoOverlay({
    ok: true,
    data: {
      nteCustomerId: nteCustomerId,
      accountId: nteCustomerId,
      informCustomerId: nteCustomerId,
      accountName: informName,
      headline: opener,
      text: opener,
      brief: { opener: opener, text: opener },
    },
  });
  assert.equal(withIds.data.accountName, headerName);
  assert.notEqual(withIds.data.accountName, informAlias);
  assert.equal(withIds.data.headline.indexOf(informName), -1);
  assert.equal(withIds.data.brief.opener.indexOf(informName), -1);
  const escaped = headerName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert.match(withIds.data.headline, new RegExp(escaped));
  assert.match(withIds.data.brief.opener, new RegExp(escaped));
  assert.match(withIds.data.brief.text, new RegExp(escaped));
});

test("Demo overlay name lookup matches Today display names, not only Inform names", function () {
  const arbor = { nteCustomerId: "0000238", informCustomerId: "0000238", accountNumber: "0000238", name: "1 ARBOR LLC" };
  const other = { nteCustomerId: "0000999", informCustomerId: "0000999", accountNumber: "0000999", name: "NET POWER ELECTRIC CORP" };
  const overlay = overlayCustomerName("0000238");
  assert.ok(overlayCustomerNamesForAccount(arbor).indexOf(overlay) >= 0);
  assert.equal(accountMatchesDemoOverlayName(arbor, overlay), "exact");
  assert.equal(accountMatchesDemoOverlayName(arbor, "1 ARBOR LLC"), "");
  assert.equal(pickAccountByDemoOverlayName([other, arbor], overlay), arbor);
  assert.equal(pickAccountByDemoOverlayName([other, arbor], "ZZZZ Not A Demo Account"), null);
});

test("why-down salesmen driver objects overlay; filter string arrays stay real", function () {
  const payload = applyDemoOverlay({
    salesmen: [
      { kind: "salesman", id: "NATHAN WEISS", name: "NATHAN WEISS", salesman: "NATHAN WEISS", delta: -12000 },
      { kind: "salesman", id: "LEE", name: "LEE", salesman: "LEE", delta: -4000 },
    ],
    selectedSalesman: "NATHAN WEISS",
    summary: "Top salesman drivers: NATHAN WEISS.",
  });
  assert.equal(payload.selectedSalesman, "NATHAN WEISS");
  assert.equal(payload.salesmen[0].id, "NATHAN WEISS");
  assert.equal(payload.salesmen[0].name, overlaySalesmanName("NATHAN WEISS"));
  assert.equal(payload.salesmen[0].salesman, overlaySalesmanName("NATHAN WEISS"));
  assert.notEqual(payload.salesmen[0].name, "NATHAN WEISS");
  assert.equal(payload.salesmen[1].name, overlaySalesmanName("LEE"));
  assert.equal(payload.salesmen[0].delta, -12000);
  const filters = applyDemoOverlay({ salesmen: ["NATHAN WEISS", "LEE"] });
  assert.deepEqual(filters.salesmen, ["NATHAN WEISS", "LEE"]);
  const summary = formatWhyDownNarrative(payload);
  assert.equal(summary.indexOf("NATHAN WEISS"), -1);
  assert.match(summary, new RegExp(overlaySalesmanName("NATHAN WEISS").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
});

test("invoice variance by-salesman rows overlay display names", function () {
  const payload = applyDemoOverlay({
    by: "salesman",
    rows: [{ id: "NATHAN WEISS", name: "NATHAN WEISS", slsmanCodes: ["CT", "H"], current: 80, prior: 100, delta: -20 }],
  });
  assert.equal(payload.rows[0].id, "NATHAN WEISS");
  assert.equal(payload.rows[0].name, overlaySalesmanName("NATHAN WEISS"));
  assert.notEqual(payload.rows[0].name, "NATHAN WEISS");
  assert.deepEqual(payload.rows[0].slsmanCodes, [overlaySalesmanCode("CT"), overlaySalesmanCode("H")]);
  assert.equal(payload.rows[0].slsmanCodes.indexOf("CT"), -1);
  assert.equal(payload.rows[0].delta, -20);
  const customers = applyDemoOverlay({
    by: "customer",
    rows: [{ id: "1001", name: "Acme Supply", current: 80, prior: 100, delta: -20 }],
  });
  assert.equal(customers.rows[0].name, overlayCustomerName("1001"));
});

test("Morning Brief prediction overlay disguises customer names in title, forecast, action, and subject", function () {
  const realName = "JW ELECTRIC CORP";
  const cust = "0004419";
  const disguised = overlayCustomerName(cust);
  assert.notEqual(disguised, realName);
  assert.equal(demoEnabledFromUser({ username: "Demo", isMaster: false, demoMode: false }), true);
  assert.equal(demoEnabledFromUser({ force_demo: true, username: "pat", isMaster: false, demoMode: false }), true);

  const payload = applyDemoOverlay({
    predictionGroups: [
      {
        type: "churn",
        typeLabel: "Churn / at-risk customers",
        items: [
          {
            title: "Forecast churn risk · " + realName,
            forecast:
              realName + " looks like emerging churn — last 90 days $2,349 versus a $54,819 prior baseline.",
            action: "Open Customer 360 and call before the gap hardens.",
            drivers: ["Last invoice 2026-01-15 · " + realName],
            subject: { kind: "customer", key: cust, name: realName },
            metrics: {
              bucket: "emerging",
              last90: 2349,
              prior90: 54819,
              exposure: 1053670,
              materiality: 22458,
            },
          },
        ],
      },
    ],
  });
  const item = payload.predictionGroups[0].items[0];
  const escaped = disguised.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert.equal(item.subject.key, cust);
  assert.equal(item.subject.name, disguised);
  assert.equal(item.title.indexOf(realName), -1);
  assert.equal(item.forecast.indexOf(realName), -1);
  assert.equal(item.action.indexOf(realName), -1);
  assert.equal(item.drivers[0].indexOf(realName), -1);
  assert.match(item.title, new RegExp(escaped));
  assert.match(item.forecast, new RegExp(escaped));
  assert.match(item.drivers[0], new RegExp(escaped));
  assert.equal(item.action, "Open Customer 360 and call before the gap hardens.");
  assert.equal(item.metrics.exposure, 1053670);
  assert.equal(item.metrics.bucket, "emerging");
});

test("shared overdue collections and brief AR fields overlay without leaking customer names", function () {
  const realName = "JW ELECTRIC CORP";
  const cust = "0004419";
  const disguised = overlayCustomerName(cust);

  const payload = applyDemoOverlay({
    ar: 7900000,
    arOverdue: 5610000,
    arOverduePct: 0.7095,
    arOverdueReady: true,
    arOverdueError: null,
    exceptionsReady: true,
    sections: { arOverdue: "ready", collections: "ready", exceptions: "ready" },
    exceptions: [
      {
        id: "ar-overdue",
        title: "Overdue AR",
        metric: "$5.61M overdue · 71%",
        why: "Past-due invoices are sitting on the books.",
        action: "Work AR Open overdue.",
      },
    ],
    predictionGroups: [
      {
        type: "collections",
        typeLabel: "Collections risk",
        items: [
          {
            title: "Forecast collections risk · open AR",
            forecast: "Open AR $7.90M has $5.61M past due (71%) — collections pressure is already on the books.",
            action: "Work AR Open overdue invoices.",
            drivers: ["Shared overdue source with AR Open · $5.61M overdue (71%)"],
            subject: { kind: "ledger", key: "open-ar", name: "Open AR" },
            metrics: { openAr: 7900000, overdue: 5610000 },
          },
          {
            title: "Forecast collections risk · " + realName,
            forecast:
              realName +
              " looks like aging is accelerating — new invoices are still landing while older balances sit past due.",
            action: "Work AR Open overdue for this account before the next invoice ages.",
            drivers: ["Open AR $88,500 · overdue $40,000 (45%)"],
            subject: { kind: "customer", key: cust, name: realName },
            metrics: { openAr: 88500, overdue: 40000 },
          },
        ],
      },
    ],
    overdue: [{ name: realName, total: 40000, count: 3, pct: 45 }],
  });

  assert.equal(payload.ar, 7900000);
  assert.equal(payload.arOverdue, 5610000);
  assert.equal(payload.arOverduePct, 0.7095);
  assert.equal(payload.arOverdueReady, true);
  assert.equal(payload.exceptions[0].title, "Overdue AR");
  assert.equal(payload.exceptions[0].metric, "$5.61M overdue · 71%");

  const company = payload.predictionGroups[0].items[0];
  assert.equal(company.subject.kind, "ledger");
  assert.equal(company.subject.key, "open-ar");
  assert.equal(company.subject.name, "Open AR");
  assert.equal(company.forecast.indexOf("Open AR") >= 0, true);
  assert.equal(company.title.toLowerCase().indexOf("open ar") >= 0, true);
  assert.equal(company.metrics.overdue, 5610000);
  assert.equal(company.title.indexOf(realName), -1);
  assert.equal(company.forecast.indexOf(realName), -1);

  const customer = payload.predictionGroups[0].items[1];
  assert.equal(customer.subject.key, cust);
  assert.equal(customer.subject.name, disguised);
  assert.equal(customer.title.indexOf(realName), -1);
  assert.equal(customer.forecast.indexOf(realName), -1);
  assert.match(customer.title, new RegExp(disguised.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(customer.forecast, new RegExp(disguised.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.equal(customer.metrics.overdue, 40000);

  assert.equal(payload.overdue[0].name, disguised);
  assert.equal(payload.overdue[0].total, 40000);
});

test("ledger Open AR warning text is unchanged; per-customer prediction is still disguised", function () {
  const forecast =
    "Prediction: Open AR $7.90M has $5.67M past due (72%) — collections pressure is already on the books.";
  const realName = "JW ELECTRIC CORP";
  const cust = "0004419";
  const disguised = overlayCustomerName(cust);
  assert.equal(overlayCustomerName("collections:open-ar"), "collections:open-ar");
  assert.notEqual(disguised, realName);

  const payload = applyDemoOverlay({
    mikeBrief: {
      nteCustomerId: null,
      accountName: null,
      drivers: ["Forecast (not a fact): " + forecast],
      text: forecast,
    },
    predictionGroups: [
      {
        type: "collections",
        typeLabel: "Collections risk",
        items: [
          {
            id: "collections:open-ar",
            kind: "prediction",
            title: "Forecast collections risk · open AR",
            forecast: forecast,
            nteCustomerId: null,
            accountName: null,
            subject: { kind: "ledger", key: "open-ar", name: "Open AR" },
            metrics: { openAr: 7900000, overdue: 5670000 },
          },
          {
            id: "collections:" + cust,
            kind: "prediction",
            title: "Forecast collections risk · " + realName,
            forecast:
              "Prediction: " +
              realName +
              " looks like aging is accelerating — new invoices are still landing while older balances sit past due.",
            nteCustomerId: cust,
            accountName: realName,
            subject: { kind: "customer", key: cust, name: realName },
            metrics: { openAr: 88500, overdue: 40000 },
          },
        ],
      },
    ],
  });

  const company = payload.predictionGroups[0].items[0];
  assert.equal(company.forecast, forecast);
  assert.equal(company.title, "Forecast collections risk · open AR");
  assert.equal(company.subject.kind, "ledger");
  assert.equal(company.subject.name, "Open AR");
  assert.equal(company.id, "collections:open-ar");
  assert.equal(JSON.stringify(company).indexOf("Juniper Lighting Co"), -1);
  assert.equal(
    payload.mikeBrief.drivers[0],
    "Forecast (not a fact): " + forecast
  );
  assert.equal(payload.mikeBrief.text, forecast);
  assert.equal(payload.mikeBrief.nteCustomerId, null);
  assert.equal(payload.mikeBrief.accountName, null);

  const customer = payload.predictionGroups[0].items[1];
  const escaped = disguised.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  assert.equal(customer.subject.key, cust);
  assert.equal(customer.subject.name, disguised);
  assert.equal(customer.accountName, disguised);
  assert.equal(customer.nteCustomerId, cust);
  assert.equal(customer.title.indexOf(realName), -1);
  assert.equal(customer.forecast.indexOf(realName), -1);
  assert.match(customer.title, new RegExp(escaped));
  assert.match(customer.forecast, new RegExp(escaped));
});

test("prediction item with a customer subject uses the same alias as that cust_num", function () {
  const cust = "0000189";
  const real = "M.R. ELECTRIC";
  const alias = overlayCustomerName(cust);
  const payload = applyDemoOverlay({
    identity: { cust: cust, name: real },
    predictionGroups: [
      {
        type: "churn",
        items: [
          {
            id: "churn:" + cust,
            kind: "prediction",
            title: "Forecast churn · " + real,
            forecast: real + " is at risk of slipping if the gap holds.",
            nteCustomerId: cust,
            accountName: real,
            subject: { kind: "customer", key: cust, name: real },
          },
        ],
      },
    ],
  });
  const item = payload.predictionGroups[0].items[0];
  assert.equal(payload.identity.name, alias);
  assert.equal(item.subject.name, alias);
  assert.equal(item.accountName, alias);
  assert.equal(item.nteCustomerId, cust);
  assert.equal(item.title.indexOf(real), -1);
  assert.equal(item.forecast.indexOf(real), -1);
  assert.equal(item.title.indexOf(alias) >= 0, true);
  assert.equal(item.forecast.indexOf(alias) >= 0, true);
});

test("vendor, prospect, contact, and opportunity prediction names disguise; aggregate labels stay", function () {
  const vendor = "EATON CORPORATION";
  const prospect = "PINNACLE CONTRACTING LLC";
  const contact = "CHAIM KLEIN";
  const opportunity = "ANY BREAKERS";
  const payload = applyDemoOverlay({
    predictionGroups: [
      {
        type: "supplier_reliability",
        items: [
          {
            id: "supplier_reliability:" + vendor,
            kind: "prediction",
            title: "Forecast supplier risk · " + vendor,
            forecast: vendor + " looks unreliable on inbound timing/fill if recent PO and invoice fill patterns hold.",
            subject: { kind: "vendor", key: vendor, name: vendor },
          },
          {
            id: "supplier_reliability:insufficient",
            kind: "prediction",
            title: "Supplier reliability · insufficient data",
            forecast: "Not enough open POs or completed lines to score supplier reliability.",
            subject: { kind: "vendor-set", key: "insufficient", name: "Supplier reliability" },
          },
        ],
      },
      {
        type: "crm_prospect_stall",
        items: [
          {
            id: "crm_prospect_stall:p1",
            kind: "prediction",
            title: "Forecast prospect stall · " + prospect,
            forecast: prospect + " has sat open 90 days and is forecast to stall without a convert-or-close next step.",
            subject: { kind: "prospect", key: "p1", name: prospect },
          },
        ],
      },
      {
        type: "crm_contact_gap",
        items: [
          {
            id: "crm_contact_gap:contact:c1",
            kind: "prediction",
            title: "Forecast contact gap · " + contact,
            forecast: contact + " has no email or phone — outreach is forecast to stall.",
            subject: { kind: "contact", key: "c1", name: contact },
          },
        ],
      },
      {
        type: "crm_pipeline_slip",
        items: [
          {
            id: "crm_pipeline_slip:o1",
            kind: "prediction",
            title: "Forecast pipeline slip · " + opportunity,
            forecast: opportunity + " looks likely to slip if it stays in Lead.",
            subject: { kind: "opportunity", key: "o1", name: opportunity },
          },
        ],
      },
      {
        type: "late_po",
        items: [
          {
            id: "late_po:rollup",
            kind: "prediction",
            title: "Forecast inbound risk · Late inbound",
            forecast: "Late inbound stays elevated if those dates do not move in.",
            subject: { kind: "po-set", key: "late", name: "Late inbound" },
          },
        ],
      },
      {
        type: "collections",
        items: [
          {
            id: "collections:open-ar",
            kind: "prediction",
            title: "Forecast collections risk · open AR",
            forecast: "Prediction: Open AR $7.90M has $5.67M past due (72%) — collections pressure is already on the books.",
            subject: { kind: "ledger", key: "open-ar", name: "Open AR" },
          },
        ],
      },
    ],
  });

  function item(type: string, index: number) {
    const groups = payload.predictionGroups;
    for (let i = 0; i < groups.length; i++) {
      if (groups[i].type === type) return groups[i].items[index];
    }
    return null;
  }

  const vendorRow = item("supplier_reliability", 0);
  assert.equal(vendorRow.title.indexOf(vendor), -1);
  assert.equal(vendorRow.forecast.indexOf(vendor), -1);
  assert.notEqual(vendorRow.title, "Forecast supplier risk · " + vendor);

  const prospectRow = item("crm_prospect_stall", 0);
  assert.equal(prospectRow.title.indexOf(prospect), -1);
  assert.equal(prospectRow.forecast.indexOf(prospect), -1);

  const contactRow = item("crm_contact_gap", 0);
  assert.equal(contactRow.title.indexOf(contact), -1);
  assert.equal(contactRow.forecast.indexOf(contact), -1);

  const oppRow = item("crm_pipeline_slip", 0);
  assert.equal(oppRow.title.indexOf(opportunity), -1);
  assert.equal(oppRow.forecast.indexOf(opportunity), -1);

  const late = item("late_po", 0);
  assert.equal(late.subject.name, "Late inbound");
  assert.equal(late.title, "Forecast inbound risk · Late inbound");
  assert.equal(late.forecast, "Late inbound stays elevated if those dates do not move in.");

  const vendorSet = item("supplier_reliability", 1);
  assert.equal(vendorSet.subject.name, "Supplier reliability");
  assert.equal(vendorSet.title, "Supplier reliability · insufficient data");
  assert.equal(vendorSet.forecast, "Not enough open POs or completed lines to score supplier reliability.");

  const ledger = item("collections", 0);
  assert.equal(ledger.subject.name, "Open AR");
  assert.equal(
    ledger.forecast,
    "Prediction: Open AR $7.90M has $5.67M past due (72%) — collections pressure is already on the books."
  );
});

test("demo overlay never ALTERs warehouse tables", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/demo/overlay.ts"), "utf8");
  assert.doesNotMatch(src, /ALTER\s+TABLE/i);
  assert.doesNotMatch(src, /CREATE\s+TABLE/i);
  assert.doesNotMatch(src, /ALTER\s+TABLE\s+(?:public\.)?nte_/i);
});

test("Demo Returns customer rows and chart labels overlay; non-Demo payload is unchanged", function () {
  const real = "A ELECTRICAL SUPPLY CORP";
  const input = {
    catalogs: { customers: [real, "A2K ELECTRIC"], products: ["SKU-1"] },
    rows: [
      { customer: real, custNum: "0001001", returnSales: 4400, salesman: "CHAIM KLEIN" },
      { customer: "SHELBY ELECTRICAL", custNum: "0001002", returnSales: 1200, salesman: "Gary Lemberg" },
    ],
    topCustomers: [{ label: real, value: 4400 }],
    needsAttention: [
      {
        id: "customer-" + real,
        title: real,
        detail: "Return $ 4,400 vs 800 LYTD",
        href: "/returns-dash/lines?customer=" + encodeURIComponent(real),
        value: 3600,
      },
    ],
  };
  const original = JSON.parse(JSON.stringify(input));
  const payload = applyDemoOverlay(input);
  assert.deepEqual(input, original);
  assert.equal(payload.rows[0].custNum, "0001001");
  assert.equal(payload.rows[0].returnSales, 4400);
  assert.equal(payload.rows[0].customer, overlayCustomerName("0001001"));
  assert.notEqual(payload.rows[0].customer, real);
  assert.equal(JSON.stringify(payload).indexOf(real), -1);
  assert.equal(JSON.stringify(payload).indexOf("A2K ELECTRIC"), -1);
  assert.equal(JSON.stringify(payload).indexOf("SHELBY ELECTRICAL"), -1);
  assert.equal(JSON.stringify(payload).indexOf("CHAIM KLEIN"), -1);
  assert.equal(payload.topCustomers[0].label, overlayCustomerName("0001001"));
  assert.equal(payload.topCustomers[0].value, 4400);
  assert.equal(payload.needsAttention[0].title, overlayCustomerName("0001001"));
  assert.equal(payload.needsAttention[0].href.indexOf(real), -1);
  assert.equal(payload.catalogs.customers[0], overlayCustomerFilterAlias("0001001"));
  assert.deepEqual(original.catalogs.customers, [real, "A2K ELECTRIC"]);
  assert.equal(original.rows[0].customer, real);
});

test("Demo Operations writer options overlay; selected fake writer maps back for SQL", function () {
  const realWriters = ["CHAIM KLEIN", "Gary Lemberg", "SHLOMO BRAVER", "DDI ADMINISTRATOR"];
  const input = {
    catalogs: { warehouses: ["1"], writers: realWriters.slice(), yearMonths: ["2026-01"] },
    writers: realWriters.slice(),
    ordersByWriter: [{ label: "CHAIM KLEIN", value: 12 }],
    linesByWriter: [{ label: "Gary Lemberg", value: 40 }],
    openOrders: [{ orderNum: "SO-1", customer: "NET POWERELECTRICCORP", writer: "CHAIM KLEIN", openAmt: 88 }],
  };
  const original = JSON.parse(JSON.stringify(input));
  const payload = applyDemoOverlay(input);
  assert.deepEqual(input, original);
  assert.equal(payload.catalogs.warehouses[0], "1");
  for (let i = 0; i < realWriters.length; i++) {
    const real = realWriters[i];
    const fake = overlaySalesmanName(real);
    assert.notEqual(fake, real);
    assert.equal(payload.writers[i], fake);
    assert.equal(payload.catalogs.writers[i], fake);
    assert.equal(JSON.stringify(payload).indexOf(real), -1);
    assert.equal(resolveInformWriter(fake, realWriters), real);
    assert.equal(resolveInformWriter(real, realWriters), real);
  }
  assert.equal(payload.ordersByWriter[0].label, overlaySalesmanName("CHAIM KLEIN"));
  assert.equal(payload.ordersByWriter[0].value, 12);
  assert.equal(payload.openOrders[0].writer, overlaySalesmanName("CHAIM KLEIN"));
  assert.equal(payload.openOrders[0].customer, overlayCustomerName("NET POWERELECTRICCORP"));
  assert.equal(payload.openOrders[0].openAmt, 88);
  const selected = payload.writers[0];
  const resolved = resolveInformWriter(selected, original.writers);
  const matches = original.openOrders.filter(function (row: { writer: string }) {
    return row.writer === resolved;
  });
  assert.equal(resolved, "CHAIM KLEIN");
  assert.equal(matches.length, 1);
});

test("disguised Returns customer filter value maps back to the real name", function () {
  const real = "PINNACLEELECTRIC";
  const candidates = [real, "CONTACTPLUS", "M.R. ELECTRIC"];
  const fake = overlayCustomerFilterAlias(real);
  assert.notEqual(fake, real);
  assert.equal(resolveInformCustomer(fake, candidates), real);
  assert.equal(resolveInformCustomer(real, candidates), DEMO_UNKNOWN_CUSTOMER);
  assert.equal(resolveInformCustomer("all", candidates), "all");
  const rows = [
    { customer: real, returnSales: 900 },
    { customer: "CONTACTPLUS", returnSales: 50 },
  ];
  const filtered = rows.filter(function (row) {
    return row.customer === resolveInformCustomer(fake, candidates);
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].returnSales, 900);
  assert.equal(resolveInformVendor(overlayVendorAlias("EATONCORPORATION"), ["EATONCORPORATION", "3M"]), "EATONCORPORATION");
  assert.equal(resolveInformVendor("EATONCORPORATION", ["EATONCORPORATION", "3M"]), DEMO_UNKNOWN_VENDOR);
  assert.equal(resolveInformVendor(overlayVendorAlias("EATONCORPORATION")), overlayVendorAlias("EATONCORPORATION"));
  assert.equal(resolveInformVendor("02641", ["3M", "AETNA"]), "02641");
  assert.equal(resolveInformBuyer(overlaySalesmanName("Pat"), ["Pat", "Lee"]), "Pat");
});

test("Demo vendor codes stay on selectedVendor, scorecard, and AP hrefs", function () {
  const payload = applyDemoOverlay({
    selectedVendor: "02641",
    selected: { vendor: "02641", name: "3M", score: 88 },
    hrefs: { ap: "/ar-ap-dash/ap-open?vendor=02641" },
    vendors: ["3M", "AETNA"],
  });
  assert.equal(payload.selectedVendor, "02641");
  assert.equal(payload.selected.vendor, "02641");
  assert.equal(payload.selected.name, overlayVendorName("3M"));
  assert.equal(payload.hrefs.ap, "/ar-ap-dash/ap-open?vendor=02641");
  assert.deepEqual(payload.vendors, [overlayVendorAlias("3M"), overlayVendorAlias("AETNA")]);
  const named = applyDemoOverlay({ selectedVendor: "3M" });
  assert.equal(named.selectedVendor, overlayVendorAlias("3M"));
});

function hrefCustomerParam(href: string): string {
  const raw = String(href || "");
  const qAt = raw.indexOf("?");
  if (qAt < 0) return "";
  const qs = raw.slice(qAt + 1).replace(/\+/g, " ");
  return decodeURIComponent(new URLSearchParams(qs).get("customer") || "");
}

test("Demo Returns filter pick and Needs Attention href reverse-map against name+cust_num pairs", function () {
  const real = "M.R. ELECTRIC";
  const cust = "0000189";
  const other = "A2K ELECTRIC";
  const pairs = [
    { custNum: cust, name: real },
    { custNum: "0001002", name: other },
  ];
  const input = {
    catalogs: { customers: [real, other], products: ["SKU-1"] },
    rows: [
      { customer: real, cust_num: cust, returnSales: 4400, salesman: "CHAIM KLEIN" },
      { customer: other, cust_num: "0001002", returnSales: 1200, salesman: "Gary Lemberg" },
    ],
    needsAttention: [
      {
        id: "customer-" + real,
        title: real,
        detail: "Return $ 4,400 vs 800 LYTD",
        href: "/returns-dash/lines?customer=" + encodeURIComponent(real),
        value: 3600,
      },
    ],
  };
  const payload = applyDemoOverlay(input);
  const displayAlias = overlayCustomerName(cust);
  const filterAlias = overlayCustomerFilterAlias(cust);
  assert.equal(payload.catalogs.customers[0], filterAlias);
  assert.notEqual(displayAlias, overlayCustomerName(real));
  assert.equal(payload.needsAttention[0].title, displayAlias);
  const hrefCustomer = hrefCustomerParam(payload.needsAttention[0].href);
  assert.equal(hrefCustomer, filterAlias);
  assert.equal(resolveInformCustomer(payload.catalogs.customers[0], pairs), real);
  assert.equal(resolveInformCustomer(hrefCustomer, pairs), real);
  assert.equal(resolveInformCustomer(real, pairs), DEMO_UNKNOWN_CUSTOMER);
  assert.equal(resolveInformCustomer(displayAlias, [real, other]), DEMO_UNKNOWN_CUSTOMER);
});

test("Demo Open Orders customer filter reverse-maps against name+cust_num pairs", function () {
  const real = "M.R. ELECTRIC";
  const cust = "0000189";
  const other = "NET POWERELECTRICCORP";
  const pairs = [
    { custNum: cust, name: real },
    { custNum: "0004419", name: other },
  ];
  const payload = applyDemoOverlay({
    warehouses: ["1"],
    writers: ["CHAIM KLEIN"],
    customers: [real, other],
    shipvias: ["UPS"],
    openOrders: [{ orderNum: "SO-1", customer: real, cust_num: cust, writer: "CHAIM KLEIN", openAmt: 88 }],
  });
  const displayAlias = overlayCustomerName(cust);
  const filterAlias = overlayCustomerFilterAlias(cust);
  assert.equal(payload.customers[0], filterAlias);
  assert.notEqual(displayAlias, overlayCustomerName(real));
  assert.equal(payload.openOrders[0].customer, displayAlias);
  assert.equal(resolveInformCustomer(payload.customers[0], pairs), real);
  assert.equal(resolveInformCustomer(real, pairs), DEMO_UNKNOWN_CUSTOMER);
  assert.equal(resolveInformCustomer(displayAlias, [real, other]), DEMO_UNKNOWN_CUSTOMER);
});

test("Demo 360 dated invoice drills keep real cust keys and from/to", function () {
  const real = "M.R. ELECTRIC";
  const cust = "0000189";
  const href =
    "/invoice-dash/drilldown?metric=invoices&cust=" +
    cust +
    "&from=2026-01-01&to=2026-10-18";
  const lytd =
    "/invoice-dash/drilldown?metric=invoices&cust=" +
    cust +
    "&from=2025-01-01&to=2025-10-18";
  const payload = applyDemoOverlay({
    identity: { cust: cust, name: real },
    hrefs: { invoices: href, lytdInvoices: lytd },
    sales: { ytd: 672000, gp: 80000, invoices: 2, ytdStart: "2026-01-01", ytdEnd: "2026-10-18" },
  });
  assert.equal(payload.identity.cust, cust);
  assert.notEqual(payload.identity.name, real);
  assert.equal(payload.identity.name, overlayCustomerName(cust));
  assert.equal(JSON.stringify(payload).indexOf(real), -1);
  assert.equal(payload.hrefs.invoices.indexOf("cust=" + cust) >= 0, true);
  assert.equal(payload.hrefs.invoices.indexOf("from=2026-01-01") >= 0, true);
  assert.equal(payload.hrefs.invoices.indexOf("to=2026-10-18") >= 0, true);
  assert.equal(payload.hrefs.lytdInvoices.indexOf("from=2025-01-01") >= 0, true);
  assert.equal(payload.sales.ytd, 672000);
  assert.equal(payload.sales.gp, 80000);
  assert.equal(payload.sales.invoices, 2);
});

test("Demo hrefs overlay Returns customer names; 360 and Invoice keys stay real", function () {
  const real = "A ELECTRICAL SUPPLY CORP";
  const payload = applyDemoOverlay({
    needsAttention: [
      {
        title: real,
        href: "/returns-dash/lines?customer=" + encodeURIComponent(real) + "&writer=" + encodeURIComponent("CHAIM KLEIN"),
      },
    ],
    drill: { href: "/invoice-dash/drilldown?year=2026&month=9&salesman=Lee&cust=1001" },
    customer360: { href: "/mikes-360/customer?year=2026&salesman=Lee&customer=1001" },
  });
  const returnsHref = decodeURIComponent(String(payload.needsAttention[0].href).replace(/\+/g, " "));
  assert.equal(returnsHref.indexOf(real), -1);
  assert.equal(returnsHref.indexOf("CHAIM KLEIN"), -1);
  assert.equal(returnsHref.indexOf(overlayCustomerFilterAlias(real)) >= 0, true);
  assert.equal(returnsHref.indexOf(overlaySalesmanName("CHAIM KLEIN")) >= 0, true);
  assert.equal(payload.drill.href.indexOf("cust=1001") >= 0, true);
  assert.equal(payload.drill.href.indexOf("salesman=Lee") >= 0, true);
  assert.equal(payload.customer360.href.indexOf("customer=1001") >= 0, true);
  assert.equal(payload.customer360.href.indexOf("salesman=Lee") >= 0, true);
});

test("Quotes ranked customer rows overlay names; option string arrays overlay for display", function () {
  const real = "AJSM SERVICES INC";
  const payload = applyDemoOverlay({
    topSales: [{ cust: "0001001", name: real, sales: 12 }],
    customers: [real, "M.R. ELECTRIC"],
  });
  assert.deepEqual(payload.customers, [
    overlayCustomerFilterAlias("0001001"),
    overlayCustomerFilterAlias("M.R. ELECTRIC"),
  ]);
  assert.equal(payload.topSales[0].name, overlayCustomerName("0001001"));
  assert.notEqual(payload.topSales[0].name, real);
  assert.equal(payload.topSales[0].cust, "0001001");
  assert.equal(payload.topSales[0].sales, 12);
});

test("name dictionary rewrites sibling free-text; Coder 1 stamp stays id-based", function () {
  const real = "M.R. ELECTRIC";
  const cust = "0000189";
  const disguised = overlayCustomerName(cust);
  const input = {
    mikeBrief: {
      health: "Strained",
      headline: "Strained. Overdue AR is heavy.",
      drivers: ["Forecast: " + real + " is on track to keep giving back GP$."],
      text: "Call " + real + " this morning.",
      detail: real + " margin eroded.",
      why: real + " GP$ versus last year.",
    },
    predictionGroups: [
      {
        type: "margin_erosion",
        items: [
          {
            title: "Forecast margin erosion · " + real,
            forecast: "Prediction: " + real + " is on track to keep giving back GP$.",
            subject: { kind: "customer", key: cust, name: real },
          },
        ],
      },
    ],
  };
  const original = JSON.parse(JSON.stringify(input));
  const payload = applyDemoOverlay(input);
  assert.deepEqual(input, original);
  assert.equal(JSON.stringify(payload).indexOf(real), -1);
  assert.equal(payload.mikeBrief.drivers[0].indexOf(disguised) >= 0, true);
  assert.equal(payload.mikeBrief.text.indexOf(disguised) >= 0, true);
  assert.equal(payload.mikeBrief.detail.indexOf(disguised) >= 0, true);
  assert.equal(payload.mikeBrief.why.indexOf(disguised) >= 0, true);
  assert.equal(payload.predictionGroups[0].items[0].title.indexOf(disguised) >= 0, true);
  assert.equal(payload.predictionGroups[0].items[0].subject.key, cust);
  assert.equal(payload.predictionGroups[0].items[0].subject.name, disguised);

  const stamped = applyDemoOverlay({
    nteCustomerId: cust,
    accountName: real,
    drivers: [real + " YTD GP$ $8,800"],
    forecast: real + " is on track.",
  });
  assert.equal(stamped.nteCustomerId, cust);
  assert.equal(stamped.accountName, disguised);
  assert.equal(stamped.drivers[0].indexOf(real), -1);
  assert.equal(stamped.drivers[0].indexOf(disguised) >= 0, true);
  assert.equal(stamped.forecast.indexOf(disguised) >= 0, true);
  assert.equal(stamped.drivers[0].indexOf("YTD GP$ $8,800") >= 0, true);

  const filters = applyDemoOverlay({
    customers: [real],
    selectedCustomer: real,
    mikeBrief: { text: "See " + real },
    overdue: [{ name: real, total: 12 }],
  });
  assert.deepEqual(filters.customers, [overlayCustomerFilterAlias(real)]);
  assert.equal(filters.selectedCustomer, overlayCustomerFilterAlias(real));
  assert.equal(filters.mikeBrief.text.indexOf(real), -1);
  assert.equal(filters.overdue[0].total, 12);
});

test("Demo overlay disguises vendor/prospect/contact/opportunity predictions; aggregate kinds stay put", function () {
  const vendor = "EATON CORPORATION";
  const prospect = "NORTHLINE PROSPECT LLC";
  const contact = "Quiet Rivera";
  const opportunity = "Pump Package Deal For Acme";

  const vendorPred = makePrediction({
    type: "supplier_reliability",
    typeLabel: "Supplier reliability",
    subjectKey: vendor,
    title: "Forecast supplier risk · " + vendor,
    forecast: vendor + " looks unreliable on inbound timing/fill if recent PO and invoice fill patterns hold.",
    confidencePct: 72,
    drivers: ["8 overdue open POs of 12 open (67%)"],
    action: "Open Vendor 360 and reset stocking or dual-source.",
    href: "/mikes-360/vendor?vendor=" + encodeURIComponent(vendor),
    subject: { kind: "vendor", key: vendor, name: vendor },
  });

  const prospects = predictCrmProspectStall(
    [
      {
        id: "p-stall",
        companyName: prospect,
        contactName: "Lee",
        status: "open",
        createdAt: "2026-06-01",
      },
    ],
    "2026-09-18"
  );
  assert.equal(prospects.length >= 1, true);

  const contacts = predictCrmContactGap(
    [{ id: "o-gap", name: opportunity, stage: "Lead", contactId: "", nteCustomerId: "nte-1", accountName: "Acme" }],
    [{ id: "c-thin", name: contact, email: "", phone: "", nteCustomerId: "nte-1" }]
  );
  assert.equal(contacts.length >= 1, true);

  const opps = predictCrmPipelineSlip(
    [
      {
        id: "o-slip",
        name: opportunity,
        stage: "Quote",
        amount: 12000,
        closeDate: "2026-09-01",
        createdAt: "2026-07-01",
        accountName: "Acme",
        owner: "Pat",
        probability: 20,
        quoteCount: 0,
      },
    ],
    "2026-09-18"
  );
  assert.equal(opps.length >= 1, true);

  const payload = applyDemoOverlay({
    predictionGroups: [
      { type: "supplier_reliability", items: [vendorPred] },
      { type: "crm_prospect_stall", items: prospects },
      { type: "crm_contact_gap", items: contacts },
      { type: "crm_pipeline_slip", items: opps },
      {
        type: "collections",
        items: [
          {
            title: "Forecast collections risk · open AR",
            forecast: "Open AR $7.90M has $5.61M past due.",
            subject: { kind: "ledger", key: "open-ar", name: "Open AR" },
          },
        ],
      },
      {
        type: "late_po",
        items: [
          {
            title: "Forecast inbound risk · 4 late open POs",
            forecast: "Late inbound stays elevated if those dates do not move in.",
            subject: { kind: "po-set", key: "late", name: "Late inbound" },
          },
        ],
      },
      {
        type: "supplier_reliability",
        items: [
          {
            title: "Supplier reliability · insufficient data",
            forecast: "Not enough open POs or completed lines to score supplier reliability.",
            subject: { kind: "vendor-set", key: "insufficient", name: "Supplier reliability" },
          },
        ],
      },
    ],
  });

  function displayBlob(item: { title?: string; forecast?: string; drivers?: string[]; action?: string; subject?: { name?: string } }) {
    return JSON.stringify({
      title: item.title,
      forecast: item.forecast,
      drivers: item.drivers,
      action: item.action,
      subjectName: item.subject && item.subject.name,
    });
  }
  const vendorItem = payload.predictionGroups[0].items[0];
  const prospectItem = payload.predictionGroups[1].items[0];
  const contactBlobs = payload.predictionGroups[2].items.map(displayBlob).join("\n");
  const oppItem = payload.predictionGroups[3].items[0];
  assert.equal(displayBlob(vendorItem).indexOf(vendor), -1);
  assert.notEqual(vendorItem.subject.name, vendor);
  assert.equal(vendorItem.title.indexOf(vendor), -1);
  assert.equal(vendorItem.forecast.indexOf(vendor), -1);
  assert.equal(displayBlob(prospectItem).indexOf(prospect), -1);
  assert.equal(contactBlobs.indexOf(contact), -1);
  assert.equal(contactBlobs.indexOf(opportunity), -1);
  assert.equal(displayBlob(oppItem).indexOf(opportunity), -1);

  assert.equal(payload.predictionGroups[4].items[0].subject.name, "Open AR");
  assert.equal(payload.predictionGroups[4].items[0].forecast.indexOf("Open AR") >= 0, true);
  assert.equal(payload.predictionGroups[5].items[0].subject.name, "Late inbound");
  assert.equal(JSON.stringify(payload.predictionGroups[5].items[0]).indexOf("Late inbound") >= 0, true);
  assert.equal(payload.predictionGroups[6].items[0].subject.name, "Supplier reliability");
  assert.equal(payload.predictionGroups[6].items[0].title.indexOf("Supplier reliability") >= 0, true);
});

test("scorecard driver labels are never aliased as customer names", function () {
  const real = "M.R. ELECTRIC";
  const cust = "0000189";
  const payload = applyDemoOverlay({
    identity: { cust: cust, name: real },
    scorecard: { selected: { cust: cust, name: real, score: 41.2 } },
    digIn: {
      title: "Customer — Dig in",
      kind: "Customer",
      subtitle: real,
      driversHurt: [
        {
          id: "growth",
          name: "Year-over-year growth",
          short: "Growth",
          kind: "hurt",
          contribution: -12,
          delta: -8,
          scoreLabel: "0.5 / 100",
          detail: "0.5 percentile · 767 peers · -52.1% vs LYTD",
        },
        {
          id: "onTime",
          name: "On-time payment",
          short: "Pay",
          kind: "hurt",
          contribution: -6,
          delta: -4,
          scoreLabel: "12.0 / 100",
          detail: "12.0 percentile · 767 peers",
        },
      ],
      driversHelp: [
        {
          id: "sales",
          name: "Sales volume",
          short: "Sales",
          kind: "help",
          contribution: 4,
          delta: 3,
          scoreLabel: "60.0 / 100",
          detail: "60.0 percentile · 767 peers",
        },
      ],
    },
  });
  assert.equal(payload.identity.name, overlayCustomerName(cust));
  assert.notEqual(payload.identity.name, real);
  assert.equal(payload.digIn.driversHurt[0].name, "Year-over-year growth");
  assert.equal(payload.digIn.driversHurt[1].name, "On-time payment");
  assert.equal(payload.digIn.driversHelp[0].name, "Sales volume");
  assert.equal(payload.digIn.driversHurt[0].detail, "0.5 percentile · 767 peers · -52.1% vs LYTD");
  assert.notEqual(payload.digIn.driversHurt[0].name, overlayCustomerName("Year-over-year growth"));
  assert.equal(payload.digIn.driversHurt[0].name.indexOf("Wholesale"), -1);
  assert.equal(payload.digIn.driversHurt[0].name.indexOf("Group"), -1);
});

test("unrecognized subject kinds disguise real names instead of leaking them", function () {
  const real = "Smith Plumbing Co";
  const kinds = ["product", "sku", "product-line", "branch", "writer", "buyer", "category", "unknownkind"];
  for (let i = 0; i < kinds.length; i++) {
    const kind = kinds[i];
    const itemPayload = applyDemoOverlay({
      items: [{ kind: kind, key: "K123", name: real }],
    });
    assert.notEqual(itemPayload.items[0].name, real, kind + " item leaked the real name");
    assert.equal(String(itemPayload.items[0].name).indexOf(real), -1, kind + " item still contains the real name");

    const predictionPayload = applyDemoOverlay({
      items: [{ kind: "prediction", subject: { kind: kind, key: "K123", name: real } }],
    });
    assert.notEqual(predictionPayload.items[0].subject.name, real, kind + " prediction subject leaked the real name");
    assert.equal(
      String(predictionPayload.items[0].subject.name).indexOf(real),
      -1,
      kind + " prediction subject still contains the real name"
    );
  }
});

test("Demo overlay keeps neon Date open-order rows formatable as ISO", function () {
  const iso = "2026-10-16T00:00:00.000Z";
  const payload = applyDemoOverlay({
    orders: {
      recent: [
        {
          orderNum: "396568",
          ordDate: new Date(iso),
          status: "Shippable",
          age: "0-30",
          openMdse: 485,
        },
      ],
    },
  });
  const overlaid = payload.orders.recent[0].ordDate;
  assert.equal(Object.prototype.toString.call(overlaid), "[object Date]");
  assert.equal(formatDate(overlaid), "Oct 16, 2026");
  assert.equal(formatDate(iso), "Oct 16, 2026");
  assert.notEqual(formatDate(overlaid), "—");
  assert.equal(JSON.stringify(overlaid).indexOf("[object Object]"), -1);
});

test("Demo overlay keeps the live tenant-admin ISO ordDate payload and does not rename the key", function () {
  const iso = "2026-10-16T00:00:00.000Z";
  const recent = [];
  for (let i = 0; i < 8; i++) {
    recent.push({
      orderNum: String(396568 + i),
      ordDate: iso,
      status: "Shippable",
      age: "0-30",
      openMdse: 485 + i,
    });
  }
  const payload = applyDemoOverlay({ orders: { recent: recent } });
  for (let i = 0; i < 8; i++) {
    const row = payload.orders.recent[i];
    assert.equal(row.ordDate, iso);
    assert.equal(Object.prototype.hasOwnProperty.call(row, "ordDate"), true);
    assert.equal(Object.prototype.hasOwnProperty.call(row, "ord_date"), false);
    assert.equal(formatDate(row.ordDate), "Oct 16, 2026");
    assert.equal(formatDate(pickDisplayDate(row, "ordDate")), "Oct 16, 2026");
    assert.notEqual(formatDate(row.ordDate), "—");
  }
  assert.equal(Object.keys(new Date(iso)).length, 0);
});

test("Demo overlay of the scorecard peer picker stays linear and aliases by cust", function () {
  const customers = [];
  for (let i = 0; i < 1500; i++) {
    customers.push({ cust: String(i).padStart(7, "0"), name: "ACME CUSTOMER " + i });
  }
  const t0 = Date.now();
  const payload = applyDemoOverlay({
    customers: customers,
    selected: { cust: "0000189", name: "OAK HARDWARE INC" },
    peers: 1500,
  });
  const ms = Date.now() - t0;
  assert.ok(ms < 2500, "overlay of 1500 scorecard peers took " + ms + "ms");
  assert.equal(payload.customers.length, 1500);
  assert.equal(payload.customers[0].cust, "0000000");
  assert.equal(payload.customers[0].name, overlayCustomerName("0000000"));
  assert.equal(payload.selected.name, overlayCustomerName("0000189"));
  assert.notEqual(payload.selected.name, "OAK HARDWARE INC");
});

test("identity dict keeps short names past 400 longest entries in comment/memo/notes", function () {
  const short = "M.R. Electric";
  const customers = [{ cust: "0000189", name: short }];
  for (let i = 0; i < 420; i++) {
    customers.push({
      cust: String(i + 1).padStart(7, "0"),
      name: "Longest Wholesale Group " + String(i).padStart(3, "0") + " Industrial Supply Partners LLC",
    });
  }
  const payload = applyDemoOverlay({
    customers: customers,
    insights: [
      { comment: "Biggest decliner was " + short + "." },
      { memo: "Follow up with " + short },
      { notes: short + " slipped vs LYTD" },
      { reason: "Lost " + short },
    ],
  });
  const alias = overlayCustomerName("0000189");
  assert.notEqual(alias, short);
  assert.equal(payload.insights[0].comment.indexOf(short), -1);
  assert.equal(payload.insights[1].memo.indexOf(short), -1);
  assert.equal(payload.insights[2].notes.indexOf(short), -1);
  assert.equal(payload.insights[3].reason.indexOf(short), -1);
  assert.ok(payload.insights[0].comment.indexOf(alias) >= 0);
  assert.ok(payload.insights[1].memo.indexOf(alias) >= 0);
  assert.ok(payload.insights[2].notes.indexOf(alias) >= 0);
  assert.ok(payload.insights[3].reason.indexOf(alias) >= 0);
});

test("identity dict harvests customers arrays larger than 64 for sibling comments", function () {
  const short = "M.R. Electric";
  const customers = [];
  for (let i = 0; i < 70; i++) {
    customers.push({ cust: String(i + 1).padStart(7, "0"), name: "Peer Account " + i });
  }
  customers.push({ cust: "0000189", name: short });
  const payload = applyDemoOverlay({
    customers: customers,
    insights: [{ comment: "See " + short + "." }],
  });
  const alias = overlayCustomerName("0000189");
  assert.equal(payload.customers.length, 71);
  assert.equal(payload.insights[0].comment.indexOf(short), -1);
  assert.ok(payload.insights[0].comment.indexOf(alias) >= 0);
  assert.equal(payload.insights[0].comment, "See " + alias + ".");
});

test("identity dict replace of 5000 names across 5000 strings finishes well under 1s", function () {
  const customers = [];
  const comments = [];
  for (let i = 0; i < 5000; i++) {
    const name = "Acme Customer " + String(i).padStart(4, "0");
    customers.push({ cust: String(i).padStart(7, "0"), name: name });
    comments.push("Note about " + name + " this period.");
  }
  const t0 = Date.now();
  const payload = applyDemoOverlay({ customers: customers, comments: comments });
  const ms = Date.now() - t0;
  assert.ok(ms < 1000, "5000 names x 5000 strings took " + ms + "ms");
  assert.equal(payload.comments[0].indexOf("Acme Customer 0000"), -1);
  assert.equal(payload.comments[4999].indexOf("Acme Customer 4999"), -1);
  assert.ok(payload.comments[0].indexOf(overlayCustomerName("0000000")) >= 0);
});

test("Returns overview alias from Needs Attention resolves on lines with the same CUSTOMER label", function () {
  const real = "OAK HARDWARE INC";
  const cust = "0004419";
  const overview = applyDemoOverlay({
    catalogs: { customers: [real] },
    topCustomers: [{ label: real, custNum: cust, value: 7 }],
    needsAttention: [
      {
        id: "customer-" + real,
        title: real,
        custNum: cust,
        detail: "Return $ 7 vs 0 LYTD",
        href: "/returns-dash/lines?customer=" + encodeURIComponent(real),
        value: 7,
      },
    ],
    kpis: { returnLines: 1, returnSales: 7 },
  });
  const alias = overview.needsAttention[0].title;
  const filterAlias = overlayCustomerFilterAlias(cust);
  assert.equal(alias, overlayCustomerName(cust));
  assert.notEqual(alias, overlayCustomerName(real));
  assert.equal(overview.topCustomers[0].label, alias);
  assert.equal(overview.catalogs.customers[0], filterAlias);
  const hrefAlias = hrefCustomerParam(overview.needsAttention[0].href);
  assert.equal(hrefAlias, filterAlias);
  const pairs = [{ custNum: cust, name: real }];
  assert.equal(resolveInformCustomer(filterAlias, pairs), real);
  assert.equal(resolveInformCustomer(real, pairs), DEMO_UNKNOWN_CUSTOMER);
  const lines = applyDemoOverlay({
    catalogs: { customers: [real] },
    rows: [{ customer: real, custNum: cust, sales: 7 }],
  });
  assert.equal(lines.rows[0].customer, alias);
  assert.equal(lines.catalogs.customers[0], filterAlias);
});

test("Demo PO ref matching another vendor's real name uses the full alias map", function () {
  resetVendorAliasMapForTests();
  resetCustomerFilterAliasForTests();
  setOverlayVendorCompanyTag("yb");
  setOverlayCustomerCompanyTag("yb");
  rememberVendorCandidates("yb", ["3M", "ALL STAR LIGHTING"]);
  rememberCustomerCandidates("yb", [{ custNum: "0000189", name: "PINNACLEELECTRIC" }]);
  const otherVendor = "ALL STAR LIGHTING";
  const alias = overlayVendorAlias(otherVendor);
  const customerAlias = overlayCustomerFilterAlias("PINNACLEELECTRIC");
  const payload = applyDemoOverlay(
    {
      dash: "ap-open",
      rows: [
        { invoiceNum: "A-1", vendor: "3M", poRef: otherVendor, balance: 50 },
        { invoiceNum: "A-2", vendor: "3M", poRef: "4500123", balance: 12 },
        { invoiceNum: "A-3", vendor: "3M", poRef: "JOB-WEST", balance: 8 },
        { invoiceNum: "A-4", vendor: "3M", custPo: "PINNACLEELECTRIC", balance: 4 },
      ],
    },
    undefined,
    undefined,
    "yb"
  );
  assert.equal(payload.rows[0].poRef, alias);
  assert.notEqual(payload.rows[0].poRef, otherVendor);
  assert.equal(payload.rows[1].poRef, "4500123");
  assert.match(payload.rows[2].poRef, /^REF-[0-9A-F]{8}$/);
  assert.equal(payload.rows[2].poRef, overlayReferenceText("JOB-WEST"));
  assert.equal(payload.rows[3].custPo, customerAlias);
  assert.equal(overlayReferenceText("4500123"), "4500123");
  assert.equal(overlayReferenceText(otherVendor), alias);
  resetVendorAliasMapForTests();
  resetCustomerFilterAliasForTests();
});

test("Demo overlay copies all 360 open-quote rows, not the first 8", function () {
  const recent = [];
  for (let i = 0; i < 12; i++) {
    recent.push({
      quoteNum: "Q0700" + String(40 + i),
      quoted: 5000,
      cust: "0007287",
      status: "Open",
    });
  }
  const overlaid = applyDemoOverlay({
    quotes: {
      ok: true,
      data: { kpis: { openQuotes: 12, openQuoted: 60000 }, recent: recent, matching: 12, truncated: false },
    },
    sources: [{ label: "Quotes", href: "/open-order-dash/quotes", metric: "quotes outstanding" }],
  });
  assert.equal(overlaid.quotes.data.recent.length, 12);
  assert.equal(overlaid.quotes.data.recent[7].quoteNum, "Q070047");
  assert.equal(overlaid.quotes.data.recent[11].quoteNum, "Q070051");
  assert.equal(overlaid.sources[0].label, "Quotes");
});
