import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseYearMonth } from "../parseYearMonth";
import { resolveSalesman360Selection, scoped360Salesman, scoped360SalesmanFromParams } from "../mikes360/assemble";
import { whyDownLoadInputFromContext } from "../bi/whyDown";
import {
  applySalesmanScope,
  filterSalesmanOptions,
  salesmanScopeFromSession,
  scopedSalesmanFilterValue,
} from "./salesmanFilter";
import { mapLegacyToUserType, SALESMAN_NONE_SENTINEL } from "./userTypes";
import { runWithSalesmanScope } from "./salesmanScopeAls";
import { resetRequestSalesmanScopeForTests } from "./salesmanRequestScope";
import { requireApiTenant, setSessionAuthForTests } from "./sessionTenant";
import { setTenantScopeReadersForTests } from "../tenant-scope";

/**
 * JWT → scope mapping copied from getSessionTenant / requireApiTenant.
 * Those functions return salesmanScope and bind the request store.
 * Tests that wrap with runWithSalesmanScope still cover the ALS.run opt-in.
 */
function jwtTenant(user: {
  isMaster?: boolean;
  forceDemo?: boolean;
  userType?: string | null;
  slsmanCodes?: unknown;
}) {
  const slsmanCodes: string[] = [];
  if (Array.isArray(user.slsmanCodes)) {
    for (let i = 0; i < user.slsmanCodes.length; i++) {
      const code = String(user.slsmanCodes[i] || "").trim();
      if (code) slsmanCodes.push(code);
    }
  }
  return {
    isMaster: !!user.isMaster,
    forceDemo: !!user.forceDemo,
    userType: String(user.userType || "tenant_admin"),
    slsmanCodes: slsmanCodes,
  };
}

function enterFromJwt<T>(user: Parameters<typeof jwtTenant>[0], fn: () => T): T {
  return runWithSalesmanScope(salesmanScopeFromSession(jwtTenant(user)), fn);
}

const SALESMAN_JWT = { userType: "salesman" as const, slsmanCodes: ["CT", "H"] };
const ADMIN_JWT = { userType: "tenant_admin" as const, slsmanCodes: [] };

type RouteParser = {
  name: string;
  parse: (request: Request) => string | null;
};

function req(path: string, query = "") {
  return new Request("http://local.test" + path + (query ? "?" + query : ""));
}

function parseRouteYearMonth(request: Request) {
  return parseYearMonth(request).salesman;
}

/**
 * Representative BI routes that accept `salesman` after requireApiTenant.
 * KPI / AR / orders / returns / ops all bind parseYearMonth().salesman
 * (wrappers re-export `salesman: base.salesman` — guarded in salesmanScopeGuard).
 */
const QUERY_ROUTES: RouteParser[] = [
  { name: "/api/kpis", parse: parseRouteYearMonth },
  { name: "/api/trends", parse: parseRouteYearMonth },
  { name: "/api/sales", parse: parseRouteYearMonth },
  { name: "/api/ar/open", parse: parseRouteYearMonth },
  { name: "/api/ar/paid", parse: parseRouteYearMonth },
  { name: "/api/open-orders", parse: parseRouteYearMonth },
  { name: "/api/quotes", parse: parseRouteYearMonth },
  { name: "/api/returns/overview", parse: parseRouteYearMonth },
  { name: "/api/ops/overview", parse: parseRouteYearMonth },
  { name: "/api/invoice/margin", parse: parseRouteYearMonth },
  { name: "/api/salesperson-scorecard", parse: parseRouteYearMonth },
  {
    name: "/api/mikes-360/salesman",
    parse: function (request) {
      return scoped360SalesmanFromParams(new URL(request.url).searchParams);
    },
  },
  {
    name: "/api/mikes-360/customer",
    parse: function (request) {
      return scoped360SalesmanFromParams(new URL(request.url).searchParams);
    },
  },
];

const BODY_ROUTES: { name: string; parse: (body: { salesman?: unknown }) => string }[] = [
  { name: "POST /api/ask body.salesman", parse: function (body) { return scopedSalesmanFilterValue(body.salesman); } },
  { name: "report/dashboard filters.salesman", parse: function (body) { return scopedSalesmanFilterValue(body.salesman); } },
];

