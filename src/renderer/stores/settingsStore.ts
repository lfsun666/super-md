import { create } from 'zustand';
import type { AppSettings } from '../../shared/types';

interface SettingsState extends AppSettings {
  setTheme: (theme: 'light' | 'dark') => void;
  setUiFontSize: (size: number) => void;
  setTreeFontSize: (size: number) => void;
  setFontSize: (size: number) => void;
  setCodeFontSize: (size: number) => void;
  setSidebarWidth: (width: number) => void;
  setAutoSave: (enabled: boolean) => void;
  setHoverZoom: (enabled: boolean) => void;
  setHoverZoomScale: (scale: number) => void;
  load: () => Promise<void>;
}

// ---- DOM side effects (single source of truth for applying settings) ----

function applyThemeDom(theme: 'light' | 'dark') {
  document.documentElement.classList.toggle('dark', theme === 'dark');
}

// Root font-size scales every rem-based Tailwind utility (text-xs, spacing…),
// so this acts as a whole-app zoom for menus, toolbars, panels, dialogs.
function applyUiFontSizeDom(size: number) {
  document.documentElement.style.fontSize = `${size}px`;
}

function applyTreeFontSizeDom(size: number) {
  document.documentElement.style.setProperty('--jb-tree-font-size', `${size}px`);
}

function applyFontSizeDom(size: number) {
  document.documentElement.style.setProperty('--jb-font-size', `${size}px`);
}

function applyCodeFontSizeDom(size: number) {
  document.documentElement.style.setProperty('--jb-code-font-size', `${size}px`);
}

function applyHoverZoomScaleDom(scale: number) {
  document.documentElement.style.setProperty('--jb-hover-zoom', String(scale));
}

export const useSettingsStore = create<SettingsState>((set) => ({
  theme: 'dark',
  uiFontSize: 16,
  treeFontSize: 12,
  fontSize: 14,
  codeFontSize: 13,
  sidebarWidth: 280,
  rightDockWidth: 350,
  autoSave: false,
  hoverZoom: false,
  hoverZoomScale: 1.15,
  // Setters persist to disk and apply DOM effects — callers never need
  // to duplicate that logic.
  setTheme: (theme) => {
    set({ theme });
    applyThemeDom(theme);
    window.api?.settings?.set('theme', theme);
  },
  setUiFontSize: (uiFontSize) => {
    set({ uiFontSize });
    applyUiFontSizeDom(uiFontSize);
    window.api?.settings?.set('uiFontSize', uiFontSize);
  },
  setTreeFontSize: (treeFontSize) => {
    set({ treeFontSize });
    applyTreeFontSizeDom(treeFontSize);
    window.api?.settings?.set('treeFontSize', treeFontSize);
  },
  setFontSize: (fontSize) => {
    set({ fontSize });
    applyFontSizeDom(fontSize);
    window.api?.settings?.set('fontSize', fontSize);
  },
  setCodeFontSize: (codeFontSize) => {
    set({ codeFontSize });
    applyCodeFontSizeDom(codeFontSize);
    window.api?.settings?.set('codeFontSize', codeFontSize);
  },
  setSidebarWidth: (sidebarWidth) => set({ sidebarWidth }),
  setAutoSave: (autoSave) => {
    set({ autoSave });
    window.api?.settings?.set('autoSave', autoSave);
  },
  setHoverZoom: (hoverZoom) => {
    set({ hoverZoom });
    window.api?.settings?.set('hoverZoom', hoverZoom);
  },
  setHoverZoomScale: (hoverZoomScale) => {
    set({ hoverZoomScale });
    applyHoverZoomScaleDom(hoverZoomScale);
    window.api?.settings?.set('hoverZoomScale', hoverZoomScale);
  },
  // Load persisted values and apply them — never writes back to disk,
  // so saved settings survive a restart untouched.
  load: async () => {
    try {
      const theme = await window.api.settings.get('theme');
      if (theme === 'light' || theme === 'dark') {
        set({ theme });
        applyThemeDom(theme);
      }
      const uiFontSize = await window.api.settings.get('uiFontSize');
      if (typeof uiFontSize === 'number') {
        set({ uiFontSize });
        applyUiFontSizeDom(uiFontSize);
      }
      const treeFontSize = await window.api.settings.get('treeFontSize');
      if (typeof treeFontSize === 'number') {
        set({ treeFontSize });
        applyTreeFontSizeDom(treeFontSize);
      }
      const fontSize = await window.api.settings.get('fontSize');
      if (typeof fontSize === 'number') {
        set({ fontSize });
        applyFontSizeDom(fontSize);
      }
      const codeFontSize = await window.api.settings.get('codeFontSize');
      if (typeof codeFontSize === 'number') {
        set({ codeFontSize });
        applyCodeFontSizeDom(codeFontSize);
      }
      const autoSave = await window.api.settings.get('autoSave');
      if (typeof autoSave === 'boolean') set({ autoSave });
      const hoverZoom = await window.api.settings.get('hoverZoom');
      if (typeof hoverZoom === 'boolean') set({ hoverZoom });
      const hoverZoomScale = await window.api.settings.get('hoverZoomScale');
      if (typeof hoverZoomScale === 'number') {
        set({ hoverZoomScale });
        applyHoverZoomScaleDom(hoverZoomScale);
      }
    } catch {
      // use defaults
    }
  },
}));
