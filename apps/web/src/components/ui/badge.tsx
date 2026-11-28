import type * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium transition-colors whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "border-primary/20 bg-primary/10 text-primary",
        secondary: "border-transparent bg-secondary text-secondary-foreground",
        success: "border-emerald-600/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
        warning: "border-amber-600/25 bg-amber-500/10 text-amber-800 dark:text-amber-300",
        destructive: "border-destructive/25 bg-destructive/10 text-destructive",
        info: "border-sky-600/20 bg-sky-500/10 text-sky-700 dark:text-sky-300",
        outline: "border-border text-muted-foreground bg-background/50",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
