import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import { UiError } from "../components/UiStates";
import { DASH_SLICES_ERROR } from "./dashSliceLoad";
import { PUBLIC_UI_ERROR_MESSAGE } from "./http/publicErrorMessage";
import { inventoryOverviewRatioKpiCards } from "./inventoryOverviewRatioCards";
import { RETURNS_OVERVIEW_ERROR } from "./returnsOverviewMode";
import { useCoreThenSlices } from "./useCoreThenSlices";

class MiniMouseEvent extends Event {
  button: number;
  constructor(type: string, init: EventInit & { button?: number } = {}) {
    super(type, init);
    this.button = init.button || 0;
  }
}

function miniEl(tag: string, doc: any) {
  const node: any = {
    nodeType: 1,
    nodeName: String(tag).toUpperCase(),
    tagName: String(tag).toUpperCase(),
    namespaceURI: "http://www.w3.org/1999/xhtml",
    childNodes: [],
    children: [],
    parentNode: null,
    firstChild: null,
    lastChild: null,
    nextSibling: null,
    previousSibling: null,
    style: {},
    ownerDocument: doc,
    textContent: "",
    innerHTML: "",
    attributes: {},
    __h: {},
    cookie: "",
    setAttribute(k: string, v: string) {
      this.attributes[k] = String(v);
    },
    getAttribute(k: string) {
      return Object.prototype.hasOwnProperty.call(this.attributes, k) ? this.attributes[k] : null;
    },
    removeAttribute(k: string) {
      delete this.attributes[k];
    },
    hasAttribute(k: string) {
      return Object.prototype.hasOwnProperty.call(this.attributes, k);
    },
    appendChild(c: any) {
      this.childNodes.push(c);
      this.children.push(c);
      c.parentNode = this;
      this.firstChild = this.childNodes[0];
      this.lastChild = this.childNodes[this.childNodes.length - 1];
      return c;
    },
    removeChild(c: any) {
      this.childNodes = this.childNodes.filter(function (x: any) {
        return x !== c;
      });
      this.children = this.children.filter(function (x: any) {
        return x !== c;
      });
      this.firstChild = this.childNodes[0] || null;
      this.lastChild = this.childNodes[this.childNodes.length - 1] || null;
      return c;
    },
    insertBefore(c: any, ref: any) {
      if (!ref) return this.appendChild(c);
      const i = this.childNodes.indexOf(ref);
      if (i < 0) return this.appendChild(c);
      this.childNodes.splice(i, 0, c);
      c.parentNode = this;
      this.firstChild = this.childNodes[0];
      this.lastChild = this.childNodes[this.childNodes.length - 1];
      return c;
    },
    addEventListener(type: string, fn: any, opts?: any) {
      const cap = opts === true || (opts && opts.capture) ? "c" : "b";
      const key = type + cap;
      this.__h[key] = (this.__h[key] || []).concat(fn);
    },
    removeEventListener() {},
    contains(c: any) {
      return this === c || this.childNodes.some(function (x: any) {
        return x === c || (x.contains && x.contains(c));
      });
    },
    click() {
      const ev = new MiniMouseEvent("click", { bubbles: true, cancelable: true });
      Object.defineProperty(ev, "target", { get: () => node });
      const path = [];
      let n: any = node;
      while (n) {
        path.push(n);
        n = n.parentNode;
      }
      for (let i = 0; i < path.length; i++) {
        const hs = path[i].__h && path[i].__h.clickb;
        if (hs) {
          hs.forEach(function (fn: any) {
            fn.call(path[i], ev);
          });
        }
      }
    },
  };
  return node;
}

