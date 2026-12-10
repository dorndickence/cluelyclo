import type { AiQueryMode, TranscriptEntry } from '@cluelyclo/shared';

const MAX_CONTEXT_CHARS = 3000;
const MAX_TRANSCRIPT_CHARS = 4500;

const MODE_INSTRUCTIONS: Record<AiQueryMode, string> = {
  quick_answer:
    'Provide a concise, high-signal, spoken-ready answer in 3-5 bullet points or short sentences. Lead directly with the key answer.',
  explain_code:
    'Analyze the visible code or problem. Give time/space complexity, key edge cases, and a clean step-by-step fix or solution.',
  follow_up:
    'Suggest 2-3 smart clarifying or follow-up questions the candidate can ask right now based on the conversation.',
  custom:
    'Follow the user prompt precisely while using the live transcript and screenshot context when relevant.',
};

export interface BuiltPrompt {
  systemInstruction: string;
  userText: string;
  transcriptDigest: string;
  estimatedInputTokens: number;
}

/**
 * Compacts session context & sliding transcript window to keep Gemini TPM usage low.
 */
export function buildGeminiPrompt(params: {
  mode: AiQueryMode;
  userPrompt: string;
  systemContext: string;
  recentTranscripts: TranscriptEntry[];
  hasScreenshot: boolean;
}): BuiltPrompt {
  const trimmedContext = params.systemContext.slice(0, MAX_CONTEXT_CHARS).trim();

  const transcriptLines: string[] = [];
  let runningLen = 0;
  // Walk backwards from most recent so newest utterances are always preserved
  for (let i = params.recentTranscripts.length - 1; i >= 0; i -= 1) {
    const entry = params.recentTranscripts[i];
    const line = `[${entry.speaker.toUpperCase()}]: ${entry.text.trim()}`;
    if (runningLen + line.length > MAX_TRANSCRIPT_CHARS) break;
    transcriptLines.unshift(line);
    runningLen += line.length + 1;
  }

  const transcriptBlock =
    transcriptLines.length > 0 ? transcriptLines.join('\n') : '(No transcript captured yet.)';

  const systemInstruction = [
    'You are a real-time desktop interview & meeting copilot.',
    MODE_INSTRUCTIONS[params.mode],
    'Keep formatting scannable for a small overlay window. Never add filler disclaimers.',
    trimmedContext ? `\nBackground Context:\n${trimmedContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const userTask = params.userPrompt.trim() || defaultPromptForMode(params.mode);

  const userText = [
    'Recent Live Transcript:',
    transcriptBlock,
    '',
    `Request (${params.mode}): ${userTask}`,
    params.hasScreenshot ? '(A current screen capture is attached.)' : '',
  ]
    .filter(Boolean)
    .join('\n');

  // Rough token estimate (~4 chars/token + ~260 tokens for an image if attached)
  const estimatedInputTokens =
    Math.ceil((systemInstruction.length + userText.length) / 4) +
    (params.hasScreenshot ? 260 : 0);

  return {
    systemInstruction,
    userText,
    transcriptDigest: transcriptLines.slice(-6).join('|'),
    estimatedInputTokens,
  };
}

function defaultPromptForMode(mode: AiQueryMode): string {
  switch (mode) {
    case 'quick_answer':
      return 'Answer the latest question asked by the interviewer concisely.';
    case 'explain_code':
      return 'Explain what is on my screen and how to solve or improve it.';
    case 'follow_up':
      return 'Give me 2-3 insightful follow-up questions I can ask.';
    case 'custom':
      return 'Help me respond effectively right now.';
  }
}
