import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateBuyerLedger,
  buildBuyersSummaryCsv,
  buildLedgerCsv,
  buildSingleBillCsv,
  buildSingleBuyerCsv,
  computeBillMath,
  filterBillsByDateRange,
  getOffsetDateISO,
  isBillSold,
  resolveCommissionForBill,
  validateBillForSave,
} from '../src/utils/calculations';
import type { BillRecord, BuyerRecord, MerchantSettings } from '../src/types/mandi';

const MERCHANT_SETTINGS: MerchantSettings = {
  onboarded: true,
  shopName: 'Sri Lakshmi Traders',
  licenseNumber: 'APMC-101',
  yardName: 'Yeshwanthpur',
  commissionType: 'percent',
  defaultCommissionPercent: 2.5,
  flatPerQuintal: 30,
  cessPercent: 0.6,
  warningThresholdPercent: 5,
  cropCommissions: { Onion: 2, Tomato: 3 },
};

test('calculates percentage dallali, cess, deductions, net, and ₹100 split accurately', () => {
  const bill: Partial<BillRecord> = {
    lot_number: '14',
    date: '2026-11-27',
    village_en: 'Challakere',
    village_kn: 'ಚಳ್ಳಕೆರೆ',
    mobile: '9845012345',
    crop: 'Ragi',
    weight_quintals: 20,
    araju_rate: 2000,
    hamali: 400,
    tuka: 100,
    advance_today: 500,
    earlier_advance_recovered: 5000,
  };

  const math = computeBillMath(bill, MERCHANT_SETTINGS, 15000);

  assert.equal(math.gross, 40000);
  assert.equal(math.dallali, 1000);
  assert.equal(math.cess, 240);
  assert.equal(math.deductions, 7000);
  assert.equal(math.net, 33000);
  assert.equal(math.balance_remaining, 10000);
  assert.equal(
    math.dallali_attribution,
    'Dallali 2.5% incl. 0.6% APMC Cess (rate set by Sri Lakshmi Traders)'
  );
});

test('applies per-crop override and flat ₹/quintal mode correctly', () => {
  const tomatoBill: Partial<BillRecord> = { crop: 'Tomato', weight_quintals: 10, araju_rate: 1000 };
  const tomatoMath = computeBillMath(tomatoBill, MERCHANT_SETTINGS, 0);
  assert.equal(tomatoMath.applied_commission_rate, 3);
  assert.equal(tomatoMath.dallali, 300);

  const flatSettings: MerchantSettings = {
    ...MERCHANT_SETTINGS,
    commissionType: 'flat_per_quintal',
    flatPerQuintal: 35,
  };
  const ragiBill: Partial<BillRecord> = { crop: 'Ragi', weight_quintals: 12, araju_rate: 2500 };
  const flatMath = computeBillMath(ragiBill, flatSettings, 0);
  assert.equal(flatMath.dallali, 420);
});

test('locked bills preserve historical commission snapshot even after merchant rate changes', () => {
  const lockedBill: Partial<BillRecord> = {
    locked: true,
    crop: 'Ragi',
    weight_quintals: 10,
    araju_rate: 2000,
    applied_commission_type: 'percent',
    applied_commission_rate: 2,
    applied_cess_percent: 0.5,
    shop_name_snapshot: 'Old Shop Name',
  };

  const modifiedSettings: MerchantSettings = {
    ...MERCHANT_SETTINGS,
    shopName: 'New Shop Name',
    defaultCommissionPercent: 4,
    cessPercent: 1.5,
  };

  const resolved = resolveCommissionForBill(lockedBill, modifiedSettings);
  assert.equal(resolved.rate, 2);
  assert.equal(resolved.cessPercent, 0.5);
  assert.equal(resolved.shopName, 'Old Shop Name');
});