function forEachQueryRoute(fn: (route: RouteParser) => void) {
  for (let i = 0; i < QUERY_ROUTES.length; i++) fn(QUERY_ROUTES[i]);
}

function is360(route: RouteParser) {
  return route.name.indexOf("mikes-360") >= 0;
}

test("salesman session: foreign-only salesman param is __none__ on representative routes", function () {
  enterFromJwt(SALESMAN_JWT, function () {
    forEachQueryRoute(function (route) {
      const qs = ["salesman=76", "salesman=76,ZZ", "salesman= 76 ", "salesman=76&salesman="];
      for (let i = 0; i < qs.length; i++) {
        assert.equal(route.parse(req(route.name, qs[i])), SALESMAN_NONE_SENTINEL, route.name + " " + qs[i]);
      }
    });
    for (let i = 0; i < BODY_ROUTES.length; i++) {
      const route = BODY_ROUTES[i];
      assert.equal(route.parse({ salesman: "76" }), SALESMAN_NONE_SENTINEL, route.name);
      assert.equal(route.parse({ salesman: "76,ZZ" }), SALESMAN_NONE_SENTINEL, route.name + " csv");
    }
  });
});

test("salesman session: own+foreign mix keeps only assigned codes", function () {
  enterFromJwt(SALESMAN_JWT, function () {
    forEachQueryRoute(function (route) {
      assert.equal(route.parse(req(route.name, "salesman=CT,76")), "CT", route.name + " csv mix");
      assert.equal(route.parse(req(route.name, "salesman=CT,H,76")), "CT,H", route.name + " both own");
      assert.equal(route.parse(req(route.name, "salesman=76&salesman=H")), "H", route.name + " repeated mix");
    });
    assert.equal(scopedSalesmanFilterValue("CT,76"), "CT");
    assert.equal(scopedSalesmanFilterValue(["H", "76", "CT"]), "H,CT");
  });
});

test("salesman session: repeated vs CSV, whitespace, case, empty chunks", function () {
  enterFromJwt(SALESMAN_JWT, function () {
    const cases: Array<{ qs: string; want: string | null }> = [
      { qs: "salesman=CT&salesman=H", want: "CT,H" },
      { qs: "salesman=CT,H", want: "CT,H" },
      { qs: "salesman=CT&salesman=H&salesman=CT", want: "CT,H" },
      { qs: "salesman= CT , H ", want: "CT,H" },
      { qs: "salesman=ct,h", want: "ct,h" },
      { qs: "salesman=CT,,H,", want: "CT,H" },
      { qs: "salesman=&salesman=CT", want: "CT" },
      { qs: "salesman=all", want: "CT,H" },
      { qs: "salesman=", want: "CT,H" },
    ];
    forEachQueryRoute(function (route) {
      for (let i = 0; i < cases.length; i++) {
        assert.equal(route.parse(req(route.name, cases[i].qs)), cases[i].want, route.name + " " + cases[i].qs);
      }
    });
    assert.equal(
      scoped360SalesmanFromParams(new URL(req("/api/mikes-360/salesman", "salesman=CT&salesman=H").url).searchParams),
      "CT,H"
    );
    assert.equal(scoped360Salesman(" CT , 76 "), "CT");
    assert.equal(scoped360Salesman("ct"), "ct");
  });
});

test("salesman session: omitting salesman (or all/empty) is All mine, not every tenant rep", function () {
  enterFromJwt(SALESMAN_JWT, function () {
    forEachQueryRoute(function (route) {
      assert.equal(route.parse(req(route.name)), "CT,H", route.name + " omit");
      assert.equal(route.parse(req(route.name, "salesman=all")), "CT,H", route.name + " all");
      assert.equal(route.parse(req(route.name, "salesman=")), "CT,H", route.name + " empty");
    });
    assert.equal(scopedSalesmanFilterValue(undefined), "CT,H");
    assert.equal(scopedSalesmanFilterValue("all"), "CT,H");
    assert.equal(scopedSalesmanFilterValue(""), "CT,H");
  });
});

