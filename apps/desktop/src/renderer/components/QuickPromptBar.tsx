import { useState, type FormEvent } from 'react';
import { Camera, Sparkles, MessageSquarePlus, Send } from 'lucide-react';
import type { AiQueryMode } from '@cluelyclo/shared';

interface QuickPromptBarProps {
  disabled: boolean;
  onTriggerQuery: (opts: {
    mode: AiQueryMode;
    prompt: string;
    includeScreen: boolean;
    preferDeepModel?: boolean;
  }) => void;
}

export function QuickPromptBar({ disabled, onTriggerQuery }: QuickPromptBarProps) {
  const [customPrompt, setCustomPrompt] = useState('');
  const [includeScreen, setIncludeScreen] = useState(false);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (disabled) return;
    onTriggerQuery({
      mode: customPrompt.trim() ? 'custom' : 'quick_answer',
      prompt: customPrompt.trim(),
      includeScreen,
    });
    setCustomPrompt('');
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="icon-btn"
          disabled={disabled}
          onClick={() =>
            onTriggerQuery({ mode: 'quick_answer', prompt: '', includeScreen: false })
          }
        >
          <Sparkles size={12} />
          Quick Answer
        </button>

        <button
          type="button"
          className="icon-btn"
          disabled={disabled}
          onClick={() =>
            onTriggerQuery({
              mode: 'explain_code',
              prompt: '',
              includeScreen: true,
              preferDeepModel: true,
            })
          }
        >
          <Camera size={12} />
          Screen + Code
        </button>

        <button
          type="button"
          className="icon-btn"
          disabled={disabled}
          onClick={() =>
            onTriggerQuery({ mode: 'follow_up', prompt: '', includeScreen: false })
          }
        >
          <MessageSquarePlus size={12} />
          Follow-ups
        </button>

        <button
          type="button"
          className={`icon-btn ${includeScreen ? 'active' : ''}`}
          onClick={() => setIncludeScreen((prev) => !prev)}
          title="Attach compressed screenshot to custom prompts"
        >
          <Camera size={12} />
          {includeScreen ? 'Screen ON' : 'Screen OFF'}
        </button>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', gap: 6 }}>
        <input
          className="text-input"
          placeholder="Ask Gemini about the call or screen..."
          value={customPrompt}
          onChange={(e) => setCustomPrompt(e.target.value)}
        />
        <button type="submit" className="primary-btn" disabled={disabled}>
          <Send size={13} />
        </button>
      </form>
    </div>
  );
}
