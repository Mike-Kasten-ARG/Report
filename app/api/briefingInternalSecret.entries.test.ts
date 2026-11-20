import assert from "node:assert/strict";
import { before, mock, test } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  INTERNAL_BRIEF_NOT_CONFIGURED,
  setSessionAuthForTests,
} from "../lib/auth/sessionTenant";
import { resetRequestSalesmanScopeForTests } from "../lib/auth/salesmanRequestScope";

const CRON = "cron-secret-for-session-brief-entries";

const ran = {
  briefingTest: 0,
  pdf: 0,
  askTest: 0,
  reportTest: 0,
};

mock.module(new URL("../lib/briefing/run.ts", import.meta.url).href, {
  namedExports: {
    runMorningBrief: async function () {
      ran.briefingTest += 1;
      return { sent: false, error: "mocked", skipped: "mocked" };
    },
  },
});

mock.module(new URL("../lib/briefing/compose.ts", import.meta.url).href, {
  namedExports: {
    composeMorningBrief: async function () {
      ran.pdf += 1;
      return { subject: "mocked", html: "", text: "", asOf: "2026-10-19", sections: [], exec: null, execError: null };
    },
  },
});

mock.module(new URL("../lib/briefing/settings.ts", import.meta.url).href, {
  namedExports: {
    getBriefingSettings: async function () {
      return { selectedScorecardIds: [] };
    },
  },
});

mock.module(new URL("../lib/export/briefPdf.ts", import.meta.url).href, {
  namedExports: {
    buildBriefPdf: function () {
      return Buffer.from("%PDF-mock");
    },
  },
});

mock.module(new URL("../lib/export/tableExport.ts", import.meta.url).href, {
  namedExports: {
    fileStamp: function () {
      return "20261019";
    },
  },
});

mock.module(new URL("../lib/audit/index.ts", import.meta.url).href, {
  namedExports: {
    AUDIT_ACTIONS: { EXPORT_BRIEF_PDF: "export.brief.pdf", BRIEFING_TEST_SEND: "briefing.settings.test" },
    auditActorFromTenant: function (tenant: { tenantId: string; userId: string; username: string }) {
      return { tenantId: tenant.tenantId, actorUserId: tenant.userId, actorUsername: tenant.username };
    },
    writeAuditEvent: async function () {
      return;
    },
  },
});

mock.module(new URL("../lib/askSchedules/index.ts", import.meta.url).href, {
  namedExports: {
    sendTestAskScheduleMail: async function () {
      ran.askTest += 1;
      return { ok: true, result: { sent: false, error: "mocked" } };
    },
  },
});

mock.module(new URL("../lib/reports/index.ts", import.meta.url).href, {
  namedExports: {
    MIKES_REPORT_BUILDER_TAB_ID: "mikes-report-builder",
    filtersFromBody: function () {
      return {};
    },
    sendTestReportMail: async function () {
      ran.reportTest += 1;
      return { ok: true, result: { sent: false, error: "mocked" } };
    },
  },
});

type Handler = (request: Request, ctx?: { params: { id: string } }) => Promise<Response>;

const handlers: {
  briefingTest?: Handler;
  pdf?: Handler;
  askTest?: Handler;
  reportTest?: Handler;
} = {};

function masterSession() {
  return {
    user: {
      userId: "u1",
      username: "mike",
      isMaster: true,
      tenantId: "11111111-1111-1111-1111-111111111111",
      tenantCompanyTag: "yb",
      tenantName: "YB",
      allowedTenantIds: ["11111111-1111-1111-1111-111111111111"],
      allowedTabs: null,
      userType: "tenant_admin",
    },
  };
}

async function withCron(value: string | undefined, fn: () => Promise<void>) {
  const prev = process.env.CRON_SECRET;
  if (value === undefined) delete process.env.CRON_SECRET;
  else process.env.CRON_SECRET = value;
  try {
    await fn();
  } finally {
    if (prev === undefined) delete process.env.CRON_SECRET;
    else process.env.CRON_SECRET = prev;
  }
}

