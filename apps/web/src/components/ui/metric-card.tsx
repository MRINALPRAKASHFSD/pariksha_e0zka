import type * as React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  detail?: React.ReactNode;
  icon?: React.ComponentType<{ className?: string }>;
  loading?: boolean;
  className?: string;
}

export function MetricCard({
  label,
  value,
  detail,
  icon: Icon,
  loading = false,
  className,
}: MetricCardProps) {
  return (
    <Card className={cn("transition-colors", className)}>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="font-sans text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </CardTitle>
        {Icon && (
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-border/70 bg-muted/50 text-muted-foreground">
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </span>
        )}
      </CardHeader>
      <CardContent>
        {loading ? (
          <Skeleton className="h-7 w-20" />
        ) : (
          <div className="font-display text-2xl font-semibold tracking-tight tabular-nums text-foreground">
            {value}
          </div>
        )}
        {detail && <p className="mt-1 text-xs text-muted-foreground">{detail}</p>}
      </CardContent>
    </Card>
  );
}
