/**
 * Ask-tool payload shaping: MTD/YTD windows and GP% from sums.
 */

export function gpPctFromSums(gp: unknown, sales: unknown): number | null {
  const salesN = Number(sales);
  const gpN = Number(gp);
  if (!(salesN > 0) || !Number.isFinite(gpN)) return null;
  return Math.round((gpN / salesN) * 1000) / 10;
}

function num(value: unknown): number {
  return Number(value) || 0;
}

function windowsOf(d: Record<string, unknown> | null | undefined): Record<string, unknown> {
  const raw = d && d.windows;
  return raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
}

export function shapeAskExecutiveOverview(d: Record<string, unknown> | null | undefined) {
  const data = d || {};
  const windows = windowsOf(data);
  return {
    window: data.windows,
    mtdStart: windows.mtdStart,
    mtdEnd: windows.mtdEnd,
    ytdStart: windows.ytdStart,
    ytdEnd: windows.ytdEnd,
    gradeLetter: data.gradeLetter,
    gradeScore: data.gradeScore,
    yesterday: data.yesterday,
    thisWeek: data.thisWeek,
    lastWeek: data.lastWeek,
    lastWeekToDate: data.lastWeekToDate,
    thisWeekVsLastWeekPct: data.thisWeekVsLastWeekPct,
    mtd: data.mtd,
    ytd: data.ytd,
    lytd: data.lytd,
    ytdGp: data.ytdGp,
    mtdVsLmtdPct: data.mtdVsLmtdPct,
    ytdVsLytdPct: data.ytdVsLytdPct,
    ar: data.ar,
    arOverdue: data.arOverdue,
    arOverduePct: data.arOverduePct,
    ap: data.ap,
    apOverdue: data.apOverdue,
    inventoryValue: data.inventoryValue,
    workingCapital: data.workingCapital,
    financialsIncomplete: !!data.financialsIncomplete,
    fillRate: data.fillRate,
    shortValue: data.shortValue,
    atRiskSkus: data.atRiskSkus,
    expiringQuotes: data.expiringQuotes,
    expiringQuoteDollars: data.expiringQuoteDollars,
    exceptions: Array.isArray(data.exceptions) ? data.exceptions.slice(0, 8) : [],
  };
}

type PeerLike = {
  salesman?: unknown;
  name?: unknown;
  code?: unknown;
  score?: unknown;
  rank?: unknown;
  sales?: unknown;
  ytd?: unknown;
  lytd?: unknown;
  gp?: unknown;
  gpPct?: unknown;
  invoices?: unknown;
  growth?: unknown;
  growthPct?: unknown;
  metrics?: unknown;
};

function peerSales(row: PeerLike): number {
  const sales = Number(row.sales);
  if (Number.isFinite(sales) && sales !== 0) return sales;
  return num(row.ytd);
}

function peerListSales(rows: Array<{ sales?: unknown }>) {
  let total = 0;
  for (let i = 0; i < rows.length; i++) total += num(rows[i].sales);
  return total;
}

function peerListGp(rows: Array<{ gp?: unknown }>) {
  let total = 0;
  for (let i = 0; i < rows.length; i++) total += num(rows[i].gp);
  return total;
}

function shapePeerRow(row: PeerLike | null | undefined, rank?: number) {
  const src = row || {};
  const sales = peerSales(src);
  const gp = num(src.gp);
  return {
    salesman: src.salesman,
    name: src.name,
    code: src.code,
    score: src.score,
    rank: rank != null ? rank : src.rank,
    sales: sales,
    gp: gp,
    gpPct: gpPctFromSums(gp, sales),
    invoices: src.invoices,
    ytd: src.ytd,
    lytd: src.lytd,
    growth: src.growth,
    growthPct: src.growthPct,
  };
}

export function shapeAskSalespersonScorecard(d: Record<string, unknown> | null | undefined) {
  const data = d || {};
  const selectedRaw = (data.selected && typeof data.selected === "object" ? data.selected : null) as PeerLike | null;
  const fromRows = Array.isArray(data.rows) ? data.rows : [];
  const fromPeople = Array.isArray(data.salespeople) ? data.salespeople : [];
  const source = fromRows.length ? fromRows : fromPeople;
  const rows = [];
  for (let i = 0; i < source.length; i++) {
    rows.push(shapePeerRow(source[i] as PeerLike, i + 1));
  }
  let selected = selectedRaw ? shapePeerRow(selectedRaw) : null;
  if (selected && selectedRaw && selectedRaw.metrics) {
    selected = Object.assign({}, selected, { metrics: selectedRaw.metrics });
  }
  const sales = data.sales != null && Number.isFinite(Number(data.sales)) ? Number(data.sales) : peerListSales(rows);
  const gp = data.gp != null && Number.isFinite(Number(data.gp)) ? Number(data.gp) : peerListGp(rows);
  return {
    vsLabel: data.vsLabel,
    ytdStart: data.ytdStart,
    ytdEnd: data.ytdEnd,
    periodStart: data.ytdStart || data.periodStart,
    periodEnd: data.ytdEnd || data.periodEnd,
    peers: data.peers,
    selected: selected,
    rows: rows,
    sales: sales,
    gp: gp,
    gpPct: gpPctFromSums(gp, sales),
    invoices: data.invoices,
    mom: data.mom,
  };
}

export function shapeAskSalesScorecard(d: Record<string, unknown> | null | undefined) {
  const data = d || {};
  const metrics = (data.metrics && typeof data.metrics === "object" ? data.metrics : {}) as Record<
    string,
    { current?: unknown }
  >;
  const sales = metrics.sales ? Number(metrics.sales.current) : 0;
  const gp = metrics.gp ? Number(metrics.gp.current) : 0;
  const fromRows = Array.isArray(data.rows) ? data.rows : [];
  const rows = [];
  for (let i = 0; i < fromRows.length; i++) {
    rows.push(shapePeerRow(fromRows[i] as PeerLike, i + 1));
  }
  return {
    vsLabel: data.vsLabel,
    ytdStart: data.ytdStart,
    ytdEnd: data.ytdEnd,
    periodStart: data.ytdStart,
    periodEnd: data.ytdEnd,
    score: data.score,
    grade: data.grade,
    invoices: data.invoices,
    sales: Number.isFinite(sales) ? sales : 0,
    gp: Number.isFinite(gp) ? gp : 0,
    gpPct: gpPctFromSums(gp, sales),
    metrics: data.metrics,
    mom: data.mom,
    rows: rows,
  };
}
