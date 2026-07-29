import { ipcMain, BrowserWindow } from 'electron';
import { EXPORT_PDF } from '../../shared/ipcChannels';

export function registerExportHandlers(): void {
  // Render an HTML string in a hidden window and print it to a PDF file.
  ipcMain.handle(EXPORT_PDF, async (_event, html: string, outPath: string) => {
    const os = await import('os');
    const path = await import('path');
    const { writeFile, unlink } = await import('fs/promises');

    // loadFile (instead of a data: URL) avoids URL length limits and lets
    // <base href="file:///..."> resolve relative images in the document.
    const tmpFile = path.join(os.tmpdir(), `supermd-export-${Date.now()}.html`);
    await writeFile(tmpFile, html, 'utf-8');

    const win = new BrowserWindow({
      show: false,
      webPreferences: {
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    });
    try {
      await win.loadFile(tmpFile);
      // Give images/fonts a brief moment to settle before printing.
      await new Promise((resolve) => setTimeout(resolve, 400));
      const pdf = await win.webContents.printToPDF({
        printBackground: true,
        pageSize: 'A4',
        margins: { top: 0.6, bottom: 0.6, left: 0.6, right: 0.6 },
      });
      await writeFile(outPath, pdf);
      return outPath;
    } finally {
      win.destroy();
      unlink(tmpFile).catch(() => {});
    }
  });
}
