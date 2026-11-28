import { createContext, useContext } from "react";

export type Theme = "light" | "dark";
export type ThemeMode = "light" | "dark" | "system";
export type WorkspaceDensity = "comfortable" | "compact";

export interface ThemeContextValue {
  /** Resolved active visual theme ("light" | "dark") */
  theme: Theme;
  /** User-selected theme preference ("light" | "dark" | "system") */
  themeMode: ThemeMode;
  setThemeMode: (mode: ThemeMode) => void;
  toggleTheme: () => void;
  /** Workspace table & layout density outside active examinations */
  density: WorkspaceDensity;
  setDensity: (density: WorkspaceDensity) => void;
  /** User-controlled reduced motion override */
  reducedMotion: boolean;
  setReducedMotion: (reduced: boolean) => void;
  /** Desktop sidebar collapse state */
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  /** Dismissed static contextual onboarding guide identifiers */
  dismissedGuides: string[];
  dismissGuide: (guideId: string) => void;
  restoreGuides: () => void;
}

export const ThemeContext = createContext<ThemeContextValue | null>(null);

const FALLBACK_THEME_CONTEXT: ThemeContextValue = {
  theme: "light",
  themeMode: "light",
  setThemeMode: () => {},
  toggleTheme: () => {},
  density: "comfortable",
  setDensity: () => {},
  reducedMotion: false,
  setReducedMotion: () => {},
  sidebarCollapsed: false,
  setSidebarCollapsed: () => {},
  dismissedGuides: [],
  dismissGuide: () => {},
  restoreGuides: () => {},
};

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext) ?? FALLBACK_THEME_CONTEXT;
}
