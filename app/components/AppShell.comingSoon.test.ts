import test from "node:test";
import assert from "node:assert/strict";
import { mock } from "node:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { masterPageDenyHref } from "../lib/auth/requireMasterPage";
import { CYCLE_COUNT_HREF, TRUCK_ROUTING_HREF } from "../lib/comingSoon";
import {
  isBareProductPath,
  productFromPath,
  productsForSession,
  sessionCanAccessProductPath,
} from "../lib/products";

let pathname = TRUCK_ROUTING_HREF;

mock.module("next/navigation", {
  namedExports: {
    usePathname: function () {
      return pathname;
    },
    useRouter: function () {
      return { replace: function () {}, push: function () {}, prefetch: function () {} };
    },
    useSearchParams: function () {
      return new URLSearchParams();
    },
  },
});

mock.module("next-auth/react", {
  namedExports: {
    SessionProvider: function SessionProvider(props: { children?: ReactNode }) {
      return props.children;
    },
    useSession: function () {
      return { data: null, status: "unauthenticated" };
    },
  },
});

const MASTER_SWITCHER_IDS = ["bi", "crm", "collections", "service", "cycle-count", "truck-routing"];

async function assertComingSoonAppChrome(path: string, currentLabel: string) {
  pathname = path;
  const { default: AppShell, appShellChrome } = await import("./AppShell.tsx");

  assert.equal(appShellChrome(path), "sidebar");
  assert.equal(isBareProductPath(path), false);
  assert.equal(productFromPath(path).label, currentLabel);
  assert.equal(productFromPath(path).chrome, "app");

  const html = renderToStaticMarkup(createElement(AppShell, { initialDemoMode: false }, "coming-soon-body"));
  assert.match(html, /coming-soon-body/);
  assert.match(html, /app-main/);
  assert.match(html, /lg:ml-64/);
  assert.doesNotMatch(html, /class="min-h-dvh bg-m-dark text-m-text"/);
}

test("Coming Soon routes render the module switcher with other modules", async function () {
  await assertComingSoonAppChrome(TRUCK_ROUTING_HREF, "Ask Mike Truck Routing");
  await assertComingSoonAppChrome(CYCLE_COUNT_HREF, "Ask Mike Cycle Count");

  const { appShellChrome } = await import("./AppShell.tsx");
  assert.equal(appShellChrome("/crm"), "bare");
  assert.equal(appShellChrome("/collections"), "collections");
  assert.equal(appShellChrome("/invoice-dash"), "sidebar");

  const root = process.cwd();
  const sidebar = readFileSync(join(root, "app/components/Sidebar.tsx"), "utf8");
  const switcher = readFileSync(join(root, "app/components/ProductSwitcher.tsx"), "utf8");
  const shell = readFileSync(join(root, "app/components/AppShell.tsx"), "utf8");
  assert.match(sidebar, /data-testid="bi-nav-group"/);
  assert.match(sidebar, /ProductSwitcher/);
  assert.match(switcher, /productsForSession/);
  assert.match(switcher, /data-product-ids=\{items/);
  assert.match(shell, /chrome === "bare"/);
  assert.match(shell, /isCollections \? <CollectionsShell \/> : isService \? <ServiceShell \/> : <Sidebar \/>/);

  const masterIds = productsForSession({ isMaster: true }).map(function (product) {
    return product.id;
  });
  assert.deepEqual(masterIds, MASTER_SWITCHER_IDS);
  assert.equal(masterIds.indexOf("bi") >= 0, true);
  assert.equal(masterIds.indexOf("crm") >= 0, true);
  assert.equal(masterIds.indexOf("collections") >= 0, true);
});

test("Coming Soon routes stay Master-only; non-Master access is unchanged", function () {
  assert.deepEqual(
    productsForSession({ isMaster: false, allowedProducts: ["bi", "crm", "collections"] }).map(function (product) {
      return product.id;
    }),
    ["bi", "crm", "collections"]
  );
  assert.deepEqual(
    productsForSession({ isMaster: false, allowedProducts: ["bi"] }).map(function (product) {
      return product.id;
    }),
    ["bi"]
  );
  assert.equal(sessionCanAccessProductPath({ isMaster: true }, CYCLE_COUNT_HREF), true);
  assert.equal(sessionCanAccessProductPath({ isMaster: true }, TRUCK_ROUTING_HREF), true);
  assert.equal(
    sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi", "crm", "collections"] }, CYCLE_COUNT_HREF),
    false
  );
  assert.equal(
    sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi", "crm", "collections"] }, TRUCK_ROUTING_HREF),
    false
  );
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi"] }, CYCLE_COUNT_HREF), false);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi"] }, TRUCK_ROUTING_HREF), false);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["bi"] }, "/crm"), false);
  assert.equal(sessionCanAccessProductPath({ isMaster: false, allowedProducts: ["crm"] }, "/crm"), true);
  assert.equal(masterPageDenyHref({ username: "pat", isMaster: false }), "/");
  assert.equal(masterPageDenyHref({ userId: "u1", isMaster: false }), "/");
  assert.equal(masterPageDenyHref({ userId: "u1", isMaster: true }), null);
});
