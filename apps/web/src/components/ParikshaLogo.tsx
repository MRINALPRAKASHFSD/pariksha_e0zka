import { useTheme } from "@/context/theme-context";
import { cn } from "@/lib/utils";

export type ParikshaLogoVariant =
  | "full"
  | "horizontal"
  | "compact"
  | "monogram"
  | "icon"
  | "document"
  | "monochrome"
  | "eozka";

export type ParikshaLogoSize = "xs" | "sm" | "md" | "lg" | "xl";

export interface ParikshaLogoProps {
  variant?: ParikshaLogoVariant;
  size?: ParikshaLogoSize;
  tone?: "auto" | "light" | "dark" | "monochrome";
  decorative?: boolean;
  className?: string;
}

const HORIZONTAL_HEIGHT_MAP: Record<ParikshaLogoSize, string> = {
  xs: "h-7",
  sm: "h-9",
  md: "h-10",
  lg: "h-12",
  xl: "h-14",
};

const COMPACT_HEIGHT_MAP: Record<ParikshaLogoSize, string> = {
  xs: "h-6",
  sm: "h-8",
  md: "h-9",
  lg: "h-11",
  xl: "h-12",
};

const ICON_SIZE_MAP: Record<ParikshaLogoSize, string> = {
  xs: "h-5 w-auto",
  sm: "h-7 w-auto",
  md: "h-8 w-auto",
  lg: "h-11 w-auto",
  xl: "h-14 w-auto",
};

const EOZKA_HEIGHT_MAP: Record<ParikshaLogoSize, string> = {
  xs: "h-5",
  sm: "h-6",
  md: "h-7",
  lg: "h-9",
  xl: "h-10",
};

function resolveAssetSpec(
  variant: ParikshaLogoVariant,
  isDark: boolean,
  forcedMonochrome: boolean,
): { src: string; alt: string } {
  if (forcedMonochrome || variant === "document" || variant === "monochrome") {
    return {
      src: "/brand/pariksha-logo-monochrome.svg",
      alt: "Pariksha by EOZKA institutional print mark",
    };
  }

  switch (variant) {
    case "eozka":
      return {
        src: isDark ? "/brand/eozka-logo-dark.svg" : "/brand/eozka-logo-light.svg",
        alt: "EOZKA — Augmenting Sentient.",
      };
    case "icon":
      return {
        src: "/brand/pariksha-monogram-compact.svg",
        alt: "Pariksha by EOZKA monogram",
      };
    case "monogram":
      return {
        src: isDark ? "/brand/pariksha-monogram-dark.svg" : "/brand/pariksha-monogram-light.svg",
        alt: "Pariksha by EOZKA monogram",
      };
    case "compact":
      return {
        src: isDark
          ? "/brand/pariksha-logo-compact-dark.svg"
          : "/brand/pariksha-logo-compact-light.svg",
        alt: "Pariksha by EOZKA",
      };
    case "horizontal":
    case "full":
    default:
      return {
        src: isDark ? "/brand/pariksha-logo-dark.svg" : "/brand/pariksha-logo-light.svg",
        alt: "Pariksha by EOZKA — Augmenting Sentient.",
      };
  }
}

export function ParikshaLogo({
  variant = "full",
  size = "md",
  tone = "auto",
  decorative = false,
  className,
}: ParikshaLogoProps) {
  const { theme } = useTheme();
  const isDark = tone === "dark" || (tone === "auto" && theme === "dark");
  const isMonochrome = tone === "monochrome";
  const { src, alt } = resolveAssetSpec(variant, isDark, isMonochrome);

  const dimensionClass =
    variant === "icon"
      ? size === "xs"
        ? "h-6 w-6"
        : size === "sm"
          ? "h-8 w-8"
          : size === "lg"
            ? "h-11 w-11"
            : "h-9 w-9"
      : variant === "monogram"
        ? ICON_SIZE_MAP[size]
        : variant === "eozka"
          ? EOZKA_HEIGHT_MAP[size]
          : variant === "compact"
            ? COMPACT_HEIGHT_MAP[size]
            : HORIZONTAL_HEIGHT_MAP[size];

  return (
    <span className={cn("inline-flex shrink-0 items-center select-none", className)}>
      <img
        key={src}
        src={src}
        alt={decorative ? "" : alt}
        aria-hidden={decorative || undefined}
        draggable={false}
        className={cn(
          dimensionClass,
          variant === "icon" ? "object-contain object-center" : "w-auto max-w-full object-contain object-left",
        )}
      />
    </span>
  );
}
