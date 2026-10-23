import { formatDate } from "../format/display";
import { formatMomValue } from "./format";
import { monthLabel } from "./clock";
import { sectionTitle, type MomFrozenKpis, type MomSection } from "./types";

const W = 1200;
const H = 630;

function xml(value: unknown) {
  return String(value == null ? "" : value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function tile(x: number, y: number, w: number, h: number, label: string, value: string, group: string) {
  return (
    '<g>' +
    '<rect x="' +
    x +
    '" y="' +
    y +
    '" width="' +
    w +
    '" height="' +
    h +
    '" rx="14" fill="#231a30" stroke="#2d2240"/>' +
    '<text x="' +
    (x + 18) +
    '" y="' +
    (y + 28) +
    '" fill="#9e8fb8" font-size="13" font-family="ui-sans-serif, system-ui, sans-serif">' +
    xml(group) +
    "</text>" +
    '<text x="' +
    (x + 18) +
    '" y="' +
    (y + 52) +
    '" fill="#9e8fb8" font-size="15" font-family="ui-sans-serif, system-ui, sans-serif">' +
    xml(label) +
    "</text>" +
    '<text x="' +
    (x + 18) +
    '" y="' +
    (y + 96) +
    '" fill="#ffffff" font-size="28" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif">' +
    xml(value) +
    "</text>" +
    "</g>"
  );
}

export function buildMomPreviewSvg(opts: {
  section: MomSection;
  monthKey: string;
  tenantName?: string;
  kpis: MomFrozenKpis;
  captureKind: string;
}): string {
  const cards = (opts.kpis && opts.kpis.cards) || [];
  const shown = cards.slice(0, 8);
  const cols = 4;
  const gap = 16;
  const left = 32;
  const top = 118;
  const tileW = (W - left * 2 - gap * (cols - 1)) / cols;
  const tileH = 118;
  const tiles: string[] = [];
  for (let i = 0; i < shown.length; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = left + col * (tileW + gap);
    const y = top + row * (tileH + gap);
    const card = shown[i];
    tiles.push(tile(x, y, tileW, tileH, card.label, formatMomValue(card.value, card.format), card.group));
  }

  const highlights = (opts.kpis && opts.kpis.highlights) || [];
  let highlightBlock = "";
  if (highlights.length) {
    const y0 = top + 2 * (tileH + gap) + 8;
    highlightBlock +=
      '<text x="' +
      left +
      '" y="' +
      y0 +
      '" fill="#9e8fb8" font-size="13" font-family="ui-sans-serif, system-ui, sans-serif">Top overdue / short</text>';
    const chipW = (W - left * 2 - gap * 3) / 4;
    for (let i = 0; i < Math.min(4, highlights.length); i++) {
      const x = left + i * (chipW + gap);
      const y = y0 + 16;
      highlightBlock +=
        '<rect x="' +
        x +
        '" y="' +
        y +
        '" width="' +
        chipW +
        '" height="54" rx="12" fill="#1a1024" stroke="#2d2240"/>' +
        '<text x="' +
        (x + 14) +
        '" y="' +
        (y + 22) +
        '" fill="#9e8fb8" font-size="12" font-family="ui-sans-serif, system-ui, sans-serif">' +
        xml(highlights[i].name.slice(0, 28)) +
        "</text>" +
        '<text x="' +
        (x + 14) +
        '" y="' +
        (y + 42) +
        '" fill="#ffffff" font-size="16" font-weight="600" font-family="ui-sans-serif, system-ui, sans-serif">' +
        xml(formatMomValue(highlights[i].value, highlights[i].format)) +
        "</text>";
    }
  }

  const asOf = opts.kpis && opts.kpis.asOf ? "As of " + formatDate(opts.kpis.asOf) : "Live extract freeze";
  const kind = opts.captureKind === "backfill" ? "Backfill" : "Day-1 auto";
  const tenant = opts.tenantName ? xml(opts.tenantName) + "  ·  " : "";

  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    W +
    '" height="' +
    H +
    '" viewBox="0 0 ' +
    W +
    " " +
    H +
    '">' +
    '<rect width="' +
    W +
    '" height="' +
    H +
    '" fill="#130d1a"/>' +
    '<rect x="0" y="0" width="' +
    W +
    '" height="88" fill="#1a1024"/>' +
    '<text x="32" y="38" fill="#ffffff" font-size="26" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif">' +
    xml(sectionTitle(opts.section)) +
    " MoM snapshot</text>" +
    '<text x="32" y="66" fill="#9e8fb8" font-size="16" font-family="ui-sans-serif, system-ui, sans-serif">' +
    tenant +
    xml(monthLabel(opts.monthKey)) +
    "  ·  " +
    xml(asOf) +
    "  ·  " +
    xml(kind) +
    "</text>" +
    '<text x="' +
    (W - 32) +
    '" y="42" text-anchor="end" fill="#1E90FF" font-size="16" font-weight="600" font-family="ui-sans-serif, system-ui, sans-serif">Ask Mike BI</text>' +
    tiles.join("") +
    highlightBlock +
    '<text x="32" y="' +
    (H - 22) +
    '" fill="#9e8fb8" font-size="12" font-family="ui-sans-serif, system-ui, sans-serif">Frozen KPIs from the live ' +
    xml(sectionTitle(opts.section)) +
    " dashboards. Historical months are not recalculated.</text>" +
    "</svg>"
  );
}
