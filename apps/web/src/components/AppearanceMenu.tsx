import { useEffect, useRef, useState } from "react";
import { Monitor, Moon, RotateCcw, SlidersHorizontal, Sun } from "lucide-react";
import { useTheme, type ThemeMode, type WorkspaceDensity } from "@/context/theme-context";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface AppearanceMenuProps {
  disabled?: boolean;
  showSidebarControl?: boolean;
}

export function AppearanceMenu({
  disabled = false,
  showSidebarControl = false,
}: AppearanceMenuProps) {
  const {
    themeMode,
    setThemeMode,
    density,
    setDensity,
    reducedMotion,
    setReducedMotion,
    sidebarCollapsed,
    setSidebarCollapsed,
    dismissedGuides,
    restoreGuides,
  } = useTheme();

  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("keydown", onEscape);
    };
  }, [open]);

  if (disabled) return null;

  return (
    <div ref={containerRef} className="relative">
      <Button
        type="button"
        variant="outline"
        size="sm"
        aria-label="Appearance preferences"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((prev) => !prev)}
        className="px-2.5"
      >
        <SlidersHorizontal className="h-4 w-4" />
        <span className="hidden lg:inline">Appearance</span>
      </Button>

      {open && (
        <div
          role="dialog"
          aria-label="Appearance and Workspace Preferences"
          className="absolute right-0 z-40 mt-2 w-72 rounded-lg border border-border bg-popover p-4 text-popover-foreground shadow-overlay space-y-4"
        >
          <div>
            <p className="font-display text-sm font-semibold">Workspace Appearance</p>
            <p className="text-[11px] text-muted-foreground">
              Non-sensitive visual preferences only.
            </p>
          </div>

          {/* Theme Mode */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Color Theme
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ["light", "Light", Sun],
                  ["dark", "Dark", Moon],
                  ["system", "System", Monitor],
                ] as Array<[ThemeMode, string, typeof Sun]>
              ).map(([mode, label, Icon]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setThemeMode(mode)}
                  className={cn(
                    "flex cursor-pointer flex-col items-center gap-1 rounded-md border px-2 py-2 text-xs font-medium transition-colors",
                    themeMode === mode
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Density */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Workspace Density
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ["comfortable", "Comfortable"],
                  ["compact", "Compact"],
                ] as Array<[WorkspaceDensity, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setDensity(mode)}
                  className={cn(
                    "cursor-pointer rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors",
                    density === mode
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border bg-card text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Motion & Sidebar Toggles */}
          <div className="space-y-2 border-t border-border pt-3 text-xs">
            <label className="flex cursor-pointer items-center justify-between gap-2">
              <span>Reduced motion</span>
              <input
                type="checkbox"
                checked={reducedMotion}
                onChange={(e) => setReducedMotion(e.target.checked)}
              />
            </label>

            {showSidebarControl && (
              <label className="flex cursor-pointer items-center justify-between gap-2">
                <span>Compact sidebar rail</span>
                <input
                  type="checkbox"
                  checked={sidebarCollapsed}
                  onChange={(e) => setSidebarCollapsed(e.target.checked)}
                />
              </label>
            )}
          </div>

          {dismissedGuides.length > 0 && (
            <div className="border-t border-border pt-2.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="w-full justify-center text-xs"
                onClick={restoreGuides}
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Restore Contextual Guides ({dismissedGuides.length})
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
