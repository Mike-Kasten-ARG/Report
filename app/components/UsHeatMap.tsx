"use client";

import { useEffect, useMemo, useState } from "react";
import { useDrillMenu } from "./ContextMenu";
import { useTheme } from "./ThemeProvider";
import { hexToRgbChannels } from "../lib/theme/schemes";

const FIPS: Record<string, string> = {
  "01": "AL",
  "02": "AK",
  "04": "AZ",
  "05": "AR",
  "06": "CA",
  "08": "CO",
  "09": "CT",
  "10": "DE",
  "11": "DC",
  "12": "FL",
  "13": "GA",
  "15": "HI",
  "16": "ID",
  "17": "IL",
  "18": "IN",
  "19": "IA",
  "20": "KS",
  "21": "KY",
  "22": "LA",
  "23": "ME",
  "24": "MD",
  "25": "MA",
  "26": "MI",
  "27": "MN",
  "28": "MS",
  "29": "MO",
  "30": "MT",
  "31": "NE",
  "32": "NV",
  "33": "NH",
  "34": "NJ",
  "35": "NM",
  "36": "NY",
  "37": "NC",
  "38": "ND",
  "39": "OH",
  "40": "OK",
  "41": "OR",
  "42": "PA",
  "44": "RI",
  "45": "SC",
  "46": "SD",
  "47": "TN",
  "48": "TX",
  "49": "UT",
  "50": "VT",
  "51": "VA",
  "53": "WA",
  "54": "WV",
  "55": "WI",
  "56": "WY",
};

type StateStat = { state: string; total: number; count: number; avg: number };
type Shape = { abbr: string; name: string; d: string };

