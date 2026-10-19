import assert from "node:assert/strict";
import { afterEach, before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LOGIN_FAILED_MESSAGE } from "../lib/auth/loginFailure";

type ProbeResult = {
  error: string | null;
  count?: number;
  user?: { id: string; username: string };
};

const probeBox: {
  impl: (username: string, password: string) => Promise<ProbeResult>;
} = {
  impl: async function () {
    return { error: "not_found", count: 16 };
  },
};

const signInBox: { impl: (...args: unknown[]) => Promise<unknown> } = {
  impl: async function () {
    return { ok: true };
  },
};

const logs: unknown[][] = [];
const originalConsoleError = console.error;

mock.module("next/headers", {
  namedExports: {
    cookies: function () {
      return {
        get: function () {
          return undefined;
        },
        set: function () {},
      };
    },
  },
});

mock.module(new URL("../../auth.ts", import.meta.url).href, {
  namedExports: {
    signIn: function (...args: unknown[]) {
      return signInBox.impl.apply(null, args);
    },
    signOut: async function () {},
    auth: async function () {
      return null;
    },
    handlers: {},
  },
});

mock.module(new URL("../lib/auth/users.ts", import.meta.url).href, {
  namedExports: {
    probeLogin: function (username: string, password: string) {
      return probeBox.impl(username, password);
    },
  },
});

let loginAction: typeof import("./actions").loginAction;

before(async function () {
  ({ loginAction } = await import("./actions"));
});

afterEach(function () {
  console.error = originalConsoleError;
  logs.length = 0;
  probeBox.impl = async function () {
    return { error: "not_found", count: 16 };
  };
  signInBox.impl = async function () {
    return { ok: true };
  };
});

function captureErrors() {
  console.error = function (...args: unknown[]) {
    logs.push(args);
  };
}

function assertGenericFailure(result: unknown, username: string, password: string) {
  assert.ok(result && typeof result === "object");
  const body = result as { ok?: unknown; error?: unknown; detail?: unknown };
  assert.equal(body.ok, false);
  assert.equal(body.error, LOGIN_FAILED_MESSAGE);
  assert.equal(body.detail, undefined);
  const raw = JSON.stringify(result);
  assert.doesNotMatch(raw, /public\.users/);
  assert.doesNotMatch(raw, /row\(s\)/);
  assert.doesNotMatch(raw, /crypt/i);
  assert.equal(raw.indexOf(username), -1);
  assert.equal(raw.indexOf(password), -1);
  assert.doesNotMatch(
    raw,
    /not_found|bad_password|AUTH_DB|AUTH_MAP|AUTH_CRYPT|AUTH_SALESMAN_SCOPE|NO_MEMBERSHIPS|inactive/
  );
}

function assertLogsSafe(password: string) {
  const joined = logs.map(function (args) {
    return args.map(String).join(" ");
  }).join("\n");
  assert.equal(joined.indexOf(password), -1);
  assert.doesNotMatch(joined, /\$2[aby]\$/);
  assert.match(joined, /\[auth\] loginAction failed/);
}