test("salesman session: slsman/salesperson/id aliases do not replace the salesman param", function () {
  enterFromJwt(SALESMAN_JWT, function () {
    const aliases = ["slsman=76", "slsmn=76", "salesperson=76", "id=76", "entity=76", "salesmanCode=76"];
    forEachQueryRoute(function (route) {
      for (let i = 0; i < aliases.length; i++) {
        assert.equal(
          route.parse(req(route.name, aliases[i])),
          "CT,H",
          route.name + " ignores " + aliases[i] + " (All mine, not foreign)"
        );
      }
      assert.equal(
        route.parse(req(route.name, "slsman=76&salesman=CT")),
        "CT",
        route.name + " canonical salesman wins over slsman"
      );
    });
    assert.equal(
      scopedSalesmanFilterValue(({ slsman: "76" } as { salesman?: unknown }).salesman),
      "CT,H",
      "Ask Mike / report body only reads salesman, not slsman"
    );
  });
});

test("Tenant Admin can filter any tenant reps and multi-select several codes", function () {
  enterFromJwt(ADMIN_JWT, function () {
    forEachQueryRoute(function (route) {
      if (is360(route)) {
        assert.equal(route.parse(req(route.name)), "all", route.name + " omit = every tenant rep");
        assert.equal(route.parse(req(route.name, "salesman=CT,H,76")), "CT,H,76", route.name + " multi");
        return;
      }
      assert.equal(route.parse(req(route.name)), null, route.name + " omit = every tenant rep");
      assert.equal(route.parse(req(route.name, "salesman=all")), null, route.name + " all");
      assert.equal(route.parse(req(route.name, "salesman=76")), "76", route.name + " foreign ok");
      assert.equal(route.parse(req(route.name, "salesman=CT&salesman=H&salesman=76")), "CT,H,76", route.name + " repeated");
      assert.equal(route.parse(req(route.name, "salesman=CT,H,76")), "CT,H,76", route.name + " csv");
    });
    assert.equal(scopedSalesmanFilterValue("CT,H,76"), "CT,H,76");
    assert.equal(scopedSalesmanFilterValue("all"), "all");
    assert.deepEqual(
      filterSalesmanOptions([
        { value: "CT", label: "Chris" },
        { value: "76", label: "Other" },
        { value: "H", label: "Hank" },
      ]).map(function (row) {
        return row.value;
      }),
      ["CT", "76", "H"]
    );
  });
});

test("Demo (forceDemo) stays unrestricted full book even if JWT says salesman", function () {
  enterFromJwt({ forceDemo: true, userType: "salesman", slsmanCodes: ["CT"] }, function () {
    assert.equal(parseRouteYearMonth(req("/api/kpis")), null);
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=76")), "76");
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=CT,H,76")), "CT,H,76");
    assert.equal(scoped360Salesman("76"), "76");
    assert.equal(scopedSalesmanFilterValue("76"), "76");
    assert.equal(scopedSalesmanFilterValue("all"), "all");
  });
});

test("Master (isMaster) stays unrestricted full book even if JWT says salesman", function () {
  enterFromJwt({ isMaster: true, userType: "salesman", slsmanCodes: ["CT"] }, function () {
    assert.equal(parseRouteYearMonth(req("/api/kpis")), null);
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=76")), "76");
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=CT,H,76")), "CT,H,76");
    assert.equal(scoped360Salesman(null), "all");
    assert.equal(scopedSalesmanFilterValue("76"), "76");
  });
});

