import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { chromium, type Page } from "@playwright/test";
import { TABLE_STICKY_EDGE_SHADOW, TABLE_STICKY_FILL_CLASS, tableStickyEdgeStyle } from "./tableLayout";

function read(rel: string) {
  return readFileSync(path.join(process.cwd(), rel), "utf8");
}

function fillCss() {
  const css = read("app/globals.css");
  const start = css.indexOf("/* table-sticky-fill:start */");
  const end = css.indexOf("/* table-sticky-fill:end */");
  assert.ok(start >= 0 && end > start);
  return css.slice(start, end);
}

function fixtureHtml(theme: "light" | "dark") {
  const edge = tableStickyEdgeStyle(true, true);
  const shadow = edge.boxShadow || "";
  return `<!DOCTYPE html>
<html data-theme="${theme}">
<head>
<style>
:root {
  --m-dark: 10 16 24;
  --m-card: 18 26 40;
  --m-border: 30 51 72;
  --m-accent: 30 144 255;
  --table-stripe: 255 255 255;
  --table-header-bg: var(--m-card);
}
html[data-theme="light"] {
  --m-dark: 243 246 250;
  --m-card: 255 255 255;
  --m-border: 142 160 181;
  --m-accent: 11 87 208;
  --table-stripe: 236 241 247;
  --table-header-bg: 238 242 247;
}
body { margin: 0; background: rgb(var(--m-dark)); }
.app-main { padding: 16px; }
.card { background: rgb(var(--m-card)); }
.table-scroll { overflow: auto; width: 420px; }
table { border-collapse: collapse; width: max-content; }
th, td { width: 120px; height: 36px; padding: 0; box-sizing: border-box; }
thead th { background: rgb(var(--table-header-bg)); }
tbody td { color: rgb(16 32 51); }
.sticky { position: sticky; background: rgb(var(--m-card)); }
.sticky.prod { left: 0; z-index: 10; }
.sticky.edge { left: 120px; z-index: 10; }
html[data-theme="light"] .app-main table tbody tr:nth-child(even) {
  background: rgb(var(--table-stripe));
}
html[data-theme="light"] .app-main table tbody tr:hover {
  background: rgb(var(--m-accent) / 0.06);
}
${fillCss()}
</style>
</head>
<body>
<main class="app-main">
  <div class="card">
  <div class="table-scroll">
      <table class="table-wide">
      <thead>
        <tr>
          <th class="sticky prod">Product</th>
          <th class="sticky edge" id="edge-th" style="box-shadow: ${shadow}">Warehouse</th>
          <th>On hand</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td class="sticky prod ${TABLE_STICKY_FILL_CLASS}">A</td>
          <td class="sticky edge ${TABLE_STICKY_FILL_CLASS}" id="odd-edge" style="box-shadow: ${shadow}">1</td>
          <td id="odd-rest">x</td>
        </tr>
        <tr>
          <td class="sticky prod ${TABLE_STICKY_FILL_CLASS}"></td>
          <td class="sticky edge ${TABLE_STICKY_FILL_CLASS}" id="even-edge" style="box-shadow: ${shadow}"></td>
          <td id="even-rest"></td>
        </tr>
      </tbody>
    </table>
  </div>
  </div>
</main>
</body>
</html>`;
}

async function computed(page: Page, id: string) {
  return page.$eval("#" + id, function (el) {
    const s = getComputedStyle(el);
    return {
      boxShadow: s.boxShadow,
      borderRightWidth: s.borderRightWidth,
      borderRightStyle: s.borderRightStyle,
    };
  });
}

async function pixelAt(page: Page, x: number, y: number) {
  return page.screenshot({
    clip: { x: Math.floor(x), y: Math.floor(y), width: 1, height: 1 },
    type: "png",
  });
}

test("wide DataTable last sticky th/td paint a 1px inset edge and light hover matches the row", { timeout: 60000 }, async function (t) {
  const table = read("app/components/DataTable.tsx");
  assert.match(table, /boxShadow: edgeStyle\.boxShadow/);
  assert.match(table, /tableStickyEdgeStyle\(wide,/);
  assert.equal(TABLE_STICKY_EDGE_SHADOW.indexOf("inset"), 0);
  assert.equal(tableStickyEdgeStyle(true, true).boxShadow, TABLE_STICKY_EDGE_SHADOW);

  let browser;
  try {
    browser = await chromium.launch({ args: ["--no-sandbox"] });
  } catch (err) {
    const message = err && typeof err === "object" && "message" in err ? String((err as { message: string }).message) : String(err);
    t.skip("Chromium unavailable for computed-style render: " + message);
    return;
  }
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

    for (const theme of ["light", "dark"] as const) {
      await page.setContent(fixtureHtml(theme), { waitUntil: "load" });
      const th = await computed(page, "edge-th");
      const td = await computed(page, "even-edge");
      assert.equal(th.borderRightWidth, "0px", theme + " th uses one mechanism (no border-right)");
      assert.equal(td.borderRightWidth, "0px", theme + " td uses one mechanism (no border-right)");
      assert.match(th.boxShadow, /inset/i, theme + " th computed box-shadow");
      assert.match(td.boxShadow, /inset/i, theme + " td computed box-shadow");
      assert.notEqual(th.boxShadow, "none");
      assert.notEqual(td.boxShadow, "none");

      const box = await page.locator("#edge-th").boundingBox();
      assert.ok(box && box.width > 4);
      const midY = box.y + box.height / 2;
      const edgePx = await pixelAt(page, box.x + box.width - 0.5, midY);
      const innerPx = await pixelAt(page, box.x + box.width - 6, midY);
      assert.notDeepEqual(edgePx, innerPx, theme + " header edge pixel differs from interior");

      const tdBox = await page.locator("#even-edge").boundingBox();
      assert.ok(tdBox && tdBox.width > 4);
      const tdEdge = await pixelAt(page, tdBox.x + tdBox.width - 0.5, tdBox.y + tdBox.height / 2);
      const tdInner = await pixelAt(page, tdBox.x + tdBox.width - 6, tdBox.y + tdBox.height / 2);
      assert.notDeepEqual(tdEdge, tdInner, theme + " body edge pixel differs from interior");
    }

    await page.setContent(fixtureHtml("light"), { waitUntil: "load" });
    await page.locator("tbody tr").nth(1).hover();
    const sticky = await page.locator("#even-edge").boundingBox();
    const rest = await page.locator("#even-rest").boundingBox();
    assert.ok(sticky && rest);
    const hoverY = sticky.y + 4;
    const stickyPx = await pixelAt(page, sticky.x + 8, hoverY);
    const restPx = await pixelAt(page, rest.x + 8, hoverY);
    assert.deepEqual(stickyPx, restPx, "striped-row hover: sticky fill equals row hover");
  } finally {
    await browser.close();
  }
});
