import test from "node:test";
import assert from "node:assert/strict";
import { BI_NAV_ICONS, ICON_NAMES, ICON_SIZES, isIconName } from "./icons";
import { NAV_SECTIONS } from "./nav/tabs";
import { COLLECTIONS_NAV } from "./collections/routes";
import { collectionsHomepageTiles, emptyCollectionsHomepageKpis } from "./collections/homepage";
import { crmHomepageTiles, emptyCrmHomepageKpis } from "./crm/homepage";

const EMOJI = /[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]/;

test("icon family is a closed lucide-style set at 16 / 20 / 24", function () {
  assert.deepEqual(ICON_SIZES.slice(), [16, 20, 24]);
  assert.equal(isIconName("coffee"), true);
  assert.equal(isIconName("☕"), false);
  assert.equal(isIconName("AI"), false);
  for (let i = 0; i < ICON_NAMES.length; i++) {
    assert.equal(EMOJI.test(ICON_NAMES[i]), false);
  }
});

test("BI nav sections use icon names, not emoji", function () {
  for (let i = 0; i < NAV_SECTIONS.length; i++) {
    const section = NAV_SECTIONS[i];
    assert.equal(isIconName(section.icon), true, section.id + " " + section.icon);
    assert.equal(section.icon, BI_NAV_ICONS[section.id], section.id);
    assert.equal(EMOJI.test(section.icon), false);
  }
});

test("CRM and Collections chrome tiles use the same icon family", function () {
  const crm = crmHomepageTiles(emptyCrmHomepageKpis());
  for (let i = 0; i < crm.length; i++) {
    assert.equal(isIconName(crm[i].icon), true, crm[i].id + " " + crm[i].icon);
  }
  const collections = collectionsHomepageTiles(emptyCollectionsHomepageKpis());
  for (let i = 0; i < collections.length; i++) {
    assert.equal(isIconName(collections[i].icon), true, collections[i].id);
  }
  for (let i = 0; i < COLLECTIONS_NAV.length; i++) {
    assert.equal(isIconName(COLLECTIONS_NAV[i].icon), true, COLLECTIONS_NAV[i].id);
  }
});
