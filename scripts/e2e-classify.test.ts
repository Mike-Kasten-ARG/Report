import assert from "node:assert/strict";
import { test } from "node:test";
import type { E2eViewId } from "../e2e/env";
import { classifyScreen } from "../e2e/combined/screens/classify";
import { CONVERTED_COMBINED_PATHS, PICK_ONE_SEED_PATHS } from "../e2e/combined/screens/b14";
import { SCREEN_CATALOG, catalogByPath } from "../e2e/combined/screens";
import type { ScreenDef, ViewClass } from "../e2e/combined/screens/types";

const VIEWS: E2eViewId[] = [
  "combined",
  "single-cpg",
  "single-bf",
  "single-sup",
  "st-cpg",
  "rep",
  "none",
  "master",
  "gateoff",
  "3t",
];

const COMBINED_SCOPE: E2eViewId[] = ["combined", "3t", "rep", "none", "gateoff"];
const SINGLE_OR_MASTER: E2eViewId[] = ["single-cpg", "single-bf", "single-sup", "st-cpg", "master"];

function byPath(path: string): ScreenDef {
  const screen = catalogByPath()[path];
  assert.ok(screen, "missing catalog screen " + path);
  return screen;
}

test("pick-one screens are notice-expected only on combined-scope views", function () {
  assert.ok(PICK_ONE_SEED_PATHS.length >= 1);
  for (let s = 0; s < PICK_ONE_SEED_PATHS.length; s++) {
    const screen = byPath(PICK_ONE_SEED_PATHS[s]);
    for (let v = 0; v < VIEWS.length; v++) {
      const view = VIEWS[v];
      const got = classifyScreen(screen, view);
      if (COMBINED_SCOPE.indexOf(view) >= 0) {
        assert.equal(got, "notice-expected", screen.path + " × " + view);
      } else if (SINGLE_OR_MASTER.indexOf(view) >= 0) {
        assert.equal(got, "combine", screen.path + " × " + view);
      }
    }
  }
});

test("#422 combined pages are combine, not notice-expected", function () {
  assert.ok(CONVERTED_COMBINED_PATHS.indexOf("/invoice-dash/trends") >= 0);
  assert.ok(CONVERTED_COMBINED_PATHS.indexOf("/inventory-dash/value") >= 0);
  assert.ok(CONVERTED_COMBINED_PATHS.indexOf("/executive-scorecards/customer") >= 0);
  for (let s = 0; s < CONVERTED_COMBINED_PATHS.length; s++) {
    const screen = byPath(CONVERTED_COMBINED_PATHS[s]);
    assert.equal(screen.behavior, "combined", screen.path);
    assert.notEqual(screen.expect, "notice-expected", screen.path);
    for (let v = 0; v < VIEWS.length; v++) {
      assert.equal(classifyScreen(screen, VIEWS[v]), "combine", screen.path + " × " + VIEWS[v]);
    }
  }
});

test("notice on a combine classification is not the expected class for single/master", function () {
  const customer = byPath("/mikes-360/customer");
  assert.equal(classifyScreen(customer, "single-cpg"), "combine");
  assert.equal(classifyScreen(customer, "single-bf"), "combine");
  assert.equal(classifyScreen(customer, "st-cpg"), "combine");
  assert.equal(classifyScreen(customer, "master"), "combine");
  assert.notEqual(classifyScreen(customer, "single-cpg"), "notice-expected");
});

test("converted combine screens stay combine across views except skipViews blocked", function () {
  const overview = byPath("/invoice-dash/overview");
  for (let v = 0; v < VIEWS.length; v++) {
    assert.equal(classifyScreen(overview, VIEWS[v]), "combine", "overview × " + VIEWS[v]);
  }
  const gl = byPath("/gl-dash");
  for (let v = 0; v < VIEWS.length; v++) {
    const view = VIEWS[v];
    const got = classifyScreen(gl, view);
    if (view === "rep") assert.equal(got, "blocked", "GL × rep");
    else assert.equal(got, "combine", "GL × " + view);
  }
});

test("na classification is implemented for every view", function () {
  const naScreen: ScreenDef = {
    path: "/privacy",
    behavior: "na",
    batch: "B14",
    expect: "na",
  };
  for (let v = 0; v < VIEWS.length; v++) {
    assert.equal(classifyScreen(naScreen, VIEWS[v]), "na", "na × " + VIEWS[v]);
  }
});

test("classification matrix covers every catalog screen × view with a ViewClass", function () {
  const allowed: Record<ViewClass, boolean> = {
    combine: true,
    "notice-expected": true,
    na: true,
    blocked: true,
  };
  for (let s = 0; s < SCREEN_CATALOG.length; s++) {
    for (let v = 0; v < VIEWS.length; v++) {
      const got = classifyScreen(SCREEN_CATALOG[s], VIEWS[v]);
      assert.equal(allowed[got], true, SCREEN_CATALOG[s].path + " × " + VIEWS[v] + " → " + got);
    }
  }
});
