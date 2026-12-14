import crypto from 'node:crypto';
import { PrismaClient, type HkStatus, type MealPlan, type Role } from '@prisma/client';
import { getSupabaseAdminClient, getSupabaseConfigStatus } from '../../lib/supabase.ts';
import { isValidWibDate } from '../../shared/date-wib.ts';
import { bigIntToSafeInteger, formatIdr, parseIdrToBigInt } from '../../shared/money-idr.ts';
import type {
  AddonCatalogDto,
  AuditLogDto,
  HotelSettingsDto,
  PeakOverrideDto,
  RateRuleDto,
  RoomDto,
  RoomTypeDto,
  StaffUserDto,
} from '../../shared/types.ts';
import {
  DEFAULT_ADDON_CATALOG,
  DEFAULT_HOTEL_SETTINGS,
  DEFAULT_RATE_RULES,
  DEFAULT_ROOM_TYPES,
  DEFAULT_SEED_USERS,
  buildDefaultFiftyRooms,
} from '../inventory/seed-defaults.ts';

declare global {
  var _prismaClient: PrismaClient | undefined;
}

function getPrisma(): PrismaClient | null {
  if (!process.env['DATABASE_URL']?.trim()) return null;
  if (!globalThis._prismaClient) {
    globalThis._prismaClient = new PrismaClient();
  }
  return globalThis._prismaClient;
}

export function hashScryptPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

export function verifyScryptPassword(plain: string, storedHash: string): boolean {
  if (!storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, hex] = parts;
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(plain, salt, 64);
  const expected = Buffer.from(hex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface InternalUserRecord extends StaffUserDto {
  passwordHash: string;
}

interface MemoryStore {
  users: InternalUserRecord[];
  hotelSettings: HotelSettingsDto;
  roomTypes: RoomTypeDto[];
  rooms: RoomDto[];
  rateRules: RateRuleDto[];
  peakOverrides: PeakOverrideDto[];
  addons: AddonCatalogDto[];
  auditLogs: AuditLogDto[];
}

function createInitialMemoryStore(): MemoryStore {
  const nowIso = new Date().toISOString();
  const envSeedPassword = process.env['SEED_DEFAULT_PASSWORD']?.trim();
  const initialHash = envSeedPassword ? hashScryptPassword(envSeedPassword) : '';

  return {
    users: DEFAULT_SEED_USERS.map((u) => ({
      ...u,
      passwordHash: initialHash,
      createdAt: nowIso,
      updatedAt: nowIso,
    })),
    hotelSettings: { ...DEFAULT_HOTEL_SETTINGS, updatedAt: nowIso },
    roomTypes: DEFAULT_ROOM_TYPES.map((rt) => ({ ...rt, createdAt: nowIso, updatedAt: nowIso })),
    rooms: buildDefaultFiftyRooms().map((r) => ({ ...r, createdAt: nowIso, updatedAt: nowIso })),
    rateRules: DEFAULT_RATE_RULES.map((rr) => ({ ...rr, createdAt: nowIso, updatedAt: nowIso })),
    peakOverrides: [],
    addons: DEFAULT_ADDON_CATALOG.map((a) => ({ ...a, createdAt: nowIso, updatedAt: nowIso })),
    auditLogs: [
      {
        id: 'audit_init_seed',
        actorId: 'seed_owner',
        actorEmail: 'owner@hotel.local',
        action: 'SPRINT_1_SEED_INITIALIZED',
        entityType: 'HotelSettings',
        entityId: 'default',
        afterSummary: '3 RoomTypes, 50 Rooms (101-130, 201-220), 6 RateRules, 3 Addons',
        createdAt: nowIso,
      },
    ],
  };
}

const memoryStore: MemoryStore = createInitialMemoryStore();

function getBackendMode(): 'prisma' | 'supabase-rest' | 'memory' {
  const cfg = getSupabaseConfigStatus();
  if (cfg.hasDatabaseUrl) return 'prisma';
  if (cfg.hasAdminConfig) return 'supabase-rest';
  return 'memory';
}

function dateToWibIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function wibIsoToDate(dateStr: string): Date {
  if (!isValidWibDate(dateStr)) {
    throw new Error(`Invalid WIB date: ${dateStr}`);
  }
  return new Date(`${dateStr}T00:00:00.000Z`);
}

export async function getAuthBootstrapState(): Promise<{
  backendMode: 'prisma' | 'supabase-rest' | 'memory';
  supabaseAuthEnabled: boolean;
  needsInitialOwnerSetup: boolean;
}> {
  const cfg = getSupabaseConfigStatus();
  const mode = getBackendMode();

  if (cfg.hasAuthConfig) {
    return {
      backendMode: mode,
      supabaseAuthEnabled: true,
      needsInitialOwnerSetup: false,
    };
  }

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const owner = await prisma.user.findFirst({ where: { role: 'OWNER' } });
    return {
      backendMode: mode,
      supabaseAuthEnabled: false,
      needsInitialOwnerSetup: !owner || !owner.passwordHash,
    };
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data } = await sb
      .from('User')
      .select('id, passwordHash')
      .eq('role', 'OWNER')
      .limit(1);
    const owner = data?.[0] as { id: string; passwordHash?: string } | undefined;
    return {
      backendMode: mode,
      supabaseAuthEnabled: false,
      needsInitialOwnerSetup: !owner || !owner.passwordHash,
    };
  }

  const memOwner = memoryStore.users.find((u) => u.role === 'OWNER');
  return {
    backendMode: 'memory',
    supabaseAuthEnabled: false,
    needsInitialOwnerSetup: !memOwner || !memOwner.passwordHash,
  };
}

