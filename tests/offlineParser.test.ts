import test from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeDigitsAndNumberWords,
  parseOfflineVoiceCommand,
  SAMPLE_MANDI_UTTERANCE,
} from '../src/lib/offlineParser';
import { calculateSettlement, computeBillMath } from '../src/utils/calculations';
import type { BillRecord, MerchantSettings } from '../src/types/mandi';

const BASE_SETTINGS: MerchantSettings = {
  onboarded: true,
  shopName: 'Sri Lakshmi Traders',
  licenseNumber: 'APMC-101',
  yardName: 'Yeshwanthpur',
  commissionType: 'percent',
  defaultCommissionPercent: 2,
  flatPerQuintal: 30,
  cessPercent: 0.6,
  warningThresholdPercent: 5,
  cropCommissions: { Onion: 2 },
};

test('parses the official Kanglish sample utterance cleanly', () => {
  const parsed = parseOfflineVoiceCommand(SAMPLE_MANDI_UTTERANCE);

  assert.equal(parsed.intent, 'create');
  assert.equal(parsed.farmer_name, 'Ramesh');
  assert.equal(parsed.crop, 'Onion');
  assert.equal(parsed.weight_quintals, 21);
  assert.equal(parsed.araju_rate, 1850);
  assert.equal(parsed.hamali, 400);
  assert.equal(parsed.advance_today, 2000);
  assert.equal(parsed.dalali_amount, null);
});

test('computes deterministic settlement math for the sample utterance rounded to 2 decimals', () => {
  const parsed = parseOfflineVoiceCommand(SAMPLE_MANDI_UTTERANCE);
  const bill: Partial<BillRecord> = {
    farmer_name: parsed.farmer_name || '',
    crop: parsed.crop || 'Onion',
    weight_quintals: parsed.weight_quintals || 0,
    araju_rate: parsed.araju_rate || 0,
    hamali: parsed.hamali || 0,
    hamali_payer: 'farmer',
    tuka: parsed.tuka || 0,
    other_deductions: parsed.other_deductions || 0,
    advance_today: parsed.advance_today || 0,
  };

  // Gross = 21 * 1850 = 38,850; Dalali (2%, incl. 0.6% APMC cess) = 777; Hamali = 400; Advance = 2,000
  const math = computeBillMath(bill, BASE_SETTINGS, 0);
  assert.equal(math.gross, 38850);
  assert.equal(math.dallali, 777);
  assert.equal(math.cess, 233.1);
  assert.equal(math.deductions, 3177);
  assert.equal(math.net, 35673);

  const settlement = calculateSettlement({
    quantity: 21,
    rate: 1850,
    dalali: 777,
    cess: 233.1,
    hamali: 400,
    tulai: 0,
    otherDeductions: 0,
    advance: 2000,
  });
  assert.equal(settlement.gross, 38850);
  assert.equal(settlement.totalDeductions, 3177);
  assert.equal(settlement.net, 35673);
});

test('handles offline voice correction "make hamali 450" updating only hamali and recalculating', () => {
  const initialParsed = parseOfflineVoiceCommand(SAMPLE_MANDI_UTTERANCE);
  const existingDraft: Partial<BillRecord> = {
    id: 'draft_1',
    serial_number: null,
    locked: false,
    date: '2026-11-28',
    lot_number: '14',
    farmer_name: initialParsed.farmer_name || 'Ramesh',
    village_en: 'Challakere',
    village_kn: 'ಚಳ್ಳಕೆರೆ',
    mobile: '9845012345',
    crop: initialParsed.crop || 'Onion',
    buyer: '',
    bags: 30,
    gross_weight: 21,
    tare: 0,
    weight_quintals: initialParsed.weight_quintals || 21,
    araju_rate: initialParsed.araju_rate || 1850,
    commission_override_rate: null,
    commission_override_type: null,
    hamali: initialParsed.hamali || 400,
    hamali_payer: 'farmer',
    tuka: 0,
    other_deductions: 0,
    advance_today: initialParsed.advance_today || 2000,
    earlier_advance_to_deduct: 0,
    earlier_advance_recovered: 0,
    payment_mode: 'Cash',
    payment_status: 'Pending',
    promised_date: '',
  };

  const correction = parseOfflineVoiceCommand('make hamali 450', {
    hasActiveDraft: true,
    activeBillSummary: existingDraft,
  });

  assert.equal(correction.intent, 'update');
  assert.equal(correction.hamali, 450);
  assert.equal(correction.araju_rate, null);
  assert.equal(correction.weight_quintals, null);

  const updatedBill = { ...existingDraft, hamali: correction.hamali ?? existingDraft.hamali };
  const updatedMath = computeBillMath(updatedBill, BASE_SETTINGS, 0);
  assert.equal(updatedMath.gross, 38850);
  assert.equal(updatedMath.net, 35623);
});

