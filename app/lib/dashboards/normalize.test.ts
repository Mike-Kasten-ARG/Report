import test from "node:test";
import assert from "node:assert/strict";
import {
  buildDashboardAskPrompt,
  emptyLayout,
  isDraftLayout,
  listWidgetTypes,
  normalizeAskMode,
  normalizeLayout,
  normalizeName,
  normalizeScope,
  normalizeWidget,
  normalizeWidth,
} from "./normalize";

test("scope is user or tenant only", function () {
  assert.equal(normalizeScope("user"), "user");
  assert.equal(normalizeScope("tenant"), "tenant");
  assert.equal(normalizeScope("TENANT"), "tenant");
  assert.equal(normalizeScope(""), "user");
  assert.equal(normalizeScope("shared"), "user");
  assert.equal(normalizeScope(null), "user");
});

test("ask mode aliases collapse to normal | Predict", function () {
  assert.equal(normalizeAskMode("normal"), "normal");
  assert.equal(normalizeAskMode("Predict"), "Predict");
  assert.equal(normalizeAskMode("predict"), "Predict");
  assert.equal(normalizeAskMode(""), "normal");
});

test("width snaps to 3/4/6/12", function () {
  assert.equal(normalizeWidth(12), 12);
  assert.equal(normalizeWidth(6), 6);
  assert.equal(normalizeWidth(4), 4);
  assert.equal(normalizeWidth(3), 3);
  assert.equal(normalizeWidth(11), 12);
  assert.equal(normalizeWidth(5), 6);
  assert.equal(normalizeWidth(0), 6);
});

test("name is trimmed and capped", function () {
  assert.equal(normalizeName("  Ops board  "), "Ops board");
  assert.equal(normalizeName("   "), "Untitled dashboard");
  assert.equal(normalizeName("x".repeat(200)).length, 120);
});

test("layout drops unknown widgets and keeps ask links", function () {
  const layout = normalizeLayout({
    widgets: [
      { type: "kpi", title: "YTD", w: 12, tool: "get_executive_overview", bind: { kpis: [{ label: "YTD", path: "ytd", format: "money" }] } },
      { type: "sql", title: "nope" },
      { type: "text", title: "Note", text: "hello" },
      { type: "ask", title: "Ask", askPrompt: "summarize" },
    ],
    askLinks: [
      { name: "Run brief", prompt: "Summarize this dashboard", mode: "predict" },
      { name: "empty", prompt: "   " },
    ],
  });
  assert.equal(layout.widgets.length, 3);
  assert.equal(layout.widgets[0].type, "kpi");
  assert.equal(layout.widgets[0].tool, "get_executive_overview");
  assert.equal(layout.widgets[1].type, "text");
  assert.equal(layout.widgets[1].text, "hello");
  assert.equal(layout.widgets[2].type, "ask");
  assert.equal(layout.askLinks.length, 1);
  assert.equal(layout.askLinks[0].mode, "Predict");
});

test("empty layout is valid", function () {
  const layout = emptyLayout();
  assert.deepEqual(layout.widgets, []);
  assert.deepEqual(layout.askLinks, []);
  assert.equal(normalizeLayout(null).widgets.length, 0);
});

test("normalizeLayout keeps archive + templateId on the JSON layout (no SQL ALTER)", function () {
  const layout = normalizeLayout({
    archived: true,
    templateId: "executive-snapshot",
    widgets: [
      { type: "kpi", title: "YTD", w: 12, tool: "get_executive_overview", bind: { kpis: [{ label: "YTD", path: "ytd", format: "money" }] } },
    ],
  });
  assert.equal(layout.archived, true);
  assert.equal(layout.templateId, "executive-snapshot");
  assert.equal(isDraftLayout(layout), false);
  assert.deepEqual(listWidgetTypes(layout), ["kpi"]);
});

test("isDraftLayout is true for empty or note-only-without-text", function () {
  assert.equal(isDraftLayout(emptyLayout()), true);
  assert.equal(isDraftLayout(normalizeLayout({ widgets: [{ type: "text", title: "Note" }] })), true);
  assert.equal(isDraftLayout(normalizeLayout({ widgets: [{ type: "text", title: "Note", text: "hello" }] })), false);
  assert.equal(isDraftLayout(normalizeLayout({ widgets: [{ type: "ask", askPrompt: "summarize" }] })), false);
});

test("unknown widget type is dropped", function () {
  assert.equal(normalizeWidget({ type: "warehouse-sql" }), null);
  assert.ok(normalizeWidget({ type: "chart", tool: "get_ar_ap_summary", bind: { chart: { rowsPath: "ar.overdue", xKey: "name", yKey: "total", chartType: "bar" } } }));
});

test("ask prompt covers dashboard and widget", function () {
  const layout = normalizeLayout({
    widgets: [{ type: "kpi", title: "YTD sales", w: 12, tool: "get_invoice_kpis" }],
  });
  const dash = buildDashboardAskPrompt({ name: "Flash", layout: layout });
  assert.match(dash, /Flash/);
  assert.match(dash, /YTD sales/);
  const widget = buildDashboardAskPrompt({ name: "Flash", layout: layout, widget: layout.widgets[0] });
  assert.match(widget, /YTD sales/);
  assert.match(widget, /get_invoice_kpis/);
});
