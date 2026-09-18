import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ACCOUNT_GEO_ALIAS_COLUMNS,
  accountGeoRowFromAliases,
  accountGeoSelects,
  addressKey,
  composeContactAddress,
  composeCustomerAddress,
  formatMiles,
  haversineMiles,
  parseGeoOrigin,
  parseGeoSearchParams,
  parseNearSort,
  pickContactGeoColumns,
  pickCustomerGeoColumns,
  sortByDistance,
} from "./geo";

const here = dirname(fileURLToPath(import.meta.url));

test("haversineMiles is great-circle miles (NYC to Philadelphia)", function () {
  const nyc = { lat: 40.7128, lng: -74.006 };
  const philly = { lat: 39.9526, lng: -75.1652 };
  const miles = haversineMiles(nyc, philly);
  assert.ok(miles > 75 && miles < 90, "expected ~80 mi, got " + miles);
  assert.equal(Math.round(haversineMiles(nyc, nyc)), 0);
});

test("formatMiles keeps one decimal under 10 and rounds above", function () {
  assert.equal(formatMiles(null), "");
  assert.equal(formatMiles(3.24), "3.2 mi");
  assert.equal(formatMiles(12.4), "12 mi");
});

test("parseGeoOrigin rejects invalid / zero points", function () {
  assert.deepEqual(parseGeoOrigin("40.7", "-74.0"), { lat: 40.7, lng: -74 });
  assert.equal(parseGeoOrigin("91", "0"), null);
  assert.equal(parseGeoOrigin("0", "0"), null);
  assert.equal(parseGeoOrigin("abc", "-74"), null);
});

test("parseNearSort + search params require both sort=near and a point", function () {
  assert.equal(parseNearSort("near"), true);
  assert.equal(parseNearSort("name"), false);
  const ok = parseGeoSearchParams(new URLSearchParams("sort=near&lat=40.7&lng=-74"));
  assert.equal(ok.near, true);
  assert.deepEqual(ok.origin, { lat: 40.7, lng: -74 });
  const denied = parseGeoSearchParams(new URLSearchParams("sort=near"));
  assert.equal(denied.near, false);
  const name = parseGeoSearchParams(new URLSearchParams("lat=40.7&lng=-74"));
  assert.equal(name.near, false);
});

test("customer address prefers ship_to over bill_to on existing nte_customer columns", function () {
  const cols = pickCustomerGeoColumns([
    "bill_to_address1",
    "bill_to_city",
    "bill_to_state",
    "bill_to_postal_code",
    "ship_to_address1",
    "ship_to_city",
    "ship_to_state",
    "ship_to_postal_code",
    "name",
  ]);
  assert.equal(cols.shipCity, "ship_to_city");
  assert.equal(cols.billPostal, "bill_to_postal_code");
  const ship = composeCustomerAddress(
    {
      ship_to_city: "BROOKLYN",
      ship_to_state: "NY",
      ship_to_postal_code: "11230-1234",
      bill_to_city: "NEW YORK",
      bill_to_state: "NY",
      bill_to_postal_code: "10001",
    },
    cols
  );
  assert.equal(ship && ship.source, "ship_to");
  assert.equal(ship && ship.postal, "11230");
  assert.equal(ship && ship.key, "us|zip|11230");
  assert.equal(ship && ship.label, "BROOKLYN, NY 11230");

  const billOnly = composeCustomerAddress(
    {
      bill_to_city: "NEW YORK",
      bill_to_state: "NY",
      bill_to_postal_code: "10001",
    },
    cols
  );
  assert.equal(billOnly && billOnly.source, "bill_to");
  assert.equal(billOnly && billOnly.postal, "10001");
});

test("contact address uses addr1/city/state/zip then falls back to the account", function () {
  const contactCols = pickContactGeoColumns(["addr1", "city", "state", "zip", "email"]);
  assert.equal(contactCols.address1, "addr1");
  assert.equal(contactCols.postal, "zip");
  const own = composeContactAddress({ city: "Queens", state: "NY", zip: "11354" }, contactCols);
  assert.equal(own && own.source, "contact");
  assert.equal(own && own.key, "us|zip|11354");

  const accountCols = pickCustomerGeoColumns(["ship_to_city", "ship_to_state", "ship_to_postal_code"]);
  const fallback = composeContactAddress(
    { email: "ap@acme.test" },
    contactCols,
    { ship_to_city: "BROOKLYN", ship_to_state: "NY", ship_to_postal_code: "11230" },
    accountCols
  );
  assert.equal(fallback && fallback.source, "ship_to");
  assert.equal(fallback && fallback.postal, "11230");
});

test("account geo aliases join ship/bill without colliding with contact columns", function () {
  const cols = pickCustomerGeoColumns([
    "ship_to_city",
    "ship_to_state",
    "ship_to_postal_code",
    "bill_to_city",
    "bill_to_state",
    "bill_to_postal_code",
  ]);
  const selects = accountGeoSelects(cols);
  assert.ok(selects.some(function (row) { return row.alias === "account_ship_to_city"; }));
  const aliased = accountGeoRowFromAliases({
    account_ship_to_city: "BROOKLYN",
    account_ship_to_state: "NY",
    account_ship_to_postal_code: "11230",
  });
  const composed = composeCustomerAddress(aliased, ACCOUNT_GEO_ALIAS_COLUMNS);
  assert.equal(composed && composed.postal, "11230");
});

test("sortByDistance puts located rows first and keeps unknown last", function () {
  const sorted = sortByDistance(
    [
      { id: "far", mi: 40 },
      { id: "none", mi: null },
      { id: "near", mi: 2 },
    ],
    function (row) {
      return row.mi;
    }
  );
  assert.deepEqual(
    sorted.map(function (row) {
      return row.id;
    }),
    ["near", "far", "none"]
  );
});

test("addressKey is ZIP-first so many customers share one geocode", function () {
  assert.equal(addressKey({ city: "Brooklyn", state: "NY", postal: "11230-9999" }), "us|zip|11230");
  assert.equal(addressKey({ city: "Brooklyn", state: "NY" }), "us|city|brooklyn|ny");
  assert.equal(addressKey({ city: "Brooklyn" }), "");
});

test("owner pack adds crm_geo_cache; runtime geo modules do not CREATE", function () {
  const schemaSql = readFileSync(join(here, "schema.sql"), "utf8");
  assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS public\.crm_geo_cache/);
  assert.match(schemaSql, /customer_id text/);
  assert.match(schemaSql, /contact_id text/);
  assert.match(schemaSql, /GRANT SELECT, INSERT, UPDATE ON TABLE public\.crm_geo_cache/);
  assert.doesNotMatch(readFileSync(join(here, "geo.ts"), "utf8"), /CREATE TABLE/i);
  assert.doesNotMatch(readFileSync(join(here, "geoLocate.ts"), "utf8"), /CREATE TABLE/i);
  assert.match(readFileSync(join(here, "geoLocate.ts"), "utf8"), /probeCrmTable/);
});
