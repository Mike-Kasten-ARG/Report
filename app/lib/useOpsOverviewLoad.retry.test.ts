import assert from "node:assert/strict";
import { createElement, act } from "react";
import { createRoot } from "react-dom/client";
import { test } from "node:test";
import { UiError } from "../components/UiStates";
import { OPS_OVERVIEW_ERROR } from "./opsOverviewMode";
import { useOpsOverviewLoad } from "./useOpsOverviewLoad";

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

test("Retry click refetches core and recovers the Fill & Rates page", async function (t) {
  const restoreDom = installMiniDom();
  const origFetch = globalThis.fetch;
  t.after(function () {
    globalThis.fetch = origFetch;
    restoreDom();
  });

  let coreCalls = 0;
  const leaked = "relation public.nte_invoice_h does not exist";
  globalThis.fetch = async function (input: RequestInfo | URL, init?: RequestInit) {
    if (init && init.signal && init.signal.aborted) {
      const err = new Error("Aborted");
      err.name = "AbortError";
      throw err;
    }
    const url = String(input);
    if (url.indexOf("/core") >= 0) {
      coreCalls += 1;
      if (coreCalls === 1) throw new Error(leaked);
      return {
        ok: true,
        json: async function () {
          return { partial: "core", kpis: { fillRate: 0.91, backorderRate: 0.09, ordered: 10, shipped: 9, boQty: 1 } };
        },
      } as Response;
    }
    return {
      ok: true,
      json: async function () {
        return { partial: "slices", kpis: { avgOrderAge: 4 }, rates: [] };
      },
    } as Response;
  } as typeof fetch;

  let latest: any = null;
  function Probe() {
    const load = useOpsOverviewLoad("");
    latest = load;
    if (load.error && !load.data) {
      return createElement(UiError, { title: "Fill & Rates", error: load.error, onRetry: load.retry });
    }
    const fill = load.data && load.data.kpis && load.data.kpis.fillRate;
    return createElement("div", { "data-testid": "recovered" }, fill == null ? "loading" : String(fill));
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
  assert.equal(latest.error, OPS_OVERVIEW_ERROR);
  assert.equal(String(latest.error).indexOf("nte_invoice_h"), -1);
  assert.equal(coreCalls, 1);

  const button = findButton(rootEl);
  assert.ok(button, "Retry button should be in the error box");
  await act(async function () {
    button.click();
  });

  await waitUntil(function () {
    return !!(latest && latest.data && latest.data.kpis && latest.data.kpis.fillRate === 0.91 && !latest.error);
  });
  assert.equal(coreCalls, 2);
  assert.equal(latest.error, null);
  assert.equal(latest.data.kpis.fillRate, 0.91);

  await act(async function () {
    root.unmount();
  });
});

test("slice Retry refetches only slices and never blanks Fill Rate", async function (t) {
  const restoreDom = installMiniDom();
  const origFetch = globalThis.fetch;
  t.after(function () {
    globalThis.fetch = origFetch;
    restoreDom();
  });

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
        json: async function () {
          return { partial: "core", kpis: { fillRate: 0.91, backorderRate: 0.09, ordered: 10, shipped: 9, boQty: 1 } };
        },
      } as Response;
    }
    sliceCalls += 1;
    if (sliceShouldFail) throw new Error("statement timeout");
    return {
      ok: true,
      json: async function () {
        return { partial: "slices", kpis: { avgOrderAge: 4 }, rates: [{ yearmonth: "2026-10", fillPct: 91, bo: 9 }] };
      },
    } as Response;
  } as typeof fetch;

  const fillSeen: Array<number | null | undefined> = [];
  let latest: any = null;
  function Probe() {
    const load = useOpsOverviewLoad("");
    latest = load;
    const fill = load.data && load.data.kpis ? load.data.kpis.fillRate : null;
    fillSeen.push(fill);
    if (load.slicesFailed) {
      return createElement("div", null, String(fill), createElement("button", { type: "button", onClick: load.retry }, "Retry"));
    }
    return createElement("div", { "data-testid": "fill" }, fill == null ? "loading" : String(fill));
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
          fill: latest && latest.data && latest.data.kpis && latest.data.kpis.fillRate,
          coreCalls: coreCalls,
          sliceCalls: sliceCalls,
        })
    );
  }

  await waitUntil(function () {
    return !!(latest && latest.slicesFailed && latest.data && latest.data.kpis && latest.data.kpis.fillRate === 0.91);
  });
  assert.equal(coreCalls, 1);
  assert.equal(latest.data.kpis.fillRate, 0.91);

  sliceShouldFail = false;
  const button = findButton(rootEl);
  assert.ok(button, "Retry button should be in the slice error");
  await act(async function () {
    button.click();
  });

  await waitUntil(function () {
    return !!(latest && latest.data && latest.data.kpis && latest.data.kpis.avgOrderAge === 4 && !latest.slicesFailed);
  });
  assert.equal(coreCalls, 1, "slice retry must not refetch core");
  assert.ok(sliceCalls >= 2);
  assert.equal(latest.data.kpis.fillRate, 0.91);
  let fillPainted = false;
  for (let i = 0; i < fillSeen.length; i++) {
    if (fillSeen[i] === 0.91) fillPainted = true;
    if (fillPainted) assert.equal(fillSeen[i], 0.91, "Fill Rate must never blank after core paint");
  }
  assert.equal(fillPainted, true);

  await act(async function () {
    root.unmount();
  });
});
