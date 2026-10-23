import {
  BRAND_FULL_USES_RASTER,
  BRAND_SLOTS,
  BRAND_SLOT_SRC,
  PRODUCT_LOGO_SRC,
  type BrandSlot,
} from "../lib/brand";

type BrandMarkVariant = BrandSlot | "wordmark" | "icon";
type BrandMarkSize = "sm" | "md" | "lg" | "xl";

type BrandMarkProps = {
  variant: BrandMarkVariant;
  size?: BrandMarkSize;
  alt?: string;
  className?: string;
};

const SLOT_FOR: Record<BrandMarkVariant, BrandSlot> = {
  full: "full",
  wordmark: "full",
  sidebar: "sidebar",
  favicon: "favicon",
  icon: "favicon",
  mono: "mono",
};

const SIZES: Record<BrandSlot, Record<BrandMarkSize, { className: string; width: number; height: number }>> = {
  full: {
    sm: { className: "block h-7 w-auto max-w-[9.5rem] sm:max-w-[11rem]", width: 160, height: 28 },
    md: { className: "block h-8 w-auto max-w-[11.5rem]", width: 180, height: 32 },
    lg: { className: "block h-10 w-auto max-w-[16rem] sm:h-12 sm:max-w-[20rem]", width: 320, height: 48 },
    xl: { className: "block h-12 w-auto max-w-[20rem] sm:h-14 sm:max-w-[24rem]", width: 384, height: 56 },
  },
  sidebar: {
    sm: { className: "block h-7 w-7", width: 28, height: 28 },
    md: { className: "block h-8 w-8", width: 32, height: 32 },
    lg: { className: "block h-9 w-9", width: 36, height: 36 },
    xl: { className: "block h-16 w-16 sm:h-20 sm:w-20", width: 80, height: 80 },
  },
  favicon: {
    sm: { className: "block h-7 w-7", width: 28, height: 28 },
    md: { className: "block h-8 w-8", width: 32, height: 32 },
    lg: { className: "block h-9 w-9", width: 36, height: 36 },
    xl: { className: "block h-16 w-16 sm:h-20 sm:w-20", width: 80, height: 80 },
  },
  mono: {
    sm: { className: "block h-7 w-7", width: 28, height: 28 },
    md: { className: "block h-8 w-8", width: 32, height: 32 },
    lg: { className: "block h-10 w-10", width: 40, height: 40 },
    xl: { className: "block h-16 w-16 sm:h-20 sm:w-20", width: 80, height: 80 },
  },
};

function srcFor(slot: BrandSlot): string {
  if (slot === "full" && BRAND_FULL_USES_RASTER) return PRODUCT_LOGO_SRC;
  return BRAND_SLOT_SRC[slot];
}

/**
 * Product mark slots. Sidebar / favicon / mono are single-ink placeholders
 * with consistent padding — no ice plate, no glow. Size classes and width/
 * height live on the <img> so home/login marks fill the box. Web Designer
 * replaces /brand/*.svg (and optional rasters) without changing this API.
 */
export default function BrandMark({ variant, size = "md", alt = "", className = "" }: BrandMarkProps) {
  const slot = SLOT_FOR[variant];
  const dim = SIZES[slot][size];
  const src = srcFor(slot);
  const ink = slot !== "full";
  return (
    <span
      className={
        "brand-mark brand-mark-" +
        slot +
        (ink ? " brand-mark-ink" : "") +
        " max-w-full overflow-hidden" +
        (className ? " " + className : "")
      }
      data-brand-slot={slot}
    >
      {slot === "full" ? (
        <>
          <img
            src={src}
            alt={alt}
            width={dim.width}
            height={dim.height}
            className={"brand-mark-full-on-dark " + dim.className + " object-contain object-left"}
          />
          <img
            src={BRAND_SLOTS.fullLight}
            alt={alt}
            width={dim.width}
            height={dim.height}
            className={"brand-mark-full-on-light " + dim.className + " object-contain object-left"}
          />
        </>
      ) : (
        <img
          src={src}
          alt={alt}
          width={dim.width}
          height={dim.height}
          className={dim.className + " object-contain object-left"}
        />
      )}
    </span>
  );
}
