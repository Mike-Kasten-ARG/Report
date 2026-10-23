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

test("compose never adds tool, SQL, or system-prompt fields", function () {
  const src = composeSendToMeMail.toString();
  assert.doesNotMatch(src, /tools|systemPrompt|sqlQuery/);
});
