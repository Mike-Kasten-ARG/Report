import test from "node:test";
import assert from "node:assert/strict";
import { APPEARANCE_STORAGE_KEY, persistAppearance } from "./appearance";
import { applyThemeToDocument } from "./apply";

test("applyThemeToDocument(themeId) keeps stored light appearance", function () {
  const attrs: Record<string, string> = {};
  const props: Record<string, string> = {};
  const root = {
    style: {
      colorScheme: "",
      setProperty: function (name: string, value: string) {
        props[name] = value;
      },
    },
    setAttribute: function (name: string, value: string) {
      attrs[name] = value;
    },
    getAttribute: function (name: string) {
      return attrs[name];
    },
  };
  const store: Record<string, string> = {};
  store[APPEARANCE_STORAGE_KEY] = "light";
  const prevDocument = (globalThis as { document?: unknown }).document;
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage;
  (globalThis as { document: { documentElement: typeof root } }).document = { documentElement: root };
  (globalThis as { localStorage: Storage }).localStorage = {
    getItem: function (key: string) {
      return store[key] == null ? null : store[key];
    },
    setItem: function (key: string, value: string) {
      store[key] = String(value);
    },
    removeItem: function (key: string) {
      delete store[key];
    },
    clear: function () {
      Object.keys(store).forEach(function (key) {
        delete store[key];
      });
    },
    key: function () {
      return null;
    },
    length: 0,
  };
  try {
    persistAppearance("light");
    applyThemeToDocument("classic-teal");
    assert.equal(attrs["data-theme"], "light");
    assert.equal(attrs["data-color-scheme"], "classic-teal");
    assert.notEqual(attrs["data-theme"], "dark");
  } finally {
    (globalThis as { document?: unknown }).document = prevDocument;
    (globalThis as { localStorage?: Storage }).localStorage = prevStorage;
  }
});
