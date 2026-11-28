import React, { useState } from 'react';
import {
  Volume2,
  CheckCircle2,
  AlertTriangle,
  Lock,
  MessageCircle,
  ShieldAlert,
  Pencil,
  Building2,
  Save,
  Download,
  FileText,
} from 'lucide-react';
import type {
  BillMath,
  BillRecord,
  BillValidation,
  BuyerRecord,
  MerchantSettings,
} from '../types/mandi';
import {
  buildSingleBillCsv,
  buildWhatsAppPattiMessage,
  formatINR,
  isBillSold,
} from '../utils/calculations';
import { downloadSingleBillPdf } from '../utils/pdfExport';
import { getCropDisplay } from '../data/mandiVocabulary';

interface BillCardProps {
  bill: BillRecord;
  math: BillMath;
  validation: BillValidation;
  buyers?: BuyerRecord[];
  settings?: MerchantSettings;
  flashedFields?: string[];
  lowConfidenceFields?: string[];
  farmerConsent: boolean;
  editSignal?: { billId: string; nonce: number } | null;
  onToggleConsent: (checked: boolean) => void;
  onReadAloud: () => void;
  onConfirm: () => void;
  onSaveDraft?: () => void;
  onSaveEdits?: (edits: Partial<BillRecord>) => void;
  onAssignBuyer?: (payload: {
    buyer_id?: string | null;
    buyer_company: string;
    buyer: string;
    buyer_mobile: string;
    sale_status: 'Sold' | 'Not Sold';
  }) => void;
  onUpdateHamali?: (payload: {
    hamali: number;
    buyer_hamali: number;
    hamali_payer: 'farmer' | 'buyer' | 'none';
  }) => void;
  onEditField: (field: string) => void;
  onQuickAdvanceChoice: (amount: number) => void;
  onQuickPaymentUpdate: (status: string, mode: string) => void;
}

