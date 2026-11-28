import React, { useMemo, useState } from 'react';
import {
  X,
  RefreshCw,
  CloudOff,
  Cloud,
  IndianRupee,
  Download,
  Calendar,
  Building2,
  UserPlus,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  AlertTriangle,
  FileText,
} from 'lucide-react';
import type {
  AdvanceRecord,
  BillRecord,
  BuyerRecord,
  MerchantSettings,
  SyncQueueItem,
} from '../types/mandi';
import {
  aggregateBuyerLedger,
  buildAdvancesCsv,
  buildBuyersSummaryCsv,
  buildLedgerCsv,
  buildSingleBillCsv,
  buildSingleBuyerCsv,
  filterBillsByDateRange,
  formatINR,
  getBillGrossAmount,
  getOffsetDateISO,
  getTodayISO,
  isBillSold,
  type BuyerLedgerEntry,
} from '../utils/calculations';
import { loadBuyerHamaliMap, saveBuyerHamaliMap } from '../utils/storage';
import {
  downloadAdvancesPdf,
  downloadBuyersSummaryPdf,
  downloadFarmerLedgerPdf,
  downloadSingleBillPdf,
  downloadSingleBuyerPdf,
} from '../utils/pdfExport';

interface LedgerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  bills: BillRecord[];
  activeDraft?: BillRecord | null;
  buyers: BuyerRecord[];
  settings?: MerchantSettings;
  advances: Record<string, AdvanceRecord>;
  syncQueue: SyncQueueItem[];
  isOnline: boolean;
  isSyncing: boolean;
  onSyncNow: () => void;
  onSelectBill: (bill: BillRecord) => void;
  onEditBill?: (bill: BillRecord) => void;
  onAssignBillBuyer?: (
    billId: string,
    payload: {
      buyer_id?: string | null;
      buyer_company: string;
      buyer: string;
      buyer_mobile: string;
      sale_status: 'Sold' | 'Not Sold';
    }
  ) => void;
  onFinalizeBill: (bill: BillRecord) => void;
  onAddBuyer: (input: { company_name: string; buyer_name: string; mobile: string }) => void;
}

