import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '15mb' }));

const geminiApiKey = process.env.GEMINI_API_KEY;
const ai = geminiApiKey
  ? new GoogleGenAI({
      apiKey: geminiApiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    })
  : null;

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

async function probeCandidate(candidate: string): Promise<boolean> {
  if (!ai) return false;
  try {
    await Promise.race([
      ai.models.generateContent({
        model: candidate,
        contents: 'Say OK',
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('probe-timeout')), 4500)
      ),
    ]);
    return true;
  } catch {
    return false;
  }
}

async function discoverModels(): Promise<void> {
  if (!ai) {
    MODEL_DISCOVERY_ERROR = 'GEMINI_API_KEY is not set in process.env.';
    return;
  }
  try {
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

    // Probe candidates in parallel at startup so MODEL is immediately a responsive flash model
    const probeResults = await Promise.all(
      candidates.slice(0, 8).map(async (name) => ({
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
  } catch (err) {
    const formatted = formatGeminiError(err);
    MODEL_DISCOVERY_ERROR = `ai.models.list() failed: ${formatted.message}`;
    console.error('[MandiVani] Model discovery failed:', formatted);
  }
}

async function ensureModelsDiscovered(): Promise<void> {
  if (DISCOVERED_MODELS.length > 0 && MODEL) return;
  if (!discoveryPromise) {
    discoveryPromise = discoverModels().finally(() => {
      discoveryPromise = null;
    });
  }
  await discoveryPromise;
}

function formatGeminiError(err: unknown): {
  code: number | string | null;
  status: number | string | null;
  message: string;
  raw: string;
} {
  const e = err as {
    code?: number | string;
    status?: number | string;
    message?: string;
    name?: string;
  };
  const code = e?.code ?? null;
  const status = e?.status ?? null;
  const message = e?.message || String(err);
  return {
    code,
    status,
    message,
    raw: JSON.stringify({ name: e?.name, code, status, message }, null, 2),
  };
}

function isFallbackWorthyError(err: unknown): boolean {
  const e = err as { status?: number | string; code?: number | string; message?: string };
  const numStatus = Number(e?.status);
  const numCode = Number(e?.code);
  if (numStatus === 404 || numCode === 404 || numStatus === 503 || numCode === 503) {
    return true;
  }
  const msg = String(e?.message || err || '');
  return /\b404\b|\b503\b|NOT_FOUND|not found|UNAVAILABLE/i.test(msg);
}

function stripCodeFences(raw: string): string {
  return raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
}

async function callGenerateContentWithFallback(params: {
  contents: unknown;
  systemInstruction?: string;
  responseMimeType?: string;
}): Promise<{ text: string; usedModel: string }> {
  if (!ai) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  await ensureModelsDiscovered();

  const modelsToTry = Array.from(
    new Set([MODEL, ...FLASH_CANDIDATES].filter((m): m is string => Boolean(m)))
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
      attemptErrors.push(`${candidate}: ${formatted.status ?? formatted.code ?? 'ERR'} ${formatted.message}`);
      if (isFallbackWorthyError(err) || /Timeout after/i.test(formatted.message)) {
        console.log(`[MandiVani] Skipping "${candidate}" (${formatted.status ?? 'timeout'}), trying next flash model.`);
        continue;
      }
      throw err;
    }
  }

  const combined = new Error(attemptErrors.join(' | '));
  if (lastErr && typeof lastErr === 'object') {
    Object.assign(combined, {
      status: (lastErr as { status?: unknown }).status,
      code: (lastErr as { code?: unknown }).code,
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
Users speak or dictate via Wispr Flow in Kannada, English, or Kanglish.
Return PURE JSON ONLY. Never perform arithmetic or totals.

VOCABULARY:
- moote / ಚೀಲ = bags (integer)
- araju rate / ಹರಾಜು ದರ = auction rate per quintal in INR
- dallali / ದಲ್ಲಾಳಿ = commission
- hamali / ಹಮಾಲಿ = loading charges in INR
- tuka / ತೂಕ = weighing charges in INR
- advance / ಮುಂಗಡ = advance cash
- cess / ಸೆಸ್ = APMC cess
- lot / ಲಾಟ್ = lot number (string)
- ooru / halli / ಊರು = village
- Crops: eerulli / ಈರುಳ್ಳಿ = Onion, tomato = Tomato, batate / ಬಟಾಟೆ = Potato, ragi / ರಾಗಿ = Ragi, adike / ಅಡಿಕೆ = Arecanut, menasinakayi = Chilli, jola = Maize, shenga = Groundnut, tur = Tur Dal, bhatta = Paddy.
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
  "bags": number | null,
  "gross_weight": number | null,
  "tare": number | null,
  "weight_quintals": number | null,
  "araju_rate": number | null,
  "commission_percent": number | null,
  "commission_flat_per_quintal": number | null,
  "cess_percent": number | null,
  "hamali": number | null,
  "tuka": number | null,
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
- Only set commission_percent if explicitly spoken/typed; otherwise null.
- For "update", ONLY populate the explicitly mentioned fields; leave all others null.
- Never guess unclear numbers; set confidence_low: true if uncertain.
`.trim();

app.get('/api/gemini/models', async (_req: Request, res: Response) => {
  await ensureModelsDiscovered();
  return res.json({
    model: MODEL,
    flashCandidates: FLASH_CANDIDATES,
    allModels: DISCOVERED_MODELS,
    error: MODEL_DISCOVERY_ERROR,
  });
});

app.post('/api/gemini/test', async (_req: Request, res: Response) => {
  try {
    const { text, usedModel } = await callGenerateContentWithFallback({
      contents: 'Say OK',
    });
    return res.json({
      ok: true,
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
  try {
    const { audioBase64, mimeType, text, context } = req.body ?? {};
    const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];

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
  try {
    const { audioBase64, mimeType, text } = req.body ?? {};
    const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [];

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
      return res.json(parsed);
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

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  await ensureModelsDiscovered();

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MandiVani server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
