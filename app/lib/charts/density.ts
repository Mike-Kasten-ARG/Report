/**
 * Responsive chart label density for Ask Mike BI Invoice Dash (and shared chart chrome).
 * Tick count and category-axis width follow the container, so salesman/customer
 * labels are abbreviated instead of clipped or forcing a horizontal scroll.
 */

export type AxisWidthOpts = {
  min?: number;
  max?: number;
  fraction?: number;
};

const DEFAULT_MIN_AXIS = 72;
const DEFAULT_MAX_AXIS = 168;
const DEFAULT_AXIS_FRACTION = 0.32;
const CHAR_EM = 0.62;

export function categoryAxisWidth(containerWidth: number, opts?: AxisWidthOpts): number {
  const min = opts && opts.min != null ? opts.min : DEFAULT_MIN_AXIS;
  const max = opts && opts.max != null ? opts.max : DEFAULT_MAX_AXIS;
  const fraction = opts && opts.fraction != null ? opts.fraction : DEFAULT_AXIS_FRACTION;
  if (!(containerWidth > 0)) return max;
  return Math.max(min, Math.min(max, Math.round(containerWidth * fraction)));
}

export function chartLabelMaxChars(axisWidth: number, fontPx = 11): number {
  const width = Number(axisWidth) || 0;
  const size = fontPx > 0 ? fontPx : 11;
  return Math.max(4, Math.floor(Math.max(0, width - 8) / (size * CHAR_EM)));
}

export function clipChartLabel(text: unknown, maxChars: number): string {
  const value = String(text == null ? "" : text);
  const limit = Math.floor(Number(maxChars) || 0);
  if (limit < 2 || value.length <= limit) return value;
  return value.slice(0, limit - 1) + "…";
}

/** Recharts `interval`: 0 = every tick, 1 = every other, … */
export function xTickInterval(pointCount: number, containerWidth: number, minPxPerTick = 48): number {
  const count = Math.floor(Number(pointCount) || 0);
  if (count <= 1) return 0;
  const width = containerWidth > 0 ? containerWidth : 360;
  const minPx = minPxPerTick > 0 ? minPxPerTick : 48;
  const maxTicks = Math.max(2, Math.floor(width / minPx));
  if (count <= maxTicks) return 0;
  return Math.max(0, Math.ceil(count / maxTicks) - 1);
}

export function barStripShowLabel(index: number, count: number, containerWidth: number, minPx = 36): boolean {
  const interval = xTickInterval(count, containerWidth, minPx);
  if (interval <= 0) return true;
  const step = interval + 1;
  return index % step === 0 || index === count - 1;
}
