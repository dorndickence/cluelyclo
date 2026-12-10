import { contextBridge, ipcRenderer } from 'electron';

export interface HotkeyEventPayload {
  action:
    | 'overlay_shown'
    | 'overlay_hidden'
    | 'quick_answer'
    | 'explain_code'
    | 'content_protection_toggled'
    | 'click_through_toggled';
  value?: boolean;
}

contextBridge.exposeInMainWorld('cluelyBridge', {
  getOverlayState: () => ipcRenderer.invoke('overlay:get-state'),
  setVisible: (visible: boolean) => ipcRenderer.invoke('overlay:set-visible', visible),
  setContentProtection: (enabled: boolean) =>
    ipcRenderer.invoke('overlay:set-content-protection', enabled),
  setClickThrough: (enabled: boolean) =>
    ipcRenderer.invoke('overlay:set-click-through', enabled),
  captureScreen: () => ipcRenderer.invoke('screen:capture'),
  onStateChanged: (cb: (state: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, state: unknown) => cb(state);
    ipcRenderer.on('overlay:state-changed', handler);
    return () => ipcRenderer.removeListener('overlay:state-changed', handler);
  },
  onHotkey: (cb: (payload: HotkeyEventPayload) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, payload: HotkeyEventPayload) =>
      cb(payload);
    ipcRenderer.on('overlay:hotkey', handler);
    return () => ipcRenderer.removeListener('overlay:hotkey', handler);
  },
});
