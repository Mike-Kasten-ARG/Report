import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  D_IDS,
  resetServicePglite,
  presentThenSign,
  seedEst3101Catalog,
  seedEst3101Draft,
  seedOtherTenant,
} from "./_d_pglite";
import { setServiceSqlForTests } from "./dSql";
import {
  addLine,
  addOption,
  createEstimate,
  declineEstimate,
  deleteLine,
  deleteOption,
  getEstimate,
  presentEstimate,
  quickAddEstimate,
  renameEstimate,
  reviseEstimate,
  setLineParts,
  setPresentRaceHookForTests,
  signEstimate,
  updateLine,
  updateOption,
} from "./estimatesStore";
import {
  createInvoiceFromSoldEstimate,
  getInvoice,
  listInvoices,
  recordPayment,
  setInvoiceCreateRaceHookForTests,
} from "./invoicesStore";

afterEach(function () {
  setServiceSqlForTests(null);
  setPresentRaceHookForTests(null);
  setInvoiceCreateRaceHookForTests(null);
});

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

async function fresh() {
  const sql = await resetServicePglite();
  setServiceSqlForTests(sql);
  await seedEst3101Catalog(sql);
  await seedEst3101Draft(sql);
  return sql;
}

async function catchErr(p: Promise<unknown>): Promise<{ status: number; message: string } | "ok"> {
  try {
    await p;
    return "ok";
  } catch (e: unknown) {
    const err = e as { status?: number; message?: string };
    return { status: Number(err.status || 0), message: String(err.message || "") };
  }
}

function optionSnap(est: Awaited<ReturnType<typeof getEstimate>>, optionId: string) {
  const opt = est.options.find(function (o) {
    return o.id === optionId;
  });
  assert.ok(opt);
  return opt!;
}

test("MF1 P1-P3: presented is locked; revise returns to draft and clears snap", async function () {
  const sql = await fresh();
  await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const del = await catchErr(deleteLine(D_IDS.tenant, D_IDS.estimate, D_IDS.lineDiag));
  assert.notEqual(del, "ok");
  assert.equal((del as { status: number }).status, 409);
  const add = await catchErr(
    addLine(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair, { kind: "service", serviceId: D_IDS.svcPermit, qty: 1 })
  );
  assert.equal((add as { status: number }).status, 409);
  const disc = await catchErr(updateOption(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair, { discountPct: 20 }));
  assert.equal((disc as { status: number }).status, 409);
  const qty = await catchErr(updateLine(D_IDS.tenant, D_IDS.estimate, D_IDS.lineDiag, { qty: 2 }));
  assert.equal((qty as { status: number }).status, 409);
  const parts = await catchErr(setLineParts(D_IDS.tenant, D_IDS.estimate, D_IDS.lineRepairAsm, { [D_IDS.partCap]: 2 }));
  assert.equal((parts as { status: number }).status, 409);
  const delOpt = await catchErr(deleteOption(D_IDS.tenant, D_IDS.estimate, D_IDS.optionMajor));
  assert.equal((delOpt as { status: number }).status, 409);
  const still = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(still.options.length, 3);
  const revised = await reviseEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(revised.status, "draft");
  const repair = optionSnap(revised, D_IDS.optionRepair);
  assert.equal(repair.snappedAt, null);
  assert.equal(repair.lines[0].snapPrice, null);
  const rows = await sql("SELECT snap_total, snapped_at FROM public.service_estimate_options WHERE id=$1::uuid", [
    D_IDS.optionRepair,
  ]);
  assert.equal(rows[0].snap_total, null);
  assert.equal(rows[0].snapped_at, null);
});

test("S2: rename on presented is 409 (SQL draft guard, no JS pre-check on that path)", async function () {
  await fresh();
  await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const renamed = await catchErr(renameEstimate(D_IDS.tenant, D_IDS.estimate, "Hacked"));
  assert.equal((renamed as { status: number }).status, 409);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(est.name, "AC not cooling");
});

test("MF1 P9: present is idempotent and does not re-snap; catalog bump is ignored", async function () {
  const sql = await fresh();
  const first = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const a = money(optionSnap(first, D_IDS.optionRepair).totals.total);
  await sql("UPDATE public.service_parts SET price = price + 100 WHERE tenant_id=$1::uuid", [D_IDS.tenant]);
  const second = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(second.status, "presented");
  assert.equal(money(optionSnap(second, D_IDS.optionRepair).totals.total), a);
  const sold = await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const presentAfterSold = await catchErr(presentEstimate(D_IDS.tenant, D_IDS.estimate));
  assert.equal((presentAfterSold as { status: number }).status, 400);
  assert.equal(sold.status, "sold");
});

