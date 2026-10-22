"use client";

import { useContainerWidth } from "../charts/useContainerWidth";
import { CSS_PX_PER_PT } from "../../lib/reports/geometry";
import { PAPER_THEME, type LaidItem, type LaidOutPage } from "../../lib/reports/layout";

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
        whiteSpace: "nowrap",
        overflow: "hidden",
        textOverflow: "ellipsis",
      }}
    >
      {item.text}
    </div>
  );
}

export default function ReportCanvas({
  pages,
  scale = 1,
  selected = false,
  loading = false,
}: {
  pages: LaidOutPage[];
  scale?: number;
  selected?: boolean;
  loading?: boolean;
}) {
  const measured = useContainerWidth();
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
    <div ref={measured.ref} className="flex w-full min-w-0 flex-col items-center gap-8 py-2">
      {pages.map(function (page, idx) {
        const w = css(page.width);
        const h = css(page.height);
        const available = measured.width > 24 ? measured.width - 8 : w * scale;
        const fit = w > 0 ? Math.min(scale, available / w) : scale;
        return (
          <div
            key={idx}
            className="relative shadow-2xl overflow-hidden"
            style={{
              width: w * fit,
              height: h * fit,
              outline: selected ? "2px solid rgb(var(--m-accent))" : undefined,
            }}
          >
            <div
              style={{
                width: w,
                height: h,
                transform: "scale(" + fit + ")",
                transformOrigin: "top left",
                background: PAPER_THEME.paper,
                position: "relative",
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
  );
}
