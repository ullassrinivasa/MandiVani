import type {
  AdvanceRecord,
  BillRecord,
  BuyerRecord,
  MerchantSettings,
  SyncQueueItem,
} from '../types/mandi';

const KEYS = {
  SETTINGS: 'mandivani_settings_v1',
  BILLS: 'mandivani_bills_v1',
  ADVANCES: 'mandivani_advances_v1',
  BUYERS: 'mandivani_buyers_v1',
  BUYER_HAMALI_ADJ: 'mandivani_buyer_hamali_v1',
  SYNC_QUEUE: 'mandivani_sync_queue_v1',
  SERIAL_COUNTER: 'mandivani_serial_counter_v1',
};

export const DEFAULT_SETTINGS: MerchantSettings = {
  onboarded: true,
  shopName: 'APMC Commission Agent',
  licenseNumber: '',
  yardName: '',
  commissionType: 'percent',
  defaultCommissionPercent: 2,
  flatPerQuintal: 25,
  cessPercent: 0.6,
  warningThresholdPercent: 5,
  cropCommissions: {},
  wisprFlowUrl: '',
};

export function normalizeWisprFlowUrl(raw?: string): string {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  if (/^(javascript|data|vbscript|file):/i.test(trimmed)) return '';
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
    return /^(https?|wisprflow|shortcuts|intent):/i.test(trimmed) ? trimmed : '';
  }
  return `https://${trimmed}`;
}

export function loadSettings(): MerchantSettings {
  try {
    const raw = localStorage.getItem(KEYS.SETTINGS);
    return raw ? { ...DEFAULT_SETTINGS, ...JSON.parse(raw) } : DEFAULT_SETTINGS;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: MerchantSettings): void {
  localStorage.setItem(KEYS.SETTINGS, JSON.stringify(settings));
}

export function loadBills(): BillRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.BILLS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveBills(bills: BillRecord[]): void {
  localStorage.setItem(KEYS.BILLS, JSON.stringify(bills));
}

export function loadBuyers(): BuyerRecord[] {
  try {
    const raw = localStorage.getItem(KEYS.BUYERS);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveBuyers(buyers: BuyerRecord[]): void {
  localStorage.setItem(KEYS.BUYERS, JSON.stringify(buyers));
}

export function upsertBuyer(
  existing: BuyerRecord[],
  input: {
    id?: string | null;
    company_name: string;
    buyer_name: string;
    mobile: string;
  }
): { buyers: BuyerRecord[]; buyer: BuyerRecord } {
  const company = String(input.company_name || '').trim();
  const name = String(input.buyer_name || '').trim();
  const mobile = String(input.mobile || '').replace(/\D/g, '').slice(-10);

  const matchIdx = existing.findIndex(
    (b) =>
      (input.id && b.id === input.id) ||
      (mobile && b.mobile === mobile && b.company_name.toLowerCase() === company.toLowerCase()) ||
      (!mobile &&
        b.company_name.toLowerCase() === company.toLowerCase() &&
        b.buyer_name.toLowerCase() === name.toLowerCase())
  );

  if (matchIdx >= 0) {
    const updated: BuyerRecord = {
      ...existing[matchIdx],
      company_name: company || existing[matchIdx].company_name,
      buyer_name: name || existing[matchIdx].buyer_name,
      mobile: mobile || existing[matchIdx].mobile,
    };
    const next = [...existing];
    next[matchIdx] = updated;
    return { buyers: next, buyer: updated };
  }

  const created: BuyerRecord = {
    id: `buyer_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    company_name: company,
    buyer_name: name,
    mobile,
    created_at: new Date().toISOString(),
  };
  return { buyers: [created, ...existing], buyer: created };
}

export function getFarmerKey(name: string, villageEnOrKn: string): string {
  const n = String(name || '').trim().toLowerCase();
  const v = String(villageEnOrKn || '').trim().toLowerCase();
  return `${n}::${v}`;
}

export function loadAdvances(): Record<string, AdvanceRecord> {
  try {
    const raw = localStorage.getItem(KEYS.ADVANCES);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveAdvances(advances: Record<string, AdvanceRecord>): void {
  localStorage.setItem(KEYS.ADVANCES, JSON.stringify(advances));
}

export function getNextSerialNumber(shopCode: string): string {
  const curr = Number(localStorage.getItem(KEYS.SERIAL_COUNTER) || 0) + 1;
  localStorage.setItem(KEYS.SERIAL_COUNTER, String(curr));
  return `${String(curr).padStart(4, '0')} ${shopCode}`;
}

export function loadSyncQueue(): SyncQueueItem[] {
  try {
    const raw = localStorage.getItem(KEYS.SYNC_QUEUE);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function saveSyncQueue(queue: SyncQueueItem[]): void {
  localStorage.setItem(KEYS.SYNC_QUEUE, JSON.stringify(queue));
}

export function enqueueSyncItem(item: SyncQueueItem): SyncQueueItem[] {
  const queue = loadSyncQueue();
  queue.push({ ...item, queuedAt: new Date().toISOString() });
  saveSyncQueue(queue);
  return queue;
}

export function loadBuyerHamaliMap(): Record<string, number> {
  try {
    const raw = localStorage.getItem(KEYS.BUYER_HAMALI_ADJ);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function saveBuyerHamaliMap(map: Record<string, number>): void {
  localStorage.setItem(KEYS.BUYER_HAMALI_ADJ, JSON.stringify(map));
}
