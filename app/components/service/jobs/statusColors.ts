/**
 * Status / priority palette for AskMike Service chips and board blocks.
 * Dark values match the prototype; light values are darkened for 4.5:1 on a 10% tint.
 */

import type { JobPriority, JobStatus } from "../../../lib/service/types";

export const SVC_DARK = {
  unassigned: "#8d9d9a",
  scheduled: "#6a9ee8",
  dispatched: "#a78cf0",
  working: "#e2aa3c",
  done: "#4cc08a",
  invoiced: "#3fbcb8",
  canceled: "#f06b5f",
  warn: "#e0a640",
  bad: "#f06b5f",
} as const;

export const SVC_LIGHT = {
  unassigned: "#56625f",
  scheduled: "#2f66b0",
  dispatched: "#7353bd",
  working: "#8a5d05",
  done: "#1f6b46",
  invoiced: "#0d6b6b",
  canceled: "#b83227",
  warn: "#8a5a0c",
  bad: "#b83227",
} as const;

export type SvcTone = keyof typeof SVC_DARK;

export const SVC_STATUS_TONES: Record<JobStatus, SvcTone> = {
  unassigned: "unassigned",
  scheduled: "scheduled",
  dispatched: "dispatched",
  working: "working",
  done: "done",
  invoiced: "invoiced",
  canceled: "canceled",
};

export function statusHex(status: JobStatus, theme: "dark" | "light" = "dark"): string {
  const tone = SVC_STATUS_TONES[status];
  return theme === "light" ? SVC_LIGHT[tone] : SVC_DARK[tone];
}

export function priorityTone(priority: JobPriority): "warn" | "bad" | null {
  if (priority === "High") return "warn";
  if (priority === "Urgent") return "bad";
  return null;
}

export function cssVarForTone(tone: SvcTone): string {
  if (tone === "warn") return "--svc-warn";
  if (tone === "bad") return "--svc-bad";
  return "--svc-st-" + tone;
}

export function colorWithFallback(tone: SvcTone, theme: "dark" | "light" = "dark"): string {
  const hex = theme === "light" ? SVC_LIGHT[tone] : SVC_DARK[tone];
  return "var(" + cssVarForTone(tone) + ", " + hex + ")";
}

export function statusChipStyle(status: JobStatus): { color: string; background: string } {
  const hex = SVC_DARK[SVC_STATUS_TONES[status]];
  const css = colorWithFallback(SVC_STATUS_TONES[status]);
  return {
    color: css,
    background: "color-mix(in srgb, " + css + " 10%, transparent)",
  };
}

export function jobBlockStyle(status: JobStatus): {
  borderLeft: string;
  background: string;
  color: string;
} {
  const css = colorWithFallback(SVC_STATUS_TONES[status]);
  return {
    borderLeft: "3px solid " + css,
    background: "color-mix(in srgb, " + css + " 15%, var(--m-card-hex, #121a28))",
    color: "var(--m-text-hex, #ffffff)",
  };
}

export function mixHex(fg: string, bg: string, amount: number): string {
  const a = hexToRgb(fg);
  const b = hexToRgb(bg);
  const t = Math.max(0, Math.min(1, amount));
  return rgbToHex(a.r * t + b.r * (1 - t), a.g * t + b.g * (1 - t), a.b * t + b.b * (1 - t));
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h[0] + h[0] + h[1] + h[1] + h[2] + h[2] : h;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  function byte(n: number) {
    const h = Math.max(0, Math.min(255, Math.round(n))).toString(16);
    return h.length === 1 ? "0" + h : h;
  }
  return "#" + byte(r) + byte(g) + byte(b);
}
