import React, { useEffect, useRef, useState } from "react";
import { Columns3, Rows3, X } from "lucide-react";
import { useTheme } from "@/context/theme-context";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export interface FilterChipItem {
  key: string;
  label: string;
  onRemove: () => void;
}

export interface ColumnToggleOption {
  id: string;
  label: string;
  visible: boolean;
  onToggle: () => void;
}

interface DataTableToolbarProps {
  summary?: React.ReactNode;
  selectedCount?: number;
  onClearSelection?: () => void;
  filterChips?: FilterChipItem[];
  onClearAllFilters?: () => void;
  columns?: ColumnToggleOption[];
  actions?: React.ReactNode;
}

export function DataTableToolbar({
  summary,
  selectedCount = 0,
  onClearSelection,
  filterChips = [],
  onClearAllFilters,
  columns,
  actions,
}: DataTableToolbarProps) {
  const { density, setDensity } = useTheme();
  const [columnsOpen, setColumnsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!columnsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setColumnsOpen(false);
      }
    };
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setColumnsOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEsc);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEsc);
    };
  }, [columnsOpen]);

  return (
    <div className="space-y-2 border-b border-border px-4 py-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {summary && <span>{summary}</span>}
          {selectedCount > 0 && (
            <Badge variant="champagne" className="gap-1.5">
              <span>{selectedCount} selected</span>
              {onClearSelection && (
                <button
                  type="button"
                  aria-label="Clear row selection"
                  onClick={onClearSelection}
                  className="rounded hover:opacity-80"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </Badge>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Table density: ${density === "compact" ? "Compact" : "Comfortable"}`}
            onClick={() => setDensity(density === "compact" ? "comfortable" : "compact")}
          >
            <Rows3 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">
              {density === "compact" ? "Compact" : "Comfortable"}
            </span>
          </Button>

          {columns && columns.length > 0 && (
            <div ref={menuRef} className="relative">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="Columns"
                aria-expanded={columnsOpen}
                aria-haspopup="menu"
                onClick={() => setColumnsOpen((prev) => !prev)}
              >
                <Columns3 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Columns</span>
              </Button>
              {columnsOpen && (
                <div
                  role="menu"
                  aria-label="Toggle table columns"
                  className="absolute right-0 z-40 mt-1 w-48 rounded-md border border-border bg-popover p-2 text-popover-foreground shadow-overlay"
                >
                  <p className="px-1.5 pb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Visible Columns
                  </p>
                  {columns.map((col) => (
                    <label
                      key={col.id}
                      className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-muted"
                    >
                      <input
                        type="checkbox"
                        checked={col.visible}
                        onChange={col.onToggle}
                      />
                      <span>{col.label}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>
          )}

          {actions}
        </div>
      </div>

      {filterChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-medium text-muted-foreground">Active filters:</span>
          {filterChips.map((chip) => (
            <Badge key={chip.key} variant="secondary" className="gap-1 pr-1">
              <span>{chip.label}</span>
              <button
                type="button"
                aria-label={`Remove filter ${chip.label}`}
                onClick={chip.onRemove}
                className="rounded p-0.5 hover:bg-background/60"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
          {onClearAllFilters && (
            <button
              type="button"
              onClick={onClearAllFilters}
              className="text-xs font-medium text-primary hover:underline"
            >
              Reset all
            </button>
          )}
        </div>
      )}
    </div>
  );
}
