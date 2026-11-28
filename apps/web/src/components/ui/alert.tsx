import type * as React from "react";
import { AlertCircle, CheckCircle2, Info, ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

type AlertVariant = "info" | "success" | "warning" | "destructive";

interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
  title?: string;
}

const VARIANT_CLASSES: Record<AlertVariant, string> = {
  info: "border-info-border border-l-info bg-info-subtle text-info-foreground",
  success: "border-success-border border-l-success bg-success-subtle text-success-foreground",
  warning: "border-warning-border border-l-warning bg-warning-subtle text-warning-foreground",
  destructive:
    "border-destructive-border border-l-destructive bg-destructive-subtle text-destructive-subtle-foreground",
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
        "flex items-start gap-2.5 rounded-md border border-l-[3px] px-3.5 py-2.5 text-sm",
        VARIANT_CLASSES[variant],
        className,
      )}
      {...props}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1 space-y-0.5">
        {title && <p className="font-semibold leading-tight">{title}</p>}
        <div className="text-xs leading-relaxed">{children}</div>
      </div>
    </div>
  );
}
