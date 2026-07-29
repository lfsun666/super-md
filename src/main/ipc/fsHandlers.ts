import { ipcMain } from 'electron';
import type { FSWatcher } from 'chokidar';
import { FsService } from '../services/FsService';
import { getMainWindow } from '../window';
import {
  FS_READ_FILE,
  FS_WRITE_FILE,
  FS_READ_DIR_TREE,
  FS_OPEN_FOLDER,
  FS_CREATE_FILE,
  FS_CREATE_DIR,
  FS_RENAME,
  FS_DELETE,
  FS_WRITE_FILE_BASE64,
  FS_READ_FILE_BASE64,
  FS_COPY_FILE,
  FS_WATCH_START,
  FS_WATCH_STOP,
  FS_CHANGED,
} from '../../shared/ipcChannels';

// Single workspace watcher — restarted whenever the renderer opens a new folder.
let watcher: FSWatcher | null = null;

export function registerFsHandlers(): void {
  // Simple file I/O — no rootPath needed, just operate on the given path
  ipcMain.handle(FS_READ_FILE, async (_event, filePath: string) => {
    const { readFile } = await import('fs/promises');
    return readFile(filePath, 'utf-8');
  });

  ipcMain.handle(
    FS_WRITE_FILE,
    async (_event, filePath: string, content: string) => {
      const { writeFile } = await import('fs/promises');
      await writeFile(filePath, content, 'utf-8');
    }
  );

  ipcMain.handle(FS_READ_DIR_TREE, async (_event, dirPath: string) => {
    try {
      const service = new FsService(dirPath);
      return await service.readDirTree(dirPath);
    } catch {
      return null;
    }
  });

  ipcMain.handle(FS_OPEN_FOLDER, async (_event, folderPath: string) => {
    try {
      const service = new FsService(folderPath);
      return await service.readDirTree(folderPath);
    } catch {
      return null;
    }
  });

  ipcMain.handle(
    FS_CREATE_FILE,
    async (_event, dirPath: string, name: string) => {
      const path = await import('path');
      const { writeFile } = await import('fs/promises');
      const filePath = path.join(dirPath, name);
      await writeFile(filePath, '', 'utf-8');
      return filePath;
    }
  );

  ipcMain.handle(
    FS_CREATE_DIR,
    async (_event, parentPath: string, name: string) => {
      const path = await import('path');
      const { mkdir } = await import('fs/promises');
      const dirPath = path.join(parentPath, name);
      await mkdir(dirPath, { recursive: true });
      return dirPath;
    }
  );

  ipcMain.handle(
    FS_RENAME,
    async (_event, oldPath: string, newPath: string) => {
      const { rename } = await import('fs/promises');
      await rename(oldPath, newPath);
    }
  );

  ipcMain.handle(FS_DELETE, async (_event, targetPath: string) => {
    const { stat, rm, unlink } = await import('fs/promises');
    const fileStat = await stat(targetPath);
    if (fileStat.isDirectory()) {
      await rm(targetPath, { recursive: true, force: true });
    } else {
      await unlink(targetPath);
    }
  });

  // Binary write (base64 payload) — used for pasted images; creates parent dirs.
  ipcMain.handle(
    FS_WRITE_FILE_BASE64,
    async (_event, filePath: string, base64: string) => {
      const path = await import('path');
      const { mkdir, writeFile } = await import('fs/promises');
      await mkdir(path.dirname(filePath), { recursive: true });
      await writeFile(filePath, Buffer.from(base64, 'base64'));
    }
  );

  // Binary read (base64 payload) — used to inline images into exports.
  ipcMain.handle(FS_READ_FILE_BASE64, async (_event, filePath: string) => {
    const { readFile } = await import('fs/promises');
    const buf = await readFile(filePath);
    return buf.toString('base64');
  });

  // Copy a file, creating the destination directory — used by Markdown export.
  ipcMain.handle(
    FS_COPY_FILE,
    async (_event, srcPath: string, destPath: string) => {
      const path = await import('path');
      const { mkdir, copyFile } = await import('fs/promises');
      await mkdir(path.dirname(destPath), { recursive: true });
      await copyFile(srcPath, destPath);
    }
  );

  // Watch a workspace folder and forward change events to the renderer.
  ipcMain.handle(FS_WATCH_START, async (_event, dirPath: string) => {
    if (watcher) {
      await watcher.close().catch(() => {});
      watcher = null;
    }
    const { watch } = await import('chokidar');
    watcher = watch(dirPath, {
      ignored: /[\\/](\.git|node_modules|\.vite|out|dist)([\\/]|$)/,
      ignoreInitial: true,
      persistent: true,
      depth: 12,
      awaitWriteFinish: { stabilityThreshold: 300, pollInterval: 100 },
    });
    watcher.on('all', (event, changedPath) => {
      getMainWindow()?.webContents.send(FS_CHANGED, {
        type: event,
        path: changedPath,
      });
    });
  });

  ipcMain.handle(FS_WATCH_STOP, async () => {
    if (watcher) {
      await watcher.close().catch(() => {});
      watcher = null;
    }
  });
}
