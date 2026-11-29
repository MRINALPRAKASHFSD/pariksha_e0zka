import React, { useCallback, useEffect, useState } from "react";
import {
  ThemeContext,
  type Theme,
  type ThemeMode,
  type WorkspaceDensity,
} from "@/context/theme-context";

/**
 * Storage Security Contract:
 * - Only non-sensitive visual appearance flags and static guide keys may ever be stored here.
 * - Never store session tokens, user IDs, emails, exam answers, integrity events, or academic records.
 * - Passive page loads NEVER invoke localStorage.setItem; persistence occurs strictly on explicit user preference actions outside active examinations.
 */
export const UI_PREFERENCES_STORAGE_KEY = "pariksha.ui.preferences";

const ALLOWED_GUIDE_KEYS = new Set([
  "admin-overview",
  "admin-courses",
  "teacher-exams",
  "teacher-grading",
  "student-exams",
  "student-preflight",
]);

interface StoredUiPreferences {
  themeMode: ThemeMode;
  density: WorkspaceDensity;
  reducedMotion: boolean;
  sidebarCollapsed: boolean;
  dismissedGuides: string[];
}

const DEFAULT_PREFERENCES: StoredUiPreferences = {
  themeMode: "light",
  density: "comfortable",
  reducedMotion: false,
  sidebarCollapsed: false,
  dismissedGuides: [],
};

function isExamAttemptPathname(): boolean {
  if (typeof window === "undefined") return false;
  return /^\/student\/exams\/[^/]+\/attempt\/[^/]+/.test(window.location.pathname);
}

function getSystemTheme(): Theme {
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches) {
    return "dark";
  }
  return "light";
}

function readStoredPreferences(): StoredUiPreferences {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    const raw = window.localStorage.getItem(UI_PREFERENCES_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<StoredUiPreferences> | null;
    if (!parsed || typeof parsed !== "object") return DEFAULT_PREFERENCES;

    const themeMode: ThemeMode =
      parsed.themeMode === "light" || parsed.themeMode === "dark" || parsed.themeMode === "system"
        ? parsed.themeMode
        : "light";
    const density: WorkspaceDensity = parsed.density === "compact" ? "compact" : "comfortable";
    const reducedMotion = Boolean(parsed.reducedMotion);
    const sidebarCollapsed = Boolean(parsed.sidebarCollapsed);
    const dismissedGuides = Array.isArray(parsed.dismissedGuides)
      ? parsed.dismissedGuides.filter(
          (item): item is string => typeof item === "string" && ALLOWED_GUIDE_KEYS.has(item),
        )
      : [];

    return { themeMode, density, reducedMotion, sidebarCollapsed, dismissedGuides };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function writeStoredPreferences(next: StoredUiPreferences): void {
  if (typeof window === "undefined" || isExamAttemptPathname()) return;
  try {
    const sanitized: StoredUiPreferences = {
      themeMode: next.themeMode,
      density: next.density,
      reducedMotion: Boolean(next.reducedMotion),
      sidebarCollapsed: Boolean(next.sidebarCollapsed),
      dismissedGuides: next.dismissedGuides.filter((id) => ALLOWED_GUIDE_KEYS.has(id)),
    };
    window.localStorage.setItem(UI_PREFERENCES_STORAGE_KEY, JSON.stringify(sanitized));
  } catch {
    // Ignore restricted storage environments silently
  }
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [prefs, setPrefs] = useState<StoredUiPreferences>(readStoredPreferences);
  const [systemTheme, setSystemTheme] = useState<Theme>(getSystemTheme);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = (event: MediaQueryListEvent) => {
      setSystemTheme(event.matches ? "dark" : "light");
    };
    mediaQuery.addEventListener?.("change", handleChange);
    return () => {
      mediaQuery.removeEventListener?.("change", handleChange);
    };
  }, []);

  const resolvedTheme: Theme = prefs.themeMode === "system" ? systemTheme : prefs.themeMode;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.style.colorScheme = resolvedTheme;
    const themeColorMeta = document.querySelector('meta[name="theme-color"]');
    if (themeColorMeta) {
      const bgToken =
        typeof window.getComputedStyle === "function"
          ? window.getComputedStyle(root).getPropertyValue("--background").trim()
          : "";
      const fallbackHsl =
        resolvedTheme === "dark" ? "165 10% 7.8%" : "45 30.8% 94.9%";
      themeColorMeta.setAttribute("content", `hsl(${bgToken || fallbackHsl})`);
    }
  }, [resolvedTheme]);

  useEffect(() => {
    const root = document.documentElement;
    if (prefs.density === "compact" && !isExamAttemptPathname()) {
      root.dataset.density = "compact";
    } else {
      delete root.dataset.density;
    }
  }, [prefs.density]);

  useEffect(() => {
    const root = document.documentElement;
    if (prefs.reducedMotion) {
      root.dataset.motion = "reduce";
    } else {
      delete root.dataset.motion;
    }
  }, [prefs.reducedMotion]);

  const updateAndPersist = useCallback(
    (updater: (prev: StoredUiPreferences) => StoredUiPreferences) => {
      if (isExamAttemptPathname()) return;
      setPrefs((prev) => {
        const next = updater(prev);
        writeStoredPreferences(next);
        return next;
      });
    },
    [],
  );

  const setThemeMode = useCallback(
    (themeMode: ThemeMode) => {
      updateAndPersist((prev) => ({ ...prev, themeMode }));
    },
    [updateAndPersist],
  );

  const toggleTheme = useCallback(() => {
    updateAndPersist((prev) => {
      const currentResolved = prev.themeMode === "system" ? getSystemTheme() : prev.themeMode;
      const nextMode: ThemeMode = currentResolved === "light" ? "dark" : "light";
      return { ...prev, themeMode: nextMode };
    });
  }, [updateAndPersist]);

  const setDensity = useCallback(
    (density: WorkspaceDensity) => {
      updateAndPersist((prev) => ({ ...prev, density }));
    },
    [updateAndPersist],
  );

  const setReducedMotion = useCallback(
    (reducedMotion: boolean) => {
      updateAndPersist((prev) => ({ ...prev, reducedMotion }));
    },
    [updateAndPersist],
  );

  const setSidebarCollapsed = useCallback(
    (sidebarCollapsed: boolean) => {
      updateAndPersist((prev) => ({ ...prev, sidebarCollapsed }));
    },
    [updateAndPersist],
  );

  const dismissGuide = useCallback(
    (guideId: string) => {
      if (!ALLOWED_GUIDE_KEYS.has(guideId)) return;
      updateAndPersist((prev) =>
        prev.dismissedGuides.includes(guideId)
          ? prev
          : { ...prev, dismissedGuides: [...prev.dismissedGuides, guideId] },
      );
    },
    [updateAndPersist],
  );

  const restoreGuides = useCallback(() => {
    updateAndPersist((prev) => ({ ...prev, dismissedGuides: [] }));
  }, [updateAndPersist]);

  return (
    <ThemeContext.Provider
      value={{
        theme: resolvedTheme,
        themeMode: prefs.themeMode,
        setThemeMode,
        toggleTheme,
        density: prefs.density,
        setDensity,
        reducedMotion: prefs.reducedMotion,
        setReducedMotion,
        sidebarCollapsed: prefs.sidebarCollapsed,
        setSidebarCollapsed,
        dismissedGuides: prefs.dismissedGuides,
        dismissGuide,
        restoreGuides,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