async function assertCrossUrlBlocked(e2Id: string) {
  const parts = await catchErr(setLineParts(D_IDS.tenant, e2Id, D_IDS.lineRepairAsm, { [D_IDS.partCmp]: 3 }));
  assert.ok(parts !== "ok" && ((parts as { status: number }).status === 404 || (parts as { status: number }).status === 409));
  const delLine = await catchErr(deleteLine(D_IDS.tenant, e2Id, D_IDS.lineDiag));
  assert.ok(delLine !== "ok" && ((delLine as { status: number }).status === 404 || (delLine as { status: number }).status === 409));
  const delOpt = await catchErr(deleteOption(D_IDS.tenant, e2Id, D_IDS.optionMajor));
  assert.ok(delOpt !== "ok" && ((delOpt as { status: number }).status === 404 || (delOpt as { status: number }).status === 409));
  const add = await catchErr(
    addLine(D_IDS.tenant, e2Id, D_IDS.optionRepair, { kind: "service", serviceId: D_IDS.svcPermit, qty: 1 })
  );
  assert.ok(add !== "ok" && ((add as { status: number }).status === 404 || (add as { status: number }).status === 409));
  const disc = await catchErr(updateOption(D_IDS.tenant, e2Id, D_IDS.optionRepair, { discountPct: 15 }));
  assert.ok(disc !== "ok" && ((disc as { status: number }).status === 404 || (disc as { status: number }).status === 409));
  const qty = await catchErr(updateLine(D_IDS.tenant, e2Id, D_IDS.lineDiag, { qty: 2 }));
  assert.ok(qty !== "ok" && ((qty as { status: number }).status === 404 || (qty as { status: number }).status === 409));
}

test("MF2 P4: child-row writes must belong to the URL estimate (sold, presented, draft)", async function () {
  await fresh();
  const e2sold = await createEstimate(D_IDS.tenant, { jobId: D_IDS.job, name: "Other-sold" });
  await addOption(D_IDS.tenant, e2sold.id, {});
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  await assertCrossUrlBlocked(e2sold.id);

  const sql = await fresh();
  const e2pres = await createEstimate(D_IDS.tenant, { jobId: D_IDS.job, name: "Other-pres" });
  await addOption(D_IDS.tenant, e2pres.id, {});
  await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  await assertCrossUrlBlocked(e2pres.id);

  await fresh();
  const e2draft = await createEstimate(D_IDS.tenant, { jobId: D_IDS.job, name: "Other-draft" });
  await addOption(D_IDS.tenant, e2draft.id, {});
  await assertCrossUrlBlocked(e2draft.id);
  void sql;
});

test("MF2 P11: foreign-tenant part id is 404 on addLine and setLineParts", async function () {
  const sql = await fresh();
  await seedOtherTenant(sql);
  const foreignPart = "99999999-aaaa-aaaa-aaaa-aaaaaaaaaaa1";
  await sql(
    "INSERT INTO public.service_parts (id, tenant_id, sku, name, cost, price, labor_hours) VALUES ($1::uuid,$2::uuid,$3,$4,$5,$6,$7)",
    [foreignPart, D_IDS.otherTenant, "SECRET", "Other tenant secret part", 1, 999, 1]
  );
  const add = await catchErr(
    addLine(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair, { kind: "part", partId: foreignPart, qty: 1 })
  );
  assert.equal((add as { status: number }).status, 404);
  const set = await catchErr(setLineParts(D_IDS.tenant, D_IDS.estimate, D_IDS.lineRepairAsm, { [foreignPart]: 1 }));
  assert.equal((set as { status: number }).status, 404);
});

test("MF3 P8a: sign || decline → one ok, one 409, single terminal status", async function () {
  await fresh();
  const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt = optionSnap(presented, D_IDS.optionRepair);
  const r = await Promise.all([
    catchErr(
      signEstimate(D_IDS.tenant, D_IDS.estimate, {
        optionId: D_IDS.optionRepair,
        signedBy: "Rosa",
        agreed: true,
        expectedTotal: opt.totals.total,
        snappedAt: opt.snappedAt,
      })
    ),
    catchErr(declineEstimate(D_IDS.tenant, D_IDS.estimate)),
  ]);
  const oks = r.filter(function (x) {
    return x === "ok";
  }).length;
  const losers = r.filter(function (x) {
    return x !== "ok";
  });
  assert.equal(oks, 1);
  assert.equal(losers.length, 1);
  assert.ok((losers[0] as { status: number }).status === 409 || (losers[0] as { status: number }).status === 400);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.ok(est.status === "sold" || est.status === "declined");
  if (est.status === "sold") assert.equal(est.declinedAt, null);
  if (est.status === "declined") assert.equal(est.soldOptionId, null);
});

test("MF3 P8b: sign A || sign B → one signer, 409 on the loser", async function () {
  await fresh();
  const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const repair = optionSnap(presented, D_IDS.optionRepair);
  const replace = optionSnap(presented, D_IDS.optionReplace);
  const r = await Promise.all([
    catchErr(
      signEstimate(D_IDS.tenant, D_IDS.estimate, {
        optionId: D_IDS.optionRepair,
        signedBy: "Rosa",
        agreed: true,
        expectedTotal: repair.totals.total,
        snappedAt: repair.snappedAt,
      })
    ),
    catchErr(
      signEstimate(D_IDS.tenant, D_IDS.estimate, {
        optionId: D_IDS.optionReplace,
        signedBy: "Bob",
        agreed: true,
        expectedTotal: replace.totals.total,
        snappedAt: replace.snappedAt,
      })
    ),
  ]);
  const oks = r.filter(function (x) {
    return x === "ok";
  }).length;
  assert.equal(oks, 1);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(est.status, "sold");
  assert.ok(est.signedBy === "Rosa" || est.signedBy === "Bob");
  assert.notEqual(est.signedBy === "Rosa" && est.soldOptionId === D_IDS.optionReplace, true);
});