test('validation rejects missing village/lot/mobile and warns on >500 Qtl, ₹0 rate, and duplicate lot', () => {
  const badBill: Partial<BillRecord> = {
    id: 'b2',
    date: '2026-11-27',
    lot_number: '14',
    village_en: '',
    village_kn: '',
    mobile: '12345',
    crop: 'Onion',
    weight_quintals: 520,
    araju_rate: 0,
  };
  const existing = [
    {
      id: 'b1',
      date: '2026-11-27',
      lot_number: '14',
      serial_number: '0001 SLT',
    } as BillRecord,
  ];
  const math = computeBillMath(badBill, MERCHANT_SETTINGS, 0);
  const res = validateBillForSave(badBill, math, existing);

  assert.equal(res.isValid, false);
  assert.ok(res.missingFields.includes('village'));
  assert.ok(res.missingFields.includes('mobile'));
  assert.equal(res.warnings.length, 3);
});

test('filters ledger bills by single date (today to today) and date range (yesterday to today) and exports CSV', () => {
  const sampleBills = [
    {
      id: 'b_old',
      serial_number: '0001 SLT',
      date: '2026-11-20',
      lot_number: '1',
      farmer_name: 'Old Farmer',
      village_en: 'Hiriyur',
      village_kn: 'ಹಿರಿಯೂರು',
      mobile: '9845011111',
      crop: 'Onion',
      buyer: 'Mandi Co',
      bags: 10,
      weight_quintals: 5,
      araju_rate: 1000,
      gross: 5000,
      dallali: 125,
      cess: 30,
      hamali: 50,
      tuka: 20,
      advance_today: 0,
      earlier_advance_recovered: 0,
      deductions: 225,
      net: 4775,
    },
    {
      id: 'b_yest',
      serial_number: '0002 SLT',
      date: '2026-11-27',
      lot_number: '2',
      farmer_name: 'Basavaraj',
      village_en: 'Challakere',
      village_kn: 'ಚಳ್ಳಕೆರೆ',
      mobile: '9845022222',
      crop: 'Ragi',
      buyer: 'Kaveri',
      bags: 20,
      weight_quintals: 10,
      araju_rate: 2000,
      gross: 20000,
      dallali: 500,
      cess: 120,
      hamali: 100,
      tuka: 40,
      advance_today: 0,
      earlier_advance_recovered: 0,
      deductions: 760,
      net: 19240,
    },
    {
      id: 'b_today',
      serial_number: '0003 SLT',
      date: '2026-11-28',
      lot_number: '3',
      farmer_name: 'Ramesh',
      village_en: 'Tiptur',
      village_kn: 'ತಿಪಟೂರು',
      mobile: '9845033333',
      crop: 'Onion',
      buyer: 'Shree Traders',
      bags: 30,
      weight_quintals: 15,
      araju_rate: 1850,
      gross: 27750,
      dallali: 555,
      cess: 166.5,
      hamali: 300,
      tuka: 50,
      advance_today: 0,
      earlier_advance_recovered: 1000,
      deductions: 2071.5,
      net: 25678.5,
    },
  ] as BillRecord[];

  const todayOnly = filterBillsByDateRange(sampleBills, '2026-11-28', '2026-11-28');
  assert.equal(todayOnly.length, 1);
  assert.equal(todayOnly[0].id, 'b_today');

  const yestToToday = filterBillsByDateRange(sampleBills, '2026-11-27', '2026-11-28');
  assert.equal(yestToToday.length, 2);
  assert.deepEqual(
    yestToToday.map((b) => b.id),
    ['b_today', 'b_yest']
  );

  assert.equal(getOffsetDateISO(-1, new Date(2026, 10, 28)), '2026-11-27');

  const csv = buildLedgerCsv(yestToToday);
  assert.ok(csv.startsWith('\uFEFFDate,Serial No,Lot No'));
  assert.ok(csv.includes('0003 SLT'));
  assert.ok(csv.includes('0002 SLT'));
  assert.ok(!csv.includes('0001 SLT'));
  assert.ok(csv.includes('TOTAL,2 bill(s)'));
  assert.ok(csv.includes('44918.5'));
});

