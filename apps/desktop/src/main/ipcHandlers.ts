import { ipcMain } from 'electron';
import {
  getOverlayState,
  setClickThroughEnabled,
  setContentProtectionEnabled,
  setOverlayVisible,
} from './overlayWindow';
import { capturePrimaryScreen } from './screenCapture';

export function registerIpcHandlers(): void {
  ipcMain.handle('overlay:get-state', () => getOverlayState());

  ipcMain.handle('overlay:set-visible', (_event, visible: boolean) => {
    return setOverlayVisible(Boolean(visible));
  });

  ipcMain.handle('overlay:set-content-protection', (_event, enabled: boolean) => {
    return setContentProtectionEnabled(Boolean(enabled));
  });

  ipcMain.handle('overlay:set-click-through', (_event, enabled: boolean) => {
    return setClickThroughEnabled(Boolean(enabled));
  });

  ipcMain.handle('screen:capture', async () => {
    return capturePrimaryScreen();
  });
}
