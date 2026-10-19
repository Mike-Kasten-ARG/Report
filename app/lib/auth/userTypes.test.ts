import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_TENANT_USER_TYPE,
  TENANT_USER_TYPES,
  mapLegacyToUserType,
  membershipRoleForUserType,
  inheritUserTypeFromMemberships,
  parseTenantUserType,
  parseTenantUserTypeOrNull,
  USER_TYPE_REQUIRED,
} from "./userTypes";
import {
  applySalesmanScope,
  filterSalesmanOptions,
  parseSalesmanParam,
  parseSalesmanValue,
  salesmanScopeFromSession,
  scopedSalesmanFilterValue,
  uniqueSlsmanCodes,
} from "./salesmanFilter";
import { SALESMAN_NONE_SENTINEL } from "./userTypes";
import { validateAssignedSalesmanCodes } from "./salesmanFilter";

test("salesmanFilter stays browser-safe (no node:async_hooks)", function () {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "salesmanFilter.ts"), "utf8");
  assert.doesNotMatch(src, /async_hooks/);
});

test("tenant user types are exactly Tenant Admin and Salesman", function () {
  assert.deepEqual(TENANT_USER_TYPES, ["tenant_admin", "salesman"]);
  assert.equal(parseTenantUserType("Salesman"), "salesman");
  assert.equal(parseTenantUserType("nope"), DEFAULT_TENANT_USER_TYPE);
  assert.equal(membershipRoleForUserType("salesman"), "sales");
  assert.equal(membershipRoleForUserType("tenant_admin", "finance"), "finance");
  assert.equal(membershipRoleForUserType("tenant_admin", "sales"), "admin");
});

test("legacy mapping: masters, demo, and admins become Tenant Admin", function () {
  assert.deepEqual(mapLegacyToUserType({ isMaster: true, membershipRole: "owner" }), {
    userType: "tenant_admin",
    slsmanCodes: [],
  });
  assert.deepEqual(mapLegacyToUserType({ forceDemo: true, username: "Demo", membershipRole: "readonly" }), {
    userType: "tenant_admin",
    slsmanCodes: [],
  });
  assert.deepEqual(mapLegacyToUserType({ username: "demo", membershipRole: "readonly" }), {
    userType: "tenant_admin",
    slsmanCodes: [],
  });
  assert.deepEqual(mapLegacyToUserType({ membershipRole: "admin" }), {
    userType: "tenant_admin",
    slsmanCodes: [],
  });
  assert.deepEqual(mapLegacyToUserType({ membershipRole: "finance", crmRole: "manager", crmSlsmanCodes: ["*"] }), {
    userType: "tenant_admin",
    slsmanCodes: [],
  });
});

test("legacy mapping: users tied to a real salesman code become Salesman", function () {
  assert.deepEqual(
    mapLegacyToUserType({
      membershipRole: "admin",
      crmRole: "salesperson",
      crmSlsmanCodes: ["CT", "H", "*"],
    }),
    { userType: "salesman", slsmanCodes: ["CT", "H"] }
  );
  assert.deepEqual(
    mapLegacyToUserType({
      membershipRole: "sales",
      crmSlsmanCodes: ["76"],
    }),
    { userType: "salesman", slsmanCodes: ["76"] }
  );
  assert.deepEqual(
    mapLegacyToUserType({
      membershipRole: "sales",
      crmSlsmanCodes: [],
    }),
    { userType: "tenant_admin", slsmanCodes: [] }
  );
});

test("salesman codes must exist on the tenant NTE list", function () {
  const ok = validateAssignedSalesmanCodes(["CT", "H"], ["CT", "H", "76"]);
  assert.equal(ok.ok, true);
  if (ok.ok) assert.deepEqual(ok.codes, ["CT", "H"]);
  const bad = validateAssignedSalesmanCodes(["ZZZ"], ["CT", "H"]);
  assert.equal(bad.ok, false);
});

test("salesman param is CSV multi-select", function () {
  assert.deepEqual(parseSalesmanValue("CT,H"), ["CT", "H"]);
  assert.deepEqual(parseSalesmanValue(["CT", "H", "CT"]), ["CT", "H"]);
  assert.deepEqual(
    parseSalesmanParam({
      getAll: function () {
        return ["CT", "H"];
      },
    }),
    ["CT", "H"]
  );
  assert.deepEqual(uniqueSlsmanCodes(["all", "CT", ""]), ["CT"]);
});

test("admin scope passes requested codes through; empty means all reps", function () {
  const scope = salesmanScopeFromSession({ userType: "tenant_admin" });
  assert.equal(scope.mode, "unrestricted");
  assert.deepEqual(applySalesmanScope(["76"], scope), {
    salesmen: ["76"],
    salesman: "76",
    forced: false,
  });
  assert.deepEqual(applySalesmanScope([], scope), {
    salesmen: [],
    salesman: null,
    forced: false,
  });
});

test("master and demo stay unrestricted", function () {
  assert.equal(salesmanScopeFromSession({ isMaster: true, userType: "salesman", slsmanCodes: ["CT"] }).mode, "unrestricted");
  assert.equal(salesmanScopeFromSession({ forceDemo: true, userType: "salesman", slsmanCodes: ["CT"] }).mode, "unrestricted");
});

