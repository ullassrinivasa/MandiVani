import React from 'react';
import {
  Volume2,
  CheckCircle2,
  AlertTriangle,
  Lock,
  MessageCircle,
  Send,
  ShieldAlert,
  Pencil,
} from 'lucide-react';
import type { BillMath, BillRecord, BillValidation } from '../types/mandi';
import { buildWhatsAppPattiMessage, formatINR } from '../utils/calculations';
import { getCropDisplay } from '../data/mandiVocabulary';

interface BillCardProps {
  bill: BillRecord;
  math: BillMath;
  validation: BillValidation;
  flashedFields?: string[];
  lowConfidenceFields?: string[];
  farmerConsent: boolean;
  onToggleConsent: (checked: boolean) => void;
  onReadAloud: () => void;
  onConfirm: () => void;
  onEditField: (field: string) => void;
  onQuickAdvanceChoice: (amount: number) => void;
  onQuickPaymentUpdate: (status: string, mode: string) => void;
}

export default function BillCard({
  bill,
  math,
  validation,
  flashedFields = [],
  lowConfidenceFields = [],
  farmerConsent,
  onToggleConsent,
  onReadAloud,
  onConfirm,
  onEditField,
  onQuickAdvanceChoice,
  onQuickPaymentUpdate,
}: BillCardProps) {
  const isFlashed = (f: string) => flashedFields.includes(f);
  const isUncertain = (f: string) => lowConfidenceFields.includes(f);

  const cellHighlight = (field: string, mandatoryMissing = false) => {
    if (mandatoryMissing) {
      return 'bg-[#FEF2F2] border-[1.5px] border-[#DC2626]';
    }
    if (isFlashed(field)) {
      return 'animate-amber-flash border-[1.5px] border-[#D97706] bg-[#FFFBEB]';
    }
    if (isUncertain(field)) {
      return 'bg-[#FFFBEB] border-[1.5px] border-[#D97706]';
    }
    return 'bg-[#FAF7EE] border border-[#CBD5E1]';
  };

  const mergedBill: BillRecord & BillMath = { ...bill, ...math };
  const cleanMobile = String(bill.mobile || '').replace(/\D/g, '').slice(-10);
  const waHref = `https://wa.me/91${cleanMobile}?text=${encodeURIComponent(
    buildWhatsAppPattiMessage(mergedBill)
  )}`;

  return (
    <section
      className={`rounded-2xl bg-white border ${
        bill.locked ? 'border-[#14532D]' : 'border-[#CBD5E1]'
      } shadow-[0_3px_0_0_#CBD5E1] p-4 space-y-4`}
    >
      {/* Top Row: Clean Unboxed Serial / Lot Kicker + Status */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2 text-xs font-bold text-[#14532D] tracking-wide">
          {bill.locked ? <Lock className="w-3.5 h-3.5 shrink-0" /> : null}
          <span className="font-mono tabular-nums">
            {bill.serial_number || `LOT #${bill.lot_number || '—'}`}
          </span>
          <span aria-hidden="true" className="text-[#94A3B8]">·</span>
          <span className="text-[#57534E] font-semibold tabular-nums">{bill.date}</span>
        </div>

        {bill.locked ? (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#14532D]">
            <CheckCircle2 className="w-3.5 h-3.5" />
            ದೃಢೀಕೃತ / LOCKED
          </span>
        ) : validation.warnings.length > 0 || lowConfidenceFields.length > 0 ? (
          <span className="inline-flex items-center gap-1 text-xs font-bold text-[#B45309]">
            <AlertTriangle className="w-3.5 h-3.5" />
            ಪರಿಶೀಲಿಸಿ / Verify
          </span>
        ) : (
          <span className="text-xs font-bold text-[#57534E]">
            ಕರಡು / DRAFT
          </span>
        )}
      </div>

      {/* Farmer, Village & Mobile */}
      <div className="space-y-2">
        <div
          className={`rounded-xl p-3 flex items-center justify-between ${cellHighlight(
            'farmer_name'
          )}`}
        >
          <div className="min-w-0">
            <div className="text-lg font-bold text-[#14532D] leading-tight truncate">
              {bill.farmer_name || 'ರೈತರ ಹೆಸರು / Farmer Name'}
            </div>
            <div className="text-sm font-semibold text-[#1C1917] mt-0.5">
              {bill.village_kn || bill.village_en ? (
                <>
                  {bill.village_kn}
                  {bill.village_en && bill.village_en !== bill.village_kn
                    ? ` / ${bill.village_en}`
                    : ''}
                </>
              ) : (
                <span className="text-[#DC2626] font-bold">
                  ಊರು ಅಗತ್ಯವಿದೆ / Village Required
                </span>
              )}
            </div>
          </div>
          {!bill.locked && (
            <button
              type="button"
              onClick={() => onEditField('farmer_name')}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#57534E] hover:text-[#14532D] transition-colors shrink-0"
              aria-label="Edit farmer"
            >
              <Pencil className="w-4 h-4" />
            </button>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div
            className={`rounded-xl p-2.5 ${cellHighlight(
              'lot_number',
              !String(bill.lot_number || '').trim()
            )}`}
          >
            <div className="text-[11px] font-semibold text-[#57534E]">
              ಲಾಟ್ ಸಂಖ್ಯೆ / Lot No
            </div>
            <div className="text-base font-bold font-mono text-[#1C1917] tabular-nums mt-0.5">
              {bill.lot_number || <span className="text-[#DC2626] font-sans">Required</span>}
            </div>
          </div>

          <div
            className={`rounded-xl p-2.5 ${cellHighlight(
              'mobile',
              !/^[6-9]\d{9}$/.test(String(bill.mobile || '').replace(/\D/g, ''))
            )}`}
          >
            <div className="text-[11px] font-semibold text-[#57534E]">
              ಮೊಬೈಲ್ / Mobile
            </div>
            <div className="text-base font-bold font-mono text-[#1C1917] tabular-nums mt-0.5">
              {bill.mobile || <span className="text-[#DC2626] font-sans">10 Digits Req.</span>}
            </div>
          </div>
        </div>

        <div
          className={`rounded-xl p-2.5 flex justify-between items-center ${cellHighlight(
            'crop',
            !bill.crop
          )}`}
        >
          <div>
            <div className="text-[11px] font-semibold text-[#57534E]">
              ಧಾನ್ಯ / Crop {bill.buyer ? '· Buyer' : ''}
            </div>
            <div className="text-base font-bold text-[#14532D] mt-0.5">
              {getCropDisplay(bill.crop)}
              {bill.buyer ? (
                <span className="text-xs font-medium text-[#57534E] ml-2">
                  · ಖರೀದಿದಾರ: {bill.buyer}
                </span>
              ) : null}
            </div>
          </div>
        </div>
      </div>

      {/* 3-Column Value Matrix */}
      <div className="grid grid-cols-3 gap-2">
        <div className={`rounded-xl p-2.5 text-center ${cellHighlight('bags')}`}>
          <div className="text-[11px] font-semibold text-[#57534E]">ಚೀಲ / Bags</div>
          <div className="text-xl font-extrabold font-mono text-[#1C1917] tabular-nums mt-0.5">
            {bill.bags || 0}
          </div>
        </div>
        <div
          className={`rounded-xl p-2.5 text-center ${cellHighlight(
            'weight_quintals',
            math.weight_quintals <= 0
          )}`}
        >
          <div className="text-[11px] font-semibold text-[#57534E]">ತೂಕ / Net Wt</div>
          <div className="text-xl font-extrabold font-mono text-[#1C1917] tabular-nums mt-0.5">
            {math.weight_quintals} <span className="text-xs font-sans font-semibold">Qtl</span>
          </div>
        </div>
        <div
          className={`rounded-xl p-2.5 text-center ${cellHighlight(
            'araju_rate',
            math.araju_rate <= 0
          )}`}
        >
          <div className="text-[11px] font-semibold text-[#57534E]">ದರ / Rate</div>
          <div className="text-xl font-extrabold font-mono text-[#14532D] tabular-nums mt-0.5">
            ₹{formatINR(bill.araju_rate)}
          </div>
        </div>
      </div>

      {/* Pending Earlier Advance Prompt */}
      {!bill.locked && math.earlier_balance > 0 && (
        <div className="rounded-xl bg-[#FFFBEB] border-[1.5px] border-[#D97706] p-3 space-y-2.5">
          <div className="text-sm font-bold text-[#92400E]">
            {bill.farmer_name} has ₹{formatINR(math.earlier_balance)} pending. How much to deduct?
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onQuickAdvanceChoice(math.earlier_balance)}
              className="min-h-[44px] px-3 rounded-lg bg-[#D97706] text-white text-xs font-bold whitespace-nowrap"
            >
              Deduct Full (₹{formatINR(math.earlier_balance)})
            </button>
            <button
              type="button"
              onClick={() => onQuickAdvanceChoice(Math.round(math.earlier_balance / 2))}
              className="min-h-[44px] px-3 rounded-lg bg-white border border-[#D97706] text-[#92400E] text-xs font-bold whitespace-nowrap"
            >
              Half (₹{formatINR(Math.round(math.earlier_balance / 2))})
            </button>
            <button
              type="button"
              onClick={() => onQuickAdvanceChoice(0)}
              className="min-h-[44px] px-3 rounded-lg bg-white border border-[#CBD5E1] text-[#57534E] text-xs font-bold whitespace-nowrap"
            >
              ₹0 (Later)
            </button>
          </div>
        </div>
      )}

      {/* Munshi Deduction Tally Tape: Who Gets Each Deduction */}
      <div className="rounded-xl border border-[#CBD5E1] overflow-hidden">
        <div className="bg-[#14532D] text-white px-3.5 py-2.5 flex justify-between items-center">
          <span className="text-sm font-bold">ಒಟ್ಟು ಮೌಲ್ಯ / Gross Value</span>
          <span className="text-lg font-extrabold font-mono tabular-nums">
            ₹{formatINR(math.gross)}
          </span>
        </div>

        <div className="divide-y divide-[#E2E8F0] text-sm">
          <div
            className={`px-3.5 py-2.5 flex justify-between items-start gap-2 ${
              isFlashed('commission_percent') ? 'animate-amber-flash' : 'bg-white'
            }`}
          >
            <div>
              <div className="font-bold text-[#1C1917]">{math.dallali_attribution}</div>
              <div className="text-xs text-[#57534E]">
                Recipient: {math.shop_name_snapshot} (Commission Agent)
              </div>
            </div>
            <span className="font-bold font-mono text-[#1C1917] tabular-nums shrink-0">
              -₹{formatINR(math.dallali)}
            </span>
          </div>

          <div className="px-3.5 py-2.5 flex justify-between items-start gap-2 bg-[#FAF7EE]">
            <div>
              <div className="font-semibold text-[#1C1917]">
                ಮಾರುಕಟ್ಟೆ ಸೆಸ್ / APMC Cess ({math.applied_cess_percent}%)
              </div>
              <div className="text-xs text-[#57534E]">Recipient: APMC Market Yard</div>
            </div>
            <span className="font-bold font-mono text-[#1C1917] tabular-nums shrink-0">
              -₹{formatINR(math.cess)}
            </span>
          </div>

          <div
            className={`px-3.5 py-2.5 flex justify-between items-start gap-2 ${
              isFlashed('hamali') ? 'animate-amber-flash' : 'bg-white'
            }`}
          >
            <div>
              <div className="font-semibold text-[#1C1917]">ಹಮಾಲಿ / Hamali</div>
              <div className="text-xs text-[#57534E]">Recipient: Yard Loading Labour</div>
            </div>
            <span className="font-bold font-mono text-[#1C1917] tabular-nums shrink-0">
              -₹{formatINR(math.hamali)}
            </span>
          </div>

          <div
            className={`px-3.5 py-2.5 flex justify-between items-start gap-2 ${
              isFlashed('tuka') ? 'animate-amber-flash' : 'bg-[#FAF7EE]'
            }`}
          >
            <div>
              <div className="font-semibold text-[#1C1917]">ತೂಕ / Tuka (Weighing)</div>
              <div className="text-xs text-[#57534E]">Recipient: Weighbridge / Yard</div>
            </div>
            <span className="font-bold font-mono text-[#1C1917] tabular-nums shrink-0">
              -₹{formatINR(math.tuka)}
            </span>
          </div>
        </div>

        {/* Advances Listed Separately */}
        <div className="bg-[#FFF8F6] border-t border-[#CBD5E1] px-3.5 py-2.5 space-y-1.5">
          <div className="text-xs font-bold text-[#7F1D1D]">
            ಮುಂಗಡ ವಿವರ / Advances · Already paid to you earlier
          </div>
          <div
            className={`flex justify-between text-sm ${
              isFlashed('earlier_advance_to_deduct') ? 'animate-amber-flash px-1 rounded' : ''
            }`}
          >
            <span className="font-medium text-[#1C1917]">
              Already paid to you earlier (Recovered)
            </span>
            <span className="font-bold font-mono text-[#991B1B] tabular-nums">
              -₹{formatINR(math.earlier_advance_recovered)}
            </span>
          </div>
          <div
            className={`flex justify-between text-sm ${
              isFlashed('advance_today') ? 'animate-amber-flash px-1 rounded' : ''
            }`}
          >
            <span className="font-medium text-[#1C1917]">ಇಂದಿನ ಮುಂಗಡ / Advance Today</span>
            <span className="font-bold font-mono text-[#991B1B] tabular-nums">
              -₹{formatINR(math.advance_today)}
            </span>
          </div>
          {math.earlier_balance > 0 && (
            <div className="flex justify-between text-xs text-[#57534E] pt-1 border-t border-[#E2E8F0]">
              <span>Remaining Advance Balance</span>
              <span className="font-bold font-mono tabular-nums">
                ₹{formatINR(math.balance_remaining)}
              </span>
            </div>
          )}
        </div>

        {/* Net Payout */}
        <div className="bg-[#F0FDF4] border-t-2 border-[#14532D] px-3.5 py-3 flex justify-between items-center gap-2">
          <div>
            <div className="text-xs font-bold text-[#14532D]">
              ರೈತರಿಗೆ ನಿವ್ವಳ ಪಾವತಿ / NET PAYOUT
            </div>
            <div className="text-xs text-[#57534E] mt-0.5">
              {bill.payment_status || 'Pending'} · {bill.payment_mode || 'Cash'}
              {bill.promised_date ? ` · By ${bill.promised_date}` : ''}
            </div>
          </div>
          <div className="text-2xl font-extrabold font-mono text-[#14532D] tabular-nums">
            ₹{formatINR(math.net)}
          </div>
        </div>
      </div>

      {/* Quick Payment Status Controls on Locked Bills (also updatable by voice) */}
      {bill.locked && (
        <div className="rounded-xl bg-[#FAF7EE] border border-[#CBD5E1] p-2.5 space-y-2">
          <div className="text-[11px] font-bold text-[#57534E]">
            ಪಾವತಿ ಸ್ಥಿತಿ / Payment Status (tap or speak e.g. "Cash paid")
          </div>
          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'Cash Paid', status: 'Paid', mode: 'Cash' },
              { label: 'UPI Paid', status: 'Paid', mode: 'UPI' },
              { label: 'Pending', status: 'Pending', mode: 'Cash' },
            ].map((opt) => {
              const active =
                bill.payment_status === opt.status &&
                (opt.status === 'Pending' || bill.payment_mode === opt.mode);
              return (
                <button
                  key={opt.label}
                  type="button"
                  onClick={() => onQuickPaymentUpdate(opt.status, opt.mode)}
                  className={`min-h-[44px] rounded-lg text-xs font-bold border transition-colors ${
                    active
                      ? 'bg-[#14532D] border-[#14532D] text-white'
                      : 'bg-white border-[#CBD5E1] text-[#1C1917]'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ₹100 Split Bar */}
      {math.gross > 0 && (
        <div className="space-y-1.5">
          <div className="flex justify-between text-xs font-bold text-[#1C1917]">
            <span>ಪ್ರತಿ ₹100 ರ ಹಂಚಿಕೆ / ₹100 Split</span>
            <span className="text-[#14532D] font-mono tabular-nums">
              Farmer keeps ₹{math.splitPer100.farmer}
            </span>
          </div>
          <div className="h-3.5 w-full rounded-full overflow-hidden flex border border-[#CBD5E1] bg-[#E2E8F0]">
            <div
              style={{ width: `${Math.min(100, math.splitPer100.farmer)}%` }}
              className="bg-[#14532D]"
              title={`Farmer ₹${math.splitPer100.farmer}`}
            />
            <div
              style={{ width: `${Math.min(100, math.splitPer100.dallali)}%` }}
              className="bg-[#D97706]"
              title={`Dallali ₹${math.splitPer100.dallali}`}
            />
            <div
              style={{ width: `${Math.min(100, math.splitPer100.yardAndLabour)}%` }}
              className="bg-[#64748B]"
              title={`Cess/Hamali/Tuka ₹${math.splitPer100.yardAndLabour}`}
            />
            <div
              style={{ width: `${Math.min(100, math.splitPer100.advances)}%` }}
              className="bg-[#DC2626]"
              title={`Advances ₹${math.splitPer100.advances}`}
            />
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold text-[#57534E] tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#14532D]" />
              Farmer ₹{math.splitPer100.farmer}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#D97706]" />
              Dallali ₹{math.splitPer100.dallali}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#64748B]" />
              Cess/Lab ₹{math.splitPer100.yardAndLabour}
            </span>
            {math.splitPer100.advances > 0 && (
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-[#DC2626]" />
                Advance ₹{math.splitPer100.advances}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Validation Errors & Warnings (Never Auto-Save) */}
      {(validation.errors.length > 0 || validation.warnings.length > 0) && !bill.locked && (
        <div className="space-y-2">
          {validation.errors.map((err, i) => (
            <div
              key={`err-${i}`}
              className="flex items-start gap-2 rounded-xl bg-[#FEF2F2] border border-[#DC2626] p-2.5 text-xs font-bold text-[#991B1B]"
            >
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{err}</span>
            </div>
          ))}
          {validation.warnings.map((w, i) => (
            <div
              key={`warn-${i}`}
              className="flex items-start gap-2 rounded-xl bg-[#FEF3C7] border border-[#D97706] p-2.5 text-xs font-bold text-[#92400E]"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Farmer Consent for Automated WhatsApp/SMS */}
      <label className="min-h-[52px] flex items-center gap-3 rounded-xl border border-[#CBD5E1] bg-[#FAF7EE] px-3 py-2 cursor-pointer">
        <input
          type="checkbox"
          checked={farmerConsent}
          onChange={(e) => onToggleConsent(e.target.checked)}
          className="w-5 h-5 accent-[#14532D] rounded cursor-pointer shrink-0"
        />
        <span className="text-xs font-semibold text-[#1C1917]">
          ರೈತರ ಒಪ್ಪಿಗೆ ಇದೆ / Farmer consents to receive WhatsApp or SMS Patti
        </span>
      </label>

      {/* Primary Action Buttons */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={onReadAloud}
          className="min-h-[52px] rounded-xl border-2 border-[#14532D] bg-white px-3 py-2 flex items-center justify-center gap-2 text-sm font-bold text-[#14532D] active:scale-[0.99] transition-transform whitespace-nowrap"
        >
          <Volume2 className="w-5 h-5 shrink-0" />
          ಕೇಳಿ / Read Aloud
        </button>

        {!bill.locked ? (
          <button
            type="button"
            onClick={onConfirm}
            className="min-h-[52px] rounded-xl bg-[#14532D] px-3 py-2 flex items-center justify-center gap-2 text-sm font-bold text-white shadow-[0_3px_0_0_#003B1B] active:scale-[0.99] transition-transform whitespace-nowrap"
          >
            <CheckCircle2 className="w-5 h-5 shrink-0" />
            ದೃಢೀಕರಿಸಿ / Confirm
          </button>
        ) : (
          <a
            href={waHref}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[52px] rounded-xl bg-[#14532D] px-3 py-2 flex items-center justify-center gap-2 text-sm font-bold text-white shadow-[0_3px_0_0_#003B1B] active:scale-[0.99] transition-transform whitespace-nowrap"
          >
            <MessageCircle className="w-5 h-5 shrink-0" />
            WhatsApp Patti
          </a>
        )}
      </div>
    </section>
  );
}
