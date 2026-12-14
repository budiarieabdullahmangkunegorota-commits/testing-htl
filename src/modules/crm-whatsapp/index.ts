/**
 * Guest CRM & WhatsApp normalization module boundary (Sprint 2 implementation).
 */

export interface GuestProfileDto {
  id: string;
  fullName: string;
  whatsappNumber: string; // Normalized +628...
  idCardNumber: string | null;
  notes: string | null;
}

export function normalizeWhatsappNumber(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) {
    throw new Error('WhatsApp number is required.');
  }
  if (digits.startsWith('0')) {
    return `+62${digits.slice(1)}`;
  }
  if (digits.startsWith('62')) {
    return `+${digits}`;
  }
  return `+${digits}`;
}
