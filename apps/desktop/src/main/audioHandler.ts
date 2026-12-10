import { desktopCapturer, session } from 'electron';

/**
 * Registers Electron's display media handler so renderer calls to
 * `navigator.mediaDevices.getDisplayMedia({ video: true, audio: true })`
 * receive Windows WASAPI loopback system audio automatically without a picker dialog.
 */
export function registerSystemAudioHandler(): void {
  session.defaultSession.setDisplayMediaRequestHandler(async (_request, callback) => {
    try {
      const sources = await desktopCapturer.getSources({ types: ['screen'] });
      const primary = sources[0];
      if (!primary) {
        callback({});
        return;
      }
      callback({ video: primary, audio: 'loopback' });
    } catch {
      callback({});
    }
  });
}
