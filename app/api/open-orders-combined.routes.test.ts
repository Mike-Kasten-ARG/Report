/**
 * Open Orders combined (PR A): list APIs on TenantScope.
 * Real handlers. SQL is mocked; memberships + salesman scope are injected.
 */
import assert from "node:assert/strict";
import { after, afterEach, before, mock, test } from "node:test";
import { setSessionAuthForTests } from "../lib/auth/sessionTenant";
import { parseYearMonth } from "../lib/parseYearMonth";
import { setTenantScopeReadersForTests } from "../lib/tenant-scope";
import {
  readHandlerResponse,
  routeRequest,
  type SqlCall,
} from "../lib/auth/salesmanScopeRouteHarness";

const CPG_ID = "11111111-1111-1111-1111-111111111111";
const BF_ID = "22222222-2222-2222-2222-222222222222";
const USER_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const CPG = { id: CPG_ID, tag: "cpg", name: "CPG" };
const BF = { id: BF_ID, tag: "bf", name: "BF" };

type SessionUser = {
  userId: string;
  username: string;
  isMaster: boolean;
  forceDemo: boolean;
  tenantId: string;
  tenantCompanyTag: string;
  tenantName: string;
  tenantSelection: string;
  allowedTenantIds: string[];
  allowedTabs: string[] | null;
  allowedProducts: string[];
  userType: string;
  slsmanCodes: string[];
};

const sessionBox: { current: { user: SessionUser } | null } = { current: null };
const sqlCalls: SqlCall[] = [];
let salesmanRows: Array<{
  userId: string;
  tenantId: string;
  userType: "tenant_admin" | "salesman";
  slsmanCodes: string[];
}> = [];
let productAccessByTenant: Record<string, string[]> | null = null;

function combinedUser(partial?: Partial<SessionUser>): SessionUser {
  return {
    userId: USER_ID,
    username: "pat",
    isMaster: false,
    forceDemo: false,
    tenantId: CPG_ID,
    tenantCompanyTag: "cpg",
    tenantName: "CPG",
    tenantSelection: "all",
    allowedTenantIds: [CPG_ID, BF_ID],
    allowedTabs: null,
    allowedProducts: ["bi", "collections"],
    userType: "tenant_admin",
    slsmanCodes: [],
    ...partial,
  };
}

function useSession(user: SessionUser) {
  sessionBox.current = { user: user };
  setSessionAuthForTests(async function () {
    return sessionBox.current;
  });
}

function installReaders() {
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [CPG, BF];
    },
    salesmanScopes: async function () {
      return salesmanRows.slice();
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function (tenantId) {
      if (productAccessByTenant && tenantId && productAccessByTenant[tenantId]) {
        return productAccessByTenant[tenantId].slice();
      }
      return ["bi", "collections"];
    },
  });
}

function asTags(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (let i = 0; i < value.length; i++) {
    const tag = String(value[i] || "").trim().toLowerCase();
    if (tag === "cpg" || tag === "bf") out.push(tag);
  }
  return out;
}

function tagsFromValues(values: unknown[]): string[] {
  for (let i = 0; i < values.length; i++) {
    const tags = asTags(values[i]);
    if (tags.length) return tags;
  }
  return [];
}

function boundSql(call: { strings: string[]; values: unknown[] }) {
  let out = "";
  for (let i = 0; i < call.strings.length; i++) {
    out += call.strings[i];
    if (i < call.values.length) out += JSON.stringify(call.values[i]);
  }
  return out;
}

function writerFilterFromCall(strings: string[], values: unknown[]) {
  let writer: string | null = null;
  let writerTenant = "";
  for (let i = 0; i < strings.length; i++) {
    if (strings[i].indexOf("NULLIF(TRIM(h.writer)") < 0) continue;
    if (strings[i].indexOf("= LOWER(") < 0) continue;
    writer = values[i] == null ? null : String(values[i]);
    writerTenant = i > 0 && values[i - 1] != null ? String(values[i - 1]) : "";
    break;
  }
  return { writer: writer, writerTenant: writerTenant };
}

