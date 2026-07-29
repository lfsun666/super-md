import { ipcMain, dialog } from 'electron';
import { getMainWindow } from '../window';
import { DIALOG_OPEN_FOLDER, DIALOG_OPEN_FILE, DIALOG_SAVE_FILE, DIALOG_CONFIRM } from '../../shared/ipcChannels';

export function registerDialogHandlers(): void {
  ipcMain.handle(DIALOG_OPEN_FOLDER, async () => {
    const win = getMainWindow();
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      properties: ['openDirectory'],
      title: 'Open Folder',
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(DIALOG_OPEN_FILE, async () => {
    const win = getMainWindow();
    if (!win) return null;
    const result = await dialog.showOpenDialog(win, {
      properties: ['openFile'],
      title: 'Open File',
      filters: [
        { name: 'Markdown', extensions: ['md', 'markdown', 'mdx', 'mdown', 'markdn', 'txt'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    if (result.canceled || result.filePaths.length === 0) return null;
    return result.filePaths[0];
  });

  ipcMain.handle(
    DIALOG_SAVE_FILE,
    async (
      _event,
      options?: { defaultPath?: string; filters?: { name: string; extensions: string[] }[] }
    ) => {
      const win = getMainWindow();
      if (!win) return null;
      const result = await dialog.showSaveDialog(win, {
        title: 'Save File',
        defaultPath: options?.defaultPath,
        filters: options?.filters ?? [
          { name: 'Markdown', extensions: ['md'] },
          { name: 'All Files', extensions: ['*'] },
        ],
      });
      if (result.canceled || !result.filePath) return null;
      return result.filePath;
    }
  );

  // Native async confirm — window.confirm() breaks keyboard input for text
  // fields on Windows after the dialog closes, so renderers must use this.
  ipcMain.handle(
    DIALOG_CONFIRM,
    async (
      _event,
      options: { message: string; detail?: string; confirmLabel?: string; danger?: boolean }
    ) => {
      const win = getMainWindow();
      if (!win) return false;
      const result = await dialog.showMessageBox(win, {
        type: options.danger ? 'warning' : 'question',
        buttons: [options.confirmLabel ?? 'OK', 'Cancel'],
        defaultId: options.danger ? 1 : 0,
        cancelId: 1,
        noLink: true,
        message: options.message,
        detail: options.detail,
      });
      return result.response === 0;
    }
  );
}
