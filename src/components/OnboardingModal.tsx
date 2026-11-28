import React, { useEffect, useRef, useState } from 'react';
import { Volume2, Store, Mic, Square, Loader2, X, CheckCircle2 } from 'lucide-react';
import type { CommissionType, MerchantSettings } from '../types/mandi';
import { speakText } from '../utils/ttsClient';
import { MandiVoiceRecorder } from '../utils/vadRecorder';
import { normalizeWisprFlowUrl } from '../utils/storage';

interface OnboardingModalProps {
  initialSettings: MerchantSettings;
  onComplete: (settings: MerchantSettings) => void;
}

export default function OnboardingModal({ initialSettings, onComplete }: OnboardingModalProps) {
  const [form, setForm] = useState<{
    shopName: string;
    licenseNumber: string;
    yardName: string;
    commissionType: CommissionType;
    defaultCommissionPercent: number | string;
    flatPerQuintal: number | string;
    cessPercent: number | string;
    warningThresholdPercent: number | string;
    wisprFlowUrl: string;
  }>({
    shopName: initialSettings.shopName || '',
    licenseNumber: initialSettings.licenseNumber || '',
    yardName: initialSettings.yardName || '',
    commissionType: initialSettings.commissionType || 'percent',
    defaultCommissionPercent: initialSettings.defaultCommissionPercent ?? 2,
    flatPerQuintal: initialSettings.flatPerQuintal ?? 25,
    cessPercent: initialSettings.cessPercent ?? 0.6,
    warningThresholdPercent: initialSettings.warningThresholdPercent ?? 5,
    wisprFlowUrl: initialSettings.wisprFlowUrl || '',
  });

  const [listening, setListening] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [voiceNotice, setVoiceNotice] = useState('');
  const [formError, setFormError] = useState('');
  const [typeFallback, setTypeFallback] = useState('');
  const recorderRef = useRef<MandiVoiceRecorder | null>(null);

  const promptByVoice = () => {
    speakText(
      'ಮಂಡಿವಾಣಿಗೆ ಸ್ವಾಗತ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಅಂಗಡಿ ಹೆಸರು, ಲೈಸೆನ್ಸ್ ಸಂಖ್ಯೆ, ಎಪಿಎಂಸಿ ಯಾರ್ಡ್, ದಲ್ಲಾಳಿ ಶೇಕಡಾ ಅಥವಾ ಕ್ವಿಂಟಾಲ್ ದರ, ಮತ್ತು ಸೆಸ್ ಹೇಳಿ.',
      'kn-IN'
    );
  };

  useEffect(() => {
    promptByVoice();
  }, []);

  const applyExtractedSetup = (data: Partial<MerchantSettings>) => {
    const filled: string[] = [];
    const commPct =
      data.defaultCommissionPercent !== null &&
      data.defaultCommissionPercent !== undefined &&
      !Number.isNaN(Number(data.defaultCommissionPercent))
        ? Number(data.defaultCommissionPercent)
        : null;
    const flatQtl =
      data.flatPerQuintal !== null &&
      data.flatPerQuintal !== undefined &&
      !Number.isNaN(Number(data.flatPerQuintal))
        ? Number(data.flatPerQuintal)
        : null;
    const cessPct =
      data.cessPercent !== null &&
      data.cessPercent !== undefined &&
      !Number.isNaN(Number(data.cessPercent))
        ? Number(data.cessPercent)
        : null;

    if (data.shopName) filled.push('Shop Name');
    if (data.licenseNumber) filled.push('License');
    if (data.yardName) filled.push('Yard');
    if (commPct !== null || flatQtl !== null) filled.push('Commission');
    if (cessPct !== null) filled.push('Cess');

    setForm((prev) => ({
      ...prev,
      ...(data.shopName ? { shopName: String(data.shopName) } : {}),
      ...(data.licenseNumber ? { licenseNumber: String(data.licenseNumber) } : {}),
      ...(data.yardName ? { yardName: String(data.yardName) } : {}),
      ...(data.commissionType === 'flat_per_quintal' || data.commissionType === 'percent'
        ? { commissionType: data.commissionType }
        : flatQtl !== null && commPct === null
        ? { commissionType: 'flat_per_quintal' as CommissionType }
        : {}),
      ...(commPct !== null ? { defaultCommissionPercent: commPct } : {}),
      ...(flatQtl !== null ? { flatPerQuintal: flatQtl } : {}),
      ...(cessPct !== null ? { cessPercent: cessPct } : {}),
    }));

    if (filled.length > 0) {
      setFormError('');
      setVoiceNotice(`Auto-filled: ${filled.join(', ')}. Review and tap Save & Start.`);
    } else {
      setVoiceNotice('Could not detect shop setup fields. Try mentioning Shop Name, Yard, and Commission %.');
    }
  };

  const toggleVoiceFill = async () => {
    setVoiceError('');
    setVoiceNotice('');
    if (listening) {
      setListening(false);
      setParsing(true);
      try {
        if (!recorderRef.current) return;
        const { audioBase64, mimeType } = await recorderRef.current.stop();
        const res = await fetch('/api/parse-onboarding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ audioBase64, mimeType }),
        });
        const rawBody = await res.text();
        let data: Partial<MerchantSettings> & {
          error?: string;
          rawModelText?: string;
          keyMissing?: boolean;
          message?: string;
        };
        try {
          data = JSON.parse(rawBody);
        } catch {
          throw new Error(`HTTP ${res.status} non-JSON response: ${rawBody}`);
        }
        if (data.keyMissing) {
          setVoiceNotice(
            'Gemini key not set — please fill Shop Name below and tap Save & Start.'
          );
          return;
        }
        if (!res.ok) {
          throw new Error(
            [data.error || `HTTP ${res.status}`, data.rawModelText ? `Raw: ${data.rawModelText}` : '']
              .filter(Boolean)
              .join('\n')
          );
        }
        applyExtractedSetup(data);
      } catch (err) {
        setVoiceError(err instanceof Error ? err.message : String(err));
      } finally {
        setParsing(false);
      }
      return;
    }

    try {
      const rec = new MandiVoiceRecorder();
      recorderRef.current = rec;
      await rec.start();
      setListening(true);
    } catch (err) {
      setVoiceError(`Microphone error: ${err instanceof Error ? err.message : String(err)}`);
    }
  };

  const handleParseTypedSetup = async () => {
    if (!typeFallback.trim() || parsing) return;
    setParsing(true);
    setVoiceError('');
    setVoiceNotice('');
    try {
      const res = await fetch('/api/parse-onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: typeFallback.trim() }),
      });
      const rawBody = await res.text();
      let data: Partial<MerchantSettings> & {
        error?: string;
        rawModelText?: string;
        keyMissing?: boolean;
        message?: string;
      };
      try {
        data = JSON.parse(rawBody);
      } catch {
        throw new Error(`HTTP ${res.status} non-JSON response: ${rawBody}`);
      }
      if (data.keyMissing) {
        setVoiceNotice(
          'Gemini key not set — please enter your Shop Name below and tap Save & Start.'
        );
        return;
      }
      if (!res.ok) {
        throw new Error(
          [data.error || `HTTP ${res.status}`, data.rawModelText ? `Raw: ${data.rawModelText}` : '']
            .filter(Boolean)
            .join('\n')
        );
      }
      applyExtractedSetup(data);
      setTypeFallback('');
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : String(err));
    } finally {
      setParsing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.shopName.trim()) {
      setFormError('Please enter your Shop Name (ಅಂಗಡಿ ಹೆಸರು) to continue.');
      return;
    }
    setFormError('');
    onComplete({
      ...initialSettings,
      shopName: form.shopName.trim(),
      licenseNumber: form.licenseNumber.trim(),
      yardName: form.yardName.trim(),
      commissionType: form.commissionType,
      defaultCommissionPercent: Number(form.defaultCommissionPercent) || 0,
      flatPerQuintal: Number(form.flatPerQuintal) || 0,
      cessPercent: Number(form.cessPercent) || 0,
      warningThresholdPercent: Number(form.warningThresholdPercent) || 5,
      wisprFlowUrl: normalizeWisprFlowUrl(form.wisprFlowUrl),
      onboarded: true,
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1C1917]/60 flex items-end sm:items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-[448px] rounded-2xl bg-white border-2 border-[#14532D] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <Store className="w-6 h-6 text-[#14532D] shrink-0" />
            <div>
              <h2 className="text-lg font-bold text-[#14532D]">
                ಅಂಗಡಿ ನೋಂದಣಿ / Merchant Setup
              </h2>
              <p className="text-xs text-[#57534E]">
                Set your own commission rate — nothing is hardcoded.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={promptByVoice}
            aria-label="Replay voice instructions"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-[#F0FDF4] border border-[#BBF7D0] text-[#14532D]"
          >
            <Volume2 className="w-5 h-5" />
          </button>
        </div>

        <button
          type="button"
          disabled={parsing}
          onClick={toggleVoiceFill}
          className={`w-full min-h-[52px] rounded-full px-4 flex items-center justify-center gap-2.5 text-sm font-bold text-white ${
            listening
              ? 'bg-[#15803D] shadow-[0_0_0_4px_#BBF7D0]'
              : 'bg-[#14532D]'
          }`}
        >
          {parsing ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : listening ? (
            <Square className="w-5 h-5 fill-current" />
          ) : (
            <Mic className="w-5 h-5" />
          )}
          {parsing
            ? 'Filling details...'
            : listening
            ? 'Tap to Stop Speaking'
            : 'ಮಾತನಾಡಿ ವಿವರ ತುಂಬಿ / Speak Shop Details'}
        </button>

        <div className="flex gap-2">
          <input
            type="text"
            autoFocus
            value={typeFallback}
            onChange={(e) => setTypeFallback(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleParseTypedSetup();
              }
            }}
            placeholder='Dictate via Wispr Flow or type: "Sri Lakshmi Traders, Yeshwanthpur, 2.5%"'
            className="flex-1 min-h-[48px] rounded-lg border-[1.5px] border-[#14532D] px-3 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-[#BBF7D0]"
          />
          <button
            type="button"
            disabled={parsing || !typeFallback.trim()}
            onClick={handleParseTypedSetup}
            className="min-h-[48px] px-3 rounded-lg bg-[#F0FDF4] border border-[#14532D] text-[#14532D] text-xs font-bold disabled:opacity-50 whitespace-nowrap"
          >
            Auto-Fill
          </button>
        </div>

        {voiceError && (
          <div
            role="alert"
            className="rounded-lg bg-[#FEF2F2] border border-[#DC2626] px-3 py-2 text-xs font-mono text-[#991B1B] whitespace-pre-wrap break-words flex items-start justify-between gap-2"
          >
            <span>{voiceError}</span>
            <button
              type="button"
              onClick={() => setVoiceError('')}
              aria-label="Dismiss error"
              className="p-0.5 text-[#991B1B] shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {voiceNotice && !voiceError && (
          <div className="rounded-lg bg-[#F0FDF4] border border-[#14532D] px-3 py-2 text-xs font-bold text-[#14532D] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{voiceNotice}</span>
          </div>
        )}

        {formError && (
          <div className="rounded-lg bg-[#FEF2F2] border border-[#DC2626] px-3 py-2 text-xs font-bold text-[#991B1B]">
            {formError}
          </div>
        )}

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-[#1C1917] mb-1">
              ಅಂಗಡಿ ಹೆಸರು / Shop Name *
            </label>
            <input
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              placeholder="e.g., Sri Lakshmi Traders"
              className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-base font-semibold"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-xs font-bold text-[#1C1917] mb-1">
                ಲೈಸೆನ್ಸ್ / License No
              </label>
              <input
                value={form.licenseNumber}
                onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                placeholder="APMC-2026-104"
                className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-sm font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[#1C1917] mb-1">
                ಯಾರ್ಡ್ / APMC Yard
              </label>
              <input
                value={form.yardName}
                onChange={(e) => setForm({ ...form, yardName: e.target.value })}
                placeholder="e.g., Yeshwanthpur"
                className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-sm font-semibold"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[#1C1917] mb-1">
              ದಲ್ಲಾಳಿ ಮಾದರಿ / Commission Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setForm({ ...form, commissionType: 'percent' })}
                className={`min-h-[44px] rounded-lg border text-xs font-bold ${
                  form.commissionType === 'percent'
                    ? 'border-[#14532D] bg-[#F0FDF4] text-[#14532D]'
                    : 'border-[#CBD5E1] text-[#57534E]'
                }`}
              >
                Percentage (%)
              </button>
              <button
                type="button"
                onClick={() => setForm({ ...form, commissionType: 'flat_per_quintal' })}
                className={`min-h-[44px] rounded-lg border text-xs font-bold ${
                  form.commissionType === 'flat_per_quintal'
                    ? 'border-[#14532D] bg-[#F0FDF4] text-[#14532D]'
                    : 'border-[#CBD5E1] text-[#57534E]'
                }`}
              >
                Flat ₹ / Quintal
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {form.commissionType === 'percent' ? (
              <div>
                <label className="block text-xs font-bold text-[#1C1917] mb-1">
                  ದಲ್ಲಾಳಿ / Commission (%)
                </label>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  value={form.defaultCommissionPercent}
                  onChange={(e) =>
                    setForm({ ...form, defaultCommissionPercent: e.target.value })
                  }
                  className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-base font-bold font-mono tabular-nums"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-bold text-[#1C1917] mb-1">
                  ದಲ್ಲಾಳಿ / Flat ₹ per Qtl
                </label>
                <input
                  type="number"
                  step="1"
                  min="0"
                  value={form.flatPerQuintal}
                  onChange={(e) => setForm({ ...form, flatPerQuintal: e.target.value })}
                  className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-base font-bold font-mono tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#1C1917] mb-1">
                ಸೆಸ್ / APMC Cess (%)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={form.cessPercent}
                onChange={(e) => setForm({ ...form, cessPercent: e.target.value })}
                className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-base font-bold font-mono tabular-nums"
              />
            </div>
          </div>
          <p className="text-[11px] text-[#57534E]">
            APMC Cess (%) is included within your Dallali fee (not charged separately).
          </p>

          <div>
            <label className="block text-xs font-bold text-[#1C1917] mb-1">
              Wispr Flow AI Link (Optional Voice App / URL)
            </label>
            <input
              type="text"
              value={form.wisprFlowUrl}
              onChange={(e) => setForm({ ...form, wisprFlowUrl: e.target.value })}
              placeholder="https://wisprflow.ai or wisprflow://..."
              className="w-full min-h-[44px] rounded-lg border border-[#CBD5E1] px-3 text-xs font-mono font-semibold"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full min-h-[52px] rounded-xl bg-[#14532D] text-white font-bold text-base shadow-[0_3px_0_0_#003B1B]"
        >
          ಉಳಿಸಿ ಮತ್ತು ಪ್ರಾರಂಭಿಸಿ / Save & Start
        </button>
      </form>
    </div>
  );
}
