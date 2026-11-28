import type {
  BillMath,
  BillRecord,
  BillValidation,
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
  const dallali =
    comm.type === 'flat_per_quintal'
      ? round2(comm.rate * weight)
      : round2(gross * (comm.rate / 100));

  const cess = round2(gross * (comm.cessPercent / 100));
  const hamali = round2(Number(bill.hamali) || 0);
  const tuka = round2(Number(bill.tuka) || 0);
  const advance_today = round2(Number(bill.advance_today) || 0);
  const earlier_advance_recovered = round2(Number(bill.earlier_advance_recovered) || 0);

  const deductions = round2(
    dallali + cess + hamali + tuka + advance_today + earlier_advance_recovered
  );
  const net = round2(gross - deductions);
  const balance_remaining = round2(earlierBalance - earlier_advance_recovered);

  const dallaliAttribution =
    comm.type === 'flat_per_quintal'
      ? `Dallali ₹${comm.rate}/Qtl (rate set by ${comm.shopName})`
      : `Dallali ${comm.rate}% (rate set by ${comm.shopName})`;

  let splitPer100 = {
    farmer: 0,
    dallali: 0,
    yardAndLabour: 0,
    advances: 0,
  };

  if (gross > 0) {
    const dPct = Math.max(0, (dallali / gross) * 100);
    const ylPct = Math.max(0, ((cess + hamali + tuka) / gross) * 100);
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
    dallali,
    cess,
    hamali,
    tuka,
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
      `Lot #${bill.lot_number} already exists on ${bill.date} (${duplicateLot.serial_number}).`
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
    `ರೈತ / Farmer: *${bill.farmer_name || 'Farmer'}* (${bill.village_kn || bill.village_en})`,
    `Bags: ${bill.bags || 0} | Wt: ${bill.weight_quintals} Qtl | Rate: ₹${formatINR(bill.araju_rate)}/Qtl`,
    `----------------------------`,
    `ಒಟ್ಟು ಮೊತ್ತ / Gross: *₹${formatINR(bill.gross)}*`,
    `• ${bill.dallali_attribution || 'Dallali'}: -₹${formatINR(bill.dallali)}`,
    `• APMC Cess (${bill.applied_cess_percent ?? 0}% to APMC): -₹${formatINR(bill.cess)}`,
    `• Hamali (Yard Labour): -₹${formatINR(bill.hamali)}`,
    `• Tuka (Weighing): -₹${formatINR(bill.tuka)}`,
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