test("MF3: stale expectedTotal is 409; sign from draft is 409; declined cannot sign", async function () {
  await fresh();
  const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt = optionSnap(presented, D_IDS.optionRepair);
  const stale = await catchErr(
    signEstimate(D_IDS.tenant, D_IDS.estimate, {
      optionId: D_IDS.optionRepair,
      signedBy: "Rosa",
      agreed: true,
      expectedTotal: money(opt.totals.total + 50),
      snappedAt: opt.snappedAt,
    })
  );
  assert.equal((stale as { status: number }).status, 409);
  const sql = await fresh();
  const fromDraft = await catchErr(
    signEstimate(D_IDS.tenant, D_IDS.estimate, {
      optionId: D_IDS.optionRepair,
      signedBy: "Rosa",
      agreed: true,
      expectedTotal: 1323.55,
      snappedAt: "2026-01-01T00:00:00.000Z",
    })
  );
  assert.equal((fromDraft as { status: number }).status, 409);
  const presented2 = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt2 = optionSnap(presented2, D_IDS.optionRepair);
  await declineEstimate(D_IDS.tenant, D_IDS.estimate);
  const afterDecline = await catchErr(
    signEstimate(D_IDS.tenant, D_IDS.estimate, {
      optionId: D_IDS.optionRepair,
      signedBy: "Rosa",
      agreed: true,
      expectedTotal: opt2.totals.total,
      snappedAt: opt2.snappedAt,
    })
  );
  assert.equal((afterDecline as { status: number }).status, 400);
  const presentAfter = await catchErr(presentEstimate(D_IDS.tenant, D_IDS.estimate));
  assert.equal((presentAfter as { status: number }).status, 400);
  void sql;
});

test("MF3 P9: present || sign on a presented estimate does not revert sold", async function () {
  await fresh();
  const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt = optionSnap(presented, D_IDS.optionRepair);
  const shown = money(opt.totals.total);
  const r = await Promise.all([
    catchErr(presentEstimate(D_IDS.tenant, D_IDS.estimate)),
    catchErr(
      signEstimate(D_IDS.tenant, D_IDS.estimate, {
        optionId: D_IDS.optionRepair,
        signedBy: "Rosa",
        agreed: true,
        expectedTotal: opt.totals.total,
        snappedAt: opt.snappedAt,
      })
    ),
  ]);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.ok(est.status === "sold" || est.status === "presented");
  assert.equal(money(optionSnap(est, D_IDS.optionRepair).totals.total), shown);
  assert.ok(r.some(function (x) {
    return x === "ok";
  }));
});

test("MF3: repeat sign of the same option and signer is 200", async function () {
  await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const presented = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt = optionSnap(presented, D_IDS.optionRepair);
  const again = await signEstimate(D_IDS.tenant, D_IDS.estimate, {
    optionId: D_IDS.optionRepair,
    signedBy: "Rosa Alvarez",
    agreed: true,
    expectedTotal: opt.totals.total,
    snappedAt: opt.snappedAt,
  });
  assert.equal(again.status, "sold");
  assert.equal(again.signedBy, "Rosa Alvarez");
});

test("MF4 P10: invoice header equals snap_total after tax-rate change", async function () {
  const sql = await fresh();
  const signed = await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const snap = money(optionSnap(signed, D_IDS.optionRepair).totals.total);
  const snapTax = money(optionSnap(signed, D_IDS.optionRepair).totals.tax);
  await sql("UPDATE public.service_settings SET tax_rate = 0.0875 WHERE tenant_id=$1::uuid", [D_IDS.tenant]);
  const inv = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  assert.equal(money(inv.total), snap);
  assert.equal(money(inv.total), 1323.55);
  assert.equal(money(inv.tax), snapTax);
  assert.equal(money(inv.taxable * inv.taxRate), money(inv.tax));
  assert.equal(inv.taxRate, 0.07);
});

test("N5: 8.75% snap stores tax_rate 0.0875, not a rounded 9%", async function () {
  const sql = await fresh();
  await sql("UPDATE public.service_settings SET tax_rate = 0.0875 WHERE tenant_id=$1::uuid", [D_IDS.tenant]);
  const signed = await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  await sql("UPDATE public.service_settings SET tax_rate = 0.07 WHERE tenant_id=$1::uuid", [D_IDS.tenant]);
  const inv = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  assert.equal(inv.taxRate, 0.0875);
  assert.equal(money(inv.tax), money(optionSnap(signed, D_IDS.optionRepair).totals.tax));
  assert.equal(money(inv.taxable * inv.taxRate), money(inv.tax));
});

test("MF5 P7: concurrent createInvoice yields one invoice row", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const r = await Promise.all([
    catchErr(createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })),
    catchErr(createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })),
  ]);
  assert.ok(
    r.filter(function (x) {
      return x === "ok";
    }).length >= 1
  );
  const rows = await sql("SELECT id, number, total FROM public.service_invoices WHERE estimate_id=$1::uuid", [
    D_IDS.estimate,
  ]);
  assert.equal(rows.length, 1);
  const a = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  const b = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  assert.equal(a.invoice.id, b.invoice.id);
  assert.equal(a.existing, true);
  assert.equal(b.existing, true);
});

