import { globalShortcut } from 'electron';
import {
  getOverlayWindow,
  setClickThroughEnabled,
  setContentProtectionEnabled,
  toggleOverlayVisible,
  getOverlayState,
} from './overlayWindow';

export function registerGlobalHotkeys(): void {
  // Toggle HUD visibility
  globalShortcut.register('CommandOrControl+Shift+Space', () => {
    const next = toggleOverlayVisible();
    getOverlayWindow()?.webContents.send('overlay:state-changed', next);
    getOverlayWindow()?.webContents.send('overlay:hotkey', {
      action: next.visible ? 'overlay_shown' : 'overlay_hidden',
    });
  });

  // Trigger Quick AI Answer
  globalShortcut.register('CommandOrControl+Shift+A', () => {
    getOverlayWindow()?.webContents.send('overlay:hotkey', { action: 'quick_answer' });
  });

  // Capture Screen + Explain Code / Screen
  globalShortcut.register('CommandOrControl+Shift+S', () => {
    getOverlayWindow()?.webContents.send('overlay:hotkey', { action: 'explain_code' });
  });

  // Toggle Windows WDA_EXCLUDEFROMCAPTURE protection (for A/B anti-cheat testing)
  globalShortcut.register('CommandOrControl+Shift+P', () => {
    const current = getOverlayState();
    const next = setContentProtectionEnabled(!current.contentProtection);
    getOverlayWindow()?.webContents.send('overlay:state-changed', next);
    getOverlayWindow()?.webContents.send('overlay:hotkey', {
      action: 'content_protection_toggled',
      value: next.contentProtection,
    });
  });

  // Toggle Click-Through mode
  globalShortcut.register('CommandOrControl+Shift+I', () => {
    const current = getOverlayState();
    const next = setClickThroughEnabled(!current.clickThrough);
    getOverlayWindow()?.webContents.send('overlay:state-changed', next);
    getOverlayWindow()?.webContents.send('overlay:hotkey', {
      action: 'click_through_toggled',
      value: next.clickThrough,
    });
  });
}

export function unregisterGlobalHotkeys(): void {
  globalShortcut.unregisterAll();
}
