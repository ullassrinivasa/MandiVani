import type { ParsedVoiceResponse } from '../types/mandi';
import { KARNATAKA_VILLAGES, MANDI_CROPS, normalizeCrop } from '../data/mandiVocabulary';

export const SAMPLE_MANDI_UTTERANCE =
  'Ramesh avara 21 quintal onion, 1,850 rate ge hogide. 400 hamali, 2,000 advance mattu dalali cut maadu.';

interface OfflineParseContext {
  hasActiveDraft?: boolean;
  activeBillSummary?: {
    farmer_name?: string;
    lot_number?: string;
    crop?: string;
    locked?: boolean;
  };
}

type NumToken =
  | { kind: 'add'; value: number }
  | { kind: 'mult'; value: number }
  | { kind: 'compound_hundred'; value: number };

const NUMBER_WORD_MAP: Record<string, NumToken> = {
  // English
  zero: { kind: 'add', value: 0 },
  one: { kind: 'add', value: 1 },
  two: { kind: 'add', value: 2 },
  three: { kind: 'add', value: 3 },
  four: { kind: 'add', value: 4 },
  five: { kind: 'add', value: 5 },
  six: { kind: 'add', value: 6 },
  seven: { kind: 'add', value: 7 },
  eight: { kind: 'add', value: 8 },
  nine: { kind: 'add', value: 9 },
  ten: { kind: 'add', value: 10 },
  eleven: { kind: 'add', value: 11 },
  twelve: { kind: 'add', value: 12 },
  thirteen: { kind: 'add', value: 13 },
  fourteen: { kind: 'add', value: 14 },
  fifteen: { kind: 'add', value: 15 },
  sixteen: { kind: 'add', value: 16 },
  seventeen: { kind: 'add', value: 17 },
  eighteen: { kind: 'add', value: 18 },
  nineteen: { kind: 'add', value: 19 },
  twenty: { kind: 'add', value: 20 },
  thirty: { kind: 'add', value: 30 },
  forty: { kind: 'add', value: 40 },
  fifty: { kind: 'add', value: 50 },
  sixty: { kind: 'add', value: 60 },
  seventy: { kind: 'add', value: 70 },
  eighty: { kind: 'add', value: 80 },
  ninety: { kind: 'add', value: 90 },
  hundred: { kind: 'mult', value: 100 },
  thousand: { kind: 'mult', value: 1000 },
  lakh: { kind: 'mult', value: 100000 },
  lac: { kind: 'mult', value: 100000 },

  // Kannada
  ondu: { kind: 'add', value: 1 },
  eradu: { kind: 'add', value: 2 },
  mooru: { kind: 'add', value: 3 },
  muru: { kind: 'add', value: 3 },
  nalku: { kind: 'add', value: 4 },
  naalku: { kind: 'add', value: 4 },
  aidu: { kind: 'add', value: 5 },
  aaru: { kind: 'add', value: 6 },
  elu: { kind: 'add', value: 7 },
  yelu: { kind: 'add', value: 7 },
  entu: { kind: 'add', value: 8 },
  yentu: { kind: 'add', value: 8 },
  ombattu: { kind: 'add', value: 9 },
  hattu: { kind: 'add', value: 10 },
  hannondu: { kind: 'add', value: 11 },
  hanneradu: { kind: 'add', value: 12 },
  hadimooru: { kind: 'add', value: 13 },
  hadinalku: { kind: 'add', value: 14 },
  hadinaidu: { kind: 'add', value: 15 },
  hadinaru: { kind: 'add', value: 16 },
  hadinelu: { kind: 'add', value: 17 },
  hadinentu: { kind: 'add', value: 18 },
  hattombattu: { kind: 'add', value: 19 },
  ippattu: { kind: 'add', value: 20 },
  ippattondu: { kind: 'add', value: 21 },
  ippatteradu: { kind: 'add', value: 22 },
  ippattmooru: { kind: 'add', value: 23 },
  ippattnalku: { kind: 'add', value: 24 },
  ippattaidu: { kind: 'add', value: 25 },
  muppattu: { kind: 'add', value: 30 },
  nalavattu: { kind: 'add', value: 40 },
  aivattu: { kind: 'add', value: 50 },
  aravattu: { kind: 'add', value: 60 },
  eppattu: { kind: 'add', value: 70 },
  embattu: { kind: 'add', value: 80 },
  tombattu: { kind: 'add', value: 90 },
  nooru: { kind: 'compound_hundred', value: 100 },
  noora: { kind: 'compound_hundred', value: 100 },
  innooru: { kind: 'compound_hundred', value: 200 },
  innoora: { kind: 'compound_hundred', value: 200 },
  munnooru: { kind: 'compound_hundred', value: 300 },
  munnoora: { kind: 'compound_hundred', value: 300 },
  nalnooru: { kind: 'compound_hundred', value: 400 },
  nalnoora: { kind: 'compound_hundred', value: 400 },
  ainooru: { kind: 'compound_hundred', value: 500 },
  ainoora: { kind: 'compound_hundred', value: 500 },
  aarnooru: { kind: 'compound_hundred', value: 600 },
  aarnoora: { kind: 'compound_hundred', value: 600 },
  elnooru: { kind: 'compound_hundred', value: 700 },
  elnoora: { kind: 'compound_hundred', value: 700 },
  entnooru: { kind: 'compound_hundred', value: 800 },
  entnoora: { kind: 'compound_hundred', value: 800 },
  ombainooru: { kind: 'compound_hundred', value: 900 },
  ombainoora: { kind: 'compound_hundred', value: 900 },
  saavira: { kind: 'mult', value: 1000 },
  savira: { kind: 'mult', value: 1000 },
  saavirada: { kind: 'mult', value: 1000 },
  laksha: { kind: 'mult', value: 100000 },

  // Hindi
  ek: { kind: 'add', value: 1 },
  do: { kind: 'add', value: 2 },
  teen: { kind: 'add', value: 3 },
  char: { kind: 'add', value: 4 },
  chaar: { kind: 'add', value: 4 },
  panch: { kind: 'add', value: 5 },
  paanch: { kind: 'add', value: 5 },
  chhe: { kind: 'add', value: 6 },
  che: { kind: 'add', value: 6 },
  saat: { kind: 'add', value: 7 },
  aath: { kind: 'add', value: 8 },
  nau: { kind: 'add', value: 9 },
  das: { kind: 'add', value: 10 },
  gyarah: { kind: 'add', value: 11 },
  barah: { kind: 'add', value: 12 },
  terah: { kind: 'add', value: 13 },
  chaudah: { kind: 'add', value: 14 },
  pandrah: { kind: 'add', value: 15 },
  solah: { kind: 'add', value: 16 },
  satrah: { kind: 'add', value: 17 },
  atharah: { kind: 'add', value: 18 },
  unnis: { kind: 'add', value: 19 },
  bees: { kind: 'add', value: 20 },
  ikkees: { kind: 'add', value: 21 },
  ikkis: { kind: 'add', value: 21 },
  bais: { kind: 'add', value: 22 },
  pachchees: { kind: 'add', value: 25 },
  tees: { kind: 'add', value: 30 },
  chalis: { kind: 'add', value: 40 },
  pachas: { kind: 'add', value: 50 },
  pachaas: { kind: 'add', value: 50 },
  saath: { kind: 'add', value: 60 },
  sattar: { kind: 'add', value: 70 },
  assi: { kind: 'add', value: 80 },
  nabbe: { kind: 'add', value: 90 },
  sau: { kind: 'mult', value: 100 },
  hazar: { kind: 'mult', value: 1000 },
  hazaar: { kind: 'mult', value: 1000 },
};