test("internal brief company-level actor is unrestricted; session still binds salesmanScope", function () {
  const src = readFileSync(join(process.cwd(), "app/lib/auth/sessionTenant.ts"), "utf8");
  assert.match(src, /COMPANY_LEVEL_INTERNAL_BRIEF_ACTOR/);
  assert.match(src, /kind === ["']company["']/);
  assert.match(src, /salesmanScope: tenant\.salesmanScope/);
  assert.equal(src.indexOf("enterSalesmanScope"), -1);
  const brief = salesmanScopeFromSession({ isMaster: true });
  assert.equal(brief.mode, "unrestricted");
  assert.equal(brief.userType, "master");
  runWithSalesmanScope(brief, function () {
    assert.equal(parseRouteYearMonth(req("/api/kpis")), null);
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=76")), "76");
  });
});

test("session edge: missing userType defaults to Tenant Admin (unrestricted)", function () {
  enterFromJwt({ slsmanCodes: ["CT"] }, function () {
    assert.equal(jwtTenant({ slsmanCodes: ["CT"] }).userType, "tenant_admin");
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=76")), "76");
    assert.equal(parseRouteYearMonth(req("/api/kpis")), null);
  });
});

test("session edge: Salesman with empty slsmanCodes sees nothing, not everything", function () {
  enterFromJwt({ userType: "salesman", slsmanCodes: [] }, function () {
    forEachQueryRoute(function (route) {
      assert.equal(route.parse(req(route.name)), SALESMAN_NONE_SENTINEL, route.name + " omit");
      assert.equal(route.parse(req(route.name, "salesman=CT")), SALESMAN_NONE_SENTINEL, route.name + " requested");
      assert.equal(route.parse(req(route.name, "salesman=all")), SALESMAN_NONE_SENTINEL, route.name + " all");
    });
    assert.equal(scopedSalesmanFilterValue("CT"), SALESMAN_NONE_SENTINEL);
    assert.equal(filterSalesmanOptions([{ value: "CT", label: "Chris" }]).length, 0);
  });
});

test("session edge: slsmanCodes missing or not an array is treated as empty", function () {
  enterFromJwt({ userType: "salesman", slsmanCodes: null }, function () {
    assert.equal(parseRouteYearMonth(req("/api/kpis")), SALESMAN_NONE_SENTINEL);
  });
  enterFromJwt({ userType: "salesman", slsmanCodes: "CT" as unknown as string[] }, function () {
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=CT")), SALESMAN_NONE_SENTINEL);
  });
});

test("session edge: legacy mapped users keep Salesman vs Tenant Admin at the request layer", function () {
  const salesman = mapLegacyToUserType({
    membershipRole: "admin",
    crmRole: "salesperson",
    crmSlsmanCodes: ["CT", "H", "*"],
  });
  enterFromJwt(salesman, function () {
    assert.equal(parseRouteYearMonth(req("/api/kpis")), "CT,H");
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=76")), SALESMAN_NONE_SENTINEL);
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=H,76")), "H");
  });

  const admin = mapLegacyToUserType({
    membershipRole: "finance",
    crmRole: "manager",
    crmSlsmanCodes: ["*"],
  });
  enterFromJwt(admin, function () {
    assert.equal(admin.userType, "tenant_admin");
    assert.equal(parseRouteYearMonth(req("/api/kpis")), null);
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=76")), "76");
  });

  const demo = mapLegacyToUserType({ forceDemo: true, username: "Demo", membershipRole: "readonly" });
  enterFromJwt({ ...demo, forceDemo: true }, function () {
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=76")), "76");
  });

  const master = mapLegacyToUserType({ isMaster: true, membershipRole: "owner" });
  enterFromJwt({ ...master, isMaster: true }, function () {
    assert.equal(parseRouteYearMonth(req("/api/kpis")), null);
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=CT,76")), "CT,76");
  });
});

test("/api/filters clips salesman options to assigned codes for Salesman, not Admin", function () {
  const all = [
    { value: "CT", label: "Chris" },
    { value: "76", label: "Other" },
    { value: "H", label: "Hank" },
  ];
  enterFromJwt(SALESMAN_JWT, function () {
    assert.deepEqual(
      filterSalesmanOptions(all).map(function (row) {
        return row.value;
      }),
      ["CT", "H"]
    );
  });
  enterFromJwt(ADMIN_JWT, function () {
    assert.deepEqual(
      filterSalesmanOptions(all).map(function (row) {
        return row.value;
      }),
      ["CT", "76", "H"]
    );
  });
});

test("BUG salesman leak: whyDownLoadInputFromContext binds raw entityId without scope", function () {
  const input = enterFromJwt(SALESMAN_JWT, function () {
    return whyDownLoadInputFromContext("yb", {
      salesman: scopedSalesmanFilterValue("all"),
      whyDownContext: {
        kind: "bi-why-down",
        entityKind: "salesman",
        entityId: "76",
        salesman: "76",
      },
    });
  });
  assert.equal(
    input.salesman,
    SALESMAN_NONE_SENTINEL,
    "Why Down entityId=76 must intersect assigned codes; raw entityId lets a salesman fetch another rep"
  );
});

test("invoice variance breakdown by=salesman id must resolve like a scoped salesman param", function () {
  const scoped = enterFromJwt(SALESMAN_JWT, function () {
    return applySalesmanScope(["76"]);
  });
  assert.equal(scoped.salesman, SALESMAN_NONE_SENTINEL);
  const mix = enterFromJwt(SALESMAN_JWT, function () {
    return applySalesmanScope(["CT", "76"]);
  });
  assert.equal(mix.salesman, "CT");
});

test("__none__ stays empty through re-parse, 360 selection, and filter value", function () {
  enterFromJwt(SALESMAN_JWT, function () {
    assert.deepEqual(applySalesmanScope([SALESMAN_NONE_SENTINEL]), {
      salesmen: [SALESMAN_NONE_SENTINEL],
      salesman: SALESMAN_NONE_SENTINEL,
      forced: true,
    });
    assert.equal(scopedSalesmanFilterValue(SALESMAN_NONE_SENTINEL), SALESMAN_NONE_SENTINEL);
    assert.equal(scoped360Salesman(SALESMAN_NONE_SENTINEL), SALESMAN_NONE_SENTINEL);
    assert.equal(parseRouteYearMonth(req("/api/kpis", "salesman=" + SALESMAN_NONE_SENTINEL)), SALESMAN_NONE_SENTINEL);
    assert.equal(
      scoped360SalesmanFromParams(new URL(req("/api/mikes-360/salesman", "salesman=" + SALESMAN_NONE_SENTINEL).url).searchParams),
      SALESMAN_NONE_SENTINEL
    );
    assert.deepEqual(resolveSalesman360Selection(SALESMAN_NONE_SENTINEL), {
      kind: "none",
      salesman: SALESMAN_NONE_SENTINEL,
    });
    assert.deepEqual(resolveSalesman360Selection("76"), { kind: "none", salesman: SALESMAN_NONE_SENTINEL });
    assert.deepEqual(resolveSalesman360Selection("CT,H,76"), { kind: "codes", salesman: "CT,H" });
    assert.deepEqual(resolveSalesman360Selection("all"), { kind: "codes", salesman: "CT,H" });
    assert.deepEqual(resolveSalesman360Selection("CT"), { kind: "codes", salesman: "CT" });
  });
  enterFromJwt(ADMIN_JWT, function () {
    assert.deepEqual(resolveSalesman360Selection("all"), { kind: "chooser", salesman: "" });
    assert.deepEqual(resolveSalesman360Selection(null), { kind: "chooser", salesman: "" });
    assert.deepEqual(resolveSalesman360Selection("CT,H"), { kind: "codes", salesman: "CT,H" });
    assert.equal(scopedSalesmanFilterValue(SALESMAN_NONE_SENTINEL), SALESMAN_NONE_SENTINEL);
  });
});

/**
 * Reproduces the ae1150d prod leak: enterWith inside awaited getSessionTenant
 * does not propagate back to the route. After await requireApiTenant(), helpers
 * must still intersect using the returned / request-bound scope — not ALS.
 */
test("awaited requireApiTenant: query helpers intersect without ALS enterWith", async function () {
  resetRequestSalesmanScopeForTests();
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [{ id: "t1", tag: "yb", name: "YB" }];
    },
    salesmanScopes: async function () {
      return [{ userId: "u1", tenantId: "t1", userType: "salesman", slsmanCodes: ["CT", "H"] }];
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function () {
      return ["bi"];
    },
  });
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "u1",
        username: "chris",
        isMaster: false,
        tenantId: "t1",
        tenantCompanyTag: "yb",
        tenantName: "YB",
        allowedTenantIds: ["t1"],
        userType: "salesman",
        slsmanCodes: ["CT", "H"],
      },
    };
  });
  try {
    async function routeLike(request: Request) {
      const scoped = await requireApiTenant(request);
      if (!scoped.ok) throw new Error("auth failed");
      const options = [
        { value: "CT", label: "Chris" },
        { value: "GL", label: "Other" },
        { value: "H", label: "Hank" },
      ];
      return {
        returned: scoped.salesmanScope,
        kpis: parseYearMonth(request, undefined, scoped.salesmanScope).salesman,
        kpisDerived: parseYearMonth(request).salesman,
        filters: filterSalesmanOptions(options, scoped.salesmanScope).map(function (row) {
          return row.value;
        }),
        breakdown: scopedSalesmanFilterValue("GL", scoped.salesmanScope),
        mix: scopedSalesmanFilterValue("CT,GL", scoped.salesmanScope),
        ask: scopedSalesmanFilterValue("GL", scoped.salesmanScope),
        why: whyDownLoadInputFromContext(
          "yb",
          {
            salesman: "all",
            whyDownContext: {
              kind: "bi-why-down",
              surface: "invoice-variance",
              metric: "invoice_sales",
              compare: "mom",
              entityKind: "salesman",
              entityId: "GL",
              salesman: "GL",
            },
          },
          scoped.salesmanScope
        ).salesman,
        threeSixty: scoped360SalesmanFromParams(new URL(request.url).searchParams, scoped.salesmanScope),
        exportCsv: parseYearMonth(request, undefined, scoped.salesmanScope).salesman,
      };
    }

    const omitted = await routeLike(req("/api/kpis"));
    assert.equal(omitted.returned.mode, "forced");
    assert.deepEqual(omitted.returned.assignedCodes, ["CT", "H"]);
    assert.equal(omitted.kpis, "CT,H");
    assert.equal(omitted.kpisDerived, "CT,H", "session-bound request store must survive await");
    assert.deepEqual(omitted.filters, ["CT", "H"]);
    assert.equal(omitted.breakdown, SALESMAN_NONE_SENTINEL);
    assert.equal(omitted.mix, "CT");
    assert.equal(omitted.ask, SALESMAN_NONE_SENTINEL);
    assert.equal(omitted.why, SALESMAN_NONE_SENTINEL);
    assert.equal(omitted.exportCsv, "CT,H");

    const foreign = await requireApiTenant(req("/api/kpis", "salesman=GL"));
    assert.equal(foreign.ok, false, "foreign code is 403");
    const mixed = await requireApiTenant(req("/api/kpis", "salesman=CT,GL"));
    assert.equal(mixed.ok, false, "mixed foreign code is 403");
  } finally {
    setSessionAuthForTests(null);
    setTenantScopeReadersForTests(null);
    resetRequestSalesmanScopeForTests();
  }
});