test("MF6 P5: concurrent payments — one 409, ledger equals paid_total", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const inv = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  const r = await Promise.all([
    catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 1000, method: "cash" })),
    catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 1000, method: "check" })),
  ]);
  const oks = r.filter(function (x) {
    return x === "ok";
  }).length;
  const conflicts = r.filter(function (x) {
    return x !== "ok" && ((x as { status: number }).status === 409 || (x as { status: number }).status === 400);
  }).length;
  assert.equal(oks, 1);
  assert.equal(conflicts, 1);
  const h = (await sql("SELECT total, paid_total, status FROM public.service_invoices WHERE id=$1::uuid", [inv.id]))[0];
  const s = (await sql("SELECT coalesce(sum(amount),0) s, count(*) n FROM public.service_payments WHERE invoice_id=$1::uuid", [
    inv.id,
  ]))[0];
  assert.equal(Number(s.n), 1);
  assert.equal(money(Number(h.paid_total)), money(Number(s.s)));
  assert.ok(money(Number(h.paid_total)) <= money(Number(h.total)));
});

test("MF6 P6 D4: refunds and odd amounts are 400", async function () {
  await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const inv = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  const refund = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: -5000, method: "cash" }));
  assert.equal((refund as { status: number }).status, 400);
  const tiny = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 0.004, method: "cash" }));
  assert.equal((tiny as { status: number }).status, 400);
  const split = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 10.005, method: "cash" }));
  assert.equal((split as { status: number }).status, 400);
  const huge = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 1e13, method: "cash" }));
  assert.equal((huge as { status: number }).status, 400);
  const zero = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 0, method: "cash" }));
  assert.equal((zero as { status: number }).status, 400);
  const nan = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: Number.NaN, method: "cash" }));
  assert.equal((nan as { status: number }).status, 400);
  const method = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 10, method: "bitcoin" }));
  assert.equal((method as { status: number }).status, 400);
});

test("MF6: void invoice payment is 400 Invoice not found", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const inv = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  await sql("UPDATE public.service_invoices SET status='void', voided_at=now() WHERE id=$1::uuid", [inv.id]);
  const pay = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 10, method: "cash" }));
  assert.equal((pay as { status: number }).status, 400);
  assert.equal((pay as { message: string }).message, "Invoice not found");
});

test("MF7 P12: invoicing writes status:invoiced event; canceled is not updated", async function () {
  const sql = await fresh();
  await sql("UPDATE public.service_jobs SET status='scheduled' WHERE id=$1::uuid", [D_IDS.job]);
  await sql(
    "INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status)\n VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6, $7, $8)",
    ["aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1", D_IDS.tenant, 1043, D_IDS.customer, D_IDS.location, "Repair", "extra", "scheduled"]
  );
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  const job = (await sql("SELECT status FROM public.service_jobs WHERE id=$1::uuid", [D_IDS.job]))[0];
  assert.equal(job.status, "invoiced");
  const events = await sql(
    "SELECT event, from_value, to_value FROM public.service_job_events WHERE job_id=$1::uuid",
    [D_IDS.job]
  );
  assert.equal(events.length, 1);
  assert.equal(events[0].event, "status:invoiced");
  assert.equal(events[0].from_value, "scheduled");
  assert.equal(events[0].to_value, "invoiced");
  const extra = (
    await sql("SELECT status FROM public.service_jobs WHERE id=$1::uuid", ["aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1"])
  )[0];
  assert.equal(extra.status, "scheduled");

  const sql2 = await fresh();
  await sql2("UPDATE public.service_jobs SET status='canceled' WHERE id=$1::uuid", [D_IDS.job]);
  await sql2(
    "INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status)\n VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6, $7, $8)",
    ["aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1", D_IDS.tenant, 1043, D_IDS.customer, D_IDS.location, "Repair", "extra", "scheduled"]
  );
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  const canceled = (await sql2("SELECT status FROM public.service_jobs WHERE id=$1::uuid", [D_IDS.job]))[0];
  assert.equal(canceled.status, "canceled");
  const ev2 = await sql2("SELECT count(*) n FROM public.service_job_events WHERE job_id=$1::uuid", [D_IDS.job]);
  assert.equal(Number(ev2[0].n), 0);
  const extraCanceled = (
    await sql2("SELECT status FROM public.service_jobs WHERE id=$1::uuid", ["aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeee1"])
  )[0];
  assert.equal(extraCanceled.status, "scheduled");
});

test("MF8: invoice from draft is 400; last option and qty guards", async function () {
  await fresh();
  const notSold = await catchErr(createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate }));
  assert.equal((notSold as { status: number }).status, 400);
  const qty = await catchErr(
    addLine(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair, { kind: "service", serviceId: D_IDS.svcPermit, qty: 0 })
  );
  assert.equal((qty as { status: number }).status, 400);
  await deleteOption(D_IDS.tenant, D_IDS.estimate, D_IDS.optionMajor);
  await deleteOption(D_IDS.tenant, D_IDS.estimate, D_IDS.optionReplace);
  const last = await catchErr(deleteOption(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair));
  assert.equal((last as { status: number }).status, 400);
});

test("MF8: option must belong to the estimate being signed", async function () {
  await fresh();
  const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt = optionSnap(presented, D_IDS.optionRepair);
  const missing = await catchErr(
    signEstimate(D_IDS.tenant, D_IDS.estimate, {
      optionId: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
      signedBy: "Rosa",
      agreed: true,
      expectedTotal: opt.totals.total,
      snappedAt: opt.snappedAt,
    })
  );
  assert.ok((missing as { status: number }).status === 404 || (missing as { status: number }).status === 409);
  const e2 = await createEstimate(D_IDS.tenant, { jobId: D_IDS.job, name: "Other" });
  const other = await presentEstimate(D_IDS.tenant, e2.id);
  const otherOpt = other.options[0];
  const stolen = await catchErr(
    signEstimate(D_IDS.tenant, D_IDS.estimate, {
      optionId: otherOpt.id,
      signedBy: "Rosa",
      agreed: true,
      expectedTotal: otherOpt.totals.total,
      snappedAt: otherOpt.snappedAt,
    })
  );
  assert.ok((stolen as { status: number }).status === 404 || (stolen as { status: number }).status === 409);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(est.status, "presented");
});