function drillOrderRows(tags: string[], writer: string | null, writerTenant: string) {
  const all = [
    {
      order_num: "431323",
      tenant_tag: "cpg",
      writer: "DG",
      customer: "MOONLITE BAR-B-Q INN",
      cust_num: "0141510",
      salesman: "14",
      branch: "01",
      warehouse: "01",
      shpvia: "T11",
      state: "KY",
      status: "Back Order",
      age_bucket: "0-30",
      sales: 0,
      order_amt: 0,
      gp: -200,
      ord_date: "2026-10-05",
    },
    {
      order_num: "430987",
      tenant_tag: "cpg",
      writer: "DG",
      customer: "MOONLITE BAR-B-Q INN",
      cust_num: "0141510",
      salesman: "14",
      branch: "01",
      warehouse: "01",
      shpvia: "T11",
      state: "KY",
      status: "Shippable",
      age_bucket: "0-30",
      sales: 541.42,
      order_amt: 541.42,
      gp: 178.05,
      ord_date: "2026-09-29",
    },
    {
      order_num: "430453",
      tenant_tag: "cpg",
      writer: "DG",
      customer: "SENIOR COMMUNITY CENTER",
      cust_num: "0141980",
      salesman: "14",
      branch: "01",
      warehouse: "01",
      shpvia: "T11",
      state: "KY",
      status: "Back Order",
      age_bucket: "0-30",
      sales: 318.3,
      order_amt: 318.3,
      gp: 95.49,
      ord_date: "2026-09-21",
    },
    {
      order_num: "635693",
      tenant_tag: "bf",
      writer: "DG",
      customer: "Owensboro Board of Education",
      cust_num: "0001677",
      salesman: "14",
      branch: "01",
      warehouse: "01",
      shpvia: "T10",
      state: "KY",
      status: "Shippable",
      age_bucket: "0-30",
      sales: 48.22,
      order_amt: 48.22,
      gp: 16.68,
      ord_date: "2026-09-28",
    },
  ];
  const out = [];
  for (let i = 0; i < all.length; i++) {
    const row = all[i];
    if (tags.indexOf(row.tenant_tag) < 0) continue;
    if (writer && row.writer.toLowerCase() !== writer.toLowerCase()) continue;
    if (writerTenant && row.tenant_tag !== writerTenant) continue;
    out.push(row);
  }
  let sales = 0;
  let gp = 0;
  for (let i = 0; i < out.length; i++) {
    sales += Number(out[i].sales);
    gp += Number(out[i].gp);
  }
  return out.map(function (row) {
    return Object.assign({}, row, {
      total_rows: out.length,
      total_sales: sales,
      total_gp: gp,
    });
  });
}

function drillQuoteRows(tags: string[], writer: string | null, writerTenant: string) {
  const orders = drillOrderRows(tags, writer, writerTenant);
  return orders.map(function (row) {
    return {
      quote_num: row.order_num,
      tenant_tag: row.tenant_tag,
      quote_date: row.ord_date,
      exp_date: "2027-01-01",
      customer: row.customer,
      cust_num: row.cust_num,
      salesman: row.salesman,
      branch: row.branch,
      warehouse: row.warehouse,
      writer: row.writer,
      shpvia: row.shpvia,
      status: "Open",
      days_left: 90,
      sales: row.sales,
      gp: row.gp,
      total_rows: row.total_rows,
      total_sales: row.total_sales,
      total_gp: row.total_gp,
    };
  });
}