test("parseYearMonth reads CSV salesman and applies the active ALS scope", async function () {
  const { parseYearMonth } = await import("../parseYearMonth");
  const { runWithSalesmanScope } = await import("./salesmanScopeAls");
  const parsed = parseYearMonth(new Request("http://local.test/api/kpis?salesman=CT,H"));
  assert.deepEqual(parsed.salesmen, ["CT", "H"]);
  assert.equal(parsed.salesman, "CT,H");
  const forced = runWithSalesmanScope(
    { mode: "forced", userType: "salesman", assignedCodes: ["CT", "H"] },
    function () {
      return parseYearMonth(new Request("http://local.test/api/kpis?salesman=76"));
    }
  );
  assert.equal(forced.salesman, SALESMAN_NONE_SENTINEL);
  const dated = runWithSalesmanScope(
    { mode: "forced", userType: "salesman", assignedCodes: ["CT", "H"] },
    function () {
      return parseYearMonth(
        new Request("http://local.test/api/drilldown?from=2026-01-01&to=2026-10-18&salesman=76&cust=0000189"),
        new Date("2026-10-18T16:00:00.000Z")
      );
    }
  );
  assert.equal(dated.startDate, "2026-01-01");
  assert.equal(dated.endDate, "2026-10-18");
  assert.equal(dated.salesman, SALESMAN_NONE_SENTINEL);
});

test("Ask Mike tenant wrapper adds salesman codes for forced scope and keeps UC1", async function () {
  const { applyNteTenantWrappers } = await import("../askSql");
  const { runWithSalesmanScope } = await import("./salesmanScopeAls");
  const sql = runWithSalesmanScope(
    { mode: "forced", userType: "salesman", assignedCodes: ["CT", "H"] },
    function () {
      return applyNteTenantWrappers(
        "SELECT * FROM nte_invoice_h h JOIN nte_invoice_d d ON true",
        "yb"
      );
    }
  );
  assert.match(sql, /TRIM\("PROD"\) IS DISTINCT FROM 'SP'/);
  assert.match(sql, /LOWER\(NULLIF\(TRIM\(slsman\), ''\)\) IN \('ct','h'\)/);
});

test("scoped filter value and option list stay inside assigned codes", function () {
  const scope = salesmanScopeFromSession({ userType: "salesman", slsmanCodes: ["CT", "H"] });
  assert.equal(scopedSalesmanFilterValue("all", scope), "CT,H");
  assert.equal(scopedSalesmanFilterValue("CT", scope), "CT");
  assert.equal(scopedSalesmanFilterValue("76", scope), SALESMAN_NONE_SENTINEL);
  assert.deepEqual(
    filterSalesmanOptions(
      [
        { value: "CT", label: "Chris" },
        { value: "76", label: "Other" },
        { value: "H", label: "Hank" },
      ],
      scope
    ).map(function (opt) {
      return opt.value;
    }),
    ["CT", "H"]
  );
});

test("salesperson-scorecard SQL intersects the scoped salesman CSV", function () {
  const src = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), "../../api/salesperson-scorecard/route.ts"),
    "utf8"
  );
  assert.match(src, /string_to_array\(\$\{salesman\}::text, ','\)/);
  assert.match(src, /parseYearMonth/);
});

test("salesman scope intersects and blocks foreign codes", function () {
  const scope = salesmanScopeFromSession({ userType: "salesman", slsmanCodes: ["CT", "H"] });
  assert.equal(scope.mode, "forced");
  assert.deepEqual(applySalesmanScope([], scope), {
    salesmen: ["CT", "H"],
    salesman: "CT,H",
    forced: true,
  });
  assert.deepEqual(applySalesmanScope(["CT"], scope), {
    salesmen: ["CT"],
    salesman: "CT",
    forced: true,
  });
  assert.deepEqual(applySalesmanScope(["H"], scope), {
    salesmen: ["H"],
    salesman: "H",
    forced: true,
  });
  assert.deepEqual(applySalesmanScope(["CT", "76"], scope), {
    salesmen: ["CT"],
    salesman: "CT",
    forced: true,
  });
  const blocked = applySalesmanScope(["76"], scope);
  assert.deepEqual(blocked.salesmen, [SALESMAN_NONE_SENTINEL]);
  assert.equal(blocked.salesman, SALESMAN_NONE_SENTINEL);
  assert.equal(blocked.forced, true);
  const none = applySalesmanScope([SALESMAN_NONE_SENTINEL], scope);
  assert.deepEqual(none.salesmen, [SALESMAN_NONE_SENTINEL]);
  assert.equal(none.salesman, SALESMAN_NONE_SENTINEL);
  assert.equal(scopedSalesmanFilterValue(SALESMAN_NONE_SENTINEL, scope), SALESMAN_NONE_SENTINEL);
});

test("inherit user type only when every existing membership shares one type", function () {
  assert.equal(inheritUserTypeFromMemberships([]), null);
  assert.equal(inheritUserTypeFromMemberships([{ userType: "salesman" }]), "salesman");
  assert.equal(
    inheritUserTypeFromMemberships([{ userType: "salesman" }, { userType: "salesman" }]),
    "salesman"
  );
  assert.equal(
    inheritUserTypeFromMemberships([{ userType: "salesman" }, { userType: "tenant_admin" }]),
    null
  );
  assert.equal(parseTenantUserTypeOrNull(""), null);
  assert.equal(parseTenantUserTypeOrNull("salesman"), "salesman");
  assert.equal(USER_TYPE_REQUIRED, "User type is required");
});