test("MF3: second signer on an already-sold estimate is 409", async function () {
  await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const sold = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt = optionSnap(sold, D_IDS.optionRepair);
  const bob = await catchErr(
    signEstimate(D_IDS.tenant, D_IDS.estimate, {
      optionId: D_IDS.optionReplace,
      signedBy: "Bob",
      agreed: true,
      expectedTotal: opt.totals.total,
      snappedAt: opt.snappedAt,
    })
  );
  assert.equal((bob as { status: number }).status, 409);
  const again = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(again.signedBy, "Rosa Alvarez");
  assert.equal(again.soldOptionId, D_IDS.optionRepair);
});

test("MF8: getEstimate, getInvoice, listInvoices, sign, payment are tenant-scoped", async function () {
  const sql = await fresh();
  await seedOtherTenant(sql);
  const O = D_IDS.otherTenant;
  const crossEst = await catchErr(getEstimate(O, D_IDS.estimate));
  assert.equal((crossEst as { status: number }).status, 404);
  const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt = optionSnap(presented, D_IDS.optionRepair);
  const crossSign = await catchErr(
    signEstimate(O, D_IDS.estimate, {
      optionId: D_IDS.optionRepair,
      signedBy: "x",
      agreed: true,
      expectedTotal: opt.totals.total,
      snappedAt: opt.snappedAt,
    })
  );
  assert.equal((crossSign as { status: number }).status, 404);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const inv = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  const crossInv = await catchErr(getInvoice(O, inv.id));
  assert.equal((crossInv as { status: number }).status, 404);
  const listed = await listInvoices(O);
  assert.equal(listed.length, 0);
  const ownList = await listInvoices(D_IDS.tenant);
  assert.equal(ownList.length, 1);
  const crossPay = await catchErr(recordPayment(O, { invoiceId: inv.id, amount: 1, method: "cash" }));
  assert.equal((crossPay as { status: number }).status, 404);
  const pays = await sql("SELECT count(*) n FROM public.service_payments WHERE invoice_id = $1::uuid", [inv.id]);
  assert.equal(Number(pays[0].n), 0);
  const sql2 = await fresh();
  await seedOtherTenant(sql2);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const crossCreate = await catchErr(createInvoiceFromSoldEstimate(O, { estimateId: D_IDS.estimate }));
  assert.equal((crossCreate as { status: number }).status, 404);
});

test("MF8 M26: snapped line display stays locked after catalog bump", async function () {
  const sql = await fresh();
  const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const before = optionSnap(presented, D_IDS.optionRepair);
  const asm = before.lines.find(function (l) {
    return l.kind === "assembly";
  });
  assert.ok(asm);
  const linePrice = money(asm!.price.price);
  const totalBefore = money(before.totals.total);
  await sql("UPDATE public.service_parts SET price = price + 1000 WHERE tenant_id = $1::uuid", [D_IDS.tenant]);
  const after = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  const repair = optionSnap(after, D_IDS.optionRepair);
  const asmAfter = repair.lines.find(function (l) {
    return l.kind === "assembly";
  });
  assert.ok(asmAfter);
  assert.equal(money(asmAfter!.price.price), linePrice);
  assert.equal(money(repair.totals.total), totalBefore);
  assert.equal(asmAfter!.locked, true);
  assert.ok(asmAfter!.snapPrice != null);
});

test("non-uuid ids are 404, not 500", async function () {
  await fresh();
  const est = await catchErr(getEstimate(D_IDS.tenant, "not-a-uuid"));
  assert.equal((est as { status: number }).status, 404);
  const inv = await catchErr(getInvoice(D_IDS.tenant, "x"));
  assert.equal((inv as { status: number }).status, 404);
});

test("M1: invoice CAS binds updated_at::text including microseconds", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  await sql("UPDATE public.service_estimates SET updated_at = TIMESTAMPTZ '2026-06-15 18:22:33.123456+00' WHERE id = $1::uuid", [
    D_IDS.estimate,
  ]);
  const shown = await sql("SELECT updated_at::text AS t FROM public.service_estimates WHERE id = $1::uuid", [D_IDS.estimate]);
  assert.match(String(shown[0].t), /123456/);
  const inv = (await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate })).invoice;
  assert.equal(inv.pendingSync, true);
  const rows = await sql("SELECT count(*) n, min(external_ref::text) r FROM public.service_invoices WHERE estimate_id = $1::uuid", [
    D_IDS.estimate,
  ]);
  assert.equal(Number(rows[0].n), 1);
  assert.equal(rows[0].r, null);
});