function installMiniDom() {
  const prev: Record<string, unknown> = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: (globalThis as any).HTMLElement,
    HTMLIFrameElement: (globalThis as any).HTMLIFrameElement,
    SVGElement: (globalThis as any).SVGElement,
    MouseEvent: (globalThis as any).MouseEvent,
    IS_REACT_ACT_ENVIRONMENT: (globalThis as any).IS_REACT_ACT_ENVIRONMENT,
  };
  const doc: any = {
    nodeType: 9,
    body: null,
    documentElement: null,
    defaultView: null,
    activeElement: null,
    cookie: "",
    __h: {},
    createElement(t: string) {
      return miniEl(t, doc);
    },
    createElementNS(_ns: string, t: string) {
      return miniEl(t, doc);
    },
    createTextNode(text: string) {
      return {
        nodeType: 3,
        nodeName: "#text",
        data: String(text),
        nodeValue: String(text),
        textContent: String(text),
        ownerDocument: doc,
        parentNode: null,
      };
    },
    createComment(text: string) {
      return { nodeType: 8, nodeName: "#comment", data: String(text), ownerDocument: doc, parentNode: null };
    },
    addEventListener() {},
    removeEventListener() {},
    querySelector() {
      return null;
    },
    querySelectorAll() {
      return [];
    },
  };
  doc.body = doc.createElement("body");
  doc.documentElement = doc.createElement("html");
  doc.documentElement.appendChild(doc.body);
  doc.activeElement = doc.body;
  function Ctor(name: string) {
    const f = function () {};
    Object.defineProperty(f, "name", { value: name });
    return f;
  }
  const win: any = {
    document: doc,
    addEventListener() {},
    removeEventListener() {},
    requestAnimationFrame(cb: any) {
      return setTimeout(cb, 0);
    },
    cancelAnimationFrame(id: any) {
      clearTimeout(id);
    },
    performance: { now: () => Date.now() },
    HTMLElement: Ctor("HTMLElement"),
    HTMLIFrameElement: Ctor("HTMLIFrameElement"),
    Node: Ctor("Node"),
    Element: Ctor("Element"),
    SVGElement: Ctor("SVGElement"),
    MouseEvent: MiniMouseEvent,
    Event,
    getComputedStyle() {
      return { getPropertyValue() { return ""; } };
    },
  };
  doc.defaultView = win;
  (globalThis as any).window = win;
  (globalThis as any).document = doc;
  (globalThis as any).HTMLElement = win.HTMLElement;
  (globalThis as any).HTMLIFrameElement = win.HTMLIFrameElement;
  (globalThis as any).SVGElement = win.SVGElement;
  (globalThis as any).MouseEvent = MiniMouseEvent;
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  return function restore() {
    const keys = Object.keys(prev);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      const value = prev[key];
      if (value === undefined) delete (globalThis as any)[key];
      else (globalThis as any)[key] = value;
    }
  };
}

function findButton(node: any): any {
  if (!node) return null;
  if (node.tagName === "BUTTON") return node;
  const kids = node.childNodes || [];
  for (let i = 0; i < kids.length; i++) {
    const found = findButton(kids[i]);
    if (found) return found;
  }
  return null;
}

test("Retry click refetches Returns Overview core with the same filter suffix", async function (t) {
  const restoreDom = installMiniDom();
  const origFetch = globalThis.fetch;
  const origError = console.error;
  console.error = function () {};
  t.after(function () {
    globalThis.fetch = origFetch;
    console.error = origError;
    restoreDom();
  });

  const suffix = "?customer=CONTACT%20ELECTRIC";
  const coreUrl = "/api/returns/overview/core" + suffix;
  const slicesUrl = "/api/returns/overview" + suffix;
  const seen: string[] = [];
  let coreCalls = 0;
  const leaked = "canceling statement due to statement timeout";
  globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    if (init && init.signal && init.signal.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }
    const url = String(input);
    seen.push(url);
    if (url.indexOf("/core") >= 0) {
      coreCalls += 1;
      if (coreCalls === 1) {
        return {
          ok: false,
          status: 500,
          json: async function () {
            return { error: leaked };
          },
        } as Response;
      }
      return {
        ok: true,
        json: async function () {
          return { partial: "core", kpis: { returnSales: 2693339.1, returnLines: 4717 } };
        },
      } as Response;
    }
    return {
      ok: true,
      json: async function () {
        return { partial: "slices", kpis: { returnSales: 2693339.1, returnLines: 4717 } };
      },
    } as Response;
  } as typeof fetch;

  let latest: any = null;
  function Probe() {
    const load = useCoreThenSlices(coreUrl, slicesUrl, { errorMessage: RETURNS_OVERVIEW_ERROR });
    latest = load;
    if (load.error && !load.data) {
      return createElement(UiError, { error: load.error, onRetry: load.retry });
    }
    const sales = load.data && load.data.kpis && load.data.kpis.returnSales;
    return createElement("div", { "data-testid": "recovered" }, sales == null ? "loading" : String(sales));
  }

  const rootEl = (globalThis.document as any).createElement("div");
  (globalThis.document as any).body.appendChild(rootEl);
  let root: any;
  await act(async function () {
    root = createRoot(rootEl);
    root.render(createElement(Probe));
  });

  async function waitUntil(pred: () => boolean) {
    for (let i = 0; i < 50; i++) {
      if (pred()) return;
      await act(async function () {
        await new Promise(function (resolve) {
          setTimeout(resolve, 20);
        });
      });
    }
    throw new Error(
      "timed out: " +
        JSON.stringify({
          error: latest && latest.error,
          hasData: !!(latest && latest.data),
          loading: latest && latest.loading,
          coreCalls: coreCalls,
        })
    );
  }

  await waitUntil(function () {
    return !!(latest && latest.error && !latest.data);
  });
  assert.equal(latest.error, RETURNS_OVERVIEW_ERROR);
  assert.equal(String(latest.error).indexOf("statement timeout"), -1);
  assert.equal(coreCalls, 1);
  assert.equal(seen[0], coreUrl);

  const button = findButton(rootEl);
  assert.ok(button, "Retry button should be in the error box");
  await act(async function () {
    button.click();
  });

  await waitUntil(function () {
    return !!(latest && latest.data && latest.data.kpis && latest.data.kpis.returnSales === 2693339.1 && !latest.error);
  });
  assert.equal(coreCalls, 2);
  assert.equal(latest.error, null);
  assert.equal(latest.data.kpis.returnLines, 4717);
  for (let i = 0; i < seen.length; i++) {
    if (seen[i].indexOf("/api/returns/overview") >= 0) {
      assert.equal(seen[i].indexOf(suffix) >= 0, true, seen[i]);
    }
  }

  await act(async function () {
    root.unmount();
  });
});