function triggerCsvDownload(filename: string, csvContent: string) {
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

function sanitizeFilePart(raw: string): string {
  return (
    String(raw || 'Buyer')
      .trim()
      .replace(/[^a-zA-Z0-9_-]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'Buyer'
  );
}

export default function LedgerDrawer({
  isOpen,
  onClose,
  bills,
  activeDraft,
  buyers,
  settings,
  advances,
  syncQueue,
  isOnline,
  isSyncing,
  onSyncNow,
  onSelectBill,
  onEditBill,
  onAssignBillBuyer,
  onFinalizeBill,
  onAddBuyer,
}: LedgerDrawerProps) {
  const today = getTodayISO();
  const yesterday = getOffsetDateISO(-1);
  const sevenDaysAgo = getOffsetDateISO(-6);

  const [tab, setTab] = useState<'buyers' | 'bills' | 'advances'>('buyers');
  const [downloadFormat, setDownloadFormat] = useState<'pdf' | 'csv'>('pdf');
  const [fromDate, setFromDate] = useState<string>(today);
  const [toDate, setToDate] = useState<string>(today);
  const [expandedBuyerKey, setExpandedBuyerKey] = useState<string | null>(null);
  const [showNotSoldList, setShowNotSoldList] = useState(false);
  const [buyerHamaliMap, setBuyerHamaliMap] = useState<Record<string, number>>(() =>
    loadBuyerHamaliMap()
  );
  const [hamaliDraftInputs, setHamaliDraftInputs] = useState<Record<string, string>>({});

  const [showAddBuyer, setShowAddBuyer] = useState(false);
  const [buyerCompany, setBuyerCompany] = useState('');
  const [buyerName, setBuyerName] = useState('');
  const [buyerMobile, setBuyerMobile] = useState('');
  const [buyerFormError, setBuyerFormError] = useState('');

  const [editingLotBuyerId, setEditingLotBuyerId] = useState<string | null>(null);
  const [lotBuyerForm, setLotBuyerForm] = useState({
    buyer_id: '',
    buyer_company: '',
    buyer: '',
    buyer_mobile: '',
  });

  const openLotBuyerEditor = (b: BillRecord) => {
    if (editingLotBuyerId === b.id) {
      setEditingLotBuyerId(null);
      return;
    }
    setLotBuyerForm({
      buyer_id: b.buyer_id || '',
      buyer_company: b.buyer_company || '',
      buyer: b.buyer || '',
      buyer_mobile: b.buyer_mobile || '',
    });
    setEditingLotBuyerId(b.id);
  };

  const renderInlineBuyerEditor = (b: BillRecord) => {
    if (editingLotBuyerId !== b.id || !onAssignBillBuyer) return null;
    return (
      <div className="mt-2 pt-2 border-t border-[#E2E8F0] space-y-1.5 bg-[#FAF7EE] rounded-lg p-2">
        <div className="text-[11px] font-bold text-[#14532D]">
          Change Buyer / Switch Company (No reason needed)
        </div>
        {buyers.length > 0 && (
          <select
            value={lotBuyerForm.buyer_id}
            onChange={(e) => {
              const picked = buyers.find((x) => x.id === e.target.value);
              if (picked) {
                setLotBuyerForm({
                  buyer_id: picked.id,
                  buyer_company: picked.company_name,
                  buyer: picked.buyer_name,
                  buyer_mobile: picked.mobile,
                });
              } else {
                setLotBuyerForm((prev) => ({ ...prev, buyer_id: '' }));
              }
            }}
            className="w-full min-h-[36px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-semibold text-[#1C1917]"
          >
            <option value="">-- Pick saved buyer or type below --</option>
            {buyers.map((x) => (
              <option key={x.id} value={x.id}>
                {x.company_name} · {x.buyer_name} ({x.mobile || 'No mobile'})
              </option>
            ))}
          </select>
        )}
        <input
          type="text"
          value={lotBuyerForm.buyer_company}
          onChange={(e) =>
            setLotBuyerForm((prev) => ({ ...prev, buyer_id: '', buyer_company: e.target.value }))
          }
          placeholder="New Company Name"
          className="w-full min-h-[36px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-semibold"
        />
        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="text"
            value={lotBuyerForm.buyer}
            onChange={(e) =>
              setLotBuyerForm((prev) => ({ ...prev, buyer_id: '', buyer: e.target.value }))
            }
            placeholder="Buyer Name"
            className="w-full min-h-[36px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-semibold"
          />
          <input
            type="tel"
            value={lotBuyerForm.buyer_mobile}
            onChange={(e) =>
              setLotBuyerForm((prev) => ({ ...prev, buyer_id: '', buyer_mobile: e.target.value }))
            }
            placeholder="Mobile"
            className="w-full min-h-[36px] rounded-lg border border-[#CBD5E1] bg-white px-2 text-xs font-mono font-semibold"
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            onClick={() => setEditingLotBuyerId(null)}
            className="min-h-[34px] rounded-lg border border-[#CBD5E1] bg-white text-[11px] font-bold text-[#57534E]"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onAssignBillBuyer(b.id, {
                buyer_id: null,
                buyer_company: '',
                buyer: '',
                buyer_mobile: '',
                sale_status: 'Not Sold',
              });
              setEditingLotBuyerId(null);
            }}
            className="min-h-[34px] rounded-lg border border-[#D97706] bg-[#FFFBEB] text-[11px] font-bold text-[#92400E]"
          >
            Not Sold
          </button>
          <button
            type="button"
            disabled={!lotBuyerForm.buyer_company.trim() && !lotBuyerForm.buyer.trim()}
            onClick={() => {
              onAssignBillBuyer(b.id, {
                buyer_id: lotBuyerForm.buyer_id || null,
                buyer_company: lotBuyerForm.buyer_company.trim(),
                buyer: lotBuyerForm.buyer.trim(),
                buyer_mobile: lotBuyerForm.buyer_mobile.replace(/\D/g, '').slice(-10),
                sale_status: 'Sold',
              });
              setEditingLotBuyerId(null);
            }}
            className="min-h-[34px] rounded-lg bg-[#14532D] text-white text-[11px] font-bold disabled:opacity-40"
          >
            Save Buyer
          </button>
        </div>
      </div>
    );
  };

  const normalizedRange = useMemo(() => {
    const start =
      fromDate && toDate ? (fromDate <= toDate ? fromDate : toDate) : fromDate || toDate || today;
    const end =
      fromDate && toDate ? (fromDate <= toDate ? toDate : fromDate) : toDate || fromDate || today;
    return { start, end };
  }, [fromDate, toDate, today]);

  const isSingleDate = normalizedRange.start === normalizedRange.end;
  const dateSlug = isSingleDate
    ? normalizedRange.start
    : `${normalizedRange.start}_to_${normalizedRange.end}`;
  const dateDisplayLabel = isSingleDate
    ? normalizedRange.start
    : `${normalizedRange.start} → ${normalizedRange.end}`;

  const combinedBills = useMemo(() => {
    const hasMeaningfulDraft =
      activeDraft &&
      !activeDraft.locked &&
      !bills.some((b) => b.id === activeDraft.id) &&
      Boolean(
        activeDraft.farmer_name ||
          activeDraft.lot_number ||
          activeDraft.crop ||
          activeDraft.weight_quintals > 0 ||
          activeDraft.bags > 0 ||
          activeDraft.buyer_company ||
          activeDraft.buyer
      );
    return hasMeaningfulDraft && activeDraft ? [activeDraft, ...bills] : bills;
  }, [bills, activeDraft]);

  const filteredBills = useMemo(
    () => filterBillsByDateRange(combinedBills, normalizedRange.start, normalizedRange.end),
    [combinedBills, normalizedRange.start, normalizedRange.end]
  );

  const dateAdjustments = useMemo(() => {
    const prefix = `::${dateSlug}`;
    const result: Record<string, number> = {};
    for (const [k, val] of Object.entries(buyerHamaliMap)) {
      if (k.endsWith(prefix)) {
        result[k.slice(0, -prefix.length)] = Number(val) || 0;
      }
    }
    return result;
  }, [buyerHamaliMap, dateSlug]);

  const buyerReport = useMemo(
    () => aggregateBuyerLedger(filteredBills, buyers, dateAdjustments),
    [filteredBills, buyers, dateAdjustments]
  );

  const advanceList = useMemo(
    () => Object.entries(advances).filter(([, rec]) => Number(rec.balance) > 0),
    [advances]
  );

  if (!isOpen) return null;

  const totalQuintals = filteredBills.reduce((s, b) => s + (Number(b.weight_quintals) || 0), 0);
  const totalPayout = filteredBills.reduce((s, b) => s + (Number(b.net) || 0), 0);
  const totalDallali = filteredBills.reduce((s, b) => s + (Number(b.dallali) || 0), 0);

  const handleFromChange = (nextFrom: string) => {
    if (!nextFrom) return;
    setFromDate(nextFrom);
    if (nextFrom > toDate) {
      setToDate(nextFrom);
    }
  };

  const handleToChange = (nextTo: string) => {
    if (!nextTo) return;
    setToDate(nextTo);
    if (nextTo < fromDate) {
      setFromDate(nextTo);
    }
  };

  const handleSaveNewBuyer = (e: React.FormEvent) => {
    e.preventDefault();
    const company = buyerCompany.trim();
    const name = buyerName.trim();
    const cleanMob = buyerMobile.replace(/\D/g, '').slice(-10);

    if (!company && !name) {
      setBuyerFormError('Enter Company Name and Buyer Name.');
      return;
    }
    if (cleanMob && !/^[6-9]\d{9}$/.test(cleanMob)) {
      setBuyerFormError('Enter a valid 10-digit mobile number (or leave blank).');
      return;
    }

    onAddBuyer({
      company_name: company || name,
      buyer_name: name || company,
      mobile: cleanMob,
    });
    setBuyerCompany('');
    setBuyerName('');
    setBuyerMobile('');
    setBuyerFormError('');
    setShowAddBuyer(false);
  };

  const handleDownloadTop = (fmt: 'pdf' | 'csv' = downloadFormat) => {
    if (tab === 'bills') {
      if (filteredBills.length === 0) return;
      if (fmt === 'pdf') {
        downloadFarmerLedgerPdf(filteredBills, dateDisplayLabel, dateSlug, settings);
      } else {
        triggerCsvDownload(`MandiVani_Farmer_Ledger_${dateSlug}.csv`, buildLedgerCsv(filteredBills));
      }
    } else if (tab === 'buyers') {
      if (buyerReport.buyerEntries.length === 0 && buyerReport.notSoldBills.length === 0) return;
      if (fmt === 'pdf') {
        downloadBuyersSummaryPdf(buyerReport, dateDisplayLabel, dateSlug, settings);
      } else {
        triggerCsvDownload(
          `MandiVani_Buyers_Summary_${dateSlug}.csv`,
          buildBuyersSummaryCsv(buyerReport.buyerEntries)
        );
      }
    } else {
      if (advanceList.length === 0) return;
      if (fmt === 'pdf') {
        downloadAdvancesPdf(advanceList, today, settings);
      } else {
        triggerCsvDownload(`MandiVani_Advances_${today}.csv`, buildAdvancesCsv(advanceList));
      }
    }
  };

  const handleDownloadBuyerCsv = (entry: BuyerLedgerEntry) => {
    const slug = sanitizeFilePart(`${entry.companyName}_${entry.buyerName}`);
    triggerCsvDownload(`MandiVani_Buyer_${slug}_${dateSlug}.csv`, buildSingleBuyerCsv(entry));
  };

  const handleDownloadBillCsv = (b: BillRecord) => {
    const slug = sanitizeFilePart(b.serial_number || `LOT_${b.lot_number || 'draft'}`);
    triggerCsvDownload(`MandiVani_Patti_${slug}_${b.date || 'bill'}.csv`, buildSingleBillCsv(b));
  };

  const presets = [
    { label: 'Today', from: today, to: today },
    { label: 'Yesterday', from: yesterday, to: yesterday },
    { label: 'Yesterday–Today', from: yesterday, to: today },
    { label: '7 Days', from: sevenDaysAgo, to: today },
  ];

  const canDownload =
    tab === 'bills'
      ? filteredBills.length > 0
      : tab === 'buyers'
      ? buyerReport.buyerEntries.length > 0 || buyerReport.notSoldBills.length > 0
      : advanceList.length > 0;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#1C1917]/60">
      <div className="w-full max-w-[440px] h-full bg-[#FAF7EE] border-l border-[#CBD5E1] flex flex-col">
        {/* Header */}
        <div className="bg-[#14532D] text-white px-4 py-3.5 flex justify-between items-center gap-2">
          <div className="min-w-0">
            <h2 className="text-lg font-bold truncate">ಲೆಡ್ಜರ್ / Ledger</h2>
            <p className="text-xs text-[#BBF7D0] font-mono tabular-nums truncate">
              {dateDisplayLabel}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ledger"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10 shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Date Filter & Download Bar */}
        <div className="bg-white border-b border-[#CBD5E1] p-3 space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {presets.map((p) => {
              const active = fromDate === p.from && toDate === p.to;
              return (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setFromDate(p.from);
                    setToDate(p.to);
                  }}
                  className={`min-h-[34px] px-2.5 rounded-lg text-xs font-bold border transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'bg-[#14532D] border-[#14532D] text-white'
                      : 'bg-[#FAF7EE] border-[#CBD5E1] text-[#1C1917]'
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] font-semibold text-[#57534E] flex items-center gap-1 mb-0.5">
                <Calendar className="w-3 h-3" />
                From Date
              </span>
              <input
                type="date"
                value={fromDate}
                max={today}
                onChange={(e) => handleFromChange(e.target.value)}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] px-2 text-xs font-mono font-bold text-[#1C1917]"
              />
            </label>

            <label className="block">
              <span className="text-[11px] font-semibold text-[#57534E] flex items-center gap-1 mb-0.5">
                <Calendar className="w-3 h-3" />
                To Date
              </span>
              <input
                type="date"
                value={toDate}
                max={today}
                onChange={(e) => handleToChange(e.target.value)}
                className="w-full min-h-[38px] rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] px-2 text-xs font-mono font-bold text-[#1C1917]"
              />
            </label>
          </div>

          <div className="flex items-center gap-2">
            <div className="grid grid-cols-2 rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] p-0.5 shrink-0">
              <button
                type="button"
                onClick={() => setDownloadFormat('pdf')}
                className={`min-h-[34px] px-2.5 rounded-md text-xs font-bold transition-colors ${
                  downloadFormat === 'pdf'
                    ? 'bg-[#14532D] text-white'
                    : 'text-[#57534E]'
                }`}
              >
                PDF
              </button>
              <button
                type="button"
                onClick={() => setDownloadFormat('csv')}
                className={`min-h-[34px] px-2.5 rounded-md text-xs font-bold transition-colors ${
                  downloadFormat === 'csv'
                    ? 'bg-[#14532D] text-white'
                    : 'text-[#57534E]'
                }`}
              >
                Excel (CSV)
              </button>
            </div>

            <button
              type="button"
              disabled={!canDownload}
              onClick={() => handleDownloadTop(downloadFormat)}
              className="flex-1 min-h-[40px] rounded-xl bg-[#14532D] text-white px-2.5 text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40 truncate"
            >
              {downloadFormat === 'pdf' ? (
                <FileText className="w-4 h-4 shrink-0" />
              ) : (
                <Download className="w-4 h-4 shrink-0" />
              )}
              <span className="truncate">
                {tab === 'buyers'
                  ? `Download Buyers ${downloadFormat.toUpperCase()}`
                  : tab === 'bills'
                  ? `Download Farmer Bills ${downloadFormat.toUpperCase()}`
                  : `Download Advances ${downloadFormat.toUpperCase()}`}
              </span>
            </button>
          </div>
        </div>

        {/* Summary Strip */}
        {tab === 'buyers' ? (
          <div className="grid grid-cols-3 gap-2 p-3 bg-white border-b border-[#CBD5E1]">
            <div className="rounded-xl bg-[#FAF7EE] p-2.5 border border-[#CBD5E1]">
              <div className="text-[11px] font-semibold text-[#57534E]">Buyers Billed</div>
              <div className="text-sm font-extrabold font-mono text-[#14532D] tabular-nums">
                ₹{formatINR(buyerReport.overallTotals.totalBilledAmount)}
              </div>
              <div className="text-[10px] font-semibold text-[#57534E] tabular-nums">
                {buyerReport.overallTotals.totalBags} bags · {buyerReport.overallTotals.totalQuintals} Qtl
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7EE] p-2.5 border border-[#CBD5E1]">
              <div className="text-[11px] font-semibold text-[#57534E]">Active Buyers</div>
              <div className="text-sm font-extrabold font-mono text-[#14532D] tabular-nums">
                {buyerReport.overallTotals.buyerCount} / {buyerReport.buyerEntries.length}
              </div>
              <div className="text-[10px] font-semibold text-[#57534E] tabular-nums">
                {buyerReport.overallTotals.totalBills} lot(s) sold
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowNotSoldList((prev) => !prev)}
              className={`rounded-xl p-2.5 border text-left ${
                buyerReport.notSoldBills.length > 0
                  ? 'bg-[#FFFBEB] border-[#D97706]'
                  : 'bg-[#FAF7EE] border-[#CBD5E1]'
              }`}
            >
              <div className="text-[11px] font-semibold text-[#92400E]">Not Sold (Farmer)</div>
              <div className="text-sm font-extrabold font-mono text-[#B45309] tabular-nums">
                {buyerReport.notSoldBills.length} · ₹{formatINR(buyerReport.notSoldNetAmount)}
              </div>
              <div className="text-[10px] font-semibold text-[#92400E] tabular-nums">
                {buyerReport.notSoldBags} bags · {buyerReport.notSoldQuintals} Qtl
              </div>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 p-3 bg-white border-b border-[#CBD5E1]">
            <div className="rounded-xl bg-[#FAF7EE] p-2.5 border border-[#CBD5E1]">
              <div className="text-[11px] font-semibold text-[#57534E]">Total Wt</div>
              <div className="text-base font-extrabold font-mono text-[#14532D] tabular-nums">
                {totalQuintals.toFixed(2)} Qtl
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7EE] p-2.5 border border-[#CBD5E1]">
              <div className="text-[11px] font-semibold text-[#57534E]">Total Payout</div>
              <div className="text-base font-extrabold font-mono text-[#14532D] tabular-nums">
                ₹{formatINR(totalPayout)}
              </div>
            </div>
            <div className="rounded-xl bg-[#FAF7EE] p-2.5 border border-[#CBD5E1]">
              <div className="text-[11px] font-semibold text-[#57534E]">Dallali</div>
              <div className="text-base font-extrabold font-mono text-[#904D00] tabular-nums">
                ₹{formatINR(totalDallali)}
              </div>
            </div>
          </div>
        )}

        {/* Offline Queue Sync Bar */}
        <div className="px-4 py-2 bg-[#FFF8F6] border-b border-[#CBD5E1] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold">
            {isOnline ? (
              <Cloud className="w-4 h-4 text-[#14532D] shrink-0" />
            ) : (
              <CloudOff className="w-4 h-4 text-[#D97706] shrink-0" />
            )}
            <span>
              {syncQueue.length > 0
                ? `${syncQueue.length} item(s) queued for Google Sheet`
                : 'Saved locally · Sheet queue empty'}
            </span>
          </div>
          <button
            type="button"
            disabled={!isOnline || isSyncing || syncQueue.length === 0}
            onClick={onSyncNow}
            className="min-h-[34px] px-3 rounded-lg bg-[#14532D] text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40 shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            Sync
          </button>
        </div>

        {/* 3 Tabs: Buyers | Farmer Bills | Advances */}
        <div className="grid grid-cols-3 p-3 pb-0 gap-1.5">
          <button
            type="button"
            onClick={() => setTab('buyers')}
            className={`min-h-[42px] px-1 rounded-xl text-xs font-bold border whitespace-nowrap ${
              tab === 'buyers'
                ? 'bg-[#14532D] border-[#14532D] text-white'
                : 'bg-white border-[#CBD5E1] text-[#57534E]'
            }`}
          >
            Buyers ({buyerReport.buyerEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('bills')}
            className={`min-h-[42px] px-1 rounded-xl text-xs font-bold border whitespace-nowrap ${
              tab === 'bills'
                ? 'bg-[#14532D] border-[#14532D] text-white'
                : 'bg-white border-[#CBD5E1] text-[#57534E]'
            }`}
          >
            Farmer Bills ({filteredBills.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('advances')}
            className={`min-h-[42px] px-1 rounded-xl text-xs font-bold border whitespace-nowrap ${
              tab === 'advances'
                ? 'bg-[#14532D] border-[#14532D] text-white'
                : 'bg-white border-[#CBD5E1] text-[#57534E]'
            }`}
          >
            Advances ({advanceList.length})
          </button>
        </div>

        {/* Content List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {tab === 'buyers' ? (
            <>
              {/* Add Buyer Section (available before starting any farmer bill) */}
              <div className="rounded-xl bg-white border border-[#CBD5E1] p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Building2 className="w-4 h-4 text-[#14532D] shrink-0" />
                    <span className="text-xs font-bold text-[#1C1917] truncate">
                      Buyer Directory & Ledger
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBuyerFormError('');
                      setShowAddBuyer((prev) => !prev);
                    }}
                    className="min-h-[36px] px-2.5 rounded-lg bg-[#F0FDF4] border border-[#14532D] text-[#14532D] text-xs font-bold flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    {showAddBuyer ? 'Cancel' : 'Add Buyer'}
                  </button>
                </div>

                {showAddBuyer && (
                  <form onSubmit={handleSaveNewBuyer} className="pt-2 border-t border-[#E2E8F0] space-y-2">
                    <input
                      type="text"
                      value={buyerCompany}
                      onChange={(e) => setBuyerCompany(e.target.value)}
                      placeholder="Company Name * (e.g., Kaveri Agro Traders)"
                      className="w-full min-h-[42px] rounded-lg border border-[#CBD5E1] px-3 text-xs font-semibold"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={buyerName}
                        onChange={(e) => setBuyerName(e.target.value)}
                        placeholder="Buyer Name * (e.g., Suresh)"
                        className="w-full min-h-[42px] rounded-lg border border-[#CBD5E1] px-3 text-xs font-semibold"
                      />
                      <input
                        type="tel"
                        value={buyerMobile}
                        onChange={(e) => setBuyerMobile(e.target.value)}
                        placeholder="Mobile (10 digits)"
                        className="w-full min-h-[42px] rounded-lg border border-[#CBD5E1] px-3 text-xs font-mono font-semibold"
                      />
                    </div>
                    {buyerFormError && (
                      <div className="text-xs font-bold text-[#991B1B] bg-[#FEF2F2] border border-[#DC2626] rounded-lg px-2.5 py-1.5">
                        {buyerFormError}
                      </div>
                    )}
                    <button
                      type="submit"
                      className="w-full min-h-[42px] rounded-lg bg-[#14532D] text-white text-xs font-bold"
                    >
                      Save Buyer to Ledger
                    </button>
                  </form>
                )}
              </div>

              {/* Not Sold Lots Expandable List */}
              {buyerReport.notSoldBills.length > 0 && showNotSoldList && (
                <div className="rounded-xl bg-[#FFFBEB] border border-[#D97706] p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#92400E] flex items-center gap-1.5">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      Not Sold · Farmer Bills ({buyerReport.notSoldBills.length})
                    </span>
                    <span className="text-xs font-mono font-bold text-[#92400E] tabular-nums">
                      ₹{formatINR(buyerReport.notSoldNetAmount)} · {buyerReport.notSoldQuintals} Qtl
                    </span>
                  </div>
                  <div className="space-y-1.5">
                    {buyerReport.notSoldBills.map((b) => {
                      const payable = Number(b.net ?? getBillGrossAmount(b));
                      return (
                        <div
                          key={b.id}
                          className="rounded-lg bg-white border border-[#FDE68A] p-2.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-[#1C1917] truncate">
                                {b.serial_number || `LOT #${b.lot_number || '—'}`} · {b.farmer_name || 'Farmer'} · {b.crop || 'Crop'}
                              </div>
                              <div className="text-[11px] text-[#57534E] font-mono tabular-nums">
                                {b.date} · {b.bags || 0} bags · {b.weight_quintals || 0} Qtl ·{' '}
                                <span className={b.locked ? 'text-[#14532D] font-bold' : 'text-[#B45309] font-bold'}>
                                  {b.locked ? 'Bill Generated (Not Sold)' : 'Open Draft'}
                                </span>
                              </div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="text-xs font-extrabold font-mono text-[#14532D] tabular-nums">
                                ₹{formatINR(payable)}
                              </div>
                              <div className="text-[10px] font-semibold text-[#57534E]">
                                To Farmer
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                if (onEditBill) {
                                  onEditBill(b);
                                } else {
                                  onSelectBill(b);
                                  onClose();
                                }
                              }}
                              className="flex-1 min-h-[34px] px-2 rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] text-xs font-bold text-[#1C1917] whitespace-nowrap"
                            >
                              Edit Bill
                            </button>
                            {onAssignBillBuyer && (
                              <button
                                type="button"
                                onClick={() => openLotBuyerEditor(b)}
                                className="flex-1 min-h-[34px] px-2 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-xs font-bold whitespace-nowrap"
                              >
                                {editingLotBuyerId === b.id ? 'Close' : 'Assign Buyer'}
                              </button>
                            )}
                            {!b.locked ? (
                              <button
                                type="button"
                                onClick={() => onFinalizeBill(b)}
                                className="flex-1 min-h-[34px] px-2 rounded-lg bg-[#14532D] text-white text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Generate Bill (Not Sold)
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  onClick={() => downloadSingleBillPdf(b, settings)}
                                  className="min-h-[34px] px-2.5 rounded-lg border border-[#14532D] bg-[#F0FDF4] text-[#14532D] text-xs font-bold flex items-center gap-1"
                                >
                                  <FileText className="w-3.5 h-3.5" />
                                  PDF
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDownloadBillCsv(b)}
                                  className="min-h-[34px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#1C1917] text-xs font-bold flex items-center gap-1"
                                >
                                  <Download className="w-3.5 h-3.5" />
                                  CSV
                                </button>
                              </>
                            )}
                          </div>
                          {renderInlineBuyerEditor(b)}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Buyer Entries */}
              {buyerReport.buyerEntries.length === 0 ? (
                <div className="text-center py-8 text-sm text-[#57534E]">
                  No buyers registered yet. Tap <strong>Add Buyer</strong> above to enter Company Name, Buyer Name, and Mobile before starting farmer bills.
                </div>
              ) : (
                buyerReport.buyerEntries.map((entry) => {
                  const isExpanded = expandedBuyerKey === entry.key;
                  return (
                    <div
                      key={entry.key}
                      className="rounded-xl bg-white border border-[#CBD5E1] shadow-[0_2px_0_0_#CBD5E1] overflow-hidden"
                    >
                      <button
                        type="button"
                        onClick={() => setExpandedBuyerKey(isExpanded ? null : entry.key)}
                        className="w-full text-left p-3 space-y-1.5"
                      >
                        <div className="flex justify-between items-start gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-[#14532D] truncate">
                              {entry.companyName}
                            </div>
                            <div className="text-xs font-semibold text-[#1C1917] truncate">
                              {entry.buyerName}
                              {entry.mobile ? ` · ${entry.mobile}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <div className="font-extrabold font-mono text-base text-[#14532D] tabular-nums">
                              ₹{formatINR(entry.totalBilledAmount)}
                            </div>
                            <div className="text-[11px] font-mono font-semibold text-[#57534E] tabular-nums">
                              {entry.totalBags} bags · {entry.totalQuintals} Qtl
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center justify-between text-[11px] text-[#57534E] pt-1 border-t border-[#E2E8F0]">
                          <span className="truncate">
                            {entry.totalBills > 0
                              ? `${entry.totalBills} lot(s) from ${entry.farmerNames.join(', ')}`
                              : 'Registered buyer · No lots in this date range'}
                          </span>
                          {isExpanded ? (
                            <ChevronUp className="w-4 h-4 shrink-0" />
                          ) : (
                            <ChevronDown className="w-4 h-4 shrink-0" />
                          )}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="bg-[#FAF7EE] border-t border-[#CBD5E1] p-3 space-y-2.5">
                          {/* Optional Buyer Hamali added at buyer billing time */}
                          <div className="rounded-lg bg-white border border-[#CBD5E1] p-2.5 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-bold text-[#1C1917]">
                                Optional Buyer Hamali (ಹಮಾಲಿ)
                              </span>
                              <span className="font-mono font-bold text-[#14532D] tabular-nums">
                                Crop ₹{formatINR(entry.totalCropAmount)} + Hamali ₹{formatINR(entry.totalHamali)}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={
                                  hamaliDraftInputs[`${entry.key}::${dateSlug}`] ??
                                  (entry.addedBuyerHamali > 0 ? String(entry.addedBuyerHamali) : '')
                                }
                                onChange={(e) =>
                                  setHamaliDraftInputs((prev) => ({
                                    ...prev,
                                    [`${entry.key}::${dateSlug}`]: e.target.value,
                                  }))
                                }
                                placeholder="Add ₹ Hamali if buyer pays"
                                className="flex-1 min-h-[36px] rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] px-2.5 text-xs font-mono font-bold text-[#1C1917]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const compositeKey = `${entry.key}::${dateSlug}`;
                                  const rawVal = hamaliDraftInputs[compositeKey] ?? '';
                                  const amt = Math.max(0, Number(rawVal) || 0);
                                  const nextMap = { ...buyerHamaliMap };
                                  if (amt > 0) {
                                    nextMap[compositeKey] = amt;
                                  } else {
                                    delete nextMap[compositeKey];
                                  }
                                  setBuyerHamaliMap(nextMap);
                                  saveBuyerHamaliMap(nextMap);
                                }}
                                className="min-h-[36px] px-3 rounded-lg bg-[#14532D] text-white text-xs font-bold whitespace-nowrap"
                              >
                                Apply
                              </button>
                              {entry.addedBuyerHamali > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const compositeKey = `${entry.key}::${dateSlug}`;
                                    const nextMap = { ...buyerHamaliMap };
                                    delete nextMap[compositeKey];
                                    setBuyerHamaliMap(nextMap);
                                    saveBuyerHamaliMap(nextMap);
                                    setHamaliDraftInputs((prev) => ({
                                      ...prev,
                                      [compositeKey]: '',
                                    }));
                                  }}
                                  className="min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-xs font-bold text-[#57534E]"
                                >
                                  Clear
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={entry.bills.length === 0 && entry.totalHamali === 0}
                              onClick={() =>
                                downloadSingleBuyerPdf(entry, dateDisplayLabel, dateSlug, settings)
                              }
                              className="min-h-[40px] rounded-lg border border-[#14532D] bg-[#F0FDF4] text-[#14532D] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
                            >
                              <FileText className="w-3.5 h-3.5 shrink-0" />
                              Buyer PDF ({entry.bills.length})
                            </button>
                            <button
                              type="button"
                              disabled={entry.bills.length === 0 && entry.totalHamali === 0}
                              onClick={() => handleDownloadBuyerCsv(entry)}
                              className="min-h-[40px] rounded-lg border border-[#CBD5E1] bg-white text-[#1C1917] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
                            >
                              <Download className="w-3.5 h-3.5 text-[#14532D] shrink-0" />
                              Buyer Excel (CSV)
                            </button>
                          </div>

                          {entry.bills.length === 0 ? (
                            <div className="text-xs text-[#57534E] text-center py-2">
                              No crop purchases recorded for {dateDisplayLabel}.
                            </div>
                          ) : (
                            <div className="space-y-2">
                              {entry.bills.map((b) => {
                                const cropAmt = getBillGrossAmount(b);
                                const lotHamali = Number(b.buyer_hamali) || 0;
                                const billed = cropAmt + lotHamali;
                                return (
                                  <div
                                    key={b.id}
                                    className="rounded-lg bg-white border border-[#CBD5E1] p-2.5 space-y-1.5"
                                  >
                                    <div className="flex justify-between items-center text-xs gap-2">
                                      <span className="font-mono font-bold text-[#14532D] tabular-nums">
                                        {b.serial_number || `LOT #${b.lot_number || '—'}`} · {b.date}
                                      </span>
                                      <span
                                        className={`font-bold ${
                                          b.locked ? 'text-[#14532D]' : 'text-[#B45309]'
                                        }`}
                                      >
                                        {b.locked ? 'Finalized' : 'Open Draft'}
                                      </span>
                                    </div>
                                    <div className="flex justify-between items-baseline gap-2">
                                      <div className="text-xs font-bold text-[#1C1917] truncate">
                                        Farmer: {b.farmer_name || '—'} ({b.village_en || b.village_kn || '—'})
                                      </div>
                                      <div className="font-extrabold font-mono text-sm text-[#14532D] tabular-nums shrink-0">
                                        ₹{formatINR(billed)}
                                      </div>
                                    </div>
                                    <div className="text-[11px] text-[#57534E] font-mono tabular-nums">
                                      {b.crop || 'Crop'} · {b.bags || 0} bags · {b.weight_quintals || 0} Qtl @ ₹
                                      {formatINR(b.araju_rate)}/Qtl
                                      {lotHamali > 0 ? ` · +₹${formatINR(lotHamali)} Hamali` : ''}
                                    </div>

                                    <div className="flex flex-wrap gap-1.5 pt-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          if (onEditBill) {
                                            onEditBill(b);
                                          } else {
                                            onSelectBill(b);
                                            onClose();
                                          }
                                        }}
                                        className="flex-1 min-h-[36px] px-2 rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] text-xs font-bold text-[#1C1917] whitespace-nowrap"
                                      >
                                        Edit Bill
                                      </button>
                                      {onAssignBillBuyer && (
                                        <button
                                          type="button"
                                          onClick={() => openLotBuyerEditor(b)}
                                          className="flex-1 min-h-[36px] px-2 rounded-lg border border-[#14532D] bg-white text-[#14532D] text-xs font-bold whitespace-nowrap"
                                        >
                                          {editingLotBuyerId === b.id ? 'Close' : 'Change Buyer'}
                                        </button>
                                      )}
                                      {!b.locked && (
                                        <button
                                          type="button"
                                          onClick={() => onFinalizeBill(b)}
                                          className="flex-1 min-h-[36px] px-2 rounded-lg bg-[#14532D] text-white text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap"
                                        >
                                          <CheckCircle2 className="w-3.5 h-3.5" />
                                          Finalize
                                        </button>
                                      )}
                                    </div>
                                    {renderInlineBuyerEditor(b)}
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </>
          ) : tab === 'bills' ? (
            filteredBills.length === 0 ? (
              <div className="text-center py-10 text-sm text-[#57534E]">
                No bills found for {dateDisplayLabel}. Try another date or speak into the mic to create a Patti.
              </div>
            ) : (
              filteredBills.map((b) => {
                const sold = isBillSold(b);
                return (
                  <div
                    key={b.id}
                    className="rounded-xl bg-white border border-[#CBD5E1] p-3 shadow-[0_2px_0_0_#CBD5E1] space-y-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onSelectBill(b);
                        onClose();
                      }}
                      className="w-full text-left space-y-1"
                    >
                      <div className="flex justify-between items-center text-xs gap-2">
                        <span className="font-mono font-bold text-[#14532D] tabular-nums">
                          {b.serial_number || `LOT #${b.lot_number || '—'}`} · {b.date}
                        </span>
                        <span
                          className={`font-bold shrink-0 ${
                            b.locked
                              ? b.payment_status === 'Paid'
                                ? 'text-[#14532D]'
                                : 'text-[#B45309]'
                              : 'text-[#B45309]'
                          }`}
                        >
                          {b.locked
                            ? `${b.payment_status || 'Pending'} · ${b.payment_mode || 'Cash'}`
                            : 'Open Draft'}
                        </span>
                      </div>
                      <div className="flex justify-between items-baseline gap-2">
                        <div className="font-bold text-sm text-[#1C1917] truncate">
                          {b.farmer_name || 'Farmer'} · {b.village_kn || b.village_en || '—'}
                        </div>
                        <div className="font-extrabold font-mono text-base text-[#14532D] tabular-nums shrink-0">
                          ₹{formatINR(b.net ?? getBillGrossAmount(b))}
                        </div>
                      </div>
                      <div className="text-xs text-[#57534E] tabular-nums">
                        Lot #{b.lot_number || '—'} · {b.crop || 'Crop'} · {b.bags || 0} bags ·{' '}
                        {b.weight_quintals || 0} Qtl @ ₹{formatINR(b.araju_rate)}
                      </div>
                      <div className="text-[11px] font-semibold">
                        {sold ? (
                          <span className="text-[#14532D]">
                            Sold · Buyer: {[b.buyer_company, b.buyer, b.buyer_mobile].filter(Boolean).join(' · ')}
                          </span>
                        ) : (
                          <span className="text-[#B45309]">
                            Not Sold · Amount Payable to Farmer (₹{formatINR(b.net ?? getBillGrossAmount(b))})
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="pt-1.5 border-t border-[#E2E8F0] flex flex-wrap gap-1.5">
                      {onEditBill && (
                        <button
                          type="button"
                          onClick={() => onEditBill(b)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#14532D] bg-[#F0FDF4] text-[#14532D] text-xs font-bold"
                        >
                          Edit
                        </button>
                      )}
                      {onAssignBillBuyer && (
                        <button
                          type="button"
                          onClick={() => openLotBuyerEditor(b)}
                          className="min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] bg-white text-[#1C1917] text-xs font-bold"
                        >
                          {editingLotBuyerId === b.id ? 'Close' : sold ? 'Change Buyer' : 'Assign Buyer'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => downloadSingleBillPdf(b, settings)}
                        className="min-h-[36px] px-2.5 rounded-lg border border-[#14532D] bg-[#F0FDF4] text-[#14532D] text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        PDF
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadBillCsv(b)}
                        className="min-h-[36px] px-2.5 rounded-lg border border-[#CBD5E1] bg-[#FAF7EE] text-[#1C1917] text-xs font-bold flex items-center justify-center gap-1"
                      >
                        <Download className="w-3.5 h-3.5" />
                        CSV
                      </button>
                      {!b.locked && (
                        <button
                          type="button"
                          onClick={() => onFinalizeBill(b)}
                          className="flex-1 min-h-[36px] px-2.5 rounded-lg bg-[#14532D] text-white text-xs font-bold flex items-center justify-center gap-1 whitespace-nowrap"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Finalize
                        </button>
                      )}
                    </div>
                    {renderInlineBuyerEditor(b)}
                  </div>
                );
              })
            )
          ) : advanceList.length === 0 ? (
            <div className="text-center py-10 text-sm text-[#57534E]">
              No pending farmer advances. Say "Challakere Ramesh ge 5000 advance kodi" to record one.
            </div>
          ) : (
            advanceList.map(([key, rec]) => (
              <div
                key={key}
                className="rounded-xl bg-white border border-[#CBD5E1] p-3 flex justify-between items-center"
              >
                <div>
                  <div className="font-bold text-sm text-[#1C1917]">{rec.farmer_name}</div>
                  <div className="text-xs text-[#57534E]">{rec.village}</div>
                </div>
                <div className="flex items-center gap-1 font-extrabold font-mono text-base text-[#991B1B] tabular-nums">
                  <IndianRupee className="w-4 h-4" />
                  {formatINR(rec.balance)}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
