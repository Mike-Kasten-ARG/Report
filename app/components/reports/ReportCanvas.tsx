"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { CSS_PX_PER_PT, previewReportScale } from "../../lib/reports/geometry";
import { exportPageCountLabel, PAPER_THEME, type LaidItem, type LaidOutPage } from "../../lib/reports/layout";

function css(pt: number) {
  return pt * CSS_PX_PER_PT;
}

function ItemView({ item }: { item: LaidItem }) {
  if (item.kind === "rect") {
    return (
      <div
        style={{
          position: "absolute",
          left: css(item.x),
          top: css(item.y),
          width: css(item.w),
          height: css(item.h),
          background: item.fill || "transparent",
          border: item.stroke ? "1px solid " + item.stroke : undefined,
          borderRadius: item.radius ? css(item.radius) : 0,
          boxSizing: "border-box",
        }}
      />
    );
  }
  if (item.kind === "line") {
    const left = Math.min(item.x1, item.x2);
    const top = Math.min(item.y1, item.y2);
    const width = Math.max(1, Math.abs(item.x2 - item.x1));
    const height = Math.max(item.width || 1, Math.abs(item.y2 - item.y1));
    return (
      <div
        style={{
          position: "absolute",
          left: css(left),
          top: css(top),
          width: css(width) || 1,
          height: height <= 1 ? Math.max(1, css(item.width || 1)) : css(height),
          background: item.color,
        }}
      />
    );
  }
  if (item.kind === "image") {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={item.src}
        alt=""
        style={{
          position: "absolute",
          left: css(item.x),
          top: css(item.y),
          width: css(item.w),
          height: css(item.h),
          objectFit: "contain",
        }}
      />
    );
  }
  return (
    <div
      style={{
        position: "absolute",
        left: css(item.x),
        top: css(item.y),
        width: css(item.w),
        color: item.color,
        fontSize: css(item.size),
        fontWeight: item.bold ? 700 : 500,
        fontFamily: item.bold
          ? 'Georgia, "Palatino Linotype", Palatino, serif'
          : '"Segoe UI", Helvetica, Arial, sans-serif',
        lineHeight: 1.15,
        textAlign: item.align || "left",
        whiteSpace: "normal",
        overflowWrap: "anywhere",
      }}
    >
      {item.text}
    </div>
  );
}

const ZOOM_STEPS = [1, 1.25, 1.5, 2, 2.5];

function zoomStep(current: number, dir: -1 | 1) {
  let nearest = 0;
  let best = Infinity;
  for (let i = 0; i < ZOOM_STEPS.length; i++) {
    const gap = Math.abs(ZOOM_STEPS[i] - current);
    if (gap < best) {
      best = gap;
      nearest = i;
    }
  }
  const next = Math.min(ZOOM_STEPS.length - 1, Math.max(0, nearest + dir));
  return ZOOM_STEPS[next];
}

export default function ReportCanvas({
  pages,
  scale = 1,
  fit = false,
  selected = false,
  loading = false,
  pageSize,
  orientation,
}: {
  pages: LaidOutPage[];
  scale?: number;
  fit?: boolean;
  selected?: boolean;
  loading?: boolean;
  pageSize?: string;
  orientation?: string;
}) {
  const [zoom, setZoom] = useState(1);
  if (loading && !pages.length) {
    return (
      <div className="flex flex-col items-center justify-center py-16 gap-3">
        <div className="ui-spinner" aria-hidden="true" />
        <p className="text-sm text-m-text-muted">Laying out the page…</p>
      </div>
    );
  }
  if (!pages.length) {
    return (
      <div className="text-center py-16 px-4">
        <p className="text-white font-medium">No page preview yet</p>
        <p className="text-sm text-m-text-muted mt-2 max-w-sm mx-auto leading-relaxed">
          Add a block or ask Mike what to put on the page. The preview appears once numbers load.
        </p>
      </div>
    );
  }
  return (
    <div className="flex w-full min-w-0 max-w-full flex-col gap-3">
      {fit ? (
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Preview zoom">
          <button
            type="button"
            className="min-h-9 rounded-lg border border-m-border px-2.5 text-sm text-white hover:border-m-accent/70"
            onClick={function () {
              setZoom(function (current) {
                return zoomStep(current, -1);
              });
            }}
            aria-label="Zoom out"
          >
            −
          </button>
          <button
            type="button"
            className="min-h-9 rounded-lg border border-m-border px-2.5 text-xs font-medium text-white hover:border-m-accent/70 disabled:opacity-60"
            disabled={zoom === 1}
            aria-pressed={zoom === 1}
            onClick={function () {
              setZoom(1);
            }}
          >
            Fit width
          </button>
          <span className="text-xs text-m-text-muted">{zoom === 1 ? "Fit" : Math.round(zoom * 100) + "% of fit"}</span>
          <span data-testid="report-preview-page-count" className="text-xs text-m-text-muted">
            {exportPageCountLabel(
              pages[0] && pages[0].pageCount ? pages[0].pageCount : pages.length,
              pageSize,
              orientation
            )}
          </span>
          <button
            type="button"
            className="min-h-9 rounded-lg border border-m-border px-2.5 text-sm text-white hover:border-m-accent/70"
            onClick={function () {
              setZoom(function (current) {
                return zoomStep(current, 1);
              });
            }}
            aria-label="Zoom in"
          >
            +
          </button>
        </div>
      ) : null}
      <FittedPages pages={pages} fit={fit} fixedScale={scale} zoom={zoom} selected={selected} />
    </div>
  );
}

function FittedPages({
  pages,
  fit,
  fixedScale,
  zoom,
  selected,
}: {
  pages: LaidOutPage[];
  fit: boolean;
  fixedScale: number;
  zoom: number;
  selected: boolean;
}) {
  const frameRef = useRef<HTMLDivElement>(null);
  const [frameWidth, setFrameWidth] = useState(0);

  useLayoutEffect(
    function () {
      const node = frameRef.current;
      if (!node) return;
      function measure() {
        setFrameWidth(node ? node.clientWidth : 0);
      }
      measure();
      if (typeof ResizeObserver === "undefined") return;
      const observer = new ResizeObserver(measure);
      observer.observe(node);
      return function () {
        observer.disconnect();
      };
    },
    [pages.length]
  );

  return (
    <div ref={frameRef} className="w-full min-w-0 overflow-auto">
      {frameWidth > 0 ? (
        <div className="flex w-max min-w-full flex-col items-center gap-8 py-2">
          {pages.map(function (page, idx) {
            const w = css(page.width);
            const h = css(page.height);
            const pageScale = fit
              ? previewReportScale(Math.max(0, frameWidth - 24), w, zoom)
              : fixedScale * zoom;
            return (
              <div
                key={idx}
                className="relative shrink-0 overflow-hidden shadow-2xl"
                style={{
                  width: Math.max(1, w * pageScale),
                  height: Math.max(1, h * pageScale),
                  outline: selected ? "2px solid rgb(var(--m-accent))" : undefined,
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    left: 0,
                    top: 0,
                    width: w,
                    height: h,
                    transform: "scale(" + pageScale + ")",
                    transformOrigin: "top left",
                    background: PAPER_THEME.paper,
                    overflow: "hidden",
                  }}
                >
                  {page.items.map(function (item, i) {
                    return <ItemView key={i} item={item} />;
                  })}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="min-h-[40vh]" />
      )}
    </div>
  );
}