export async function claimInitialOwnerPassword(password: string): Promise<StaffUserDto> {
  if (password.length < 8) {
    throw new Error('Password must be at least 8 characters.');
  }
  const state = await getAuthBootstrapState();
  if (!state.needsInitialOwnerSetup) {
    throw new Error('Initial Owner setup is already completed.');
  }

  const hash = hashScryptPassword(password);
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const owner = await prisma.user.upsert({
      where: { email: 'owner@hotel.local' },
      update: { passwordHash: hash, isActive: true },
      create: {
        email: 'owner@hotel.local',
        fullName: 'Property Owner',
        role: 'OWNER',
        isActive: true,
        passwordHash: hash,
      },
    });
    return {
      id: owner.id,
      email: owner.email,
      fullName: owner.fullName,
      role: owner.role,
      isActive: owner.isActive,
      createdAt: owner.createdAt.toISOString(),
    };
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: existing } = await sb
      .from('User')
      .select('id, email, fullName, role, isActive')
      .eq('email', 'owner@hotel.local')
      .limit(1);

    if (existing && existing[0]) {
      await sb.from('User').update({ passwordHash: hash, isActive: true }).eq('id', existing[0].id);
      return existing[0] as StaffUserDto;
    }

    const id = 'seed_owner';
    const { data, error } = await sb
      .from('User')
      .insert({
        id,
        email: 'owner@hotel.local',
        fullName: 'Property Owner',
        role: 'OWNER',
        isActive: true,
        passwordHash: hash,
      })
      .select('id, email, fullName, role, isActive')
      .single();
    if (error) throw new Error(error.message);
    return data as StaffUserDto;
  }

  // In preview memory mode, set the claimed password hash for the 3 seeded staff accounts
  // so all 3 RBAC roles (OWNER, FRONT_DESK, HOUSEKEEPING) can be tested immediately.
  for (const u of memoryStore.users) {
    if (!u.passwordHash) {
      u.passwordHash = hash;
      u.updatedAt = new Date().toISOString();
    }
  }
  const memOwner = memoryStore.users.find((u) => u.email === 'owner@hotel.local')!;
  return {
    id: memOwner.id,
    email: memOwner.email,
    fullName: memOwner.fullName,
    role: memOwner.role,
    isActive: memOwner.isActive,
    createdAt: memOwner.createdAt,
  };
}

export async function findUserByEmailWithHash(
  email: string,
): Promise<InternalUserRecord | null> {
  const normalized = email.trim().toLowerCase();
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const u = await prisma.user.findUnique({ where: { email: normalized } });
    if (!u) return null;
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      isActive: u.isActive,
      passwordHash: u.passwordHash,
      createdAt: u.createdAt.toISOString(),
    };
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data, error } = await sb
      .from('User')
      .select('*')
      .eq('email', normalized)
      .limit(1);
    if (error) throw new Error(error.message);
    const row = data?.[0] as InternalUserRecord | undefined;
    return row ?? null;
  }

  return memoryStore.users.find((u) => u.email.toLowerCase() === normalized) ?? null;
}

export async function findUserById(id: string): Promise<StaffUserDto | null> {
  const mode = getBackendMode();
  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const u = await prisma.user.findUnique({ where: { id } });
    if (!u) return null;
    return {
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      isActive: u.isActive,
      createdAt: u.createdAt.toISOString(),
    };
  }
  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data } = await sb
      .from('User')
      .select('id, email, fullName, role, isActive, createdAt')
      .eq('id', id)
      .limit(1);
    return (data?.[0] as StaffUserDto | undefined) ?? null;
  }
  const found = memoryStore.users.find((u) => u.id === id);
  if (!found) return null;
  return {
    id: found.id,
    email: found.email,
    fullName: found.fullName,
    role: found.role,
    isActive: found.isActive,
    createdAt: found.createdAt,
  };
}

