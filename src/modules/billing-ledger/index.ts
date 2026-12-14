/**
 * Billing, Folio, Split Payments & Shift Handover module boundary (Sprint 2 implementation).
 * Anti-Tamper Rule: Payments and Shifts are NEVER hard-deleted; voids mark isVoided=true and log to AuditLog.
 * Money Rule: All IDR values use BigInt whole integers.
 */

export type FolioItemType =
  | 'ROOM_NIGHT'
  | 'EXTRA_BED'
  | 'EARLY_CHECKIN'
  | 'LATE_CHECKOUT'
  | 'DISCOUNT';

export type PaymentMethod =
  | 'CASH'
  | 'QRIS'
  | 'BANK_TRANSFER'
  | 'EDC_CARD'
  | 'OTA_PAYOUT';

export interface FolioLineDraft {
  itemType: FolioItemType;
  description: string;
  unitPrice: bigint;
  qty: number;
  totalAmount: bigint; // Negative only for DISCOUNT
}

export interface ShiftHandoverDraft {
  openingCashFloat: bigint;
  actualCashCounted: bigint;
  handoverNotes?: string | null;
}
