#!/usr/bin/env node
/**
 * Guard mutants for AskMike Service D. Restores sources after each mutant.
 * Local only — never run against a live DB.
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
  estimates: join(root, "app/lib/service/estimatesStore.ts"),
  invoices: join(root, "app/lib/service/invoicesStore.ts"),
  dView: join(root, "app/lib/service/dView.ts"),
  dPresent: join(root, "app/lib/service/dPresent.ts"),
  dWrite: join(root, "app/api/service/_d.ts"),
  dSql: join(root, "app/lib/service/dSql.ts"),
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
  "app/lib/service/estimatesStore.test.ts",
  "app/lib/service/invoicesStore.test.ts",
  "app/lib/service/pricing.d.test.ts",
  "app/lib/service/dPresent.test.ts",
  "app/lib/service/dGuards.test.ts",
  "app/lib/service/dContrast.test.ts",
  "app/api/service/estimates/route.test.ts",
];

function runTests() {
  const result = spawnSync(
    process.execPath,
    [tsxCli, "--test", "--test-force-exit", "--experimental-test-module-mocks"].concat(tests),
    { cwd: root, encoding: "utf8", env: { ...process.env, TZ: "UTC" } }
  );
  const out = (result.stdout || "") + (result.stderr || "");
  const fail = /fail \d+/.test(out) ? out.match(/ℹ fail (\d+)/) || out.match(/fail (\d+)/) : null;
  const failed = result.status !== 0;
  return { failed: failed, out: out.split("\n").slice(-8).join(" | ") };
}

const mutants = [
  {
    id: "M1",
    name: "edit lock (presented) off",
    apply: function () {
      patch(
        "estimates",
        "if (status === \"presented\") throw serviceClientError(409, \"This estimate is locked. Revise to draft to edit.\");",
        "",
        "M1 presented throw"
      );
      writeFileSync(FILES.estimates, readFileSync(FILES.estimates, "utf8").split("AND e.status = 'draft'").join("AND e.status IN ('draft','presented')"));
    },
  },
  {
    id: "M2",
    name: "sign: declined guard off",
    apply: function () {
      patch(
        "estimates",
        "if (status === \"declined\") throw serviceClientError(400, \"Cannot sign a declined estimate\");",
        "",
        "M2"
      );
      patch(
        "estimates",
        "AND e.id = $2::uuid AND e.status = 'presented' AND e.sold_option_id IS NULL",
        "AND e.id = $2::uuid AND e.status IN ('presented','declined') AND e.sold_option_id IS NULL",
        "M2 status"
      );
    },
  },
  {
    id: "M3",
    name: "sign: already-sold early return off",
    apply: function () {
      patch(
        "estimates",
        "AND e.id = $2::uuid AND e.status = 'presented' AND e.sold_option_id IS NULL",
        "AND e.id = $2::uuid AND e.status IN ('presented','sold')",
        "M3"
      );
      patch(
        "estimates",
        "if (String(again[0].sold_option_id || \"\") === optionId && text(again[0].signed_by) === signedBy) {\n      return getEstimate(tenantId, id);\n    }",
        "",
        "M3 return"
      );
    },
  },
  {
    id: "M4",
    name: "sign: agreed checkbox off",
    apply: function () {
      patch("estimates", "if (!input.agreed) throw serviceClientError(400, \"Approval checkbox is required\");", "", "M4");
    },
  },
  {
    id: "M5",
    name: "sign: option-belongs-to-estimate off",
    apply: function () {
      patch(
        "estimates",
        "WHERE o.id = $3::uuid AND o.estimate_id = e.id AND o.tenant_id = e.tenant_id",
        "WHERE o.id = $3::uuid AND o.tenant_id = e.tenant_id",
        "M5"
      );
    },
  },
  {
    id: "M6",
    name: "sign: snapshot-if-missing / draft sign allowed",
    apply: function () {
      patch(
        "estimates",
        "AND e.id = $2::uuid AND e.status = 'presented' AND e.sold_option_id IS NULL AND e.deleted_at IS NULL\\n AND EXISTS (\\n SELECT 1 FROM public.service_estimate_options o\\n WHERE o.id = $3::uuid AND o.estimate_id = e.id AND o.tenant_id = e.tenant_id\\n AND o.snapped_at = $6::timestamptz AND o.snap_total = $7::numeric\\n )",
        "AND e.id = $2::uuid AND e.status IN ('draft','presented') AND e.sold_option_id IS NULL AND e.deleted_at IS NULL",
        "M6"
      );
    },
  },
  {
    id: "M7",
    name: "present: sold/declined guard off",
    apply: function () {
      patch(
        "estimates",
        "if (status === \"sold\" || status === \"declined\") {\n    throw serviceClientError(400, \"Cannot present a sold or declined estimate\");\n  }",
        "",
        "M7"
      );
      writeFileSync(
        FILES.estimates,
        readFileSync(FILES.estimates, "utf8").split("AND est.status = 'draft'").join("AND est.status IN ('draft','sold','declined','presented')")
      );
    },
  },
  {
    id: "M8",
    name: "present: snapshot call off",
    apply: function () {
      patch("estimates", "JSON.stringify(payload.options)", "'[]'", "M8 options");
      patch("estimates", "JSON.stringify(payload.lines)", "'[]'", "M8 lines");
    },
  },
  {
    id: "M9",
    name: "decline: sold guard off",
    apply: function () {
      patch(
        "estimates",
        "AND e.id = $2::uuid AND e.status IN ('draft', 'presented') AND e.deleted_at IS NULL",
        "AND e.id = $2::uuid AND e.deleted_at IS NULL",
        "M9"
      );
    },
  },
  {
    id: "M10",
    name: "pricesAreSnapped always false",
    apply: function () {
      patch(
        "dView",
        "if (snappedAt) return true;\n  return status === \"presented\" || status === \"sold\";",
        "return false;",
        "M10"
      );
    },
  },
  {
    id: "M11",
    name: "getEstimate tenant predicate off",
    apply: function () {
      patch(
        "estimates",
        "WHERE \" + serviceTenantSql(\"e\", \"$1\") + \" AND e.id = $2::uuid AND e.deleted_at IS NULL\\n LIMIT 1\", [tenantId, id]);",
        "WHERE e.id = $2::uuid AND e.deleted_at IS NULL\\n LIMIT 1\", [tenantId, id]);",
        "M11"
      );
    },
  },
  {
    id: "M12",
    name: "deleteOption last-option guard off",
    apply: function () {
      patch("estimates", "HAVING COUNT(*) > 1", "HAVING COUNT(*) >= 1", "M12");
    },
  },
  {
    id: "M13",
    name: "addLine qty>0 off",
    apply: function () {
      patch(
        "estimates",
        "if (!(qty > 0)) throw serviceClientError(400, \"qty must be greater than 0\");",
        "",
        "M13"
      );
    },
  },
  {
    id: "M14",
    name: "invoice: not-sold guard off",
    apply: function () {
      patch(
        "invoices",
        "if (text(header[0].status) !== \"sold\" || !header[0].sold_option_id) {\n    throw serviceClientError(400, \"Estimate is not sold\");\n  }",
        "",
        "M14"
      );
    },
  },
  {
    id: "M15",
    name: "invoice: existing-invoice idempotency off",
    apply: function () {
      patch(
        "invoices",
        "if (existing[0]) return getInvoice(tenantId, String(existing[0].id));",
        "",
        "M15 js"
      );
      patch(
        "invoices",
        "AND NOT EXISTS (\\n SELECT 1 FROM public.service_invoices i\\n WHERE i.tenant_id = e.tenant_id AND i.estimate_id = e.id AND i.voided_at IS NULL\\n )\\n",
        "",
        "M15 cas"
      );
      patch(
        "invoices",
        "AND e.deleted_at IS NULL AND e.updated_at = $3::timestamptz\\n ",
        "AND e.deleted_at IS NULL\\n ",
        "M15 updated_at"
      );
    },
  },
  {
    id: "M16",
    name: "invoice: job->invoiced update off",
    apply: function () {
      patch(
        "invoices",
        "AND j.status IN ('scheduled','dispatched','working','done')",
        "AND false",
        "M16"
      );
    },
  },
  {
    id: "M17",
    name: "payment: overpay guard off",
    apply: function () {
      patch("invoices", "AND i.paid_total + $3::numeric <= i.total\\n AND i.paid_total + $3::numeric >= 0", "", "M17");
    },
  },
  {
    id: "M18",
    name: "payment: void guard off",
    apply: function () {
      patch("invoices", "AND i.id = $2::uuid AND i.status <> 'void' AND i.voided_at IS NULL", "AND i.id = $2::uuid", "M18");
    },
  },
  {
    id: "M19",
    name: "payment: zero/NaN guard off",
    apply: function () {
      patch(
        "dSql",
        "if (!(n > 0) || n > 9999999999.99) {\n    throw serviceClientError(400, \"amount must be a non-zero number\");\n  }",
        "",
        "M19"
      );
      patch("dSql", "if (!/^\\d+(\\.\\d{1,2})?$/.test(raw)) {\n    throw serviceClientError(400, \"amount must be a positive number with at most 2 decimal places\");\n  }", "", "M19 regex");
    },
  },
  {
    id: "M20",
    name: "payment: method guard off",
    apply: function () {
      patch(
        "invoices",
        "if (!method) throw serviceClientError(400, \"method is required (cash, check, card, ACH, financing, other)\");",
        "",
        "M20"
      );
    },
  },
  {
    id: "M21",
    name: "getInvoice tenant predicate off",
    apply: function () {
      patch(
        "invoices",
        "LEFT JOIN public.service_estimates e ON e.id = i.estimate_id AND e.tenant_id = i.tenant_id\\n WHERE \" +\n      serviceTenantSql(\"i\", \"$1\") +\n      \" AND i.id = $2::uuid\\n LIMIT 1\",",
        "LEFT JOIN public.service_estimates e ON e.id = i.estimate_id AND e.tenant_id = i.tenant_id\\n WHERE i.id = $2::uuid\\n LIMIT 1\",",
        "M21"
      );
    },
  },
  {
    id: "M22",
    name: "statusFromPaid: paid threshold -> always partial",
    apply: function () {
      patch(
        "invoices",
        "WHEN i.paid_total + $3::numeric >= i.total THEN 'paid'",
        "WHEN false THEN 'paid'",
        "M22"
      );
    },
  },
  {
    id: "M23",
    name: "dPresent: draft->POST present gate off",
    apply: function () {
      patch("dPresent", "if (estimate.status !== \"draft\") {", "if (true) {", "M23");
    },
  },
  {
    id: "M24",
    name: "withServiceWrite: auth fail passthrough off",
    apply: function () {
      patch("dWrite", "if (!scoped.ok) return scoped.response;", "if (!scoped.ok) { /* off */ }", "M24");
    },
  },
  {
    id: "M25",
    name: "listInvoices tenant predicate off (all rows)",
    apply: function () {
      patch(
        "invoices",
        "WHERE \" +\n          serviceTenantSql(\"i\", \"$1\") +\n          \" AND i.voided_at IS NULL\\n ORDER BY i.number DESC\",",
        "WHERE i.voided_at IS NULL\\n ORDER BY i.number DESC\",",
        "M25"
      );
    },
  },
  {
    id: "M26",
    name: "snapshot uses live price after sign (getEstimate useSnap line flag off)",
    apply: function () {
      patch(
        "estimates",
        "useSnap && lineRows[i].snap_price != null",
        "false",
        "M26"
      );
    },
  },
];

