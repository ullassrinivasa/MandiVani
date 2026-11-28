import React, { useState } from 'react';
import { X, RefreshCw, CloudOff, Cloud, IndianRupee } from 'lucide-react';
import type { AdvanceRecord, BillRecord, SyncQueueItem } from '../types/mandi';
import { formatINR, getTodayISO } from '../utils/calculations';

interface LedgerDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  bills: BillRecord[];
  advances: Record<string, AdvanceRecord>;
  syncQueue: SyncQueueItem[];
  isOnline: boolean;
  isSyncing: boolean;
  onSyncNow: () => void;
  onSelectBill: (bill: BillRecord) => void;
}

export default function LedgerDrawer({
  isOpen,
  onClose,
  bills,
  advances,
  syncQueue,
  isOnline,
  isSyncing,
  onSyncNow,
  onSelectBill,
}: LedgerDrawerProps) {
  const [tab, setTab] = useState<'today' | 'advances'>('today');

  if (!isOpen) return null;

  const today = getTodayISO();
  const todaysBills = bills.filter((b) => b.date === today);
  const totalQuintals = todaysBills.reduce((s, b) => s + (Number(b.weight_quintals) || 0), 0);
  const totalPayout = todaysBills.reduce((s, b) => s + (Number(b.net) || 0), 0);
  const totalDallali = todaysBills.reduce((s, b) => s + (Number(b.dallali) || 0), 0);

  const advanceList = Object.entries(advances).filter(([, rec]) => Number(rec.balance) > 0);

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-[#1C1917]/60">
      <div className="w-full max-w-[440px] h-full bg-[#FAF7EE] border-l border-[#CBD5E1] flex flex-col">
        <div className="bg-[#14532D] text-white px-4 py-4 flex justify-between items-center">
          <div>
            <h2 className="text-lg font-bold">ಇಂದಿನ ಲೆಡ್ಜರ್ / Today's Ledger</h2>
            <p className="text-xs text-[#BBF7D0] font-mono tabular-nums">{today}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close ledger"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Summary Strip */}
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

        {/* Offline Queue Sync Bar */}
        <div className="px-4 py-2.5 bg-[#FFF8F6] border-b border-[#CBD5E1] flex items-center justify-between gap-2">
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
            className="min-h-[36px] px-3 rounded-lg bg-[#14532D] text-white text-xs font-bold flex items-center gap-1 disabled:opacity-40"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />
            Sync
          </button>
        </div>

        {/* Tabs */}
        <div className="grid grid-cols-2 p-3 pb-0 gap-2">
          <button
            type="button"
            onClick={() => setTab('today')}
            className={`min-h-[44px] rounded-xl text-xs font-bold border ${
              tab === 'today'
                ? 'bg-[#14532D] border-[#14532D] text-white'
                : 'bg-white border-[#CBD5E1] text-[#57534E]'
            }`}
          >
            Bills ({todaysBills.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('advances')}
            className={`min-h-[44px] rounded-xl text-xs font-bold border ${
              tab === 'advances'
                ? 'bg-[#14532D] border-[#14532D] text-white'
                : 'bg-white border-[#CBD5E1] text-[#57534E]'
            }`}
          >
            Pending Advances ({advanceList.length})
          </button>
        </div>

        {/* Content List */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {tab === 'today' ? (
            todaysBills.length === 0 ? (
              <div className="text-center py-10 text-sm text-[#57534E]">
                No confirmed bills yet today. Speak into the mic to create a Patti.
              </div>
            ) : (
              todaysBills.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => {
                    onSelectBill(b);
                    onClose();
                  }}
                  className="w-full text-left rounded-xl bg-white border border-[#CBD5E1] p-3 shadow-[0_2px_0_0_#CBD5E1] space-y-1"
                >
                  <div className="flex justify-between items-center text-xs">
                    <span className="font-mono font-bold text-[#14532D]">
                      {b.serial_number}
                    </span>
                    <span
                      className={`font-bold ${
                        b.payment_status === 'Paid' ? 'text-[#14532D]' : 'text-[#B45309]'
                      }`}
                    >
                      {b.payment_status || 'Pending'} · {b.payment_mode || 'Cash'}
                    </span>
                  </div>
                  <div className="flex justify-between items-baseline">
                    <div className="font-bold text-sm text-[#1C1917]">
                      {b.farmer_name} · {b.village_kn || b.village_en}
                    </div>
                    <div className="font-extrabold font-mono text-base text-[#14532D] tabular-nums">
                      ₹{formatINR(b.net)}
                    </div>
                  </div>
                  <div className="text-xs text-[#57534E] tabular-nums">
                    Lot #{b.lot_number} · {b.crop} · {b.weight_quintals} Qtl @ ₹
                    {formatINR(b.araju_rate)}
                  </div>
                </button>
              ))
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
