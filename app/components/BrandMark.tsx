import { PRODUCT_ICON_SRC, PRODUCT_LOGO_SRC } from "../lib/brand";

type BrandMarkVariant = "wordmark" | "icon";
type BrandMarkSize = "sm" | "md" | "lg";

type BrandMarkProps = {
  variant: BrandMarkVariant;
  size?: BrandMarkSize;
  alt?: string;
  className?: string;
};

const SIZES: Record<BrandMarkVariant, Record<BrandMarkSize, { className: string; width: number; height: number }>> = {
  wordmark: {
    sm: { className: "h-7 w-auto max-w-[9.5rem] sm:max-w-[11rem]", width: 160, height: 28 },
    md: { className: "h-8 w-auto max-w-[11.5rem]", width: 180, height: 32 },
    lg: { className: "h-10 w-auto max-w-[16rem] sm:h-12 sm:max-w-[20rem]", width: 320, height: 48 },
  },
  icon: {
    sm: { className: "h-7 w-7", width: 28, height: 28 },
    md: { className: "h-8 w-8", width: 32, height: 32 },
    lg: { className: "h-9 w-9", width: 36, height: 36 },
  },
};

/** Navy neon mark on an ice plate so it stays readable on near-black chrome. */
export default function BrandMark({ variant, size = "md", alt = "", className = "" }: BrandMarkProps) {
  const src = variant === "wordmark" ? PRODUCT_LOGO_SRC : PRODUCT_ICON_SRC;
  const dim = SIZES[variant][size];
  return (
    <span className={"brand-mark brand-mark-" + variant + (className ? " " + className : "")}>
      <img
        src={src}
        alt={alt}
        width={dim.width}
        height={dim.height}
        className={dim.className + " object-contain object-left"}
      />
    </span>
  );
}
