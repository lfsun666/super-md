import { BrowserWindow, shell, screen } from 'electron';
import path from 'path';
import { storageService } from './services/StorageService';

declare const MAIN_WINDOW_VITE_DEV_SERVER_URL: string | undefined;
declare const MAIN_WINDOW_VITE_NAME: string;

let mainWindow: BrowserWindow | null = null;

interface WindowState {
  width: number;
  height: number;
  x?: number;
  y?: number;
  isMaximized?: boolean;
}

/** Load the saved window state, discarding positions that are now off-screen. */
function loadWindowState(): WindowState {
  const fallback: WindowState = { width: 1400, height: 900 };
  const saved = storageService.get('windowState') as Partial<WindowState> | undefined;
  if (!saved || typeof saved.width !== 'number' || typeof saved.height !== 'number') {
    return fallback;
  }
  const state: WindowState = {
    width: Math.max(900, saved.width),
    height: Math.max(600, saved.height),
    isMaximized: !!saved.isMaximized,
  };
  if (typeof saved.x === 'number' && typeof saved.y === 'number') {
    // Only restore the position if it is still visible on some display.
    const onScreen = screen.getAllDisplays().some((d) => {
      const { x, y, width, height } = d.workArea;
      return (
        saved.x! >= x - 100 &&
        saved.y! >= y - 50 &&
        saved.x! < x + width - 100 &&
        saved.y! < y + height - 100
      );
    });
    if (onScreen) {
      state.x = saved.x;
      state.y = saved.y;
    }
  }
  return state;
}

function saveWindowState(win: BrowserWindow): void {
  try {
    const isMaximized = win.isMaximized();
    // getNormalBounds returns the un-maximized size so restarts don't grow the window.
    const bounds = win.getNormalBounds();
    storageService.set('windowState', {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      isMaximized,
    });
  } catch {
    /* window already destroyed */
  }
}

export function createMainWindow(): BrowserWindow {
  // Both main.js and preload.js live side by side in .vite/build/
  const preloadPath = path.join(__dirname, 'preload.js');
  const state = loadWindowState();

  mainWindow = new BrowserWindow({
    width: state.width,
    height: state.height,
    x: state.x,
    y: state.y,
    minWidth: 900,
    minHeight: 600,
    frame: false,
    titleBarStyle: 'hidden',
    backgroundColor: '#2b2b2b',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      preload: preloadPath,
      // Chromium's built-in PDF viewer (used by the in-app PDF tab) is a plugin.
      plugins: true,
    },
  });

  mainWindow.once('ready-to-show', () => {
    if (state.isMaximized) mainWindow?.maximize();
    mainWindow?.show();
    if (process.env.NODE_ENV === 'development') {
      mainWindow?.webContents.openDevTools({ mode: 'detach' });
    }
  });

  // Persist size/position/maximized state as the user adjusts the window.
  let saveTimer: NodeJS.Timeout | null = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (mainWindow && !mainWindow.isDestroyed()) saveWindowState(mainWindow);
    }, 500);
  };
  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);
  mainWindow.on('maximize', scheduleSave);
  mainWindow.on('unmaximize', scheduleSave);
  mainWindow.on('close', () => {
    if (saveTimer) clearTimeout(saveTimer);
    if (mainWindow && !mainWindow.isDestroyed()) saveWindowState(mainWindow);
  });

  // Never let the window itself navigate away (e.g. clicking a link inside
  // the rendered Markdown) — open http(s) links in the system browser instead.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event, url) => {
    // Allow reloads of our own page (dev-server HMR full reload).
    if (url === mainWindow?.webContents.getURL()) return;
    event.preventDefault();
    if (/^https?:/i.test(url)) {
      shell.openExternal(url);
    }
  });

  if (MAIN_WINDOW_VITE_DEV_SERVER_URL) {
    mainWindow.loadURL(MAIN_WINDOW_VITE_DEV_SERVER_URL);
  } else {
    mainWindow.loadFile(
      path.join(__dirname, `../renderer/${MAIN_WINDOW_VITE_NAME}/index.html`)
    );
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  return mainWindow;
}

export function getMainWindow(): BrowserWindow | null {
  return mainWindow;
}