test("M2: child-row edit bumps parent updated_at; stale present CAS matches 0 rows", async function () {
  const sql = await fresh();
  const before = await sql("SELECT updated_at::text AS t FROM public.service_estimates WHERE id = $1::uuid", [D_IDS.estimate]);
  await updateLine(D_IDS.tenant, D_IDS.estimate, D_IDS.lineDiag, { qty: 2 });
  const after = await sql("SELECT updated_at::text AS t FROM public.service_estimates WHERE id = $1::uuid", [D_IDS.estimate]);
  assert.notEqual(String(after[0].t), String(before[0].t));
  const stale = await sql(
    "UPDATE public.service_estimates est SET status = 'presented'\n WHERE est.id = $1::uuid AND est.status = 'draft' AND est.updated_at = $2::timestamptz\n RETURNING est.id",
    [D_IDS.estimate, String(before[0].t)]
  );
  assert.equal(stale.length, 0);
  const still = await sql("SELECT status FROM public.service_estimates WHERE id = $1::uuid", [D_IDS.estimate]);
  assert.equal(still[0].status, "draft");
  const raced = await Promise.all([
    catchErr(presentEstimate(D_IDS.tenant, D_IDS.estimate)),
    catchErr(updateLine(D_IDS.tenant, D_IDS.estimate, D_IDS.lineDiag, { qty: 3 })),
  ]);
  const statuses = raced.map(function (x) {
    return x === "ok" ? "ok" : (x as { status: number }).status;
  });
  assert.ok(statuses.indexOf("ok") >= 0);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.ok(est.status === "presented" || est.status === "draft");
});

test("M3: rounded line snaps foot to the option header for fractional qty", async function () {
  await fresh();
  await addLine(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair, {
    kind: "part",
    partId: D_IDS.partCap,
    qty: 1.7,
  });
  await addLine(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair, {
    kind: "service",
    serviceId: D_IDS.svcPermit,
    qty: 2.3,
  });
  const qtys = [0.5, 1.25, 2.75, 3.33];
  for (let i = 0; i < qtys.length; i++) {
    await updateLine(D_IDS.tenant, D_IDS.estimate, D_IDS.lineDiag, { qty: qtys[i] });
    const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
    const opt = optionSnap(presented, D_IDS.optionRepair);
    let sum = 0;
    for (let L = 0; L < opt.lines.length; L++) sum += money(opt.lines[L].snapPrice == null ? opt.lines[L].price.price : Number(opt.lines[L].snapPrice));
    assert.equal(money(sum), money(opt.totals.subtotal), "qty " + qtys[i]);
    const revised = await reviseEstimate(D_IDS.tenant, D_IDS.estimate);
    assert.equal(revised.status, "draft");
  }
});

test("M6 sign-from-draft with leftover snaps is 409 (assertion, not SQL)", async function () {
  const sql = await fresh();
  await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  await sql("UPDATE public.service_estimates SET status = 'draft' WHERE id = $1::uuid", [D_IDS.estimate]);
  const optRows = await sql("SELECT snap_total, snapped_at::text AS snapped_at FROM public.service_estimate_options WHERE id = $1::uuid", [
    D_IDS.optionRepair,
  ]);
  assert.ok(optRows[0].snap_total != null);
  const fromDraft = await catchErr(
    signEstimate(D_IDS.tenant, D_IDS.estimate, {
      optionId: D_IDS.optionRepair,
      signedBy: "Rosa",
      agreed: true,
      expectedTotal: Number(optRows[0].snap_total),
      snappedAt: String(optRows[0].snapped_at),
    })
  );
  assert.equal((fromDraft as { status: number }).status, 409);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(est.status, "draft");
});

test("N1: quick-add on a presented job is 409, not a silent new draft", async function () {
  await fresh();
  await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const q = await catchErr(
    quickAddEstimate(D_IDS.tenant, { jobId: D_IDS.job, installedEquipmentId: D_IDS.equipE1, mode: "repair" })
  );
  assert.equal((q as { status: number }).status, 409);
  const list = await sqlishCount();
  assert.equal(list, 1);
});

async function sqlishCount(): Promise<number> {
  const { getSql } = await import("./dSql");
  const rows = await getSql()("SELECT count(*) n FROM public.service_estimates WHERE job_id = $1::uuid AND deleted_at IS NULL", [
    D_IDS.job,
  ]);
  return Number(rows[0].n);
}

test("M7: setLineParts qty change on a 4-part line does not 500", async function () {
  await fresh();
  const before = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  const line = before.options
    .find(function (o) {
      return o.id === D_IDS.optionRepair;
    })
    ?.lines.find(function (l) {
      return l.id === D_IDS.lineRepairAsm;
    });
  assert.ok(line);
  assert.equal(Object.keys(line!.parts).length, 4);
  assert.equal(line!.parts[D_IDS.partCap], 1);
  const next = Object.assign({}, line!.parts, { [D_IDS.partCap]: 2 });
  const after = await setLineParts(D_IDS.tenant, D_IDS.estimate, D_IDS.lineRepairAsm, next);
  const updated = after.options
    .find(function (o) {
      return o.id === D_IDS.optionRepair;
    })
    ?.lines.find(function (l) {
      return l.id === D_IDS.lineRepairAsm;
    });
  assert.ok(updated);
  assert.equal(updated!.parts[D_IDS.partCap], 2);
  assert.equal(updated!.parts[D_IDS.partCon], 1);
  assert.equal(updated!.parts[D_IDS.partCfm], 1);
  assert.equal(updated!.parts[D_IDS.partR410], 2);
  assert.equal(Object.keys(updated!.parts).length, 4);
});