export async function appendAuditLogRecord(params: {
  actorId: string;
  actorEmail?: string;
  action: string;
  entityType: string;
  entityId: string;
  beforeSummary?: string | null;
  afterSummary?: string | null;
  reason?: string | null;
}): Promise<void> {
  const mode = getBackendMode();
  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    await prisma.auditLog.create({
      data: {
        actorId: params.actorId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        beforeJson: params.beforeSummary ? { summary: params.beforeSummary } : undefined,
        afterJson: params.afterSummary ? { summary: params.afterSummary } : undefined,
        reason: params.reason ?? null,
      },
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { error } = await sb.from('AuditLog').insert({
      id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      actorId: params.actorId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      beforeJson: params.beforeSummary ? { summary: params.beforeSummary } : null,
      afterJson: params.afterSummary ? { summary: params.afterSummary } : null,
      reason: params.reason ?? null,
    });
    if (error) throw new Error(error.message);
    return;
  }

  memoryStore.auditLogs.unshift({
    id: `audit_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    actorId: params.actorId,
    actorEmail: params.actorEmail ?? null,
    action: params.action,
    entityType: params.entityType,
    entityId: params.entityId,
    beforeSummary: params.beforeSummary ?? null,
    afterSummary: params.afterSummary ?? null,
    reason: params.reason ?? null,
    createdAt: new Date().toISOString(),
  });
}

export async function getPropertySnapshot(includeOwnerData: boolean): Promise<{
  hotelSettings: HotelSettingsDto;
  roomTypes: RoomTypeDto[];
  rooms: RoomDto[];
  rateRules: RateRuleDto[];
  peakOverrides: PeakOverrideDto[];
  addons: AddonCatalogDto[];
  staffUsers: StaffUserDto[];
  auditLogs: AuditLogDto[];
}> {
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const [settings, rts, rms, rules, peaks, addons] = await Promise.all([
      prisma.hotelSettings.findUnique({ where: { id: 'default' } }),
      prisma.roomType.findMany({ orderBy: { sortOrder: 'asc' } }),
      prisma.room.findMany({ orderBy: { roomNumber: 'asc' } }),
      prisma.rateRule.findMany(),
      prisma.peakOverride.findMany({ orderBy: { startDate: 'asc' } }),
      prisma.addonCatalog.findMany({ orderBy: { code: 'asc' } }),
    ]);

    let staffUsers: StaffUserDto[] = [];
    let auditLogs: AuditLogDto[] = [];
    if (includeOwnerData) {
      const [users, logs] = await Promise.all([
        prisma.user.findMany({ orderBy: { email: 'asc' } }),
        prisma.auditLog.findMany({
          orderBy: { createdAt: 'desc' },
          take: 60,
          include: { actor: { select: { email: true } } },
        }),
      ]);
      staffUsers = users.map((u) => ({
        id: u.id,
        email: u.email,
        fullName: u.fullName,
        role: u.role,
        isActive: u.isActive,
        createdAt: u.createdAt.toISOString(),
      }));
      auditLogs = logs.map((l) => ({
        id: l.id,
        actorId: l.actorId,
        actorEmail: l.actor.email,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        beforeSummary:
          l.beforeJson && typeof l.beforeJson === 'object' && 'summary' in l.beforeJson
            ? String((l.beforeJson as { summary?: unknown }).summary ?? '')
            : l.beforeJson
              ? JSON.stringify(l.beforeJson)
              : null,
        afterSummary:
          l.afterJson && typeof l.afterJson === 'object' && 'summary' in l.afterJson
            ? String((l.afterJson as { summary?: unknown }).summary ?? '')
            : l.afterJson
              ? JSON.stringify(l.afterJson)
              : null,
        reason: l.reason,
        createdAt: l.createdAt.toISOString(),
      }));
    }

    return {
      hotelSettings: settings ?? DEFAULT_HOTEL_SETTINGS,
      roomTypes: rts,
      rooms: rms.map((r) => ({
        id: r.id,
        roomNumber: r.roomNumber,
        roomTypeId: r.roomTypeId,
        hkStatus: r.hkStatus,
        hkNote: r.hkNote,
        hkUpdatedAt: r.hkUpdatedAt ? r.hkUpdatedAt.toISOString() : null,
        hkUpdatedById: r.hkUpdatedById,
        isActive: r.isActive,
      })),
      rateRules: rules.map((r) => ({
        id: r.id,
        roomTypeId: r.roomTypeId,
        mealPlan: r.mealPlan,
        weekdayRate: bigIntToSafeInteger(r.weekdayRate),
        weekendRate: bigIntToSafeInteger(r.weekendRate),
      })),
      peakOverrides: peaks.map((p) => ({
        id: p.id,
        name: p.name,
        roomTypeId: p.roomTypeId,
        mealPlan: p.mealPlan,
        startDate: dateToWibIso(p.startDate),
        endDate: dateToWibIso(p.endDate),
        nightlyRate: bigIntToSafeInteger(p.nightlyRate),
        isActive: true,
      })),
      addons: addons.map((a) => ({
        id: a.id,
        code: a.code,
        name: a.name,
        defaultPrice: bigIntToSafeInteger(a.defaultPrice),
        isPerNight: a.isPerNight,
        isActive: a.isActive,
      })),
      staffUsers,
      auditLogs,
    };
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const [settingsRes, rtsRes, rmsRes, rulesRes, peaksRes, addonsRes] = await Promise.all([
      sb.from('HotelSettings').select('*').eq('id', 'default').maybeSingle(),
      sb.from('RoomType').select('*').order('sortOrder', { ascending: true }),
      sb.from('Room').select('*').order('roomNumber', { ascending: true }),
      sb.from('RateRule').select('*'),
      sb.from('PeakOverride').select('*').order('startDate', { ascending: true }),
      sb.from('AddonCatalog').select('*').order('code', { ascending: true }),
    ]);

    let staffUsers: StaffUserDto[] = [];
    let auditLogs: AuditLogDto[] = [];
    if (includeOwnerData) {
      const [usersRes, logsRes] = await Promise.all([
        sb.from('User').select('id, email, fullName, role, isActive, createdAt').order('email'),
        sb.from('AuditLog').select('*').order('createdAt', { ascending: false }).limit(60),
      ]);
      staffUsers = (usersRes.data ?? []) as StaffUserDto[];
      auditLogs = ((logsRes.data ?? []) as Array<Record<string, unknown>>).map((l) => ({
        id: String(l['id']),
        actorId: String(l['actorId']),
        action: String(l['action']),
        entityType: String(l['entityType']),
        entityId: String(l['entityId']),
        beforeSummary: l['beforeJson'] ? JSON.stringify(l['beforeJson']) : null,
        afterSummary: l['afterJson'] ? JSON.stringify(l['afterJson']) : null,
        reason: (l['reason'] as string | null) ?? null,
        createdAt: l['createdAt'] ? String(l['createdAt']) : undefined,
      }));
    }

    return {
      hotelSettings: (settingsRes.data as HotelSettingsDto | null) ?? DEFAULT_HOTEL_SETTINGS,
      roomTypes: (rtsRes.data ?? []) as RoomTypeDto[],
      rooms: (rmsRes.data ?? []) as RoomDto[],
      rateRules: ((rulesRes.data ?? []) as Array<Record<string, unknown>>).map((r) => ({
        id: String(r['id']),
        roomTypeId: String(r['roomTypeId']),
        mealPlan: r['mealPlan'] as MealPlan,
        weekdayRate: Number(r['weekdayRate']),
        weekendRate: Number(r['weekendRate']),
      })),
      peakOverrides: ((peaksRes.data ?? []) as Array<Record<string, unknown>>).map((p) => ({
        id: String(p['id']),
        name: String(p['name']),
        roomTypeId: String(p['roomTypeId']),
        mealPlan: p['mealPlan'] as MealPlan,
        startDate: String(p['startDate']).slice(0, 10),
        endDate: String(p['endDate']).slice(0, 10),
        nightlyRate: Number(p['nightlyRate']),
        isActive: true,
      })),
      addons: ((addonsRes.data ?? []) as Array<Record<string, unknown>>).map((a) => ({
        id: String(a['id']),
        code: String(a['code']),
        name: String(a['name']),
        defaultPrice: Number(a['defaultPrice']),
        isPerNight: Boolean(a['isPerNight']),
        isActive: Boolean(a['isActive']),
      })),
      staffUsers,
      auditLogs,
    };
  }

  return {
    hotelSettings: memoryStore.hotelSettings,
    roomTypes: memoryStore.roomTypes,
    rooms: memoryStore.rooms,
    rateRules: memoryStore.rateRules,
    peakOverrides: memoryStore.peakOverrides,
    addons: memoryStore.addons,
    staffUsers: includeOwnerData
      ? memoryStore.users.map(({ passwordHash: _pw, ...rest }) => rest)
      : [],
    auditLogs: includeOwnerData ? memoryStore.auditLogs.slice(0, 60) : [],
  };
}

export async function updateRoomHkStatus(params: {
  roomId: string;
  hkStatus: HkStatus;
  hkNote: string | null;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const mode = getBackendMode();
  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const before = await prisma.room.findUnique({ where: { id: params.roomId } });
    if (!before) throw new Error('Room not found.');
    await prisma.room.update({
      where: { id: params.roomId },
      data: {
        hkStatus: params.hkStatus,
        hkNote: params.hkNote,
        hkUpdatedAt: new Date(),
        hkUpdatedById: params.actorId,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ROOM_HK_UPDATED',
      entityType: 'Room',
      entityId: params.roomId,
      beforeSummary: `Room ${before.roomNumber}: ${before.hkStatus}`,
      afterSummary: `Room ${before.roomNumber}: ${params.hkStatus}`,
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: before } = await sb.from('Room').select('*').eq('id', params.roomId).single();
    if (!before) throw new Error('Room not found.');
    const { error } = await sb
      .from('Room')
      .update({
        hkStatus: params.hkStatus,
        hkNote: params.hkNote,
        hkUpdatedAt: new Date().toISOString(),
        hkUpdatedById: params.actorId,
      })
      .eq('id', params.roomId);
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ROOM_HK_UPDATED',
      entityType: 'Room',
      entityId: params.roomId,
      beforeSummary: `Room ${before.roomNumber}: ${before.hkStatus}`,
      afterSummary: `Room ${before.roomNumber}: ${params.hkStatus}`,
    });
    return;
  }

  const room = memoryStore.rooms.find((r) => r.id === params.roomId);
  if (!room) throw new Error('Room not found.');
  const prev = room.hkStatus;
  room.hkStatus = params.hkStatus;
  room.hkNote = params.hkNote;
  room.hkUpdatedAt = new Date().toISOString();
  room.hkUpdatedById = params.actorId;
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'ROOM_HK_UPDATED',
    entityType: 'Room',
    entityId: params.roomId,
    beforeSummary: `Room ${room.roomNumber}: ${prev}`,
    afterSummary: `Room ${room.roomNumber}: ${params.hkStatus}`,
  });
}

export async function createRoomTypeRecord(params: {
  code: string;
  name: string;
  description: string | null;
  sortOrder: number;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const cleanCode = params.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const cleanName = params.name.trim();
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const created = await prisma.roomType.create({
      data: {
        code: cleanCode,
        name: cleanName,
        description: params.description,
        sortOrder: params.sortOrder,
        isActive: true,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ROOM_TYPE_CREATED',
      entityType: 'RoomType',
      entityId: created.id,
      afterSummary: `${cleanCode} — ${cleanName}`,
    });
    return;
  }

  const id = `rt_${cleanCode.toLowerCase()}`;
  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { error } = await sb.from('RoomType').insert({
      id,
      code: cleanCode,
      name: cleanName,
      description: params.description,
      sortOrder: params.sortOrder,
      isActive: true,
    });
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ROOM_TYPE_CREATED',
      entityType: 'RoomType',
      entityId: id,
      afterSummary: `${cleanCode} — ${cleanName}`,
    });
    return;
  }

  if (memoryStore.roomTypes.some((rt) => rt.code === cleanCode)) {
    throw new Error(`Room type code ${cleanCode} already exists.`);
  }
  memoryStore.roomTypes.push({
    id,
    code: cleanCode,
    name: cleanName,
    description: params.description,
    sortOrder: params.sortOrder,
    isActive: true,
  });
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'ROOM_TYPE_CREATED',
    entityType: 'RoomType',
    entityId: id,
    afterSummary: `${cleanCode} — ${cleanName}`,
  });
}

export async function updateRoomTypeRecord(params: {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const mode = getBackendMode();
  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const before = await prisma.roomType.findUnique({ where: { id: params.id } });
    if (!before) throw new Error('Room type not found.');
    await prisma.roomType.update({
      where: { id: params.id },
      data: {
        name: params.name.trim(),
        description: params.description,
        sortOrder: params.sortOrder,
        isActive: params.isActive,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: params.isActive ? 'ROOM_TYPE_UPDATED' : 'ROOM_TYPE_DEACTIVATED',
      entityType: 'RoomType',
      entityId: params.id,
      beforeSummary: `${before.name} (active=${before.isActive})`,
      afterSummary: `${params.name.trim()} (active=${params.isActive})`,
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: before } = await sb.from('RoomType').select('*').eq('id', params.id).single();
    if (!before) throw new Error('Room type not found.');
    const { error } = await sb
      .from('RoomType')
      .update({
        name: params.name.trim(),
        description: params.description,
        sortOrder: params.sortOrder,
        isActive: params.isActive,
      })
      .eq('id', params.id);
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: params.isActive ? 'ROOM_TYPE_UPDATED' : 'ROOM_TYPE_DEACTIVATED',
      entityType: 'RoomType',
      entityId: params.id,
      beforeSummary: `${before.name} (active=${before.isActive})`,
      afterSummary: `${params.name.trim()} (active=${params.isActive})`,
    });
    return;
  }

  const rt = memoryStore.roomTypes.find((r) => r.id === params.id);
  if (!rt) throw new Error('Room type not found.');
  const beforeStr = `${rt.name} (active=${rt.isActive})`;
  rt.name = params.name.trim();
  rt.description = params.description;
  rt.sortOrder = params.sortOrder;
  rt.isActive = params.isActive;
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: params.isActive ? 'ROOM_TYPE_UPDATED' : 'ROOM_TYPE_DEACTIVATED',
    entityType: 'RoomType',
    entityId: params.id,
    beforeSummary: beforeStr,
    afterSummary: `${rt.name} (active=${rt.isActive})`,
  });
}

export async function createRoomRecord(params: {
  roomNumber: string;
  roomTypeId: string;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const cleanNumber = params.roomNumber.trim();
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const created = await prisma.room.create({
      data: {
        roomNumber: cleanNumber,
        roomTypeId: params.roomTypeId,
        isActive: true,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ROOM_CREATED',
      entityType: 'Room',
      entityId: created.id,
      afterSummary: `Room ${cleanNumber} (typeId=${params.roomTypeId})`,
    });
    return;
  }

  const id = `room_${cleanNumber.replace(/[^A-Za-z0-9_-]/g, '_')}`;
  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { error } = await sb.from('Room').insert({
      id,
      roomNumber: cleanNumber,
      roomTypeId: params.roomTypeId,
      hkStatus: 'READY',
      isActive: true,
    });
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ROOM_CREATED',
      entityType: 'Room',
      entityId: id,
      afterSummary: `Room ${cleanNumber} (typeId=${params.roomTypeId})`,
    });
    return;
  }

  if (memoryStore.rooms.some((r) => r.roomNumber.toLowerCase() === cleanNumber.toLowerCase())) {
    throw new Error(`Room ${cleanNumber} already exists.`);
  }
  memoryStore.rooms.push({
    id,
    roomNumber: cleanNumber,
    roomTypeId: params.roomTypeId,
    hkStatus: 'READY',
    hkNote: null,
    isActive: true,
  });
  memoryStore.rooms.sort((a, b) => a.roomNumber.localeCompare(b.roomNumber));
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'ROOM_CREATED',
    entityType: 'Room',
    entityId: id,
    afterSummary: `Room ${cleanNumber} (typeId=${params.roomTypeId})`,
  });
}

export async function updateRoomRecord(params: {
  id: string;
  roomNumber: string;
  roomTypeId: string;
  isActive: boolean;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const cleanNumber = params.roomNumber.trim();
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const before = await prisma.room.findUnique({ where: { id: params.id } });
    if (!before) throw new Error('Room not found.');
    await prisma.room.update({
      where: { id: params.id },
      data: {
        roomNumber: cleanNumber,
        roomTypeId: params.roomTypeId,
        isActive: params.isActive,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: params.isActive ? 'ROOM_UPDATED' : 'ROOM_DEACTIVATED',
      entityType: 'Room',
      entityId: params.id,
      beforeSummary: `Room ${before.roomNumber} (type=${before.roomTypeId}, active=${before.isActive})`,
      afterSummary: `Room ${cleanNumber} (type=${params.roomTypeId}, active=${params.isActive})`,
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: before } = await sb.from('Room').select('*').eq('id', params.id).single();
    if (!before) throw new Error('Room not found.');
    const { error } = await sb
      .from('Room')
      .update({
        roomNumber: cleanNumber,
        roomTypeId: params.roomTypeId,
        isActive: params.isActive,
      })
      .eq('id', params.id);
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: params.isActive ? 'ROOM_UPDATED' : 'ROOM_DEACTIVATED',
      entityType: 'Room',
      entityId: params.id,
      beforeSummary: `Room ${before.roomNumber} (type=${before.roomTypeId}, active=${before.isActive})`,
      afterSummary: `Room ${cleanNumber} (type=${params.roomTypeId}, active=${params.isActive})`,
    });
    return;
  }

  const room = memoryStore.rooms.find((r) => r.id === params.id);
  if (!room) throw new Error('Room not found.');
  const beforeStr = `Room ${room.roomNumber} (type=${room.roomTypeId}, active=${room.isActive})`;
  room.roomNumber = cleanNumber;
  room.roomTypeId = params.roomTypeId;
  room.isActive = params.isActive;
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: params.isActive ? 'ROOM_UPDATED' : 'ROOM_DEACTIVATED',
    entityType: 'Room',
    entityId: params.id,
    beforeSummary: beforeStr,
    afterSummary: `Room ${cleanNumber} (type=${params.roomTypeId}, active=${params.isActive})`,
  });
}

export async function upsertRateRuleRecord(params: {
  roomTypeId: string;
  mealPlan: MealPlan;
  weekdayRate: string | number;
  weekendRate: string | number;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const weekdayBig = parseIdrToBigInt(params.weekdayRate);
  const weekendBig = parseIdrToBigInt(params.weekendRate);
  const weekdayInt = bigIntToSafeInteger(weekdayBig);
  const weekendInt = bigIntToSafeInteger(weekendBig);
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const before = await prisma.rateRule.findUnique({
      where: {
        roomTypeId_mealPlan: {
          roomTypeId: params.roomTypeId,
          mealPlan: params.mealPlan,
        },
      },
    });
    const saved = await prisma.rateRule.upsert({
      where: {
        roomTypeId_mealPlan: {
          roomTypeId: params.roomTypeId,
          mealPlan: params.mealPlan,
        },
      },
      update: {
        weekdayRate: weekdayBig,
        weekendRate: weekendBig,
      },
      create: {
        roomTypeId: params.roomTypeId,
        mealPlan: params.mealPlan,
        weekdayRate: weekdayBig,
        weekendRate: weekendBig,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'RATE_RULE_UPDATED',
      entityType: 'RateRule',
      entityId: saved.id,
      beforeSummary: before
        ? `${before.mealPlan}: WD ${formatIdr(before.weekdayRate)} / WE ${formatIdr(before.weekendRate)}`
        : null,
      afterSummary: `${params.mealPlan}: WD ${formatIdr(weekdayBig)} / WE ${formatIdr(weekendBig)}`,
    });
    return;
  }

  const id = `rr_${params.roomTypeId}_${params.mealPlan}`;
  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: before } = await sb
      .from('RateRule')
      .select('*')
      .eq('roomTypeId', params.roomTypeId)
      .eq('mealPlan', params.mealPlan)
      .maybeSingle();

    const { error } = await sb.from('RateRule').upsert(
      {
        id: before?.id ?? id,
        roomTypeId: params.roomTypeId,
        mealPlan: params.mealPlan,
        weekdayRate: weekdayInt,
        weekendRate: weekendInt,
      },
      { onConflict: 'roomTypeId,mealPlan' },
    );
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'RATE_RULE_UPDATED',
      entityType: 'RateRule',
      entityId: before?.id ?? id,
      beforeSummary: before
        ? `${before.mealPlan}: WD ${formatIdr(before.weekdayRate)} / WE ${formatIdr(before.weekendRate)}`
        : null,
      afterSummary: `${params.mealPlan}: WD ${formatIdr(weekdayBig)} / WE ${formatIdr(weekendBig)}`,
    });
    return;
  }

  const existing = memoryStore.rateRules.find(
    (r) => r.roomTypeId === params.roomTypeId && r.mealPlan === params.mealPlan,
  );
  const beforeStr = existing
    ? `${existing.mealPlan}: WD ${formatIdr(existing.weekdayRate)} / WE ${formatIdr(existing.weekendRate)}`
    : null;
  if (existing) {
    existing.weekdayRate = weekdayInt;
    existing.weekendRate = weekendInt;
  } else {
    memoryStore.rateRules.push({
      id,
      roomTypeId: params.roomTypeId,
      mealPlan: params.mealPlan,
      weekdayRate: weekdayInt,
      weekendRate: weekendInt,
    });
  }
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'RATE_RULE_UPDATED',
    entityType: 'RateRule',
    entityId: existing?.id ?? id,
    beforeSummary: beforeStr,
    afterSummary: `${params.mealPlan}: WD ${formatIdr(weekdayBig)} / WE ${formatIdr(weekendBig)}`,
  });
}

export async function createPeakOverrideRecord(params: {
  name: string;
  roomTypeId: string;
  mealPlan: MealPlan;
  startDate: string;
  endDate: string;
  nightlyRate: string | number;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  if (!isValidWibDate(params.startDate) || !isValidWibDate(params.endDate)) {
    throw new Error('Peak season dates must be valid YYYY-MM-DD WIB dates.');
  }
  if (params.startDate > params.endDate) {
    throw new Error('End date must be on or after start date.');
  }
  const rateBig = parseIdrToBigInt(params.nightlyRate);
  const rateInt = bigIntToSafeInteger(rateBig);
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const created = await prisma.peakOverride.create({
      data: {
        name: params.name.trim(),
        roomTypeId: params.roomTypeId,
        mealPlan: params.mealPlan,
        startDate: wibIsoToDate(params.startDate),
        endDate: wibIsoToDate(params.endDate),
        nightlyRate: rateBig,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'PEAK_OVERRIDE_CREATED',
      entityType: 'PeakOverride',
      entityId: created.id,
      afterSummary: `${params.name.trim()} (${params.startDate}..${params.endDate}) @ ${formatIdr(rateBig)}`,
    });
    return;
  }

  const id = `peak_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { error } = await sb.from('PeakOverride').insert({
      id,
      name: params.name.trim(),
      roomTypeId: params.roomTypeId,
      mealPlan: params.mealPlan,
      startDate: params.startDate,
      endDate: params.endDate,
      nightlyRate: rateInt,
    });
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'PEAK_OVERRIDE_CREATED',
      entityType: 'PeakOverride',
      entityId: id,
      afterSummary: `${params.name.trim()} (${params.startDate}..${params.endDate}) @ ${formatIdr(rateBig)}`,
    });
    return;
  }

  memoryStore.peakOverrides.push({
    id,
    name: params.name.trim(),
    roomTypeId: params.roomTypeId,
    mealPlan: params.mealPlan,
    startDate: params.startDate,
    endDate: params.endDate,
    nightlyRate: rateInt,
    isActive: true,
  });
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'PEAK_OVERRIDE_CREATED',
    entityType: 'PeakOverride',
    entityId: id,
    afterSummary: `${params.name.trim()} (${params.startDate}..${params.endDate}) @ ${formatIdr(rateBig)}`,
  });
}

