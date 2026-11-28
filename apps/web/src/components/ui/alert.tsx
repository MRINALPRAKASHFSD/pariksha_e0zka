import type * as React from "react";
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

type AlertVariant = "info" | "success" | "warning" | "destructive";

interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
  title?: string;
}

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  info: "border-sky-600/25 bg-sky-500/10 text-sky-900 dark:text-sky-200",
  success: "border-emerald-600/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200",
  warning: "border-amber-600/30 bg-amber-500/10 text-amber-900 dark:text-amber-200",
  destructive: "border-destructive/30 bg-destructive/10 text-destructive",
};

export function Alert({
  variant = "info",
  title,
  children,
  className,
  role,
  ...props
}: AlertProps) {
  const Icon =
    variant === "success"
      ? CheckCircle2
      : variant === "warning"
        ? ShieldAlert
        : variant === "destructive"
          ? AlertCircle
          : Info;

  return (
    <div
      role={role ?? (variant === "destructive" || variant === "warning" ? "alert" : "status")}
      className={cn(
        "flex items-start gap-2.5 rounded-md border px-3.5 py-2.5 text-sm",
        VARIANT_CLASSES[variant],
        className,
      )}
      {...props}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold leading-tight">{title}</p>}
        <div className="text-xs leading-relaxed opacity-95">{children}</div>
      </div>
    </div>
  );
}