test("setLineParts lowercases and dedupes the same part UUID", async function () {
  await fresh();
  const mixed: Record<string, number> = {
    [D_IDS.partCap]: 1,
    [D_IDS.partCap.toUpperCase()]: 2,
    [D_IDS.partCon]: 1,
    [D_IDS.partCfm]: 1,
    [D_IDS.partR410]: 2,
  };
  const after = await setLineParts(D_IDS.tenant, D_IDS.estimate, D_IDS.lineRepairAsm, mixed);
  const updated = after.options
    .find(function (o) {
      return o.id === D_IDS.optionRepair;
    })
    ?.lines.find(function (l) {
      return l.id === D_IDS.lineRepairAsm;
    });
  assert.ok(updated);
  assert.equal(updated!.parts[D_IDS.partCap], 2);
  assert.equal(updated!.parts[D_IDS.partCap.toUpperCase()], undefined);
  assert.equal(updated!.parts[D_IDS.partCon], 1);
  assert.equal(updated!.parts[D_IDS.partCfm], 1);
  assert.equal(updated!.parts[D_IDS.partR410], 2);
  assert.equal(Object.keys(updated!.parts).length, 4);
});

test("S15/S16: second invoice create is idempotent (one row, same id)", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const a = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  const b = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  assert.equal(a.invoice.id, b.invoice.id);
  assert.equal(a.existing, false);
  assert.equal(b.existing, true);
  const rows = await sql("SELECT count(*) n FROM public.service_invoices WHERE estimate_id = $1::uuid", [D_IDS.estimate]);
  assert.equal(Number(rows[0].n), 1);
});

test("M2: presentEstimate 409 when a child write bumps updated_at during snapshot", async function () {
  const sql = await fresh();
  setPresentRaceHookForTests(async function () {
    await updateLine(D_IDS.tenant, D_IDS.estimate, D_IDS.lineDiag, { qty: 4 });
  });
  const raced = await catchErr(presentEstimate(D_IDS.tenant, D_IDS.estimate));
  assert.equal((raced as { status: number }).status, 409);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(est.status, "draft");
  const diag = est.options
    .find(function (o) {
      return o.id === D_IDS.optionRepair;
    })
    ?.lines.find(function (l) {
      return l.id === D_IDS.lineDiag;
    });
  assert.equal(diag && diag.qty, 4);
  const ts = await sql("SELECT status FROM public.service_estimates WHERE id = $1::uuid", [D_IDS.estimate]);
  assert.equal(ts[0].status, "draft");
});

test("S4: stale snappedAt is 409", async function () {
  await fresh();
  const presented = await presentEstimate(D_IDS.tenant, D_IDS.estimate);
  const opt = optionSnap(presented, D_IDS.optionRepair);
  const stale = await catchErr(
    signEstimate(D_IDS.tenant, D_IDS.estimate, {
      optionId: D_IDS.optionRepair,
      signedBy: "Rosa",
      agreed: true,
      expectedTotal: opt.totals.total,
      snappedAt: "2000-01-01T00:00:00.000Z",
    })
  );
  assert.equal((stale as { status: number }).status, 409);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(est.status, "presented");
});

test("S2: revise sold is 400; revise draft is 409", async function () {
  await fresh();
  const draft = await catchErr(reviseEstimate(D_IDS.tenant, D_IDS.estimate));
  assert.equal((draft as { status: number }).status, 409);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const sold = await catchErr(reviseEstimate(D_IDS.tenant, D_IDS.estimate));
  assert.equal((sold as { status: number }).status, 400);
  const est = await getEstimate(D_IDS.tenant, D_IDS.estimate);
  assert.equal(est.status, "sold");
});

test("N4 D2: canceled jobs can be invoiced today; job stays canceled", async function () {
  const sql = await fresh();
  await sql("UPDATE public.service_jobs SET status='canceled' WHERE id=$1::uuid", [D_IDS.job]);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  assert.equal(created.existing, false);
  assert.ok(created.invoice.id);
  const job = (await sql("SELECT status FROM public.service_jobs WHERE id=$1::uuid", [D_IDS.job]))[0];
  assert.equal(job.status, "canceled");
  const ev = await sql("SELECT count(*) n FROM public.service_job_events WHERE job_id=$1::uuid", [D_IDS.job]);
  assert.equal(Number(ev[0].n), 0);
});

// N7 PGlite hook is not lock-wait proof. ServiceSql has no transactions and the
// invoice-create CTE is one statement, so nothing can await inside the job UPDATE.
// PGlite is one backend: a second session cannot hold the row lock while this
// CTE runs. setInvoiceCreateRaceHookForTests fires after the existing-invoice
// check and before the write SQL, so these tests prove the joblock status
// predicate (closed-fail / invoiceable CASE), not concurrent lock acquisition.
test("N7: concurrent unassigned job status 409s with no invoice", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  setInvoiceCreateRaceHookForTests(async function () {
    await sql("UPDATE public.service_jobs SET status='unassigned' WHERE id=$1::uuid", [D_IDS.job]);
  });
  const raced = await catchErr(createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate }));
  assert.equal((raced as { status: number }).status, 409);
  assert.match((raced as { message: string }).message, /Job cannot be invoiced/);
  const rows = await sql("SELECT count(*) n FROM public.service_invoices WHERE estimate_id=$1::uuid", [D_IDS.estimate]);
  assert.equal(Number(rows[0].n), 0);
  const job = (await sql("SELECT status FROM public.service_jobs WHERE id=$1::uuid", [D_IDS.job]))[0];
  assert.equal(job.status, "unassigned");
});

