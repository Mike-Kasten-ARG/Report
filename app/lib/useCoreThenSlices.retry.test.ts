import assert from "node:assert/strict";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { test } from "node:test";
import { UiError } from "../components/UiStates";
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
