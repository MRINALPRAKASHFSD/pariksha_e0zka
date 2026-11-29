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
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between gap-2 font-sans text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <span className="truncate">{label}</span>
          {Icon && <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />}
        </CardTitle>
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
