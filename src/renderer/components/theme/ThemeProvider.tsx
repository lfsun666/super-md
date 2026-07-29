import React from 'react';
import { useSettingsStore } from '../../stores/settingsStore';

type Theme = 'light' | 'dark';

/**
 * Theme handling is owned by settingsStore (single source of truth:
 * persistence + DOM class application live in its setters/load()).
 * This hook is a thin bridge kept for existing call sites.
 */
export function useTheme() {
  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  return {
    theme,
    setTheme: (t: Theme) => setTheme(t),
    toggleTheme: () => setTheme(theme === 'dark' ? 'light' : 'dark'),
  };
}

/**
 * Kept as a pass-through so main.tsx keeps working. It must NOT write the
 * theme back to settings on mount — that used to overwrite the saved value
 * with the default on every startup.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