export async function updatePeakOverrideRecord(params: {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  nightlyRate: string | number;
  isActive: boolean;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  if (!isValidWibDate(params.startDate) || !isValidWibDate(params.endDate)) {
    throw new Error('Peak season dates must be valid YYYY-MM-DD WIB dates.');
  }
  if (params.startDate > params.endDate) {
    throw new Error('End date must be on or after start date.');
  }
  const rateBig = parseIdrToBigInt(params.nightlyRate);
  const rateInt = bigIntToSafeInteger(rateBig);
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const before = await prisma.peakOverride.findUnique({ where: { id: params.id } });
    if (!before) throw new Error('Peak override not found.');
    await prisma.peakOverride.update({
      where: { id: params.id },
      data: {
        name: params.name.trim(),
        startDate: wibIsoToDate(params.startDate),
        endDate: wibIsoToDate(params.endDate),
        nightlyRate: rateBig,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'PEAK_OVERRIDE_UPDATED',
      entityType: 'PeakOverride',
      entityId: params.id,
      beforeSummary: `${before.name} (${dateToWibIso(before.startDate)}..${dateToWibIso(before.endDate)}) @ ${formatIdr(before.nightlyRate)}`,
      afterSummary: `${params.name.trim()} (${params.startDate}..${params.endDate}) @ ${formatIdr(rateBig)}`,
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: before } = await sb.from('PeakOverride').select('*').eq('id', params.id).single();
    if (!before) throw new Error('Peak override not found.');
    const { error } = await sb
      .from('PeakOverride')
      .update({
        name: params.name.trim(),
        startDate: params.startDate,
        endDate: params.endDate,
        nightlyRate: rateInt,
      })
      .eq('id', params.id);
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'PEAK_OVERRIDE_UPDATED',
      entityType: 'PeakOverride',
      entityId: params.id,
      beforeSummary: `${before.name} (${before.startDate}..${before.endDate}) @ ${formatIdr(before.nightlyRate)}`,
      afterSummary: `${params.name.trim()} (${params.startDate}..${params.endDate}) @ ${formatIdr(rateBig)}`,
    });
    return;
  }

  const peak = memoryStore.peakOverrides.find((p) => p.id === params.id);
  if (!peak) throw new Error('Peak override not found.');
  const beforeStr = `${peak.name} (${peak.startDate}..${peak.endDate}) @ ${formatIdr(peak.nightlyRate)}`;
  peak.name = params.name.trim();
  peak.startDate = params.startDate;
  peak.endDate = params.endDate;
  peak.nightlyRate = rateInt;
  peak.isActive = params.isActive;
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: params.isActive ? 'PEAK_OVERRIDE_UPDATED' : 'PEAK_OVERRIDE_DEACTIVATED',
    entityType: 'PeakOverride',
    entityId: params.id,
    beforeSummary: beforeStr,
    afterSummary: `${peak.name} (${peak.startDate}..${peak.endDate}) @ ${formatIdr(rateBig)} active=${peak.isActive}`,
  });
}

