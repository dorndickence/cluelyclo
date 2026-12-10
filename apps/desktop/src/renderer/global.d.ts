/// <reference types="vite/client" />

export interface OverlayState {
  contentProtection: boolean;
  clickThrough: boolean;
  visible: boolean;
}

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

export interface CapturedScreen {
  base64Jpeg: string;
  width: number;
  height: number;
}

export interface CluelyBridge {
  getOverlayState: () => Promise<OverlayState>;
  setVisible: (visible: boolean) => Promise<OverlayState>;
  setContentProtection: (enabled: boolean) => Promise<OverlayState>;
  setClickThrough: (enabled: boolean) => Promise<OverlayState>;
  captureScreen: () => Promise<CapturedScreen>;
  onStateChanged: (cb: (state: OverlayState) => void) => () => void;
  onHotkey: (cb: (payload: HotkeyEventPayload) => void) => () => void;
}

declare global {
  interface Window {
    cluelyBridge?: CluelyBridge;
  }
}
