import type {
  AdvanceRecord,
  BillMath,
  BillRecord,
  BillValidation,
  BuyerRecord,
  CommissionType,
  MerchantSettings,
} from '../types/mandi';

export const round2 = (n: number): number => Math.round((Number(n) || 0) * 100) / 100;

export const formatINR = (n: number | undefined | null): string => {
  const num = Number(n) || 0;
  return new Intl.NumberFormat('en-IN', {
    maximumFractionDigits: 2,
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
  }).format(num);
};

export function getTodayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getOffsetDateISO(daysOffset: number, baseDate: Date = new Date()): string {
  const dt = new Date(baseDate.getFullYear(), baseDate.getMonth(), baseDate.getDate() + daysOffset);
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function filterBillsByDateRange(
  bills: BillRecord[],
  fromDate: string,
  toDate: string
): BillRecord[] {
  const start = fromDate && toDate ? (fromDate <= toDate ? fromDate : toDate) : fromDate || toDate || '';
  const end = fromDate && toDate ? (fromDate <= toDate ? toDate : fromDate) : toDate || fromDate || '';

  return bills
    .filter((b) => {
      const billDate = String(b.date || '').trim();
      if (!billDate) return false;
      if (start && billDate < start) return false;
      if (end && billDate > end) return false;
      return true;
    })
    .sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return String(b.confirmed_at || b.id || '').localeCompare(String(a.confirmed_at || a.id || ''));
    });
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  let str = String(value);
  if (/^[=+@]/.test(str) || (/^-/.test(str) && Number.isNaN(Number(str)))) {
    str = `'${str}`;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildLedgerCsv(bills: BillRecord[]): string {
  const headers = [
    'Date',
    'Serial No',
    'Lot No',
    'Farmer Name',
    'Village (EN)',
    'Village (KN)',
    'Mobile',
    'Crop',
    'Sale Status',
    'Buyer',
    'Bags',
    'Net Weight (Qtl)',
    'Araju Rate (INR)',
    'Gross (INR)',
    'Commission Attribution',
    'Dallali (INR)',
    'Cess % (Incl. in Dallali)',
    'APMC Cess Portion (INR)',
    'Hamali (Farmer, INR)',
    'Hamali (Buyer, INR)',
    'Tuka (INR)',
    'Other Deductions (INR)',
    'Advance Today (INR)',
    'Earlier Advance Recovered (INR)',
    'Total Deductions (INR)',
    'Net Payout (INR)',
    'Remaining Advance Balance (INR)',
    'Payment Status',
    'Payment Mode',
    'Promised Date',
    'Confirmed At',
  ];

  const rows = bills.map((b) => [
    b.date,
    b.serial_number || 'DRAFT',
    b.lot_number,
    b.farmer_name,
    b.village_en,
    b.village_kn,
    b.mobile,
    b.crop,
    isBillSold(b) ? 'Sold' : 'Not Sold',
    [b.buyer_company, b.buyer, b.buyer_mobile].filter(Boolean).join(' / ') || 'Not Sold',
    Number(b.bags) || 0,
    round2(Number(b.weight_quintals) || 0),
    round2(Number(b.araju_rate) || 0),
    round2(Number(b.gross) || 0),
    b.dallali_attribution || '',
    round2(Number(b.dallali) || 0),
    round2(Number(b.applied_cess_percent) || 0),
    round2(Number(b.cess) || 0),
    round2(Number(b.hamali) || 0),
    round2(Number(b.buyer_hamali) || 0),
    round2(Number(b.tuka) || 0),
    round2(Number(b.other_deductions) || 0),
    round2(Number(b.advance_today) || 0),
    round2(Number(b.earlier_advance_recovered) || 0),
    round2(Number(b.deductions) || 0),
    round2(Number(b.net) || 0),
    round2(Number(b.balance_remaining) || 0),
    b.payment_status || 'Pending',
    b.payment_mode || 'Cash',
    b.promised_date || '',
    b.confirmed_at || '',
  ]);

  const totalBags = bills.reduce((s, b) => s + (Number(b.bags) || 0), 0);
  const totalWeight = round2(bills.reduce((s, b) => s + (Number(b.weight_quintals) || 0), 0));
  const totalGross = round2(bills.reduce((s, b) => s + (Number(b.gross) || 0), 0));
  const totalDallali = round2(bills.reduce((s, b) => s + (Number(b.dallali) || 0), 0));
  const totalCess = round2(bills.reduce((s, b) => s + (Number(b.cess) || 0), 0));
  const totalHamali = round2(bills.reduce((s, b) => s + (Number(b.hamali) || 0), 0));
  const totalBuyerHamali = round2(bills.reduce((s, b) => s + (Number(b.buyer_hamali) || 0), 0));
  const totalTuka = round2(bills.reduce((s, b) => s + (Number(b.tuka) || 0), 0));
  const totalOtherDeductions = round2(
    bills.reduce((s, b) => s + (Number(b.other_deductions) || 0), 0)
  );
  const totalAdvanceToday = round2(bills.reduce((s, b) => s + (Number(b.advance_today) || 0), 0));
  const totalEarlierRecovered = round2(
    bills.reduce((s, b) => s + (Number(b.earlier_advance_recovered) || 0), 0)
  );
  const totalDeductions = round2(bills.reduce((s, b) => s + (Number(b.deductions) || 0), 0));
  const totalNet = round2(bills.reduce((s, b) => s + (Number(b.net) || 0), 0));

  const totalsRow = [
    'TOTAL',
    `${bills.length} bill(s)`,
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    totalBags,
    totalWeight,
    '',
    totalGross,
    '',
    totalDallali,
    '',
    totalCess,
    totalHamali,
    totalBuyerHamali,
    totalTuka,
    totalOtherDeductions,
    totalAdvanceToday,
    totalEarlierRecovered,
    totalDeductions,
    totalNet,
    '',
    '',
    '',
    '',
    '',
  ];

  const lines = [headers, ...rows, totalsRow].map((r) => r.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildSingleBillCsv(bill: BillRecord): string {
  return buildLedgerCsv([bill]);
}

export function buildAdvancesCsv(advances: Array<[string, AdvanceRecord]>): string {
  const headers = ['Farmer Name', 'Village', 'Pending Balance (INR)', 'Last Updated'];
  const rows = advances.map(([, rec]) => [
    rec.farmer_name,
    rec.village,
    round2(Number(rec.balance) || 0),
    rec.updatedAt || '',
  ]);
  const totalBalance = round2(
    advances.reduce((s, [, rec]) => s + (Number(rec.balance) || 0), 0)
  );
  const totalsRow = ['TOTAL', `${advances.length} farmer(s)`, totalBalance, ''];
  const lines = [headers, ...rows, totalsRow].map((r) => r.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

export interface BuyerLedgerEntry {
  key: string;
  buyerId: string | null;
  companyName: string;
  buyerName: string;
  mobile: string;
  bills: BillRecord[];
  farmerNames: string[];
  totalBills: number;
  lockedCount: number;
  draftCount: number;
  totalBags: number;
  totalQuintals: number;
  totalCropAmount: number;
  lotBuyerHamali: number;
  addedBuyerHamali: number;
  totalHamali: number;
  totalBilledAmount: number;
}

export interface BuyerLedgerReport {
  buyerEntries: BuyerLedgerEntry[];
  notSoldBills: BillRecord[];
  notSoldBags: number;
  notSoldQuintals: number;
  notSoldNetAmount: number;
  overallTotals: {
    buyerCount: number;
    totalBills: number;
    totalBags: number;
    totalQuintals: number;
    totalCropAmount: number;
    totalBuyerHamali: number;
    totalBilledAmount: number;
  };
}

export function isBillSold(bill: Partial<BillRecord>): boolean {
  if (bill.sale_status === 'Not Sold') return false;
  const hasBuyer = Boolean(
    String(bill.buyer_company || '').trim() ||
      String(bill.buyer || '').trim() ||
      String(bill.buyer_id || '').trim()
  );
  return hasBuyer;
}

export function getBillGrossAmount(bill: Partial<BillRecord>): number {
  if (bill.gross !== undefined && bill.gross !== null && Number.isFinite(Number(bill.gross))) {
    return round2(Number(bill.gross));
  }
  const weight =
    Number(bill.weight_quintals) > 0
      ? round2(Number(bill.weight_quintals))
      : Number(bill.gross_weight) > 0
      ? round2(Math.max(0, Number(bill.gross_weight) - (Number(bill.tare) || 0)) / 100)
      : 0;
  return round2(weight * (Number(bill.araju_rate) || 0));
}

function getBuyerGroupKey(company: string, name: string, mobile: string, buyerId?: string | null): string {
  if (buyerId) return `id:${buyerId}`;
  const cleanMob = String(mobile || '').replace(/\D/g, '').slice(-10);
  return `${company.trim().toLowerCase()}::${name.trim().toLowerCase()}::${cleanMob}`;
}

export function aggregateBuyerLedger(
  bills: BillRecord[],
  registeredBuyers: BuyerRecord[] = [],
  buyerHamaliAdjustments: Record<string, number> = {}
): BuyerLedgerReport {
  const map = new Map<string, BuyerLedgerEntry>();
  const idToKey = new Map<string, string>();
  const nameMobToKey = new Map<string, string>();

  for (const reg of registeredBuyers) {
    const cleanMob = String(reg.mobile || '').replace(/\D/g, '').slice(-10);
    const key = getBuyerGroupKey(reg.company_name, reg.buyer_name, cleanMob, reg.id);
    map.set(key, {
      key,
      buyerId: reg.id,
      companyName: reg.company_name,
      buyerName: reg.buyer_name,
      mobile: cleanMob,
      bills: [],
      farmerNames: [],
      totalBills: 0,
      lockedCount: 0,
      draftCount: 0,
      totalBags: 0,
      totalQuintals: 0,
      totalCropAmount: 0,
      lotBuyerHamali: 0,
      addedBuyerHamali: 0,
      totalHamali: 0,
      totalBilledAmount: 0,
    });
    idToKey.set(reg.id, key);
    const fallbackKey = `${reg.company_name.trim().toLowerCase()}::${reg.buyer_name
      .trim()
      .toLowerCase()}`;
    if (!nameMobToKey.has(fallbackKey)) {
      nameMobToKey.set(fallbackKey, key);
    }
    if (reg.buyer_name.trim()) {
      const nameOnly = reg.buyer_name.trim().toLowerCase();
      if (!nameMobToKey.has(`name:${nameOnly}`)) {
        nameMobToKey.set(`name:${nameOnly}`, key);
      }
    }
  }

  const notSoldBills: BillRecord[] = [];

  for (const bill of bills) {
    if (!isBillSold(bill)) {
      notSoldBills.push(bill);
      continue;
    }

    const company = String(bill.buyer_company || '').trim();
    const buyerName = String(bill.buyer || '').trim();
    const mobile = String(bill.buyer_mobile || '').replace(/\D/g, '').slice(-10);

    let key = bill.buyer_id && idToKey.get(bill.buyer_id);
    if (!key) {
      const pairKey = `${company.toLowerCase()}::${buyerName.toLowerCase()}`;
      key =
        nameMobToKey.get(pairKey) ||
        (buyerName ? nameMobToKey.get(`name:${buyerName.toLowerCase()}`) : undefined);
    }
    if (!key) {
      key = getBuyerGroupKey(company, buyerName, mobile, null);
    }

    let entry = map.get(key);
    if (!entry) {
      entry = {
        key,
        buyerId: bill.buyer_id || null,
        companyName: company || buyerName || 'Buyer',
        buyerName: buyerName || company || 'Buyer',
        mobile,
        bills: [],
        farmerNames: [],
        totalBills: 0,
        lockedCount: 0,
        draftCount: 0,
        totalBags: 0,
        totalQuintals: 0,
        totalCropAmount: 0,
        lotBuyerHamali: 0,
        addedBuyerHamali: 0,
        totalHamali: 0,
        totalBilledAmount: 0,
      };
      map.set(key, entry);
    }

    entry.bills.push(bill);
    entry.totalBills += 1;
    if (bill.locked) entry.lockedCount += 1;
    else entry.draftCount += 1;

    const bags = Number(bill.bags) || 0;
    const qtl = Number(bill.weight_quintals) || 0;
    const cropAmt = getBillGrossAmount(bill);
    const lotHamali = round2(Number(bill.buyer_hamali) || 0);

    entry.totalBags += bags;
    entry.totalQuintals = round2(entry.totalQuintals + qtl);
    entry.totalCropAmount = round2(entry.totalCropAmount + cropAmt);
    entry.lotBuyerHamali = round2(entry.lotBuyerHamali + lotHamali);

    const farmerLabel = bill.farmer_name
      ? `${bill.farmer_name}${bill.village_en ? ` (${bill.village_en})` : ''}`
      : '';
    if (farmerLabel && !entry.farmerNames.includes(farmerLabel)) {
      entry.farmerNames.push(farmerLabel);
    }
  }

  for (const entry of map.values()) {
    const added = round2(Math.max(0, Number(buyerHamaliAdjustments[entry.key]) || 0));
    entry.addedBuyerHamali = added;
    entry.totalHamali = round2(entry.lotBuyerHamali + added);
    entry.totalBilledAmount = round2(entry.totalCropAmount + entry.totalHamali);
  }

  const buyerEntries = Array.from(map.values()).sort((a, b) => {
    if (b.totalBilledAmount !== a.totalBilledAmount) {
      return b.totalBilledAmount - a.totalBilledAmount;
    }
    if (b.totalBills !== a.totalBills) {
      return b.totalBills - a.totalBills;
    }
    return a.companyName.localeCompare(b.companyName);
  });

  const notSoldBags = notSoldBills.reduce((s, b) => s + (Number(b.bags) || 0), 0);
  const notSoldQuintals = round2(
    notSoldBills.reduce((s, b) => s + (Number(b.weight_quintals) || 0), 0)
  );
  const notSoldNetAmount = round2(
    notSoldBills.reduce((s, b) => {
      if (b.net !== undefined && b.net !== null && Number.isFinite(Number(b.net))) {
        return s + Number(b.net);
      }
      return s + getBillGrossAmount(b);
    }, 0)
  );

  const activeBuyers = buyerEntries.filter((e) => e.totalBills > 0 || e.totalHamali > 0);

  return {
    buyerEntries,
    notSoldBills,
    notSoldBags,
    notSoldQuintals,
    notSoldNetAmount,
    overallTotals: {
      buyerCount: activeBuyers.length,
      totalBills: activeBuyers.reduce((s, e) => s + e.totalBills, 0),
      totalBags: activeBuyers.reduce((s, e) => s + e.totalBags, 0),
      totalQuintals: round2(activeBuyers.reduce((s, e) => s + e.totalQuintals, 0)),
      totalCropAmount: round2(activeBuyers.reduce((s, e) => s + e.totalCropAmount, 0)),
      totalBuyerHamali: round2(activeBuyers.reduce((s, e) => s + e.totalHamali, 0)),
      totalBilledAmount: round2(activeBuyers.reduce((s, e) => s + e.totalBilledAmount, 0)),
    },
  };
}

export function buildBuyersSummaryCsv(entries: BuyerLedgerEntry[]): string {
  const headers = [
    'Company Name',
    'Buyer Name',
    'Buyer Mobile',
    'Total Bills',
    'Total Bags',
    'Total Quintals (Qtl)',
    'Crop Amount (INR)',
    'Optional Buyer Hamali (INR)',
    'Total Billed Amount (INR)',
    'Farmers Bought From',
  ];

  const rows = entries.map((e) => [
    e.companyName,
    e.buyerName,
    e.mobile,
    e.totalBills,
    e.totalBags,
    round2(e.totalQuintals),
    round2(e.totalCropAmount),
    round2(e.totalHamali),
    round2(e.totalBilledAmount),
    e.farmerNames.join(' | '),
  ]);

  const totalBills = entries.reduce((s, e) => s + e.totalBills, 0);
  const totalBags = entries.reduce((s, e) => s + e.totalBags, 0);
  const totalQtl = round2(entries.reduce((s, e) => s + e.totalQuintals, 0));
  const totalCrop = round2(entries.reduce((s, e) => s + e.totalCropAmount, 0));
  const totalHamali = round2(entries.reduce((s, e) => s + e.totalHamali, 0));
  const totalBilled = round2(entries.reduce((s, e) => s + e.totalBilledAmount, 0));

  const totalsRow = [
    'TOTAL',
    `${entries.length} buyer(s)`,
    '',
    totalBills,
    totalBags,
    totalQtl,
    totalCrop,
    totalHamali,
    totalBilled,
    '',
  ];

  const lines = [headers, ...rows, totalsRow].map((r) => r.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

export function buildSingleBuyerCsv(entry: BuyerLedgerEntry): string {
  const headers = [
    'Date',
    'Serial No',
    'Lot No',
    'Company Name',
    'Buyer Name',
    'Buyer Mobile',
    'Farmer Name',
    'Farmer Village',
    'Farmer Mobile',
    'Crop',
    'Bags',
    'Net Weight (Qtl)',
    'Araju Rate (INR/Qtl)',
    'Crop Amount (INR)',
    'Buyer Hamali (INR)',
    'Total Billed (INR)',
    'Bill Status',
    'Payment Status',
  ];

  const rows = entry.bills.map((b) => {
    const cropAmt = getBillGrossAmount(b);
    const lotHamali = round2(Number(b.buyer_hamali) || 0);
    return [
      b.date,
      b.serial_number || 'DRAFT',
      b.lot_number,
      entry.companyName,
      entry.buyerName,
      entry.mobile,
      b.farmer_name,
      b.village_en || b.village_kn,
      b.mobile,
      b.crop,
      Number(b.bags) || 0,
      round2(Number(b.weight_quintals) || 0),
      round2(Number(b.araju_rate) || 0),
      cropAmt,
      lotHamali,
      round2(cropAmt + lotHamali),
      b.locked ? 'Finalized / Locked' : 'Draft',
      b.payment_status || 'Pending',
    ];
  });

  if (entry.addedBuyerHamali > 0) {
    rows.push([
      '',
      'HAMALI',
      '',
      entry.companyName,
      entry.buyerName,
      entry.mobile,
      'Optional Buyer Hamali (Added at Billing)',
      '',
      '',
      '',
      '',
      '',
      '',
      0,
      round2(entry.addedBuyerHamali),
      round2(entry.addedBuyerHamali),
      'Buyer Hamali',
      '',
    ]);
  }

  const totalsRow = [
    'TOTAL',
    `${entry.totalBills} lot(s)`,
    '',
    entry.companyName,
    entry.buyerName,
    entry.mobile,
    `${entry.farmerNames.length} farmer(s)`,
    '',
    '',
    '',
    entry.totalBags,
    round2(entry.totalQuintals),
    '',
    round2(entry.totalCropAmount),
    round2(entry.totalHamali),
    round2(entry.totalBilledAmount),
    '',
    '',
  ];

  const lines = [headers, ...rows, totalsRow].map((r) => r.map(escapeCsvCell).join(','));
  return `\uFEFF${lines.join('\r\n')}`;
}

export function getShopCode(shopName: string): string {
  const words = String(shopName || 'XYZ')
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length >= 2) {
    return words
      .slice(0, 3)
      .map((w) => w[0].toUpperCase())
      .join('');
  }
  return (words[0] || 'XYZ').slice(0, 3).toUpperCase();
}

export function resolveCommissionForBill(
  bill: Partial<BillRecord>,
  settings: MerchantSettings
): {
  type: CommissionType;
  rate: number;
  cessPercent: number;
  shopName: string;
  source: 'locked_snapshot' | 'bill_override' | 'crop_override' | 'merchant_default';
} {
  // Locked bills permanently preserve their own rate snapshot
  if (bill.locked && bill.applied_commission_rate !== undefined) {
    return {
      type: bill.applied_commission_type || 'percent',
      rate: Number(bill.applied_commission_rate),
      cessPercent: Number(bill.applied_cess_percent ?? 0),
      shopName: bill.shop_name_snapshot || settings.shopName || 'Merchant',
      source: 'locked_snapshot',
    };
  }

  // One-time bill override takes top priority for draft bills
  if (bill.commission_override_rate !== null && bill.commission_override_rate !== undefined) {
    return {
      type: bill.commission_override_type || 'percent',
      rate: Number(bill.commission_override_rate),
      cessPercent: Number(settings.cessPercent ?? 0),
      shopName: settings.shopName || 'Merchant',
      source: 'bill_override',
    };
  }

  // Optional per-crop override
  const cropRate = bill.crop ? settings.cropCommissions?.[bill.crop] : undefined;
  if (cropRate !== undefined && cropRate !== null && !Number.isNaN(Number(cropRate))) {
    return {
      type: 'percent',
      rate: Number(cropRate),
      cessPercent: Number(settings.cessPercent ?? 0),
      shopName: settings.shopName || 'Merchant',
      source: 'crop_override',
    };
  }

  return {
    type: settings.commissionType || 'percent',
    rate: Number(
      settings.commissionType === 'flat_per_quintal'
        ? settings.flatPerQuintal ?? 0
        : settings.defaultCommissionPercent ?? 0
    ),
    cessPercent: Number(settings.cessPercent ?? 0),
    shopName: settings.shopName || 'Merchant',
    source: 'merchant_default',
  };
}

export function computeBillMath(
  bill: Partial<BillRecord>,
  settings: MerchantSettings,
  earlierBalance = 0
): BillMath {
  const weight =
    Number(bill.weight_quintals) > 0
      ? round2(Number(bill.weight_quintals))
      : Number(bill.gross_weight) > 0
      ? round2(Math.max(0, Number(bill.gross_weight) - (Number(bill.tare) || 0)) / 100)
      : 0;

  const rate = Number(bill.araju_rate) || 0;
  const comm = resolveCommissionForBill(bill, settings);

  const gross = round2(weight * rate);
  const hasExplicitDalaliAmount =
    bill.dalali_override_amount !== null && bill.dalali_override_amount !== undefined;
  const dallali = hasExplicitDalaliAmount
    ? round2(Math.max(0, Number(bill.dalali_override_amount)))
    : comm.type === 'flat_per_quintal'
    ? round2(comm.rate * weight)
    : round2(gross * (comm.rate / 100));

  const cess = round2(gross * (comm.cessPercent / 100));
  const combinedDallaliAndCess = round2(Math.max(dallali, cess));
  const hamali = round2(Number(bill.hamali) || 0);
  const buyer_hamali = round2(Number(bill.buyer_hamali) || 0);
  const tuka = round2(Number(bill.tuka) || 0);
  const other_deductions = round2(Number(bill.other_deductions) || 0);
  const advance_today = round2(Number(bill.advance_today) || 0);
  const earlier_advance_recovered = round2(Number(bill.earlier_advance_recovered) || 0);

  // APMC Cess is included within the Dallali fee (never double-deducted)
  const deductions = round2(
    combinedDallaliAndCess +
      hamali +
      tuka +
      other_deductions +
      advance_today +
      earlier_advance_recovered
  );
  const net = round2(gross - deductions);
  const balance_remaining = round2(earlierBalance - earlier_advance_recovered);

  const cessSuffix = comm.cessPercent > 0 ? ` incl. ${comm.cessPercent}% APMC Cess` : '';
  const dallaliAttribution = hasExplicitDalaliAmount
    ? `Dallali ₹${formatINR(combinedDallaliAndCess)} (flat override · ${comm.shopName})`
    : comm.type === 'flat_per_quintal'
    ? `Dallali ₹${comm.rate}/Qtl${cessSuffix} (rate set by ${comm.shopName})`
    : `Dallali ${comm.rate}%${cessSuffix} (rate set by ${comm.shopName})`;

  let splitPer100 = {
    farmer: 0,
    dallali: 0,
    yardAndLabour: 0,
    advances: 0,
  };

  if (gross > 0) {
    const dPct = Math.max(0, (combinedDallaliAndCess / gross) * 100);
    const ylPct = Math.max(0, ((hamali + tuka + other_deductions) / gross) * 100);
    const advPct = Math.max(0, ((advance_today + earlier_advance_recovered) / gross) * 100);
    const farmerPct = Math.max(0, 100 - dPct - ylPct - advPct);
    splitPer100 = {
      farmer: round2(farmerPct),
      dallali: round2(dPct),
      yardAndLabour: round2(ylPct),
      advances: round2(advPct),
    };
  }

  return {
    weight_quintals: weight,
    araju_rate: rate,
    gross,
    dallali: combinedDallaliAndCess,
    cess,
    hamali,
    buyer_hamali,
    tuka,
    other_deductions,
    advance_today,
    earlier_advance_recovered,
    deductions,
    net,
    earlier_balance: round2(earlierBalance),
    balance_remaining,
    applied_commission_type: comm.type,
    applied_commission_rate: comm.rate,
    applied_cess_percent: comm.cessPercent,
    shop_name_snapshot: comm.shopName,
    dallali_attribution: dallaliAttribution,
    splitPer100,
  };
}

export interface SettlementInput {
  quantity: number;
  rate: number;
  dalali?: number;
  hamali?: number;
  tulai?: number;
  cess?: number;
  otherDeductions?: number;
  advance?: number;
}

export interface SettlementResult {
  gross: number;
  dalali: number;
  cess: number;
  hamali: number;
  tulai: number;
  otherDeductions: number;
  advance: number;
  totalDeductions: number;
  net: number;
}

export function calculateSettlement(input: SettlementInput): SettlementResult {
  const qty = Math.max(0, Number(input.quantity) || 0);
  const rate = Math.max(0, Number(input.rate) || 0);
  const gross = round2(qty * rate);
  const dalali = round2(Math.max(0, Number(input.dalali) || 0));
  const cess = round2(Math.max(0, Number(input.cess) || 0));
  const effectiveDalaliAndCess = round2(Math.max(dalali, cess));
  const hamali = round2(Math.max(0, Number(input.hamali) || 0));
  const tulai = round2(Math.max(0, Number(input.tulai) || 0));
  const otherDeductions = round2(Math.max(0, Number(input.otherDeductions) || 0));
  const advance = round2(Math.max(0, Number(input.advance) || 0));
  const totalDeductions = round2(
    effectiveDalaliAndCess + hamali + tulai + otherDeductions + advance
  );
  const net = round2(gross - totalDeductions);
  return {
    gross,
    dalali: effectiveDalaliAndCess,
    cess,
    hamali,
    tulai,
    otherDeductions,
    advance,
    totalDeductions,
    net,
  };
}

export function validateBillForSave(
  bill: Partial<BillRecord>,
  math: BillMath,
  existingBills: BillRecord[] = []
): BillValidation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const missingFields: string[] = [];

  if (!bill.village_en && !bill.village_kn) {
    errors.push('Village (ಊರು / ಹಳ್ಳಿ) is mandatory.');
    missingFields.push('village');
  }
  if (!String(bill.lot_number || '').trim()) {
    errors.push('Lot number (ಲಾಟ್ ಸಂಖ್ಯೆ) is mandatory.');
    missingFields.push('lot_number');
  }
  const cleanMobile = String(bill.mobile || '').replace(/\D/g, '');
  if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
    errors.push('Valid 10-digit mobile number is mandatory.');
    missingFields.push('mobile');
  }
  if (!bill.crop) {
    errors.push('Crop name (ಬೆಳೆ) is mandatory.');
    missingFields.push('crop');
  }
  if (math.weight_quintals <= 0) {
    errors.push('Weight in quintals must be greater than 0.');
    missingFields.push('weight_quintals');
  }

  if (math.araju_rate <= 0) {
    warnings.push('Auction rate is ₹0 — verify araju rate before confirming.');
  }
  if (math.weight_quintals > 500) {
    warnings.push(`Weight is ${math.weight_quintals} Qtl (over 500 Qtl). Please double-check.`);
  }
  if (math.gross > 0 && math.deductions > math.gross) {
    warnings.push('Deductions exceed gross amount! Net payout is negative.');
  }
  if (math.earlier_advance_recovered > math.earlier_balance && math.earlier_balance >= 0) {
    warnings.push(
      `Recovered advance (₹${formatINR(math.earlier_advance_recovered)}) exceeds recorded pending balance (₹${formatINR(math.earlier_balance)}).`
    );
  }

  const duplicateLot = existingBills.find(
    (b) =>
      b.id !== bill.id &&
      b.date === bill.date &&
      String(b.lot_number).trim().toLowerCase() === String(bill.lot_number || '').trim().toLowerCase()
  );
  if (duplicateLot) {
    warnings.push(
      `Lot #${bill.lot_number} already exists on ${bill.date} (${duplicateLot.serial_number || 'Open Draft'}).`
    );
  }

  return {
    isValid: errors.length === 0,
    errors,
    warnings,
    missingFields,
  };
}

export function getNextTargetedQuestion(
  missingFields: string[],
  farmerName?: string
): { field: string; kn: string; en: string } | null {
  if (!missingFields?.length) return null;
  const first = missingFields[0];
  const name = farmerName || 'the farmer';
  switch (first) {
    case 'village':
      return {
        field: 'village',
        kn: `${farmerName || 'ರೈತರು'} ಯಾವ ಊರಿನವರು?`,
        en: `Which village is ${name} from?`,
      };
    case 'lot_number':
      return {
        field: 'lot_number',
        kn: 'ಲಾಟ್ ಸಂಖ್ಯೆ ಎಷ್ಟು?',
        en: 'What is the lot number?',
      };
    case 'mobile':
      return {
        field: 'mobile',
        kn: `${farmerName || 'ರೈತರ'} 10 ಅಂಕಿಯ ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಹೇಳಿ.`,
        en: `Please tell ${name}'s 10-digit mobile number.`,
      };
    case 'crop':
      return {
        field: 'crop',
        kn: 'ಯಾವ ಬೆಳೆ ಅಥವಾ ಧಾನ್ಯ?',
        en: 'Which crop is in this lot?',
      };
    case 'weight_quintals':
      return {
        field: 'weight_quintals',
        kn: 'ಒಟ್ಟು ತೂಕ ಎಷ್ಟು ಕ್ವಿಂಟಾಲ್?',
        en: 'What is the net weight in quintals?',
      };
    default:
      return null;
  }
}

export function buildWhatsAppPattiMessage(bill: BillRecord & Partial<BillMath>): string {
  return [
    `*${bill.shop_name_snapshot || 'MandiVani APMC'} — ಪಟ್ಟಿ / PATTI*`,
    `Serial: *${bill.serial_number || 'DRAFT'}* | Date: ${bill.date}`,
    `Lot: #${bill.lot_number} | Crop: ${bill.crop}`,
    isBillSold(bill)
      ? `Buyer: ${[bill.buyer_company, bill.buyer, bill.buyer_mobile].filter(Boolean).join(' · ')}`
      : 'Sale Status: NOT SOLD (Direct Farmer Settlement)',
    `ರೈತ / Farmer: *${bill.farmer_name || 'Farmer'}* (${bill.village_kn || bill.village_en})`,
    `Bags: ${bill.bags || 0} | Wt: ${bill.weight_quintals} Qtl | Rate: ₹${formatINR(bill.araju_rate)}/Qtl`,
    `----------------------------`,
    `ಒಟ್ಟು ಮೊತ್ತ / Gross: *₹${formatINR(bill.gross)}*`,
    `• ${bill.dallali_attribution || 'Dallali (incl. APMC Cess)'}: -₹${formatINR(Math.max(Number(bill.dallali || 0), Number(bill.cess || 0)))}${Number(bill.cess || 0) > 0 ? ` (APMC Cess ₹${formatINR(bill.cess)} included)` : ''}`,
    `• Hamali (Farmer, Optional): -₹${formatINR(bill.hamali)}`,
    Number(bill.buyer_hamali || 0) > 0
      ? `• Buyer Hamali (Paid by Buyer): ₹${formatINR(bill.buyer_hamali)}`
      : '',
    `• Tuka (Weighing): -₹${formatINR(bill.tuka)}`,
    Number(bill.other_deductions || 0) > 0
      ? `• Other Deductions: -₹${formatINR(bill.other_deductions)}`
      : '',
    `Already paid to you earlier: -₹${formatINR(bill.earlier_advance_recovered)}`,
    `Advance Today: -₹${formatINR(bill.advance_today)}`,
    `----------------------------`,
    `ನಿವ್ವಳ ಪಾವತಿ / *NET PAYOUT: ₹${formatINR(bill.net)}*`,
    bill.splitPer100
      ? `₹100 Split: Farmer ₹${bill.splitPer100.farmer} | Dallali ₹${bill.splitPer100.dallali} | Yard/Labour ₹${bill.splitPer100.yardAndLabour}`
      : '',
    (bill.balance_remaining ?? 0) > 0
      ? `Remaining Advance Balance: ₹${formatINR(bill.balance_remaining)}`
      : '',
    `Payment: ${bill.payment_status || 'Pending'} (${bill.payment_mode || 'Cash'})`,
  ]
    .filter(Boolean)
    .join('\n');
}