export async function createAddonRecord(params: {
  code: string;
  name: string;
  defaultPrice: string | number;
  isPerNight: boolean;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const cleanCode = params.code.trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  const priceBig = parseIdrToBigInt(params.defaultPrice);
  const priceInt = bigIntToSafeInteger(priceBig);
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const created = await prisma.addonCatalog.create({
      data: {
        code: cleanCode,
        name: params.name.trim(),
        defaultPrice: priceBig,
        isPerNight: params.isPerNight,
        isActive: true,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ADDON_CREATED',
      entityType: 'AddonCatalog',
      entityId: created.id,
      afterSummary: `${cleanCode} (${params.name.trim()}) @ ${formatIdr(priceBig)}`,
    });
    return;
  }

  const id = `addon_${cleanCode}`;
  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { error } = await sb.from('AddonCatalog').insert({
      id,
      code: cleanCode,
      name: params.name.trim(),
      defaultPrice: priceInt,
      isPerNight: params.isPerNight,
      isActive: true,
    });
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ADDON_CREATED',
      entityType: 'AddonCatalog',
      entityId: id,
      afterSummary: `${cleanCode} (${params.name.trim()}) @ ${formatIdr(priceBig)}`,
    });
    return;
  }

  if (memoryStore.addons.some((a) => a.code === cleanCode)) {
    throw new Error(`Add-on code ${cleanCode} already exists.`);
  }
  memoryStore.addons.push({
    id,
    code: cleanCode,
    name: params.name.trim(),
    defaultPrice: priceInt,
    isPerNight: params.isPerNight,
    isActive: true,
  });
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'ADDON_CREATED',
    entityType: 'AddonCatalog',
    entityId: id,
    afterSummary: `${cleanCode} (${params.name.trim()}) @ ${formatIdr(priceBig)}`,
  });
}

