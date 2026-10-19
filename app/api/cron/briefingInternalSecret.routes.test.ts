import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { BRIEFING_INTERNAL_SECRET_MISSING } from "../../lib/auth/sessionTenant";

const CRON = "cron-test-secret";
const BRIEF = "briefing-internal-test-secret-32bytes!!";

const ran = {
  morning: 0,
  ask: 0,
  report: 0,
  mom: 0,
};

mock.module(new URL("../../lib/briefing/run.ts", import.meta.url).href, {
  namedExports: {
    runScheduledMorningBriefs: async function () {
      ran.morning += 1;
      return { mocked: true, kind: "morning" };
    },
  },
});

mock.module(new URL("../../lib/askSchedules/index.ts", import.meta.url).href, {
  namedExports: {
    runScheduledAskMail: async function () {
      ran.ask += 1;
      return { mocked: true, kind: "ask" };
    },
  },
});

mock.module(new URL("../../lib/reports/index.ts", import.meta.url).href, {
  namedExports: {
    runScheduledReportMail: async function () {
      ran.report += 1;
      return { mocked: true, kind: "report" };
    },
  },
});

mock.module(new URL("../../lib/mom/run.ts", import.meta.url).href, {
  namedExports: {
    runScheduledMomSnapshots: async function () {
      ran.mom += 1;
      return { mocked: true, kind: "mom" };
    },
  },
});

type Handler = (request: Request) => Promise<Response>;

const routes: {
  name: string;
  path: string;
  file: string;
  key: keyof typeof ran;
  get?: Handler;
  post?: Handler;
}[] = [
  { name: "morning-brief", path: "/api/cron/morning-brief", file: "app/api/cron/morning-brief/route.ts", key: "morning" },
  { name: "ask-schedules", path: "/api/cron/ask-schedules", file: "app/api/cron/ask-schedules/route.ts", key: "ask" },
  { name: "report-mail", path: "/api/cron/report-mail", file: "app/api/cron/report-mail/route.ts", key: "report" },
  { name: "mom-snapshots", path: "/api/cron/mom-snapshots", file: "app/api/cron/mom-snapshots/route.ts", key: "mom" },
];

function cronReq(path: string, authorized: boolean) {
  const headers: Record<string, string> = {};
  if (authorized) headers.authorization = "Bearer " + CRON;
  return new Request("http://cron.test" + path, { headers: headers });
}

async function withEnv(opts: { cron?: string; brief?: string | undefined }, fn: () => Promise<void>) {
  const prevCron = process.env.CRON_SECRET;
  const prevBrief = process.env.BRIEFING_INTERNAL_SECRET;
  if (opts.cron === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = opts.cron;
  if (opts.brief === undefined) delete process.env.BRIEFING_INTERNAL_SECRET;
  else process.env.BRIEFING_INTERNAL_SECRET = opts.brief;
  try {
    await fn();
  } finally {
    if (prevCron === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prevCron;
    if (prevBrief === undefined) delete process.env.BRIEFING_INTERNAL_SECRET;
    else process.env.BRIEFING_INTERNAL_SECRET = prevBrief;
  }
}

function resetRan() {
  ran.morning = 0;
  ran.ask = 0;
  ran.report = 0;
  ran.mom = 0;
}

before(async function () {
  const morning = await import("./morning-brief/route.ts");
  const ask = await import("./ask-schedules/route.ts");
  const report = await import("./report-mail/route.ts");
  const mom = await import("./mom-snapshots/route.ts");
  routes[0].get = morning.GET as Handler;
  routes[0].post = morning.POST as Handler;
  routes[1].get = ask.GET as Handler;
  routes[1].post = ask.POST as Handler;
  routes[2].get = report.GET as Handler;
  routes[2].post = report.POST as Handler;
  routes[3].get = mom.GET as Handler;
  routes[3].post = mom.POST as Handler;
});

test("cron briefing.internal routes gate BRIEFING_INTERNAL_SECRET after CRON_SECRET", async function () {
  for (let i = 0; i < routes.length; i++) {
    const route = routes[i];
    const src = readFileSync(join(process.cwd(), route.file), "utf8");
    assert.match(src, /briefingInternalSecretMissingResponse/, route.name);
    assert.match(src, /if \(!cronAuthorized\(request\)\)/, route.name);
    assert.match(
      src,
      /if \(!cronAuthorized\(request\)\)[\s\S]*briefingInternalSecretMissingResponse/,
      route.name
    );
  }

  await withEnv({ cron: CRON, brief: undefined }, async function () {
    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      resetRan();
      const unauthorized = await route.get!(cronReq(route.path, false));
      assert.equal(unauthorized.status, 401, route.name + " unauthorized");
      assert.equal(ran[route.key], 0, route.name + " no send on 401");

      const missing = await route.get!(cronReq(route.path, true));
      assert.equal(missing.status, 500, route.name + " unset env");
      const missingBody = await missing.json();
      assert.deepEqual(missingBody, { error: BRIEFING_INTERNAL_SECRET_MISSING }, route.name);
      assert.equal(ran[route.key], 0, route.name + " no send when unset");

      const empty = await withEnv({ cron: CRON, brief: "" }, async function () {
        const res = await route.post!(cronReq(route.path, true));
        assert.equal(res.status, 500, route.name + " empty env");
        assert.deepEqual(await res.json(), { error: BRIEFING_INTERNAL_SECRET_MISSING }, route.name);
        assert.equal(ran[route.key], 0, route.name + " no send when empty");
      });
      void empty;
    }
  });

  await withEnv({ cron: CRON, brief: BRIEF }, async function () {
    for (let i = 0; i < routes.length; i++) {
      const route = routes[i];
      resetRan();
      const res = await route.get!(cronReq(route.path, true));
      assert.equal(res.status, 200, route.name + " secret set");
      const body = await res.json();
      assert.equal(body.ok, true, route.name);
      assert.equal(body.result.mocked, true, route.name);
      assert.equal(ran[route.key], 1, route.name + " proceeded past check");
    }
  });
});