function compactMoney(n: number) {
  const abs = Math.abs(n);
  if (abs >= 1000000) return "$" + (n / 1000000).toFixed(1) + "M";
  if (abs >= 1000) return "$" + (n / 1000).toFixed(1) + "K";
  return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

function rgbParts(hex: string): [number, number, number] {
  const parts = hexToRgbChannels(hex).split(" ");
  return [Number(parts[0]) || 0, Number(parts[1]) || 0, Number(parts[2]) || 0];
}

function heatFill(value: number, max: number, fromHex: string, toHex: string) {
  if (!value || value <= 0 || max <= 0) return fromHex;
  const t = Math.log(value + 1) / Math.log(max + 1);
  const from = rgbParts(fromHex);
  const to = rgbParts(toHex);
  const r = Math.round(from[0] + t * (to[0] - from[0]));
  const g = Math.round(from[1] + t * (to[1] - from[1]));
  const b = Math.round(from[2] + t * (to[2] - from[2]));
  return "rgb(" + r + "," + g + "," + b + ")";
}

function decodeArc(topo: any, index: number) {
  const reverse = index < 0;
  const arc = topo.arcs[reverse ? -index - 1 : index];
  const scale = topo.transform.scale;
  const translate = topo.transform.translate;
  const points: number[][] = [];
  let x = 0;
  let y = 0;
  for (let i = 0; i < arc.length; i++) {
    x += arc[i][0];
    y += arc[i][1];
    points.push([x * scale[0] + translate[0], y * scale[1] + translate[1]]);
  }
  if (reverse) points.reverse();
  return points;
}

function ringPath(topo: any, ring: number[]) {
  let coords: number[][] = [];
  for (let i = 0; i < ring.length; i++) {
    const pts = decodeArc(topo, ring[i]);
    coords = i === 0 ? pts : coords.concat(pts.slice(1));
  }
  if (!coords.length) return "";
  let d = "M" + coords[0][0].toFixed(1) + "," + coords[0][1].toFixed(1);
  for (let i = 1; i < coords.length; i++) {
    d += "L" + coords[i][0].toFixed(1) + "," + coords[i][1].toFixed(1);
  }
  return d + "Z";
}

function geomPath(topo: any, geom: any) {
  if (!geom || !geom.arcs) return "";
  if (geom.type === "Polygon") {
    return geom.arcs.map((ring: number[]) => ringPath(topo, ring)).join("");
  }
  if (geom.type === "MultiPolygon") {
    return geom.arcs
      .map((poly: number[][]) => poly.map((ring: number[]) => ringPath(topo, ring)).join(""))
      .join("");
  }
  return "";
}

function shapesFromTopo(topo: any): { shapes: Shape[]; viewBox: string } {
  const bbox = topo.bbox || [0, 0, 960, 610];
  const geometries = (topo.objects && topo.objects.states && topo.objects.states.geometries) || [];
  const shapes: Shape[] = [];
  for (let i = 0; i < geometries.length; i++) {
    const geom = geometries[i];
    const abbr = FIPS[String(geom.id)] || "";
    if (!abbr) continue;
    shapes.push({
      abbr,
      name: (geom.properties && geom.properties.name) || abbr,
      d: geomPath(topo, geom),
    });
  }
  const viewBox = bbox[0] + " " + bbox[1] + " " + (bbox[2] - bbox[0]) + " " + (bbox[3] - bbox[1]);
  return { shapes, viewBox };
}

export default function UsHeatMap({
  rows,
  onSelect,
  unitLabel = "invoices",
}: {
  rows: any[];
  onSelect?: (state: string) => void;
  unitLabel?: string;
}) {
  const { go } = useDrillMenu();
  const { scheme } = useTheme();
  const emptyFill = scheme.tokens.card;
  const accentFill = scheme.tokens.accent;
  const darkStroke = scheme.tokens.dark;
  const [shapes, setShapes] = useState<Shape[]>([]);
  const [viewBox, setViewBox] = useState("0 0 960 610");
  const [hover, setHover] = useState<{ abbr: string; x: number; y: number } | null>(null);

  useEffect(() => {
    fetch("/us-states-albers-10m.json")
      .then((r) => r.json())
      .then((topo) => {
        const decoded = shapesFromTopo(topo);
        setShapes(decoded.shapes);
        setViewBox(decoded.viewBox);
      })
      .catch(() => {});
  }, []);

  const stats = useMemo(() => {
    const byAbbr: Record<string, StateStat> = {};
    let unknown: StateStat | null = null;
    let max = 0;
    for (let i = 0; i < rows.length; i++) {
      const raw = String(rows[i].state || "").trim().toUpperCase();
      const total = Number(rows[i].total) || 0;
      const item = {
        state: raw,
        total,
        count: Number(rows[i].count) || 0,
        avg: Number(rows[i].avg) || 0,
      };
      if (!raw || raw === "UNKNOWN") unknown = item;
      else {
        byAbbr[raw] = item;
        if (total > max) max = total;
      }
    }
    return { byAbbr, unknown, max };
  }, [rows]);

  const tip = hover ? stats.byAbbr[hover.abbr] : null;

  return (
    <div className="relative">
      <p className="text-[10px] text-m-text-muted mb-2">
        {onSelect ? "Click a state to filter. Color is log-scaled so smaller states stay visible next to NY." : "Click a state for raw invoices. Color is log-scaled so smaller states stay visible next to NY."}
      </p>
      <svg viewBox={viewBox} className="w-full h-auto bg-m-dark rounded" role="img" aria-label="US sales heat map">
        {shapes.map((shape) => {
          const row = stats.byAbbr[shape.abbr];
          const active = hover && hover.abbr === shape.abbr;
          return (
            <path
              key={shape.abbr}
              d={shape.d}
              fill={heatFill(row ? row.total : 0, stats.max, emptyFill, accentFill)}
              stroke={active ? scheme.tokens.text : darkStroke}
              strokeWidth={active ? 1.6 : 0.6}
              className="cursor-pointer"
              onMouseEnter={(e) => setHover({ abbr: shape.abbr, x: e.clientX, y: e.clientY })}
              onMouseMove={(e) => setHover({ abbr: shape.abbr, x: e.clientX, y: e.clientY })}
              onMouseLeave={() => setHover(null)}
              onClick={() => (onSelect ? onSelect(shape.abbr) : go({ metric: "invoices", state: shape.abbr }))}
            >
              <title>
                {shape.name} ({shape.abbr}): {row ? compactMoney(row.total) : "$0"}
              </title>
            </path>
          );
        })}
      </svg>
      <div className="flex items-center gap-3 mt-3 text-[10px] text-m-text-muted">
        <span>Low</span>
        <div className="h-2 flex-1 max-w-[220px] rounded" style={{ background: "linear-gradient(90deg," + emptyFill + "," + accentFill + ")" }} />
        <span>High {stats.max > 0 ? compactMoney(stats.max) : ""}</span>
        {stats.unknown ? <span className="ml-auto">Unknown ship-to: {compactMoney(stats.unknown.total)}</span> : null}
      </div>
      {hover && (
        <div
          className="pointer-events-none fixed z-[70] bg-m-dark border border-m-border rounded px-3 py-2 text-xs shadow-lg"
          style={{ left: hover.x + 12, top: hover.y + 12 }}
        >
          <p className="text-white font-medium">
            {hover.abbr}
            {tip ? "" : " · no sales"}
          </p>
          {tip ? (
            <>
              <p className="text-m-accent">{compactMoney(tip.total)}</p>
              <p className="text-m-text-muted">{tip.count.toLocaleString("en-US")} {unitLabel} · avg {compactMoney(tip.avg)}</p>
            </>
          ) : (
            <p className="text-m-text-muted">$0.00</p>
          )}
        </div>
      )}
    </div>
  );
}
