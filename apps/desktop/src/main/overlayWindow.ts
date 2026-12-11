import { BrowserWindow, screen } from 'electron';
import fs from 'node:fs';
import path from 'node:path';

export interface OverlayState {
  contentProtection: boolean;
  clickThrough: boolean;
  visible: boolean;
}

const state: OverlayState = {
  contentProtection: true,
  clickThrough: false,
  visible: true,
};

let overlayWin: BrowserWindow | null = null;

export function createOverlayWindow(): BrowserWindow {
  const display = screen.getPrimaryDisplay();
  const { width } = display.workAreaSize;

  const winWidth = 460;
  const winHeight = 620;

  overlayWin = new BrowserWindow({
    width: winWidth,
    height: winHeight,
    x: Math.max(20, width - winWidth - 28),
    y: 42,
    frame: false,
    transparent: true,
    resizable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Keep HUD above fullscreen apps/presentations on Windows
  overlayWin.setAlwaysOnTop(true, 'screen-saver');
  // Windows WDA_EXCLUDEFROMCAPTURE: excludes window from screen capture/sharing
  overlayWin.setContentProtection(state.contentProtection);

  const devUrl = process.env.VITE_DEV_SERVER_URL || 'http://localhost:5173';
  const distHtml = path.join(__dirname, '../dist-renderer/index.html');
  if (!process.env.NODE_ENV || process.env.NODE_ENV === 'development') {
    const retries = fs.existsSync(distHtml) ? 0 : 8;
    void loadDevWithRetry(overlayWin, devUrl, distHtml, retries);
  } else {
    void overlayWin.loadFile(distHtml);
  }

  overlayWin.on('closed', () => {
    overlayWin = null;
  });

  return overlayWin;
}

async function loadDevWithRetry(
  win: BrowserWindow,
  devUrl: string,
  distHtml: string,
  retriesLeft: number
): Promise<void> {
  try {
    await win.loadURL(devUrl);
  } catch {
    if (win.isDestroyed()) return;
    if (retriesLeft > 0) {
      await new Promise((r) => setTimeout(r, 500));
      if (!win.isDestroyed()) {
        await loadDevWithRetry(win, devUrl, distHtml, retriesLeft - 1);
      }
    } else {
      await win.loadFile(distHtml);
    }
  }
}

export function getOverlayWindow(): BrowserWindow | null {
  return overlayWin;
}

export function getOverlayState(): OverlayState {
  return { ...state };
}

export function setOverlayVisible(visible: boolean): OverlayState {
  state.visible = visible;
  if (overlayWin) {
    if (visible) {
      overlayWin.showInactive();
    } else {
      overlayWin.hide();
    }
  }
  return getOverlayState();
}

export function toggleOverlayVisible(): OverlayState {
  return setOverlayVisible(!state.visible);
}

export function setContentProtectionEnabled(enabled: boolean): OverlayState {
  state.contentProtection = enabled;
  overlayWin?.setContentProtection(enabled);
  return getOverlayState();
}

export function setClickThroughEnabled(enabled: boolean): OverlayState {
  state.clickThrough = enabled;
  overlayWin?.setIgnoreMouseEvents(enabled, { forward: true });
  return getOverlayState();
}
