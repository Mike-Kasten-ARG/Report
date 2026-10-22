import type { PageOrientation, PageSize, ReportDoc, ReportMargins } from "./types";

/** PDF / layout units are points (1/72 in). */
export const PT_PER_IN = 72;
export const CSS_PX_PER_PT = 96 / 72;

export type PageBox = {
  width: number;
  height: number;
  size: PageSize;
  orientation: PageOrientation;
};

export function pageBox(size: PageSize, orientation: PageOrientation): PageBox {
  const letter = { width: 612, height: 792 };
  const a4 = { width: 595, height: 842 };
  const base = size === "a4" ? a4 : letter;
  if (orientation === "landscape") {
    return { width: base.height, height: base.width, size: size, orientation: orientation };
  }
  return { width: base.width, height: base.height, size: size, orientation: orientation };
}

export function defaultMargins(): ReportMargins {
  return { top: 40, right: 40, bottom: 36, left: 40 };
}

export function normalizeMargins(value: unknown): ReportMargins {
  const fallback = defaultMargins();
  const raw = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  function n(key: keyof ReportMargins) {
    const v = Number(raw[key]);
    if (!Number.isFinite(v)) return fallback[key];
    return Math.max(24, Math.min(96, v));
  }
  return { top: n("top"), right: n("right"), bottom: n("bottom"), left: n("left") };
}

export function pageBoxFromDoc(doc: Pick<ReportDoc, "pageSize" | "orientation">): PageBox {
  return pageBox(doc.pageSize === "a4" ? "a4" : "letter", doc.orientation === "landscape" ? "landscape" : "portrait");
}

export function cssPageStyle(box: PageBox) {
  return {
    width: box.width * CSS_PX_PER_PT + "px",
    height: box.height * CSS_PX_PER_PT + "px",
  };
}

export function ptToCss(pt: number) {
  return pt * CSS_PX_PER_PT;
}

/** Fit a page into the canvas. Never upscales past maxScale. */
export function fitReportScale(containerWidth: number, pageWidth: number, maxScale = 1) {
  if (!(pageWidth > 0) || !(containerWidth > 0)) return Math.min(1, maxScale);
  return Math.min(maxScale, containerWidth / pageWidth);
}

/** Zoom is a multiple of fit-to-width, so 1 shows the whole page and higher values inspect it. */
export function previewReportScale(containerWidth: number, pageWidth: number, zoom = 1) {
  const z = zoom > 0 ? zoom : 1;
  return fitReportScale(containerWidth, pageWidth, 1) * z;
}
