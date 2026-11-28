export const CHART_THEME = {
  series: {
    primary: "hsl(var(--chart-1))",
    secondary: "hsl(var(--chart-2))",
    champagne: "hsl(var(--chart-3))",
    graphite: "hsl(var(--chart-4))",
    destructive: "hsl(var(--chart-5))",
  },
  grid: {
    stroke: "hsl(var(--border))",
    strokeDasharray: "3 3",
    opacity: 0.65,
  },
  axis: {
    tick: {
      fill: "hsl(var(--muted-foreground))",
      fontSize: 12,
    },
    line: {
      stroke: "hsl(var(--border))",
    },
  },
  cursor: {
    fill: "hsl(var(--muted) / 0.45)",
  },
  tooltip: {
    backgroundColor: "hsl(var(--popover))",
    borderColor: "hsl(var(--border))",
    color: "hsl(var(--popover-foreground))",
    borderRadius: "var(--radius)",
    fontSize: "12px",
  },
} as const;