test('aggregates buyer ledger with sold vs not-sold tracking, pre-registered buyers, and separate CSV downloads', () => {
  const registeredBuyers: BuyerRecord[] = [
    {
      id: 'buyer_1',
      company_name: 'Kaveri Traders',
      buyer_name: 'Suresh',
      mobile: '9845099887',
      created_at: '2026-11-28T08:00:00.000Z',
    },
    {
      id: 'buyer_2',
      company_name: 'Sri Ganesh Agro',
      buyer_name: 'Prakash',
      mobile: '9845077665',
      created_at: '2026-11-28T08:05:00.000Z',
    },
  ];

  const bills = [
    {
      id: 'bill_1',
      serial_number: '0001 SLT',
      locked: true,
      date: '2026-11-28',
      lot_number: '11',
      farmer_name: 'Ramesh',
      village_en: 'Challakere',
      village_kn: 'ಚಳ್ಳಕೆರೆ',
      mobile: '9845012345',
      crop: 'Onion',
      buyer_id: 'buyer_1',
      buyer_company: 'Kaveri Traders',
      buyer: 'Suresh',
      buyer_mobile: '9845099887',
      sale_status: 'Sold',
      bags: 20,
      weight_quintals: 10,
      araju_rate: 2000,
      gross: 20000,
      net: 19000,
      payment_status: 'Paid',
    },
    {
      id: 'draft_2',
      serial_number: null,
      locked: false,
      date: '2026-11-28',
      lot_number: '12',
      farmer_name: 'Basavaraj',
      village_en: 'Hiriyur',
      village_kn: 'ಹಿರಿಯೂರು',
      mobile: '9845054321',
      crop: 'Ragi',
      buyer_company: 'Kaveri Traders',
      buyer: 'Suresh',
      buyer_mobile: '9845099887',
      sale_status: 'Sold',
      bags: 15,
      weight_quintals: 7.5,
      araju_rate: 3000,
      gross: 22500,
      net: 21500,
      payment_status: 'Pending',
    },
    {
      id: 'draft_unsold',
      serial_number: null,
      locked: false,
      date: '2026-11-28',
      lot_number: '13',
      farmer_name: 'Manjunath',
      village_en: 'Tiptur',
      village_kn: 'ತಿಪಟೂರು',
      mobile: '9845066666',
      crop: 'Tomato',
      buyer: '',
      buyer_company: '',
      sale_status: 'Not Sold',
      bags: 12,
      weight_quintals: 6,
      araju_rate: 0,
      gross: 0,
      net: 0,
    },
  ] as BillRecord[];

  assert.equal(isBillSold(bills[0]), true);
  assert.equal(isBillSold(bills[2]), false);

  const report = aggregateBuyerLedger(bills, registeredBuyers);

  assert.equal(report.buyerEntries.length, 2);
  assert.equal(report.overallTotals.buyerCount, 1);
  assert.equal(report.overallTotals.totalBills, 2);
  assert.equal(report.overallTotals.totalBags, 35);
  assert.equal(report.overallTotals.totalQuintals, 17.5);
  assert.equal(report.overallTotals.totalBilledAmount, 42500);

  assert.equal(report.notSoldBills.length, 1);
  assert.equal(report.notSoldBags, 12);
  assert.equal(report.notSoldQuintals, 6);
  assert.equal(report.notSoldNetAmount, 0);

  const lockedNotSold = {
    ...bills[2],
    id: 'bill_unsold_locked',
    serial_number: '0004 SLT',
    locked: true,
    araju_rate: 1500,
    gross: 9000,
    net: 8500,
  } as BillRecord;
  const reportWithLockedNotSold = aggregateBuyerLedger([bills[0], lockedNotSold], registeredBuyers);
  assert.equal(reportWithLockedNotSold.notSoldBills.length, 1);
  assert.equal(reportWithLockedNotSold.notSoldNetAmount, 8500);

  const singleBillCsv = buildSingleBillCsv(lockedNotSold);
  assert.ok(singleBillCsv.includes('0004 SLT'));
  assert.ok(singleBillCsv.includes('Not Sold'));
  assert.ok(singleBillCsv.includes('8500'));

  const kaveri = report.buyerEntries[0];
  assert.equal(kaveri.companyName, 'Kaveri Traders');
  assert.equal(kaveri.buyerName, 'Suresh');
  assert.equal(kaveri.totalBags, 35);
  assert.equal(kaveri.totalQuintals, 17.5);
  assert.equal(kaveri.totalBilledAmount, 42500);
  assert.equal(kaveri.farmerNames.length, 2);
  assert.equal(kaveri.lockedCount, 1);
  assert.equal(kaveri.draftCount, 1);

  const ganesh = report.buyerEntries[1];
  assert.equal(ganesh.companyName, 'Sri Ganesh Agro');
  assert.equal(ganesh.totalBills, 0);

  const summaryCsv = buildBuyersSummaryCsv(report.buyerEntries);
  assert.ok(summaryCsv.startsWith('\uFEFFCompany Name,Buyer Name,Buyer Mobile'));
  assert.ok(summaryCsv.includes('Kaveri Traders,Suresh,9845099887,2,35,17.5,42500,0,42500'));
  assert.ok(summaryCsv.includes('Sri Ganesh Agro,Prakash,9845077665,0,0,0,0,0,0'));
  assert.ok(summaryCsv.includes('TOTAL,2 buyer(s),,2,35,17.5,42500,0,42500'));

  const singleCsv = buildSingleBuyerCsv(kaveri);
  assert.ok(singleCsv.startsWith('\uFEFFDate,Serial No,Lot No,Company Name,Buyer Name'));
  assert.ok(singleCsv.includes('Ramesh,Challakere,9845012345,Onion,20,10,2000,20000,0,20000'));
  assert.ok(singleCsv.includes('Basavaraj,Hiriyur,9845054321,Ragi,15,7.5,3000,22500,0,22500'));
  assert.ok(
    singleCsv.includes(
      'TOTAL,2 lot(s),,Kaveri Traders,Suresh,9845099887,2 farmer(s),,,,35,17.5,,42500,0,42500'
    )
  );
});

