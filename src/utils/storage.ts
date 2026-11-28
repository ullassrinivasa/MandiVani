import type {
  AdvanceRecord,
  BillRecord,
  MerchantSettings,
  SyncQueueItem,
} from '../types/mandi';

const KEYS = {
  SETTINGS: 'mandivani_settings_v1',
  BILLS: 'mandivani_bills_v1',
  ADVANCES: 'mandivani_advances_v1',
  SYNC_QUEUE: 'mandivani_sync_queue_v1',
  SERIAL_COUNTER: 'mandivani_serial_counter_v1',
};

export const DEFAULT_SETTINGS: MerchantSettings = {
  onboarded: false,
  shopName: '',
  licenseNumber: '',
  yardName: '',
  commissionType: 'percent',
  defaultCommissionPercent: 2,
  flatPerQuintal: 25,
  cessPercent: 0.6,
  warningThresholdPercent: 5,
  cropCommissions: {},
};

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
