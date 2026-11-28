import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBillMath,
  resolveCommissionForBill,
  validateBillForSave,
} from '../src/utils/calculations';
import type { BillRecord, MerchantSettings } from '../src/types/mandi';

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
  assert.equal(math.deductions, 7240);
  assert.equal(math.net, 32760);
  assert.equal(math.balance_remaining, 10000);
  assert.equal(math.dallali_attribution, 'Dallali 2.5% (rate set by Sri Lakshmi Traders)');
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