test('handles optional farmer Hamali vs buyer-paid Hamali and buyer billing Hamali adjustments', () => {
  const farmerBillWithBuyerHamali: Partial<BillRecord> = {
    id: 'b_opt',
    date: '2026-11-28',
    lot_number: '21',
    farmer_name: 'Suresh Farmer',
    village_en: 'Challakere',
    village_kn: 'ಚಳ್ಳಕೆರೆ',
    mobile: '9845012345',
    crop: 'Onion',
    buyer_id: 'buyer_1',
    buyer_company: 'Kaveri Traders',
    buyer: 'Suresh',
    buyer_mobile: '9845099887',
    sale_status: 'Sold',
    bags: 10,
    weight_quintals: 10,
    araju_rate: 2000,
    hamali: 0,
    buyer_hamali: 250,
    hamali_payer: 'buyer',
    tuka: 50,
    advance_today: 0,
    earlier_advance_recovered: 0,
  };

  const math = computeBillMath(farmerBillWithBuyerHamali, MERCHANT_SETTINGS, 0);
  // Gross 20,000; Dallali 2% (Onion, includes 0.6% APMC Cess) = 400; Farmer Hamali = 0; Tuka = 50 -> Net = 19,550
  assert.equal(math.gross, 20000);
  assert.equal(math.dallali, 400);
  assert.equal(math.cess, 120);
  assert.equal(math.hamali, 0);
  assert.equal(math.buyer_hamali, 250);
  assert.equal(math.deductions, 450);
  assert.equal(math.net, 19550);

  const buyers: BuyerRecord[] = [
    {
      id: 'buyer_1',
      company_name: 'Kaveri Traders',
      buyer_name: 'Suresh',
      mobile: '9845099887',
      created_at: '2026-11-28T08:00:00.000Z',
    },
  ];

  const report = aggregateBuyerLedger(
    [{ ...(farmerBillWithBuyerHamali as BillRecord), ...math }],
    buyers,
    { 'id:buyer_1': 150 }
  );

  const kaveri = report.buyerEntries[0];
  assert.equal(kaveri.totalCropAmount, 20000);
  assert.equal(kaveri.lotBuyerHamali, 250);
  assert.equal(kaveri.addedBuyerHamali, 150);
  assert.equal(kaveri.totalHamali, 400);
  assert.equal(kaveri.totalBilledAmount, 20400);
  assert.equal(report.overallTotals.totalCropAmount, 20000);
  assert.equal(report.overallTotals.totalBuyerHamali, 400);
  assert.equal(report.overallTotals.totalBilledAmount, 20400);

  const singleCsv = buildSingleBuyerCsv(kaveri);
  assert.ok(singleCsv.includes('Optional Buyer Hamali (Added at Billing)'));
  assert.ok(singleCsv.includes('20000,400,20400'));
});
