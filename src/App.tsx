import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Settings,
  Plus,
  AlertTriangle,
  Volume2,
} from 'lucide-react';
import type {
  BillRecord,
  MerchantSettings,
  ParsedVoiceResponse,
} from './types/mandi';
import {
  DEFAULT_SETTINGS,
  enqueueSyncItem,
  getFarmerKey,
  getNextSerialNumber,
  loadAdvances,
  loadBills,
  loadSettings,
  loadSyncQueue,
  saveAdvances,
  saveBills,
  saveSettings,
  saveSyncQueue,
} from './utils/storage';
import {
  computeBillMath,
  formatINR,
  getNextTargetedQuestion,
  getShopCode,
  getTodayISO,
  validateBillForSave,
} from './utils/calculations';
import { matchVillage, normalizeCrop } from './data/mandiVocabulary';
import { MandiVoiceRecorder } from './utils/vadRecorder';
import { buildBillReadoutText, speakText } from './utils/ttsClient';
import BillCard from './components/BillCard';
import VoiceDock from './components/VoiceDock';
import OnboardingModal from './components/OnboardingModal';
import SettingsModal from './components/SettingsModal';
import LedgerDrawer from './components/LedgerDrawer';

function createEmptyDraft(): BillRecord {
  return {
    id: `draft_${Date.now()}`,
    serial_number: null,
    locked: false,
    date: getTodayISO(),
    lot_number: '',
    farmer_name: '',
    village_en: '',
    village_kn: '',
    mobile: '',
    crop: '',
    buyer: '',
    bags: 0,
    gross_weight: 0,
    tare: 0,
    weight_quintals: 0,
    araju_rate: 0,
    commission_override_rate: null,
    commission_override_type: null,
    hamali: 0,
    tuka: 0,
    advance_today: 0,
    earlier_advance_to_deduct: 0,
    earlier_advance_recovered: 0,
    payment_mode: 'Cash',
    payment_status: 'Pending',
    promised_date: '',
  };
}

interface StatusBanner {
  type: 'info' | 'warn' | 'error' | 'success';
  text: string;
}

interface CommissionWarningPrompt {
  rate: number;
  message: string;
  onAccept: () => void;
}

