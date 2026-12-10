import type { AudioChannel } from '@cluelyclo/shared';

const TARGET_SAMPLE_RATE = 16_000;

interface ActiveCapture {
  stream: MediaStream;
  audioCtx: AudioContext;
  processor: ScriptProcessorNode;
}

const activeCaptures = new Map<AudioChannel, ActiveCapture>();

function float32ToPcm16Base64(input: Float32Array, inputSampleRate: number): string {
  const ratio = inputSampleRate / TARGET_SAMPLE_RATE;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const pcm16 = new Int16Array(outputLength);

  for (let i = 0; i < outputLength; i += 1) {
    const srcIdx = Math.min(input.length - 1, Math.floor(i * ratio));
    const clamped = Math.max(-1, Math.min(1, input[srcIdx]));
    pcm16[i] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff;
  }

  const bytes = new Uint8Array(pcm16.buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Starts either microphone (`mic`) or Windows WASAPI system loopback (`system`)
 * audio capture, downsampling to 16kHz mono PCM16 chunks for Deepgram streaming.
 */
export async function startAudioChannel(params: {
  channel: AudioChannel;
  onStart: (sampleRate: number) => void;
  onChunk: (pcm16Base64: string) => void;
  onError: (message: string) => void;
}): Promise<void> {
  stopAudioChannel(params.channel);

  try {
    const stream =
      params.channel === 'mic'
        ? await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
        : await navigator.mediaDevices.getDisplayMedia({ audio: true, video: true });

    // Stop unneeded video track from getDisplayMedia so we only process WASAPI audio
    for (const vt of stream.getVideoTracks()) {
      vt.stop();
      stream.removeTrack(vt);
    }

    if (stream.getAudioTracks().length === 0) {
      throw new Error(
        params.channel === 'system'
          ? 'No Windows system audio track returned. Ensure audio output device is active.'
          : 'No microphone audio track returned.'
      );
    }

    const audioCtx = new AudioContext();
    const source = audioCtx.createMediaStreamSource(stream);
    const processor = audioCtx.createScriptProcessor(4096, 1, 1);

    // Connect through a zero-gain node so ScriptProcessor fires without speaker echo
    const muteGain = audioCtx.createGain();
    muteGain.gain.value = 0;

    processor.onaudioprocess = (event) => {
      const floatSamples = event.inputBuffer.getChannelData(0);
      const b64 = float32ToPcm16Base64(floatSamples, audioCtx.sampleRate);
      params.onChunk(b64);
    };

    source.connect(processor);
    processor.connect(muteGain);
    muteGain.connect(audioCtx.destination);

    activeCaptures.set(params.channel, { stream, audioCtx, processor });
    params.onStart(TARGET_SAMPLE_RATE);
  } catch (err) {
    params.onError(err instanceof Error ? err.message : 'Failed to start audio capture');
  }
}

export function stopAudioChannel(channel: AudioChannel): void {
  const existing = activeCaptures.get(channel);
  if (!existing) return;

  try {
    existing.processor.disconnect();
    void existing.audioCtx.close();
    for (const track of existing.stream.getTracks()) {
      track.stop();
    }
  } catch {
    // Ignore cleanup errors
  }

  activeCaptures.delete(channel);
}