test("unknown user returns the generic failure and leaks nothing", async function () {
  captureErrors();
  const username = "alice-missing";
  const password = "secret-pass-1";
  probeBox.impl = async function () {
    return { error: "not_found", count: 16 };
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
  assert.match(logs.map(function (a) { return a.map(String).join(" "); }).join("\n"), /not_found/);
});

test("wrong password returns the generic failure and leaks nothing", async function () {
  captureErrors();
  const username = "bob-real";
  const password = "wrong-pass-2";
  probeBox.impl = async function () {
    return { error: "bad_password", count: 16 };
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
  assert.match(logs.map(function (a) { return a.map(String).join(" "); }).join("\n"), /bad_password/);
});

test("inactive user returns the generic failure and leaks nothing", async function () {
  captureErrors();
  const username = "carol-inactive";
  const password = "secret-pass-3";
  probeBox.impl = async function () {
    return { error: "inactive", count: 4 };
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
});

test("hash/crypt problems return the generic failure and leak nothing", async function () {
  captureErrors();
  const username = "dana-crypt";
  const password = "secret-pass-4";
  probeBox.impl = async function () {
    throw new Error("AUTH_CRYPT: App database role cannot call crypt()");
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
  assert.match(logs.map(function (a) { return a.map(String).join(" "); }).join("\n"), /AUTH_CRYPT/);
});

test("missing columns return the generic failure and leak nothing", async function () {
  captureErrors();
  const username = "ed-map";
  const password = "secret-pass-5";
  probeBox.impl = async function () {
    throw new Error("AUTH_MAP");
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
  assert.match(logs.map(function (a) { return a.map(String).join(" "); }).join("\n"), /AUTH_MAP/);
});

test("DB/role errors return the generic failure and leak nothing", async function () {
  captureErrors();
  const username = "fran-db";
  const password = "secret-pass-6";
  probeBox.impl = async function () {
    throw new Error("AUTH_DB permission denied for table public.users");
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
  assert.doesNotMatch(JSON.stringify(result), /permission denied/);
  assert.match(logs.map(function (a) { return a.map(String).join(" "); }).join("\n"), /AUTH_DB/);
});

test("unexpected exceptions return the generic failure and leak nothing", async function () {
  captureErrors();
  const username = "gabe-boom";
  const password = "secret-pass-7";
  probeBox.impl = async function () {
    throw new Error("ECONNRESET socket hang up");
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
  assert.doesNotMatch(JSON.stringify(result), /ECONNRESET/);
  assert.match(logs.map(function (a) { return a.map(String).join(" "); }).join("\n"), /ECONNRESET/);
});

test("salesman-scope sign-in block returns the generic failure and leaks nothing", async function () {
  captureErrors();
  const username = "iris-scope";
  const password = "secret-pass-8b";
  probeBox.impl = async function () {
    return { error: null, user: { id: "u1b", username: username } };
  };
  signInBox.impl = async function () {
    throw new Error("AUTH_SALESMAN_SCOPE");
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
  assert.match(logs.map(function (a) { return a.map(String).join(" "); }).join("\n"), /AUTH_SALESMAN_SCOPE/);
});

test("NO_MEMBERSHIPS returns the generic failure and leaks nothing", async function () {
  captureErrors();
  const username = "hank-member";
  const password = "secret-pass-8";
  probeBox.impl = async function () {
    return { error: null, user: { id: "u1", username: username } };
  };
  signInBox.impl = async function () {
    throw new Error("NO_MEMBERSHIPS");
  };
  const result = await loginAction(username, password);
  assertGenericFailure(result, username, password);
  assertLogsSafe(password);
});

test("successful sign-in returns ok and does not treat NEXT_REDIRECT as failure", async function () {
  captureErrors();
  const username = "ivy-ok";
  const password = "secret-pass-9";
  probeBox.impl = async function () {
    return { error: null, user: { id: "u2", username: username } };
  };
  signInBox.impl = async function () {
    return { ok: true };
  };
  const result = await loginAction(username, password);
  assert.deepEqual(result, { ok: true, error: "", detail: "" });

  const redirectErr = new Error("NEXT_REDIRECT");
  (redirectErr as { digest?: string }).digest = "NEXT_REDIRECT;replace;/login/continue;307;";
  signInBox.impl = async function () {
    throw redirectErr;
  };
  await assert.rejects(
    function () {
      return loginAction(username, password);
    },
    function (err: unknown) {
      assert.equal(err, redirectErr);
      return true;
    }
  );
  const joined = logs.map(function (args) {
    return args.map(String).join(" ");
  }).join("\n");
  assert.doesNotMatch(joined, /loginAction failed/);
});

test("login page shows only the generic failure and does not map cause codes", function () {
  const page = readFileSync(join(process.cwd(), "app/login/page.tsx"), "utf8");
  const actions = readFileSync(join(process.cwd(), "app/login/actions.ts"), "utf8");
  assert.match(page, /LOGIN_FAILED_MESSAGE/);
  assert.match(page, /loginFormError/);
  assert.match(page, /isAuthRedirectError/);
  assert.doesNotMatch(page, /if \(!result \|\| !result\.ok\)/);
  assert.doesNotMatch(page, /public\.users/);
  assert.doesNotMatch(page, /row\(s\)/);
  assert.doesNotMatch(page, /No user named/);
  assert.doesNotMatch(page, /Password does not match/);
  assert.doesNotMatch(page, /code === "not_found"/);
  assert.doesNotMatch(page, /result\.detail/);
  assert.match(actions, /LOGIN_FAILED_MESSAGE/);
  assert.match(actions, /console\.error\("\[auth\] loginAction failed"/);
  assert.doesNotMatch(actions, /public\.users has/);
  assert.doesNotMatch(actions, /error: "not_found"/);
  assert.doesNotMatch(actions, /error: "AUTH_DB"/);
});
