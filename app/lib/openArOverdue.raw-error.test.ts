import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { PUBLIC_SETUP_MESSAGE } from "./auth/setupHttpCopy";

const SENTINEL = 'relation "zz_sentinel_c" does not exist SELECT customerId amount required';
const throwBox: { err: Error } = { err: new Error(SENTINEL) };

mock.module(new URL("./db.ts", import.meta.url).href, {
  namedExports: {
    getSql: function () {
      return function () {
        return Promise.reject(throwBox.err);
      };
    },
  },
});

let loadOpenArPosition: typeof import("./openArOverdue").loadOpenArPosition;
let briefArFromPosition: typeof import("./openArOverdue").briefArFromPosition;
let openArKpisFromPosition: typeof import("./openArOverdue").openArKpisFromPosition;
let OPEN_AR_UNAVAILABLE: typeof import("./openArOverdue").OPEN_AR_UNAVAILABLE;

before(async function () {
  const mod = await import("./openArOverdue.ts");
  loadOpenArPosition = mod.loadOpenArPosition;
  briefArFromPosition = mod.briefArFromPosition;
  openArKpisFromPosition = mod.openArKpisFromPosition;
  OPEN_AR_UNAVAILABLE = mod.OPEN_AR_UNAVAILABLE;
});

test("loadOpenArPosition maps SQL sentinel to Open AR is unavailable on brief and KPI errors", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    throwBox.err = new Error(SENTINEL);
    const position = await loadOpenArPosition({ companyTag: "yb" });
    assert.equal(position.ready, false);
    assert.equal(position.error, OPEN_AR_UNAVAILABLE);
    assert.equal(String(position.error).indexOf("zz_sentinel_c") < 0, true);
    const brief = briefArFromPosition(position);
    const kpis = openArKpisFromPosition(position);
    assert.equal(brief.arOverdueError, OPEN_AR_UNAVAILABLE);
    assert.equal(kpis.error, OPEN_AR_UNAVAILABLE);
    const dumped = JSON.stringify({ brief: brief, kpis: kpis, position: position });
    assert.equal(dumped.indexOf("zz_sentinel_c") < 0, true);
    assert.equal(dumped.indexOf("SELECT") < 0, true);
  } finally {
    console.error = original;
  }
});

test("loadOpenArPosition maps permission denied to setup copy", async function () {
  const original = console.error;
  console.error = function () {};
  try {
    throwBox.err = new Error("permission denied for table nte_accounting_open_ar");
    const position = await loadOpenArPosition({ companyTag: "yb" });
    assert.equal(position.error, PUBLIC_SETUP_MESSAGE);
    assert.equal(String(position.error).indexOf("permission denied") < 0, true);
    assert.equal(briefArFromPosition(position).arOverdueError, PUBLIC_SETUP_MESSAGE);
    assert.equal(openArKpisFromPosition(position).error, PUBLIC_SETUP_MESSAGE);
  } finally {
    console.error = original;
  }
});
