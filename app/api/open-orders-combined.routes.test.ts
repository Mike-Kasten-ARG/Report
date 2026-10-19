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

function rowsForSql(sqlText: string, values: unknown[]) {
  const tags = tagsFromValues(values);
  const use = tags.length ? tags : ["cpg"];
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
  if (/nte_quotes_h/.test(sqlText) && /converted/.test(sqlText) && /LIMIT 25000/.test(sqlText)) {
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
    return Promise.resolve(rowsForSql(parts.join(""), values));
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
} = {};

before(async function () {
  installReaders();
  const openOrders = await import("./open-orders/route.ts");
  const quotes = await import("./quotes/route.ts");
  const quoteCustomers = await import("./quotes/customers/route.ts");
  handlers.openOrders = openOrders.GET as Handler;
  handlers.quotes = quotes.GET as Handler;
  handlers.quoteCustomers = quoteCustomers.GET as Handler;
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

test("combined quotes fans out one LIMIT 25000 query per tenant then merges", async function () {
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
    return /nte_quotes_h/.test(text) && /LIMIT 25000/.test(text);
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

function boundSql(call: SqlCall) {
  let out = "";
  for (let i = 0; i < call.strings.length; i++) {
    out += call.strings[i];
    if (i < call.values.length) out += JSON.stringify(call.values[i]);
  }
  return out;
}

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

test(
  "open-order combined APIs skip a BI-off tenant in scope instead of 403",
  {
    skip: "Coder 5 requireApiTenantScope skip-not-403 is not on main yet; tenantScopeHasProductAccess currently 403s if any selected tenant lacks BI. Enable after that merge.",
  },
  async function () {
    productAccessByTenant = {};
    productAccessByTenant[CPG_ID] = ["bi", "collections"];
    productAccessByTenant[BF_ID] = ["collections"];
    useSession(combinedUser());
    const open = await invoke("openOrders", routeRequest("/api/open-orders"));
    const quotes = await invoke("quotes", routeRequest("/api/quotes"));
    const customers = await invoke("quoteCustomers", routeRequest("/api/quotes/customers"));
    assert.notEqual(open.status, 403, "open-orders " + JSON.stringify(open.body));
    assert.notEqual(quotes.status, 403, "quotes " + JSON.stringify(quotes.body));
    assert.notEqual(customers.status, 403, "quotes/customers " + JSON.stringify(customers.body));
    assert.equal(open.status, 200, JSON.stringify(open.body));
    assert.equal(quotes.status, 200, JSON.stringify(quotes.body));
    assert.equal(customers.status, 200, JSON.stringify(customers.body));
  }
);
