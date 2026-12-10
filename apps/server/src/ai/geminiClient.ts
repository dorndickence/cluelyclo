import { GoogleGenAI } from '@google/genai';
import { config } from '../config.js';

export interface StreamGeminiOptions {
  systemInstruction: string;
  userText: string;
  screenshotBase64?: string;
  preferDeepModel?: boolean;
  signal?: AbortSignal;
  onChunk: (delta: string, model: string) => void;
}

export interface StreamGeminiResult {
  fullText: string;
  model: string;
  estimatedOutputTokens: number;
}

function isTransientRateError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
  return (
    msg.includes('429') ||
    msg.includes('rate limit') ||
    msg.includes('resource_exhausted') ||
    msg.includes('503') ||
    msg.includes('unavailable')
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function stripDataUrlPrefix(base64: string): { mimeType: string; data: string } {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.*)$/.exec(base64);
  if (match) {
    return { mimeType: match[1], data: match[2] };
  }
  return { mimeType: 'image/png', data: base64 };
}

/**
 * Streams responses from Google Gemini via `@google/genai`, with:
 *  - Tiered model selection (fast default vs deep reasoning)
 *  - Automatic fallback to backup model on 429/503
 *  - Clean diagnostic fallback when GEMINI_API_KEY is not yet configured
 */
export async function streamGeminiResponse(
  opts: StreamGeminiOptions
): Promise<StreamGeminiResult> {
  if (!config.geminiApiKey) {
    const mock =
      '[DEMO MODE - GEMINI_API_KEY not set]\n' +
      '• Configure GEMINI_API_KEY in apps/server/.env to enable live Gemini responses.\n' +
      `• Received prompt: "${opts.userText.slice(0, 120)}..."`;
    opts.onChunk(mock, 'mock-gemini');
    return {
      fullText: mock,
      model: 'mock-gemini',
      estimatedOutputTokens: Math.ceil(mock.length / 4),
    };
  }

  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  const primaryModel = opts.preferDeepModel ? config.geminiDeepModel : config.geminiFastModel;
  const candidateModels = Array.from(
    new Set([primaryModel, config.geminiFastModel, config.geminiFallbackModel])
  );

  const parts: Array<
    { text: string } | { inlineData: { mimeType: string; data: string } }
  > = [{ text: opts.userText }];

  if (opts.screenshotBase64) {
    const img = stripDataUrlPrefix(opts.screenshotBase64);
    parts.push({ inlineData: { mimeType: img.mimeType, data: img.data } });
  }

  let lastError: unknown = null;

  for (let i = 0; i < candidateModels.length; i += 1) {
    const model = candidateModels[i];
    if (opts.signal?.aborted) {
      throw new Error('Request cancelled');
    }

    try {
      const responseStream = await ai.models.generateContentStream({
        model,
        contents: [{ role: 'user', parts }],
        config: {
          systemInstruction: opts.systemInstruction,
          temperature: 0.3,
          maxOutputTokens: 1024,
        },
      });

      let fullText = '';
      for await (const chunk of responseStream) {
        if (opts.signal?.aborted) {
          throw new Error('Request cancelled');
        }
        const delta = chunk.text || '';
        if (delta) {
          fullText += delta;
          opts.onChunk(delta, model);
        }
      }

      return {
        fullText,
        model,
        estimatedOutputTokens: Math.max(1, Math.ceil(fullText.length / 4)),
      };
    } catch (err) {
      lastError = err;
      if (opts.signal?.aborted) {
        throw err;
      }
      if (isTransientRateError(err) && i < candidateModels.length - 1) {
        // Brief jittered backoff before falling back to next Gemini model
        const delayMs = 400 * (i + 1) + Math.floor(Math.random() * 250);
        await sleep(delayMs);
        continue;
      }
      throw err;
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Gemini stream failed');
}
