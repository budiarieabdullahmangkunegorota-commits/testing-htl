import type {
  AddonCatalogDto,
  HotelSettingsDto,
  RateRuleDto,
  RoomDto,
  RoomTypeDto,
  StaffUserDto,
} from '../../shared/types.ts';

export const DEFAULT_SEED_USERS: StaffUserDto[] = [
  {
    id: 'seed_owner',
    email: 'owner@hotel.local',
    fullName: 'Property Owner',
    role: 'OWNER',
    isActive: true,
  },
  {
    id: 'seed_desk1',
    email: 'desk1@hotel.local',
    fullName: 'Front Desk Staff 1',
    role: 'FRONT_DESK',
    isActive: true,
  },
  {
    id: 'seed_hk1',
    email: 'hk1@hotel.local',
    fullName: 'Housekeeping Lead 1',
    role: 'HOUSEKEEPING',
    isActive: true,
  },
];

export const DEFAULT_HOTEL_SETTINGS: HotelSettingsDto = {
  id: 'default',
  hotelName: 'Pangandaran Hotel',
  weekendIncludesFriday: false,
  defaultHoldHours: 3,
  defaultOtaBankFeeBps: 250,
  maxDeskDiscountPercent: null,
  bankTransferInfo: 'BCA 1234567890 a/n Pangandaran Hotel',
};

export const DEFAULT_ROOM_TYPES: RoomTypeDto[] = [
  {
    id: 'rt_sup',
    code: 'SUP',
    name: 'Superior',
    description: 'First floor garden and pool wing rooms (101–120)',
    sortOrder: 1,
    isActive: true,
  },
  {
    id: 'rt_sup_plus',
    code: 'SUP_PLUS',
    name: 'Superior Plus',
    description: 'Extended corner & coastal terrace rooms (121–130)',
    sortOrder: 2,
    isActive: true,
  },
  {
    id: 'rt_std',
    code: 'STD',
    name: 'Standard',
    description: 'Second floor courtyard rooms (201–220)',
    sortOrder: 3,
    isActive: true,
  },
];

export function buildDefaultFiftyRooms(): RoomDto[] {
  const rooms: RoomDto[] = [];
  for (let n = 101; n <= 120; n += 1) {
    rooms.push({
      id: `room_${n}`,
      roomNumber: String(n),
      roomTypeId: 'rt_sup',
      hkStatus: 'READY',
      hkNote: null,
      isActive: true,
    });
  }
  for (let n = 121; n <= 130; n += 1) {
    rooms.push({
      id: `room_${n}`,
      roomNumber: String(n),
      roomTypeId: 'rt_sup_plus',
      hkStatus: 'READY',
      hkNote: null,
      isActive: true,
    });
  }
  for (let n = 201; n <= 220; n += 1) {
    rooms.push({
      id: `room_${n}`,
      roomNumber: String(n),
      roomTypeId: 'rt_std',
      hkStatus: 'READY',
      hkNote: null,
      isActive: true,
    });
  }
  return rooms;
}

export const DEFAULT_RATE_RULES: RateRuleDto[] = [
  {
    id: 'rr_rt_sup_ROOM_ONLY',
    roomTypeId: 'rt_sup',
    mealPlan: 'ROOM_ONLY',
    weekdayRate: 650000,
    weekendRate: 775000,
  },
  {
    id: 'rr_rt_sup_WITH_BREAKFAST',
    roomTypeId: 'rt_sup',
    mealPlan: 'WITH_BREAKFAST',
    weekdayRate: 775000,
    weekendRate: 900000,
  },
  {
    id: 'rr_rt_sup_plus_ROOM_ONLY',
    roomTypeId: 'rt_sup_plus',
    mealPlan: 'ROOM_ONLY',
    weekdayRate: 850000,
    weekendRate: 990000,
  },
  {
    id: 'rr_rt_sup_plus_WITH_BREAKFAST',
    roomTypeId: 'rt_sup_plus',
    mealPlan: 'WITH_BREAKFAST',
    weekdayRate: 990000,
    weekendRate: 1150000,
  },
  {
    id: 'rr_rt_std_ROOM_ONLY',
    roomTypeId: 'rt_std',
    mealPlan: 'ROOM_ONLY',
    weekdayRate: 450000,
    weekendRate: 550000,
  },
  {
    id: 'rr_rt_std_WITH_BREAKFAST',
    roomTypeId: 'rt_std',
    mealPlan: 'WITH_BREAKFAST',
    weekdayRate: 550000,
    weekendRate: 650000,
  },
];

export const DEFAULT_ADDON_CATALOG: AddonCatalogDto[] = [
  {
    id: 'addon_EXTRA_BED',
    code: 'EXTRA_BED',
    name: 'Extra Bed',
    defaultPrice: 150000,
    isPerNight: true,
    isActive: true,
  },
  {
    id: 'addon_EARLY_CHECKIN',
    code: 'EARLY_CHECKIN',
    name: 'Early Check-In',
    defaultPrice: 100000,
    isPerNight: false,
    isActive: true,
  },
  {
    id: 'addon_LATE_CHECKOUT',
    code: 'LATE_CHECKOUT',
    name: 'Late Check-Out',
    defaultPrice: 100000,
    isPerNight: false,
    isActive: true,
  },
];
