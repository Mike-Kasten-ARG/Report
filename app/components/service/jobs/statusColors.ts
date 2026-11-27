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
  unassigned: "#515c59",
  scheduled: "#2b5a9c",
  dispatched: "#6449a3",
  working: "#7a5105",
  done: "#1d6542",
  invoiced: "#0d6262",
  canceled: "#a32e23",
  warn: "#7a5105",
  bad: "#a32e23",
} as const;

export const TECH_AVATAR_SATURATION = 50;
export const TECH_AVATAR_LIGHTNESS = 28;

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

export function colorWithFallback(tone: SvcTone, theme: "dark" | "light" = "light"): string {
  const hex = theme === "light" ? SVC_LIGHT[tone] : SVC_DARK[tone];
  return "var(" + cssVarForTone(tone) + ", " + hex + ")";
}

export function statusChipStyle(status: JobStatus): { color: string; background: string } {
  const css = colorWithFallback(SVC_STATUS_TONES[status]);
  return {
    color: css,
    background: "color-mix(in srgb, " + css + " 10%, transparent)",
  };
}

/** Accent-tinted chip: theme text on the 12% tint (not accent-on-tint). */
export function accentTintChipStyle(): { color: string; background: string } {
  return {
    color: "var(--m-text-hex, #102033)",
    background: "color-mix(in srgb, var(--m-accent-hex, #0b57d0) 12%, transparent)",
  };
}

export function overlapChipStyle(): { color: string; background: string } {
  return {
    color: "var(--m-text-hex, #102033)",
    background: "color-mix(in srgb, var(--svc-bad, #a32e23) 12%, transparent)",
  };
}

export function hslToHex(h: number, s: number, l: number): string {
  const sat = s / 100;
  const light = l / 100;
  const c = (1 - Math.abs(2 * light - 1)) * sat;
  const hp = ((h % 360) + 360) % 360 / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) {
    r = c;
    g = x;
  } else if (hp < 2) {
    r = x;
    g = c;
  } else if (hp < 3) {
    g = c;
    b = x;
  } else if (hp < 4) {
    g = x;
    b = c;
  } else if (hp < 5) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }
  const m = light - c / 2;
  return rgbToHex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

export function techAvatarStyle(hue: number): { background: string; color: string } {
  const h = ((Number(hue) % 360) + 360) % 360;
  return {
    background: "hsl(" + h + " " + TECH_AVATAR_SATURATION + "% " + TECH_AVATAR_LIGHTNESS + "%)",
    color: "#ffffff",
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
