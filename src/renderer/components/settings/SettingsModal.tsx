import React, { useState, useEffect, useCallback } from 'react';
import { X, Sun, Moon, Type, Code, HardDrive, FolderOpen, RotateCcw, PenLine, Save, ZoomIn, Monitor, ListTree } from 'lucide-react';
import { toast } from 'sonner';
import { useSettingsStore } from '../../stores/settingsStore';

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type Tab = 'appearance' | 'editor' | 'storage';

interface StorageInfo {
  settingsFile: string;
  dataDir: string | null;
  defaultDir: string;
}

export function SettingsModal({ isOpen, onClose }: SettingsModalProps) {
  const [activeTab, setActiveTab] = useState<Tab>('appearance');
  const [storageInfo, setStorageInfo] = useState<StorageInfo | null>(null);

  const theme = useSettingsStore((s) => s.theme);
  const uiFontSize = useSettingsStore((s) => s.uiFontSize);
  const treeFontSize = useSettingsStore((s) => s.treeFontSize);
  const fontSize = useSettingsStore((s) => s.fontSize);
  const codeFontSize = useSettingsStore((s) => s.codeFontSize);
  const autoSave = useSettingsStore((s) => s.autoSave);
  const hoverZoom = useSettingsStore((s) => s.hoverZoom);
  const hoverZoomScale = useSettingsStore((s) => s.hoverZoomScale);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const setUiFontSize = useSettingsStore((s) => s.setUiFontSize);
  const setTreeFontSize = useSettingsStore((s) => s.setTreeFontSize);
  const setFontSize = useSettingsStore((s) => s.setFontSize);
  const setCodeFontSize = useSettingsStore((s) => s.setCodeFontSize);
  const setAutoSave = useSettingsStore((s) => s.setAutoSave);
  const setHoverZoom = useSettingsStore((s) => s.setHoverZoom);
  const setHoverZoomScale = useSettingsStore((s) => s.setHoverZoomScale);

  // Escape to close
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onClose]);

  // Load storage info when modal opens
  useEffect(() => {
    if (!isOpen) return;
    window.api?.settings
      ?.storageInfo()
      .then(setStorageInfo)
      .catch(() => setStorageInfo(null));
  }, [isOpen]);

  const handleChangeDataDir = useCallback(async () => {
    try {
      const dir = await window.api?.dialog?.openFolder();
      if (!dir) return;
      const info = await window.api.settings.setDataDir(dir);
      setStorageInfo(info);
      toast.success('Storage location updated', { description: info.settingsFile });
    } catch (err) {
      toast.error('Failed to change storage location', {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  const handleResetDataDir = useCallback(async () => {
    try {
      const info = await window.api.settings.setDataDir(null);
      setStorageInfo(info);
      toast.success('Storage location reset to default');
    } catch (err) {
      toast.error('Failed to reset storage location', {
        description: err instanceof Error ? err.message : String(err),
      });
    }
  }, []);

  // Store setters already persist to disk and apply DOM effects.
  const handleThemeChange = useCallback(
    (t: 'light' | 'dark') => setTheme(t),
    [setTheme]
  );

  const handleFontSizeChange = useCallback(
    (size: number) => setFontSize(size),
    [setFontSize]
  );

  const handleCodeFontSizeChange = useCallback(
    (size: number) => setCodeFontSize(size),
    [setCodeFontSize]
  );

  const handleAutoSaveChange = useCallback(
    (enabled: boolean) => setAutoSave(enabled),
    [setAutoSave]
  );

  const handleResetFontSizes = useCallback(() => {
    setUiFontSize(16);
    setTreeFontSize(12);
    setFontSize(14);
    setCodeFontSize(13);
    toast.success('Font sizes reset to defaults');
  }, [setUiFontSize, setTreeFontSize, setFontSize, setCodeFontSize]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
      onClick={onClose}
    >
      <div
        className="flex flex-col bg-jb-bg-dark border border-jb-border rounded-lg shadow-2xl"
        style={{ width: 560, maxHeight: '80vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3 border-b border-jb-border">
          <h2 className="text-sm font-semibold text-jb-text font-ui">Settings</h2>
          <button
            onClick={onClose}
            className="p-1 rounded hover:bg-jb-bg text-jb-text-dim hover:text-jb-text transition-colors"
            title="Close (Esc)"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body: tabs + content */}
        <div className="flex flex-1 min-h-0">
          {/* Tab sidebar */}
          <div className="w-44 flex-shrink-0 border-r border-jb-border p-2 space-y-0.5">
            <button
              onClick={() => setActiveTab('appearance')}
              className={`flex items-center gap-2 w-full text-left px-3 py-1.5 rounded text-xs transition-colors ${
                activeTab === 'appearance'
                  ? 'bg-jb-accent/20 text-jb-accent'
                  : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg'
              }`}
            >
              <Sun size={13} />
              <span>Appearance</span>
            </button>
            <button
              onClick={() => setActiveTab('editor')}
              className={`flex items-center gap-2 w-full text-left px-3 py-1.5 rounded text-xs transition-colors ${
                activeTab === 'editor'
                  ? 'bg-jb-accent/20 text-jb-accent'
                  : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg'
              }`}
            >
              <PenLine size={13} />
              <span>Editor</span>
            </button>
            <button
              onClick={() => setActiveTab('storage')}
              className={`flex items-center gap-2 w-full text-left px-3 py-1.5 rounded text-xs transition-colors ${
                activeTab === 'storage'
                  ? 'bg-jb-accent/20 text-jb-accent'
                  : 'text-jb-text-dim hover:text-jb-text hover:bg-jb-bg'
              }`}
            >
              <HardDrive size={13} />
              <span>Storage</span>
            </button>
          </div>

          {/* Tab content */}
          <div className="flex-1 overflow-y-auto p-5">
            {activeTab === 'appearance' && (
              <div className="space-y-6">
                {/* Theme toggle */}
                <div>
                  <label className="block text-xs font-semibold text-jb-text mb-2">
                    Theme
                  </label>
                  <div className="flex gap-2">
                    <button
                      onClick={() => handleThemeChange('light')}
                      className={`flex items-center gap-2 px-3 py-2 rounded border text-xs transition-colors ${
                        theme === 'light'
                          ? 'border-jb-accent bg-jb-accent/10 text-jb-accent'
                          : 'border-jb-border text-jb-text-dim hover:text-jb-text hover:border-jb-text-dim'
                      }`}
                    >
                      <Sun size={14} />
                      <span>Light</span>
                    </button>
                    <button
                      onClick={() => handleThemeChange('dark')}
                      className={`flex items-center gap-2 px-3 py-2 rounded border text-xs transition-colors ${
                        theme === 'dark'
                          ? 'border-jb-accent bg-jb-accent/10 text-jb-accent'
                          : 'border-jb-border text-jb-text-dim hover:text-jb-text hover:border-jb-text-dim'
                      }`}
                    >
                      <Moon size={14} />
                      <span>Dark</span>
                    </button>
                  </div>
                </div>

                {/* Font sizes — global UI / file tree / document / code */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <label className="text-xs font-semibold text-jb-text">Font Sizes</label>
                    <button
                      onClick={handleResetFontSizes}
                      className="flex items-center gap-1 px-2 py-1 rounded border border-jb-border text-2xs text-jb-text-dim hover:text-jb-text hover:border-jb-text-dim transition-colors"
                      title="Reset all font sizes to defaults"
                    >
                      <RotateCcw size={11} />
                      <span>Reset</span>
                    </button>
                  </div>

                  <div className="space-y-5">
                    {/* Global UI scale */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="flex items-center gap-1.5 text-xs text-jb-text">
                          <Monitor size={13} />
                          <span>Interface (Global)</span>
                        </label>
                        <span className="text-xs text-jb-text-dim tabular-nums">{uiFontSize}px</span>
                      </div>
                      <p className="text-2xs text-jb-text-dim mb-2">
                        Scales the whole UI — menus, toolbars, tabs, panels, dialogs.
                      </p>
                      <input
                        type="range"
                        min={13}
                        max={20}
                        step={1}
                        value={uiFontSize}
                        onChange={(e) => setUiFontSize(Number(e.target.value))}
                        className="w-full accent-jb-accent"
                      />
                      <div className="flex justify-between mt-1 text-2xs text-jb-text-dim">
                        <span>13</span>
                        <span>16 (default)</span>
                        <span>20</span>
                      </div>
                    </div>

                    {/* File tree */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="flex items-center gap-1.5 text-xs text-jb-text">
                          <ListTree size={13} />
                          <span>File Tree</span>
                        </label>
                        <span className="text-xs text-jb-text-dim tabular-nums">{treeFontSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={18}
                        step={1}
                        value={treeFontSize}
                        onChange={(e) => setTreeFontSize(Number(e.target.value))}
                        className="w-full accent-jb-accent"
                      />
                      <div className="flex justify-between mt-1 text-2xs text-jb-text-dim">
                        <span>10</span>
                        <span>12 (default)</span>
                        <span>18</span>
                      </div>
                    </div>

                    {/* Document body */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="flex items-center gap-1.5 text-xs text-jb-text">
                          <Type size={13} />
                          <span>Document</span>
                        </label>
                        <span className="text-xs text-jb-text-dim tabular-nums">{fontSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={12}
                        max={24}
                        step={1}
                        value={fontSize}
                        onChange={(e) => handleFontSizeChange(Number(e.target.value))}
                        className="w-full accent-jb-accent"
                      />
                      <div className="flex justify-between mt-1 text-2xs text-jb-text-dim">
                        <span>12</span>
                        <span>14 (default)</span>
                        <span>24</span>
                      </div>
                    </div>

                    {/* Code */}
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <label className="flex items-center gap-1.5 text-xs text-jb-text">
                          <Code size={13} />
                          <span>Code</span>
                        </label>
                        <span className="text-xs text-jb-text-dim tabular-nums">{codeFontSize}px</span>
                      </div>
                      <input
                        type="range"
                        min={10}
                        max={20}
                        step={1}
                        value={codeFontSize}
                        onChange={(e) => handleCodeFontSizeChange(Number(e.target.value))}
                        className="w-full accent-jb-accent"
                      />
                      <div className="flex justify-between mt-1 text-2xs text-jb-text-dim">
                        <span>10</span>
                        <span>13 (default)</span>
                        <span>20</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'editor' && (
              <div className="space-y-6">
                {/* Auto save toggle */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-jb-text mb-2">
                    <Save size={13} />
                    <span>Auto Save</span>
                  </label>
                  <p className="text-2xs text-jb-text-dim mb-3">
                    Automatically write changes to disk 1.5 seconds after you stop
                    typing. When off, save manually with Ctrl+S.
                  </p>
                  <button
                    onClick={() => handleAutoSaveChange(!autoSave)}
                    className={`relative w-9 h-5 rounded-full transition-colors ${
                      autoSave ? 'bg-jb-accent' : 'bg-jb-border'
                    }`}
                    title={autoSave ? 'Disable auto save' : 'Enable auto save'}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${
                        autoSave ? 'left-[18px]' : 'left-0.5'
                      }`}
                    />
                  </button>
                  <span className="ml-2 text-xs text-jb-text-dim align-middle">
                    {autoSave ? 'On' : 'Off'}
                  </span>
                </div>

                {/* Hover zoom toggle + scale */}
                <div>
                  <label className="flex items-center gap-1.5 text-xs font-semibold text-jb-text mb-2">
                    <ZoomIn size={13} />
                    <span>Hover Zoom</span>
                  </label>
                  <p className="text-2xs text-jb-text-dim mb-3">
                    Magnify the paragraph under the mouse while reading or editing.
                    Everything stays fully visible — no dimming.
                  </p>
                  <button
                    onClick={() => setHoverZoom(!hoverZoom)}
                    className={`relative w-9 h-5 rounded-full transition-colors ${
                      hoverZoom ? 'bg-jb-accent' : 'bg-jb-border'
                    }`}
                    title={hoverZoom ? 'Disable hover zoom' : 'Enable hover zoom'}
                  >
                    <span
                      className={`absolute top-0.5 w-4 h-4 rounded-full bg-white shadow transition-all ${
                        hoverZoom ? 'left-[18px]' : 'left-0.5'
                      }`}
                    />
                  </button>
                  <span className="ml-2 text-xs text-jb-text-dim align-middle">
                    {hoverZoom ? 'On' : 'Off'}
                  </span>
                  {hoverZoom && (
                    <div className="mt-4">
                      <div className="flex items-center justify-between mb-2">
                        <label className="text-xs font-semibold text-jb-text">
                          Zoom Level
                        </label>
                        <span className="text-xs text-jb-text-dim tabular-nums">
                          {Math.round(hoverZoomScale * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={105}
                        max={150}
                        step={5}
                        value={Math.round(hoverZoomScale * 100)}
                        onChange={(e) => setHoverZoomScale(Number(e.target.value) / 100)}
                        className="w-full accent-jb-accent"
                      />
                      <div className="flex justify-between mt-1 text-2xs text-jb-text-dim">
                        <span>105%</span>
                        <span>150%</span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'storage' && (
              <div className="space-y-6">
                <div>
                  <label className="block text-xs font-semibold text-jb-text mb-2">
                    Data Location
                  </label>
                  <p className="text-2xs text-jb-text-dim mb-3">
                    Settings (theme, last workspace, view mode, ...) are stored as a
                    JSON file. You can move it to a custom folder, e.g. a synced
                    drive.
                  </p>
                  <div className="rounded border border-jb-border bg-jb-bg px-3 py-2 mb-3">
                    <div className="text-2xs text-jb-text-dim mb-0.5">
                      Current settings file
                    </div>
                    <div className="text-xs text-jb-text font-code break-all">
                      {storageInfo?.settingsFile ?? 'Loading...'}
                    </div>
                    {storageInfo && (
                      <div className="text-2xs text-jb-text-dim mt-1">
                        {storageInfo.dataDir
                          ? 'Custom location'
                          : 'Default location (app data folder)'}
                      </div>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={handleChangeDataDir}
                      className="flex items-center gap-2 px-3 py-2 rounded border border-jb-border text-xs text-jb-text-dim hover:text-jb-text hover:border-jb-text-dim transition-colors"
                    >
                      <FolderOpen size={14} />
                      <span>Change Location...</span>
                    </button>
                    <button
                      onClick={handleResetDataDir}
                      disabled={!storageInfo?.dataDir}
                      className="flex items-center gap-2 px-3 py-2 rounded border border-jb-border text-xs text-jb-text-dim hover:text-jb-text hover:border-jb-text-dim transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                    >
                      <RotateCcw size={14} />
                      <span>Reset to Default</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="flex justify-end px-5 py-3 border-t border-jb-border">
          <button
            onClick={onClose}
            className="px-4 py-1.5 text-xs rounded bg-jb-accent text-white hover:bg-jb-accent-hover transition-colors font-ui"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

export default SettingsModal;