export default function App() {
  const [settings, setSettings] = useState<MerchantSettings>(() => loadSettings());
  const [bills, setBills] = useState<BillRecord[]>(() => loadBills());
  const [advances, setAdvances] = useState(() => loadAdvances());
  const [syncQueue, setSyncQueue] = useState(() => loadSyncQueue());

  const [activeBill, setActiveBill] = useState<BillRecord>(() => createEmptyDraft());
  const [flashedFields, setFlashedFields] = useState<string[]>([]);
  const [lowConfidenceFields, setLowConfidenceFields] = useState<string[]>([]);
  const [statusBanner, setStatusBanner] = useState<StatusBanner | null>(null);
  const [farmerConsent, setFarmerConsent] = useState(false);

  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [vadLevel, setVadLevel] = useState(0);

  const [showSettings, setShowSettings] = useState(false);
  const [showLedger, setShowLedger] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [isSyncing, setIsSyncing] = useState(false);
  const [rawError, setRawError] = useState<string | null>(null);
  const [geminiInfo, setGeminiInfo] = useState<{
    model: string;
    flashCandidates: string[];
    allModels: string[];
    error: string | null;
  } | null>(null);
  const [testingGemini, setTestingGemini] = useState(false);
  const [geminiTestResult, setGeminiTestResult] = useState<{
    ok: boolean;
    model?: string;
    reply?: string;
    error?: string;
  } | null>(null);
  const [commissionWarningPrompt, setCommissionWarningPrompt] =
    useState<CommissionWarningPrompt | null>(null);

  const recorderRef = useRef<MandiVoiceRecorder | null>(null);

  const flushSyncQueue = async () => {
    const current = loadSyncQueue();
    if (!current.length || !navigator.onLine) return;
    setIsSyncing(true);
    try {
      const res = await fetch('/api/sync/sheets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items: current }),
      });
      if (res.ok) {
        saveSyncQueue([]);
        setSyncQueue([]);
        setStatusBanner({
          type: 'success',
          text: `Synced ${current.length} record(s) to Google Sheet.`,
        });
      }
    } catch {
      // Remain queued offline
    } finally {
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    const goOnline = () => {
      setIsOnline(true);
      flushSyncQueue();
    };
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  useEffect(() => {
    fetch('/api/gemini/models')
      .then(async (r) => {
        const raw = await r.text();
        try {
          return { ok: r.ok, status: r.status, data: JSON.parse(raw) };
        } catch {
          throw new Error(`HTTP ${r.status} non-JSON response: ${raw}`);
        }
      })
      .then(({ data }) => {
        setGeminiInfo(data);
        if (data?.error) {
          setRawError(String(data.error));
        }
      })
      .catch((err) => {
        setRawError(
          `Failed to load Gemini models: ${err instanceof Error ? err.message : String(err)}`
        );
      });
  }, []);

  const farmerKey = getFarmerKey(
    activeBill.farmer_name,
    activeBill.village_en || activeBill.village_kn
  );
  const earlierBalance =
    activeBill.farmer_name && (activeBill.village_en || activeBill.village_kn)
      ? Number(advances[farmerKey]?.balance || 0)
      : 0;

  const billMath = useMemo(
    () => computeBillMath(activeBill, settings, earlierBalance),
    [activeBill, settings, earlierBalance]
  );

  const validation = useMemo(
    () => validateBillForSave(activeBill, billMath, bills),
    [activeBill, billMath, bills]
  );

  const triggerFlash = (fields: string[]) => {
    setFlashedFields(fields);
    setTimeout(() => setFlashedFields([]), 1600);
  };

  const checkCommissionSoftWarning = (ratePercent: number, onAccept: () => void): boolean => {
    const threshold = Number(settings.warningThresholdPercent ?? 5);
    if (ratePercent === 0 || ratePercent > threshold) {
      const message =
        ratePercent === 0
          ? 'Commission is set to 0%. Confirm with your local APMC.'
          : `Commission ${ratePercent}% is above your ${threshold}% alert threshold. Confirm with your local APMC.`;
      setCommissionWarningPrompt({
        rate: ratePercent,
        message,
        onAccept,
      });
      speakText(
        ratePercent === 0
          ? 'ದಲ್ಲಾಳಿ ಶೇಕಡಾ ಸೊನ್ನೆ ಇದೆ. ಸ್ಥಳೀಯ ಎಪಿಎಂಸಿ ಜೊತೆ ದೃಢೀಕರಿಸಿ.'
          : `ದಲ್ಲಾಳಿ ಶೇಕಡಾ ${ratePercent} ಆಗಿದೆ. ಸ್ಥಳೀಯ ಎಪಿಎಂಸಿ ಜೊತೆ ದೃಢೀಕರಿಸಿ.`,
        'kn-IN'
      );
      return true;
    }
    return false;
  };

  const handleToggleListen = async () => {
    if (isListening) {
      setIsListening(false);
      setIsProcessing(true);
      setRawError(null);
      try {
        if (!recorderRef.current) return;
        const { audioBase64, mimeType, vadStats } = await recorderRef.current.stop();
        setVadLevel(0);

        if (vadStats.noisy) {
          const msg = 'Market sound is loud. Please hold the phone closer and repeat.';
          setStatusBanner({ type: 'warn', text: msg });
          setRawError(msg);
          speakText(
            'ಮಾರುಕಟ್ಟೆಯಲ್ಲಿ ಶಬ್ದ ಜಾಸ್ತಿ ಇದೆ. ಫೋನ್ ಹತ್ತಿರ ಹಿಡಿದು ಮತ್ತೆ ಹೇಳಿ. ' + msg,
            'kn-IN'
          );
          setIsProcessing(false);
          return;
        }

        await sendToGeminiParser({ audioBase64, mimeType });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        setStatusBanner({ type: 'error', text: msg });
        setRawError(msg);
        setIsProcessing(false);
      }
      return;
    }

    setRawError(null);
    try {
      const rec = new MandiVoiceRecorder({
        onLevel: (lvl) => setVadLevel(lvl),
      });
      recorderRef.current = rec;
      await rec.start();
      setIsListening(true);
      setStatusBanner(null);
    } catch (err) {
      const msg = `Microphone error: ${err instanceof Error ? err.message : String(err)}`;
      setStatusBanner({ type: 'error', text: msg });
      setRawError(msg);
    }
  };

  const handleSubmitText = async (text: string) => {
    setIsProcessing(true);
    setStatusBanner(null);
    setRawError(null);
    await sendToGeminiParser({ text });
  };

  const handleTestGemini = async () => {
    setTestingGemini(true);
    setGeminiTestResult(null);
    setRawError(null);
    try {
      const res = await fetch('/api/gemini/test', { method: 'POST' });
      const data = await res.json();
      if (data.allModels || data.flashCandidates) {
        setGeminiInfo((prev) => ({
          model: data.model || prev?.model || '',
          flashCandidates: data.flashCandidates || prev?.flashCandidates || [],
          allModels: data.allModels || prev?.allModels || [],
          error: data.ok ? null : data.error?.message || prev?.error || null,
        }));
      }
      if (!res.ok || !data.ok) {
        const errText = data.error
          ? `code=${data.error.code ?? 'none'} | status=${data.error.status ?? res.status} | message=${data.error.message}`
          : `HTTP ${res.status}: ${JSON.stringify(data)}`;
        setGeminiTestResult({ ok: false, model: data.model, error: errText });
        setRawError(errText);
      } else {
        setGeminiTestResult({
          ok: true,
          model: data.model,
          reply: data.reply,
        });
      }
    } catch (err) {
      const errText = err instanceof Error ? err.message : String(err);
      setGeminiTestResult({ ok: false, error: errText });
      setRawError(errText);
    } finally {
      setTestingGemini(false);
    }
  };

  const sendToGeminiParser = async (payload: {
    audioBase64?: string;
    mimeType?: string;
    text?: string;
  }) => {
    try {
      const res = await fetch('/api/parse-voice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          context: {
            hasActiveDraft:
              !activeBill.locked && Boolean(activeBill.farmer_name || activeBill.lot_number),
            activeBillSummary: {
              farmer_name: activeBill.farmer_name,
              lot_number: activeBill.lot_number,
              crop: activeBill.crop,
            },
            lockedBillsCount: bills.length,
          },
        }),
      });

      const rawBody = await res.text();
      let parsed: (ParsedVoiceResponse & { error?: string; rawModelText?: string; details?: unknown }) | null = null;
      try {
        parsed = JSON.parse(rawBody);
      } catch {
        throw new Error(`HTTP ${res.status} non-JSON response: ${rawBody}`);
      }

      if (!res.ok || !parsed) {
        const errMsg = [
          parsed?.error || `HTTP ${res.status} error`,
          parsed?.rawModelText ? `Raw output: ${parsed.rawModelText}` : '',
        ]
          .filter(Boolean)
          .join('\n');
        throw new Error(errMsg);
      }

      if (parsed.confidence_low) {
        setLowConfidenceFields(parsed.low_confidence_fields || []);
        const msg = 'Market sound is loud. Please hold the phone closer and repeat.';
        setStatusBanner({ type: 'warn', text: msg });
        speakText(
          'ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿಸಲಿಲ್ಲ. ಫೋನ್ ಹತ್ತಿರ ಹಿಡಿದು ಮತ್ತೆ ಹೇಳಿ. ' + msg,
          'kn-IN'
        );
        return;
      }

      setLowConfidenceFields(parsed.low_confidence_fields || []);
      applyParsedIntent(parsed);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setStatusBanner({ type: 'error', text: msg });
      setRawError(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const applyParsedIntent = (p: ParsedVoiceResponse) => {
    if (p.intent === 'confirm') {
      handleConfirmBill();
      return;
    }

    if (p.intent === 'cancel') {
      setActiveBill(createEmptyDraft());
      setFarmerConsent(false);
      setStatusBanner({ type: 'info', text: 'Draft cleared / ಬಿಲ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.' });
      speakText('ಬಿಲ್ ರದ್ದುಗೊಳಿಸಲಾಗಿದೆ.', 'kn-IN');
      return;
    }

    if (p.intent === 'set_commission') {
      const nextRate = p.commission_percent;
      const nextCess = p.cess_percent;
      const targetCrop = p.crop ? normalizeCrop(p.crop) : '';

      const applySettingsUpdate = () => {
        const updated: MerchantSettings = {
          ...settings,
          ...(targetCrop && nextRate !== null && nextRate !== undefined
            ? {
                cropCommissions: {
                  ...(settings.cropCommissions || {}),
                  [targetCrop]: Number(nextRate),
                },
              }
            : nextRate !== null && nextRate !== undefined
            ? {
                commissionType: 'percent',
                defaultCommissionPercent: Number(nextRate),
              }
            : {}),
          ...(p.commission_flat_per_quintal
            ? {
                commissionType: 'flat_per_quintal',
                flatPerQuintal: Number(p.commission_flat_per_quintal),
              }
            : {}),
          ...(nextCess !== null && nextCess !== undefined
            ? { cessPercent: Number(nextCess) }
            : {}),
        };
        setSettings(updated);
        saveSettings(updated);
        const msg = targetCrop
          ? `${targetCrop} commission updated to ${nextRate}%`
          : `Settings updated: Commission ${updated.defaultCommissionPercent}% · Cess ${updated.cessPercent}%`;
        setStatusBanner({ type: 'success', text: msg });
        speakText(msg, 'kn-IN');
      };

      if (nextRate !== null && nextRate !== undefined) {
        if (checkCommissionSoftWarning(Number(nextRate), applySettingsUpdate)) return;
      }
      applySettingsUpdate();
      return;
    }

    if (p.intent === 'record_advance') {
      const vObj = matchVillage(p.village);
      const amt = Number(p.advance_today || p.earlier_advance_to_deduct || 0);
      if (!p.farmer_name || (!vObj.en && !vObj.kn) || amt <= 0) {
        setStatusBanner({
          type: 'warn',
          text: 'To record an advance, mention farmer name, village, and ₹ amount.',
        });
        speakText('ಮುಂಗಡ ದಾಖಲಿಸಲು ರೈತರ ಹೆಸರು, ಊರು ಮತ್ತು ಮೊತ್ತ ಹೇಳಿ.', 'kn-IN');
        return;
      }
      const key = getFarmerKey(p.farmer_name, vObj.en || vObj.kn);
      const prev = advances[key] || {
        farmer_name: p.farmer_name,
        village: `${vObj.kn} / ${vObj.en}`,
        balance: 0,
      };
      const nextAdv = {
        ...advances,
        [key]: {
          ...prev,
          balance: prev.balance + amt,
          updatedAt: new Date().toISOString(),
        },
      };
      setAdvances(nextAdv);
      saveAdvances(nextAdv);

      const q = enqueueSyncItem({
        type: 'advance',
        data: {
          farmerKey: key,
          farmer_name: p.farmer_name,
          village: `${vObj.kn} / ${vObj.en}`,
          amount: amt,
          kind: 'advance_given',
          timestamp: new Date().toISOString(),
        },
      });
      setSyncQueue(q);
      if (navigator.onLine) flushSyncQueue();

      setStatusBanner({
        type: 'success',
        text: `Recorded ₹${formatINR(amt)} advance for ${p.farmer_name} (${vObj.en}). Running balance: ₹${formatINR(nextAdv[key].balance)}.`,
      });
      speakText(
        `${p.farmer_name} ಅವರಿಗೆ ${amt} ರೂಪಾಯಿ ಮುಂಗಡ ದಾಖಲಾಗಿದೆ. ಒಟ್ಟು ಬಾಕಿ ${nextAdv[key].balance} ರೂಪಾಯಿ.`,
        'kn-IN'
      );
      return;
    }

    if (p.intent === 'update_payment') {
      const targetSerial = p.serial_number;
      const targetFarmer = (p.farmer_name || '').toLowerCase();
      let idx = bills.findIndex(
        (b) =>
          (targetSerial && b.serial_number?.toLowerCase().includes(targetSerial.toLowerCase())) ||
          (targetFarmer && b.farmer_name?.toLowerCase().includes(targetFarmer))
      );
      if (idx < 0 && activeBill.locked) {
        idx = bills.findIndex((b) => b.id === activeBill.id);
      }

      if (idx >= 0) {
        const updatedBills = [...bills];
        updatedBills[idx] = {
          ...updatedBills[idx],
          payment_mode: p.payment_mode || updatedBills[idx].payment_mode,
          payment_status: p.payment_status || 'Paid',
          promised_date: p.promised_date || updatedBills[idx].promised_date,
        };
        setBills(updatedBills);
        saveBills(updatedBills);
        if (activeBill.id === updatedBills[idx].id) {
          setActiveBill(updatedBills[idx]);
        }

        const q = enqueueSyncItem({
          type: 'payment_update',
          data: {
            serial_number: updatedBills[idx].serial_number,
            payment_mode: updatedBills[idx].payment_mode,
            payment_status: updatedBills[idx].payment_status,
            promised_date: updatedBills[idx].promised_date,
          },
        });
        setSyncQueue(q);
        if (navigator.onLine) flushSyncQueue();

        setStatusBanner({
          type: 'success',
          text: `Payment updated for ${updatedBills[idx].serial_number}: ${updatedBills[idx].payment_status} (${updatedBills[idx].payment_mode}).`,
        });
        speakText(
          `ಬಿಲ್ ${updatedBills[idx].serial_number} ಪಾವತಿ ${updatedBills[idx].payment_status} ಎಂದು ನವೀಕರಿಸಲಾಗಿದೆ.`,
          'kn-IN'
        );
        return;
      }
    }

    // Create or Update active bill
    if (activeBill.locked && p.intent === 'update') {
      setStatusBanner({
        type: 'error',
        text: `Bill ${activeBill.serial_number} is locked and cannot be edited. Tap "New" to start a new Patti.`,
      });
      speakText('ಈ ಬಿಲ್ ಲಾಕ್ ಆಗಿದೆ, ಬದಲಾಯಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ.', 'kn-IN');
      return;
    }

    const baseBill: BillRecord =
      p.intent === 'create' || activeBill.locked ? createEmptyDraft() : { ...activeBill };

    const changedFields: string[] = [];
    const applyIfPresent = <K extends keyof BillRecord>(field: K, val: BillRecord[K] | null | undefined) => {
      if (val !== null && val !== undefined && val !== '') {
        baseBill[field] = val;
        changedFields.push(String(field));
      }
    };

    applyIfPresent('lot_number', p.lot_number);
    applyIfPresent('date', p.date);
    applyIfPresent('farmer_name', p.farmer_name);
    if (p.village && (p.village.en || p.village.kn)) {
      const matched = matchVillage(p.village);
      baseBill.village_en = matched.en;
      baseBill.village_kn = matched.kn;
      changedFields.push('village');
    }
    applyIfPresent('mobile', p.mobile);
    if (p.crop) {
      baseBill.crop = normalizeCrop(p.crop);
      changedFields.push('crop');
    }
    applyIfPresent('buyer', p.buyer);
    applyIfPresent('bags', p.bags);
    applyIfPresent('gross_weight', p.gross_weight);
    applyIfPresent('tare', p.tare);
    applyIfPresent('weight_quintals', p.weight_quintals);
    applyIfPresent('araju_rate', p.araju_rate);
    applyIfPresent('hamali', p.hamali);
    applyIfPresent('tuka', p.tuka);
    applyIfPresent('advance_today', p.advance_today);
    if (p.earlier_advance_to_deduct !== null && p.earlier_advance_to_deduct !== undefined) {
      baseBill.earlier_advance_recovered = Number(p.earlier_advance_to_deduct);
      changedFields.push('earlier_advance_to_deduct');
    }
    applyIfPresent('payment_mode', p.payment_mode);
    applyIfPresent('payment_status', p.payment_status);
    applyIfPresent('promised_date', p.promised_date);

    const finalizeBillState = (overrideRate: number | null | undefined) => {
      if (overrideRate !== null && overrideRate !== undefined) {
        baseBill.commission_override_rate = Number(overrideRate);
        baseBill.commission_override_type = 'percent';
        changedFields.push('commission_percent');
      }

      setActiveBill(baseBill);
      if (p.intent === 'update' && changedFields.length > 0) {
        triggerFlash(changedFields);
      }

      const fKey = getFarmerKey(baseBill.farmer_name, baseBill.village_en || baseBill.village_kn);
      const pendingBal = Number(advances[fKey]?.balance || 0);
      const nextMath = computeBillMath(baseBill, settings, pendingBal);
      const nextVal = validateBillForSave(baseBill, nextMath, bills);

      if (p.intent === 'update' && changedFields.length > 0) {
        const firstField = changedFields[0];
        const summaryUpdate = `${firstField.replace('_', ' ')} updated. New net payout is ₹${formatINR(nextMath.net)}.`;
        setStatusBanner({ type: 'info', text: summaryUpdate });
        speakText(
          `ಬದಲಾವಣೆ ಮಾಡಲಾಗಿದೆ. ಹೊಸ ನಿವ್ವಳ ಪಾವತಿ ${nextMath.net} ರೂಪಾಯಿ. ${summaryUpdate}`,
          'kn-IN'
        );
        return;
      }

      if (p.intent === 'create' && pendingBal > 0 && !baseBill.earlier_advance_recovered) {
        const advQuestion = `${baseBill.farmer_name} has ₹${formatINR(pendingBal)} pending. How much to deduct?`;
        setStatusBanner({ type: 'warn', text: advQuestion });
        speakText(
          `${baseBill.farmer_name} ಅವರಿಗೆ ${pendingBal} ರೂಪಾಯಿ ಹಳೆಯ ಮುಂಗಡ ಬಾಕಿ ಇದೆ. ಎಷ್ಟು ಕಡಿತ ಮಾಡಬೇಕು?`,
          'kn-IN'
        );
        return;
      }

      if (!nextVal.isValid) {
        const q = getNextTargetedQuestion(nextVal.missingFields, baseBill.farmer_name);
        if (q) {
          setStatusBanner({ type: 'warn', text: `${q.kn} / ${q.en}` });
          speakText(`${q.kn} ${q.en}`, 'kn-IN');
          return;
        }
      }

      speakText(buildBillReadoutText({ ...baseBill, ...nextMath }), 'kn-IN');
    };

    if (p.commission_percent !== null && p.commission_percent !== undefined) {
      if (
        checkCommissionSoftWarning(Number(p.commission_percent), () =>
          finalizeBillState(p.commission_percent)
        )
      ) {
        return;
      }
    }
    finalizeBillState(p.commission_percent);
  };

  const handleConfirmBill = () => {
    if (activeBill.locked) return;

    if (!validation.isValid) {
      const q = getNextTargetedQuestion(validation.missingFields, activeBill.farmer_name);
      setStatusBanner({
        type: 'error',
        text: validation.errors[0],
      });
      if (q) {
        speakText(`${q.kn} ${q.en}`, 'kn-IN');
      }
      return;
    }

    const shopCode = getShopCode(settings.shopName);
    const serial = getNextSerialNumber(shopCode);

    const lockedBill: BillRecord = {
      ...activeBill,
      ...billMath,
      id: `bill_${Date.now()}`,
      serial_number: serial,
      locked: true,
      confirmed_at: new Date().toISOString(),
    };

    const nextBills = [lockedBill, ...bills];
    setBills(nextBills);
    saveBills(nextBills);
    setActiveBill(lockedBill);

    if (
      lockedBill.farmer_name &&
      (lockedBill.village_en || lockedBill.village_kn) &&
      (lockedBill.earlier_advance_recovered > 0 || lockedBill.advance_today > 0)
    ) {
      const key = getFarmerKey(
        lockedBill.farmer_name,
        lockedBill.village_en || lockedBill.village_kn
      );
      const prevBal = Number(advances[key]?.balance || 0);
      const nextBal = Math.max(0, prevBal - lockedBill.earlier_advance_recovered);
      const nextAdv = {
        ...advances,
        [key]: {
          farmer_name: lockedBill.farmer_name,
          village: `${lockedBill.village_kn} / ${lockedBill.village_en}`,
          balance: nextBal,
          updatedAt: new Date().toISOString(),
        },
      };
      setAdvances(nextAdv);
      saveAdvances(nextAdv);
    }

    const q = enqueueSyncItem({
      type: 'bill',
      data: lockedBill as unknown as Record<string, unknown>,
    });
    setSyncQueue(q);
    if (navigator.onLine) flushSyncQueue();

    setStatusBanner({
      type: 'success',
      text: `Bill ${serial} (${lockedBill.date}) locked & saved.`,
    });
    speakText(
      `ಬಿಲ್ ${serial} ದೃಢೀಕರಿಸಿ ಉಳಿಸಲಾಗಿದೆ. ನಿವ್ವಳ ಪಾವತಿ ${lockedBill.net} ರೂಪಾಯಿ.`,
      'kn-IN'
    );
  };

  const handleQuickPaymentUpdate = (status: string, mode: string) => {
    if (!activeBill.locked) return;
    const idx = bills.findIndex((b) => b.id === activeBill.id);
    if (idx < 0) return;

    const updatedBills = [...bills];
    updatedBills[idx] = {
      ...updatedBills[idx],
      payment_status: status,
      payment_mode: mode,
    };
    setBills(updatedBills);
    saveBills(updatedBills);
    setActiveBill(updatedBills[idx]);

    const q = enqueueSyncItem({
      type: 'payment_update',
      data: {
        serial_number: updatedBills[idx].serial_number,
        payment_mode: updatedBills[idx].payment_mode,
        payment_status: updatedBills[idx].payment_status,
        promised_date: updatedBills[idx].promised_date,
      },
    });
    setSyncQueue(q);
    if (navigator.onLine) flushSyncQueue();

    setStatusBanner({
      type: 'success',
      text: `${updatedBills[idx].serial_number} marked ${status} (${mode}).`,
    });
  };

  return (
    <div className="min-h-screen bg-[#F3EFE4] flex justify-center">
      {/* Single-column mobile container max-w-[480px] */}
      <div className="w-full max-w-[480px] min-h-screen bg-[#FAF7EE] border-x border-[#E2E8F0] flex flex-col pb-36 relative">
        {/* Top Yard Header */}
        <header className="sticky top-0 z-30 bg-[#14532D] text-white px-4 py-2.5 flex items-center justify-between border-b border-[#003B1B]">
          <div className="min-w-0">
            <h1 className="text-base font-extrabold tracking-tight whitespace-nowrap truncate">
              ಮಂಡಿವಾಣಿ <span className="font-normal text-[#BBF7D0]">· MandiVani</span>
            </h1>
            <p className="text-[11px] text-[#BBF7D0] font-medium truncate">
              {settings.shopName || 'APMC Agent'} ·{' '}
              {settings.commissionType === 'flat_per_quintal'
                ? `₹${settings.flatPerQuintal}/Qtl`
                : `${settings.defaultCommissionPercent}% Dallali`}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setActiveBill(createEmptyDraft());
                setFarmerConsent(false);
                setStatusBanner(null);
              }}
              className="min-h-[40px] px-2.5 rounded-lg bg-white/15 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              New
            </button>
            <button
              type="button"
              onClick={() => setShowLedger(true)}
              className="min-h-[40px] px-2.5 rounded-lg bg-white/15 text-xs font-bold flex items-center gap-1 whitespace-nowrap"
            >
              <BookOpen className="w-4 h-4" />
              Ledger
            </button>
            <button
              type="button"
              onClick={() => setShowSettings(true)}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg bg-white/15"
              aria-label="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Main Content */}
        <main className="px-4 pt-4 space-y-4">
          {statusBanner && (
            <div
              className={`rounded-xl p-3 border text-xs font-bold flex items-center justify-between gap-2 ${
                statusBanner.type === 'error'
                  ? 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B]'
                  : statusBanner.type === 'warn'
                  ? 'bg-[#FEF3C7] border-[#D97706] text-[#92400E]'
                  : statusBanner.type === 'success'
                  ? 'bg-[#DCFCE7] border-[#14532D] text-[#14532D]'
                  : 'bg-white border-[#CBD5E1] text-[#1C1917]'
              }`}
            >
              <span>{statusBanner.text}</span>
              <button
                type="button"
                onClick={() => speakText(statusBanner.text, 'kn-IN')}
                aria-label="Read message aloud"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center shrink-0"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Active Bill / Patti Card */}
          <BillCard
            bill={activeBill}
            math={billMath}
            validation={validation}
            flashedFields={flashedFields}
            lowConfidenceFields={lowConfidenceFields}
            farmerConsent={farmerConsent}
            onToggleConsent={setFarmerConsent}
            onReadAloud={() =>
              speakText(buildBillReadoutText({ ...activeBill, ...billMath }), 'kn-IN')
            }
            onConfirm={handleConfirmBill}
            onQuickPaymentUpdate={handleQuickPaymentUpdate}
            onEditField={(f) =>
              setStatusBanner({
                type: 'info',
                text: `Tap Speak or Type to change ${f.replace('_', ' ')} (e.g. "Farmer name Basavaraj maadu").`,
              })
            }
            onQuickAdvanceChoice={(amt) => {
              setActiveBill((prev) => ({ ...prev, earlier_advance_recovered: amt }));
              triggerFlash(['earlier_advance_to_deduct']);
            }}
          />

          {/* Quick Sample Hint + Test Gemini */}
          <div className="rounded-xl bg-white/80 border border-[#CBD5E1] p-3 text-xs text-[#57534E] space-y-2.5">
            <div>
              <div className="font-bold text-[#14532D]">
                ಉದಾಹರಣೆ ಮಾತು / Sample Voice Commands:
              </div>
              <div className="mt-1">
                “Lot 14, Challakere Ramesh, 9845012345, Eerulli 30 moote, 15 quintal, araju rate saavira entnoora aivattu, hamali 300”
              </div>
              <div>Correction: “Rate eradu saavira maadu” · Lock: “Confirm” / “Sari”</div>
            </div>

            <div className="pt-2 border-t border-[#E2E8F0] space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-bold text-[#1C1917] truncate">
                    Active MODEL: <span className="font-mono text-[#14532D]">{geminiInfo?.model || 'Discovering...'}</span>
                  </div>
                  {geminiInfo?.allModels?.length ? (
                    <div className="text-[11px] text-[#57534E] truncate">
                      Models ({geminiInfo.allModels.length}): {geminiInfo.allModels.join(', ')}
                    </div>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={testingGemini}
                  onClick={handleTestGemini}
                  className="min-h-[40px] px-3 rounded-lg border border-[#14532D] bg-[#F0FDF4] text-[#14532D] font-bold text-xs whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  {testingGemini ? 'Testing...' : 'Test Gemini'}
                </button>
              </div>

              {geminiInfo?.allModels?.length ? (
                <details className="text-[11px]">
                  <summary className="cursor-pointer font-semibold text-[#14532D]">
                    View all models from ai.models.list() ({geminiInfo.allModels.length})
                  </summary>
                  <div className="mt-1 p-2 rounded-lg bg-[#FAF7EE] border border-[#CBD5E1] font-mono text-[10px] break-words">
                    {geminiInfo.allModels.join('\n')}
                  </div>
                </details>
              ) : null}

              {geminiTestResult && (
                <div
                  className={`rounded-lg p-2.5 border font-mono text-[11px] whitespace-pre-wrap break-words ${
                    geminiTestResult.ok
                      ? 'bg-[#DCFCE7] border-[#14532D] text-[#14532D]'
                      : 'bg-[#FEF2F2] border-[#DC2626] text-[#991B1B]'
                  }`}
                >
                  {geminiTestResult.ok
                    ? `MODEL: ${geminiTestResult.model}\nReply: ${geminiTestResult.reply}`
                    : `MODEL: ${geminiTestResult.model || 'none'}\nError: ${geminiTestResult.error}`}
                </div>
              )}
            </div>
          </div>
        </main>

        {/* Bottom Floating Voice Dock */}
        <VoiceDock
          isListening={isListening}
          isProcessing={isProcessing}
          vadLevel={vadLevel}
          rawError={rawError}
          onClearError={() => setRawError(null)}
          onToggleListen={handleToggleListen}
          onSubmitText={handleSubmitText}
        />
      </div>

      {/* First-Launch Onboarding */}
      {!settings.onboarded && (
        <OnboardingModal
          initialSettings={DEFAULT_SETTINGS}
          onComplete={(newSettings) => {
            const pct =
              newSettings.commissionType === 'percent'
                ? newSettings.defaultCommissionPercent
                : null;
            if (
              pct !== null &&
              checkCommissionSoftWarning(pct, () => {
                setSettings(newSettings);
                saveSettings(newSettings);
              })
            ) {
              return;
            }
            setSettings(newSettings);
            saveSettings(newSettings);
          }}
        />
      )}

      {/* Merchant Settings Modal */}
      {showSettings && (
        <SettingsModal
          settings={settings}
          onSave={(updated) => {
            if (
              updated.commissionType === 'percent' &&
              checkCommissionSoftWarning(updated.defaultCommissionPercent, () => {
                setSettings(updated);
                saveSettings(updated);
              })
            ) {
              return;
            }
            setSettings(updated);
            saveSettings(updated);
          }}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Today's Ledger Slide-Over Drawer */}
      <LedgerDrawer
        isOpen={showLedger}
        onClose={() => setShowLedger(false)}
        bills={bills}
        advances={advances}
        syncQueue={syncQueue}
        isOnline={isOnline}
        isSyncing={isSyncing}
        onSyncNow={flushSyncQueue}
        onSelectBill={(b) => setActiveBill(b)}
      />

      {/* High-Commission / 0% APMC Re-Confirmation Modal */}
      {commissionWarningPrompt && (
        <div className="fixed inset-0 z-50 bg-[#1C1917]/60 flex items-center justify-center p-4">
          <div className="w-full max-w-[400px] rounded-2xl bg-white border-2 border-[#D97706] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-7 h-7 text-[#D97706] shrink-0" />
              <div>
                <h3 className="text-base font-bold text-[#92400E]">
                  Confirm Commission Rate ({commissionWarningPrompt.rate}%)
                </h3>
                <p className="text-sm text-[#1C1917] mt-1">
                  {commissionWarningPrompt.message}
                </p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setCommissionWarningPrompt(null)}
                className="min-h-[48px] rounded-xl border border-[#CBD5E1] font-bold text-sm"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = commissionWarningPrompt.onAccept;
                  setCommissionWarningPrompt(null);
                  fn();
                }}
                className="min-h-[48px] rounded-xl bg-[#D97706] text-white font-bold text-sm"
              >
                Yes, Apply {commissionWarningPrompt.rate}%
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
