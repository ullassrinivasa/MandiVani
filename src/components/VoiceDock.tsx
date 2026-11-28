import React, { useEffect, useRef, useState } from 'react';
import { Mic, Square, Send, Loader2, Sparkles, X } from 'lucide-react';

interface VoiceDockProps {
  isListening: boolean;
  isProcessing: boolean;
  vadLevel: number;
  rawError?: string | null;
  onClearError?: () => void;
  onToggleListen: () => void;
  onSubmitText: (text: string) => void;
}

type InputMode = 'wispr' | 'mic';

const MODE_KEY = 'mandivani_voice_input_mode_v1';

export default function VoiceDock({
  isListening,
  isProcessing,
  vadLevel,
  rawError,
  onClearError,
  onToggleListen,
  onSubmitText,
}: VoiceDockProps) {
  const [mode, setMode] = useState<InputMode>(() => {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      return saved === 'mic' ? 'mic' : 'wispr';
    } catch {
      return 'wispr';
    }
  });
  const [textInput, setTextInput] = useState('');
  const [autoSendDictation, setAutoSendDictation] = useState(true);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const prevLenRef = useRef(0);
  const autoTimerRef = useRef<number | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // ignore storage errors
    }
    if (mode === 'wispr') {
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [mode]);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
      }
    };
  }, []);

  const submitNow = (val: string) => {
    const trimmed = val.trim();
    if (!trimmed || isProcessing) return;
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    prevLenRef.current = 0;
    setTextInput('');
    onSubmitText(trimmed);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value;
    const delta = next.length - prevLenRef.current;
    prevLenRef.current = next.length;
    setTextInput(next);

    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }

    if (autoSendDictation && delta >= 4 && next.trim().length >= 3 && !isProcessing) {
      autoTimerRef.current = window.setTimeout(() => {
        submitNow(next);
      }, 750);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitNow(textInput);
    }
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitNow(textInput);
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 flex justify-center pointer-events-none">
      <div className="w-full max-w-[480px] bg-[#FAF7EE]/95 backdrop-blur-md border-t border-[#CBD5E1] px-4 py-2.5 pointer-events-auto space-y-2">
        {/* Mode Switcher */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex p-0.5 rounded-lg bg-[#E7E2D3] border border-[#CBD5E1]">
            <button
              type="button"
              onClick={() => setMode('wispr')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                mode === 'wispr'
                  ? 'bg-[#14532D] text-white'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Wispr Flow / Type
            </button>
            <button
              type="button"
              onClick={() => setMode('mic')}
              className={`min-h-[34px] px-3 rounded-md text-xs font-bold transition-colors whitespace-nowrap ${
                mode === 'mic'
                  ? 'bg-[#14532D] text-white'
                  : 'text-[#57534E] hover:text-[#1C1917]'
              }`}
            >
              Browser Mic
            </button>
          </div>

          {mode === 'wispr' && (
            <label className="flex items-center gap-1.5 text-[11px] font-bold text-[#14532D] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoSendDictation}
                onChange={(e) => setAutoSendDictation(e.target.checked)}
                className="w-4 h-4 accent-[#14532D] rounded"
              />
              Auto-send dictation
            </label>
          )}
        </div>

        {mode === 'wispr' ? (
          <form onSubmit={handleFormSubmit} className="flex items-end gap-2">
            <div className="flex-1 relative">
              <textarea
                ref={inputRef}
                rows={2}
                value={textInput}
                onChange={handleChange}
                onKeyDown={handleKeyDown}
                disabled={isProcessing}
                placeholder="Focus here & dictate with Wispr Flow (Kannada / Kanglish / English)..."
                className="w-full rounded-xl border-2 border-[#14532D] bg-white px-3 py-2 text-sm font-medium text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:ring-2 focus:ring-[#BBF7D0] resize-none"
              />
            </div>
            <button
              type="submit"
              disabled={isProcessing || !textInput.trim()}
              aria-label="Parse dictated command"
              className="h-[56px] min-w-[56px] px-4 rounded-xl bg-[#14532D] text-white font-bold text-xs flex flex-col items-center justify-center gap-0.5 shadow-[0_3px_0_0_#003B1B] disabled:opacity-50"
            >
              {isProcessing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Send</span>
                </>
              )}
            </button>
          </form>
        ) : (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isProcessing}
              onClick={onToggleListen}
              className={`flex-1 h-[56px] rounded-full px-5 flex items-center justify-between transition-all font-bold text-white ${
                isListening
                  ? 'bg-[#15803D] shadow-[0_0_0_4px_#BBF7D0,0_6px_16px_-2px_rgba(20,83,45,0.25)]'
                  : 'bg-[#14532D] shadow-[0_3px_0_0_#003B1B] active:scale-[0.99]'
              } disabled:opacity-60`}
            >
              <div className="flex items-center gap-3 min-w-0">
                {isProcessing ? (
                  <Loader2 className="w-5 h-5 animate-spin shrink-0" />
                ) : isListening ? (
                  <Square className="w-5 h-5 fill-current shrink-0" />
                ) : (
                  <Mic className="w-5 h-5 shrink-0" />
                )}
                <div className="text-left leading-tight truncate">
                  <div className="text-sm font-bold truncate">
                    {isProcessing
                      ? 'ಅರ್ಥಮಾಡಿಕೊಳ್ಳುತ್ತಿದೆ...'
                      : isListening
                      ? 'ಕೇಳುತ್ತಿದೆ... ನಿಲ್ಲಿಸಲು ಒತ್ತಿ'
                      : 'ಮಾತನಾಡಿ / Tap to Speak'}
                  </div>
                  <div className="text-[11px] font-medium text-[#BBF7D0] truncate">
                    {isProcessing
                      ? 'Extracting JSON...'
                      : isListening
                      ? 'Listening now'
                      : 'Create · Correct · Confirm'}
                  </div>
                </div>
              </div>

              {isListening && (
                <div className="flex items-center gap-1 h-5 shrink-0 ml-2">
                  {[0.45, 0.85, 1, 0.65].map((mult, idx) => (
                    <span
                      key={idx}
                      style={{
                        height: `${Math.min(20, Math.max(5, vadLevel * 220 * mult))}px`,
                      }}
                      className="w-1.5 rounded-full bg-[#BBF7D0] transition-all duration-75"
                    />
                  ))}
                </div>
              )}
            </button>

            <button
              type="button"
              onClick={() => setMode('wispr')}
              className="h-[52px] px-3 rounded-full border border-[#CBD5E1] bg-white text-[#14532D] text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Wispr
            </button>
          </div>
        )}

        {/* Raw Error Box Under Mic / Dictation */}
        {rawError && (
          <div
            role="alert"
            className="rounded-xl bg-[#FEF2F2] border border-[#DC2626] px-3 py-2 text-xs text-[#991B1B] font-mono whitespace-pre-wrap break-words max-h-28 overflow-y-auto flex items-start justify-between gap-2"
          >
            <span>{rawError}</span>
            {onClearError && (
              <button
                type="button"
                onClick={onClearError}
                aria-label="Dismiss error"
                className="p-1 text-[#991B1B] shrink-0"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
