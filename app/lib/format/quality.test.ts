import assert from "node:assert/strict";
import { test } from "node:test";
import {
  displayCompanyName,
  displayEmail,
  displayPersonName,
  displayJobTitle,
  displayPhone,
  displayPlace,
  displayStatus,
  displayText,
  isJunkPlaceholder,
  polishCompanyName,
  polishEmail,
  polishPersonName,
  polishPhone,
  polishPlace,
  polishStatus,
  titleCaseLabel,
} from "./quality";

test("junk placeholders never render as null/undefined/N/A", function () {
  assert.equal(isJunkPlaceholder(null), true);
  assert.equal(isJunkPlaceholder(undefined), true);
  assert.equal(isJunkPlaceholder("null"), true);
  assert.equal(isJunkPlaceholder("UNDEFINED"), true);
  assert.equal(isJunkPlaceholder("n/a"), true);
  assert.equal(isJunkPlaceholder("TBD"), true);
  assert.equal(isJunkPlaceholder("Unknown"), true);
  assert.equal(isJunkPlaceholder("—"), true);
  assert.equal(displayText("null"), "—");
  assert.equal(displayText("N/A"), "—");
  assert.equal(displayText("Acme"), "Acme");
  assert.equal(isJunkPlaceholder("Unknown", { keepUnknown: true }), false);
});

test("Inform ALL-CAPS names title-case; Demo mixed-case stays", function () {
  assert.equal(displayCompanyName("ACME ELECTRIC SUPPLY"), "Acme Electric Supply");
  assert.equal(displayCompanyName("Y&B ELECTRIC LLC"), "Y&B Electric LLC");
  assert.equal(displayCompanyName("YTD GP LLC"), "Ytd Gp LLC");
  assert.equal(displayCompanyName("DAVID ID ELECTRIC"), "David Id Electric");
  assert.equal(displayCompanyName("SO CAL LIGHTING"), "So Cal Lighting");
  assert.equal(displayCompanyName("OH RIVER SUPPLY"), "Oh River Supply");
  assert.equal(displayCompanyName("ACME BI SUPPLY"), "Acme Bi Supply");
  assert.equal(displayCompanyName("GL PARTNERS LLC"), "Gl Partners LLC");
  assert.equal(displayCompanyName("ET LIGHTING"), "Et Lighting");
  assert.equal(displayCompanyName("AP ELECTRIC"), "Ap Electric");
  assert.equal(displayCompanyName("AR SUPPLY CO"), "Ar Supply Co");
  assert.equal(displayCompanyName("BO RIVER CO"), "Bo River Co");
  assert.equal(displayCompanyName("ACME LTD"), "Acme Ltd");
  assert.equal(displayCompanyName("SMITH INC"), "Smith Inc");
  assert.equal(displayPersonName("NATHAN WEISS"), "Nathan Weiss");
  assert.equal(displayPersonName("Flint Works Co."), "Flint Works Co.");
  assert.equal(titleCaseLabel("of the people"), "Of the People");
  assert.equal(polishCompanyName("null"), "");
  assert.equal(polishPersonName("N/A"), "");
});

test("phones, emails, status, and places lose warehouse junk", function () {
  assert.equal(displayPhone("5551234567"), "(555) 123-4567");
  assert.equal(displayPhone("15551234567"), "(555) 123-4567");
  assert.equal(displayPhone("555-0100"), "555-0100");
  assert.equal(displayPhone("undefined"), "—");
  assert.equal(displayEmail("A@Example.COM"), "a@example.com");
  assert.equal(displayEmail("not-an-email"), "—");
  assert.equal(displayStatus("ACTIVE"), "Active");
  assert.equal(displayStatus("A"), "Active");
  assert.equal(displayStatus("i"), "Inactive");
  assert.equal(displayPlace("BROOKLYN, NY 11230"), "Brooklyn, NY 11230");
  assert.equal(polishPlace("BROOKLYN, ny 11230"), "Brooklyn, NY 11230");
  assert.equal(polishPhone("5551234567"), "(555) 123-4567");
  assert.equal(polishEmail("A@Example.COM"), "a@example.com");
  assert.equal(polishStatus("HOLD"), "Hold");
  assert.equal(displayJobTitle("AP"), "AP");
  assert.equal(displayJobTitle("ACCOUNT MANAGER"), "Account Manager");
});