function rowsForSql(sqlText: string, values: unknown[], strings?: string[]) {
  const tags = tagsFromValues(values);
  const use = tags.length ? tags : ["cpg"];
  const writerFilter = writerFilterFromCall(strings || [], values);
  if (/nte_so_h/.test(sqlText) && /age_bucket/.test(sqlText) && /total_rows/.test(sqlText)) {
    return drillOrderRows(use, writerFilter.writer, writerFilter.writerTenant);
  }
  if (/nte_quotes_h/.test(sqlText) && /days_left/.test(sqlText) && /total_rows/.test(sqlText)) {
    return drillQuoteRows(use, writerFilter.writer, writerFilter.writerTenant);
  }
  if (/nte_so_h/.test(sqlText) && /kind/.test(sqlText)) {
    let orders = 0;
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < use.length; i++) {
      const n = use[i] === "cpg" ? 10 : 5;
      orders += n;
      rows.push({
        kind: "branch",
        label: "DAL",
        n: n,
        sales: n * 10,
        order_amt: n * 11,
        gp: n * 2,
        tenant_tag: use[i],
      });
    }
    rows.unshift({
      kind: "kpi",
      label: "all",
      n: orders,
      sales: orders * 10,
      order_amt: orders * 11,
      gp: orders * 2,
      tenant_tag: null,
    });
    rows.push({
      kind: "status",
      label: "Shippable",
      n: orders,
      sales: orders * 10,
      order_amt: orders * 11,
      gp: orders * 2,
      tenant_tag: null,
    });
    return rows;
  }
  if (/nte_quotes_h/.test(sqlText) && /as quote_date/.test(sqlText) && /as converted/.test(sqlText)) {
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < use.length; i++) {
      const tag = use[i];
      const n = tag === "cpg" ? 4 : 2;
      for (let q = 0; q < n; q++) {
        rows.push({
          order_num: tag.toUpperCase() + "-Q" + (q + 1),
          customer_name: "Shared Co",
          cust: "1001",
          branch: "DAL",
          warehouse: "WH-A",
          writer: "Pat",
          shpvia: "UPS",
          sales: tag === "cpg" ? 50 : 25,
          gp: tag === "cpg" ? 10 : 5,
          quote_date: "2026-09-01",
          exp_date: "2027-01-01",
          converted: q === 0,
        });
      }
    }
    return rows;
  }
  if (/nte_quotes_h/.test(sqlText) && /fulfilled_pct|avg_quote/.test(sqlText)) {
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < use.length; i++) {
      rows.push({
        tenant_tag: use[i],
        cust: "1001",
        name: "Shared Co",
        sales: use[i] === "cpg" ? 200 : 50,
        quotes: use[i] === "cpg" ? 4 : 2,
        converted: use[i] === "cpg" ? 2 : 1,
        avg_quote: use[i] === "cpg" ? 50 : 25,
        fulfilled_pct: 50,
      });
    }
    return rows;
  }
  if (/SELECT DISTINCT/.test(sqlText) && /as label/.test(sqlText)) {
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < use.length; i++) {
      rows.push({ tenant_tag: use[i], label: "DG" });
      rows.push({ tenant_tag: use[i], label: "Shared Co" });
    }
    return rows;
  }
  return [];
}

function createWaveSql(calls: SqlCall[]) {
  function sql(strings: TemplateStringsArray | string, ...values: unknown[]) {
    if (typeof strings === "string") {
      calls.push({ strings: [strings], values: values });
      return Promise.resolve(rowsForSql(strings, values));
    }
    const parts = Array.from(strings);
    calls.push({ strings: parts, values: values });
    return Promise.resolve(rowsForSql(parts.join(""), values, parts));
  }
  (sql as { transaction?: (fn: (inner: typeof sql) => unknown) => Promise<unknown> }).transaction = function (fn) {
    return Promise.resolve(fn(sql));
  };
  return sql;
}

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    auth: async function () {
      return sessionBox.current;
    },
    handlers: {},
    signIn: async function () {},
    signOut: async function () {},
  },
});

mock.module(new URL("../lib/db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return createWaveSql(sqlCalls);
    },
    parseYearMonth: parseYearMonth,
  },
});

process.env.DATABASE_URL = process.env.DATABASE_URL || "postgres://open-orders-combined-test";

type Handler = (request: Request) => Promise<Response>;

const handlers: {
  openOrders?: Handler;
  quotes?: Handler;
  quoteCustomers?: Handler;
  drilldown?: Handler;
  exportDrill?: Handler;
} = {};

before(async function () {
  installReaders();
  const openOrders = await import("./open-orders/route.ts");
  const quotes = await import("./quotes/route.ts");
  const quoteCustomers = await import("./quotes/customers/route.ts");
  const drilldown = await import("./drilldown/route.ts");
  const exportDrill = await import("./drilldown/export/route.ts");
  handlers.openOrders = openOrders.GET as Handler;
  handlers.quotes = quotes.GET as Handler;
  handlers.quoteCustomers = quoteCustomers.GET as Handler;
  handlers.drilldown = drilldown.GET as Handler;
  handlers.exportDrill = exportDrill.GET as Handler;
});

afterEach(function () {
  salesmanRows = [];
  productAccessByTenant = null;
  sqlCalls.length = 0;
  setTenantScopeReadersForTests(null);
  installReaders();
});

after(function () {
  setSessionAuthForTests(null);
  setTenantScopeReadersForTests(null);
});

