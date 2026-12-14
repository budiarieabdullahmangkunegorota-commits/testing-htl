/**
 * Reports & AuditLog module boundary (Sprint 1 AuditLog types + Sprint 2 reporting interfaces).
 */

export interface DailyOccupancySummary {
  wibDate: string;
  occupiedRooms: number;
  totalActiveRooms: number;
  occupancyRatePercent: number;
}
