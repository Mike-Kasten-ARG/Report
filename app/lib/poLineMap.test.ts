import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mapPoDetailLines, normalizePoLine, pickPoLineSourceColumns } from "./poLineMap";

/** Live nte_po_d row for PO 042058 / Eaton (yb warehouse extract). */
const EATON_PO_042058_LINE = {
  tenant_id: "yb",
  po_num: "042058",
  product: "ETN-BRPSURGE",
  qty: "120",
  actbal_due: "0",
  net_price: "22.9400",
  price_method: "Override",
  line_comp: "Y",
  line_cnt: "1",
  est_del_date: "",
  loaded_at: "2026-10-18T02:01:02.757Z",
};

const LIVE_DETAIL_COLS = [
  "tenant_id",
  "po_num",
  "product",
  "qty",
  "actbal_due",
  "net_price",
  "price_method",
  "line_comp",
  "line_cnt",
  "est_del_date",
  "loaded_at",
];

function assertLinePopulated(line: ReturnType<typeof normalizePoLine>) {
  assert.ok(line.prod, "product");
  assert.ok(line.prodDesc, "description");
  assert.ok(line.whse, "warehouse");
  assert.ok(line.qtyOrd != null || line.qtyRcv != null || line.qtyOpen != null, "qty");
  assert.ok(line.ext != null, "amount");
}

test("pickPoLineSourceColumns reads live nte_po_d names, not Eclipse PROD.*", function () {
  const cols = pickPoLineSourceColumns(LIVE_DETAIL_COLS);
  assert.deepEqual(cols, ["product", "qty", "actbal_due", "net_price", "line_comp"]);
});

test("normalizes the live Eaton PO 042058 nte_po_d row onto table columns", function () {
  const line = normalizePoLine(EATON_PO_042058_LINE, { whse: "01" });
  assertLinePopulated(line);
  assert.equal(line.prod, "ETN-BRPSURGE");
  assert.equal(line.prodDesc, "ETN-BRPSURGE");
  assert.equal(line.whse, "01");
  assert.equal(line.qtyOrd, 120);
  assert.equal(line.qtyOpen, 0);
  assert.equal(line.qtyRcv, 120);
  assert.equal(line.price, 22.94);
  assert.equal(line.ext, 2752.8);
  assert.equal(line.complete, "Y");
});

test("mapPoDetailLines keeps product / description / warehouse / qty / amount non-empty", function () {
  const lines = mapPoDetailLines(
    [
      EATON_PO_042058_LINE,
      {
        tenant_id: "yb",
        po_num: "042058",
        product: "ETN-3MFS800RBC",
        qty: "1",
        actbal_due: "0",
        net_price: "3387.9500",
        price_method: "Override",
        line_comp: "Y",
        line_cnt: "2",
        est_del_date: "",
      },
    ],
    { whse: "01" }
  );
  assert.equal(lines.length, 2);
  for (let i = 0; i < lines.length; i++) assertLinePopulated(lines[i]);
  assert.equal(lines[1].prod, "ETN-3MFS800RBC");
  assert.equal(lines[1].ext, 3387.95);
});

test("Eclipse / camelCase / nested aliases also populate the same columns", function () {
  const eclipse = normalizePoLine({
    PROD: "WID-100",
    "PROD.DESC": "Widget 100A",
    "LINE.ITEM.WHSE": "02",
    "ORIG.ORD.QTY": "10",
    "QTY.RCV": "4",
    "QTY.OPEN": "6",
    "LINE.EXT": "250.00",
    COMPLETE: "N",
  });
  assertLinePopulated(eclipse);
  assert.equal(eclipse.prod, "WID-100");
  assert.equal(eclipse.prodDesc, "Widget 100A");
  assert.equal(eclipse.whse, "02");
  assert.equal(eclipse.qtyOrd, 10);
  assert.equal(eclipse.qtyRcv, 4);
  assert.equal(eclipse.qtyOpen, 6);
  assert.equal(eclipse.ext, 250);

  const nested = normalizePoLine({
    line: {
      product: "ETN-DH324NGK",
      description: "Eaton safety switch",
      qty: "2",
      net_price: "420.0900",
    },
  }, { whse: "01" });
  assertLinePopulated(nested);
  assert.equal(nested.prodDesc, "Eaton safety switch");
  assert.equal(nested.ext, 840.18);

  const alreadyMapped = normalizePoLine({
    prod: "SKU-9",
    prodDesc: "Mapped desc",
    whse: "ATL",
    qtyOrd: 3,
    ext: 99,
  });
  assertLinePopulated(alreadyMapped);
  assert.equal(alreadyMapped.prod, "SKU-9");
});