test("request with a session but unresolved scope fails closed, never unrestricted", async function () {
  resetRequestSalesmanScopeForTests();
  setTenantScopeReadersForTests({
    memberships: async function () {
      return [{ id: "t1", tag: "yb", name: "YB" }];
    },
    salesmanScopes: async function () {
      return [{ userId: "u2", tenantId: "t1", userType: "salesman", slsmanCodes: [] }];
    },
    scopeReadable: async function () {
      return true;
    },
    productAccess: async function () {
      return ["bi"];
    },
  });
  setSessionAuthForTests(async function () {
    return {
      user: {
        userId: "u2",
        username: "broken",
        isMaster: false,
        tenantId: "t1",
        tenantCompanyTag: "yb",
        tenantName: "YB",
        allowedTenantIds: ["t1"],
        userType: "salesman",
        slsmanCodes: null,
      },
    };
  });
  try {
    const scoped = await requireApiTenant(req("/api/kpis"));
    if (!scoped.ok) throw new Error("auth failed");
    assert.equal(scoped.salesmanScope.mode, "forced");
    assert.deepEqual(scoped.salesmanScope.assignedCodes, []);
    assert.equal(parseYearMonth(req("/api/kpis")).salesman, SALESMAN_NONE_SENTINEL);
    assert.equal(scopedSalesmanFilterValue("CT", scoped.salesmanScope), SALESMAN_NONE_SENTINEL);
  } finally {
    setSessionAuthForTests(null);
    setTenantScopeReadersForTests(null);
    resetRequestSalesmanScopeForTests();
  }
});

