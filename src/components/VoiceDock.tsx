import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Loader2,
  Sparkles,
  ExternalLink,
  Link2,
  X,
  Check,
  Mic,
  Square,
  FileText,
} from 'lucide-react';
import { normalizeWisprFlowUrl } from '../utils/storage';
import { SAMPLE_MANDI_UTTERANCE } from '../lib/offlineParser';

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      0: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => BrowserSpeechRecognition;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

interface VoiceDockProps {
  isProcessing: boolean;
  wisprFlowUrl?: string;
  onSaveWisprFlowUrl: (url: string) => void;
  rawError?: string | null;
  onClearError?: () => void;
  onSubmitText: (text: string) => void;
}

export default function VoiceDock({
  isProcessing,
  wisprFlowUrl = '',
  onSaveWisprFlowUrl,
  rawError,
  onClearError,
  onSubmitText,
}: VoiceDockProps) {
  const [textInput, setTextInput] = useState('');
  const [autoSendDictation, setAutoSendDictation] = useState(true);
  const [editingLink, setEditingLink] = useState(false);
  const [linkDraft, setLinkDraft] = useState(wisprFlowUrl);
  const [linkError, setLinkError] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [micNotice, setMicNotice] = useState<string | null>(null);

  const inputRef = useRef<HTMLTextAreaElement | null>(null);
  const prevLenRef = useRef(0);
  const autoTimerRef = useRef<number | null>(null);
  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);

  const speechAvailable = Boolean(getSpeechRecognitionCtor());
  const safeUrl = normalizeWisprFlowUrl(wisprFlowUrl);
  const isHttpUrl = /^https?:\/\//i.test(safeUrl);

  useEffect(() => {
    setLinkDraft(wisprFlowUrl || '');
  }, [wisprFlowUrl]);

  useEffect(() => {
    return () => {
      if (autoTimerRef.current !== null) {
        window.clearTimeout(autoTimerRef.current);
      }
      try {
        recognitionRef.current?.stop();
      } catch {
        // Ignore cleanup stop errors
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

  const handleLoadSample = () => {
    if (autoTimerRef.current !== null) {
      window.clearTimeout(autoTimerRef.current);
      autoTimerRef.current = null;
    }
    prevLenRef.current = SAMPLE_MANDI_UTTERANCE.length;
    setTextInput(SAMPLE_MANDI_UTTERANCE);
    setMicNotice(null);
    setTimeout(() => inputRef.current?.focus(), 40);
  };

  const toggleBrowserMic = () => {
    setMicNotice(null);
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicNotice('Browser speech recognition unavailable — type or paste in the text box beside the mic.');
      inputRef.current?.focus();
      return;
    }

    try {
      const rec = new Ctor();
      rec.lang = 'en-IN';
      rec.interimResults = true;
      rec.continuous = false;
      let latestTranscript = '';

      rec.onresult = (ev) => {
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < ev.results.length; i += 1) {
          combined += ev.results[i][0].transcript;
          if (ev.results[i].isFinal) hasFinal = true;
        }
        latestTranscript = combined.trim();
        prevLenRef.current = latestTranscript.length;
        setTextInput(latestTranscript);
        if (hasFinal && autoSendDictation && latestTranscript && !isProcessing) {
          try {
            rec.stop();
          } catch {
            // ignore
          }
          setIsListening(false);
          submitNow(latestTranscript);
        }
      };

      rec.onerror = (ev) => {
        setIsListening(false);
        const reason = ev?.error === 'not-allowed'
          ? 'Microphone permission denied — use the text input beside the mic.'
          : 'Browser speech recognition unavailable here — use the text input beside the mic.';
        setMicNotice(reason);
        inputRef.current?.focus();
      };

      rec.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = rec;
      rec.start();
      setIsListening(true);
    } catch {
      setIsListening(false);
      setMicNotice('Browser speech recognition failed to start — type in the text box beside the mic.');
      inputRef.current?.focus();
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

  const handleSaveLink = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = linkDraft.trim();
    if (!raw) {
      onSaveWisprFlowUrl('');
      setLinkError('');
      setEditingLink(false);
      return;
    }
    const normalized = normalizeWisprFlowUrl(raw);
    if (!normalized) {
      setLinkError('Enter a valid https://, http://, or wisprflow:// link.');
      return;
    }
    onSaveWisprFlowUrl(normalized);
    setLinkError('');
    setEditingLink(false);
    setTimeout(() => inputRef.current?.focus(), 60);
  };

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 flex justify-center pointer-events-none">
      <div className="w-full max-w-[480px] bg-[#FAF7EE]/95 backdrop-blur-md border-t border-[#CBD5E1] px-4 py-2.5 pointer-events-auto space-y-2">
        {/* Top Row: Wispr Flow AI Launch Link + Edit Link + Load sample + Auto-send */}
        <div className="flex items-center justify-between gap-1.5 flex-wrap">
          <div className="flex items-center gap-1.5 min-w-0 flex-1">
            {safeUrl ? (
              <a
                href={safeUrl}
                target={isHttpUrl ? '_blank' : undefined}
                rel={isHttpUrl ? 'noopener noreferrer' : undefined}
                onClick={() => setTimeout(() => inputRef.current?.focus(), 80)}
                className="min-h-[34px] px-2.5 rounded-full bg-[#14532D] text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-[0_2px_0_0_#003B1B] active:scale-[0.99] transition-transform min-w-0 truncate"
              >
                <Sparkles className="w-3 h-3 text-[#BBF7D0] shrink-0" />
                <span className="truncate">Wispr Flow AI</span>
                <ExternalLink className="w-3 h-3 text-[#BBF7D0] shrink-0" />
              </a>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setLinkDraft('');
                  setLinkError('');
                  setEditingLink(true);
                }}
                className="min-h-[34px] px-2.5 rounded-full bg-[#14532D] text-white text-[11px] font-bold inline-flex items-center gap-1 shadow-[0_2px_0_0_#003B1B] truncate"
              >
                <Link2 className="w-3 h-3 text-[#BBF7D0] shrink-0" />
                <span className="truncate">Wispr Flow Link</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setLinkDraft(wisprFlowUrl || '');
                setLinkError('');
                setEditingLink((prev) => !prev);
              }}
              aria-label="Configure Wispr Flow AI link"
              title="Set or change Wispr Flow AI link"
              className="min-h-[34px] min-w-[34px] px-1.5 rounded-full border border-[#CBD5E1] bg-white text-[#14532D] flex items-center justify-center shrink-0"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleLoadSample}
              disabled={isProcessing}
              className="min-h-[34px] px-2.5 rounded-full border border-[#14532D] bg-[#F0FDF4] text-[#14532D] text-[11px] font-bold inline-flex items-center gap-1 shrink-0"
            >
              <FileText className="w-3 h-3 shrink-0" />
              <span>Load sample</span>
            </button>
          </div>

          <label className="flex items-center gap-1 text-[11px] font-bold text-[#14532D] cursor-pointer select-none shrink-0">
            <input
              type="checkbox"
              checked={autoSendDictation}
              onChange={(e) => setAutoSendDictation(e.target.checked)}
              className="w-3.5 h-3.5 accent-[#14532D] rounded"
            />
            Auto-send
          </label>
        </div>

        {/* Inline Wispr Flow AI Link Setup */}
        {editingLink && (
          <form
            onSubmit={handleSaveLink}
            className="rounded-xl bg-white border-[1.5px] border-[#14532D] p-2.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-[#14532D]">
                Wispr Flow AI Link (Web URL or App Link)
              </span>
              <button
                type="button"
                onClick={() => setEditingLink(false)}
                aria-label="Close link editor"
                className="p-1 text-[#57534E]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                autoFocus
                value={linkDraft}
                onChange={(e) => setLinkDraft(e.target.value)}
                placeholder="https://wisprflow.ai or wisprflow://..."
                className="flex-1 min-h-[38px] rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] px-2.5 text-xs font-mono font-semibold text-[#1C1917]"
              />
              <button
                type="submit"
                className="min-h-[38px] px-3 rounded-lg bg-[#14532D] text-white text-xs font-bold inline-flex items-center gap-1 shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                Save
              </button>
            </div>
            {linkError && (
              <div className="text-[11px] font-bold text-[#991B1B]">{linkError}</div>
            )}
          </form>
        )}

        {/* Mic + Text Input Fallback + Send */}
        <form onSubmit={handleFormSubmit} className="flex items-end gap-2">
          <button
            type="button"
            onClick={toggleBrowserMic}
            disabled={isProcessing}
            aria-label={isListening ? 'Stop voice recognition' : 'Start browser microphone'}
            title={
              speechAvailable
                ? 'Speak using Chrome Web Speech API'
                : 'Browser speech recognition unavailable — use text box beside'
            }
            className={`h-[56px] min-w-[52px] px-2.5 rounded-xl font-bold text-[11px] flex flex-col items-center justify-center gap-0.5 shrink-0 transition-colors ${
              isListening
                ? 'bg-[#DC2626] text-white shadow-[0_0_0_3px_#FECACA]'
                : speechAvailable
                ? 'bg-[#14532D] text-white shadow-[0_3px_0_0_#003B1B]'
                : 'bg-[#E2E8F0] text-[#475569] border border-[#CBD5E1]'
            }`}
          >
            {isListening ? (
              <>
                <Square className="w-4 h-4 fill-current" />
                <span>Stop</span>
              </>
            ) : (
              <>
                <Mic className="w-4 h-4" />
                <span>{speechAvailable ? 'Mic' : 'No Mic'}</span>
              </>
            )}
          </button>

          <div className="flex-1 relative">
            <textarea
              ref={inputRef}
              rows={2}
              value={textInput}
              onChange={handleChange}
              onKeyDown={handleKeyDown}
              disabled={isProcessing}
              placeholder="Type or dictate mandi command (Kannada / Hindi / English)..."
              className="w-full rounded-xl border-2 border-[#14532D] bg-white px-3 py-2 text-sm font-medium text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:ring-2 focus:ring-[#BBF7D0] resize-none"
            />
          </div>

          <button
            type="submit"
            disabled={isProcessing || !textInput.trim()}
            aria-label="Parse dictated command"
            className="h-[56px] min-w-[56px] px-3.5 rounded-xl bg-[#14532D] text-white font-bold text-xs flex flex-col items-center justify-center gap-0.5 shadow-[0_3px_0_0_#003B1B] disabled:opacity-50 shrink-0"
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

        {micNotice && (
          <div className="rounded-lg bg-[#FEF3C7] border border-[#D97706] px-2.5 py-1.5 text-[11px] font-bold text-[#92400E] flex items-center justify-between gap-2">
            <span>{micNotice}</span>
            <button
              type="button"
              onClick={() => setMicNotice(null)}
              aria-label="Dismiss mic notice"
              className="p-0.5 shrink-0"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Raw Error Box Under Dictation */}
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