export async function updateAddonRecord(params: {
  id: string;
  name: string;
  defaultPrice: string | number;
  isPerNight: boolean;
  isActive: boolean;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const priceBig = parseIdrToBigInt(params.defaultPrice);
  const priceInt = bigIntToSafeInteger(priceBig);
  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const before = await prisma.addonCatalog.findUnique({ where: { id: params.id } });
    if (!before) throw new Error('Add-on item not found.');
    await prisma.addonCatalog.update({
      where: { id: params.id },
      data: {
        name: params.name.trim(),
        defaultPrice: priceBig,
        isPerNight: params.isPerNight,
        isActive: params.isActive,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ADDON_UPDATED',
      entityType: 'AddonCatalog',
      entityId: params.id,
      beforeSummary: `${before.name} @ ${formatIdr(before.defaultPrice)} (active=${before.isActive})`,
      afterSummary: `${params.name.trim()} @ ${formatIdr(priceBig)} (active=${params.isActive})`,
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: before } = await sb.from('AddonCatalog').select('*').eq('id', params.id).single();
    if (!before) throw new Error('Add-on item not found.');
    const { error } = await sb
      .from('AddonCatalog')
      .update({
        name: params.name.trim(),
        defaultPrice: priceInt,
        isPerNight: params.isPerNight,
        isActive: params.isActive,
      })
      .eq('id', params.id);
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'ADDON_UPDATED',
      entityType: 'AddonCatalog',
      entityId: params.id,
      beforeSummary: `${before.name} @ ${formatIdr(before.defaultPrice)} (active=${before.isActive})`,
      afterSummary: `${params.name.trim()} @ ${formatIdr(priceBig)} (active=${params.isActive})`,
    });
    return;
  }

  const addon = memoryStore.addons.find((a) => a.id === params.id);
  if (!addon) throw new Error('Add-on item not found.');
  const beforeStr = `${addon.name} @ ${formatIdr(addon.defaultPrice)} (active=${addon.isActive})`;
  addon.name = params.name.trim();
  addon.defaultPrice = priceInt;
  addon.isPerNight = params.isPerNight;
  addon.isActive = params.isActive;
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'ADDON_UPDATED',
    entityType: 'AddonCatalog',
    entityId: params.id,
    beforeSummary: beforeStr,
    afterSummary: `${addon.name} @ ${formatIdr(priceBig)} (active=${addon.isActive})`,
  });
}

