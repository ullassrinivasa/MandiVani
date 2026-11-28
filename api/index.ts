import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const app = express();
app.use(express.json({ limit: '15mb' }));

const KEY_MISSING_MESSAGE = 'Gemini key not set, using offline parser';

let cachedKey = '';
let cachedAi: GoogleGenAI | null = null;

function getConfiguredApiKey(): string {
  return (
    process.env.GEMINI_API_KEY ||
    process.env.GOOGLE_API_KEY ||
    process.env.GOOGLE_GEMINI_API_KEY ||
    ''
  ).trim();
}

function getAiClient(): GoogleGenAI | null {
  const key = getConfiguredApiKey();
  if (!key) {
    cachedKey = '';
    cachedAi = null;
    return null;
  }
  if (!cachedAi || cachedKey !== key) {
    cachedKey = key;
    cachedAi = new GoogleGenAI({
      apiKey: key,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

let MODEL = '';
let DISCOVERED_MODELS: string[] = [];
let FLASH_CANDIDATES: string[] = [];
let MODEL_DISCOVERY_ERROR: string | null = null;
let discoveryPromise: Promise<void> | null = null;

function parseModelVersionScore(name: string): number {
  const clean = name.toLowerCase();
  const verMatch = clean.match(/gemini-(\d+)(?:\.(\d+))?/);
  const major = verMatch ? Number(verMatch[1]) : 0;
  const minor = verMatch && verMatch[2] ? Number(verMatch[2]) : 0;
  const nonLiteBonus = clean.includes('lite') ? 0 : 0.05;
  const previewPenalty = clean.includes('preview') || clean.includes('exp') ? -0.01 : 0;
  return major * 100 + minor * 10 + nonLiteBonus + previewPenalty;
}

function isEligibleFlashModel(name: string, supportedActions?: string[]): boolean {
  const lower = name.toLowerCase();
  if (!lower.includes('flash')) return false;
  if (lower.includes('2.5') || lower.includes('2.0') || lower.includes('1.5')) return false;
  if (
    lower.includes('image') ||
    lower.includes('tts') ||
    lower.includes('live') ||
    lower.includes('transcribe') ||
    lower.includes('audio') ||
    lower.includes('omni') ||
    lower.includes('computer-use') ||
    lower.includes('robotics')
  ) {
    return false;
  }
  const actions = supportedActions || [];
  return actions.length === 0 || actions.includes('generateContent');
}

interface FormattedGeminiError {
  code: unknown;
  status: unknown;
  message: string;
  raw: string;
}

function formatGeminiError(err: unknown): FormattedGeminiError {
  const e = (err && typeof err === 'object' ? err : {}) as Record<string, unknown>;
  const code = e.code ?? null;
  const status = e.status ?? null;
  const message =
    typeof e.message === 'string' && e.message.length > 0 ? e.message : String(err);
  return {
    code,
    status,
    message,
    raw: JSON.stringify({ name: e.name, code, status, message }, null, 2),
  };
}

function isFallbackWorthyError(err: unknown): boolean {
  const e = (err && typeof err === 'object' ? err : {}) as Record<string, unknown>;
  const numStatus = Number(e.status);
  const numCode = Number(e.code);
  if (numStatus === 404 || numCode === 404 || numStatus === 503 || numCode === 503) {
    return true;
  }
  const msg = String(e.message || err || '');
  return /\b404\b|\b503\b|NOT_FOUND|not found|UNAVAILABLE/i.test(msg);
}

function stripCodeFences(raw: string): string {
  return String(raw || '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function probeCandidate(candidate: string): Promise<boolean> {
  const ai = getAiClient();
  if (!ai) return false;
  try {
    await Promise.race([
      ai.models.generateContent({
        model: candidate,
        contents: 'Say OK',
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('probe-timeout')), 3500)
      ),
    ]);
    return true;
  } catch {
    return false;
  }
}

async function discoverModels(): Promise<void> {
  const ai = getAiClient();
  if (!ai) {
    MODEL_DISCOVERY_ERROR = KEY_MISSING_MESSAGE;
    throw new Error(KEY_MISSING_MESSAGE);
  }
  const pager = await ai.models.list();
  const allNames: string[] = [];
  const candidates: string[] = [];

  for await (const m of pager) {
    const cleanName = String(m.name || '').replace(/^models\//, '');
    if (!cleanName) continue;
    allNames.push(cleanName);
    if (isEligibleFlashModel(cleanName, m.supportedActions)) {
      candidates.push(cleanName);
    }
  }

  candidates.sort((a, b) => parseModelVersionScore(b) - parseModelVersionScore(a));
  DISCOVERED_MODELS = allNames;

  const probeResults = await Promise.all(
    candidates.slice(0, 6).map(async (name) => ({
      name,
      ok: await probeCandidate(name),
    }))
  );

  const healthy = probeResults.filter((r) => r.ok).map((r) => r.name);
  const remaining = candidates.filter((c) => !healthy.includes(c));
  FLASH_CANDIDATES = [...healthy, ...remaining];
  MODEL = FLASH_CANDIDATES[0] || '';

  MODEL_DISCOVERY_ERROR = FLASH_CANDIDATES.length
    ? null
    : `No non-2.5 flash models supporting generateContent found in list (${allNames.length} models returned).`;

  console.log('[MandiVani] ai.models.list() found:', allNames.length, 'models');
  console.log('[MandiVani] Responsive flash models:', healthy);
  console.log('[MandiVani] Selected MODEL:', MODEL);
}

export async function ensureModelsDiscovered(): Promise<void> {
  if (!getAiClient()) {
    throw new Error(KEY_MISSING_MESSAGE);
  }
  if (DISCOVERED_MODELS.length > 0 && MODEL) return;
  if (!discoveryPromise) {
    discoveryPromise = discoverModels().finally(() => {
      discoveryPromise = null;
    });
  }
  await discoveryPromise;
}

async function callGenerateContentWithFallback(params: {
  contents: unknown;
  systemInstruction?: string;
  responseMimeType?: string;
}): Promise<{ text: string; usedModel: string }> {
  const ai = getAiClient();
  if (!ai) {
    throw new Error(KEY_MISSING_MESSAGE);
  }

  await ensureModelsDiscovered();

  const modelsToTry = Array.from(
    new Set([MODEL, ...FLASH_CANDIDATES].filter((m) => Boolean(m)))
  );

  if (modelsToTry.length === 0) {
    throw new Error(MODEL_DISCOVERY_ERROR || 'No eligible flash model available.');
  }

  let lastErr: unknown = null;
  const attemptErrors: string[] = [];

  for (const candidate of modelsToTry) {
    try {
      const response = await Promise.race([
        ai.models.generateContent({
          model: candidate,
          contents: params.contents as Parameters<typeof ai.models.generateContent>[0]['contents'],
          config: {
            ...(params.systemInstruction ? { systemInstruction: params.systemInstruction } : {}),
            ...(params.responseMimeType ? { responseMimeType: params.responseMimeType } : {}),
          },
        }),
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error(`Timeout after 15000ms on ${candidate}`)), 15000)
        ),
      ]);
      MODEL = candidate;
      return {
        text: response.text ?? '',
        usedModel: candidate,
      };
    } catch (err) {
      lastErr = err;
      const formatted = formatGeminiError(err);
      attemptErrors.push(
        `${candidate}: ${formatted.status ?? formatted.code ?? 'ERR'} ${formatted.message}`
      );
      if (isFallbackWorthyError(err) || /Timeout after/i.test(formatted.message)) {
        console.log(
          `[MandiVani] Skipping "${candidate}" (${formatted.status ?? 'timeout'}), trying next flash model.`
        );
        continue;
      }
      throw err;
    }
  }

  const combined = new Error(attemptErrors.join(' | '));
  if (lastErr && typeof lastErr === 'object') {
    Object.assign(combined, {
      status: (lastErr as Record<string, unknown>).status,
      code: (lastErr as Record<string, unknown>).code,
    });
  }
  throw combined;
}

const KARNATAKA_VILLAGES_PROMPT = `
Challakere (ಚಳ್ಳಕೆರೆ), Hiriyur (ಹಿರಿಯೂರು), Chitradurga (ಚಿತ್ರದುರ್ಗ), Chintamani (ಚಿಂತಾಮಣಿ),
Mulbagal (ಮುಳಬಾಗಿಲು), Kolar (ಕೋಲಾರ), Chikkaballapur (ಚಿಕ್ಕಬಳ್ಳಾಪುರ), Gauribidanur (ಗೌರಿಬಿದನೂರು),
Kadur (ಕಡೂರು), Arsikere (ಅರಸೀಕೆರೆ), Hassan (ಹಾಸನ), Belur (ಬೇಲೂರು), Tiptur (ತಿಪಟೂರು),
Gubbi (ಗುಬ್ಬಿ), Sira (ಶಿರಾ), Tumakuru (ತುಮಕೂರು), Madhugiri (ಮಧುಗಿರಿ), Pavagada (ಪಾವಗಡ),
Byadgi (ಬ್ಯಾಡಗಿ), Ranebennur (ರಾಣೇಬೆನ್ನೂರು), Haveri (ಹಾವೇರಿ), Davangere (ದಾವಣಗೆರೆ),
Honnali (ಹೊನ್ನಾಳಿ), Harihara (ಹರಿಹರ), Shikaripura (ಶಿಕಾರಿಪುರ), Shivamogga (ಶಿವಮೊಗ್ಗ),
Sagara (ಸಾಗರ), Sirsi (ಸಿರಸಿ), Siddapura (ಸಿದ್ದಾಪುರ), Maddur (ಮದ್ದೂರು), Mandya (ಮಂಡ್ಯ),
Nanjangud (ನಂಜನಗೂಡು), Gundlupet (ಗುಂಡ್ಲುಪೇಟೆ), Mysuru (ಮೈಸೂರು), Kushtagi (ಕುಷ್ಟಗಿ),
Gangavathi (ಗಂಗಾವತಿ), Sindhanur (ಸಿಂಧನೂರು), Koppal (ಕೊಪ್ಪಳ), Gadag (ಗದಗ),
Hubballi (ಹುಬ್ಬಳ್ಳಿ), Savadatti (ಸವದತ್ತಿ), Gokak (ಗೋಕಾಕ್), Bailhongal (ಬೈಲಹೊಂಗಲ),
Nipani (ನಿಪ್ಪಾಣಿ), Belagavi (ಬೆಳಗಾವಿ), Vijayapura (ವಿಜಯಪುರ), Bagalkot (ಬಾಗಲಕೋಟೆ),
Kalaburagi (ಕಲಬುರಗಿ), Bidar (ಬೀದರ್), Raichur (ರಾಯಚೂರು), Ballari (ಬಳ್ಳಾರಿ).
`.trim();

const MANDI_SYSTEM_INSTRUCTION = `
You are MandiVani's structured voice/text extractor for Karnataka APMC wholesale yards (Mandis).
Users speak or dictate via Wispr Flow / Chrome Speech / text in Kannada, English, Hindi, or code-switched Kanglish.
Return PURE JSON ONLY. Never perform arithmetic or totals.

VOCABULARY:
- moote / ಚೀಲ / bori = bags (integer)
- araju rate / ಹರಾಜು ದರ / bhav = auction rate per quintal in INR
- dallali / dalali / ದಲ್ಲಾಳಿ = commission
- hamali / ಹಮಾಲಿ = loading charges in INR
- tuka / tulai / ತೂಕ = weighing charges in INR
- other_deductions / itara / kharch = other deductions in INR
- advance / ಮುಂಗಡ = advance cash
- cess / ಸೆಸ್ = APMC cess
- lot / ಲಾಟ್ = lot number (string)
- ooru / halli / ಊರು = village
- Crops: eerulli / ಈರುಳ್ಳಿ / pyaz = Onion, tomato = Tomato, batate / ಬಟಾಟೆ / aloo = Potato, ragi / ರಾಗಿ = Ragi, adike / ಅಡಿಕೆ = Arecanut, menasinakayi / mirchi = Chilli, jola / makka = Maize, shenga = Groundnut, tur = Tur Dal, bhatta = Paddy.
- Kannada numbers: "saavira entnoora aivattu" = 1850, "eradu saavira" = 2000, "hadinaidu saavira" = 15000, etc.

KARNATAKA VILLAGES:
${KARNATAKA_VILLAGES_PROMPT}

Return a single JSON object with EXACTLY these keys (use null when not mentioned):
{
  "intent": "create" | "update" | "confirm" | "cancel" | "record_advance" | "update_payment" | "set_commission",
  "language": "kn" | "en",
  "lot_number": string | null,
  "date": string | null,
  "farmer_name": string | null,
  "village": { "en": string | null, "kn": string | null } | null,
  "mobile": string | null,
  "crop": string | null,
  "buyer": string | null,
  "buyer_company": string | null,
  "buyer_mobile": string | null,
  "sale_status": "Sold" | "Not Sold" | null,
  "bags": number | null,
  "gross_weight": number | null,
  "tare": number | null,
  "weight_quintals": number | null,
  "araju_rate": number | null,
  "commission_percent": number | null,
  "commission_flat_per_quintal": number | null,
  "cess_percent": number | null,
  "hamali": number | null,
  "buyer_hamali": number | null,
  "hamali_payer": "farmer" | "buyer" | "none" | null,
  "tuka": number | null,
  "other_deductions": number | null,
  "advance_today": number | null,
  "earlier_advance_to_deduct": number | null,
  "payment_mode": string | null,
  "payment_status": string | null,
  "promised_date": string | null,
  "serial_number": string | null,
  "transcript": string | null,
  "missing_fields": string[],
  "confidence_low": boolean,
  "low_confidence_fields": string[],
  "one_time_commission_override": boolean
}

RULES:
- "confirm", "sari", "save maadu" => intent: "confirm".
- "cancel", "beda", "raddhu maadu" => intent: "cancel".
- "This bill commission 3 percent" => intent: "update", commission_percent: 3, one_time_commission_override: true.
- "Commission 2 percent maadu" => intent: "set_commission", commission_percent: 2.
- If buyer/company is changed (e.g. "Change buyer to Lakshmi Traders" / "Lakshmi Traders ge maari"), intent: "update", sale_status: "Sold", populate buyer_company/buyer/buyer_mobile.
- If "not sold" / "marata agilla" / "mark not sold" => intent: "update", sale_status: "Not Sold", buyer: null, buyer_company: null, buyer_mobile: null.
- Hamali is optional: if "no hamali" / "hamali illa" => hamali: 0, hamali_payer: "none". If buyer pays hamali (e.g. "buyer hamali 300" / "hamali buyer kodtare 300") => buyer_hamali: 300, hamali: 0, hamali_payer: "buyer". If farmer pays (e.g. "hamali 300") => hamali: 300, hamali_payer: "farmer".
- Only set commission_percent if explicitly spoken/typed; otherwise null.
- For "update", ONLY populate the explicitly mentioned fields; leave all others null.
- Never guess unclear numbers; set confidence_low: true if uncertain.
`.trim();

app.get('/api/gemini/models', async (_req: Request, res: Response) => {
  if (!getAiClient()) {
    return res.json({
      keyMissing: true,
      message: KEY_MISSING_MESSAGE,
      model: '',
      flashCandidates: [],
      allModels: [],
      error: null,
    });
  }
  try {
    await ensureModelsDiscovered();
    return res.json({
      keyMissing: false,
      model: MODEL,
      flashCandidates: FLASH_CANDIDATES,
      allModels: DISCOVERED_MODELS,
      error: MODEL_DISCOVERY_ERROR,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return res.json({
      keyMissing: false,
      model: MODEL,
      flashCandidates: FLASH_CANDIDATES,
      allModels: DISCOVERED_MODELS,
      error: formatted.message,
    });
  }
});

app.post('/api/gemini/test', async (_req: Request, res: Response) => {
  if (!getAiClient()) {
    return res.json({
      ok: false,
      keyMissing: true,
      message: KEY_MISSING_MESSAGE,
      model: '',
      allModels: [],
      flashCandidates: [],
    });
  }
  try {
    const { text, usedModel } = await callGenerateContentWithFallback({
      contents: 'Say OK',
    });
    return res.json({
      ok: true,
      keyMissing: false,
      model: usedModel,
      reply: text,
      allModels: DISCOVERED_MODELS,
      flashCandidates: FLASH_CANDIDATES,
    });
  } catch (err) {
    const formatted = formatGeminiError(err);
    return res.status(500).json({
      ok: false,
      model: MODEL,
      error: formatted,
      allModels: DISCOVERED_MODELS,
      flashCandidates: FLASH_CANDIDATES,
    });
  }
});

app.post('/api/parse-voice', async (req: Request, res: Response) => {
  if (!getAiClient()) {
    return res.json({
      keyMissing: true,
      message: KEY_MISSING_MESSAGE,
    });
  }

  try {
    const { audioBase64, mimeType, text, context } = req.body ?? {};
    const parts: Array<Record<string, unknown>> = [];

    const contextNote = context
      ? `Current Context JSON (for reference during updates): ${JSON.stringify(context)}`
      : '';

    if (typeof audioBase64 === 'string' && audioBase64.length > 0) {
      parts.push({
        inlineData: {
          mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
          data: audioBase64,
        },
      });
      parts.push({
        text: `Transcribe and extract this Karnataka APMC voice input into pure JSON only. ${contextNote}`,
      });
    } else if (typeof text === 'string' && text.trim().length > 0) {
      parts.push({
        text: `Extract this Karnataka APMC input into pure JSON only: "${text.trim()}". ${contextNote}`,
      });
    } else {
      return res.status(400).json({ error: 'Provide either audioBase64 or text.' });
    }

    const { text: rawText, usedModel } = await callGenerateContentWithFallback({
      contents: [{ role: 'user', parts }],
      systemInstruction: MANDI_SYSTEM_INSTRUCTION,
      responseMimeType: 'application/json',
    });

    const cleaned = stripCodeFences(rawText);
    try {
      const parsed = JSON.parse(cleaned);
      return res.json({ ...parsed, _model: usedModel });
    } catch (parseErr) {
      return res.status(502).json({
        error: `JSON parse failed: ${
          parseErr instanceof Error ? parseErr.message : String(parseErr)
        }`,
        rawModelText: rawText,
        model: usedModel,
      });
    }
  } catch (err) {
    const formatted = formatGeminiError(err);
    console.error('parse-voice error:', formatted);
    return res.status(500).json({
      error: `[code=${formatted.code ?? 'none'}, status=${formatted.status ?? 'none'}] ${formatted.message}`,
      details: formatted,
      model: MODEL,
    });
  }
});

app.post('/api/parse-onboarding', async (req: Request, res: Response) => {
  if (!getAiClient()) {
    return res.json({
      keyMissing: true,
      message: KEY_MISSING_MESSAGE,
    });
  }

  try {
    const { audioBase64, mimeType, text } = req.body ?? {};
    const parts: Array<Record<string, unknown>> = [];

    if (typeof audioBase64 === 'string' && audioBase64.length > 0) {
      parts.push({
        inlineData: {
          mimeType: typeof mimeType === 'string' ? mimeType : 'audio/webm',
          data: audioBase64,
        },
      });
      parts.push({
        text: 'Extract merchant setup fields as pure JSON.',
      });
    } else if (typeof text === 'string' && text.trim().length > 0) {
      parts.push({
        text: `Extract merchant setup fields from "${text.trim()}" as pure JSON.`,
      });
    } else {
      return res.status(400).json({ error: 'Provide audioBase64 or text.' });
    }

    const { text: rawText, usedModel } = await callGenerateContentWithFallback({
      contents: [{ role: 'user', parts }],
      systemInstruction:
        'Extract Karnataka APMC commission agent setup details into pure JSON with keys: shopName (string|null), licenseNumber (string|null), yardName (string|null), commissionType ("percent"|"flat_per_quintal"|null), defaultCommissionPercent (number|null), flatPerQuintal (number|null), cessPercent (number|null).',
      responseMimeType: 'application/json',
    });

    const cleaned = stripCodeFences(rawText);
    try {
      const parsed = JSON.parse(cleaned);
      const normalized = {
        shopName: typeof parsed.shopName === 'string' ? parsed.shopName.trim() || null : null,
        licenseNumber:
          typeof parsed.licenseNumber === 'string' ? parsed.licenseNumber.trim() || null : null,
        yardName: typeof parsed.yardName === 'string' ? parsed.yardName.trim() || null : null,
        commissionType:
          parsed.commissionType === 'flat_per_quintal'
            ? 'flat_per_quintal'
            : parsed.commissionType === 'percent'
            ? 'percent'
            : null,
        defaultCommissionPercent:
          parsed.defaultCommissionPercent !== null &&
          parsed.defaultCommissionPercent !== undefined &&
          !Number.isNaN(Number(parsed.defaultCommissionPercent))
            ? Number(parsed.defaultCommissionPercent)
            : null,
        flatPerQuintal:
          parsed.flatPerQuintal !== null &&
          parsed.flatPerQuintal !== undefined &&
          !Number.isNaN(Number(parsed.flatPerQuintal))
            ? Number(parsed.flatPerQuintal)
            : null,
        cessPercent:
          parsed.cessPercent !== null &&
          parsed.cessPercent !== undefined &&
          !Number.isNaN(Number(parsed.cessPercent))
            ? Number(parsed.cessPercent)
            : null,
        _model: usedModel,
      };
      return res.json(normalized);
    } catch (parseErr) {
      return res.status(502).json({
        error: `JSON parse failed: ${
          parseErr instanceof Error ? parseErr.message : String(parseErr)
        }`,
        rawModelText: rawText,
        model: usedModel,
      });
    }
  } catch (err) {
    const formatted = formatGeminiError(err);
    return res.status(500).json({
      error: `[code=${formatted.code ?? 'none'}, status=${formatted.status ?? 'none'}] ${formatted.message}`,
      details: formatted,
    });
  }
});

// Google Sheets Sync Proxy (optional)
app.post('/api/sync/sheets', async (req: Request, res: Response) => {
  const { items } = req.body ?? {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ error: 'No sync items provided' });
  }

  if (!process.env.GOOGLE_APPS_SCRIPT_URL || !process.env.SHEETS_SECRET_TOKEN) {
    return res.status(503).json({
      error: 'Google Apps Script URL or secret token is not configured on the server.',
    });
  }

  try {
    const syncRes = await fetch(process.env.GOOGLE_APPS_SCRIPT_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        token: process.env.SHEETS_SECRET_TOKEN,
        items,
      }),
    });

    const resultText = await syncRes.text();
    if (!syncRes.ok) {
      return res.status(502).json({ error: `Apps Script error: ${resultText}` });
    }
    return res.json({ ok: true, result: resultText });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Sheets sync error';
    return res.status(500).json({ error: message });
  }
});

// Ensure unknown /api/* requests and JSON body parse failures always return structured JSON
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API route not found.' });
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const formatted = formatGeminiError(err);
  const rawStatus =
    err && typeof err === 'object' ? (err as Record<string, unknown>).status : undefined;
  const status = typeof rawStatus === 'number' ? rawStatus : 500;
  res.status(status).json({
    error: formatted.message,
    details: formatted,
  });
});

export default app;
