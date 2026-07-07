// ============================================================================
// lib/pricing-catalog.ts
// ----------------------------------------------------------------------------
// SERVER-SIDE source of truth for what each pack costs and grants.
// The client only names a packId; the order route looks price up here, and the
// webhook grants exactly what this says. Clients can never dictate amount/credits.
//
// Amounts are in paise (INR * 100), matching Razorpay's unit.
// These values are reconciled to the live prices shown on pricing/page.tsx.
// NOTE: `starter` and `topup_single` are ₹1 trial prices in the current UI —
// change them here if/when you set real pricing.
// ============================================================================

export type Tier = 'free' | 'starter' | 'pro' | 'ultimate';

export interface Pack {
  id: string;
  label: string;
  amountPaise: number;   // charged to Razorpay
  credits: number;       // credits granted on success
  tier?: Tier;           // optional tier upgrade
  unlocksCloudVault?: boolean;
}

export const PACKS: Record<string, Pack> = {
  // --- Subscription tiers ---
  starter:  { id: 'starter',  label: 'Starter',       amountPaise:   100, credits:  20, tier: 'starter' },
  pro:      { id: 'pro',      label: 'UPSC Pro',       amountPaise: 39900, credits: 200, tier: 'pro' },
  ultimate: { id: 'ultimate', label: 'UPSC Ultimate',  amountPaise: 69900, credits: 400, tier: 'ultimate', unlocksCloudVault: true },

  // --- Cloud Vault add-on ---
  cloud_vault: { id: 'cloud_vault', label: 'Cloud Vault Storage', amountPaise: 19900, credits: 0, unlocksCloudVault: true },

  // --- Credit top-up packs (credits = the number shown on the pack button) ---
  topup_single:   { id: 'topup_single',   label: 'Single Pack',   amountPaise:   100, credits:   1 },
  topup_micro:    { id: 'topup_micro',    label: 'Micro Pack',    amountPaise:  9900, credits:  40 },
  topup_standard: { id: 'topup_standard', label: 'Standard Pack', amountPaise: 19900, credits: 100 },
  topup_mega:     { id: 'topup_mega',     label: 'Mega Pack',     amountPaise: 49900, credits: 260 },
};

export function getPack(packId: string): Pack | null {
  return PACKS[packId] ?? null;
}
