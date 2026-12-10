import { desktopCapturer } from 'electron';

export interface CapturedScreen {
  base64Jpeg: string;
  width: number;
  height: number;
}

/**
 * Captures the primary display as compressed JPEG base64 to keep Gemini vision
 * token usage and upload latency low.
 */
export async function capturePrimaryScreen(): Promise<CapturedScreen> {
  const sources = await desktopCapturer.getSources({
    types: ['screen'],
    thumbnailSize: { width: 1280, height: 720 },
  });

  const primary = sources[0];
  if (!primary) {
    throw new Error('No screen capture source available.');
  }

  const size = primary.thumbnail.getSize();
  const jpegBuffer = primary.thumbnail.toJPEG(72);

  return {
    base64Jpeg: jpegBuffer.toString('base64'),
    width: size.width,
    height: size.height,
  };
}