export async function updateHotelSettingsRecord(params: {
  hotelName: string;
  weekendIncludesFriday: boolean;
  defaultHoldHours: number;
  defaultOtaBankFeeBps: number;
  maxDeskDiscountPercent: number | null;
  bankTransferInfo: string;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const holdHours = Math.min(72, Math.max(1, Math.floor(params.defaultHoldHours)));
  const feeBps = Math.min(1000, Math.max(0, Math.floor(params.defaultOtaBankFeeBps)));
  const maxDisc =
    params.maxDeskDiscountPercent === null
      ? null
      : Math.min(100, Math.max(0, Math.floor(params.maxDeskDiscountPercent)));

  const mode = getBackendMode();

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const before = await prisma.hotelSettings.findUnique({ where: { id: 'default' } });
    await prisma.hotelSettings.upsert({
      where: { id: 'default' },
      update: {
        hotelName: params.hotelName.trim(),
        weekendIncludesFriday: params.weekendIncludesFriday,
        defaultHoldHours: holdHours,
        defaultOtaBankFeeBps: feeBps,
        maxDeskDiscountPercent: maxDisc,
        bankTransferInfo: params.bankTransferInfo.trim(),
      },
      create: {
        id: 'default',
        hotelName: params.hotelName.trim(),
        weekendIncludesFriday: params.weekendIncludesFriday,
        defaultHoldHours: holdHours,
        defaultOtaBankFeeBps: feeBps,
        maxDeskDiscountPercent: maxDisc,
        bankTransferInfo: params.bankTransferInfo.trim(),
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'HOTEL_SETTINGS_UPDATED',
      entityType: 'HotelSettings',
      entityId: 'default',
      beforeSummary: before
        ? `weekendFri=${before.weekendIncludesFriday}, hold=${before.defaultHoldHours}h, otaFeeBps=${before.defaultOtaBankFeeBps}`
        : null,
      afterSummary: `weekendFri=${params.weekendIncludesFriday}, hold=${holdHours}h, otaFeeBps=${feeBps}`,
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: before } = await sb
      .from('HotelSettings')
      .select('*')
      .eq('id', 'default')
      .maybeSingle();
    const { error } = await sb.from('HotelSettings').upsert({
      id: 'default',
      hotelName: params.hotelName.trim(),
      weekendIncludesFriday: params.weekendIncludesFriday,
      defaultHoldHours: holdHours,
      defaultOtaBankFeeBps: feeBps,
      maxDeskDiscountPercent: maxDisc,
      bankTransferInfo: params.bankTransferInfo.trim(),
    });
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'HOTEL_SETTINGS_UPDATED',
      entityType: 'HotelSettings',
      entityId: 'default',
      beforeSummary: before
        ? `weekendFri=${before.weekendIncludesFriday}, hold=${before.defaultHoldHours}h, otaFeeBps=${before.defaultOtaBankFeeBps}`
        : null,
      afterSummary: `weekendFri=${params.weekendIncludesFriday}, hold=${holdHours}h, otaFeeBps=${feeBps}`,
    });
    return;
  }

  const before = { ...memoryStore.hotelSettings };
  memoryStore.hotelSettings = {
    id: 'default',
    hotelName: params.hotelName.trim(),
    weekendIncludesFriday: params.weekendIncludesFriday,
    defaultHoldHours: holdHours,
    defaultOtaBankFeeBps: feeBps,
    maxDeskDiscountPercent: maxDisc,
    bankTransferInfo: params.bankTransferInfo.trim(),
    updatedAt: new Date().toISOString(),
  };
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'HOTEL_SETTINGS_UPDATED',
    entityType: 'HotelSettings',
    entityId: 'default',
    beforeSummary: `weekendFri=${before.weekendIncludesFriday}, hold=${before.defaultHoldHours}h, otaFeeBps=${before.defaultOtaBankFeeBps}`,
    afterSummary: `weekendFri=${params.weekendIncludesFriday}, hold=${holdHours}h, otaFeeBps=${feeBps}`,
  });
}

