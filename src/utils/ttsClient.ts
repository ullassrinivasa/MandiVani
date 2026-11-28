import type { BillMath, BillRecord } from '../types/mandi';

export function stopSpeaking(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function speakText(
  text: string,
  languageCode: 'kn-IN' | 'en-IN' = 'kn-IN'
): Promise<void> {
  if (!text) return;
  stopSpeaking();

  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = languageCode;
    utterance.rate = 0.95;
    window.speechSynthesis.speak(utterance);
  }
}

export function formatMobileDigitByDigit(mobile: string | undefined): string {
  const digits = String(mobile || '').replace(/\D/g, '');
  if (!digits) return 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ ಇಲ್ಲ';
  return digits.split('').join(', ');
}

export function buildBillReadoutText(bill: BillRecord & BillMath): string {
  const mobileSpoken = formatMobileDigitByDigit(bill.mobile);
  const village = bill.village_kn || bill.village_en || 'ಊರು ದಾಖಲಾಗಿಲ್ಲ';
  const cessNote =
    bill.applied_cess_percent > 0 ? ` including ${bill.applied_cess_percent} percent APMC cess,` : '';
  const dallaliLine =
    bill.applied_commission_type === 'flat_per_quintal'
      ? `Dallali ₹${bill.applied_commission_rate} per quintal,${cessNote} rate set by ${bill.shop_name_snapshot}, total ${bill.dallali} rupees.`
      : `Dallali ${bill.applied_commission_rate} percent,${cessNote} rate set by ${bill.shop_name_snapshot}, ${bill.dallali} rupees.`;

  return [
    `${bill.farmer_name || 'ರೈತರು'}, ${village}.`,
    `ಮೊಬೈಲ್ ಸಂಖ್ಯೆ: ${mobileSpoken}.`,
    `ಲಾಟ್ ${bill.lot_number || 'ಇಲ್ಲ'}, ${bill.crop || 'ಬೆಳೆ'}, ${bill.bags || 0} ಚೀಲ, ತೂಕ ${bill.weight_quintals} ಕ್ವಿಂಟಾಲ್, ದರ ${bill.araju_rate} ರೂಪಾಯಿ.`,
    `ಒಟ್ಟು ಮೊತ್ತ ${bill.gross} ರೂಪಾಯಿ.`,
    dallaliLine,
    `ಒಟ್ಟು ಕಡಿತ ${bill.deductions} ರೂಪಾಯಿ. ನಿವ್ವಳ ಪಾವತಿ ${bill.net} ರೂಪಾಯಿ.`,
    `Say Confirm to save, or tell me what to change.`,
  ].join(' ');
}
