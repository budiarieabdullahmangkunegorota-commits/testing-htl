import type { MealPlan } from '../../shared/types.ts';

/**
 * Reservations & BookingNightlyLock module boundary (Sprint 2 implementation).
 * Anti-Tamper Rule: Bookings are NEVER hard-deleted; cancellations/voids release
 * future BookingNightlyLock rows and log to AuditLog.
 */

export type BookingSource =
  | 'WALK_IN'
  | 'WHATSAPP'
  | 'PHONE'
  | 'CORPORATE'
  | 'AGODA'
  | 'TRAVELOKA'
  | 'BOOKING_COM'
  | 'OTHER_OTA';

export type BookingStatus =
  | 'NEW_PENDING_DP'
  | 'CONFIRMED'
  | 'ARRIVED'
  | 'CHECKED_OUT'
  | 'CANCELLED'
  | 'VOIDED';

export interface CreateReservationInput {
  guestId: string;
  roomId: string;
  roomTypeId: string;
  source: BookingSource;
  checkInDate: string; // YYYY-MM-DD WIB
  checkOutDate: string; // YYYY-MM-DD WIB
  mealPlan: MealPlan;
  externalOtaRef?: string | null;
  notes?: string | null;
}
