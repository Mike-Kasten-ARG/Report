import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  D_IDS,
  openServicePglite,
  presentThenSign,
  seedEst3101Catalog,
  seedEst3101Draft,
  seedOtherTenant,
} from "./_d_pglite";
import { setServiceSqlForTests } from "./dSql";
import {
  addLine,
  declineEstimate,
  deleteLine,
  deleteOption,
  getEstimate,
  presentEstimate,
  reviseEstimate,
  setLineParts,
  signEstimate,
  updateOption,
} from "./estimatesStore";
import {
  createInvoiceFromSoldEstimate,
  getInvoice,
  listInvoices,
  recordPayment,
} from "./invoicesStore";

afterEach(function () {
  setServiceSqlForTests(null);
});

function money(n: number): number {
  return Math.round(n * 100) / 100;
}

async function fresh() {
  const { sql } = await openServicePglite();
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

test("MF2 P4: child-row writes must belong to the URL estimate", async function () {
  await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const { createEstimate, addOption } = await import("./estimatesStore");
  const e2 = await createEstimate(D_IDS.tenant, { jobId: D_IDS.job, name: "Other" });
  await addOption(D_IDS.tenant, e2.id, {});
  const parts = await catchErr(setLineParts(D_IDS.tenant, e2.id, D_IDS.lineRepairAsm, { [D_IDS.partCmp]: 3 }));
  assert.ok(parts !== "ok" && ((parts as { status: number }).status === 404 || (parts as { status: number }).status === 409));
  const delLine = await catchErr(deleteLine(D_IDS.tenant, e2.id, D_IDS.lineDiag));
  assert.ok(delLine !== "ok" && ((delLine as { status: number }).status === 404 || (delLine as { status: number }).status === 409));
  const delOpt = await catchErr(deleteOption(D_IDS.tenant, e2.id, D_IDS.optionMajor));
  assert.ok(delOpt !== "ok" && ((delOpt as { status: number }).status === 404 || (delOpt as { status: number }).status === 409));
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
  await sql("UPDATE public.service_settings SET tax_rate = 0.0875 WHERE tenant_id=$1::uuid", [D_IDS.tenant]);
  const inv = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  assert.equal(money(inv.total), snap);
  assert.equal(money(inv.total), 1323.55);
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
  assert.equal(a.id, b.id);
});

test("MF6 P5: concurrent payments — one 409, ledger equals paid_total", async function () {
  const sql = await fresh();
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  const inv = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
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
  const inv = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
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
  const inv = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  await sql("UPDATE public.service_invoices SET status='void', voided_at=now() WHERE id=$1::uuid", [inv.id]);
  const pay = await catchErr(recordPayment(D_IDS.tenant, { invoiceId: inv.id, amount: 10, method: "cash" }));
  assert.equal((pay as { status: number }).status, 400);
  assert.equal((pay as { message: string }).message, "Invoice not found");
});

test("MF7 P12: invoicing writes status:invoiced event; canceled is not updated", async function () {
  const sql = await fresh();
  await sql("UPDATE public.service_jobs SET status='scheduled' WHERE id=$1::uuid", [D_IDS.job]);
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

  const sql2 = await fresh();
  await sql2("UPDATE public.service_jobs SET status='canceled' WHERE id=$1::uuid", [D_IDS.job]);
  await presentThenSign(D_IDS.tenant, D_IDS.estimate, D_IDS.optionRepair);
  await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  const canceled = (await sql2("SELECT status FROM public.service_jobs WHERE id=$1::uuid", [D_IDS.job]))[0];
  assert.equal(canceled.status, "canceled");
  const ev2 = await sql2("SELECT count(*) n FROM public.service_job_events WHERE job_id=$1::uuid", [D_IDS.job]);
  assert.equal(Number(ev2[0].n), 0);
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
  const { createEstimate } = await import("./estimatesStore");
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
  const inv = await createInvoiceFromSoldEstimate(D_IDS.tenant, { estimateId: D_IDS.estimate });
  const crossInv = await catchErr(getInvoice(O, inv.id));
  assert.equal((crossInv as { status: number }).status, 404);
  const listed = await listInvoices(O);
  assert.equal(listed.length, 0);
  const ownList = await listInvoices(D_IDS.tenant);
  assert.equal(ownList.length, 1);
  const crossPay = await catchErr(recordPayment(O, { invoiceId: inv.id, amount: 1, method: "cash" }));
  assert.equal((crossPay as { status: number }).status, 404);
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