process.on("exit", restore);
process.on("SIGINT", function () {
  restore();
  process.exit(1);
});

console.log("BASELINE");
const base = runTests();
if (base.failed) {
  console.error("BASELINE FAILED", base.out);
  restore();
  process.exit(1);
}
console.log("BASELINE ok", base.out);

const only = new Set(process.argv.slice(2).filter(function (a) { return /^M\d+$/.test(a); }));
const selected = only.size ? mutants.filter(function (m) { return only.has(m.id); }) : mutants;

let killed = 0;
const rows = [];
for (let i = 0; i < selected.length; i++) {
  restore();
  const m = selected[i];
  try {
    m.apply();
  } catch (e) {
    console.error(m.id, "APPLY FAIL", e.message);
    rows.push({ id: m.id, name: m.name, result: "APPLY_FAIL" });
    continue;
  }
  const r = runTests();
  const result = r.failed ? "KILLED" : "SURVIVED";
  if (r.failed) killed += 1;
  console.log(m.id, m.name, result, r.out);
  rows.push({ id: m.id, name: m.name, result: result });
}
restore();
console.log("KILLED", killed, "/", selected.length);
for (let i = 0; i < rows.length; i++) {
  console.log(rows[i].id, rows[i].result, rows[i].name);
}
if (killed !== selected.length) process.exit(2);
