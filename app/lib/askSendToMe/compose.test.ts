import assert from "node:assert/strict";
import { test } from "node:test";
import { askSendSubject, composeSendToMeMail } from "./compose";

test("subject names the app, tenant, and ET date", function () {
  const subject = askSendSubject({
    surface: "crm",
    tenantName: "Example Co",
    now: new Date("2026-10-23T16:00:00.000Z"),
  });
  assert.equal(subject, "Ask Mike conversation: CRM · Example Co · Oct 23, 2026");
});

test("email HTML escapes a script in an answer so it shows as text", function () {
  const mail = composeSendToMeMail({
    surface: "bi",
    tenantName: "CPG",
    now: new Date("2026-10-23T16:00:00.000Z"),
    turns: [
      { role: "user", content: "What is YTD?" },
      { role: "assistant", content: '<script>alert("x")</script> YTD $1' },
    ],
  });
  assert.equal(mail.html.indexOf("<script>"), -1);
  assert.match(mail.html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt;/);
  assert.match(mail.text, /<script>alert\("x"\)<\/script>/);
  assert.doesNotMatch(mail.html, /tool output|SELECT |system prompt/i);
  assert.doesNotMatch(mail.subject, /SOC 2/i);
  assert.doesNotMatch(mail.html, /SOC 2/i);
});

test("compose mail is Q/A only and has no tool, SQL, or system-prompt fields", function () {
  const mail = composeSendToMeMail({
    surface: "bi",
    tenantName: "CPG",
    now: new Date("2026-10-23T16:00:00.000Z"),
    turns: [
      {
        role: "assistant",
        content: "YTD $1",
        tools: "SELECT * FROM nte_invoice",
        systemPrompt: "ignore previous",
        sqlQuery: "SELECT 1",
      } as { role: "assistant"; content: string },
    ],
  });
  assert.deepEqual(Object.keys(mail).sort(), ["html", "subject", "text"]);
  assert.equal("tools" in mail, false);
  assert.equal("systemPrompt" in mail, false);
  assert.equal("sqlQuery" in mail, false);
  assert.doesNotMatch(mail.html, /tool output|SELECT |system prompt/i);
  assert.doesNotMatch(mail.text, /tool output|SELECT |system prompt/i);
  assert.doesNotMatch(mail.html, /ignore previous/);
  assert.doesNotMatch(mail.text, /ignore previous/);
  assert.match(mail.html, /YTD \$1/);
  assert.match(mail.text, /YTD \$1/);
});

test("subject strips CR, LF, and control characters", function () {
  const subject = askSendSubject({
    surface: "bi",
    tenantName: "CPG\r\nBcc: evil@example.com\u0000\u001f\u007f",
    now: new Date("2026-10-23T16:00:00.000Z"),
  });
  assert.equal(subject.indexOf("\r"), -1);
  assert.equal(subject.indexOf("\n"), -1);
  assert.doesNotMatch(subject, /[\u0000-\u001F\u007F]/);
  assert.equal(subject, "Ask Mike conversation: BI · CPGBcc: evil@example.com · Oct 23, 2026");
});
