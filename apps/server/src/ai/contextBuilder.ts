import type { AiQueryMode, TranscriptEntry } from '@cluelyclo/shared';

const MAX_CONTEXT_CHARS = 3000;
const MAX_HISTORY_CHARS = 1800;

const MODE_INSTRUCTIONS: Record<AiQueryMode, string> = {
  quick_answer:
    'Provide a concise, high-signal, spoken-ready answer in 3-5 bullet points or short sentences. Lead directly with the key answer.',
  explain_code:
    'Analyze the visible code or problem. Give time/space complexity, key edge cases, and a clean step-by-step fix or solution.',
  follow_up:
    'Suggest 2-3 smart clarifying or follow-up questions the candidate can ask right now based on the latest topic.',
  custom:
    'Answer the user prompt directly and precisely. Use the latest transcript or screenshot only if relevant to the current prompt.',
};

export interface BuiltPrompt {
  systemInstruction: string;
  userText: string;
  transcriptDigest: string;
  estimatedInputTokens: number;
}

/**
 * Compacts prior history and isolates the latest utterance/question so Gemini
 * always answers the current question instead of drifting back to older history.
 */
export function buildGeminiPrompt(params: {
  mode: AiQueryMode;
  userPrompt: string;
  systemContext: string;
  recentTranscripts: TranscriptEntry[];
  hasScreenshot: boolean;
}): BuiltPrompt {
  const trimmedContext = params.systemContext.slice(0, MAX_CONTEXT_CHARS).trim();

  const cleaned = params.recentTranscripts
    .map((entry) => ({
      speaker: entry.speaker,
      text: entry.text.trim(),
    }))
    .filter((e) => e.text.length > 0);

  // Pick the very latest utterance as the active turn (if the newest 2 lines include an
  // interviewer line right before a brief candidate filler, still prefer the newest interviewer
  // turn only if it's within the last 2 lines; otherwise always use the newest utterance).
  let currentTurnIndex = cleaned.length - 1;
  if (cleaned.length >= 2 && cleaned[cleaned.length - 1].speaker === 'candidate') {
    const prev = cleaned[cleaned.length - 2];
    if (prev.speaker === 'interviewer' && cleaned[cleaned.length - 1].text.split(/\s+/).length <= 5) {
      currentTurnIndex = cleaned.length - 2;
    }
  }

  const currentUtterance =
    currentTurnIndex >= 0
      ? `[${cleaned[currentTurnIndex].speaker.toUpperCase()}]: ${cleaned[currentTurnIndex].text}`
      : '';

  const historyLines: string[] = [];
  let runningLen = 0;
  // Include only a short bounded background window BEFORE the current utterance
  const historySlice = cleaned.slice(0, Math.max(0, currentTurnIndex)).slice(-8);
  for (let i = historySlice.length - 1; i >= 0; i -= 1) {
    const entry = historySlice[i];
    const line = `[${entry.speaker.toUpperCase()}]: ${entry.text}`;
    if (runningLen + line.length > MAX_HISTORY_CHARS) break;
    historyLines.unshift(line);
    runningLen += line.length + 1;
  }

  const hasExplicitPrompt = params.userPrompt.trim().length > 0;
  const userTask = params.userPrompt.trim() || defaultPromptForMode(params.mode);

  const systemInstruction = [
    'You are a real-time desktop interview & meeting copilot.',
    MODE_INSTRUCTIONS[params.mode],
    'CRITICAL FOCUS RULE: Always answer ONLY the CURRENT QUESTION / CURRENT REQUEST. Treat Earlier Conversation History strictly as secondary context and NEVER re-answer an older question.',
    'Keep formatting scannable for a small overlay window. Never add filler disclaimers.',
    trimmedContext ? `\nBackground Context:\n${trimmedContext}` : '',
  ]
    .filter(Boolean)
    .join('\n');

  const sections: string[] = [];
  if (historyLines.length > 0) {
    sections.push(
      'Earlier Conversation History (background only — do NOT answer old questions from here):',
      historyLines.join('\n'),
      ''
    );
  }

  if (currentUtterance) {
    sections.push('CURRENT LATEST UTTERANCE (focus here):', currentUtterance, '');
  } else {
    sections.push('Live Transcript: (No speech captured yet.)', '');
  }

  sections.push(
    hasExplicitPrompt
      ? `CURRENT USER REQUEST (${params.mode} — answer this directly): ${userTask}`
      : `Request (${params.mode}): ${userTask}`
  );

  if (params.hasScreenshot) {
    sections.push('(A current screen capture is attached.)');
  }

  const userText = sections.join('\n');

  const estimatedInputTokens =
    Math.ceil((systemInstruction.length + userText.length) / 4) +
    (params.hasScreenshot ? 260 : 0);

  return {
    systemInstruction,
    userText,
    transcriptDigest: [...historyLines.slice(-3), currentUtterance].filter(Boolean).join('|'),
    estimatedInputTokens,
  };
}

function defaultPromptForMode(mode: AiQueryMode): string {
  switch (mode) {
    case 'quick_answer':
      return 'Answer ONLY the CURRENT LATEST UTTERANCE concisely.';
    case 'explain_code':
      return 'Explain what is on my screen and how to solve or improve it.';
    case 'follow_up':
      return 'Give me 2-3 insightful follow-up questions about the current topic.';
    case 'custom':
      return 'Help me respond effectively right now.';
  }
}
