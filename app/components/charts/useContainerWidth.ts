"use client";

import { useEffect, useRef, useState } from "react";
import { categoryAxisWidth, chartLabelMaxChars, xTickInterval, type AxisWidthOpts } from "../../lib/charts/density";

export function useContainerWidth() {
  const ref = useRef<HTMLDivElement | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    function apply() {
      if (!el) return;
      setWidth(el.clientWidth);
    }
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(function () {
      apply();
    });
    ro.observe(el);
    return function () {
      ro.disconnect();
    };
  }, []);

  return { ref: ref, width: width };
}

export function useChartDensity(opts?: AxisWidthOpts) {
  const measured = useContainerWidth();
  const yAxisWidth = categoryAxisWidth(measured.width, opts);
  const maxChars = chartLabelMaxChars(yAxisWidth);
  function tickInterval(pointCount: number, minPxPerTick = 48) {
    return xTickInterval(pointCount, measured.width, minPxPerTick);
  }
  return {
    ref: measured.ref,
    width: measured.width,
    yAxisWidth: yAxisWidth,
    maxChars: maxChars,
    tickInterval: tickInterval,
  };
}
