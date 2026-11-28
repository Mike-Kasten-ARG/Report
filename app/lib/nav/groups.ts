/**
 * Ask Mike BI sidebar groups. Product switcher stays BI / CRM / Collections.
 * Groups wrap existing NAV_SECTIONS — ids, hrefs, and grants do not change.
 * Mike's 360 is a first-class group so later 360 views can join Customer 360
 * without a one-off header. groupNavSections drops the group when empty.
 */

import {
  MASTER_SETTINGS_TAB_ID,
  MIKES_360_TAB_ID,
  MIKES_BUILDER_TAB_ID,
  NAV_SECTIONS,
  SETTINGS_TAB_ID,
  uniqueNavSubtabs,
  type NavSection,
  type NavSubtab,
} from "./tabs";

export type NavGroupId =
  | "briefings"
  | "overview"
  | "mikes-360"
  | "sales"
  | "what-if"
  | "finance"
  | "inventory-ops"
  | "build"
  | "settings"
  | "administration";

export type NavGroup = {
  id: NavGroupId;
  name: string;
  sectionIds: string[];
};

export const NAV_GROUP_NAMES = [
  "Briefings",
  "Overview",
  "Mike's 360",
  "Sales",
  "What If",
  "Finance",
  "Inventory & Operations",
  "Build",
  "Settings",
  "Administration",
] as const;

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "briefings",
    name: "Briefings",
    sectionIds: ["executive-overview"],
  },
  {
    id: "overview",
    name: "Overview",
    sectionIds: ["executive-scorecards"],
  },
  {
    id: MIKES_360_TAB_ID,
    name: "Mike's 360",
    sectionIds: [MIKES_360_TAB_ID],
  },
  {
    id: "sales",
    name: "Sales",
    sectionIds: ["invoice-dash", "returns-dash", "open-order-dash"],
  },
  {
    id: "what-if",
    name: "What If",
    sectionIds: [
      "what-if",
      "what-if-invoice",
      "what-if-open-orders",
      "what-if-returns",
      "what-if-gl",
      "what-if-ar",
      "what-if-ap",
      "what-if-inventory",
      "what-if-operations",
      "what-if-purchasing",
    ],
  },
  {
    id: "finance",
    name: "Finance",
    sectionIds: ["gl-dash", "ar-ap-dash"],
  },
  {
    id: "inventory-ops",
    name: "Inventory & Operations",
    sectionIds: ["inventory-dash", "operations-dash", "purchasing-dash"],
  },
  {
    id: "build",
    name: "Build",
    sectionIds: [MIKES_BUILDER_TAB_ID],
  },
  {
    id: "settings",
    name: "Settings",
    sectionIds: [SETTINGS_TAB_ID, "executive-scorecard-sliders", "briefing"],
  },
  {
    id: "administration",
    name: "Administration",
    sectionIds: [MASTER_SETTINGS_TAB_ID],
  },
];

const GROUP_BY_SECTION: Record<string, NavGroup> = {};
for (let i = 0; i < NAV_GROUPS.length; i++) {
  const group = NAV_GROUPS[i];
  for (let j = 0; j < group.sectionIds.length; j++) {
    GROUP_BY_SECTION[group.sectionIds[j]] = group;
  }
}

export function navGroupForSectionId(sectionId: string): NavGroup | null {
  return GROUP_BY_SECTION[sectionId] || null;
}

export type NavGroupBucket<T extends { id: string }> = {
  group: NavGroup;
  sections: T[];
};

/** Keep catalog section order inside each group; drop empty groups. */
export function groupNavSections<T extends { id: string }>(sections: T[]): NavGroupBucket<T>[] {
  const byId: Record<string, T> = {};
  for (let i = 0; i < sections.length; i++) byId[sections[i].id] = sections[i];
  const out: NavGroupBucket<T>[] = [];
  for (let i = 0; i < NAV_GROUPS.length; i++) {
    const group = NAV_GROUPS[i];
    const rows: T[] = [];
    for (let j = 0; j < group.sectionIds.length; j++) {
      const row = byId[group.sectionIds[j]];
      if (row) rows.push(row);
    }
    if (rows.length) out.push({ group: group, sections: rows });
  }
  return out;
}

export function navGroupMatches(group: { name: string }, query: string): boolean {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return true;
  return group.name.toLowerCase().indexOf(needle) >= 0;
}

/** Jump-to needle also matches the parent group name. */
export function navSectionSearchName(section: { id: string; name: string }): string {
  const group = navGroupForSectionId(section.id);
  return group ? section.name + " " + group.name : section.name;
}

export function everyNavSectionIsGrouped(): boolean {
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    if (!navGroupForSectionId(NAV_SECTIONS[i].id)) return false;
  }
  return true;
}

export function navSectionById(sectionId: string): NavSection | null {
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    if (NAV_SECTIONS[i].id === sectionId) return NAV_SECTIONS[i];
  }
  return null;
}

/**
 * A group whose only section repeats the group name (Briefings, Mike's 360)
 * shows that section's pages as subcategories, the same way Finance's pages
 * sit under Finance. Other groups keep a section row (GL Dashboard, Invoice,
 * Open Orders / GL / Inventory / Operations under What If — later Purchasing joins the same way).
 */
export function flattenedGroupSubtabs<T extends { name: string; subtabs: NavSubtab[] }>(
  group: { name: string },
  sections: T[]
): NavSubtab[] | null {
  if (sections.length !== 1) return null;
  if (sections[0].name !== group.name) return null;
  const rows = uniqueNavSubtabs(sections[0]);
  return rows.length ? rows : null;
}
