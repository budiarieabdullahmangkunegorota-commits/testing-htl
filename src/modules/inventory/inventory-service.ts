import { apiRequest } from '../../lib/api-client.ts';
import type {
  AddonCatalogDto,
  AuditLogDto,
  HkStatus,
  HotelSettingsDto,
  PeakOverrideDto,
  RateRuleDto,
  RoomDto,
  RoomTypeDto,
  StaffUserDto,
} from '../../shared/types.ts';

export interface PmsSnapshotDto {
  hotelSettings: HotelSettingsDto;
  roomTypes: RoomTypeDto[];
  rooms: RoomDto[];
  rateRules: RateRuleDto[];
  peakOverrides: PeakOverrideDto[];
  addons: AddonCatalogDto[];
  staffUsers: StaffUserDto[];
  auditLogs: AuditLogDto[];
}

export async function fetchPmsSnapshot(): Promise<PmsSnapshotDto> {
  return apiRequest<PmsSnapshotDto>('/api/pms/snapshot');
}

export async function createRoomType(input: {
  code: string;
  name: string;
  description?: string | null;
  sortOrder: number;
}): Promise<void> {
  await apiRequest('/api/owner/room-types', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateRoomType(
  id: string,
  updates: {
    name: string;
    description: string | null;
    sortOrder: number;
    isActive: boolean;
  },
): Promise<void> {
  await apiRequest(`/api/owner/room-types/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function createRoom(input: {
  roomNumber: string;
  roomTypeId: string;
}): Promise<void> {
  await apiRequest('/api/owner/rooms', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateRoom(
  id: string,
  updates: {
    roomNumber: string;
    roomTypeId: string;
    isActive: boolean;
  },
): Promise<void> {
  await apiRequest(`/api/owner/rooms/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
}

export async function updateRoomHousekeeping(
  id: string,
  hkStatus: HkStatus,
  hkNote: string | null,
): Promise<void> {
  await apiRequest(`/api/rooms/${encodeURIComponent(id)}/hk`, {
    method: 'PATCH',
    body: JSON.stringify({ hkStatus, hkNote }),
  });
}