before(async function () {
  const briefingTest = await import("./briefing/test/route.ts");
  const pdf = await import("./executive-overview/pdf/route.ts");
  const askTest = await import("./ask/schedules/[id]/send-test/route.ts");
  const reportTest = await import("./reports/[id]/send-test/route.ts");
  handlers.briefingTest = briefingTest.POST as Handler;
  handlers.pdf = pdf.GET as Handler;
  handlers.askTest = askTest.POST as Handler;
  handlers.reportTest = reportTest.POST as Handler;
});

test("session briefing.internal entry routes fail closed before any send", async function () {
  const files = [
    "app/api/briefing/test/route.ts",
    "app/api/executive-overview/pdf/route.ts",
    "app/api/ask/schedules/[id]/send-test/route.ts",
    "app/api/reports/[id]/send-test/route.ts",
  ];
  for (let i = 0; i < files.length; i++) {
    assert.match(readFileSync(join(process.cwd(), files[i]), "utf8"), /briefingInternalSecretMissingResponse/, files[i]);
  }

  resetRequestSalesmanScopeForTests();
  setSessionAuthForTests(async function () {
    return masterSession();
  });
  try {
    await withCron(undefined, async function () {
      ran.briefingTest = 0;
      ran.pdf = 0;
      ran.askTest = 0;
      ran.reportTest = 0;

      const briefing = await handlers.briefingTest!(new Request("http://local.test/api/briefing/test", { method: "POST" }));
      assert.equal(briefing.status, 503);
      assert.deepEqual(await briefing.json(), { error: INTERNAL_BRIEF_NOT_CONFIGURED });
      assert.equal(ran.briefingTest, 0);

      const pdf = await handlers.pdf!(new Request("http://local.test/api/executive-overview/pdf"));
      assert.equal(pdf.status, 503);
      assert.deepEqual(await pdf.json(), { error: INTERNAL_BRIEF_NOT_CONFIGURED });
      assert.equal(ran.pdf, 0);

      const ask = await handlers.askTest!(
        new Request("http://local.test/api/ask/schedules/s1/send-test", { method: "POST" }),
        { params: { id: "s1" } }
      );
      assert.equal(ask.status, 503);
      assert.deepEqual(await ask.json(), { error: INTERNAL_BRIEF_NOT_CONFIGURED });
      assert.equal(ran.askTest, 0);

      const report = await handlers.reportTest!(
        new Request("http://local.test/api/reports/r1/send-test", { method: "POST", body: "{}" }),
        { params: { id: "r1" } }
      );
      assert.equal(report.status, 503);
      assert.deepEqual(await report.json(), { error: INTERNAL_BRIEF_NOT_CONFIGURED });
      assert.equal(ran.reportTest, 0);
    });

    await withCron("", async function () {
      ran.briefingTest = 0;
      const briefing = await handlers.briefingTest!(new Request("http://local.test/api/briefing/test", { method: "POST" }));
      assert.equal(briefing.status, 503);
      assert.equal(ran.briefingTest, 0);
    });

    await withCron(CRON, async function () {
      ran.briefingTest = 0;
      ran.pdf = 0;
      ran.askTest = 0;
      ran.reportTest = 0;

      const briefing = await handlers.briefingTest!(new Request("http://local.test/api/briefing/test", { method: "POST" }));
      assert.equal(briefing.status, 400);
      assert.equal(ran.briefingTest, 1);

      const pdf = await handlers.pdf!(new Request("http://local.test/api/executive-overview/pdf"));
      assert.equal(pdf.status, 200);
      assert.equal(ran.pdf, 1);

      const ask = await handlers.askTest!(
        new Request("http://local.test/api/ask/schedules/s1/send-test", { method: "POST" }),
        { params: { id: "s1" } }
      );
      assert.equal(ask.status, 400);
      assert.equal(ran.askTest, 1);

      const report = await handlers.reportTest!(
        new Request("http://local.test/api/reports/r1/send-test", { method: "POST", body: "{}" }),
        { params: { id: "r1" } }
      );
      assert.equal(report.status, 400);
      assert.equal(ran.reportTest, 1);
    });
  } finally {
    setSessionAuthForTests(null);
    resetRequestSalesmanScopeForTests();
  }
});
