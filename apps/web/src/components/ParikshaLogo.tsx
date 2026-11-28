import { cn } from "@/lib/utils";

interface ParikshaLogoProps {
  variant?: "full" | "compact" | "icon";
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function ParikshaLogo({
  variant = "full",
  size = "md",
  className,
}: ParikshaLogoProps) {
  const iconDimensions =
    size === "lg" ? "h-10 w-10" : size === "sm" ? "h-7 w-7" : "h-8 w-8";

  const svgMark = (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn(iconDimensions, "shrink-0")}
    >
      <rect width="32" height="32" rx="7" className="fill-primary" />
      <path
        d="M8.5 7.5H17.5C21.366 7.5 24 9.96243 24 13.5C24 17.0376 21.366 19.5 17.5 19.5H12.5V24.5H8.5V7.5Z"
        className="stroke-primary-foreground"
        strokeWidth="2.35"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 11.25V15.75H17.2C18.95 15.75 20.1 14.88 20.1 13.5C20.1 12.12 18.95 11.25 17.2 11.25H12.5Z"
        className="fill-primary-foreground/25"
      />
      <path
        d="M17.5 22L20 24.5L25 19.5"
        className="stroke-champagne-border dark:stroke-primary-foreground"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  if (variant === "icon") {
    return <span className={cn("inline-flex items-center", className)}>{svgMark}</span>;
  }

  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      {svgMark}
      <span className="flex flex-col leading-none">
        <span
          className={cn(
            "font-display font-semibold tracking-tight text-foreground",
            size === "lg" ? "text-lg" : "text-sm",
          )}
        >
          Pariksha
        </span>
        {variant === "full" && (
          <span className="mt-0.5 text-[11px] font-normal text-muted-foreground">
            Examination &amp; Proctoring
          </span>
        )}
      </span>
    </span>
  );
}