test('handles offline rate correction "rate 1900" updating only rate and recalculating', () => {
  const rateUpdate = parseOfflineVoiceCommand('rate 1900', {
    hasActiveDraft: true,
    activeBillSummary: {
      farmer_name: 'Ramesh',
      crop: 'Onion',
    },
  });

  assert.equal(rateUpdate.intent, 'update');
  assert.equal(rateUpdate.araju_rate, 1900);
  assert.equal(rateUpdate.hamali, null);
  assert.equal(rateUpdate.advance_today, null);

  const recalculated = computeBillMath(
    {
      crop: 'Onion',
      weight_quintals: 21,
      araju_rate: rateUpdate.araju_rate || 0,
      hamali: 450,
      hamali_payer: 'farmer',
      advance_today: 2000,
    },
    BASE_SETTINGS,
    0
  );
  // Gross = 21 * 1900 = 39,900; Dalali 2% = 798; Hamali = 450; Advance = 2,000 => Deductions = 3,248 => Net = 36,652
  assert.equal(recalculated.gross, 39900);
  assert.equal(recalculated.dallali, 798);
  assert.equal(recalculated.net, 36652);
});

test('converts kg quantities to quintals and parses tulai, other deductions, and Hindi kat/jama cues', () => {
  const parsed = parseOfflineVoiceCommand(
    'Basavaraj ki 550 kg aloo, 1,250 bhav, 120 tulai, 85 other kat, 1,000 jama'
  );

  assert.equal(parsed.intent, 'create');
  assert.equal(parsed.farmer_name, 'Basavaraj');
  assert.equal(parsed.crop, 'Potato');
  assert.equal(parsed.weight_quintals, 5.5);
  assert.equal(parsed.araju_rate, 1250);
  assert.equal(parsed.tuka, 120);
  assert.equal(parsed.other_deductions, 85);
  assert.equal(parsed.earlier_advance_to_deduct, 1000);
});

test('normalizes English, Kannada, and Hindi number words into digits accurately', () => {
  assert.ok(normalizeDigitsAndNumberWords('twenty one quintal onion').includes('21'));
  assert.ok(
    normalizeDigitsAndNumberWords('saavira entnoora aivattu rate').includes('1850')
  );
  assert.ok(
    normalizeDigitsAndNumberWords('ek hazar aath sau pachas rate').includes('1850')
  );

  const kannadaSpoken = parseOfflineVoiceCommand(
    'Ramesh avara ippattondu quintal eerulli, saavira entnoora aivattu rate ge hogide, nalnooru hamali, eradu saavira advance'
  );
  assert.equal(kannadaSpoken.farmer_name, 'Ramesh');
  assert.equal(kannadaSpoken.crop, 'Onion');
  assert.equal(kannadaSpoken.weight_quintals, 21);
  assert.equal(kannadaSpoken.araju_rate, 1850);
  assert.equal(kannadaSpoken.hamali, 400);
  assert.equal(kannadaSpoken.advance_today, 2000);
});

test('rounds fractional settlement values cleanly to 2 decimal places', () => {
  const res = calculateSettlement({
    quantity: 12.345,
    rate: 1733.33,
    dalali: 428.056,
    cess: 128.416,
    hamali: 115.255,
    tulai: 45.5,
    otherDeductions: 19.994,
    advance: 1500.5,
  });

  // gross = round2(12.345 * 1733.33) = round2(21397.95885) = 21397.96
  assert.equal(res.gross, 21397.96);
  assert.equal(res.dalali, 428.06);
  assert.equal(res.hamali, 115.26);
  assert.equal(res.tulai, 45.5);
  assert.equal(res.otherDeductions, 19.99);
  assert.equal(res.advance, 1500.5);
  assert.equal(res.totalDeductions, 2109.31);
  assert.equal(res.net, 19288.65);
});
