#!/usr/bin/env node
/**
 * Mutants for View cost & margin gates. Restores sources after each mutant.
 * Each gate's strip is removed; the matching test must fail (kill).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(import.meta.url);
const tsxCli = require.resolve("tsx/cli");

const FILES = {
  routeHandler: join(root, "app/lib/service/routeHandler.ts"),
  bApi: join(root, "app/lib/service/b/api.ts"),
  dWrite: join(root, "app/api/service/_d.ts"),
  estimateGet: join(root, "app/api/service/estimates/[id]/route.ts"),
  presentPost: join(root, "app/api/service/estimates/[id]/present/route.ts"),
  strip: join(root, "app/lib/service/costMarginAccess.ts"),
  store: join(root, "app/lib/auth/fieldPermissions.ts"),
};

const originals = {};
for (const key of Object.keys(FILES)) originals[key] = readFileSync(FILES[key], "utf8");

function restore() {
  for (const key of Object.keys(FILES)) writeFileSync(FILES[key], originals[key]);
}

function patch(key, find, replace, label) {
  const src = originals[key];
  if (!src.includes(find)) throw new Error(label + ": needle not found in " + key);
  writeFileSync(FILES[key], src.split(find).join(replace));
}

const tests = [
  "app/lib/service/costMarginAccess.test.ts",
  "app/lib/service/costMargin.b.api.test.ts",
  "app/lib/service/costMargin.d.api.test.ts",
  "app/lib/auth/fieldPermissions.test.ts",
];

function runTests() {
  const result = spawnSync(
    process.execPath,
    [tsxCli, "--test", "--test-timeout=120000", "--test-force-exit", "--experimental-test-module-mocks"].concat(tests),
    { cwd: root, encoding: "utf8", env: { ...process.env, TZ: "UTC" } }
  );
  const out = (result.stdout || "") + (result.stderr || "");
  const failMatch = out.match(/# fail (\d+)/) || out.match(/info fail (\d+)/) || out.match(/fail (\d+)/);
  const failCount = failMatch ? Number(failMatch[1]) : 0;
  const failed = result.status !== 0 || failCount > 0;
  return { failed: failed, failCount: failCount, out: out.split("\n").slice(-12).join(" | ") };
}

const mutants = [
  {
    id: "CM1",
    name: "serviceApi strip (settings/technicians)",
    apply: function () {
      patch(
        "routeHandler",
        "return demoJson(await serviceJsonPayload(auth, body, sql));",
        "return demoJson(body);",
        "CM1"
      );
    },
  },
  {
    id: "CM2",
    name: "withServiceRead strip (pricebook GET)",
    apply: function () {
      patch(
        "bApi",
        "return demoJson(await serviceJsonPayload(scoped, await fn(scoped)));",
        "return demoJson(await fn(scoped));",
        "CM2"
      );
    },
  },
  {
    id: "CM3",
    name: "withServiceWrite strip (pricebook POST)",
    apply: function () {
      patch(
        "bApi",
        "return demoJson(await serviceJsonPayload(scoped, await fn({ ...scoped, request: request })));",
        "return demoJson(await fn({ ...scoped, request: request }));",
        "CM3"
      );
    },
  },
  {
    id: "CM4",
    name: "_d withServiceWrite strip (estimates GET)",
    apply: function () {
      patch(
        "dWrite",
        "return demoJson(await serviceJsonPayload(scoped, data, getSql()));",
        "return demoJson(data);",
        "CM4"
      );
    },
  },
  {
    id: "CM5",
    name: "present GET ?view=present always-strip",
    apply: function () {
      patch(
        "estimateGet",
        'return new URL(request.url).searchParams.get("view") === "present" ? servicePresentPayload(data) : data;',
        "return data;",
        "CM5"
      );
    },
  },
  {
    id: "CM6",
    name: "POST /present always-strip",
    apply: function () {
      patch(
        "presentPost",
        "return servicePresentPayload({ estimate: estimate });",
        "return { estimate: estimate };",
        "CM6"
      );
    },
  },
  {
    id: "CM7",
    name: "denylist materials/snapMaterials/nested price.cost companions",
    apply: function () {
      patch(
        "strip",
        "  snapMaterials: true,\n  snap_materials: true,\n  materials: true,\n",
        "",
        "CM7"
      );
    },
  },
  {
    id: "CM8",
    name: "denylist case-insensitive match",
    apply: function () {
      patch(
        "strip",
        'return key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/-/g, "_").toLowerCase();',
        'return key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/-/g, "_");',
        "CM8"
      );
    },
  },
  {
    id: "CM9",
    name: "own-row technicians write block (H)",
    apply: function () {
      patch(
        "strip",
        "  if (technicianId && auth.techId && auth.techId === technicianId) {\n    return SELF_TECH_WRITE_ERROR;\n  }\n",
        "",
        "CM9"
      );
    },
  },
  {
    id: "CM10",
    name: "Master-linked technician uses linked row for default OFF",
    apply: function () {
      patch(
        "strip",
        "    if (linked.status === \"ok\") return resolveViewCostMargin(linked.role, auth.userId, map);\n    return resolveViewCostMargin(auth.serviceRole, auth.userId, map);",
        "    return resolveViewCostMargin(auth.serviceRole, auth.userId, map);",
        "CM10"
      );
    },
  },
  {
    id: "CM11",
    name: "fail closed when linked row is missing (I)",
    apply: function () {
      patch(
        "strip",
        "    const linked = await loadLinkedTechnician(db, auth.tenantId, auth.techId);\n    if (linked.status === \"unavailable\") return false;",
        "    const linked = await loadLinkedTechnician(db, auth.tenantId, auth.techId);\n    if (linked.status === \"unavailable\") return viewCostMarginRoleDefault(auth.serviceRole);",
        "CM11"
      );
    },
  },
  {
    id: "CM12",
    name: "upsert ON CONFLICT jsonb_set keeps keys",
    apply: function () {
      patch("store", "jsonb_set(", "jsonb_build_object($3::text, to_jsonb($4::boolean), ", "CM12");
    },
  },
  {
    id: "CM13",
    name: "linked advisor/dispatcher/office cannot toggle (E)",
    apply: function () {
      patch(
        "strip",
        '  if (linked.status === "ok" && linked.role !== "manager") return false;',
        '  if (linked.status === "ok" && linked.role === "technician") return false;',
        "CM13"
      );
    },
  },
  {
    id: "CM14",
    name: "missing-table reads fall back to role default (I/J storage)",
    apply: function () {
      patch(
        "store",
        "    if (isUndefinedTable(e)) return {};",
        "    throw e;",
        "CM14"
      );
    },
  },
  {
    id: "CM15",
    name: "technician role default is OFF",
    apply: function () {
      patch(
        "strip",
        "  return role !== \"technician\";",
        "  return true;",
        "CM15"
      );
    },
  },
  {
    id: "CM16",
    name: "self user write 403 (User Master)",
    apply: function () {
      patch(
        "store",
        "  if (actor && target && actor === target) return SELF_USER_WRITE_ERROR;\n",
        "",
        "CM16"
      );
    },
  },
  {
    id: "CM17",
    name: "any-tenant technician link denies flag write",
    apply: function () {
      patch(
        "strip",
        "  void tenantId;\n  const actorLink = await actorTechnicianLinkWrite(sql, actorUserId);\n  if (actorLink === \"denied\") return TECHNICIANS_WRITE_ERROR;\n",
        "  const linked = await loadLinkedRoleByUser(sql, tenantId, actorUserId);\n  if (linked === \"unavailable\" || linked === \"technician\" || linked === \"advisor\" || linked === \"dispatcher\" || linked === \"office\") return TECHNICIANS_WRITE_ERROR;\n",
        "CM17"
      );
    },
  },
  {
    id: "CM18",
    name: "any-status count does not filter active",
    apply: function () {
      patch(
        "strip",
        "SELECT count(*)::int AS n FROM public.service_technicians WHERE user_id = $1::uuid AND service_role IN ('technician', 'advisor', 'dispatcher', 'office')",
        "SELECT count(*)::int AS n FROM public.service_technicians WHERE user_id = $1::uuid AND service_role IN ('technician', 'advisor', 'dispatcher', 'office') AND active",
        "CM18"
      );
    },
  },
  {
    id: "CM19",
    name: "any-status count does not filter deleted_at",
    apply: function () {
      patch(
        "strip",
        "SELECT count(*)::int AS n FROM public.service_technicians WHERE user_id = $1::uuid AND service_role IN ('technician', 'advisor', 'dispatcher', 'office')",
        "SELECT count(*)::int AS n FROM public.service_technicians WHERE user_id = $1::uuid AND service_role IN ('technician', 'advisor', 'dispatcher', 'office') AND deleted_at IS NULL",
        "CM19"
      );
    },
  },
  {
    id: "CM20",
    name: "view catch is fail-closed even when techId is null",
    apply: function () {
      patch(
        "strip",
        "    return resolveViewCostMargin(auth.serviceRole, auth.userId, map);\n  } catch {\n    return false;\n  }",
        "    return resolveViewCostMargin(auth.serviceRole, auth.userId, map);\n  } catch {\n    if (auth.techId) return false;\n    return viewCostMarginRoleDefault(auth.serviceRole);\n  }",
        "CM20"
      );
    },
  },
  {
    id: "CM21",
    name: "view default OFF only for technician, not advisor/dispatcher/office",
    apply: function () {
      patch(
        "strip",
        "    if (link.role === \"technician\") return false;\n    if (!link.active || link.deleted) return false;",
        "    if (link.role !== \"manager\") return false;",
        "CM21"
      );
    },
  },
  {
    id: "CM22",
    name: "inactive/deleted non-tech view default is fail-closed OFF",
    apply: function () {
      patch(
        "strip",
        "    if (link.role === \"technician\") return false;\n    if (!link.active || link.deleted) return false;",
        "    if (link.role === \"technician\") return false;",
        "CM22"
      );
    },
  },
];

restore();
const baseline = runTests();
if (baseline.failed) {
  console.error("baseline red; not running mutants");
  console.error(baseline.out);
  process.exit(1);
}
console.log("baseline green");

let killed = 0;
const results = [];
try {
  for (let i = 0; i < mutants.length; i++) {
    const m = mutants[i];
    restore();
    m.apply();
    const run = runTests();
    const ok = run.failed;
    if (ok) killed += 1;
    results.push({ id: m.id, name: m.name, killed: ok, failCount: run.failCount });
    console.log((ok ? "KILL" : "LIVE") + " " + m.id + " " + m.name + " fail=" + run.failCount);
    if (!ok) console.log(run.out);
  }
} finally {
  restore();
}

console.log("killed " + killed + "/" + mutants.length);
if (killed !== mutants.length) process.exit(1);