function requireHandler(name: keyof typeof handlers): Handler {
  const handler = handlers[name];
  if (!handler) throw new Error("handler not loaded: " + name);
  return handler;
}

async function invoke(name: keyof typeof handlers, request: Request) {
  sqlCalls.length = 0;
  const res = await requireHandler(name)(request);
  return readHandlerResponse(res);
}

test("single-tenant open-orders output omits tenant on branches", async function () {
  useSession(
    combinedUser({
      tenantSelection: CPG_ID,
      allowedTenantIds: [CPG_ID],
    })
  );
  const res = await invoke("openOrders", routeRequest("/api/open-orders", "tenant=cpg"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(Number(res.body.kpis.orders), 10);
  const branches = Array.isArray(res.body.branches) ? res.body.branches : [];
  assert.equal(branches.length, 1);
  assert.equal(branches[0].label, "DAL");
  assert.equal(branches[0].tenant, undefined);
  assert.doesNotMatch(JSON.stringify(branches[0]), /tenant/);
});

test("combined open-orders totals equal the sum of each tenant and stamp branch tenant", async function () {
  useSession(combinedUser());
  const cpg = await invoke("openOrders", routeRequest("/api/open-orders", "tenant=cpg"));
  const bf = await invoke("openOrders", routeRequest("/api/open-orders", "tenant=bf"));
  const all = await invoke("openOrders", routeRequest("/api/open-orders"));
  assert.equal(cpg.status, 200, JSON.stringify(cpg.body));
  assert.equal(bf.status, 200, JSON.stringify(bf.body));
  assert.equal(all.status, 200, JSON.stringify(all.body));
  assert.equal(Number(all.body.kpis.orders), Number(cpg.body.kpis.orders) + Number(bf.body.kpis.orders));
  assert.equal(Number(all.body.kpis.sales), Number(cpg.body.kpis.sales) + Number(bf.body.kpis.sales));
  const branches = Array.isArray(all.body.branches) ? all.body.branches : [];
  assert.equal(branches.length, 2);
  const tags = branches
    .map(function (row: { tenant?: string }) {
      return String(row.tenant || "");
    })
    .sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
  const joined = sqlCalls
    .map(function (call) {
      return call.strings.join("");
    })
    .join("\n");
  assert.match(joined, /bo\.tenant_tag = TRIM\(h\.tenant_id::text\)/);
  assert.match(joined, /FROM public\.nte_so_h h[\s\S]*unnest\(/);
  assert.doesNotMatch(joined, /FROM public\.nte_so_d d[\s\S]{0,400}unnest\(/);
});

test("combined quotes fans out one header query per tenant then merges", async function () {
  salesmanRows = [
    { userId: USER_ID, tenantId: CPG_ID, userType: "salesman", slsmanCodes: ["CT"] },
    { userId: USER_ID, tenantId: BF_ID, userType: "tenant_admin", slsmanCodes: [] },
  ];
  useSession(combinedUser({ userType: "salesman", slsmanCodes: ["CT"] }));
  const cpg = await invoke("quotes", routeRequest("/api/quotes", "tenant=cpg"));
  const bf = await invoke("quotes", routeRequest("/api/quotes", "tenant=bf"));
  const all = await invoke("quotes", routeRequest("/api/quotes"));
  assert.equal(cpg.status, 200, JSON.stringify(cpg.body));
  assert.equal(bf.status, 200, JSON.stringify(bf.body));
  assert.equal(all.status, 200, JSON.stringify(all.body));
  assert.equal(Number(all.body.kpis.quotes), Number(cpg.body.kpis.quotes) + Number(bf.body.kpis.quotes));
  assert.equal(Number(all.body.kpis.quoted), Number(cpg.body.kpis.quoted) + Number(bf.body.kpis.quoted));
  const quoteQueries = sqlCalls.filter(function (call) {
    const text = call.strings.join("");
    return /nte_quotes_h/.test(text) && /as quote_date/.test(text) && /as converted/.test(text);
  });
  assert.ok(quoteQueries.length >= 2, "expected per-tenant quote header queries, got " + quoteQueries.length);
  const tagSets = quoteQueries.map(function (call) {
    return tagsFromValues(call.values);
  });
  for (let i = 0; i < tagSets.length; i++) {
    assert.equal(tagSets[i].length, 1, "combined quotes query must bind one tenant: " + JSON.stringify(tagSets[i]));
  }
  const seen: Record<string, boolean> = {};
  for (let i = 0; i < tagSets.length; i++) seen[tagSets[i][0]] = true;
  assert.equal(seen.cpg, true);
  assert.equal(seen.bf, true);
  const branches = Array.isArray(all.body.branches) ? all.body.branches : [];
  assert.equal(branches.length, 2);
  const tags = branches
    .map(function (row: { tenant?: string }) {
      return String(row.tenant || "");
    })
    .sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
  const cpgCall = quoteQueries.find(function (call) {
    return tagsFromValues(call.values)[0] === "cpg";
  });
  assert.ok(cpgCall);
  const cpgBound = (cpgCall!.values || [])
    .map(function (value) {
      return Array.isArray(value) ? value.join(",") : String(value);
    })
    .join("|");
  assert.match(cpgBound, /CT/);
  assert.match(cpgCall!.strings.join(""), /unnest\(/);
  assert.match(cpgCall!.strings.join(""), /c\.tenant_tag = TRIM\(h\.tenant_id::text\)/);
});

test("quotes/customers groups by tenant+cust and stamps tenant in combined", async function () {
  useSession(combinedUser());
  const all = await invoke("quoteCustomers", routeRequest("/api/quotes/customers"));
  assert.equal(all.status, 200, JSON.stringify(all.body));
  const top = Array.isArray(all.body.topSales) ? all.body.topSales : [];
  assert.equal(top.length, 2);
  const tags = top
    .map(function (row: { tenant?: string }) {
      return String(row.tenant || "");
    })
    .sort();
  assert.deepEqual(tags, ["bf", "cpg"]);
  assert.equal(String(top[0].cust), "1001");
  const joined = sqlCalls
    .map(function (call) {
      return call.strings.join("");
    })
    .join("\n");
  assert.match(joined, /TRIM\(h\.tenant_id::text\) as tenant_tag[\s\S]*GROUP BY 1, 2/);
  assert.match(joined, /FROM public\.nte_quotes_h h[\s\S]*unnest\(/);
  const single = await invoke("quoteCustomers", routeRequest("/api/quotes/customers", "tenant=cpg"));
  assert.equal(single.status, 200, JSON.stringify(single.body));
  const one = Array.isArray(single.body.topSales) ? single.body.topSales : [];
  assert.equal(one.length, 1);
  assert.equal(one[0].tenant, undefined);
});

test("combined open-orders catalogs are tenant-qualified objects; single stays string[]", async function () {
  useSession(combinedUser());
  const all = await invoke("openOrders", routeRequest("/api/open-orders"));
  assert.equal(all.status, 200, JSON.stringify(all.body));
  const writers = Array.isArray(all.body.writers) ? all.body.writers : [];
  assert.ok(writers.length >= 2, JSON.stringify(writers));
  assert.equal(typeof writers[0], "object");
  const values = writers
    .map(function (row: { value?: string }) {
      return String(row.value || "");
    })
    .sort();
  assert.ok(values.indexOf("bf:DG") >= 0, JSON.stringify(values));
  assert.ok(values.indexOf("cpg:DG") >= 0, JSON.stringify(values));
  const cpgWriter = writers.find(function (row: { value?: string }) {
    return row.value === "cpg:DG";
  });
  assert.equal(cpgWriter.label, "CPG · DG");
  assert.equal(cpgWriter.tenant, "cpg");

  const single = await invoke("openOrders", routeRequest("/api/open-orders", "tenant=cpg"));
  assert.equal(single.status, 200, JSON.stringify(single.body));
  const singleWriters = Array.isArray(single.body.writers) ? single.body.writers : [];
  assert.equal(typeof singleWriters[0], "string");
  assert.ok(singleWriters.indexOf("DG") >= 0, JSON.stringify(singleWriters));
  assert.doesNotMatch(JSON.stringify(singleWriters), /tenant/);
});

test("combined writer=cpg:DG binds CPG only and does not match BF's DG", async function () {
  useSession(combinedUser());
  const res = await invoke("openOrders", routeRequest("/api/open-orders", "writer=cpg:DG"));
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const fact = sqlCalls.find(function (call) {
    const text = call.strings.join("");
    return /nte_so_h/.test(text) && /kind/.test(text);
  });
  assert.ok(fact);
  const bound = boundSql(fact!);
  assert.match(bound, /"cpg"::text = '' OR TRIM\(h\.tenant_id::text\) = "cpg"/);
  assert.match(bound, /LOWER\(COALESCE\(NULLIF\(TRIM\(h\.writer\), ''\), 'Unknown'\)\) = LOWER\("DG"\)/);
  assert.match(bound, /""::text = '' OR TRIM\(h\.tenant_id::text\) = ""[\s\S]*h\.whse/);
});

test("combined quotes catalogs keep colliding writer codes on separate tenants", async function () {
  useSession(combinedUser());
  const all = await invoke("quotes", routeRequest("/api/quotes"));
  assert.equal(all.status, 200, JSON.stringify(all.body));
  const writers = Array.isArray(all.body.writers) ? all.body.writers : [];
  const values = writers
    .map(function (row: { value?: string; label?: string; tenant?: string }) {
      return String(row.value || "");
    })
    .sort();
  assert.ok(values.indexOf("bf:DG") >= 0, JSON.stringify(writers));
  assert.ok(values.indexOf("cpg:DG") >= 0, JSON.stringify(writers));
  assert.equal(typeof writers[0], "object");
  assert.match(String(writers[0].label || ""), / · /);
  const customers = await invoke("quoteCustomers", routeRequest("/api/quotes/customers"));
  assert.equal(customers.status, 200, JSON.stringify(customers.body));
  const catalog = Array.isArray(customers.body.customers) ? customers.body.customers : [];
  assert.equal(typeof catalog[0], "object");
  const custValues = catalog
    .map(function (row: { value?: string }) {
      return String(row.value || "");
    })
    .sort();
  assert.ok(custValues.indexOf("bf:Shared Co") >= 0, JSON.stringify(custValues));
  assert.ok(custValues.indexOf("cpg:Shared Co") >= 0, JSON.stringify(custValues));

  const single = await invoke("quoteCustomers", routeRequest("/api/quotes/customers", "tenant=cpg"));
  assert.equal(single.status, 200, JSON.stringify(single.body));
  const names = Array.isArray(single.body.customers) ? single.body.customers : [];
  assert.equal(typeof names[0], "string");
});

function exclusionNotes(body: { excludedTenants?: Array<{ note?: string; tag?: string }> }) {
  const rows = Array.isArray(body.excludedTenants) ? body.excludedTenants : [];
  return rows.map(function (row) {
    return String(row.note || "");
  });
}

test("open-order combined APIs skip a BI-off tenant in scope instead of 403", async function () {
  productAccessByTenant = {};
  productAccessByTenant[CPG_ID] = ["bi", "collections"];
  productAccessByTenant[BF_ID] = ["collections"];
  useSession(combinedUser());
  const open = await invoke("openOrders", routeRequest("/api/open-orders"));
  assert.equal(open.status, 200, JSON.stringify(open.body));
  assert.equal(Number(open.body.kpis.orders), 10);
  assert.deepEqual(exclusionNotes(open.body), ["BF excluded: no BI access"]);
  const openFact = sqlCalls.find(function (call) {
    const text = call.strings.join("");
    return /nte_so_h/.test(text) && /kind/.test(text);
  });
  assert.ok(openFact);
  assert.deepEqual(tagsFromValues(openFact!.values), ["cpg"]);

  const quotes = await invoke("quotes", routeRequest("/api/quotes"));
  assert.equal(quotes.status, 200, JSON.stringify(quotes.body));
  assert.equal(Number(quotes.body.kpis.quotes), 4);
  assert.deepEqual(exclusionNotes(quotes.body), ["BF excluded: no BI access"]);
  const quoteQueries = sqlCalls.filter(function (call) {
    const text = call.strings.join("");
    return /nte_quotes_h/.test(text) && /as quote_date/.test(text) && /as converted/.test(text);
  });
  assert.ok(quoteQueries.length >= 1);
  for (let i = 0; i < quoteQueries.length; i++) {
    assert.deepEqual(tagsFromValues(quoteQueries[i].values), ["cpg"]);
  }

  const customers = await invoke("quoteCustomers", routeRequest("/api/quotes/customers"));
  assert.equal(customers.status, 200, JSON.stringify(customers.body));
  assert.deepEqual(exclusionNotes(customers.body), ["BF excluded: no BI access"]);
  const top = Array.isArray(customers.body.topSales) ? customers.body.topSales : [];
  assert.equal(top.length, 1);
  assert.equal(top[0].tenant, undefined);
});

test("combined drilldown writer=bf:DG returns only BF rows and captions Writer: BF · DG", async function () {
  useSession(combinedUser());
  const res = await invoke(
    "drilldown",
    routeRequest("/api/drilldown", "dash=orders&metric=openOrders&writer=bf%3ADG")
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(String(res.body.subtitle || "").indexOf("Writer: BF · DG") >= 0, true, String(res.body.subtitle));
  const rows = Array.isArray(res.body.rows) ? res.body.rows : [];
  assert.equal(rows.length, 1, JSON.stringify(rows));
  assert.equal(String(rows[0].orderNum), "635693");
  assert.equal(String(rows[0].tenant), "bf");
  assert.equal(Number(res.body.totals.rows), 1);
  const fact = sqlCalls.find(function (call) {
    const text = call.strings.join("");
    return /nte_so_h/.test(text) && /age_bucket/.test(text);
  });
  assert.ok(fact);
  const bound = boundSql(fact!);
  assert.match(bound, /"bf"::text = '' OR TRIM\(h\.tenant_id::text\) = "bf"/);
  assert.match(bound, /LOWER\(COALESCE\(NULLIF\(TRIM\(h\.writer\), ''\), 'Unknown'\)\) = LOWER\("DG"\)/);

  const quotes = await invoke(
    "drilldown",
    routeRequest("/api/drilldown", "dash=quotes&metric=quoted&writer=bf%3ADG")
  );
  assert.equal(quotes.status, 200, JSON.stringify(quotes.body));
  assert.equal(String(quotes.body.subtitle || "").indexOf("Writer: BF · DG") >= 0, true, String(quotes.body.subtitle));
  const quoteRows = Array.isArray(quotes.body.rows) ? quotes.body.rows : [];
  assert.equal(quoteRows.length, 1, JSON.stringify(quoteRows));
  assert.equal(String(quoteRows[0].tenant), "bf");
});

test("combined drilldown export writer=bf:DG matches the BF-only drill", async function () {
  useSession(combinedUser());
  const drill = await invoke(
    "drilldown",
    routeRequest("/api/drilldown", "dash=orders&metric=openOrders&writer=bf%3ADG")
  );
  const exported = await invoke(
    "exportDrill",
    routeRequest("/api/drilldown/export", "dash=orders&metric=openOrders&writer=bf%3ADG&format=csv")
  );
  assert.equal(exported.status, 200, String(exported.body).slice(0, 400));
  const csv = String(exported.body);
  assert.match(csv, /635693/);
  assert.doesNotMatch(csv, /431323/);
  assert.doesNotMatch(csv, /430987/);
  assert.doesNotMatch(csv, /430453/);
  const fact = sqlCalls.find(function (call) {
    const text = call.strings.join("");
    return /nte_so_h/.test(text) && /age_bucket/.test(text);
  });
  assert.ok(fact);
  assert.match(boundSql(fact!), /"bf"::text = '' OR TRIM\(h\.tenant_id::text\) = "bf"/);
  assert.equal(Number(drill.body.totals.rows), 1);
});

test("single-tenant drilldown writer=DG stays unprefixed and omits tenant on rows", async function () {
  useSession(
    combinedUser({
      tenantSelection: CPG_ID,
      allowedTenantIds: [CPG_ID],
    })
  );
  const res = await invoke(
    "drilldown",
    routeRequest("/api/drilldown", "dash=orders&metric=openOrders&writer=DG&tenant=cpg")
  );
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(String(res.body.subtitle || ""), "Writer: DG");
  const rows = Array.isArray(res.body.rows) ? res.body.rows : [];
  assert.ok(rows.length >= 1, JSON.stringify(rows));
  assert.equal(rows[0].tenant, undefined);
  const fact = sqlCalls.find(function (call) {
    const text = call.strings.join("");
    return /nte_so_h/.test(text) && /age_bucket/.test(text);
  });
  assert.ok(fact);
  const bound = boundSql(fact!);
  assert.match(bound, /""::text = '' OR TRIM\(h\.tenant_id::text\) = ""/);
  assert.match(bound, /LOWER\(COALESCE\(NULLIF\(TRIM\(h\.writer\), ''\), 'Unknown'\)\) = LOWER\("DG"\)/);
});
