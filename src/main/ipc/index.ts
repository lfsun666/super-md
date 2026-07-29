import { ipcMain, shell } from 'electron';
import { getMainWindow } from '../window';
import {
  SETTINGS_GET,
  SETTINGS_SET,
  SETTINGS_STORAGE_INFO,
  SETTINGS_SET_DATA_DIR,
  SHELL_SHOW_ITEM,
  SHELL_OPEN_EXTERNAL,
} from '../../shared/ipcChannels';
import { storageService } from '../services/StorageService';
import { registerFsHandlers } from './fsHandlers';
import { registerGitHandlers } from './gitHandlers';
import { registerDialogHandlers } from './dialogHandlers';
import { registerExportHandlers } from './exportHandlers';
import { registerSearchHandlers } from './searchHandlers';
import { registerImageHandlers } from './imageHandlers';

export function registerIpcHandlers(): void {
  registerFsHandlers();
  registerGitHandlers();
  registerDialogHandlers();
  registerExportHandlers();
  registerSearchHandlers();
  registerImageHandlers();

  // Reveal a file/folder in the OS file manager
  ipcMain.handle(SHELL_SHOW_ITEM, (_event, targetPath: string) => {
    shell.showItemInFolder(targetPath);
  });

  // Open an external URL (http/https/mailto) in the system browser
  ipcMain.handle(SHELL_OPEN_EXTERNAL, (_event, url: string) => {
    if (/^(https?:|mailto:)/i.test(url)) {
      shell.openExternal(url);
    }
  });

  // Window control handlers
  ipcMain.handle('window:minimize', () => {
    getMainWindow()?.minimize();
  });

  ipcMain.handle('window:maximize', () => {
    const win = getMainWindow();
    if (win?.isMaximized()) {
      win.unmaximize();
    } else {
      win?.maximize();
    }
  });

  ipcMain.handle('window:close', () => {
    getMainWindow()?.close();
  });

  ipcMain.handle('window:isMaximized', () => {
    return getMainWindow()?.isMaximized() ?? false;
  });

  // Max/unmax event
  const win = getMainWindow();
  if (win) {
    win.on('maximize', () => {
      win.webContents.send('window:maximizeChange', true);
    });
    win.on('unmaximize', () => {
      win.webContents.send('window:maximizeChange', false);
    });
  }

  // Settings (persisted to settings.json via StorageService)
  ipcMain.handle(SETTINGS_GET, (_event, key: string) => storageService.get(key));
  ipcMain.handle(SETTINGS_SET, (_event, key: string, value: unknown) => {
    storageService.set(key, value);
  });
  ipcMain.handle(SETTINGS_STORAGE_INFO, () => storageService.getStorageInfo());
  ipcMain.handle(SETTINGS_SET_DATA_DIR, (_event, dir: string | null) =>
    storageService.setDataDir(dir)
  );
}