export async function createOrInviteStaffRecord(params: {
  email: string;
  fullName: string;
  role: Role;
  password: string;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const email = params.email.trim().toLowerCase();
  const fullName = params.fullName.trim();
  const hash = hashScryptPassword(params.password);
  const mode = getBackendMode();

  // If Supabase Auth admin key is configured, also provision the user in Supabase Auth
  const sbAdmin = getSupabaseAdminClient();
  if (sbAdmin) {
    const { error: authErr } = await sbAdmin.auth.admin.createUser({
      email,
      password: params.password,
      email_confirm: true,
      user_metadata: { fullName, role: params.role },
    });
    if (authErr && !authErr.message.toLowerCase().includes('already')) {
      throw new Error(authErr.message);
    }
  }

  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const user = await prisma.user.upsert({
      where: { email },
      update: { fullName, role: params.role, isActive: true, passwordHash: hash },
      create: {
        email,
        fullName,
        role: params.role,
        isActive: true,
        passwordHash: hash,
      },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'STAFF_ACCESS_UPDATED',
      entityType: 'User',
      entityId: user.id,
      afterSummary: `${email} -> ${params.role} (active=true)`,
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: existing } = await sb.from('User').select('id').eq('email', email).maybeSingle();
    const id = existing?.id ?? `staff_${Date.now()}`;
    const { error } = await sb.from('User').upsert({
      id,
      email,
      fullName,
      role: params.role,
      isActive: true,
      passwordHash: hash,
    });
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'STAFF_ACCESS_UPDATED',
      entityType: 'User',
      entityId: id,
      afterSummary: `${email} -> ${params.role} (active=true)`,
    });
    return;
  }

  const existing = memoryStore.users.find((u) => u.email.toLowerCase() === email);
  const id = existing?.id ?? `staff_${Date.now()}`;
  if (existing) {
    existing.fullName = fullName;
    existing.role = params.role;
    existing.isActive = true;
    existing.passwordHash = hash;
    existing.updatedAt = new Date().toISOString();
  } else {
    memoryStore.users.push({
      id,
      email,
      fullName,
      role: params.role,
      isActive: true,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
  }
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'STAFF_ACCESS_UPDATED',
    entityType: 'User',
    entityId: id,
    afterSummary: `${email} -> ${params.role} (active=true)`,
  });
}

export async function updateStaffRoleRecord(params: {
  userId: string;
  role: Role;
  isActive: boolean;
  actorId: string;
  actorEmail: string;
}): Promise<void> {
  const mode = getBackendMode();
  if (mode === 'prisma') {
    const prisma = getPrisma()!;
    const before = await prisma.user.findUnique({ where: { id: params.userId } });
    if (!before) throw new Error('User not found.');
    await prisma.user.update({
      where: { id: params.userId },
      data: { role: params.role, isActive: params.isActive },
    });
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'STAFF_USER_UPDATED',
      entityType: 'User',
      entityId: params.userId,
      beforeSummary: `${before.email} (${before.role}, active=${before.isActive})`,
      afterSummary: `${before.email} (${params.role}, active=${params.isActive})`,
    });
    return;
  }

  if (mode === 'supabase-rest') {
    const sb = getSupabaseAdminClient()!;
    const { data: before } = await sb.from('User').select('*').eq('id', params.userId).single();
    if (!before) throw new Error('User not found.');
    const { error } = await sb
      .from('User')
      .update({ role: params.role, isActive: params.isActive })
      .eq('id', params.userId);
    if (error) throw new Error(error.message);
    await appendAuditLogRecord({
      actorId: params.actorId,
      actorEmail: params.actorEmail,
      action: 'STAFF_USER_UPDATED',
      entityType: 'User',
      entityId: params.userId,
      beforeSummary: `${before.email} (${before.role}, active=${before.isActive})`,
      afterSummary: `${before.email} (${params.role}, active=${params.isActive})`,
    });
    return;
  }

  const user = memoryStore.users.find((u) => u.id === params.userId);
  if (!user) throw new Error('User not found.');
  const beforeStr = `${user.email} (${user.role}, active=${user.isActive})`;
  user.role = params.role;
  user.isActive = params.isActive;
  user.updatedAt = new Date().toISOString();
  await appendAuditLogRecord({
    actorId: params.actorId,
    actorEmail: params.actorEmail,
    action: 'STAFF_USER_UPDATED',
    entityType: 'User',
    entityId: params.userId,
    beforeSummary: beforeStr,
    afterSummary: `${user.email} (${params.role}, active=${params.isActive})`,
  });
}
