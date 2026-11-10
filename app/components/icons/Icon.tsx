import type { CSSProperties, ReactNode } from "react";
import { ICON_SIZES, type IconName, type IconSize } from "../../lib/icons";

type IconNode = {
  d?: string;
  circle?: { cx: number; cy: number; r: number };
  rect?: { x: number; y: number; width: number; height: number; rx?: number };
  polyline?: string;
  polygon?: string;
  line?: { x1: number; y1: number; x2: number; y2: number };
};

const ICONS: Record<IconName, IconNode[]> = {
  coffee: [
    { d: "M10 2v2" },
    { d: "M14 2v2" },
    { d: "M6 2v2" },
    { d: "M17 8H4a1 1 0 0 0-1 1v7a4 4 0 0 0 4 4h6a4 4 0 0 0 4-4v-1h1a3 3 0 1 0 0-6" },
    { d: "M6 20h8" },
  ],
  "file-text": [
    { d: "M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z" },
    { d: "M14 2v4a2 2 0 0 0 2 2h4" },
    { d: "M10 9H8" },
    { d: "M16 13H8" },
    { d: "M16 17H8" },
  ],
  "undo-2": [
    { d: "M9 14 4 9l5-5" },
    { d: "M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5v0a5.5 5.5 0 0 1-5.5 5.5H11" },
  ],
  "bar-chart-3": [
    { d: "M3 3v16a2 2 0 0 0 2 2h16" },
    { d: "M18 17V9" },
    { d: "M13 17V5" },
    { d: "M8 17v-3" },
  ],
  banknote: [
    { rect: { x: 2, y: 6, width: 20, height: 12, rx: 2 } },
    { circle: { cx: 12, cy: 12, r: 2 } },
    { d: "M6 12h.01" },
    { d: "M18 12h.01" },
  ],
  "clipboard-list": [
    { rect: { x: 8, y: 2, width: 8, height: 4, rx: 1 } },
    { d: "M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" },
    { d: "M12 11h4" },
    { d: "M12 16h4" },
    { d: "M8 11h.01" },
    { d: "M8 16h.01" },
  ],
  package: [
    { d: "m7.5 4.27 9 5.15" },
    { d: "M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" },
    { d: "m3.3 7 8.7 5 8.7-5" },
    { d: "M12 22V12" },
  ],
  factory: [
    { d: "M2 20a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V8l-7 5V8l-7 5V4a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z" },
    { d: "M17 18h1" },
    { d: "M12 18h1" },
    { d: "M7 18h1" },
  ],
  "shopping-cart": [
    { circle: { cx: 8, cy: 21, r: 1 } },
    { circle: { cx: 19, cy: 21, r: 1 } },
    { d: "M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12" },
  ],
  trophy: [
    { d: "M6 9H4.5a2.5 2.5 0 0 1 0-5H6" },
    { d: "M18 9h1.5a2.5 2.5 0 0 0 0-5H18" },
    { d: "M4 22h16" },
    { d: "M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" },
    { d: "M14 14.66V17c0 .47.43.89.97 1.21C16.15 18.75 17 20.24 17 22" },
    { d: "M18 2H6v7a6 6 0 0 0 12 0V2Z" },
  ],
  compass: [
    { circle: { cx: 12, cy: 12, r: 10 } },
    { polygon: "16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76" },
  ],
  newspaper: [
    { d: "M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" },
    { d: "M18 14h-8" },
    { d: "M15 18h-5" },
    { d: "M10 6h8v4h-8V6Z" },
  ],
  folders: [
    { d: "M20 17a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3.9a2 2 0 0 1-1.69-.9l-.81-1.2a2 2 0 0 0-1.67-.9H8a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2Z" },
    { d: "M2 8v11a2 2 0 0 0 2 2h14" },
  ],
  "trending-up": [
    { polyline: "22 7 13.5 15.5 8.5 10.5 2 17" },
    { polyline: "16 7 22 7 22 13" },
  ],
  settings: [
    { d: "M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" },
    { circle: { cx: 12, cy: 12, r: 3 } },
  ],
  shield: [
    { d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" },
  ],
  home: [
    { d: "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" },
    { d: "M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" },
  ],
  sparkles: [
    { d: "M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z" },
    { d: "M20 3v4" },
    { d: "M22 5h-4" },
  ],
  "building-2": [
    { d: "M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z" },
    { d: "M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2" },
    { d: "M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2" },
    { d: "M10 6h4" },
    { d: "M10 10h4" },
    { d: "M10 14h4" },
    { d: "M10 18h4" },
  ],
  user: [
    { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" },
    { circle: { cx: 12, cy: 7, r: 4 } },
  ],
  sprout: [
    { d: "M7 20h10" },
    { d: "M10 20c5.5-2.5.8-6.4 3-10" },
    { d: "M9.5 9.4c1.1.8 1.8 2.2 2.3 3.7-2 .4-3.5.4-4.8-.3-1.2-.6-2.3-1.9-3-4.2 2.8-.5 4.4 0 5.5.8z" },
    { d: "M14.1 6a7 7 0 0 0-1.1 4c1.9-.1 3.3-.6 4.3-1.4 1-1 1.6-2.3 1.7-4.6-2.7.1-4 1-4.9 2z" },
  ],
  receipt: [
    { d: "M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z" },
    { d: "M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8" },
    { d: "M12 17.5v-11" },
  ],
  "map-pin": [
    { d: "M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0" },
    { circle: { cx: 12, cy: 10, r: 3 } },
  ],
  "circle-check": [
    { circle: { cx: 12, cy: 12, r: 10 } },
    { d: "m9 12 2 2 4-4" },
  ],
  "triangle-alert": [
    { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" },
    { d: "M12 9v4" },
    { d: "M12 17h.01" },
  ],
  mail: [
    { d: "m22 7-8.991 5.727a2 2 0 0 1-2.009 0L2 7" },
    { rect: { x: 2, y: 4, width: 20, height: 16, rx: 2 } },
  ],
  "file-pen": [
    { d: "M12.5 22H18a2 2 0 0 0 2-2V7l-5-5H6a2 2 0 0 0-2 2v9.5" },
    { d: "M14 2v4a2 2 0 0 0 2 2h4" },
    { d: "M13.378 15.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z" },
  ],
  image: [
    { rect: { x: 3, y: 3, width: 18, height: 18, rx: 2 } },
    { circle: { cx: 9, cy: 9, r: 2 } },
    { d: "m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21" },
  ],
  notebook: [
    { d: "M2 6h4" },
    { d: "M2 10h4" },
    { d: "M2 14h4" },
    { d: "M2 18h4" },
    { rect: { x: 4, y: 2, width: 16, height: 20, rx: 2 } },
    { d: "M16 2v20" },
  ],
  "chevron-right": [{ d: "m9 18 6-6-6-6" }],
  "chevron-down": [{ d: "m6 9 6 6 6-6" }],
  "chevron-up": [{ d: "m18 15-6-6-6 6" }],
  "chevron-left": [{ d: "m15 18-6-6 6-6" }],
  menu: [
    { line: { x1: 4, y1: 12, x2: 20, y2: 12 } },
    { line: { x1: 4, y1: 6, x2: 20, y2: 6 } },
    { line: { x1: 4, y1: 18, x2: 20, y2: 18 } },
  ],
  search: [
    { circle: { cx: 11, cy: 11, r: 8 } },
    { d: "m21 21-4.3-4.3" },
  ],
  download: [
    { d: "M12 15V3" },
    { d: "m7 10 5 5 5-5" },
    { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" },
  ],
  "message-circle": [
    { d: "M7.9 20A9 9 0 1 0 4 16.1L2 22Z" },
  ],
  x: [
    { d: "M18 6 6 18" },
    { d: "m6 6 12 12" },
  ],
  sun: [
    { circle: { cx: 12, cy: 12, r: 4 } },
    { d: "M12 2v2" },
    { d: "M12 20v2" },
    { d: "m4.93 4.93 1.41 1.41" },
    { d: "m17.66 17.66 1.41 1.41" },
    { d: "M2 12h2" },
    { d: "M20 12h2" },
    { d: "m6.34 17.66-1.41 1.41" },
    { d: "m19.07 4.93-1.41 1.41" },
  ],
  moon: [{ d: "M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" }],
};

function normalizeSize(size?: number): IconSize {
  if (size === 16 || size === 20 || size === 24) return size;
  if (size && size <= 16) return 16;
  if (size && size >= 24) return 24;
  return 20;
}

export type IconProps = {
  name: IconName;
  size?: number;
  className?: string;
  title?: string;
  style?: CSSProperties;
};

export default function Icon({ name, size = 20, className, title, style }: IconProps) {
  const px = normalizeSize(size);
  const nodes = ICONS[name] || ICONS.folders;
  const children: ReactNode[] = [];
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.d) {
      children.push(<path key={i} d={node.d} />);
    } else if (node.circle) {
      children.push(<circle key={i} cx={node.circle.cx} cy={node.circle.cy} r={node.circle.r} />);
    } else if (node.rect) {
      children.push(
        <rect
          key={i}
          x={node.rect.x}
          y={node.rect.y}
          width={node.rect.width}
          height={node.rect.height}
          rx={node.rect.rx || 0}
        />
      );
    } else if (node.polyline) {
      children.push(<polyline key={i} points={node.polyline} />);
    } else if (node.line) {
      children.push(
        <line key={i} x1={node.line.x1} y1={node.line.y1} x2={node.line.x2} y2={node.line.y2} />
      );
    } else if (node.polygon) {
      children.push(<polygon key={i} points={node.polygon} />);
    }
  }
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={px}
      height={px}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      style={style}
      aria-hidden={title ? undefined : true}
      role={title ? "img" : undefined}
    >
      {title ? <title>{title}</title> : null}
      {children}
    </svg>
  );
}

export function IconWell({
  name,
  size = 20,
  shape = "square",
  className,
  title,
}: {
  name: IconName;
  size?: IconSize;
  shape?: "square" | "circle" | "none";
  className?: string;
  title?: string;
}) {
  if (shape === "none") {
    return <Icon name={name} size={size} className={className} title={title} />;
  }
  return (
    <span
      className={
        "icon-well " +
        (shape === "circle" ? "icon-well-circle" : "icon-well-square") +
        (className ? " " + className : "")
      }
    >
      <Icon name={name} size={size} title={title} />
    </span>
  );
}

export { ICON_SIZES };
