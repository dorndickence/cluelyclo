import { app, BrowserWindow } from 'electron';
import { createOverlayWindow } from './overlayWindow';
import { registerSystemAudioHandler } from './audioHandler';
import { registerGlobalHotkeys, unregisterGlobalHotkeys } from './hotkeys';
import { registerIpcHandlers } from './ipcHandlers';

// Disable GPU process before ready to prevent Windows shared-memory ring-buffer crashes
// and reduce commit memory footprint while keeping transparent overlay + WDA_EXCLUDEFROMCAPTURE intact.
app.disableHardwareAcceleration();

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.whenReady().then(() => {
    registerSystemAudioHandler();
    registerIpcHandlers();
    createOverlayWindow();
    registerGlobalHotkeys();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createOverlayWindow();
      }
    });
  });

  app.on('will-quit', () => {
    unregisterGlobalHotkeys();
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