function downloadCsv(filename: string, csvContent: string) {
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function BillCard({
  bill,
  math,
  validation,
  buyers = [],
  settings,
  flashedFields = [],
  lowConfidenceFields = [],
  farmerConsent,
  editSignal,
  onToggleConsent,
  onReadAloud,
  onConfirm,
  onSaveDraft,
  onSaveEdits,
  onAssignBuyer,
  onUpdateHamali,
  onEditField,
  onQuickAdvanceChoice,
  onQuickPaymentUpdate,
}: BillCardProps) {
  const [editingBuyer, setEditingBuyer] = useState(false);
  const [buyerForm, setBuyerForm] = useState({
    buyer_id: bill.buyer_id || '',
    buyer_company: bill.buyer_company || '',
    buyer: bill.buyer || '',
    buyer_mobile: bill.buyer_mobile || '',
  });
  const [editingFullBill, setEditingFullBill] = useState(false);
  const [lastHandledSignal, setLastHandledSignal] = useState<number>(0);
  const [prevBillId, setPrevBillId] = useState<string>(bill.id);

  const buildEditSnapshot = (src: BillRecord) => ({
    date: src.date || '',
    lot_number: src.lot_number || '',
    farmer_name: src.farmer_name || '',
    village: src.village_en || src.village_kn || '',
    mobile: src.mobile || '',
    crop: src.crop || '',
    sale_status: (isBillSold(src) ? 'Sold' : 'Not Sold') as 'Sold' | 'Not Sold',
    buyer_id: src.buyer_id || '',
    buyer_company: src.buyer_company || '',
    buyer: src.buyer || '',
    buyer_mobile: src.buyer_mobile || '',
    bags: src.bags ? String(src.bags) : '',
    weight_quintals: src.weight_quintals ? String(src.weight_quintals) : '',
    araju_rate: src.araju_rate ? String(src.araju_rate) : '',
    hamali_payer: (src.hamali_payer ||
      (Number(src.buyer_hamali) > 0
        ? 'buyer'
        : Number(src.hamali) > 0
        ? 'farmer'
        : 'none')) as 'farmer' | 'buyer' | 'none',
    hamali_amount:
      Number(src.buyer_hamali) > 0
        ? String(src.buyer_hamali)
        : Number(src.hamali) > 0
        ? String(src.hamali)
        : '',
    tuka: src.tuka ? String(src.tuka) : '',
    other_deductions: src.other_deductions ? String(src.other_deductions) : '',
    advance_today: src.advance_today ? String(src.advance_today) : '',
    earlier_advance_recovered: src.earlier_advance_recovered
      ? String(src.earlier_advance_recovered)
      : '',
    payment_status: src.payment_status || 'Pending',
    payment_mode: src.payment_mode || 'Cash',
  });

  const [editForm, setEditForm] = useState(() => buildEditSnapshot(bill));

  const openFullEdit = () => {
    setEditForm(buildEditSnapshot(bill));
    setEditingFullBill(true);
    setEditingBuyer(false);
  };

  if (bill.id !== prevBillId) {
    setPrevBillId(bill.id);
    setEditingBuyer(false);
    const matchesEditSignal =
      Boolean(editSignal) && editSignal?.billId === bill.id && editSignal?.nonce !== lastHandledSignal;
    if (matchesEditSignal && editSignal) {
      setLastHandledSignal(editSignal.nonce);
      setEditForm(buildEditSnapshot(bill));
      setEditingFullBill(true);
    } else {
      setEditingFullBill(false);
      setEditForm(buildEditSnapshot(bill));
    }
  } else if (editSignal && editSignal.billId === bill.id && editSignal.nonce !== lastHandledSignal) {
    setLastHandledSignal(editSignal.nonce);
    setEditForm(buildEditSnapshot(bill));
    setEditingFullBill(true);
    setEditingBuyer(false);
  }

  const sold = isBillSold(bill);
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
      {/* Top Row: Clean Unboxed Serial / Lot Kicker + Status + Direct Edit */}
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2 text-xs font-bold text-[#14532D] tracking-wide min-w-0">
          {bill.locked ? <Lock className="w-3.5 h-3.5 shrink-0" /> : null}
          <span className="font-mono tabular-nums truncate">
            {bill.serial_number || `LOT #${bill.lot_number || '—'}`}
          </span>
          <span aria-hidden="true" className="text-[#94A3B8]">·</span>
          <span className="text-[#57534E] font-semibold tabular-nums shrink-0">{bill.date}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {bill.locked ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#14532D]">
              <CheckCircle2 className="w-3.5 h-3.5" />
              LOCKED
            </span>
          ) : validation.warnings.length > 0 || lowConfidenceFields.length > 0 ? (
            <span className="inline-flex items-center gap-1 text-xs font-bold text-[#B45309]">
              <AlertTriangle className="w-3.5 h-3.5" />
              Verify
            </span>
          ) : (
            <span className="text-xs font-bold text-[#57534E]">DRAFT</span>
          )}

          {onSaveEdits && (
            <button
              type="button"
              onClick={() => (editingFullBill ? setEditingFullBill(false) : openFullEdit())}
              className="min-h-[32px] px-2.5 rounded-lg border border-[#14532D] bg-[#F0FDF4] text-[#14532D] text-xs font-bold inline-flex items-center gap-1"
            >
              <Pencil className="w-3 h-3" />
              {editingFullBill ? 'Close' : 'Edit'}
            </button>
          )}
        </div>
      </div>

      {/* Inline Full Bill Editor (Available anytime for Draft or Locked Bills — no reason needed) */}
      {editingFullBill && onSaveEdits && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const isSoldEdit =
              editForm.sale_status === 'Sold' &&
              Boolean(editForm.buyer_company.trim() || editForm.buyer.trim());
            const hamaliNum = Math.max(0, Number(editForm.hamali_amount) || 0);
            onSaveEdits({
              date: editForm.date || bill.date,
              lot_number: editForm.lot_number.trim(),
              farmer_name: editForm.farmer_name.trim(),
              village_en: editForm.village.trim(),
              village_kn: editForm.village.trim(),
              mobile: editForm.mobile.replace(/\D/g, '').slice(-10),
              crop: editForm.crop.trim(),
              sale_status: isSoldEdit ? 'Sold' : 'Not Sold',
              buyer_id: isSoldEdit ? editForm.buyer_id || null : null,
              buyer_company: isSoldEdit ? editForm.buyer_company.trim() : '',
              buyer: isSoldEdit ? editForm.buyer.trim() : '',
              buyer_mobile: isSoldEdit
                ? editForm.buyer_mobile.replace(/\D/g, '').slice(-10)
                : '',
              bags: Math.max(0, Math.round(Number(editForm.bags) || 0)),
              weight_quintals: Math.max(0, Number(editForm.weight_quintals) || 0),
              araju_rate: Math.max(0, Number(editForm.araju_rate) || 0),
              hamali_payer: editForm.hamali_payer,
              hamali: editForm.hamali_payer === 'farmer' ? hamaliNum : 0,
              buyer_hamali: editForm.hamali_payer === 'buyer' ? hamaliNum : 0,
              tuka: Math.max(0, Number(editForm.tuka) || 0),
              other_deductions: Math.max(0, Number(editForm.other_deductions) || 0),
              advance_today: Math.max(0, Number(editForm.advance_today) || 0),
              earlier_advance_recovered: Math.max(
                0,
                Number(editForm.earlier_advance_recovered) || 0
              ),
              payment_status: editForm.payment_status,
              payment_mode: editForm.payment_mode,
            });
            setEditingFullBill(false);
          }}
          className="rounded-xl bg-[#FAF7EE] border-[1.5px] border-[#14532D] p-3 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-[#14532D]">
              ತಿದ್ದುಪಡಿ / Edit Bill Details (No reason needed)
            </span>
          </div>

          {/* Sale Status & Buyer */}
          <div className="rounded-lg bg-white border border-[#CBD5E1] p-2.5 space-y-2">
            <div className="grid grid-cols-2 gap-1.5">
              {(['Sold', 'Not Sold'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setEditForm((p) => ({ ...p, sale_status: st }))}
                  className={`min-h-[36px] rounded-lg text-xs font-bold border ${
                    editForm.sale_status === st
                      ? st === 'Sold'
                        ? 'bg-[#14532D] border-[#14532D] text-white'
                        : 'bg-[#D97706] border-[#D97706] text-white'
                      : 'bg-[#FAF7EE] border-[#CBD5E1] text-[#57534E]'
                  }`}
                >
                  {st === 'Sold' ? 'Sold (Switch / Assign Buyer)' : 'Not Sold'}
                </button>
              ))}
            </div>

            {editForm.sale_status === 'Sold' && (
              <div className="space-y-1.5">
                {buyers.length > 0 && (
                  <select
                    value={editForm.buyer_id}
                    onChange={(e) => {
                      const picked = buyers.find((x) => x.id === e.target.value);
                      if (picked) {
                        setEditForm((p) => ({
                          ...p,
                          buyer_id: picked.id,
                          buyer_company: picked.company_name,
                          buyer: picked.buyer_name,
                          buyer_mobile: picked.mobile,
                        }));
                      } else {
                        setEditForm((p) => ({ ...p, buyer_id: '' }));
                      }
                    }}
                    className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] px-2 text-xs font-semibold text-[#1C1917]"
                  >
                    <option value="">-- Pick saved buyer or type below --</option>
                    {buyers.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.company_name} · {b.buyer_name} ({b.mobile || 'No mobile'})
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  value={editForm.buyer_company}
                  onChange={(e) =>
                    setEditForm((p) => ({ ...p, buyer_id: '', buyer_company: e.target.value }))
                  }
                  placeholder="Company Name"
                  className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={editForm.buyer}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, buyer_id: '', buyer: e.target.value }))
                    }
                    placeholder="Buyer Name"
                    className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold"
                  />
                  <input
                    type="tel"
                    value={editForm.buyer_mobile}
                    onChange={(e) =>
                      setEditForm((p) => ({ ...p, buyer_id: '', buyer_mobile: e.target.value }))
                    }
                    placeholder="Buyer Mobile"
                    className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-mono font-semibold"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Farmer, Village, Lot, Crop */}
          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Farmer Name</span>
              <input
                type="text"
                value={editForm.farmer_name}
                onChange={(e) => setEditForm((p) => ({ ...p, farmer_name: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Village</span>
              <input
                type="text"
                value={editForm.village}
                onChange={(e) => setEditForm((p) => ({ ...p, village: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Farmer Mobile</span>
              <input
                type="tel"
                value={editForm.mobile}
                onChange={(e) => setEditForm((p) => ({ ...p, mobile: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-mono font-semibold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Crop</span>
              <input
                type="text"
                value={editForm.crop}
                onChange={(e) => setEditForm((p) => ({ ...p, crop: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Lot No</span>
              <input
                type="text"
                value={editForm.lot_number}
                onChange={(e) => setEditForm((p) => ({ ...p, lot_number: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-mono font-semibold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Date</span>
              <input
                type="date"
                value={editForm.date}
                onChange={(e) => setEditForm((p) => ({ ...p, date: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-semibold mt-0.5"
              />
            </label>
          </div>

          {/* Bags, Weight, Rate */}
          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Bags</span>
              <input
                type="number"
                min="0"
                step="1"
                value={editForm.bags}
                onChange={(e) => setEditForm((p) => ({ ...p, bags: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Weight (Qtl)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={editForm.weight_quintals}
                onChange={(e) => setEditForm((p) => ({ ...p, weight_quintals: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Rate (₹/Qtl)</span>
              <input
                type="number"
                min="0"
                step="1"
                value={editForm.araju_rate}
                onChange={(e) => setEditForm((p) => ({ ...p, araju_rate: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold mt-0.5"
              />
            </label>
          </div>

          {/* Charges, Advances & Payment */}
          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Hamali Payer</span>
              <select
                value={editForm.hamali_payer}
                onChange={(e) =>
                  setEditForm((p) => ({
                    ...p,
                    hamali_payer: e.target.value as 'farmer' | 'buyer' | 'none',
                  }))
                }
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-1.5 text-xs font-semibold mt-0.5"
              >
                <option value="none">None (₹0)</option>
                <option value="farmer">Farmer Pays</option>
                <option value="buyer">Buyer Pays</option>
              </select>
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Hamali ₹</span>
              <input
                type="number"
                min="0"
                step="1"
                disabled={editForm.hamali_payer === 'none'}
                value={editForm.hamali_payer === 'none' ? '' : editForm.hamali_amount}
                onChange={(e) => setEditForm((p) => ({ ...p, hamali_amount: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold mt-0.5 disabled:opacity-40"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Tuka ₹</span>
              <input
                type="number"
                min="0"
                step="1"
                value={editForm.tuka}
                onChange={(e) => setEditForm((p) => ({ ...p, tuka: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold mt-0.5"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Other Deductions ₹</span>
              <input
                type="number"
                min="0"
                step="1"
                value={editForm.other_deductions}
                onChange={(e) => setEditForm((p) => ({ ...p, other_deductions: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Advance Today ₹</span>
              <input
                type="number"
                min="0"
                step="1"
                value={editForm.advance_today}
                onChange={(e) => setEditForm((p) => ({ ...p, advance_today: e.target.value }))}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold mt-0.5"
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-bold text-[#57534E]">Earlier Adv. Deducted ₹</span>
              <input
                type="number"
                min="0"
                step="1"
                value={editForm.earlier_advance_recovered}
                onChange={(e) =>
                  setEditForm((p) => ({ ...p, earlier_advance_recovered: e.target.value }))
                }
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold mt-0.5"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setEditingFullBill(false)}
              className="min-h-[42px] rounded-xl border border-[#CBD5E1] bg-white text-xs font-bold text-[#1C1917]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[42px] rounded-xl bg-[#14532D] text-white text-xs font-bold"
            >
              Save Changes
            </button>
          </div>
        </form>
      )}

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
          <button
            type="button"
            onClick={() => {
              if (onSaveEdits) {
                openFullEdit();
              } else {
                onEditField('farmer_name');
              }
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-[#CBD5E1] bg-white text-[#57534E] hover:text-[#14532D] transition-colors shrink-0"
            aria-label="Edit bill details"
          >
            <Pencil className="w-4 h-4" />
          </button>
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
              ಧಾನ್ಯ / Crop
            </div>
            <div className="text-base font-bold text-[#14532D] mt-0.5">
              {getCropDisplay(bill.crop)}
            </div>
          </div>
        </div>

        {/* Buyer Assignment & Details */}
        <div
          className={`rounded-xl p-2.5 space-y-2 ${cellHighlight('buyer')}`}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-[11px] font-semibold text-[#57534E] flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                <span>ಖರೀದಿದಾರ / Buyer</span>
                <span aria-hidden="true">·</span>
                <span className={sold ? 'text-[#14532D] font-bold' : 'text-[#B45309] font-bold'}>
                  {sold ? 'Sold / Billed' : 'Not Sold · Farmer Bill'}
                </span>
              </div>
              {sold ? (
                <div className="text-xs font-bold text-[#1C1917] mt-0.5 truncate">
                  {[bill.buyer_company, bill.buyer, bill.buyer_mobile].filter(Boolean).join(' · ')}
                </div>
              ) : (
                <div className="text-xs font-medium text-[#92400E] mt-0.5">
                  {bill.locked
                    ? `Marked Not Sold — Net Payout ₹${formatINR(math.net)} payable to farmer.`
                    : 'Confirming generates a Not Sold bill — Net Payout goes to the farmer.'}
                </div>
              )}
            </div>

            {onAssignBuyer && (
              <button
                type="button"
                onClick={() => {
                  setBuyerForm({
                    buyer_id: bill.buyer_id || '',
                    buyer_company: bill.buyer_company || '',
                    buyer: bill.buyer || '',
                    buyer_mobile: bill.buyer_mobile || '',
                  });
                  setEditingBuyer((prev) => !prev);
                }}
                className="min-h-[36px] px-2.5 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-xs font-bold whitespace-nowrap shrink-0"
              >
                {editingBuyer ? 'Close' : sold ? 'Change Buyer' : 'Assign Buyer'}
              </button>
            )}
          </div>

          {editingBuyer && onAssignBuyer && (
            <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
              {buyers.length > 0 && (
                <div>
                  <label className="block text-[11px] font-bold text-[#57534E] mb-1">
                    Pick Saved Buyer
                  </label>
                  <select
                    value={buyerForm.buyer_id}
                    onChange={(e) => {
                      const picked = buyers.find((x) => x.id === e.target.value);
                      if (picked) {
                        setBuyerForm({
                          buyer_id: picked.id,
                          buyer_company: picked.company_name,
                          buyer: picked.buyer_name,
                          buyer_mobile: picked.mobile,
                        });
                      } else {
                        setBuyerForm((prev) => ({ ...prev, buyer_id: '' }));
                      }
                    }}
                    className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold text-[#1C1917]"
                  >
                    <option value="">-- Select or enter new buyer below --</option>
                    {buyers.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.company_name} · {b.buyer_name} ({b.mobile || 'No mobile'})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="grid grid-cols-1 gap-1.5">
                <input
                  type="text"
                  value={buyerForm.buyer_company}
                  onChange={(e) =>
                    setBuyerForm((prev) => ({ ...prev, buyer_id: '', buyer_company: e.target.value }))
                  }
                  placeholder="Company Name (e.g. Kaveri Traders)"
                  className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  <input
                    type="text"
                    value={buyerForm.buyer}
                    onChange={(e) =>
                      setBuyerForm((prev) => ({ ...prev, buyer_id: '', buyer: e.target.value }))
                    }
                    placeholder="Buyer Name"
                    className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-semibold"
                  />
                  <input
                    type="tel"
                    value={buyerForm.buyer_mobile}
                    onChange={(e) =>
                      setBuyerForm((prev) => ({
                        ...prev,
                        buyer_id: '',
                        buyer_mobile: e.target.value,
                      }))
                    }
                    placeholder="Buyer Mobile"
                    className="w-full min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white px-2.5 text-xs font-mono font-semibold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onAssignBuyer({
                      buyer_id: null,
                      buyer_company: '',
                      buyer: '',
                      buyer_mobile: '',
                      sale_status: 'Not Sold',
                    });
                    setEditingBuyer(false);
                  }}
                  className="min-h-[40px] rounded-lg border border-[#D97706] bg-[#FFFBEB] text-[#92400E] text-xs font-bold"
                >
                  Mark Not Sold
                </button>
                <button
                  type="button"
                  disabled={!buyerForm.buyer_company.trim() && !buyerForm.buyer.trim()}
                  onClick={() => {
                    onAssignBuyer({
                      buyer_id: buyerForm.buyer_id || null,
                      buyer_company: buyerForm.buyer_company.trim(),
                      buyer: buyerForm.buyer.trim(),
                      buyer_mobile: buyerForm.buyer_mobile.replace(/\D/g, '').slice(-10),
                      sale_status: 'Sold',
                    });
                    setEditingBuyer(false);
                  }}
                  className="min-h-[40px] rounded-lg bg-[#14532D] text-white text-xs font-bold disabled:opacity-40"
                >
                  Apply Buyer
                </button>
              </div>
            </div>
          )}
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
              <div className="font-bold text-[#1C1917]">
                ದಲ್ಲಾಳಿ ಮತ್ತು ಎಪಿಎಂಸಿ ಸೆಸ್ / {math.dallali_attribution}
              </div>
              <div className="text-xs text-[#57534E]">
                {math.cess > 0
                  ? `Includes APMC Cess ${math.applied_cess_percent}% (₹${formatINR(math.cess)} to APMC) · ${math.shop_name_snapshot}: ₹${formatINR(Math.max(0, math.dallali - math.cess))}`
                  : `Recipient: ${math.shop_name_snapshot} (Commission Agent)`}
              </div>
            </div>
            <span className="font-bold font-mono text-[#1C1917] tabular-nums shrink-0">
              -₹{formatINR(math.dallali)}
            </span>
          </div>

          <div
            className={`px-3.5 py-2.5 space-y-2 ${
              isFlashed('hamali') ? 'animate-amber-flash' : 'bg-white'
            }`}
          >
            <div className="flex justify-between items-start gap-2">
              <div>
                <div className="font-semibold text-[#1C1917]">
                  ಹಮಾಲಿ / Hamali <span className="text-xs font-normal text-[#57534E]">(Optional)</span>
                </div>
                <div className="text-xs text-[#57534E]">
                  {math.buyer_hamali > 0
                    ? `Paid by Buyer (₹${formatINR(math.buyer_hamali)}) — ₹0 deducted from farmer`
                    : math.hamali > 0
                    ? 'Paid by Farmer (Deducted from Farmer Payout)'
                    : 'Not charged (Optional · ₹0)'}
                </div>
              </div>
              <span className="font-bold font-mono text-[#1C1917] tabular-nums shrink-0">
                -₹{formatINR(math.hamali)}
              </span>
            </div>

            {onUpdateHamali && (
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                {(() => {
                  const activePayer: 'farmer' | 'buyer' | 'none' =
                    bill.hamali_payer ||
                    (math.buyer_hamali > 0 ? 'buyer' : math.hamali > 0 ? 'farmer' : 'none');
                  const currentAmt =
                    activePayer === 'buyer'
                      ? math.buyer_hamali
                      : activePayer === 'farmer'
                      ? math.hamali
                      : 0;
                  return (
                    <>
                      {[
                        { id: 'none' as const, label: 'None (₹0)' },
                        { id: 'farmer' as const, label: 'Farmer Pays' },
                        { id: 'buyer' as const, label: 'Buyer Pays' },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            if (opt.id === 'none') {
                              onUpdateHamali({ hamali: 0, buyer_hamali: 0, hamali_payer: 'none' });
                            } else if (opt.id === 'farmer') {
                              const amt = math.hamali || math.buyer_hamali || 0;
                              onUpdateHamali({ hamali: amt, buyer_hamali: 0, hamali_payer: 'farmer' });
                            } else {
                              const amt = math.buyer_hamali || math.hamali || 0;
                              onUpdateHamali({ hamali: 0, buyer_hamali: amt, hamali_payer: 'buyer' });
                            }
                          }}
                          className={`min-h-[30px] px-2 rounded-lg text-[11px] font-bold border ${
                            activePayer === opt.id
                              ? 'bg-[#14532D] border-[#14532D] text-white'
                              : 'bg-[#FAF7EE] border-[#CBD5E1] text-[#57534E]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                      {activePayer !== 'none' && (
                        <input
                          type="number"
                          min="0"
                          step="1"
                          value={currentAmt || ''}
                          placeholder="₹ Hamali"
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            if (activePayer === 'buyer') {
                              onUpdateHamali({ hamali: 0, buyer_hamali: val, hamali_payer: 'buyer' });
                            } else {
                              onUpdateHamali({ hamali: val, buyer_hamali: 0, hamali_payer: 'farmer' });
                            }
                          }}
                          className="w-24 min-h-[30px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-bold text-[#1C1917]"
                        />
                      )}
                    </>
                  );
                })()}
              </div>
            )}
          </div>

          <div
            className={`px-3.5 py-2.5 flex justify-between items-start gap-2 ${
              isFlashed('tuka') ? 'animate-amber-flash' : 'bg-[#FAF7EE]'
            }`}
          >
            <div>
              <div className="font-semibold text-[#1C1917]">ತೂಕ / Tuka / Tulai (Weighing)</div>
              <div className="text-xs text-[#57534E]">Recipient: Weighbridge / Yard</div>
            </div>
            <span className="font-bold font-mono text-[#1C1917] tabular-nums shrink-0">
              -₹{formatINR(math.tuka)}
            </span>
          </div>

          {math.other_deductions > 0 && (
            <div
              className={`px-3.5 py-2.5 flex justify-between items-start gap-2 ${
                isFlashed('other_deductions') ? 'animate-amber-flash' : 'bg-white'
              }`}
            >
              <div>
                <div className="font-semibold text-[#1C1917]">ಇತರೆ ಕಡಿತ / Other Deductions</div>
                <div className="text-xs text-[#57534E]">Yard / Misc charges</div>
              </div>
              <span className="font-bold font-mono text-[#1C1917] tabular-nums shrink-0">
                -₹{formatINR(math.other_deductions)}
              </span>
            </div>
          )}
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
              title={`Dallali + Cess ₹${math.splitPer100.dallali}`}
            />
            <div
              style={{ width: `${Math.min(100, math.splitPer100.yardAndLabour)}%` }}
              className="bg-[#64748B]"
              title={`Hamali/Tuka ₹${math.splitPer100.yardAndLabour}`}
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
              Dallali+Cess ₹{math.splitPer100.dallali}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#64748B]" />
              Hamali/Tuka ₹{math.splitPer100.yardAndLabour}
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
      <div className="space-y-2 pt-1">
        <div className="grid grid-cols-2 gap-2.5">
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

        {(bill.locked || math.weight_quintals > 0) && (
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => downloadSingleBillPdf(mergedBill, settings)}
              className="min-h-[44px] rounded-xl border border-[#14532D] bg-[#F0FDF4] px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-bold text-[#14532D] whitespace-nowrap"
            >
              <FileText className="w-4 h-4 shrink-0" />
              Download PDF
            </button>
            <button
              type="button"
              onClick={() => {
                const serialSlug = (bill.serial_number || `LOT_${bill.lot_number || 'draft'}`).replace(
                  /[^a-zA-Z0-9_-]+/g,
                  '_'
                );
                downloadCsv(
                  `MandiVani_Patti_${serialSlug}_${bill.date || 'bill'}.csv`,
                  buildSingleBillCsv(mergedBill)
                );
              }}
              className="min-h-[44px] rounded-xl border border-[#CBD5E1] bg-white px-3 py-2 flex items-center justify-center gap-1.5 text-xs font-bold text-[#1C1917] whitespace-nowrap"
            >
              <Download className="w-4 h-4 text-[#14532D] shrink-0" />
              Download Excel (CSV)
            </button>
          </div>
        )}

        {!bill.locked && onSaveDraft && (
          <button
            type="button"
            onClick={onSaveDraft}
            className="w-full min-h-[44px] rounded-xl border border-[#CBD5E1] bg-[#FAF7EE] px-3 py-2 flex items-center justify-center gap-2 text-xs font-bold text-[#1C1917]"
          >
            <Save className="w-4 h-4 text-[#14532D] shrink-0" />
            Save as Draft / Park Lot in Ledger
          </button>
        )}
      </div>
    </section>
  );
}