test("Open PO detail load and render use the shared line normalizer", function () {
  const lib = readFileSync("app/lib/purchasingLib.ts", "utf8");
  const page = readFileSync("app/purchasing-dash/open-pos/page.tsx", "utf8");
  const detailFn = lib.slice(lib.indexOf("async function loadPoDetail"), lib.indexOf("async function loadReceiptRows"));
  assert.match(detailFn, /mapPoDetailLines/);
  assert.match(detailFn, /pickPoLineSourceColumns/);
  assert.doesNotMatch(detailFn, /dIdent\(schema, "prod"\)/);
  assert.match(page, /mapPoDetailLines/);
});

test("PO-detail header LIMIT 1 is ordered by newest PO date then tenant and PO#", function () {
  const lib = readFileSync("app/lib/purchasingLib.ts", "utf8");
  const detailFn = lib.slice(lib.indexOf("async function loadPoDetail"), lib.indexOf("async function loadReceiptRows"));
  const headerSql = detailFn.slice(detailFn.indexOf("const headerOrder"), detailFn.indexOf("const tenantId"));
  assert.match(headerSql, /ORDER BY /);
  assert.match(headerSql, /sqlDate\(bits\.dateCol\) \+ " DESC NULLS LAST, "/);
  assert.match(headerSql, /TRIM\(h\.tenant_id::text\), TRIM\(\(" \+\s*poCol\s*\+\s*"\)::text\)/);
  assert.match(headerSql, /ORDER BY " \+\s*headerOrder\s*\+\s*" LIMIT 1"/);
  assert.match(headerSql, /tenantAnd\("h", q, headerParams\)/);
  assert.match(detailFn, /TRIM\(h\.tenant_id::text\) as tenant_id/);
  assert.match(detailFn, /tenantId: tenantId/);
  const orderAt = headerSql.indexOf("ORDER BY");
  const limitAt = headerSql.indexOf("LIMIT 1");
  assert.ok(orderAt >= 0 && limitAt > orderAt, "ORDER BY must precede LIMIT 1");
});

test("PGlite PO-detail header tie-break prefers newest date then TRIM(tenant_id)", async function () {
  const { PGlite } = await import("@electric-sql/pglite");
  const { sqlDate } = await import("./sqlDate");
  const db = new PGlite();
  try {
    await db.exec(
      "CREATE TABLE public.po_h_clock (po_num text, po_date text, tenant_id text);" +
        "INSERT INTO public.po_h_clock (po_num, po_date, tenant_id) VALUES" +
        " ('PO1', '2024-01-01', 'zeta')," +
        " ('PO1', '2024-06-01', 'zeta')," +
        " ('PO1', '2024-06-01', 'alpha')," +
        " ('PO2', '2024-06-01', 'zeta')," +
        " ('PO2', '2024-06-01', 'alpha');"
    );
    const order =
      sqlDate("h.po_date") + " DESC NULLS LAST, TRIM(h.tenant_id::text), TRIM((h.po_num)::text)";
    const newest = await db.query<{ tenant_id: string; po_date: string }>(
      "SELECT TRIM(h.tenant_id::text) as tenant_id, to_char(" +
        sqlDate("h.po_date") +
        ", 'YYYY-MM-DD') as po_date FROM public.po_h_clock h WHERE TRIM((h.po_num)::text) = TRIM($1) ORDER BY " +
        order +
        " LIMIT 1",
      ["PO1"]
    );
    assert.equal(newest.rows[0].po_date, "2024-06-01");
    assert.equal(newest.rows[0].tenant_id, "alpha");
    const tied = await db.query<{ tenant_id: string }>(
      "SELECT TRIM(h.tenant_id::text) as tenant_id FROM public.po_h_clock h WHERE TRIM((h.po_num)::text) = TRIM($1) AND " +
        sqlDate("h.po_date") +
        " = DATE '2024-06-01' ORDER BY " +
        order +
        " LIMIT 1",
      ["PO2"]
    );
    assert.equal(tied.rows[0].tenant_id, "alpha");
  } finally {
    await db.close();
  }
});
