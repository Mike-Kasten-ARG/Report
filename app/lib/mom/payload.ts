import { currentMonthKey, monthShortLabel, parseMonthKey } from "./clock";
import { MOM_TREND_KEYS, type MomSection, type MomSnapshotRow, type MomTrendSeries } from "./types";

export function buildTrend(section: MomSection, snapshots: MomSnapshotRow[]): MomTrendSeries[] {
  const keys = MOM_TREND_KEYS[section] || [];
  const chronological = snapshots.slice().sort(function (a, b) {
    return a.monthKey < b.monthKey ? -1 : a.monthKey > b.monthKey ? 1 : 0;
  });
  const series: MomTrendSeries[] = [];
  for (let k = 0; k < keys.length; k++) {
    const key = keys[k];
    let label = key;
    let format: MomTrendSeries["format"] = "count";
    const points: MomTrendSeries["points"] = [];
    for (let i = 0; i < chronological.length; i++) {
      const snap = chronological[i];
      const cards = snap.kpis && snap.kpis.cards ? snap.kpis.cards : [];
      let value: number | null = null;
      for (let c = 0; c < cards.length; c++) {
        if (cards[c].key === key) {
          label = cards[c].label;
          format = cards[c].format;
          value = cards[c].value;
          break;
        }
      }
      points.push({
        monthKey: snap.monthKey,
        label: monthShortLabel(snap.monthKey),
        value: value,
      });
    }
    series.push({ key: key, label: label, format: format, points: points });
  }
  return series;
}

export function dashboardPayload(opts: {
  section: MomSection;
  snapshots: MomSnapshotRow[];
  selectedMonth: string;
  now?: Date;
}) {
  const now = opts.now || new Date();
  const current = currentMonthKey(now);
  const months: { monthKey: string; label: string; captured: boolean }[] = [];
  const seen: Record<string, boolean> = {};
  months.push({ monthKey: current, label: monthShortLabel(current), captured: false });
  seen[current] = true;
  for (let i = 0; i < opts.snapshots.length; i++) {
    const key = opts.snapshots[i].monthKey;
    if (seen[key]) continue;
    seen[key] = true;
    months.push({ monthKey: key, label: monthShortLabel(key), captured: true });
  }
  for (let i = 0; i < months.length; i++) {
    for (let j = 0; j < opts.snapshots.length; j++) {
      if (opts.snapshots[j].monthKey === months[i].monthKey) {
        months[i].captured = true;
        break;
      }
    }
  }
  months.sort(function (a, b) {
    return a.monthKey < b.monthKey ? 1 : a.monthKey > b.monthKey ? -1 : 0;
  });
  let selectedMonth = opts.selectedMonth;
  if (!parseMonthKey(selectedMonth)) selectedMonth = current;
  let selected: MomSnapshotRow | null = null;
  for (let i = 0; i < opts.snapshots.length; i++) {
    if (opts.snapshots[i].monthKey === selectedMonth) {
      selected = opts.snapshots[i];
      break;
    }
  }
  let prior: MomSnapshotRow | null = null;
  if (selected) {
    for (let i = 0; i < opts.snapshots.length; i++) {
      if (opts.snapshots[i].monthKey < selected.monthKey) {
        if (!prior || opts.snapshots[i].monthKey > prior.monthKey) prior = opts.snapshots[i];
      }
    }
  }
  return {
    section: opts.section,
    currentMonthKey: current,
    selectedMonth: selectedMonth,
    months: months,
    selected: selected,
    prior: prior,
    trend: buildTrend(opts.section, opts.snapshots),
    canBackfill: selectedMonth === current && !selected,
  };
}
