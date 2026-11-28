import React, { useState } from 'react';
import { X, Save } from 'lucide-react';
import type { CommissionType, MerchantSettings } from '../types/mandi';
import { MANDI_CROPS } from '../data/mandiVocabulary';
import { normalizeWisprFlowUrl } from '../utils/storage';

interface SettingsModalProps {
  settings: MerchantSettings;
  onSave: (updated: MerchantSettings) => void;
  onClose: () => void;
}

export default function SettingsModal({ settings, onSave, onClose }: SettingsModalProps) {
  const [form, setForm] = useState<{
    shopName: string;
    licenseNumber: string;
    yardName: string;
    commissionType: CommissionType;
    defaultCommissionPercent: number | string;
    flatPerQuintal: number | string;
    cessPercent: number | string;
    warningThresholdPercent: number | string;
    cropCommissions: Record<string, number>;
    wisprFlowUrl: string;
  }>({
    ...settings,
    wisprFlowUrl: settings.wisprFlowUrl || '',
  });

  const updateCropRate = (cropKey: string, val: string) => {
    const next = { ...(form.cropCommissions || {}) };
    if (val === '') {
      delete next[cropKey];
    } else {
      next[cropKey] = Number(val);
    }
    setForm({ ...form, cropCommissions: next });
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...settings,
      shopName: form.shopName.trim(),
      licenseNumber: form.licenseNumber.trim(),
      yardName: form.yardName.trim(),
      commissionType: form.commissionType,
      defaultCommissionPercent: Number(form.defaultCommissionPercent) || 0,
      flatPerQuintal: Number(form.flatPerQuintal) || 0,
      cessPercent: Number(form.cessPercent) || 0,
      warningThresholdPercent: Number(form.warningThresholdPercent) || 5,
      cropCommissions: form.cropCommissions,
      wisprFlowUrl: normalizeWisprFlowUrl(form.wisprFlowUrl),
    });
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1C1917]/60 flex items-end sm:items-center justify-center p-4">
      <form
        onSubmit={handleSave}
        className="w-full max-w-[448px] rounded-2xl bg-white border-2 border-[#14532D] p-5 space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex justify-between items-center border-b border-[#CBD5E1] pb-3">
          <div>
            <h2 className="text-lg font-bold text-[#14532D]">
              ದಲ್ಲಾಳಿ ಮತ್ತು ಸೆಟ್ಟಿಂಗ್ಸ್ / Settings
            </h2>
            <p className="text-xs text-[#57534E]">
              Changes apply only to new bills. Locked bills never alter.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-[#57534E]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs font-bold text-[#1C1917]">Shop Name</label>
            <input
              required
              value={form.shopName}
              onChange={(e) => setForm({ ...form, shopName: e.target.value })}
              className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-sm font-semibold mt-1"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-xs font-bold text-[#1C1917]">License No</label>
              <input
                value={form.licenseNumber}
                onChange={(e) => setForm({ ...form, licenseNumber: e.target.value })}
                className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-sm font-semibold mt-1"
              />
            </div>
            <div>
              <label className="text-xs font-bold text-[#1C1917]">APMC Yard</label>
              <input
                value={form.yardName}
                onChange={(e) => setForm({ ...form, yardName: e.target.value })}
                className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-sm font-semibold mt-1"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setForm({ ...form, commissionType: 'percent' })}
              className={`min-h-[44px] rounded-lg border text-xs font-bold ${
                form.commissionType === 'percent'
                  ? 'border-[#14532D] bg-[#F0FDF4] text-[#14532D]'
                  : 'border-[#CBD5E1]'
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
                  : 'border-[#CBD5E1]'
              }`}
            >
              Flat ₹ / Quintal
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="text-[11px] font-bold text-[#1C1917]">
                {form.commissionType === 'percent' ? 'Default %' : 'Flat ₹/Qtl'}
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={
                  form.commissionType === 'percent'
                    ? form.defaultCommissionPercent
                    : form.flatPerQuintal
                }
                onChange={(e) =>
                  setForm({
                    ...form,
                    ...(form.commissionType === 'percent'
                      ? { defaultCommissionPercent: e.target.value }
                      : { flatPerQuintal: e.target.value }),
                  })
                }
                className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-2.5 text-sm font-bold font-mono tabular-nums mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#1C1917]">Cess %</label>
              <input
                type="number"
                step="0.1"
                min="0"
                value={form.cessPercent}
                onChange={(e) => setForm({ ...form, cessPercent: e.target.value })}
                className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-2.5 text-sm font-bold font-mono tabular-nums mt-1"
              />
            </div>
            <div>
              <label className="text-[11px] font-bold text-[#1C1917]">Warn Above %</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={form.warningThresholdPercent}
                onChange={(e) =>
                  setForm({ ...form, warningThresholdPercent: e.target.value })
                }
                className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-2.5 text-sm font-bold font-mono tabular-nums mt-1"
              />
            </div>
          </div>
          <p className="text-[11px] text-[#57534E]">
            APMC Cess (%) is included inside the Dallali fee (not deducted separately on top).
          </p>

          <div className="rounded-xl bg-[#FAF7EE] border border-[#CBD5E1] p-3 space-y-2">
            <div className="text-xs font-bold text-[#14532D]">
              ಪ್ರತಿ ಬೆಳೆಗೆ ಪ್ರತ್ಯೇಕ ದಲ್ಲಾಳಿ / Per-Crop Commission Overrides (%)
            </div>
            <div className="grid grid-cols-2 gap-2">
              {MANDI_CROPS.slice(0, 6).map((c) => (
                <div
                  key={c.key}
                  className="flex items-center justify-between gap-2 bg-white p-2 rounded-lg border border-[#CBD5E1]"
                >
                  <span className="text-xs font-semibold truncate">
                    {c.kn} / {c.en}
                  </span>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    placeholder="—"
                    value={form.cropCommissions?.[c.key] ?? ''}
                    onChange={(e) => updateCropRate(c.key, e.target.value)}
                    className="w-16 min-h-[36px] rounded border border-[#CBD5E1] px-1.5 py-1 text-xs font-bold font-mono text-right tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-[#1C1917]">
              Wispr Flow AI Link (Voice Dictation App / URL)
            </label>
            <input
              type="text"
              value={form.wisprFlowUrl}
              onChange={(e) => setForm({ ...form, wisprFlowUrl: e.target.value })}
              placeholder="https://wisprflow.ai or wisprflow://..."
              className="w-full min-h-[48px] rounded-lg border border-[#CBD5E1] px-3 text-xs font-mono font-semibold mt-1"
            />
            <p className="text-[11px] text-[#57534E] mt-1">
              Tapping "Speak via Wispr Flow AI" on the voice dock opens this link directly.
            </p>
          </div>
        </div>

        <button
          type="submit"
          className="w-full min-h-[52px] rounded-xl bg-[#14532D] text-white font-bold flex items-center justify-center gap-2"
        >
          <Save className="w-5 h-5" />
          Save Settings
        </button>
      </form>
    </div>
  );
}
