/**
 * Phase 2 OTA Channel Adapter Stub Interface.
 * Defines the contract for future Agoda / Traveloka / Booking.com extranet sync.
 */

export type OtaChannelCode = 'AGODA' | 'TRAVELOKA' | 'BOOKING_COM' | 'OTHER_OTA';

export interface OtaReservationPayload {
  channel: OtaChannelCode;
  externalOtaRef: string;
  guestName: string;
  roomTypeCode: string;
  checkInDate: string; // YYYY-MM-DD WIB
  checkOutDate: string; // YYYY-MM-DD WIB
  grossPayoutIdr: bigint;
  receivedAtIso: string;
}

export interface OtaSyncResult {
  syncedCount: number;
  skippedCount: number;
  errors: string[];
}

export interface IOtaChannelAdapter {
  readonly channel: OtaChannelCode;
  pullReservations(sinceIso: string): Promise<OtaReservationPayload[]>;
  pushAvailability(roomTypeCode: string, wibDate: string, availableCount: number): Promise<void>;
  acknowledgeBooking(externalOtaRef: string, internalBookingCode: string): Promise<void>;
}
