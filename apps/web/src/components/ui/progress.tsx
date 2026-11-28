import { cn } from "@/lib/utils";

interface ProgressProps {
  value: number;
  max?: number;
  label?: string;
  tone?: "primary" | "success" | "warning" | "destructive";
  className?: string;
}

export function Progress({
  value,
  max = 100,
  label,
  tone = "primary",
  className,
}: ProgressProps) {
  const safeMax = max > 0 ? max : 100;
  const pct = Math.max(0, Math.min(100, Math.round((value / safeMax) * 100)));
  const fillClass =
    tone === "success"
      ? "bg-emerald-600 dark:bg-emerald-500"
      : tone === "warning"
        ? "bg-amber-500"
        : tone === "destructive"
          ? "bg-destructive"
          : "bg-primary";

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={Math.round(value)}
      aria-valuemin={0}
      aria-valuemax={safeMax}
      className={cn("h-2 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className={cn("h-full transition-[width] duration-200", fillClass)}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}