function evalNumberWordRun(tokens: NumToken[]): number {
  let total = 0;
  let current = 0;

  for (const tok of tokens) {
    if (tok.kind === 'add') {
      current += tok.value;
    } else if (tok.kind === 'compound_hundred') {
      current += tok.value;
    } else if (tok.kind === 'mult') {
      if (tok.value === 100) {
        current = (current || 1) * 100;
      } else {
        total += (current || 1) * tok.value;
        current = 0;
      }
    }
  }
  return total + current;
}

export function normalizeDigitsAndNumberWords(input: string): string {
  // Strip currency symbol and thousands commas inside numbers (e.g. "1,850" -> "1850", "1,25,000" -> "125000")
  const commaCleaned = input
    .replace(/₹/g, ' ')
    .replace(/(?<=\d),(?=\d)/g, '');

  const parts = commaCleaned.split(/(\s+|[.,;!?()-]+)/);
  const out: string[] = [];
  let run: NumToken[] = [];
  let pendingSeparators: string[] = [];

  const flushRun = () => {
    if (run.length > 0) {
      out.push(String(evalNumberWordRun(run)));
      run = [];
    }
    if (pendingSeparators.length > 0) {
      out.push(...pendingSeparators);
      pendingSeparators = [];
    }
  };

  for (const part of parts) {
    if (!part) continue;
    if (/^\s+$/.test(part)) {
      if (run.length > 0) {
        pendingSeparators.push(part);
      } else {
        out.push(part);
      }
      continue;
    }

    const lower = part.toLowerCase();
    const token = NUMBER_WORD_MAP[lower];
    if (token) {
      pendingSeparators = [];
      run.push(token);
    } else if (run.length > 0 && (lower === 'and' || lower === 'mattu' || lower === 'aur')) {
      pendingSeparators.push(part);
    } else {
      flushRun();
      out.push(part);
    }
  }
  flushRun();

  return out.join('');
}

