import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { test } from "node:test";
import DashboardWidgetCard from "../components/dashboards/DashboardWidgetCard";
import PickOneTenantNotice from "../components/PickOneTenantNotice";
import type { DashboardLayout, DashboardWidget } from "./dashboards/types";
import { PICK_ONE_TENANT } from "./tenantScopeConstants";

test("studio pick-one renders one top notice plus muted widget lines", function () {
  const widgets: DashboardWidget[] = [
    { id: "w1", type: "kpi", title: "Revenue", w: 6 },
    { id: "w2", type: "table", title: "Top customers", w: 6 },
  ];
  const layout: DashboardLayout = { widgets: widgets, askLinks: [] };
  const resolved = { ok: false, error: PICK_ONE_TENANT };
  const html = renderToStaticMarkup(
    createElement(
      "div",
      null,
      createElement(PickOneTenantNotice),
      createElement(DashboardWidgetCard, {
        widget: widgets[0],
        resolved: resolved,
        layout: layout,
        dashboardName: "Ops",
        canAskMike: false,
      }),
      createElement(DashboardWidgetCard, {
        widget: widgets[1],
        resolved: resolved,
        layout: layout,
        dashboardName: "Ops",
        canAskMike: false,
      })
    )
  );
  assert.equal((html.match(/data-testid="pick-one-tenant"/g) || []).length, 1);
  assert.match(html, /Choose one company in the sidebar tenant picker/);
  assert.equal((html.match(/text-sm text-m-text-muted">Pick one tenant/g) || []).length, 2);
  assert.doesNotMatch(html, /text-red-300/);
  assert.doesNotMatch(html, /This card could not load/);
});