function overviewFullPageErrorBlock(rel: string) {
  const page = fs.readFileSync(path.join(process.cwd(), rel), "utf8");
  const errorStart = page.indexOf("if (error && !data)");
  assert.ok(errorStart >= 0, rel + " has a full-page error branch");
  const loadingStart = page.indexOf("if (loading && !data)", errorStart);
  assert.ok(loadingStart > errorStart, rel + " keeps loading after the error branch");
  return page.slice(errorStart, loadingStart);
}

test("Inventory and Purchasing Overview full-page errors render curated copy and Retry", function () {
  const inventory = overviewFullPageErrorBlock("app/inventory-dash/overview/page.tsx");
  const purchasing = overviewFullPageErrorBlock("app/purchasing-dash/overview/page.tsx");
  assert.match(inventory, /<UiError title="" error=\{error\} onRetry=\{retry\} \/>/);
  assert.match(purchasing, /<UiError title="" error=\{error\} onRetry=\{retry\} \/>/);
  const html = renderToStaticMarkup(
    createElement(UiError, {
      title: "",
      error: "canceling statement due to statement timeout",
      onRetry: function () {},
    })
  );
  assert.match(html, /<button type="button"/);
  assert.match(html, />Retry</);
  assert.match(html, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.equal(html.indexOf("statement timeout"), -1);
  assert.equal(html.indexOf("canceling statement"), -1);
});

test("Vendors full-page errors render curated copy and Retry", function () {
  const vendors = overviewFullPageErrorBlock("app/purchasing-dash/vendors/page.tsx");
  assert.match(vendors, /<UiError title="" error=\{error\} onRetry=\{retry\} \/>/);
  const page = fs.readFileSync(path.join(process.cwd(), "app/purchasing-dash/vendors/page.tsx"), "utf8");
  assert.match(page, /const retry = useCallback/);
  assert.match(page, /useEffect\(\(\) => \{\s*retry\(\);/);
  const html = renderToStaticMarkup(
    createElement(UiError, {
      title: "",
      error: "canceling statement due to statement timeout",
      onRetry: function () {},
    })
  );
  assert.match(html, /<button type="button"/);
  assert.match(html, />Retry</);
  assert.match(html, new RegExp(PUBLIC_UI_ERROR_MESSAGE.replace(/\./g, "\\.")));
  assert.equal(html.indexOf("statement timeout"), -1);
});

async function assertOverviewCoreRetryRefetch(
  t: { after: (fn: () => void) => void },
  opts: {
    coreUrl: string;
    slicesUrl: string;
    recovered: Record<string, unknown>;
    kpiKey: string;
    kpiValue: number;
  }
) {
  const restoreDom = installMiniDom();
  const origFetch = globalThis.fetch;
  const origError = console.error;
  console.error = function () {};
  t.after(function () {
    globalThis.fetch = origFetch;
    console.error = origError;
    restoreDom();
  });

  const leaked = "canceling statement due to statement timeout";
  let coreCalls = 0;
  globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    if (init && init.signal && init.signal.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }
    const url = String(input);
    if (url.indexOf("/core") >= 0) {
      coreCalls += 1;
      if (coreCalls === 1) {
        return {
          ok: false,
          status: 500,
          json: async function () {
            return { error: leaked };
          },
        } as Response;
      }
      return {
        ok: true,
        json: async function () {
          return opts.recovered;
        },
      } as Response;
    }
    return {
      ok: true,
      json: async function () {
        return { partial: "slices" };
      },
    } as Response;
  } as typeof fetch;

  let latest: any = null;
  function Probe() {
    const load = useCoreThenSlices(opts.coreUrl, opts.slicesUrl);
    latest = load;
    if (load.error && !load.data) {
      return createElement(UiError, { title: "", error: load.error, onRetry: load.retry });
    }
    const value = load.data && load.data.kpis && load.data.kpis[opts.kpiKey];
    return createElement("div", { "data-testid": "recovered" }, value == null ? "loading" : String(value));
  }

  const rootEl = (globalThis.document as any).createElement("div");
  (globalThis.document as any).body.appendChild(rootEl);
  let root: any;
  await act(async function () {
    root = createRoot(rootEl);
    root.render(createElement(Probe));
  });

  async function waitUntil(pred: () => boolean) {
    for (let i = 0; i < 50; i++) {
      if (pred()) return;
      await act(async function () {
        await new Promise(function (resolve) {
          setTimeout(resolve, 20);
        });
      });
    }
    throw new Error(
      "timed out: " +
        JSON.stringify({
          error: latest && latest.error,
          hasData: !!(latest && latest.data),
          loading: latest && latest.loading,
          coreCalls: coreCalls,
        })
    );
  }

  await waitUntil(function () {
    return !!(latest && latest.error && !latest.data);
  });
  assert.equal(coreCalls, 1);
  const button = findButton(rootEl);
  assert.ok(button, "Retry button should be in the error box");
  const errorText = collectText(rootEl);
  assert.match(errorText, /Retry/);
  assert.equal(errorText.indexOf("statement timeout"), -1);
  assert.equal(errorText.indexOf("canceling statement"), -1);
  assert.match(errorText, /Something went wrong/);

  await act(async function () {
    button.click();
  });

  await waitUntil(function () {
    return !!(
      latest &&
      latest.data &&
      latest.data.kpis &&
      latest.data.kpis[opts.kpiKey] === opts.kpiValue &&
      !latest.error
    );
  });
  assert.equal(coreCalls, 2);
  assert.equal(latest.error, null);

  await act(async function () {
    root.unmount();
  });
}

test("Retry click refetches Inventory Overview core", async function (t) {
  await assertOverviewCoreRetryRefetch(t, {
    coreUrl: "/api/inventory/overview/core",
    slicesUrl: "/api/inventory/overview",
    recovered: { partial: "core", kpis: { totalValue: 4120000 } },
    kpiKey: "totalValue",
    kpiValue: 4120000,
  });
});

test("Retry click refetches Purchasing Overview core", async function (t) {
  await assertOverviewCoreRetryRefetch(t, {
    coreUrl: "/api/purchasing/overview/core",
    slicesUrl: "/api/purchasing/overview",
    recovered: { partial: "core", kpis: { openPoCount: 12 } },
    kpiKey: "openPoCount",
    kpiValue: 12,
  });
});

function collectText(node: any): string {
  if (!node) return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (node.nodeType === 3) return String(node.textContent || node.data || node.nodeValue || "");
  const kids = node.childNodes || [];
  let out = "";
  for (let i = 0; i < kids.length; i++) out += collectText(kids[i]);
  if (out) return out;
  return String(node.textContent || node.innerHTML || "");
}

test("a rejected slice leaves GMROI/turns in error and keeps core KPI values", async function (t) {
  const restoreDom = installMiniDom();
  const origFetch = globalThis.fetch;
  const origError = console.error;
  const logged: unknown[] = [];
  console.error = function (arg: unknown) {
    logged.push(arg);
  };
  t.after(function () {
    globalThis.fetch = origFetch;
    console.error = origError;
    restoreDom();
  });

  const coreUrl = "/api/inventory/overview/core";
  const slicesUrl = "/api/inventory/overview";
  let coreCalls = 0;
  let sliceCalls = 0;
  let sliceShouldFail = true;
  globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    if (init && init.signal && init.signal.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }
    const url = String(input);
    if (url.indexOf("/core") >= 0) {
      coreCalls += 1;
      return {
        ok: true,
        status: 200,
        json: async function () {
          return { partial: "core", kpis: { totalValue: 4120000, productCount: 88, gmroi: null, turns: null } };
        },
      } as Response;
    }
    sliceCalls += 1;
    if (sliceShouldFail) {
      throw new Error("canceling statement due to statement timeout");
    }
    return {
      ok: true,
      status: 200,
      json: async function () {
        return { partial: "slices", kpis: { gmroi: 1.63, turns: 8.56, totalValue: 4120000 } };
      },
    } as Response;
  } as typeof fetch;

  const coreSeen: Array<number | null | undefined> = [];
  let latest: any = null;
  function Probe() {
    const load = useCoreThenSlices(coreUrl, slicesUrl);
    latest = load;
    const total = load.data && load.data.kpis ? load.data.kpis.totalValue : null;
    coreSeen.push(total);
    const cards = inventoryOverviewRatioKpiCards(load.data, { slicesFailed: load.slicesFailed });
    const ratio = cards.map(function (card) {
      if (card.failed) {
        return createElement(
          "div",
          { key: card.key },
          createElement("span", null, card.title + " "),
          createElement("span", { className: "text-alert-critical" }, DASH_SLICES_ERROR),
          createElement("button", { type: "button", onClick: load.retry }, "Retry")
        );
      }
      return createElement("div", { key: card.key }, card.title + " " + (card.valuePending ? "pending" : card.value));
    });
    return createElement(
      "div",
      null,
      createElement("div", { "data-testid": "core" }, total == null ? "loading" : String(total)),
      ratio
    );
  }

  const rootEl = (globalThis.document as any).createElement("div");
  (globalThis.document as any).body.appendChild(rootEl);
  let root: any;
  await act(async function () {
    root = createRoot(rootEl);
    root.render(createElement(Probe));
  });

  async function waitUntil(pred: () => boolean) {
    for (let i = 0; i < 80; i++) {
      if (pred()) return;
      await act(async function () {
        await new Promise(function (resolve) {
          setTimeout(resolve, 20);
        });
      });
    }
    throw new Error(
      "timed out: " +
        JSON.stringify({
          error: latest && latest.error,
          slicesFailed: latest && latest.slicesFailed,
          filling: latest && latest.filling,
          coreCalls: coreCalls,
          sliceCalls: sliceCalls,
          hasData: !!(latest && latest.data),
        })
    );
  }

  await waitUntil(function () {
    return !!(latest && latest.slicesFailed && latest.data && latest.data.kpis && latest.data.kpis.totalValue === 4120000);
  });
  const failedCards = inventoryOverviewRatioKpiCards(latest.data, { slicesFailed: latest.slicesFailed });
  assert.equal(failedCards[0].valuePending, false);
  assert.equal(failedCards[1].valuePending, false);
  assert.equal(failedCards[0].failed, true);
  assert.equal(failedCards[1].failed, true);
  assert.equal(latest.data.kpis.totalValue, 4120000);
  assert.equal(latest.filling, false);
  assert.equal(coreCalls, 1);
  const painted = collectText(rootEl);
  assert.match(painted, /Couldn(?:'|’)t load/);
  assert.match(painted, /Retry/);
  assert.match(painted, /4120000/);
  assert.equal(painted.indexOf("1.63"), -1);
  assert.ok(logged.length > 0, "slice failure is logged");

  sliceShouldFail = false;
  const button = findButton(rootEl);
  assert.ok(button, "Retry button should be on the failed ratio card");
  await act(async function () {
    button.click();
  });

  await waitUntil(function () {
    return !!(
      latest &&
      latest.data &&
      latest.data.kpis &&
      latest.data.kpis.gmroi === 1.63 &&
      latest.data.kpis.turns === 8.56 &&
      !latest.slicesFailed &&
      !latest.error
    );
  });
  assert.equal(coreCalls, 1, "retry must not refetch core");
  assert.ok(sliceCalls >= 2, "retry refetches slices");
  let corePainted = false;
  for (let i = 0; i < coreSeen.length; i++) {
    if (coreSeen[i] === 4120000) corePainted = true;
    if (corePainted) assert.equal(coreSeen[i], 4120000, "core values must never blank after first paint");
  }
  assert.equal(corePainted, true);
  const recovered = inventoryOverviewRatioKpiCards(latest.data, { slicesFailed: latest.slicesFailed });
  assert.equal(recovered[0].failed, false);
  assert.equal(recovered[0].valuePending, false);
  assert.equal(recovered[0].value, "1.63");
  assert.equal(recovered[1].value, "8.56");
  assert.equal(latest.data.kpis.totalValue, 4120000);
  assert.equal(DASH_SLICES_ERROR, "Couldn't load this section.");

  await act(async function () {
    root.unmount();
  });
});