const EXTRA_CROP_ALIASES: Array<{ key: string; aliases: string[] }> = [
  { key: 'Onion', aliases: ['pyaz', 'pyaaz', 'kanda', 'onions'] },
  { key: 'Tomato', aliases: ['tamatar', 'tamaatar', 'tomatoes'] },
  { key: 'Potato', aliases: ['aloo', 'alu', 'potatoes'] },
  { key: 'Chilli', aliases: ['mirchi', 'mirch', 'chillies', 'chili'] },
  { key: 'Maize', aliases: ['makka', 'bhutta', 'corn'] },
  { key: 'Groundnut', aliases: ['moongfali', 'mungfali', 'peanut'] },
  { key: 'Tur Dal', aliases: ['arhar', 'toor', 'tur dal'] },
  { key: 'Paddy', aliases: ['dhan', 'dhaan', 'rice'] },
  { key: 'Cotton', aliases: ['hatti', 'kapas', 'cotton'] },
  { key: 'Wheat', aliases: ['godhi', 'gehu', 'gehun', 'wheat'] },
  { key: 'Garlic', aliases: ['bellulli', 'lahsun', 'garlic'] },
  { key: 'Turmeric', aliases: ['arishina', 'haldi', 'turmeric'] },
];

function extractCrop(text: string): string | null {
  const lower = text.toLowerCase();
  for (const crop of MANDI_CROPS) {
    for (const alias of [crop.key.toLowerCase(), crop.en.toLowerCase(), ...crop.aliases]) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|\\s|,)${escaped}(?:$|\\s|,|\\.)`, 'i').test(lower)) {
        return crop.key;
      }
    }
  }
  for (const extra of EXTRA_CROP_ALIASES) {
    for (const alias of extra.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (new RegExp(`(?:^|\\s|,)${escaped}(?:$|\\s|,|\\.)`, 'i').test(lower)) {
        return extra.key;
      }
    }
  }
  return null;
}

function extractVillage(text: string): { en: string; kn: string } | null {
  const lower = text.toLowerCase();
  for (const v of KARNATAKA_VILLAGES) {
    if (
      new RegExp(`\\b${v.en.toLowerCase()}\\b`, 'i').test(lower) ||
      text.includes(v.kn)
    ) {
      return { en: v.en, kn: v.kn };
    }
  }
  return null;
}

function extractAmountForKeywords(text: string, keywords: string[]): number | null {
  const kwGroup = keywords.join('|');
  // Case 1: "<number> <keyword>" e.g. "400 hamali", "2000 advance", "1850 rate ge hogide"
  const beforeRe = new RegExp(
    `(\\d+(?:\\.\\d+)?)\\s*(?:rs\\.?|inr|rupees|rupayi|rupaye)?\\s*(?:${kwGroup})\\b`,
    'i'
  );
  const mBefore = text.match(beforeRe);
  if (mBefore) return Number(mBefore[1]);

  // Case 2: "<keyword> [is|to|ka|ke|of] <number>" e.g. "hamali 450", "make hamali 450", "rate 1900"
  const afterRe = new RegExp(
    `\\b(?:${kwGroup})\\b\\s*(?:is|to|at|as|of|=|:|rupees|rs\\.?|₹)?\\s*(\\d+(?:\\.\\d+)?)`,
    'i'
  );
  const mAfter = text.match(afterRe);
  if (mAfter) return Number(mAfter[1]);

  return null;
}

function extractFarmerName(rawText: string, normalizedText: string): string | null {
  // Explicit "farmer name Basavaraj" or "farmer Ramesh"
  const explicit = rawText.match(/\bfarmer(?:\s+name)?\s*[:=-]?\s*([A-Za-z][A-Za-z\s]{1,30}?)(?=\s+(?:\d|avara|ki|ka|ke|from|village|lot|onion|eerulli|,|$))/i);
  if (explicit) {
    return explicit[1].trim();
  }

  // Kannada / Hindi possessive: "Ramesh avara ...", "Ramesh ki ..."
  const possessive = normalizedText.match(
    /(?:^|[.,]\s*)([A-Za-z][A-Za-z\s]{1,28}?)\s+(?:avara|avaru|avar|ki|ka|ke)\b/i
  );
  if (possessive) {
    const candidate = possessive[1]
      .replace(/^(lot\s*\d+\s*,?\s*)/i, '')
      .trim();
    const stopWords = new Set([
      'make',
      'change',
      'set',
      'rate',
      'hamali',
      'dalali',
      'dallali',
      'tulai',
      'tuka',
      'advance',
      'other',
      'quintal',
      'kg',
    ]);
    if (candidate && !stopWords.has(candidate.toLowerCase())) {
      return candidate;
    }
  }
  return null;
}

export function parseOfflineVoiceCommand(
  rawInput: string,
  context?: OfflineParseContext
): ParsedVoiceResponse {
  const raw = String(rawInput || '').trim();
  const normalized = normalizeDigitsAndNumberWords(raw);
  const lower = normalized.toLowerCase();

  const missingFields: string[] = [];

  // Confirm / Cancel
  if (/^(confirm|sari|save\s*maadu|ok\s*confirm|lock)$/i.test(lower)) {
    return {
      intent: 'confirm',
      language: 'en',
      transcript: raw,
      missing_fields: [],
      confidence_low: false,
    };
  }
  if (/^(cancel|beda|raddhu\s*maadu|clear)$/i.test(lower)) {
    return {
      intent: 'cancel',
      language: 'en',
      transcript: raw,
      missing_fields: [],
      confidence_low: false,
    };
  }

  const farmerName = extractFarmerName(raw, normalized);
  const village = extractVillage(normalized);
  const crop = extractCrop(normalized);

  // Mobile (10-digit starting 6-9)
  const mobMatch = normalized.match(/\b([6-9]\d{9})\b/);
  const mobile = mobMatch ? mobMatch[1] : null;

  // Lot number
  const lotMatch = normalized.match(/\blot(?:\s*(?:no|number|#))?\s*[:#-]?\s*([A-Za-z0-9-]+)\b/i);
  const lotNumber = lotMatch ? lotMatch[1] : null;

  // Bags (moote / bags / bori)
  const bags = extractAmountForKeywords(normalized, ['bags', 'bag', 'moote', 'moothe', 'bori', 'katta']);

  // Quantity (quintal / qtl or kg -> converted to quintals)
  let weightQuintals: number | null = null;
  const qtlVal = extractAmountForKeywords(normalized, ['quintals', 'quintal', 'qtl', 'kwintal']);
  if (qtlVal !== null) {
    weightQuintals = Math.round(qtlVal * 100) / 100;
  } else {
    const kgVal = extractAmountForKeywords(normalized, ['kilograms', 'kilogram', 'kgs', 'kg', 'kilo']);
    if (kgVal !== null) {
      weightQuintals = Math.round((kgVal / 100) * 100) / 100;
    }
  }

  // Rate ("1850 rate ge hogide", "rate 1900", "araju rate 1850", "1850 bhav")
  let arajuRate = extractAmountForKeywords(normalized, [
    'araju\\s+rate',
    'rate\\s+ge\\s+hogide',
    'ge\\s+hogide',
    'hogide',
    'rate',
    'bhav',
    'daam',
    'dar',
    'price',
  ]);
  if (arajuRate === null) {
    const atRateMatch = normalized.match(/@\s*(\d+(?:\.\d+)?)/);
    if (atRateMatch) arajuRate = Number(atRateMatch[1]);
  }

  // Hamali (check buyer / none / farmer)
  let hamali: number | null = null;
  let buyerHamali: number | null = null;
  let hamaliPayer: 'farmer' | 'buyer' | 'none' | null = null;

  if (/\b(?:no\s+hamali|hamali\s+illa|hamali\s+nahi|hamali\s+0)\b/i.test(lower)) {
    hamali = 0;
    buyerHamali = 0;
    hamaliPayer = 'none';
  } else if (/\bbuyer\b.*\bhamali\b|\bhamali\b.*\bbuyer\b/i.test(lower)) {
    const bh = extractAmountForKeywords(normalized, ['buyer\\s+hamali', 'hamali']);
    if (bh !== null) {
      buyerHamali = bh;
      hamali = 0;
      hamaliPayer = bh > 0 ? 'buyer' : 'none';
    }
  } else {
    const fh = extractAmountForKeywords(normalized, ['hamali', 'coolie', 'loading']);
    if (fh !== null) {
      hamali = fh;
      buyerHamali = 0;
      hamaliPayer = fh > 0 ? 'farmer' : 'none';
    }
  }

  // Tulai / Tuka
  const tuka = extractAmountForKeywords(normalized, ['tulai', 'tolai', 'tuka', 'thuka', 'weighing', 'kanta']);

  // Other deductions
  const otherDeductions = extractAmountForKeywords(normalized, [
    'other\\s+deductions?',
    'other\\s+charges?',
    'other',
    'itara',
    'kharch',
    'misc',
  ]);

  // Dalali: either explicit % ("dalali 3 percent" / "3% dalali") or explicit rupee amount ("dalali 500")
  let commissionPercent: number | null = null;
  let dalaliAmount: number | null = null;
  const dalaliPctMatch =
    normalized.match(/\b(?:dalali|dallali|commission|arhat)\s*(?:is|to|at)?\s*(\d+(?:\.\d+)?)\s*(?:%|percent)\b/i) ||
    normalized.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:dalali|dallali|commission|arhat)\b/i);
  if (dalaliPctMatch) {
    commissionPercent = Number(dalaliPctMatch[1]);
  } else {
    const dalaliAmtMatch =
      normalized.match(/\b(?:dalali|dallali|commission|arhat)\s*(?:is|to|at|=|:|rs\.?)?\s*(\d+(?:\.\d+)?)\b(?!\s*(?:%|percent))/i) ||
      normalized.match(/(\d+(?:\.\d+)?)\s*(?:rs\.?|rupees)?\s*(?:dalali|dallali|commission|arhat)\b/i);
    if (dalaliAmtMatch) {
      dalaliAmount = Number(dalaliAmtMatch[1]);
    }
  }

  // Cess %
  let cessPercent: number | null = null;
  const cessMatch =
    normalized.match(/\b(?:apmc\s+)?cess\s*(\d+(?:\.\d+)?)\s*(?:%|percent)?/i) ||
    normalized.match(/(\d+(?:\.\d+)?)\s*(?:%|percent)\s*(?:apmc\s+)?cess\b/i);
  if (cessMatch) {
    cessPercent = Number(cessMatch[1]);
  }

  // Advance vs Earlier advance / Jama
  let advanceToday: number | null = null;
  let earlierAdvanceToDeduct: number | null = null;
  const earlierMatch = extractAmountForKeywords(normalized, [
    'earlier\\s+advance',
    'old\\s+advance',
    'haleya\\s+mungada',
    'pichla\\s+advance',
    'jama',
  ]);
  const advMatch = extractAmountForKeywords(normalized, ['advance', 'mungada', 'peshgi', 'udhar']);
  if (earlierMatch !== null && /\b(?:earlier|old|haleya|pichla|jama)\b/i.test(lower)) {
    earlierAdvanceToDeduct = earlierMatch;
  }
  if (advMatch !== null) {
    advanceToday = advMatch;
  }

  // Buyer / Sale Status
  let saleStatus: 'Sold' | 'Not Sold' | null = null;
  let buyerCompany: string | null = null;
  if (/\b(?:not\s+sold|marata\s+agilla|unsold)\b/i.test(lower)) {
    saleStatus = 'Not Sold';
  } else {
    const buyerMatch = raw.match(
      /\b(?:change\s+buyer\s+to|sold\s+to|buyer(?:\s+company)?\s*(?:is|to|:)?)\s+([A-Za-z0-9][A-Za-z0-9\s.&'-]{1,40}?)(?=\s*(?:,|\.|$|\bfor\b|\bwith\b))/i
    );
    if (buyerMatch) {
      buyerCompany = buyerMatch[1].trim();
      saleStatus = 'Sold';
    }
  }

  // Detect update vs create intent
  const explicitCorrectionCue =
    /^(?:make|change|update|set|edit)\b|\b(?:maadu|karo|change\s+to|change\s+buyer)\b/i.test(lower);
  const populatedCount = [
    farmerName,
    village,
    crop,
    weightQuintals,
    arajuRate,
    hamali,
    buyerHamali,
    tuka,
    otherDeductions,
    commissionPercent,
    dalaliAmount,
    advanceToday,
    earlierAdvanceToDeduct,
    buyerCompany,
    saleStatus,
  ].filter((v) => v !== null).length;

  const isMultiFieldCreateUtterance =
    Boolean(farmerName) && (Boolean(crop) || weightQuintals !== null || arajuRate !== null);

  const isCorrectionOnly =
    !isMultiFieldCreateUtterance &&
    (explicitCorrectionCue ||
      (Boolean(context?.hasActiveDraft) && populatedCount > 0 && populatedCount <= 2));

  const intent: ParsedVoiceResponse['intent'] = isCorrectionOnly ? 'update' : 'create';

  if (intent === 'create') {
    if (!village) missingFields.push('village');
    if (!lotNumber) missingFields.push('lot_number');
    if (!mobile) missingFields.push('mobile');
    if (!crop) missingFields.push('crop');
    if (weightQuintals === null) missingFields.push('weight_quintals');
  }

  const language: 'kn' | 'en' = /\b(?:avara|ge\s+hogide|mattu|maadu|eerulli|moote|saavira)\b/i.test(
    raw
  )
    ? 'kn'
    : 'en';

  return {
    intent,
    language,
    lot_number: lotNumber,
    date: null,
    farmer_name: farmerName,
    village,
    mobile,
    crop: crop ? normalizeCrop(crop) : null,
    buyer: null,
    buyer_company: buyerCompany,
    buyer_mobile: null,
    sale_status: saleStatus,
    bags: bags !== null ? Math.round(bags) : null,
    gross_weight: null,
    tare: null,
    weight_quintals: weightQuintals,
    araju_rate: arajuRate,
    commission_percent: commissionPercent,
    commission_flat_per_quintal: null,
    cess_percent: cessPercent,
    hamali,
    buyer_hamali: buyerHamali,
    hamali_payer: hamaliPayer,
    tuka,
    other_deductions: otherDeductions,
    dalali_amount: dalaliAmount,
    advance_today: advanceToday,
    earlier_advance_to_deduct: earlierAdvanceToDeduct,
    payment_mode: /\bupi\b/i.test(lower) ? 'UPI' : /\bcash\b/i.test(lower) ? 'Cash' : null,
    payment_status: /\b(?:paid|jama\s+hogide)\b/i.test(lower) ? 'Paid' : null,
    promised_date: null,
    serial_number: null,
    transcript: raw,
    missing_fields: missingFields,
    confidence_low: false,
    low_confidence_fields: [],
    one_time_commission_override: commissionPercent !== null && intent === 'update',
    keyMissing: false,
  };
}