test("N7: parent-lock still invoices when the job moves to another invoiceable status", async function () {
  const sql = await fresh();
  await sql("UPDATE public.service_jobs SET status='scheduled' WHERE id=$1::uuid", [D_IDS.job]);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  setInvoiceCreateRaceHookForTests(async function () {
    await sql("UPDATE public.service_jobs SET status='working' WHERE id=$1::uuid", [D_IDS.job]);
  });
  const created = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  assert.equal(created.existing, false);
  const job = (await sql("SELECT status FROM public.service_jobs WHERE id=$1::uuid", [D_IDS.job]))[0];
  assert.equal(job.status, "invoiced");
});

test("S29: invoice create CAS 409 when updated_at moves after the header read", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  setInvoiceCreateRaceHookForTests(async function () {
    await sql("UPDATE public.service_estimates SET updated_at = clock_timestamp() WHERE id = $1::uuid", [D_IDS.estimate]);
  });
  const raced = await catchErr(createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate }));
  assert.equal((raced as { status: number }).status, 409);
  const rows = await sql("SELECT count(*) n FROM public.service_invoices WHERE estimate_id = $1::uuid", [D_IDS.estimate]);
  assert.equal(Number(rows[0].n), 0);
});

test("quickAdd: missing, cross-tenant, and cross-job equipment ids are the same 404", async function () {
  const sql = await fresh();
  await seedOtherTenant(sql);
  const missingId = "99999999-ffff-4fff-8fff-ffffffffffff";
  const otherEquip = "55555555-bbbb-4bbb-8bbb-bbbbbbbbbb02";
  const loc2 = "55555555-dddd-4ddd-8ddd-dddddddddd02";
  const equip2 = "55555555-aaaa-4aaa-8aaa-aaaaaaaaaa02";
  await sql(
    "INSERT INTO public.service_installed_equipment (id, tenant_id, location_id, model_id, description) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5)",
    [otherEquip, D_IDS.otherTenant, D_IDS.location, D_IDS.modelAc, "Other tenant unit"]
  );
  await sql(
    "INSERT INTO public.service_locations (id, tenant_id, customer_id, label, address) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)",
    [loc2, D_IDS.tenant, D_IDS.customer, "Shop", "1 Other St"]
  );
  await sql(
    "INSERT INTO public.service_installed_equipment (id, tenant_id, location_id, model_id, description) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5)",
    [equip2, D_IDS.tenant, loc2, D_IDS.modelAc, "Other job unit"]
  );
  const missing = await catchErr(
    quickAddEstimate(D_IDS.tenant, { jobId: D_IDS.job, installedEquipmentId: missingId, mode: "repair" })
  );
  const crossTenant = await catchErr(
    quickAddEstimate(D_IDS.tenant, { jobId: D_IDS.job, installedEquipmentId: otherEquip, mode: "repair" })
  );
  const crossJob = await catchErr(
    quickAddEstimate(D_IDS.tenant, { jobId: D_IDS.job, installedEquipmentId: equip2, mode: "repair" })
  );
  assert.equal((missing as { status: number }).status, 404);
  assert.equal((crossTenant as { status: number }).status, 404);
  assert.equal((crossJob as { status: number }).status, 404);
  assert.equal((missing as { message: string }).message, "Installed equipment not found");
  assert.equal((crossTenant as { message: string }).message, (missing as { message: string }).message);
  assert.equal((crossJob as { message: string }).message, (missing as { message: string }).message);
});

test("same tech id with the job in another tenant is 404", async function () {
  const sql = await fresh();
  await seedOtherTenant(sql);
  const techA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa01";
  const otherJob = "66666666-eeee-4eee-8eee-eeeeeeeeee01";
  const strayEst = "77777777-ffff-4fff-8fff-ffffffffffff";
  const otherCust = "66666666-cccc-4ccc-8ccc-cccccccccc01";
  const otherLoc = "66666666-dddd-4ddd-8ddd-dddddddddd01";
  await sql(
    "INSERT INTO public.service_technicians (id, tenant_id, name, user_id, service_role, active) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, 'technician', true)",
    [techA, D_IDS.tenant, "Tech A", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb01"]
  );
  await sql(
    "INSERT INTO public.service_customers (id, tenant_id, number, name) VALUES ($1::uuid, $2::uuid, $3, $4)",
    [otherCust, D_IDS.otherTenant, 1, "Other"]
  );
  await sql(
    "INSERT INTO public.service_locations (id, tenant_id, customer_id, label, address) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, $5)",
    [otherLoc, D_IDS.otherTenant, otherCust, "Home", "2 Other St"]
  );
  await sql(
    "INSERT INTO public.service_jobs (id, tenant_id, number, customer_id, location_id, job_type, summary, status, technician_id) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5::uuid, $6, $7, $8, $9::uuid)",
    [otherJob, D_IDS.otherTenant, 9, otherCust, otherLoc, "Repair", "Other job", "scheduled", techA]
  );
  await sql(
    "INSERT INTO public.service_estimates (id, tenant_id, number, job_id, name, status) VALUES ($1::uuid, $2::uuid, $3, $4::uuid, $5, $6)",
    [strayEst, D_IDS.tenant, 3999, otherJob, "Stray", "draft"]
  );
  const renamed = await catchErr(renameEstimate(D_IDS.tenant, strayEst, "Nope", techA));
  assert.equal((renamed as { status: number }).status, 404);
  const still = await sql("SELECT name FROM public.service_estimates WHERE id = $1::uuid", [strayEst]);
  assert.equal(String(still[0].name), "Stray");
});
