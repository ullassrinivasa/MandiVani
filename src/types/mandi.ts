export type CommissionType = 'percent' | 'flat_per_quintal';

export interface MerchantSettings {
  onboarded: boolean;
  shopName: string;
  licenseNumber: string;
  yardName: string;
  commissionType: CommissionType;
  defaultCommissionPercent: number;
  flatPerQuintal: number;
  cessPercent: number;
  warningThresholdPercent: number;
  cropCommissions: Record<string, number>;
  wisprFlowUrl?: string;
}

export interface BuyerRecord {
  id: string;
  company_name: string;
  buyer_name: string;
  mobile: string;
  created_at: string;
}

export interface BillRecord {
  id: string;
  serial_number: string | null;
  locked: boolean;
  date: string;
  lot_number: string;
  farmer_name: string;
  village_en: string;
  village_kn: string;
  mobile: string;
  crop: string;
  buyer: string;
  buyer_id?: string | null;
  buyer_company?: string;
  buyer_mobile?: string;
  sale_status?: 'Sold' | 'Not Sold';
  bags: number;
  gross_weight: number;
  tare: number;
  weight_quintals: number;
  araju_rate: number;
  commission_override_rate: number | null;
  commission_override_type: CommissionType | null;
  hamali: number;
  buyer_hamali?: number;
  hamali_payer?: 'farmer' | 'buyer' | 'none';
  tuka: number;
  other_deductions?: number;
  dalali_override_amount?: number | null;
  advance_today: number;
  earlier_advance_to_deduct: number;
  earlier_advance_recovered: number;
  payment_mode: string;
  payment_status: string;
  promised_date: string;
  // Locked snapshots
  applied_commission_type?: CommissionType;
  applied_commission_rate?: number;
  applied_cess_percent?: number;
  shop_name_snapshot?: string;
  dallali_attribution?: string;
  gross?: number;
  dallali?: number;
  cess?: number;
  deductions?: number;
  net?: number;
  earlier_balance?: number;
  balance_remaining?: number;
  confirmed_at?: string;
}

export interface SplitPer100 {
  farmer: number;
  dallali: number;
  yardAndLabour: number;
  advances: number;
}

export interface BillMath {
  weight_quintals: number;
  araju_rate: number;
  gross: number;
  dallali: number;
  cess: number;
  hamali: number;
  buyer_hamali: number;
  tuka: number;
  other_deductions: number;
  advance_today: number;
  earlier_advance_recovered: number;
  deductions: number;
  net: number;
  earlier_balance: number;
  balance_remaining: number;
  applied_commission_type: CommissionType;
  applied_commission_rate: number;
  applied_cess_percent: number;
  shop_name_snapshot: string;
  dallali_attribution: string;
  splitPer100: SplitPer100;
}

export interface BillValidation {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  missingFields: string[];
}

export interface AdvanceRecord {
  farmer_name: string;
  village: string;
  balance: number;
  updatedAt?: string;
}

export interface SyncQueueItem {
  type: 'bill' | 'advance' | 'payment_update';
  data: Record<string, unknown>;
  queuedAt?: string;
}

export type VoiceIntent =
  | 'create'
  | 'update'
  | 'confirm'
  | 'cancel'
  | 'record_advance'
  | 'update_payment'
  | 'set_commission';

export interface ParsedVoiceResponse {
  intent: VoiceIntent;
  language: 'kn' | 'en';
  lot_number?: string | null;
  date?: string | null;
  farmer_name?: string | null;
  village?: { en?: string | null; kn?: string | null } | null;
  mobile?: string | null;
  crop?: string | null;
  buyer?: string | null;
  buyer_company?: string | null;
  buyer_mobile?: string | null;
  sale_status?: 'Sold' | 'Not Sold' | null;
  bags?: number | null;
  gross_weight?: number | null;
  tare?: number | null;
  weight_quintals?: number | null;
  araju_rate?: number | null;
  commission_percent?: number | null;
  commission_flat_per_quintal?: number | null;
  cess_percent?: number | null;
  hamali?: number | null;
  buyer_hamali?: number | null;
  hamali_payer?: 'farmer' | 'buyer' | 'none' | null;
  tuka?: number | null;
  other_deductions?: number | null;
  dalali_amount?: number | null;
  advance_today?: number | null;
  earlier_advance_to_deduct?: number | null;
  payment_mode?: string | null;
  payment_status?: string | null;
  promised_date?: string | null;
  serial_number?: string | null;
  transcript?: string | null;
  missing_fields: string[];
  confidence_low: boolean;
  low_confidence_fields?: string[];
  one_time_commission_override?: boolean | null;
  keyMissing?: boolean;
  message?: string;
}
