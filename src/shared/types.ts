export type Role = 'OWNER' | 'FRONT_DESK' | 'HOUSEKEEPING';

export type HkStatus = 'READY' | 'CLEAN_UP' | 'DIRTY' | 'OUT_OF_ORDER';

export type MealPlan = 'ROOM_ONLY' | 'WITH_BREAKFAST';

export interface StaffUserDto {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  authUid?: string;
  createdAt?: string;
  updatedAt?: string;
}

export interface StaffInviteDto {
  id: string;
  email: string;
  fullName: string;
  role: Role;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface HotelSettingsDto {
  id: string;
  hotelName: string;
  weekendIncludesFriday: boolean;
  defaultHoldHours: number;
  defaultOtaBankFeeBps: number;
  maxDeskDiscountPercent: number | null;
  bankTransferInfo: string;
  updatedAt?: string;
}

export interface RoomTypeDto {
  id: string;
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface RoomDto {
  id: string;
  roomNumber: string;
  roomTypeId: string;
  hkStatus: HkStatus;
  hkNote: string | null;
  hkUpdatedAt?: string | null;
  hkUpdatedById?: string | null;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface RateRuleDto {
  id: string;
  roomTypeId: string;
  mealPlan: MealPlan;
  weekdayRate: number; // Whole IDR integer
  weekendRate: number; // Whole IDR integer
  createdAt?: string;
  updatedAt?: string;
}

export interface PeakOverrideDto {
  id: string;
  name: string;
  roomTypeId: string;
  mealPlan: MealPlan;
  startDate: string; // YYYY-MM-DD WIB
  endDate: string;   // YYYY-MM-DD WIB
  nightlyRate: number; // Whole IDR integer
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AddonCatalogDto {
  id: string;
  code: string;
  name: string;
  defaultPrice: number; // Whole IDR integer
  isPerNight: boolean;
  isActive: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface AuditLogDto {
  id: string;
  actorId: string;
  actorEmail?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  reason?: string | null;
  beforeSummary?: string | null;
  afterSummary?: string | null;
  createdAt?: string;
}
